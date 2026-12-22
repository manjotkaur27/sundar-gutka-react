/* eslint-env jest */
import TrackPlayer from "react-native-track-player";
import { act, renderHook } from "@testing-library/react-native";
import { pauseTrack } from "../TrackPlayerUtils";
import useOfflinePlaybackGuard from "./useOfflinePlaybackGuard";

let mockNetwork = { isConnected: true };
jest.mock("../context", () => ({ useNetwork: () => mockNetwork }));
jest.mock("react-native-track-player", () => ({
  __esModule: true,
  default: { getActiveTrack: jest.fn() },
}));
jest.mock("../TrackPlayerUtils", () => ({ pauseTrack: jest.fn(() => Promise.resolve()) }));

// The device drops off the network with `track` playing, and stays off past
// the guard's wait.
const offlineWith = async (track) => {
  TrackPlayer.getActiveTrack.mockResolvedValue(track);
  const { rerender } = renderHook(() => useOfflinePlaybackGuard());
  mockNetwork = { isConnected: false };
  rerender();
  await act(async () => {
    jest.advanceTimersByTime(4000);
  });
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockNetwork = { isConnected: true };
});

afterEach(() => {
  jest.useRealTimers();
});

describe("useOfflinePlaybackGuard", () => {
  it("pauses a stream once the device has stayed offline", async () => {
    await offlineWith({ id: 7, url: "https://cdn/a/japji.m4a" });
    expect(pauseTrack).toHaveBeenCalledTimes(1);
  });

  it("leaves a download playing, by either platform's path", async () => {
    await offlineWith({ id: 7, url: "/data/user/0/app/files/audio/japji.m4a" });
    await offlineWith({ id: 7, url: "file:///var/mobile/Documents/audio/japji.m4a" });
    expect(pauseTrack).not.toHaveBeenCalled();
  });

  it("leaves a clip bundled with the app playing, whose url is an asset object", async () => {
    await offlineWith({ id: "9:ting", url: { uri: "assets_sounds_pothi_no_audio_ting" } });
    expect(pauseTrack).not.toHaveBeenCalled();
  });

  it("does nothing with nothing playing", async () => {
    await offlineWith(undefined);
    expect(pauseTrack).not.toHaveBeenCalled();
  });

  it("does not pause when the connection is back before the wait ends", async () => {
    TrackPlayer.getActiveTrack.mockResolvedValue({ id: 7, url: "https://cdn/a/japji.m4a" });
    const { rerender } = renderHook(() => useOfflinePlaybackGuard());
    mockNetwork = { isConnected: false };
    rerender();
    mockNetwork = { isConnected: true };
    rerender();
    await act(async () => {
      jest.advanceTimersByTime(4000);
    });
    expect(pauseTrack).not.toHaveBeenCalled();
  });
});
