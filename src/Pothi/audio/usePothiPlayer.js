import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import TrackPlayer, {
  Event,
  State,
  usePlaybackState,
  useProgress,
} from "react-native-track-player";
import { useSelector } from "react-redux";
import { onLocalSwap } from "@common/localAudioSwap";
import { TrackPlayerSetup, getTrackPlayerState, handlePlayerError } from "@common/TrackPlayerUtils";
import { shownDuration } from "../../ReaderScreen/components/AudioPlayer/utils/trackDuration";
import { locateOnTimeline, pothiTimeline, queueIdFor } from "./pothiPlaylist";
import {
  NO_AUDIO_CLIP_SEC,
  applyPothiChanges,
  readPothiQueue,
  runQueueOp,
  sameSlots,
  slotOf,
  toPlayerTrack,
} from "./pothiQueue";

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

// How long a seek into another bani waits for the player to have that bani's
// file length, checking this often: a file on the phone has it within a tenth
// of a second, a stream once its start has loaded.
const FILE_LENGTH_WAIT_MS = 10000;
const FILE_LENGTH_POLL_MS = 100;

// How far the player's length may differ from the catalogue's and still be
// taken as the file's, rather than a length left from the bani before.
const FILE_LENGTH_TOLERANCE = 0.1;

const wait = (ms) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * A seek into a bani other than the one playing is placed by the catalogue's
 * length, which can run past the file's own: dragged to the end, it lands at or
 * past the file's last frame, where Android's player reports playing and never
 * reaches the end (a catalogue length 0.4 s longer than its file did this). So
 * once the player has the file's length, a seek that landed in its last stretch
 * is pulled back to `END_GUARD_SEC` short of the end — the single-bani player's
 * rule — and plays out from there.
 *
 * @param {number} offset where the seek put the bani.
 * @param {number} catalogueSec the bani's catalogue length.
 * @param {() => boolean} isCurrent false once another seek or bani has taken over.
 * @returns {Promise<boolean>} whether it pulled the seek back.
 */
const keepClearOfFileEnd = async (offset, catalogueSec, isCurrent) => {
  /* eslint-disable no-await-in-loop -- polls the player until it has the file's length */
  for (let waited = 0; waited <= FILE_LENGTH_WAIT_MS; waited += FILE_LENGTH_POLL_MS) {
    if (!isCurrent()) return false;
    const length = Number((await TrackPlayer.getProgress())?.duration) || 0;
    if (length > 0 && Math.abs(length - catalogueSec) <= catalogueSec * FILE_LENGTH_TOLERANCE) {
      const last = Math.max(0, length - END_GUARD_SEC);
      if (offset <= last || !isCurrent()) return false;
      await TrackPlayer.seekTo(last);
      return true;
    }
    await wait(FILE_LENGTH_POLL_MS);
  }
  /* eslint-enable no-await-in-loop */
  return false;
};

/**
 * Continuous playback for a pothi.
 *
 * Every bani of the pothi goes into the player's OWN queue in one go, in the
 * pothi's order — a bani without a recording as its ting — rather than one
 * track at a time from JavaScript. The player then moves to the next bani
 * natively, which keeps working with the screen locked — Android suspends
 * JavaScript timers in the background, so a JS-driven "track ended, load the
 * next" would stall there — and the lock-screen next / previous buttons,
 * already wired to skipToNext / skipToPrevious in TrackPlayerService, step
 * through the banis.
 *
 * The single-bani player's hook (useTrackPlayer) is deliberately not reused: its
 * fast-seek and reconnect paths reset the player and add ONE track back, which
 * would drop the rest of the pothi from the queue.
 *
 * @param {object} p
 * @param {Array} p.entries `buildPothiPlaylist` output.
 * @param {(baniId: number) => string} p.titleFor the bani's name for the
 *   notification and lock screen.
 * @param {string} p.pothiId the pothi, carried on its tracks.
 * @param {string} p.albumTitle the pothi's name, shown under it there.
 * @param {boolean} p.enabled whether audio is on for the screen; a stall is
 *   only resumed while it is.
 * @param {{ atEntry: number, position: number }|null} [p.resumePoint] where
 *   this pothi's audio was left: Play takes it up there rather than at the
 *   first bani.
 */
const usePothiPlayer = ({
  entries,
  pothiId,
  titleFor,
  albumTitle,
  enabled,
  resumePoint = null,
}) => {
  const playbackState = usePlaybackState();
  const progress = useProgress(250);
  const speed = useSelector((state) => state.audioPlaybackSpeed) || 1;

  // Each queue position's slot, and the queue position playing.
  const [slots, setSlots] = useState([]);
  const [queueIndex, setQueueIndex] = useState(null);

  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  // Set together with the state, as well as on render, so a queue change or a
  // seek made straight after another sees what the first one left.
  const slotsRef = useRef(slots);
  slotsRef.current = slots;
  const queueIndexRef = useRef(queueIndex);
  queueIndexRef.current = queueIndex;
  // Set while this hook resets the player, so the queue-ended event that a
  // reset can raise is not mistaken for the pothi finishing.
  const resettingRef = useRef(false);
  // Whether the listener means the audio to be playing, so a buffer stall in
  // the middle of a bani resumes by itself and a pause does not.
  const wantsPlayRef = useRef(false);
  const playRequestedAtRef = useRef(0);

  // A seek on its way: the point on the bar it goes to, shown in place of the
  // player's position until the player gets there.
  const [seekTarget, setSeekTarget] = useState(null);
  const seekTargetRef = useRef(null);
  const seekClearTimerRef = useRef(null);
  // Seeks are made one at a time; one asked for meanwhile replaces any other
  // still waiting, so a run of taps lands once, on the last.
  const pendingSeekRef = useRef(null);
  const seekInFlightRef = useRef(false);
  const seekResumedAtRef = useRef(0);
  // Counts the seeks made, so a check left from one stops once another is made,
  // or the queue is cleared, or the screen closes.
  const seekRunRef = useRef(0);
  // For sync scroll: the last seek, as seconds into its bani. `ts` tells one
  // seek from the next, even two to the same point.
  const [seekSync, setSeekSync] = useState(null);
  const seekCountRef = useRef(0);

  // Only this pothi's queue counts: the player is app-wide, and a state left by
  // something else must not show as the pothi playing.
  const isQueued = slots.length > 0;

  // The bani playing, found by what it is: while the pothi changes, the queue
  // can for a moment hold its banis in their old places.
  const playingSlot = queueIndex != null ? slots[queueIndex] : null;
  const currentEntryIndex = useMemo(() => {
    if (!playingSlot) return null;
    const index = entries.findIndex((entry) => String(entry.baniId) === playingSlot.baniId);
    return index < 0 ? null : index;
  }, [entries, playingSlot]);
  // The bani playing has no recording: its ting sounds, then the wait.
  const onNoAudio = currentEntryIndex != null && !entries[currentEntryIndex].track;
  const onNoAudioRef = useRef(onNoAudio);
  onNoAudioRef.current = onNoAudio;

  // The wait after a ting is not audio playing, so Play shows: a tap goes on.
  const isPlaying = isQueued && !onNoAudio && playbackState?.state === State.Playing;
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

  const showQueue = useCallback((nextSlots, nextIndex) => {
    slotsRef.current = nextSlots;
    queueIndexRef.current = nextIndex;
    setSlots(nextSlots);
    setQueueIndex(nextIndex);
  }, []);

  const clearSeekTarget = useCallback(() => {
    clearTimeout(seekClearTimerRef.current);
    seekTargetRef.current = null;
    setSeekTarget(null);
  }, []);

  const clear = useCallback(() => {
    showQueue([], null);
    pendingSeekRef.current = null;
    seekRunRef.current += 1;
    clearSeekTarget();
  }, [showQueue, clearSeekTarget]);

  useEffect(
    () => () => {
      clearTimeout(seekClearTimerRef.current);
      seekRunRef.current += 1;
    },
    []
  );

  const resetPlayer = useCallback(async () => {
    resettingRef.current = true;
    try {
      await TrackPlayer.reset();
    } finally {
      resettingRef.current = false;
    }
  }, []);

  // Changes to the queue (the pothi queued, a Sevadar swapped in, closing) run
  // one at a time and in order — with the keeper's too — so two quick changes
  // never interleave steps.
  const enqueue = runQueueOp;

  useEffect(() => {
    const subs = [
      TrackPlayer.addEventListener(Event.PlaybackActiveTrackChanged, ({ index }) => {
        if (resettingRef.current) return;
        const next = Number.isInteger(index) ? index : null;
        queueIndexRef.current = next;
        setQueueIndex(next);
      }),
      TrackPlayer.addEventListener(Event.PlaybackQueueEnded, ({ track, position }) => {
        // Only the queue's LAST item played to its end finishes the pothi.
        // `track` is null when the queue was empty, and a reset can raise this
        // event too — even after `resettingRef` has cleared, since native
        // events arrive late.
        const queued = slotsRef.current;
        if (resettingRef.current || track == null || queued.length === 0) return;
        if (track !== queued.length - 1) return;
        const last = entriesRef.current.find(
          (entry) => String(entry.baniId) === queued[track].baniId
        );
        const lastLength = Number(last?.track?.trackLengthSec) || 0;
        if (last?.track && lastLength > 0 && Number(position) < lastLength - END_TOLERANCE_SEC) {
          return;
        }
        clear();
      }),
    ];
    return () => subs.forEach((sub) => sub.remove());
  }, [clear]);

  // A bani's file played in place of its stream — by the swap below, or by the
  // app-wide move onto downloads — is told to sync scroll as a seek, so the
  // highlight holds its line through the reload.
  useEffect(
    () =>
      onLocalSwap(({ track, position }) => {
        if (slotsRef.current.length === 0) return;
        const entry = entriesRef.current.find(
          (candidate) => candidate?.track && queueIdFor(candidate) === track.id
        );
        if (!entry) return;
        seekCountRef.current += 1;
        setSeekSync({ ts: seekCountRef.current, position, bani: entry.baniId });
      }),
    []
  );

  const trackFor = useCallback(
    (entry) => toPlayerTrack(entry, { pothiId, albumTitle, titleFor }),
    [pothiId, albumTitle, titleFor]
  );

  /**
   * Put the whole pothi in the player's queue, `position` seconds into the bani
   * at `at`. Returns whether it did.
   */
  const loadPothi = useCallback(
    async ({ at = 0, position = 0, autoplay = true } = {}) => {
      const list = entriesRef.current;
      try {
        await TrackPlayerSetup();
        if (!getTrackPlayerState().isInitialized) return false;
        const tracks = await Promise.all(list.map(trackFor));
        await resetPlayer();
        await TrackPlayer.add(tracks);
        if (at > 0) await TrackPlayer.skip(at, position);
        else if (position > 0) await TrackPlayer.seekTo(position);
        showQueue(list.map(slotOf), at);
        await TrackPlayer.setRate(speed);
        if (autoplay) await requestPlay();
        return true;
      } catch (error) {
        handlePlayerError("starting pothi playback", error, {
          reportMissing: true,
        });
        return false;
      }
    },
    [trackFor, resetPlayer, showQueue, speed, requestPlay]
  );

  /**
   * Play the pothi from the bani at `entryIndex`, `position` seconds into it.
   * Returns false when no bani of the pothi has a recording.
   */
  const startAt = useCallback(
    (entryIndex, { position = 0, autoplay = true } = {}) =>
      enqueue(() => {
        const list = entriesRef.current;
        if (!list.some((entry) => entry.track) || !list[entryIndex]) return false;
        return loadPothi({
          at: entryIndex,
          position: list[entryIndex].track ? position : 0,
          autoplay,
        });
      }),
    [enqueue, loadPothi]
  );

  /**
   * The pothi changed under its queue (see applyPothiChanges): the queue is
   * put right around the bani playing, which plays on. It stops when the bani
   * playing has been taken out of the pothi.
   */
  const syncQueue = useCallback(async () => {
    const old = slotsRef.current;
    const list = entriesRef.current;
    if (old.length === 0 || sameSlots(list, old)) return;
    try {
      const active = await TrackPlayer.getActiveTrackIndex();
      if (!Number.isInteger(active) || !old[active]) return;
      const result = await applyPothiChanges({ old, active, list, trackFor });
      if (!result) {
        await resetPlayer();
        clear();
        return;
      }
      showQueue(result.next, result.at);
    } catch (error) {
      handlePlayerError("updating pothi playback", error);
    }
  }, [trackFor, resetPlayer, clear, showQueue]);

  useEffect(() => {
    if (slotsRef.current.length === 0 || sameSlots(entries, slotsRef.current)) return;
    enqueue(syncQueue);
  }, [entries, enqueue, syncQueue]);

  // The bani playing's length, judged as the single-bani player judges it.
  const duration = shownDuration(
    progress.duration,
    entries[currentEntryIndex]?.track?.trackLengthSec
  );
  // The whole pothi on its bar, and where playback is on it. Through a ting and
  // its wait, the dot crosses that bani's slice.
  const timeline = useMemo(
    () => pothiTimeline(entries, { index: currentEntryIndex, length: duration }),
    [entries, currentEntryIndex, duration]
  );
  const timelineRef = useRef(timeline);
  timelineRef.current = timeline;
  const playingPart = currentEntryIndex != null ? timeline.parts[currentEntryIndex] : null;
  let playerPosition = 0;
  if (playingPart) {
    const into = Number(progress.position) || 0;
    playerPosition =
      playingPart.start +
      (playingPart.hasAudio
        ? into
        : (Math.min(into, NO_AUDIO_CLIP_SEC) / NO_AUDIO_CLIP_SEC) * playingPart.length);
  }
  const playerPositionRef = useRef(playerPosition);
  playerPositionRef.current = playerPosition;
  const position = seekTarget ?? playerPosition;

  // The player has reached the seek: show its own position again.
  useEffect(() => {
    if (seekTarget == null || seekInFlightRef.current || pendingSeekRef.current != null) return;
    if (Math.abs(playerPosition - seekTarget) <= SEEK_ARRIVED_SEC) clearSeekTarget();
  }, [playerPosition, seekTarget, clearSeekTarget]);

  useEffect(() => {
    if (slots.length > 0) TrackPlayer.setRate(speed).catch(() => {});
  }, [speed, slots.length]);

  /**
   * Take up this pothi's queue when it is still the player's — the screen was
   * closed and opened again — so it carries on where it was instead of starting
   * over, the way the bani player keeps the track it finds loaded. Anything
   * that changed while the screen was closed (a download finished, a Sevadar
   * chosen, banis added or taken out) is then put right around the bani
   * playing, which plays on. Returns whether it took the queue up.
   */
  const adoptQueue = useCallback(
    () =>
      enqueue(async () => {
        if (slotsRef.current.length > 0 || !getTrackPlayerState().isInitialized) return false;
        try {
          const queued = await readPothiQueue(pothiId);
          if (!queued) return false;
          const inPothi = entriesRef.current.some(
            (entry) => String(entry.baniId) === queued.slots[queued.active].baniId
          );
          if (!inPothi) return false;
          showQueue(queued.slots, queued.active);
          await syncQueue();
          return true;
        } catch (_) {
          // the queue could not be read; the pothi starts afresh when played
          return false;
        }
      }),
    [pothiId, showQueue, enqueue, syncQueue]
  );

  // On from a ting's wait at once: to the next bani, or the pothi's end.
  const goOn = useCallback(async () => {
    const next = (queueIndexRef.current ?? 0) + 1;
    if (next < slotsRef.current.length) {
      await TrackPlayer.skip(next);
      await requestPlay();
      return;
    }
    await enqueue(async () => {
      await resetPlayer();
      clear();
    });
  }, [requestPlay, enqueue, resetPlayer, clear]);

  // Where Play starts a pothi not yet queued: where its audio was left, or its
  // first bani — a bani without audio there sounds its ting first.
  const startIndex = resumePoint && entries[resumePoint.atEntry] ? resumePoint.atEntry : 0;

  /**
   * Carry on the queued pothi — from a ting's wait, on to the next bani — or
   * start it: where its audio was left when that is known, else at its first
   * bani.
   */
  const play = useCallback(async () => {
    try {
      if (slotsRef.current.length > 0) {
        if (onNoAudioRef.current) await goOn();
        else await requestPlay();
        return;
      }
      if (resumePoint) {
        const { atEntry, position: offset } = resumePoint;
        if (await startAt(atEntry, { position: offset })) return;
      }
      await startAt(0);
    } catch (error) {
      handlePlayerError("playing pothi", error);
    }
  }, [requestPlay, goOn, startAt, resumePoint]);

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
  // it seeks; into another bani it skips there with a start position; onto a
  // bani without audio, to its ting. Android (and at times iOS) goes to Paused
  // after a seek even mid play, as the bani player notes, so audio that was
  // playing when the seeks began is played again once they land.
  const runSeeks = useCallback(async () => {
    if (seekInFlightRef.current) return;
    seekInFlightRef.current = true;
    try {
      /* eslint-disable no-await-in-loop -- seeks are coalesced and applied one at a time on purpose */
      // Again for a seek asked for while the last one's play was on its way.
      while (pendingSeekRef.current != null && slotsRef.current.length > 0) {
        // A seek straight after another counts as playing even if that one's
        // Paused has arrived before its play.
        const resume =
          wantsPlayRef.current || Date.now() - seekResumedAtRef.current < PLAY_REQUEST_GRACE_MS;
        while (pendingSeekRef.current != null && slotsRef.current.length > 0) {
          const target = pendingSeekRef.current;
          pendingSeekRef.current = null;
          const clock = timelineRef.current;
          const at = locateOnTimeline(clock, target);
          const part = at && clock.parts[at.index];
          const entry = part ? entriesRef.current[part.index] : null;
          const queueAt = entry
            ? slotsRef.current.findIndex((slot) => slot.baniId === String(entry.baniId))
            : -1;
          if (queueAt >= 0) {
            let offset = 0;
            if (part.hasAudio) {
              const max = part.length > END_GUARD_SEC ? part.length - END_GUARD_SEC : Infinity;
              offset = Math.min(at.offset, max);
              seekCountRef.current += 1;
              setSeekSync({
                ts: seekCountRef.current,
                position: offset,
                bani: entry.baniId,
              });
            }
            seekRunRef.current += 1;
            if (queueAt !== queueIndexRef.current) {
              await TrackPlayer.skip(queueAt, offset);
              // Set now rather than on the track-changed event, so the dot does
              // not place the new bani's position on the old bani's stretch.
              queueIndexRef.current = queueAt;
              setQueueIndex(queueAt);
              const catalogueSec = Number(entry.track?.trackLengthSec) || 0;
              if (part.hasAudio && offset > 0 && catalogueSec > 0) {
                const run = seekRunRef.current;
                keepClearOfFileEnd(
                  offset,
                  catalogueSec,
                  () => seekRunRef.current === run && queueIndexRef.current === queueAt
                )
                  // A seek can leave the player paused (see above): audio that
                  // was playing plays out its last stretch.
                  .then((pulledBack) => (pulledBack && resume ? requestPlay() : null))
                  .catch(() => {});
              }
            } else if (part.hasAudio) {
              await TrackPlayer.seekTo(offset);
            }
          }
        }
        if (resume && slotsRef.current.length > 0) {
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

  /** Seek to a point on the pothi's bar, kept within it. */
  const seekTo = useCallback(
    async (point) => {
      if (slotsRef.current.length === 0) return;
      const target = Math.min(Math.max(0, Number(point) || 0), timelineRef.current.total);
      pendingSeekRef.current = target;
      seekTargetRef.current = target;
      setSeekTarget(target);
      await runSeeks();
    },
    [runSeeks]
  );

  // From where the last seek is going, so taps in a row add up. From a bani
  // without audio, the skip counts from the side of its slice it leaves by, so
  // it moves out of the slice rather than landing in it again.
  const seekBy = useCallback(
    (delta) => {
      const from = seekTargetRef.current ?? playerPositionRef.current;
      const clock = timelineRef.current;
      const at = locateOnTimeline(clock, from);
      const part = at && clock.parts[at.index];
      const base = part && !part.hasAudio ? part.start + (delta > 0 ? part.length : 0) : from;
      return seekTo(base + delta);
    },
    [seekTo]
  );

  /** Jump to a bani: within the queued pothi when it is queued, else from it. */
  const playEntry = useCallback(
    async (entryIndex) => {
      const baniId = String(entriesRef.current[entryIndex]?.baniId);
      const at = slotsRef.current.findIndex((slot) => slot.baniId === baniId);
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
      }),
    [enqueue, resetPlayer, clear]
  );

  return useMemo(
    () => ({
      currentEntryIndex,
      startIndex,
      // The bani without audio whose ting and wait are playing.
      noAudioAt: onNoAudio ? currentEntryIndex : null,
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
      currentEntryIndex,
      startIndex,
      onNoAudio,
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
