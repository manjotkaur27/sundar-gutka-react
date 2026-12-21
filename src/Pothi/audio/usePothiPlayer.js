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
import {
  audioRunFrom,
  locateOnTimeline,
  missingAfterRun,
  queueIdFor,
  runTimeline,
} from "./pothiPlaylist";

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

// A seek shows where it is going at once, as the bani player's slider does: the
// dot and clock stay on the target until the player's own position comes within
// this many seconds of it, or for this long after the seek is made.
const SEEK_ARRIVED_SEC = 1.2;
const SEEK_SETTLE_MS = 2200;

const sameRunTracks = (entries, run, queued) =>
  run.length === queued.length && run.every((i, n) => entries[i]?.track?.id === queued[n]);

const sameIndexes = (a, b) => a.length === b.length && a.every((value, n) => value === b[n]);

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
 * @param {{ fromEntry: number, atEntry: number, position: number }|null}
 *   [p.resumePoint] where this pothi's audio was left: Play takes it up there,
 *   in the run that starts at `fromEntry`, rather than at the first bani.
 */
const usePothiPlayer = ({ entries, titleFor, albumTitle, enabled, resumePoint = null }) => {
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
  // Set together with the state, as well as on render, so a queue change or a
  // seek made straight after another sees what the first one left.
  const runRef = useRef(run);
  runRef.current = run;
  const queueIndexRef = useRef(queueIndex);
  queueIndexRef.current = queueIndex;
  const progressRef = useRef(progress);
  progressRef.current = progress;
  // Track ids as they were queued, to notice a Sevadar or length change.
  const queuedIdsRef = useRef([]);
  // Set while this hook resets the player, so the queue-ended event that a
  // reset can raise is not mistaken for the run finishing.
  const resettingRef = useRef(false);
  // Whether the listener means the audio to be playing, so a buffer stall in
  // the middle of a bani resumes by itself and a pause does not.
  const wantsPlayRef = useRef(false);
  const playRequestedAtRef = useRef(0);
  // Changes to the queue (a new run, a Sevadar swapped in, closing) run one at
  // a time and in order, so two quick changes never interleave their steps.
  const queueOpsRef = useRef(Promise.resolve());

  // A seek on its way: the point on the run's clock it goes to, shown in place
  // of the player's position until the player gets there.
  const [seekTarget, setSeekTarget] = useState(null);
  const seekTargetRef = useRef(null);
  const seekClearTimerRef = useRef(null);
  // Seeks are made one at a time; one asked for meanwhile replaces any other
  // still waiting, so a run of taps lands once, on the last.
  const pendingSeekRef = useRef(null);
  const seekInFlightRef = useRef(false);
  const seekResumedAtRef = useRef(0);
  // For sync scroll: the last seek, as seconds into its bani. `ts` tells one
  // seek from the next, even two to the same point.
  const [seekSync, setSeekSync] = useState(null);
  const seekCountRef = useRef(0);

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

  const showQueue = useCallback((nextRun, nextIndex) => {
    runRef.current = nextRun;
    queueIndexRef.current = nextIndex;
    setRun(nextRun);
    setQueueIndex(nextIndex);
  }, []);

  const clearSeekTarget = useCallback(() => {
    clearTimeout(seekClearTimerRef.current);
    seekTargetRef.current = null;
    setSeekTarget(null);
  }, []);

  const clear = useCallback(() => {
    showQueue([], null);
    queuedIdsRef.current = [];
    pendingSeekRef.current = null;
    clearSeekTarget();
  }, [showQueue, clearSeekTarget]);

  useEffect(() => () => clearTimeout(seekClearTimerRef.current), []);

  const resetPlayer = useCallback(async () => {
    resettingRef.current = true;
    try {
      await TrackPlayer.reset();
    } finally {
      resettingRef.current = false;
    }
  }, []);

  const enqueue = useCallback((op) => {
    const result = queueOpsRef.current.then(op);
    queueOpsRef.current = result.catch(() => {});
    return result;
  }, []);

  useEffect(() => {
    const subs = [
      TrackPlayer.addEventListener(Event.PlaybackActiveTrackChanged, ({ index }) => {
        if (resettingRef.current) return;
        const next = Number.isInteger(index) ? index : null;
        queueIndexRef.current = next;
        setQueueIndex(next);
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
   * Put a run in the player's queue, `position` seconds into its bani at queue
   * position `at`. Returns whether it did.
   */
  const loadRun = useCallback(
    async (nextRun, { at = 0, position = 0, autoplay = true } = {}) => {
      const list = entriesRef.current;
      try {
        await TrackPlayerSetup();
        if (!getTrackPlayerState().isInitialized) return false;
        const tracks = await Promise.all(nextRun.map((i) => toPlayerTrack(list[i])));
        await resetPlayer();
        await TrackPlayer.add(tracks);
        if (at > 0) await TrackPlayer.skip(at, position);
        else if (position > 0) await TrackPlayer.seekTo(position);
        queuedIdsRef.current = nextRun.map((i) => list[i].track.id);
        showQueue(nextRun, at);
        setStoppedAt(null);
        await TrackPlayer.setRate(speed);
        if (autoplay) await requestPlay();
        return true;
      } catch (error) {
        handlePlayerError("starting pothi playback", error, { reportMissing: true });
        return false;
      }
    },
    [toPlayerTrack, resetPlayer, showQueue, speed, requestPlay]
  );

  /**
   * Play the run from the bani at `entryIndex` (or the first after it with
   * audio): from its start, or `position` seconds into `atEntry` when that bani
   * is in the run. Returns false when nothing from there on has a recording.
   */
  const startAt = useCallback(
    (entryIndex, { atEntry = null, position = 0, autoplay = true } = {}) =>
      enqueue(() => {
        const nextRun = audioRunFrom(entriesRef.current, entryIndex);
        if (nextRun.length === 0) return false;
        const at = atEntry == null ? 0 : nextRun.indexOf(atEntry);
        return loadRun(nextRun, {
          at: Math.max(0, at),
          position: at < 0 ? 0 : position,
          autoplay,
        });
      }),
    [enqueue, loadRun]
  );

  /**
   * A Sevadar chosen, or the bani length changed, while a run is queued: the
   * queue holds the old files. Only the banis that changed are swapped, in
   * place, so the run keeps every bani it had and the one playing plays on.
   * When the one playing changed, or the run itself did (a length with no
   * recording for one of its banis), the run is queued again from its first
   * bani and picks up at the bani playing. Its position carries over only when
   * its own recording did not change — a second into one Sevadar is not the
   * same line in another.
   */
  const syncQueue = useCallback(async () => {
    const queued = runRef.current;
    const list = entriesRef.current;
    if (queued.length === 0 || sameRunTracks(list, queued, queuedIdsRef.current)) return;
    const resume = wantsPlayRef.current;
    const playingAt = queueIndexRef.current ?? 0;
    const playingEntry = queued[playingAt];
    const oldIds = queuedIdsRef.current;
    const changed = queued.map((i, n) => list[i]?.track?.id !== oldIds[n]);
    const nextRun = audioRunFrom(list, queued[0]);
    try {
      if (sameIndexes(nextRun, queued) && !changed[playingAt]) {
        const ids = [...oldIds];
        /* eslint-disable no-await-in-loop -- each swap shifts the queue; they run in order */
        for (let n = 0; n < queued.length; n += 1) {
          if (changed[n]) {
            const track = await toPlayerTrack(list[queued[n]]);
            // In before the old file, then the old file out: neither touches
            // the bani playing, on either platform, and both indexes stay in
            // range when the bani is the last.
            await TrackPlayer.add(track, n);
            await TrackPlayer.remove(n + 1);
            ids[n] = list[queued[n]].track.id;
          }
        }
        /* eslint-enable no-await-in-loop */
        queuedIdsRef.current = ids;
        const active = await TrackPlayer.getActiveTrackIndex();
        if (Number.isInteger(active)) showQueue(queued, active);
        return;
      }
      const keepsPlaying = nextRun.includes(playingEntry);
      const fromRun = keepsPlaying ? nextRun : audioRunFrom(list, playingEntry);
      if (fromRun.length === 0) {
        await resetPlayer();
        setStoppedAt(list[playingEntry] && !list[playingEntry].track ? playingEntry : null);
        clear();
        return;
      }
      const sameTrack = keepsPlaying && list[playingEntry].track.id === oldIds[playingAt];
      await loadRun(fromRun, {
        at: keepsPlaying ? fromRun.indexOf(playingEntry) : 0,
        position: sameTrack ? Number(progressRef.current.position) || 0 : 0,
        autoplay: resume,
      });
    } catch (error) {
      handlePlayerError("updating pothi playback", error);
    }
  }, [toPlayerTrack, showQueue, resetPlayer, clear, loadRun]);

  useEffect(() => {
    if (runRef.current.length === 0) return;
    if (sameRunTracks(entries, runRef.current, queuedIdsRef.current)) return;
    enqueue(syncQueue);
  }, [entries, enqueue, syncQueue]);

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
  const timelineRef = useRef(timeline);
  timelineRef.current = timeline;
  const playingPart = queueIndex != null ? timeline.parts[queueIndex] : null;
  const playerPosition = playingPart ? playingPart.start + (Number(progress.position) || 0) : 0;
  const playerPositionRef = useRef(playerPosition);
  playerPositionRef.current = playerPosition;
  const position = seekTarget ?? playerPosition;

  // The player has reached the seek: show its own position again.
  useEffect(() => {
    if (seekTarget == null || seekInFlightRef.current || pendingSeekRef.current != null) return;
    if (Math.abs(playerPosition - seekTarget) <= SEEK_ARRIVED_SEC) clearSeekTarget();
  }, [playerPosition, seekTarget, clearSeekTarget]);

  useEffect(() => {
    if (run.length > 0) TrackPlayer.setRate(speed).catch(() => {});
  }, [speed, run.length]);

  /**
   * Take up this pothi's run when it is still the player's queue — the screen
   * was closed and opened again — so it carries on where it was instead of
   * starting over, the way the bani player keeps the track it finds loaded.
   * Returns whether it did.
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
      showQueue(candidate, active);
      setStoppedAt(null);
      return true;
    } catch (_) {
      // the queue could not be read; the pothi starts afresh when played
      return false;
    }
  }, [albumTitle, showQueue]);

  /**
   * Carry on the queued run, or start one: where this pothi's audio was left
   * when that is known; after a stop at a bani without audio, from the bani
   * after it — or from the top, when none after it has.
   */
  const play = useCallback(async () => {
    try {
      if (runRef.current.length > 0) {
        await requestPlay();
        return;
      }
      if (stoppedAt == null && resumePoint) {
        const { fromEntry, atEntry, position: offset } = resumePoint;
        if (await startAt(fromEntry, { atEntry, position: offset })) return;
      }
      const from = stoppedAt != null ? stoppedAt + 1 : 0;
      if (!(await startAt(from)) && from > 0) await startAt(0);
    } catch (error) {
      handlePlayerError("playing pothi", error);
    }
  }, [requestPlay, startAt, stoppedAt, resumePoint]);

  const toggle = useCallback(async () => {
    if (!isPlaying) {
      await play();
      return;
    }
    try {
      wantsPlayRef.current = false;
      await TrackPlayer.pause();
    } catch (error) {
      handlePlayerError("pausing pothi playback", error);
    }
  }, [isPlaying, play]);

  // Applies the seeks waiting, one at a time, always the latest. Within a bani
  // it seeks; into another bani of the run it skips there with a start
  // position. Android (and at times iOS) goes to Paused after a seek even mid
  // play, as the bani player notes, so audio that was playing when the seeks
  // began is played again once they land.
  const runSeeks = useCallback(async () => {
    if (seekInFlightRef.current) return;
    seekInFlightRef.current = true;
    try {
      /* eslint-disable no-await-in-loop -- seeks are coalesced and applied one at a time on purpose */
      // Again for a seek asked for while the last one's play was on its way.
      while (pendingSeekRef.current != null && runRef.current.length > 0) {
        // A seek straight after another counts as playing even if that one's
        // Paused has arrived before its play.
        const resume =
          wantsPlayRef.current || Date.now() - seekResumedAtRef.current < PLAY_REQUEST_GRACE_MS;
        while (pendingSeekRef.current != null && runRef.current.length > 0) {
          const target = pendingSeekRef.current;
          pendingSeekRef.current = null;
          const clock = timelineRef.current;
          const at = locateOnTimeline(clock, target);
          const part = at && clock.parts[at.queueIndex];
          if (part) {
            const max = part.length > END_GUARD_SEC ? part.length - END_GUARD_SEC : Infinity;
            const offset = Math.min(at.offset, max);
            seekCountRef.current += 1;
            setSeekSync({
              ts: seekCountRef.current,
              position: offset,
              bani: entriesRef.current[part.index]?.baniId ?? null,
            });
            if (at.queueIndex === queueIndexRef.current) {
              await TrackPlayer.seekTo(offset);
            } else {
              await TrackPlayer.skip(at.queueIndex, offset);
              // Set now rather than on the track-changed event, so the dot does
              // not place the new bani's position on the old bani's stretch.
              queueIndexRef.current = at.queueIndex;
              setQueueIndex(at.queueIndex);
            }
          }
        }
        if (resume && runRef.current.length > 0) {
          seekResumedAtRef.current = Date.now();
          await requestPlay();
        }
      }
      /* eslint-enable no-await-in-loop */
    } catch (error) {
      pendingSeekRef.current = null;
      handlePlayerError("seeking pothi playback", error);
    } finally {
      seekInFlightRef.current = false;
      clearTimeout(seekClearTimerRef.current);
      seekClearTimerRef.current = setTimeout(clearSeekTarget, SEEK_SETTLE_MS);
    }
  }, [requestPlay, clearSeekTarget]);

  /** Seek on the run's combined clock, kept within the run. */
  const seekTo = useCallback(
    async (seconds) => {
      if (runRef.current.length === 0) return;
      const target = Math.min(Math.max(0, Number(seconds) || 0), timelineRef.current.total);
      pendingSeekRef.current = target;
      seekTargetRef.current = target;
      setSeekTarget(target);
      await runSeeks();
    },
    [runSeeks]
  );

  // From where the last seek is going, so taps in a row add up.
  const seekBy = useCallback(
    (delta) => seekTo((seekTargetRef.current ?? playerPositionRef.current) + delta),
    [seekTo]
  );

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

  const close = useCallback(
    () =>
      enqueue(async () => {
        try {
          await resetPlayer();
        } catch (error) {
          handlePlayerError("closing pothi playback", error);
        }
        clear();
        setStoppedAt(null);
      }),
    [enqueue, resetPlayer, clear]
  );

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
      seekSync,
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
      seekSync,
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
