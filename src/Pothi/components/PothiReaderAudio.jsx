import React, { useCallback, useEffect, useMemo, useRef } from "react";
import { Animated } from "react-native";
import TrackPlayer from "react-native-track-player";
import { useDispatch, useSelector } from "react-redux";
import { useIsFocused } from "@react-navigation/native";
import PropTypes from "prop-types";
import { clearNowPlaying, setNowPlaying } from "@common/nowPlaying";
import { baniName } from "@common/reminders/title";
import { actions } from "@common";
import { useAudioSyncScroll } from "../../ReaderScreen/components/AudioPlayer/hooks";
import requestBaniAudio from "../../ReaderScreen/components/AudioPlayer/utils/requestBaniAudio";
import {
  buildPothiPlaylist,
  isNoAudioId,
  queueIdFor,
  resumePointFor,
} from "../audio/pothiPlaylist";
import { clearQueuedPothi, openPothiReader, setQueuedPothi } from "../audio/queuedPothi";
import usePothiDownloads from "../audio/usePothiDownloads";
import usePothiPlayer from "../audio/usePothiPlayer";
import usePothiBanis from "../hooks/usePothiBanis";
import jumpToPothiBani from "../jumpToPothiBani";
import PothiPlayer from "./PothiPlayer";

/**
 * The audio of a pothi read whole in the Reader: every bani played straight
 * through, the page following it from bani to bani.
 *
 * Mounted for as long as the pothi is open, so the queue outlives the player
 * being put away; the player itself shows while audio is on (the Music tab).
 *
 * The audio rules are the bani player's (AudioPlayer and AudioControlBar), kept
 * the same so the two behave alike:
 * - leaving the screen does not stop the audio; it plays on in the background
 *   and from the notification, which brings the pothi back when tapped;
 * - coming back carries on only with Autoplay on;
 * - the Music tab starts audio only with Autoplay on;
 * - where the audio was is saved, and Play takes it up there.
 * Audio focus (a call, another app) is handled app-wide in TrackPlayerService,
 * and the place saved as the audio plays, wherever the app is, by
 * nowPlayingProgress.
 */
const PothiReaderAudio = ({
  pothi,
  autoplay,
  resumeAudio = null,
  webViewRef,
  navigation,
  pageLoadTick,
  pageReady,
  liftStyle,
  onActivity,
}) => {
  const dispatch = useDispatch();
  const isFocused = useIsFocused();
  const isAudio = useSelector((state) => state.isAudio);
  const isAudioFeatureEnabled = useSelector((state) => state.isAudioFeatureEnabled);
  const isAudioAutoPlay = useSelector((state) => state.isAudioAutoPlay);
  const baniLength = useSelector((state) => state.baniLength);
  const catalog = useSelector((state) => state.audioCatalog);
  const audioManifest = useSelector((state) => state.audioManifest);
  const downloadRegistry = useSelector((state) => state.downloadRegistry);
  const defaultAudio = useSelector((state) => state.defaultAudio);
  // Saved under the pothi, beside the banis' own (see AudioControlBar).
  const progressKey = `pothi-${pothi.id}`;
  const savedProgress = useSelector((state) => state.audioProgress?.[progressKey]);
  const isAudioFeatureOn = isAudioFeatureEnabled ?? true;
  const showAudio = isAudioFeatureOn && isAudio;
  // Opened with Play, or from the player's notification: the player is up.
  const opensWithPlayer = Boolean(autoplay || resumeAudio);

  const baniIds = useMemo(() => pothi.banis.map((bani) => Number(bani.id)), [pothi]);
  const banis = usePothiBanis(baniIds);
  const entries = useMemo(
    () =>
      buildPothiPlaylist({
        baniIds,
        catalog,
        audioManifest,
        downloadRegistry,
        defaultAudio,
        baniLength,
      }),
    [baniIds, catalog, audioManifest, downloadRegistry, defaultAudio, baniLength]
  );
  const resumePoint = useMemo(
    () => resumePointFor(entries, savedProgress),
    [entries, savedProgress]
  );

  // The lock screen and notification name the bani in Unicode, which every
  // system font can draw; the legacy encoding would show as Latin letters.
  const notificationTitleFor = useCallback(
    (baniId) => baniName(banis.find((b) => b?.id === baniId)) || pothi.title,
    [banis, pothi.title]
  );
  const player = usePothiPlayer({
    entries,
    pothiId: pothi.id,
    titleFor: notificationTitleFor,
    albumTitle: pothi.title,
    enabled: showAudio,
    resumePoint,
  });
  const currentEntry = player.currentEntryIndex != null ? entries[player.currentEntryIndex] : null;
  // Every bani's recording, downloaded as the audio plays when the user has
  // auto-download on, and all at once from the player's download button.
  const downloads = usePothiDownloads({ entries, banis, streaming: player.isActive });

  useAudioSyncScroll(
    player.progress,
    showAudio && player.isPlaying,
    webViewRef,
    currentEntry?.track?.lyricsUrl ?? null,
    player.seekSync,
    currentEntry?.baniId ?? null,
    // Put away with Read, the player stays mounted and the audio plays on, but
    // the page is back to reading: no line is highlighted.
    showAudio
  );

  // Opened with Play (or from the notification) the player is up from the
  // start; opened with Read, it is not, whatever the last bani left behind.
  useEffect(() => {
    dispatch(actions.toggleAudio(opensWithPlayer));
  }, [dispatch, opensWithPlayer, resumeAudio]);

  // Once the playlist is known: the pothi's own queue, if it is still loaded,
  // is taken up — playing on in the background, or paused. Play then carries
  // it on, or with nothing loaded starts where the audio was left, or from the
  // first bani. Waits for the bani records too: the lock screen's titles are
  // taken from them when the queue is built.
  const openedRef = useRef(false);
  useEffect(() => {
    if (openedRef.current || entries.length === 0 || !banis.some(Boolean)) return;
    openedRef.current = true;
    Promise.resolve(player.adoptQueue()).then(() => {
      if (autoplay) player.play();
    });
  }, [autoplay, entries, banis, player]);

  // A notification tap on a pothi already open: its queue is still here.
  const lastResumeRef = useRef(resumeAudio);
  useEffect(() => {
    if (!resumeAudio || resumeAudio === lastResumeRef.current) return;
    lastResumeRef.current = resumeAudio;
    player.adoptQueue();
  }, [resumeAudio, player]);

  // Tapping the player's notification opens this pothi while its audio is
  // the player's, and its place goes on being saved under the pothi. Kept
  // after the screen closes — that is when it is needed.
  const nowPlayingKey = `pothi-${pothi.id}`;
  useEffect(() => {
    if (!player.isActive) return;
    setNowPlaying(nowPlayingKey, {
      // Every track carries its pothi, so a bani added after this screen
      // closed is still the pothi's.
      matches: (track) => track.pothiId === pothi.id,
      screen: { kind: "pothi", pothi },
      progressKeyFor: () => progressKey,
      // Each bani's recording is listening to that bani; its ting is not
      // listening at all. The track says which bani it is (see toPlayerTrack).
      listenFor: (track) => {
        if (isNoAudioId(track.id)) return null;
        const [baniId, audioId] = String(track.id).split(":");
        return {
          baniId: Number(baniId),
          baniTitle: track.title ?? null,
          audioId,
          artistId: track.artistId ?? null,
          artistName: track.artist ?? null,
        };
      },
    });
  }, [player.isActive, nowPlayingKey, pothi, progressKey]);

  // Where the audio is, saved for Play to take up — read through refs so the
  // savers below stay put while it plays.
  const playerRef = useRef(player);
  playerRef.current = player;
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const saveProgress = useCallback(() => {
    const { currentEntryIndex, progress } = playerRef.current;
    const entry = currentEntryIndex != null ? entriesRef.current[currentEntryIndex] : null;
    if (!entry) return;
    dispatch(
      actions.setAudioProgress(progressKey, queueIdFor(entry), Number(progress?.position) || 0)
    );
  }, [dispatch, progressKey]);

  const closingRef = useRef(false);
  const wasActiveRef = useRef(false);

  // While this screen is open its player keeps the queue in step with the
  // pothi; once it closes with the audio playing on, the app-wide keeper does.
  // Runs before the effect below updates `wasActiveRef`, so it reads the last
  // render's value: the queue counts as gone only once this screen's player
  // had it — before it takes up a queue left playing, that is still the pothi's.
  useEffect(() => openPothiReader(pothi.id), [pothi.id]);
  useEffect(() => {
    if (player.isActive) setQueuedPothi(pothi.id, pothi.title);
    else if (wasActiveRef.current) clearQueuedPothi(pothi.id);
  }, [player.isActive, pothi.id, pothi.title]);

  // The pothi played out to its end: nothing is left to take up. Closing is not
  // that.
  useEffect(() => {
    if (wasActiveRef.current && !player.isActive && !closingRef.current) {
      dispatch(actions.clearAudioProgress(progressKey));
    }
    closingRef.current = false;
    wasActiveRef.current = player.isActive;
  }, [player.isActive, dispatch, progressKey]);

  // Saved on the way out of the screen, as it is left.
  useEffect(() => {
    const unsubscribeBlur = navigation.addListener("blur", saveProgress);
    return () => {
      unsubscribeBlur();
      saveProgress();
    };
  }, [navigation, saveProgress]);

  useEffect(() => {
    const unsubscribeFocus = navigation.addListener("focus", () => {
      if (isAudioAutoPlay && showAudio && player.isActive) player.play();
    });
    return unsubscribeFocus;
  }, [navigation, isAudioAutoPlay, showAudio, player]);

  // The Music tab raising the player. `shownRef` stays null until the panel
  // state this screen sets on opening has landed, so that opening is not
  // mistaken for a tap.
  const shownRef = useRef(null);
  useEffect(() => {
    if (shownRef.current === null) {
      if (showAudio === (isAudioFeatureOn && opensWithPlayer)) shownRef.current = showAudio;
      return;
    }
    if (shownRef.current === showAudio) return;
    shownRef.current = showAudio;
    if (showAudio && isAudioAutoPlay && isFocused && !player.isPlaying) player.play();
  }, [showAudio, isAudioFeatureOn, opensWithPlayer, isAudioAutoPlay, isFocused, player]);

  // The page follows the audio from bani to bani: it goes to the top of each
  // bani as it starts, and sync scroll (when on) takes over from its first
  // timed line — which can be a while in, after an opening alaap. The jumps the
  // audio makes are instant: the player's row changes with the bani (its name,
  // how many lines it wraps to), and the page resizing under a smooth scroll
  // cancels it.
  useEffect(() => {
    if (!showAudio || player.currentEntryIndex == null) return;
    jumpToPothiBani(webViewRef, player.currentEntryIndex, "instant");
    // Only a change of bani moves the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player.currentEntryIndex]);

  // Opened with the player up, the page goes to the bani the audio is in once
  // it has loaded — over the saved reading position the Reader restores, which
  // belongs to the reading, not to the audio. A jump posted before the page
  // loaded is lost, so this waits for the load.
  const landedRef = useRef(false);
  useEffect(() => {
    if (!opensWithPlayer || landedRef.current || pageLoadTick === 0) return;
    if (player.currentEntryIndex == null) return;
    landedRef.current = true;
    jumpToPothiBani(webViewRef, player.currentEntryIndex, "instant");
  }, [opensWithPlayer, pageLoadTick, player.currentEntryIndex, webViewRef]);

  const requestStoppedAudio = useCallback(() => {
    const index = player.noAudioAt;
    if (index == null) return;
    requestBaniAudio({
      title: baniName(banis[index]),
      baniID: baniIds[index],
      baniLength,
    });
  }, [player.noAudioAt, banis, baniIds, baniLength]);

  const closePlayer = useCallback(() => {
    saveProgress();
    closingRef.current = true;
    clearNowPlaying(nowPlayingKey);
    player.close();
    dispatch(actions.toggleAudio(false));
  }, [saveProgress, nowPlayingKey, player, dispatch]);

  const setRate = useCallback((rate) => TrackPlayer.setRate(rate).catch(() => {}), []);

  // The queue above runs from the start; the player shows once the page does.
  if (!showAudio || !pageReady) return null;
  return (
    // Touching the player counts as activity, so the bars (and the player
    // lifted above them) don't drop mid-interaction.
    <Animated.View style={liftStyle} onTouchStart={onActivity} onTouchMove={onActivity}>
      <PothiPlayer
        entries={entries}
        banis={banis}
        downloads={downloads}
        title={pothi.title}
        player={player}
        onRequestAudio={requestStoppedAudio}
        onClose={closePlayer}
        setRate={setRate}
      />
    </Animated.View>
  );
};

PothiReaderAudio.propTypes = {
  pothi: PropTypes.shape({
    id: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired,
    title: PropTypes.string,
    banis: PropTypes.arrayOf(
      PropTypes.shape({ id: PropTypes.oneOfType([PropTypes.number, PropTypes.string]) })
    ).isRequired,
  }).isRequired,
  autoplay: PropTypes.bool.isRequired,
  /** Set (to the tap's time) when opened from the player's notification. */
  resumeAudio: PropTypes.number,
  webViewRef: PropTypes.shape({ current: PropTypes.shape() }).isRequired,
  navigation: PropTypes.shape({ addListener: PropTypes.func }).isRequired,
  /** Counts the page's loads; 0 until it first loads. */
  pageLoadTick: PropTypes.number.isRequired,
  /** Whether the page is on screen for the player to sit over. */
  pageReady: PropTypes.bool.isRequired,
  liftStyle: PropTypes.shape().isRequired,
  onActivity: PropTypes.func.isRequired,
};

export default PothiReaderAudio;
