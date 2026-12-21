import { AppState } from "react-native";
import TrackPlayer, { Event, State } from "react-native-track-player";
import { clearAudioProgress, setAudioProgress } from "./actions";
import { nowPlayingFor } from "./nowPlaying";
import { flushPersistedState } from "./store";
import { getTrackPlayerState } from "./TrackPlayerUtils";

// How often the place in the audio is saved while it plays. The player reports
// its progress every 2 s, so this saves every second report.
export const SAVE_EVERY_MS = 4000;

/**
 * Keeps where the audio in the player is, for the bani or pothi it belongs to,
 * for as long as it plays — wherever the app is. The audio plays on after its
 * screen is left, and in the background, so a saver on the screen stops too
 * soon: closing the app from Recents, or the system ending it, would take the
 * audio back to wherever its screen was left.
 *
 * Started once, beside the store, and not from a component: on Android 11 and
 * below, Back on the first screen closes the app's window while the audio plays
 * on, and every component goes with it.
 *
 * It saves from the player's own events, which reach the app in the background
 * too: every few seconds of play, on a pause or stop, and as the app goes to
 * the background. Android stops the timers that write the store once the app is
 * in the background, so a save made there is written to disk at once.
 *
 * Audio that played to its end leaves nothing to take up, so its place is
 * cleared.
 *
 * @param {{ dispatch: Function }} store
 * @returns {Function} stops it.
 */
const startNowPlayingProgress = (store) => {
  let lastSavedAt = 0;
  // From the end of the queue until something plays again: the player still
  // reports the last track for a moment, and saving it would undo the clear.
  let ended = false;
  // Whose audio was last in the player, for the clear at its end.
  let lastKey = null;

  const writeOut = () => {
    if (AppState.currentState !== "active") flushPersistedState();
  };

  const save = async (reportedPosition = null) => {
    if (ended || !getTrackPlayerState().isInitialized) return;
    const [track, progress] = await Promise.all([
      TrackPlayer.getActiveTrack().catch(() => null),
      reportedPosition == null ? TrackPlayer.getProgress().catch(() => null) : null,
    ]);
    const key = track ? nowPlayingFor(track)?.progressKeyFor(track) : null;
    const position = Number(reportedPosition ?? progress?.position) || 0;
    // A position of 0 is a track still loading, not a place to come back to.
    if (ended || key == null || position <= 0) return;
    lastKey = key;
    store.dispatch(setAudioProgress(key, track.id, position));
    writeOut();
  };

  const subscriptions = [
    TrackPlayer.addEventListener(Event.PlaybackProgressUpdated, ({ position }) => {
      const now = Date.now();
      if (now - lastSavedAt < SAVE_EVERY_MS) return;
      lastSavedAt = now;
      save(position);
    }),
    TrackPlayer.addEventListener(Event.PlaybackState, ({ state }) => {
      if (state === State.Playing) ended = false;
      if (state === State.Paused || state === State.Stopped) save();
    }),
    TrackPlayer.addEventListener(Event.PlaybackActiveTrackChanged, ({ track }) => {
      if (!track) return;
      ended = false;
      lastKey = nowPlayingFor(track)?.progressKeyFor(track) ?? null;
    }),
    TrackPlayer.addEventListener(Event.PlaybackQueueEnded, ({ track }) => {
      // No track: the queue was emptied, not played out.
      if (track == null) return;
      ended = true;
      if (lastKey == null) return;
      store.dispatch(clearAudioProgress(lastKey));
      writeOut();
    }),
    AppState.addEventListener("change", (state) => {
      if (state === "background" || state === "inactive") save();
    }),
  ];

  return () => subscriptions.forEach((subscription) => subscription.remove());
};

export default startNowPlayingProgress;
