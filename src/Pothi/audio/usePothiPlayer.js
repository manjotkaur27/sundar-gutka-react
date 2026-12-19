import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { exists } from "react-native-fs";
import TrackPlayer, {
  Event,
  State,
  usePlaybackState,
  useProgress,
} from "react-native-track-player";
import { useSelector } from "react-redux";
import { TrackPlayerSetup, getTrackPlayerState, handlePlayerError } from "@common/TrackPlayerUtils";
import { shownDuration } from "../../ReaderScreen/components/AudioPlayer/utils/trackDuration";
import { formatUrlForTrackPlayer } from "../../ReaderScreen/components/AudioPlayer/utils/urlHelper";
import { audioRunFrom, locateOnTimeline, missingAfterRun, runTimeline } from "./pothiPlaylist";

// Seconds kept clear of a track's end when seeking forward, so a skip never
// lands past the last frame (which some decoders report as an error rather than
// as the end of the track).
const END_GUARD_SEC = 0.5;

// How far short of the catalogue's length a track may stop and still count as
// played to the end. The catalogue's length and the decoded file's can differ
// by a second or two.
const END_TOLERANCE_SEC = 5;

// The single-bani player's stall rules (useTrackPlayer), kept identical: a
// Stopped/None this soon after asking to play is the reset before it, not the
// listener stopping; and a buffer that has not refilled in this long is kicked.
const PLAY_REQUEST_GRACE_MS = 2000;
const BUFFER_WATCHDOG_MS = 5000;

const queueIdFor = (entry) => `${entry.baniId}:${entry.track.id}`;

const sameRunTracks = (entries, run, queued) =>
  run.length === queued.length && run.every((i, n) => entries[i]?.track?.id === queued[n]);

/**
 * Continuous playback for a pothi.
 *
 * Every bani of a run (see `audioRunFrom`) goes into the player's OWN queue in
 * one go, rather than one track at a time from JavaScript. The player then
 * moves to the next bani natively, which keeps working with the screen locked
 * — Android suspends JavaScript timers in the background, so a JS-driven
 * "track ended, load the next" would stall there — and the lock-screen next /
 * previous buttons, already wired to skipToNext / skipToPrevious in
 * TrackPlayerService, step through the banis.
 *
 * The single-bani player's hook (useTrackPlayer) is deliberately not reused: its
 * fast-seek and reconnect paths reset the player and add ONE track back, which
 * would drop the rest of the pothi from the queue.
 *
 * @param {object} p
 * @param {Array} p.entries `buildPothiPlaylist` output.
 * @param {(baniId: number) => string} p.titleFor the bani's name for the
 *   notification and lock screen.
 * @param {string} p.albumTitle the pothi's name, shown under it there.
 * @param {boolean} p.enabled whether audio is on for the screen; a stall is
 *   only resumed while it is.
 */
const usePothiPlayer = ({ entries, titleFor, albumTitle, enabled }) => {
  const playbackState = usePlaybackState();
  const progress = useProgress(250);
  const speed = useSelector((state) => state.audioPlaybackSpeed) || 1;

  // Entry indexes in the queue, the queue position playing, and the bani
  // without audio a finished run stopped at.
  const [run, setRun] = useState([]);
  const [queueIndex, setQueueIndex] = useState(null);
  const [stoppedAt, setStoppedAt] = useState(null);

  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const runRef = useRef(run);
  runRef.current = run;
  // Track ids as they were queued, to notice a reciter or length change.
  const queuedIdsRef = useRef([]);
  // Set while this hook resets the player, so the queue-ended event that a
  // reset can raise is not mistaken for the run finishing.
  const resettingRef = useRef(false);
  // Whether the listener means the audio to be playing, so a buffer stall in
  // the middle of a bani resumes by itself and a pause does not.
  const wantsPlayRef = useRef(false);
  const playRequestedAtRef = useRef(0);

  // Only this pothi's queue counts: the player is app-wide, and a state left by
  // something else must not show as the pothi playing.
  const isQueued = run.length > 0;
  const isPlaying = isQueued && playbackState?.state === State.Playing;
  const isBuffering =
    isQueued &&
    (playbackState?.state === State.Buffering || playbackState?.state === State.Loading);

  const requestPlay = useCallback(() => {
    playRequestedAtRef.current = Date.now();
    wantsPlayRef.current = true;
    return TrackPlayer.play();
  }, []);

  useEffect(() => {
    const state = playbackState?.state;
    if (state === State.Playing) {
      wantsPlayRef.current = true;
    } else if (state === State.Paused) {
      wantsPlayRef.current = false;
    } else if (
      (state === State.Stopped || state === State.None) &&
      Date.now() - playRequestedAtRef.current > PLAY_REQUEST_GRACE_MS
    ) {
      wantsPlayRef.current = false;
    }
  }, [playbackState?.state]);

  // The buffer refilled after a stall mid-play: carry on at once.
  useEffect(() => {
    if (!enabled || !isQueued || playbackState?.state !== State.Ready) return;
    if (wantsPlayRef.current) TrackPlayer.play().catch(() => {});
  }, [enabled, isQueued, playbackState?.state]);

  // Some Android players never report Ready after a stall; kick it anyway.
  useEffect(() => {
    if (!enabled || !isQueued || playbackState?.state !== State.Buffering) return undefined;
    if (!wantsPlayRef.current) return undefined;
    const timer = setTimeout(() => TrackPlayer.play().catch(() => {}), BUFFER_WATCHDOG_MS);
    return () => clearTimeout(timer);
  }, [enabled, isQueued, playbackState?.state]);

  const clear = useCallback(() => {
    setRun([]);
    setQueueIndex(null);
    queuedIdsRef.current = [];
  }, []);

  const resetPlayer = useCallback(async () => {
    resettingRef.current = true;
    try {
      await TrackPlayer.reset();
    } finally {
      resettingRef.current = false;
    }
  }, []);

  useEffect(() => {
    const subs = [
      TrackPlayer.addEventListener(Event.PlaybackActiveTrackChanged, ({ index }) => {
        if (resettingRef.current) return;
        setQueueIndex(Number.isInteger(index) ? index : null);
      }),
      TrackPlayer.addEventListener(Event.PlaybackQueueEnded, ({ track, position }) => {
        // Only the LAST bani played to its end finishes the run. `track` is null
        // when the queue was empty, and a reset can raise this event too — even
        // after `resettingRef` has cleared, since native events arrive late.
        const queued = runRef.current;
        if (resettingRef.current || track == null || queued.length === 0) return;
        if (track !== queued.length - 1) return;
        const lastLength = Number(entriesRef.current[queued[track]]?.track?.trackLengthSec) || 0;
        if (lastLength > 0 && Number(position) < lastLength - END_TOLERANCE_SEC) return;
        setStoppedAt(missingAfterRun(entriesRef.current, queued));
        clear();
      }),
    ];
    return () => subs.forEach((sub) => sub.remove());
  }, [clear]);

  const toPlayerTrack = useCallback(
    async (entry) => {
      const { baniId, track } = entry;
      // A downloaded file plays offline and seeks instantly; one that has gone
      // missing from disk falls back to the stream.
      const hasLocal = track.localPath ? await exists(track.localPath).catch(() => false) : false;
      const url = hasLocal ? track.localPath : track.audioUrl;
      return {
        id: queueIdFor(entry),
        url: formatUrlForTrackPlayer(url),
        title: titleFor(baniId),
        artist: track.displayName,
        album: albumTitle,
        artwork: require("../../../images/sundar_gutka_icon.png"),
        // RNTP reads `duration`, so the slider has a length before the file has.
        duration: track.trackLengthSec,
        ...(/\.m4a(\?|$)/i.test(url) ? { contentType: "audio/mp4" } : {}),
      };
    },
    [titleFor, albumTitle]
  );

  /**
   * Play from the bani at `entryIndex` (or the first after it with audio).
   * Returns false when nothing from there on has a recording.
   */
  const startAt = useCallback(
    async (entryIndex, { position = 0, autoplay = true } = {}) => {
      const list = entriesRef.current;
      const nextRun = audioRunFrom(list, entryIndex);
      if (nextRun.length === 0) return false;
      try {
        await TrackPlayerSetup();
        if (!getTrackPlayerState().isInitialized) return false;
        const tracks = await Promise.all(nextRun.map((i) => toPlayerTrack(list[i])));
        await resetPlayer();
        await TrackPlayer.add(tracks);
        queuedIdsRef.current = nextRun.map((i) => list[i].track.id);
        setRun(nextRun);
        setQueueIndex(0);
        setStoppedAt(null);
        if (position > 0) await TrackPlayer.seekTo(position);
        await TrackPlayer.setRate(speed);
        if (autoplay) await requestPlay();
        return true;
      } catch (error) {
        handlePlayerError("starting pothi playback", error, { reportMissing: true });
        return false;
      }
    },
    [toPlayerTrack, resetPlayer, speed, requestPlay]
  );

  const currentEntryIndex = queueIndex != null && run.length > 0 ? run[queueIndex] ?? null : null;
  // The bani playing's length, judged as the single-bani player judges it.
  const duration = shownDuration(
    progress.duration,
    entries[currentEntryIndex]?.track?.trackLengthSec
  );
  // The run on one clock, and where playback is on it.
  const timeline = useMemo(
    () => runTimeline(entries, run, { index: currentEntryIndex, length: duration }),
    [entries, run, currentEntryIndex, duration]
  );
  const playingPart = queueIndex != null ? timeline.parts[queueIndex] : null;
  const position = playingPart ? playingPart.start + (Number(progress.position) || 0) : 0;

  // A reciter chosen, or the bani length changed, while a run is queued: the
  // queue holds the old files. Rebuild it from the bani playing. Its position
  // carries over only when its own recording did not change — a second into one
  // reciter is not the same line in another.
  useEffect(() => {
    if (run.length === 0 || currentEntryIndex == null) return;
    if (sameRunTracks(entries, run, queuedIdsRef.current)) return;
    const playingChanged =
      entries[currentEntryIndex]?.track?.id !== queuedIdsRef.current[queueIndex];
    startAt(currentEntryIndex, {
      position: playingChanged ? 0 : progress.position,
      autoplay: isPlaying,
    });
    // Only the playlist changing should trigger a rebuild, not every tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries]);

  useEffect(() => {
    if (run.length > 0) TrackPlayer.setRate(speed).catch(() => {});
  }, [speed, run.length]);

  /**
   * Take up this pothi's run when it is still the player's queue — the screen
   * was left (which pauses it, as leaving a bani does) and opened again — so
   * it carries on where it was instead of starting over, the way the bani
   * player keeps the track it finds loaded. Returns whether it did.
   */
  const adoptQueue = useCallback(async () => {
    if (runRef.current.length > 0 || !getTrackPlayerState().isInitialized) return false;
    try {
      const [queue, active] = await Promise.all([
        TrackPlayer.getQueue(),
        TrackPlayer.getActiveTrackIndex(),
      ]);
      if (!queue?.length || !Number.isInteger(active) || queue[0].album !== albumTitle) {
        return false;
      }
      const list = entriesRef.current;
      const first = list.findIndex((entry) => entry.track && queueIdFor(entry) === queue[0].id);
      if (first < 0) return false;
      const candidate = audioRunFrom(list, first);
      const matches =
        candidate.length === queue.length &&
        candidate.every((i, n) => queueIdFor(list[i]) === queue[n].id);
      if (!matches) return false;
      queuedIdsRef.current = candidate.map((i) => list[i].track.id);
      setRun(candidate);
      setQueueIndex(active);
      setStoppedAt(null);
      return true;
    } catch (_) {
      // the queue could not be read; the pothi starts afresh when played
      return false;
    }
  }, [albumTitle]);

  /** Carry on the queued run, or start one: after a stop at a bani without
   * audio, from the bani after it — or from the top, when none after it has. */
  const play = useCallback(async () => {
    try {
      if (runRef.current.length > 0) {
        await requestPlay();
        return;
      }
      const from = stoppedAt != null ? stoppedAt + 1 : 0;
      if (!(await startAt(from)) && from > 0) await startAt(0);
    } catch (error) {
      handlePlayerError("playing pothi", error);
    }
  }, [requestPlay, startAt, stoppedAt]);

  const toggle = useCallback(async () => {
    if (!isPlaying) {
      await play();
      return;
    }
    try {
      await TrackPlayer.pause();
    } catch (error) {
      handlePlayerError("pausing pothi playback", error);
    }
  }, [isPlaying, play]);

  /**
   * Seek on the run's combined clock: within the bani playing, or into another
   * bani of the run, kept clear of that bani's last frame. `skip` with a start
   * position keeps the play / pause state on both platforms.
   */
  const seekTo = useCallback(
    async (seconds) => {
      const at = locateOnTimeline(timeline, seconds);
      if (runRef.current.length === 0 || !at) return;
      const { length } = timeline.parts[at.queueIndex];
      const max = length > END_GUARD_SEC ? length - END_GUARD_SEC : Infinity;
      const offset = Math.min(at.offset, max);
      try {
        if (at.queueIndex === queueIndex) {
          await TrackPlayer.seekTo(offset);
        } else {
          await TrackPlayer.skip(at.queueIndex, offset);
          // Set now rather than on the track-changed event, so the dot does not
          // place the new bani's position on the old bani's stretch meanwhile.
          setQueueIndex(at.queueIndex);
        }
      } catch (error) {
        handlePlayerError("seeking pothi playback", error);
      }
    },
    [timeline, queueIndex]
  );

  const seekBy = useCallback((delta) => seekTo(position + delta), [seekTo, position]);

  /** Jump to a bani: within the queued run when it is there, else a new run. */
  const playEntry = useCallback(
    async (entryIndex) => {
      const at = runRef.current.indexOf(entryIndex);
      if (at < 0) return startAt(entryIndex);
      try {
        await TrackPlayer.skip(at);
        await requestPlay();
        return true;
      } catch (error) {
        handlePlayerError("skipping pothi bani", error);
        return false;
      }
    },
    [startAt, requestPlay]
  );

  const close = useCallback(async () => {
    try {
      await resetPlayer();
    } catch (error) {
      handlePlayerError("closing pothi playback", error);
    }
    clear();
    setStoppedAt(null);
  }, [resetPlayer, clear]);

  return useMemo(
    () => ({
      run,
      currentEntryIndex,
      stoppedAt,
      isActive: isQueued,
      isPlaying,
      isBuffering,
      progress,
      timeline,
      position,
      startAt,
      adoptQueue,
      play,
      playEntry,
      toggle,
      seekTo,
      seekBy,
      close,
    }),
    [
      isQueued,
      run,
      currentEntryIndex,
      stoppedAt,
      isPlaying,
      isBuffering,
      progress,
      timeline,
      position,
      startAt,
      adoptQueue,
      play,
      playEntry,
      toggle,
      seekTo,
      seekBy,
      close,
    ]
  );
};

export default usePothiPlayer;
