import { AppState } from "react-native";
import TrackPlayer, { Event, State } from "react-native-track-player";
import {
  addAudioSessionSeconds,
  currentAccountKey,
  insertAudioSession,
  upsertDailyActivity,
} from "../database/analytics";
import { requestPush } from "../services/dashboard/syncSignal";
import { splitSpanByLocalDay } from "../services/streakDays";
import { trackAudioCompleted, trackAudioStarted } from "./firebase/analytics";
import { logError, logMessage } from "./firebase/crashlytics";
import { nowPlayingFor } from "./nowPlaying";

// How much play may go unsaved. The player reports its progress every 2 s
// while it plays, so the save comes on the first report after this.
export const SAVE_EVERY_MS = 10000;

const STOPPED = new Set([State.Paused, State.Stopped, State.Ended, State.None, State.Error]);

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
 * Which bani a track is comes from the screen that put it in the player
 * (`listenFor` on its nowPlaying owner); a track no screen claims, or one with
 * no recording (a pothi's ting), is not listening.
 *
 * @returns {Function} stops it.
 */
const startListeningRecorder = () => {
  // The listen in progress: { track, who, rowId, account, msByDay, savedByDay,
  // savedSeconds, startTracked, savedAt }. `who` is
  // { baniId, baniTitle, audioId, artistId, artistName } once known.
  let listen = null;
  let playing = false;
  let playingSince = null;
  // Writes for one listen run in order, so its row exists before it grows.
  let writes = Promise.resolve();

  const identify = (track) => {
    try {
      return nowPlayingFor(track)?.listenFor?.(track) ?? null;
    } catch (_) {
      return null;
    }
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
      who: identify(track),
      rowId: null,
      account: null,
      msByDay: {},
      savedByDay: {},
      savedSeconds: 0,
      startTracked: false,
      savedAt: now,
    };
  };

  const startSegment = (now) => {
    if (!listen) return;
    playingSince = now;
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
        // A sign-in or sign-out mid-listen moves to another account's history.
        if (entry.rowId == null || entry.account !== account) {
          const { who } = entry;
          const result = await insertAudioSession({
            audio_id: who.audioId ?? null,
            bani_id: who.baniId,
            bani_title: who.baniTitle ?? null,
            artist_id: who.artistId ?? null,
            artist_name: who.artistName ?? null,
            duration_played: seconds,
            completed: false,
          });
          Object.assign(entry, { rowId: result?.insertId ?? null, account });
        } else {
          await addAudioSessionSeconds(entry.rowId, seconds);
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
    if (!listen.who) listen.who = identify(listen.track);
    if (!listen.who) return false;
    markStarted();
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
      if (save(now) && STOPPED.has(state)) requestPush("listening-session");
    }),
    TrackPlayer.addEventListener(Event.PlaybackActiveTrackChanged, ({ track }) => {
      const now = Date.now();
      // The same track loaded again (its download taking over from the
      // stream) is the same listen.
      if (track && listen && String(track.id) === String(listen.track.id)) {
        listen.track = track;
        return;
      }
      if (end(now)) requestPush("listening-session");
      if (!track) return;
      begin(track, now);
      if (playing) startSegment(now);
    }),
    TrackPlayer.addEventListener(Event.PlaybackProgressUpdated, () => {
      const now = Date.now();
      // Reported only while playing: a start this missed is taken up here.
      if (!playing) {
        startPlaying(now);
        return;
      }
      if (listen && now - listen.savedAt >= SAVE_EVERY_MS) checkpoint(now);
    }),
    TrackPlayer.addEventListener(Event.PlaybackQueueEnded, () => {
      playing = false;
      if (end(Date.now())) requestPush("listening-session");
    }),
    AppState.addEventListener("change", (state) => {
      if (state !== "background" && state !== "inactive") return;
      if (checkpoint(Date.now())) requestPush("listening-session");
    }),
  ];

  return () => subscriptions.forEach((subscription) => subscription.remove());
};

export default startListeningRecorder;
