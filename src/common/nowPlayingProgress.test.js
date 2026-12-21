/* eslint-env jest */
import { AppState } from "react-native";
import { clearNowPlaying, setNowPlaying } from "./nowPlaying";
import startNowPlayingProgress, { SAVE_EVERY_MS } from "./nowPlayingProgress";
import { flushPersistedState } from "./store";

const mockListeners = {};
const mockPlayer = { track: null, position: 0, initialized: true };

jest.mock("react-native-track-player", () => ({
  __esModule: true,
  default: {
    addEventListener: jest.fn((event, handler) => {
      mockListeners[event] = handler;
      return { remove: jest.fn() };
    }),
    getActiveTrack: jest.fn(() => Promise.resolve(mockPlayer.track)),
    getProgress: jest.fn(() => Promise.resolve({ position: mockPlayer.position })),
  },
  Event: {
    PlaybackProgressUpdated: "progress",
    PlaybackState: "state",
    PlaybackActiveTrackChanged: "track-changed",
    PlaybackQueueEnded: "queue-ended",
  },
  State: { Playing: "playing", Paused: "paused", Stopped: "stopped", Ready: "ready" },
}));

const mockStore = { dispatch: jest.fn() };
jest.mock("./actions", () => ({
  setAudioProgress: (baniId, trackId, position) => ({
    type: "SET_AUDIO_PROGRESS",
    payload: { baniId, trackId, position },
  }),
  clearAudioProgress: (baniId) => ({ type: "CLEAR_AUDIO_PROGRESS", payload: { baniId } }),
}));
jest.mock("./store", () => ({ flushPersistedState: jest.fn(() => Promise.resolve()) }));
jest.mock("./TrackPlayerUtils", () => ({
  getTrackPlayerState: () => ({ isInitialized: mockPlayer.initialized }),
}));

let mockAppStateListener;
let stop;
const start = () => {
  stop = startNowPlayingProgress(mockStore);
};
// Lets the hook's save, which reads the player first, finish.
const settle = () =>
  new Promise((resolve) => {
    setImmediate(resolve);
  });
const BANI_TRACK = { id: 77, title: "ਜਪੁਜੀ ਸਾਹਿਬ" };
const POTHI_TRACK = { id: "2:91", title: "ਜਾਪੁ ਸਾਹਿਬ", album: "Morning" };

const saved = (baniId, trackId, position) => ({
  type: "SET_AUDIO_PROGRESS",
  payload: { baniId, trackId, position },
});

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Date, "now").mockReturnValue(100000);
  Object.assign(mockPlayer, { track: BANI_TRACK, position: 0, initialized: true });
  AppState.currentState = "active";
  AppState.addEventListener = jest.fn((event, handler) => {
    mockAppStateListener = handler;
    return { remove: jest.fn() };
  });
  setNowPlaying("bani-1", {
    matches: (track) => !track.album,
    screen: { kind: "bani", id: 1 },
    // The chosen Sevadar's track only, as the Reader registers it.
    progressKeyFor: (track) => (track.id === BANI_TRACK.id ? 1 : null),
  });
  setNowPlaying("pothi-5", {
    matches: (track) => track.album === "Morning",
    screen: { kind: "pothi", pothi: { id: 5 } },
    progressKeyFor: () => "pothi-5",
  });
});

afterEach(() => {
  stop?.();
  stop = null;
  clearNowPlaying("bani-1");
  clearNowPlaying("pothi-5");
  Date.now.mockRestore();
});

describe("startNowPlayingProgress", () => {
  it("saves the place every few seconds of play, under the screen it belongs to", async () => {
    start();
    mockListeners.progress({ position: 42 });
    await settle();
    expect(mockStore.dispatch).toHaveBeenCalledWith(saved(1, 77, 42));

    // The next report inside the interval is skipped; the one after it saves.
    mockListeners.progress({ position: 44 });
    Date.now.mockReturnValue(100000 + SAVE_EVERY_MS);
    mockListeners.progress({ position: 46 });
    await settle();
    expect(mockStore.dispatch).toHaveBeenCalledWith(saved(1, 77, 46));
    expect(mockStore.dispatch).toHaveBeenCalledTimes(2);
  });

  it("saves a pothi's place under the pothi", async () => {
    mockPlayer.track = POTHI_TRACK;
    start();
    mockListeners.progress({ position: 300 });
    await settle();
    expect(mockStore.dispatch).toHaveBeenCalledWith(saved("pothi-5", "2:91", 300));
  });

  it("saves where it was paused or stopped", async () => {
    mockPlayer.position = 61;
    start();
    mockListeners.state({ state: "paused" });
    await settle();
    expect(mockStore.dispatch).toHaveBeenCalledWith(saved(1, 77, 61));
  });

  it("saves and writes to disk at once as the app goes to the background", async () => {
    mockPlayer.position = 90;
    start();
    AppState.currentState = "background";
    mockAppStateListener("background");
    await settle();
    expect(mockStore.dispatch).toHaveBeenCalledWith(saved(1, 77, 90));
    expect(flushPersistedState).toHaveBeenCalled();
  });

  it("leaves the write to the store's own timer while the app is in front", async () => {
    start();
    mockListeners.progress({ position: 42 });
    await settle();
    expect(mockStore.dispatch).toHaveBeenCalled();
    expect(flushPersistedState).not.toHaveBeenCalled();
  });

  it("does not save a preview of another Sevadar over the bani's place", async () => {
    mockPlayer.track = { id: 12, title: BANI_TRACK.title };
    start();
    mockListeners.progress({ position: 8 });
    await settle();
    expect(mockStore.dispatch).not.toHaveBeenCalled();
  });

  it("does not save a track still at its start, or audio no screen owns", async () => {
    start();
    mockListeners.progress({ position: 0 });
    Date.now.mockReturnValue(100000 + SAVE_EVERY_MS);
    mockPlayer.track = { id: 3, album: "Someone else's" };
    mockListeners.progress({ position: 20 });
    await settle();
    expect(mockStore.dispatch).not.toHaveBeenCalled();
  });

  it("does nothing while there is no player", async () => {
    mockPlayer.initialized = false;
    start();
    mockListeners.state({ state: "paused" });
    await settle();
    expect(mockStore.dispatch).not.toHaveBeenCalled();
  });

  it("clears the place of audio that played to its end, and saves nothing after", async () => {
    mockPlayer.position = 1500;
    start();
    mockListeners["track-changed"]({ track: POTHI_TRACK });
    mockListeners["queue-ended"]({ track: 3, position: 1500 });
    expect(mockStore.dispatch).toHaveBeenCalledWith({
      type: "CLEAR_AUDIO_PROGRESS",
      payload: { baniId: "pothi-5" },
    });

    mockListeners.state({ state: "stopped" });
    await settle();
    expect(mockStore.dispatch).toHaveBeenCalledTimes(1);

    // Playing again saves again.
    mockPlayer.track = BANI_TRACK;
    mockListeners.state({ state: "playing" });
    mockListeners.state({ state: "paused" });
    await settle();
    expect(mockStore.dispatch).toHaveBeenCalledWith(saved(1, 77, 1500));
  });

  it("leaves the place alone when the queue was emptied rather than played out", () => {
    start();
    mockListeners["track-changed"]({ track: BANI_TRACK });
    mockListeners["queue-ended"]({ track: null, position: 0 });
    expect(mockStore.dispatch).not.toHaveBeenCalled();
  });

  it("stops listening when stopped", () => {
    const TrackPlayer = jest.requireMock("react-native-track-player").default;
    start();
    const subs = [
      ...TrackPlayer.addEventListener.mock.results.map((result) => result.value),
      AppState.addEventListener.mock.results[0].value,
    ];
    stop();
    subs.forEach((sub) => expect(sub.remove).toHaveBeenCalled());
  });
});
