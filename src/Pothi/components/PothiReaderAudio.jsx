import React, { useCallback, useEffect, useMemo, useRef } from "react";
import { Animated } from "react-native";
import TrackPlayer from "react-native-track-player";
import { useDispatch, useSelector } from "react-redux";
import { useIsFocused } from "@react-navigation/native";
import PropTypes from "prop-types";
import { baniName } from "@common/reminders/title";
import { pauseTrack } from "@common/TrackPlayerUtils";
import { actions } from "@common";
import { useAudioSyncScroll } from "../../ReaderScreen/components/AudioPlayer/hooks";
import requestBaniAudio from "../../ReaderScreen/components/AudioPlayer/utils/requestBaniAudio";
import { buildPothiPlaylist } from "../audio/pothiPlaylist";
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
 * - leaving the screen, or the screen going away, pauses;
 * - coming back carries on only with Autoplay on;
 * - the Music tab starts audio only with Autoplay on.
 * The app going to the background (usePauseAudioOnExit) and audio focus (a
 * call, another app; TrackPlayerService) are handled app-wide, for both.
 */
const PothiReaderAudio = ({
  pothi,
  autoplay,
  webViewRef,
  navigation,
  pageLoadTick,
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
  const defaultAudio = useSelector((state) => state.defaultAudio);
  const isAudioFeatureOn = isAudioFeatureEnabled ?? true;
  const showAudio = isAudioFeatureOn && isAudio;

  const baniIds = useMemo(() => pothi.banis.map((bani) => Number(bani.id)), [pothi]);
  const banis = usePothiBanis(baniIds);
  const entries = useMemo(
    () => buildPothiPlaylist({ baniIds, catalog, audioManifest, defaultAudio, baniLength }),
    [baniIds, catalog, audioManifest, defaultAudio, baniLength]
  );

  // The lock screen and notification name the bani in Unicode, which every
  // system font can draw; the legacy encoding would show as Latin letters.
  const notificationTitleFor = useCallback(
    (baniId) => baniName(banis.find((b) => b?.id === baniId)) || pothi.title,
    [banis, pothi.title]
  );
  const player = usePothiPlayer({
    entries,
    titleFor: notificationTitleFor,
    albumTitle: pothi.title,
    enabled: showAudio,
  });
  const currentEntry = player.currentEntryIndex != null ? entries[player.currentEntryIndex] : null;

  useAudioSyncScroll(
    player.progress,
    showAudio && player.isPlaying,
    webViewRef,
    currentEntry?.track?.lyricsUrl ?? null,
    null,
    currentEntry?.baniId ?? null
  );

  // Opened with Play, the player is up from the start; opened with Read, it is
  // not, whatever the last bani left behind.
  useEffect(() => {
    dispatch(actions.toggleAudio(Boolean(autoplay)));
  }, [dispatch, autoplay]);

  // Once the playlist is known: Play starts the pothi from its first bani;
  // Read takes up the pothi's own queue if it is still loaded and paused.
  // Waits for the bani records too: the lock screen's titles are taken from
  // them when the queue is built.
  const openedRef = useRef(false);
  useEffect(() => {
    if (openedRef.current || entries.length === 0 || !banis.some(Boolean)) return;
    openedRef.current = true;
    if (autoplay) player.startAt(0);
    else player.adoptQueue();
  }, [autoplay, entries, banis, player]);

  useEffect(() => {
    const unsubscribeBlur = navigation.addListener("blur", () => {
      pauseTrack().catch(() => {});
    });
    return unsubscribeBlur;
  }, [navigation]);

  useEffect(
    () => () => {
      pauseTrack().catch(() => {});
    },
    []
  );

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
      if (showAudio === (isAudioFeatureOn && Boolean(autoplay))) shownRef.current = showAudio;
      return;
    }
    if (shownRef.current === showAudio) return;
    shownRef.current = showAudio;
    if (showAudio && isAudioAutoPlay && isFocused && !player.isPlaying) player.play();
  }, [showAudio, isAudioFeatureOn, autoplay, isAudioAutoPlay, isFocused, player]);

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

  // Opened with Play, the page goes to the bani the audio starts in once it
  // has loaded — over the saved reading position the Reader restores, which
  // belongs to the reading, not to the audio. A jump posted before the page
  // loaded is lost, so this waits for the load.
  const landedRef = useRef(false);
  useEffect(() => {
    if (!autoplay || landedRef.current || pageLoadTick === 0) return;
    if (player.currentEntryIndex == null) return;
    landedRef.current = true;
    jumpToPothiBani(webViewRef, player.currentEntryIndex, "instant");
  }, [autoplay, pageLoadTick, player.currentEntryIndex, webViewRef]);

  // Audio stopped at a bani with no recording: take the reader to it — the
  // player says to read it, and Play carries on after it.
  useEffect(() => {
    if (player.stoppedAt != null) jumpToPothiBani(webViewRef, player.stoppedAt, "instant");
  }, [player.stoppedAt, webViewRef]);

  const requestStoppedAudio = useCallback(() => {
    const index = player.stoppedAt;
    if (index == null) return;
    requestBaniAudio({
      title: baniName(banis[index]),
      baniID: baniIds[index],
      baniLength,
    });
  }, [player.stoppedAt, banis, baniIds, baniLength]);

  const closePlayer = useCallback(() => {
    player.close();
    dispatch(actions.toggleAudio(false));
  }, [player, dispatch]);

  const setRate = useCallback((rate) => TrackPlayer.setRate(rate).catch(() => {}), []);

  if (!showAudio) return null;
  return (
    // Touching the player counts as activity, so the bars (and the player
    // lifted above them) don't drop mid-interaction.
    <Animated.View style={liftStyle} onTouchStart={onActivity} onTouchMove={onActivity}>
      <PothiPlayer
        entries={entries}
        banis={banis}
        player={player}
        stoppedAt={player.stoppedAt}
        onRequestAudio={requestStoppedAudio}
        onClose={closePlayer}
        setRate={setRate}
      />
    </Animated.View>
  );
};

PothiReaderAudio.propTypes = {
  pothi: PropTypes.shape({
    title: PropTypes.string,
    banis: PropTypes.arrayOf(
      PropTypes.shape({ id: PropTypes.oneOfType([PropTypes.number, PropTypes.string]) })
    ).isRequired,
  }).isRequired,
  autoplay: PropTypes.bool.isRequired,
  webViewRef: PropTypes.shape({ current: PropTypes.shape() }).isRequired,
  navigation: PropTypes.shape({ addListener: PropTypes.func }).isRequired,
  /** Counts the page's loads; 0 until it first loads. */
  pageLoadTick: PropTypes.number.isRequired,
  liftStyle: PropTypes.shape().isRequired,
  onActivity: PropTypes.func.isRequired,
};

export default PothiReaderAudio;
