import { AppState } from "react-native";
import TrackPlayer, { Event, State } from "react-native-track-player";
import {
  addAudioSessionSeconds,
  currentAccountKey,
  insertAudioSession,
  markAudioSessionCompleted,
  upsertDailyActivity,
} from "../database/analytics";
import { requestPush } from "../services/dashboard/syncSignal";
import { splitSpanByLocalDay } from "../services/streakDays";
import { trackAudioCompleted, trackAudioStarted } from "./firebase/analytics";
import { logError, logMessage } from "./firebase/crashlytics";
import {
  addHeard,
  forgetHeard,
  isHeardThrough,
  isPlayedStep,
  keepHeard,
  keptHeard,
} from "./listenCoverage";
import { nowPlayingFor } from "./nowPlaying";
import { countListenWithSitting } from "./readingSittings";

// How much play may go unsaved. The player reports its progress every 2 s
// while it plays, so the save comes on the first report after this.
export const SAVE_EVERY_MS = 10000;

// After a listen was heard through, a place back within this share of the
// start is the bani played again, and a new listen.
export const RESTART_SHARE = 0.1;

const STOPPED = new Set([State.Paused, State.Stopped, State.Ended, State.None, State.Error]);

// The recording a listen is of, for what has been heard of it (listenCoverage).
const heardKey = (who) => `${who.baniId}:${who.audioId ?? ""}`;

/**
 * Records the time the audio in the player plays, for the bani it is — a
 * bani's own audio or a pothi's, and wherever the app is. A recorder on the
 * screen stops counting once the screen is left, while the audio plays on, in
 * the background and from the notification; and it saved only as the screen
 * was left, so closing the app from Recents, or the system ending it, lost the
 * whole listen.
 *
 * Started once, beside the store, and not from a component, for the reason
 * nowPlayingProgress gives. It works from the player's own events, which reach
 * the app in the background too; timers do not run there on Android.
 *
 * Each listen of a track is one row of listening history, written on its first
 * save and grown on each one after, and its time is added to the day's
 * listening as it goes: every few seconds of play, on a pause or stop, as the
 * track changes, and as the app goes to the background.
 *
 * A listen that hears the bani through (listenCoverage) completes it, as
 * reading it through does: its row is marked completed, unless it was the same
 * paath as a sitting on the bani's own page, which then counts it once
 * (readingSittings).
 *
 * Which bani a track is comes from the screen that put it in the player
 * (`listenFor` on its nowPlaying owner); a track no screen claims, or one with
 * no recording (a pothi's ting), is not listening.
 *
 * @param {object} [store] the app's store, for the playback speed.
 * @returns {Function} stops it.
 */
const startListeningRecorder = (store) => {
  // The listen in progress: { track, who, rowId, account, msByDay, savedByDay,
  // savedSeconds, startTracked, savedAt, startedAt, heard, position,
  // positionAt, rate, duration, heardThrough, ownCompleted, completedSaved,
  // tookUpHeard }. `who` is { baniId, baniTitle, audioId, artistId,
  // artistName } once known.
  let listen = null;
  let playing = false;
  let playingSince = null;
  // Writes for one listen run in order, so its row exists before it grows.
  let writes = Promise.resolve();

  const rateNow = () => {
    const rate = Number(store?.getState?.()?.audioPlaybackSpeed);
    return rate > 0 ? rate : 1;
  };

  const identify = (track) => {
    try {
      return nowPlayingFor(track)?.listenFor?.(track) ?? null;
    } catch (_) {
      return null;
    }
  };

  // Adds what was heard of this recording before — a listen the system ended,
  // or one left and picked up again — once the listen knows its bani.
  const takeUpHeard = () => {
    const current = listen;
    if (!current?.who || current.tookUpHeard) return;
    current.tookUpHeard = true;
    keptHeard(heardKey(current.who), current.startedAt)
      .then((ranges) => {
        if (listen !== current || current.heardThrough) return;
        current.heard = ranges.reduce((all, [from, to]) => addHeard(all, from, to), current.heard);
      })
      .catch(() => {});
  };

  const knowWho = () => {
    if (!listen) return false;
    if (!listen.who) listen.who = identify(listen.track);
    if (!listen.who) return false;
    takeUpHeard();
    return true;
  };

  const markStarted = () => {
    if (!listen?.who || listen.startTracked) return;
    listen.startTracked = true;
    const { audioId, baniTitle, artistId, artistName } = listen.who;
    logMessage(`audio_play: id=${audioId ?? "unknown"} artist=${artistId ?? "unknown"}`);
    trackAudioStarted(audioId ?? null, baniTitle ?? null, artistName ?? null).catch(() => {});
  };

  const begin = (track, now) => {
    listen = {
      track,
      who: null,
      rowId: null,
      account: null,
      msByDay: {},
      savedByDay: {},
      savedSeconds: 0,
      startTracked: false,
      savedAt: now,
      startedAt: now,
      heard: [],
      position: null,
      positionAt: null,
      rate: rateNow(),
      duration: 0,
      heardThrough: false,
      ownCompleted: false,
      completedSaved: false,
      tookUpHeard: false,
    };
    knowWho();
  };

  const startSegment = (now) => {
    if (!listen) return;
    playingSince = now;
    // Time paused is not time the place could move in: a seek made while
    // paused is judged against the play since.
    listen.positionAt = now;
    markStarted();
  };

  const closeSegment = (now) => {
    if (listen && playingSince != null) {
      const spans = splitSpanByLocalDay(playingSince, now);
      Object.keys(spans).forEach((date) => {
        listen.msByDay[date] = (listen.msByDay[date] ?? 0) + spans[date];
      });
    }
    playingSince = null;
  };

  const write = (entry, days, seconds) => {
    writes = writes
      .then(async () => {
        const account = currentAccountKey();
        // Read as the write runs, so a listen heard through since it was
        // queued is saved with it.
        const completed = entry.ownCompleted;
        // A sign-in or sign-out mid-listen moves to another account's history.
        if (entry.rowId == null || entry.account !== account) {
          const { who } = entry;
          const first = entry.rowId == null;
          const result = await insertAudioSession({
            audio_id: who.audioId ?? null,
            bani_id: who.baniId,
            bani_title: who.baniTitle ?? null,
            artist_id: who.artistId ?? null,
            artist_name: who.artistName ?? null,
            duration_played: seconds,
            // Counted once: a completion already saved stays with the row
            // that has it.
            completed: completed && !entry.completedSaved,
            // A listen is its start's, as a sitting is (getDayDetail).
            created_at: Math.floor((first ? entry.startedAt : Date.now()) / 1000),
          });
          Object.assign(entry, {
            rowId: result?.insertId ?? null,
            account,
            completedSaved: completed,
          });
        } else {
          if (seconds > 0) await addAudioSessionSeconds(entry.rowId, seconds);
          if (completed && !entry.completedSaved) {
            await markAudioSessionCompleted(entry.rowId);
            Object.assign(entry, { completedSaved: true });
          }
        }
        await Promise.all(
          days.map(({ date, delta }) =>
            upsertDailyActivity({ date, reading_seconds_delta: 0, listening_seconds_delta: delta })
          )
        );
      })
      .catch((err) => {
        logError(new Error(`listeningRecorder save failed: ${err?.message || err}`));
      });
  };

  // Saves the time played since the last save. Whole seconds only, the rest
  // carried, so many saves add up to the listen; the last one rounds.
  const save = (now, { last = false } = {}) => {
    if (!listen) return false;
    listen.savedAt = now;
    if (!knowWho()) return false;
    markStarted();
    if (!listen.who.preview && !listen.heardThrough && listen.heard.length > 0) {
      keepHeard(heardKey(listen.who), listen.heard, now);
    }
    const toSeconds = last ? Math.round : Math.floor;
    const days = Object.keys(listen.msByDay)
      .sort()
      .map((date) => {
        const delta = toSeconds(listen.msByDay[date] / 1000) - (listen.savedByDay[date] ?? 0);
        return { date, delta };
      })
      .filter(({ delta }) => delta > 0);
    const seconds = days.reduce((sum, { delta }) => sum + delta, 0);
    if (seconds <= 0) return false;
    days.forEach(({ date, delta }) => {
      listen.savedByDay[date] = (listen.savedByDay[date] ?? 0) + delta;
    });
    listen.savedSeconds += seconds;
    write(listen, days, seconds);
    return true;
  };

  // Rings the sync doorbell once what has been queued so far is in the
  // database, so whatever it wakes (the sync, the Dashboard on screen) reads
  // the listen there rather than the moment before it.
  const pushWhenSaved = () => {
    writes.then(() => requestPush("listening-session"));
  };

  const end = (now) => {
    if (!listen) return false;
    closeSegment(now);
    const saved = save(now, { last: true });
    if (listen.savedSeconds > 0) {
      trackAudioCompleted(listen.savedSeconds, listen.who?.artistId ?? null).catch(() => {});
    }
    listen = null;
    return saved;
  };

  // Saves what has played so far and carries on counting.
  const checkpoint = (now) => {
    closeSegment(now);
    const saved = save(now);
    if (playing) startSegment(now);
    return saved;
  };

  // The bani heard through: it counts once, with the sitting on its page it
  // was the same paath as, if any, or else as this listen.
  const hearThrough = (now) => {
    listen.heardThrough = true;
    forgetHeard(heardKey(listen.who));
    const outcome = countListenWithSitting(listen.who.baniId, listen.startedAt, now);
    if (outcome !== "own") return;
    listen.ownCompleted = true;
    if (!checkpoint(now)) write(listen, [], 0);
    pushWhenSaved();
  };

  // Follows the place in the recording: each step that is the audio playing
  // adds the part it covered to what has been heard; a seek adds nothing.
  const hear = ({ position, duration }, now) => {
    if (!listen || !Number.isFinite(position)) return;
    if (Number.isFinite(duration) && duration > 0) listen.duration = duration;
    if (
      listen.heardThrough &&
      listen.position != null &&
      position < listen.position &&
      position <= listen.duration * RESTART_SHARE
    ) {
      const { track } = listen;
      if (end(now)) pushWhenSaved();
      begin(track, now);
      startSegment(now);
    }
    const rate = rateNow();
    if (
      listen.position != null &&
      listen.positionAt != null &&
      isPlayedStep({
        from: listen.position,
        to: position,
        elapsedMs: now - listen.positionAt,
        // The faster of the two, for a speed changed between the reports.
        rate: Math.max(rate, listen.rate),
      })
    ) {
      listen.heard = addHeard(listen.heard, listen.position, position);
    }
    Object.assign(listen, { position, positionAt: now, rate });
    if (
      !listen.heardThrough &&
      knowWho() &&
      !listen.who.preview &&
      isHeardThrough(listen.heard, position, listen.duration)
    ) {
      hearThrough(now);
    }
  };

  const startPlaying = (now) => {
    playing = true;
    if (listen) {
      startSegment(now);
      return;
    }
    TrackPlayer.getActiveTrack()
      .then((track) => {
        if (!track || listen || !playing) return;
        begin(track, now);
        startSegment(now);
      })
      .catch(() => {});
  };

  const subscriptions = [
    TrackPlayer.addEventListener(Event.PlaybackState, ({ state }) => {
      const now = Date.now();
      if (state === State.Playing) {
        if (!playing) startPlaying(now);
        return;
      }
      // Buffering or loading is not listening, but the listen goes on.
      if (!playing) return;
      playing = false;
      closeSegment(now);
      if (save(now) && STOPPED.has(state)) pushWhenSaved();
    }),
    TrackPlayer.addEventListener(Event.PlaybackActiveTrackChanged, ({ track }) => {
      const now = Date.now();
      // The same track loaded again (its download taking over from the
      // stream) is the same listen.
      if (track && listen && String(track.id) === String(listen.track.id)) {
        listen.track = track;
        return;
      }
      if (end(now)) pushWhenSaved();
      if (!track) return;
      begin(track, now);
      if (playing) startSegment(now);
    }),
    TrackPlayer.addEventListener(Event.PlaybackProgressUpdated, (progress) => {
      const now = Date.now();
      // Reported only while playing: a start this missed is taken up here.
      if (!playing) {
        startPlaying(now);
        return;
      }
      hear(progress, now);
      if (listen && now - listen.savedAt >= SAVE_EVERY_MS) checkpoint(now);
    }),
    TrackPlayer.addEventListener(Event.PlaybackQueueEnded, () => {
      playing = false;
      if (end(Date.now())) pushWhenSaved();
    }),
    AppState.addEventListener("change", (state) => {
      if (state !== "background" && state !== "inactive") return;
      if (checkpoint(Date.now())) pushWhenSaved();
    }),
  ];

  return () => subscriptions.forEach((subscription) => subscription.remove());
};

export default startListeningRecorder;
