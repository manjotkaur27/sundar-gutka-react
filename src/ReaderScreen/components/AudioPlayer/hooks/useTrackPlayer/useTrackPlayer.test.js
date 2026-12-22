/* eslint-env jest */
import TrackPlayer from "react-native-track-player";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { localCopyFor, runExclusive } from "@common/localAudioSwap";
import { addTrack, playTrack } from "@common/TrackPlayerUtils";
import useTrackPlayer from ".";

const mockListeners = {};
let mockPlaybackState = { state: "playing" };
jest.mock("react-native-track-player", () => ({
  __esModule: true,
  default: {
    reset: jest.fn(() => Promise.resolve()),
    seekTo: jest.fn(() => Promise.resolve()),
    play: jest.fn(() => Promise.resolve()),
    getActiveTrack: jest.fn(),
    getProgress: jest.fn(() => Promise.resolve({ position: 42, duration: 600 })),
    getPlaybackState: jest.fn(() => Promise.resolve({ state: "playing" })),
    addEventListener: jest.fn((event, handler) => {
      mockListeners[event] = handler;
      return { remove: jest.fn() };
    }),
  },
  Event: { PlaybackError: "playback-error" },
  State: {
    Playing: "playing",
    Paused: "paused",
    Ready: "ready",
    Buffering: "buffering",
    Stopped: "stopped",
    None: "none",
  },
  usePlaybackState: () => mockPlaybackState,
  useProgress: () => ({ position: 42, duration: 600 }),
}));
jest.mock("react-native-fs", () => ({
  exists: jest.fn(() => Promise.resolve(false)),
  stat: jest.fn(() => Promise.resolve({ size: 0 })),
}));
jest.mock("react-redux", () => ({
  useSelector: (select) =>
    select({ isAudio: true, isAudioFeatureEnabled: true, autoDownloadOnStream: true }),
}));
jest.mock("@common/TrackPlayerUtils", () => ({
  addTrack: jest.fn(() => Promise.resolve()),
  playTrack: jest.fn(() => Promise.resolve()),
  pauseTrack: jest.fn(() => Promise.resolve()),
  stopTrack: jest.fn(() => Promise.resolve()),
  resetPlayer: jest.fn(() => Promise.resolve()),
  TrackPlayerSetup: jest.fn(() => Promise.resolve()),
  getTrackPlayerState: () => ({ isInitialized: true }),
  handlePlayerError: jest.fn(),
  subscribeTrackPlayerState: () => () => {},
}));
jest.mock("@common", () => ({
  logError: jest.fn(),
  logMessage: jest.fn(),
  logNetworkError: jest.fn(),
  useNetwork: () => ({ isOnline: false }),
}));
jest.mock("@common/localAudioSwap", () => ({
  localCopyFor: jest.fn(() => Promise.resolve(null)),
  runExclusive: jest.fn((op) => op()),
}));
jest.mock("../../utils/audioDownloader", () => ({
  downloadAudioOnly: jest.fn(() => Promise.resolve()),
  getFullPrefetchTrackPath: (url) => `/cache/prefetch/${url.split("/").pop()}`,
  touchPrefetchTrack: jest.fn(() => Promise.resolve()),
  prunePrefetchCache: jest.fn(() => Promise.resolve()),
}));
jest.mock("../../utils/urlHelper", () => ({
  ...jest.requireActual("../../utils/urlHelper"),
  formatUrlForTrackPlayer: (url) => url,
}));

const stream = { id: 7, url: "https://cdn/a/japji.m4a", trackSizeMB: 10, duration: 600 };
const DOWNLOAD = "/docs/audio/japji.m4a";

const renderPlayer = async () => {
  const hook = renderHook(() => useTrackPlayer());
  await waitFor(() => expect(hook.result.current.isInitialized).toBe(true));
  return hook;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockPlaybackState = { state: "playing" };
  TrackPlayer.getActiveTrack.mockResolvedValue(stream);
});

describe("reconnecting after the stream drops", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const dropStream = async () => {
    await renderPlayer();
    await act(async () => {
      await mockListeners["playback-error"]();
    });
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
  };

  it("comes back from the download when the stream finished downloading", async () => {
    localCopyFor.mockResolvedValue(DOWNLOAD);
    await dropStream();
    await waitFor(() => expect(addTrack).toHaveBeenCalledWith({ ...stream, url: DOWNLOAD }));
    expect(TrackPlayer.seekTo).toHaveBeenCalledWith(42);
    expect(playTrack).toHaveBeenCalled();
  });

  it("comes back from the stream when there is no file", async () => {
    localCopyFor.mockResolvedValue(null);
    await dropStream();
    await waitFor(() => expect(addTrack).toHaveBeenCalledWith(stream));
  });
});

describe("seeking a stream", () => {
  it("reloads from the download, in turn with the app-wide move onto it", async () => {
    localCopyFor.mockResolvedValue(DOWNLOAD);
    const { result } = await renderPlayer();
    await act(async () => {
      await result.current.seekTo(120);
    });
    expect(runExclusive).toHaveBeenCalledTimes(1);
    expect(TrackPlayer.reset).toHaveBeenCalled();
    expect(addTrack).toHaveBeenCalledWith({ ...stream, url: DOWNLOAD });
    expect(TrackPlayer.seekTo).toHaveBeenCalledWith(120);
    expect(playTrack).toHaveBeenCalled();
  });

  it("seeks in the stream when there is no file", async () => {
    localCopyFor.mockResolvedValue(null);
    const { result } = await renderPlayer();
    await act(async () => {
      await result.current.seekTo(120);
    });
    expect(runExclusive).not.toHaveBeenCalled();
    expect(TrackPlayer.reset).not.toHaveBeenCalled();
    expect(TrackPlayer.seekTo).toHaveBeenCalledWith(120);
  });
});
