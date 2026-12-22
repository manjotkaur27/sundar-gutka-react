/* eslint-env jest */
import { AppState, Linking, Platform } from "react-native";
import TrackPlayer from "react-native-track-player";
import { renderHook, waitFor } from "@testing-library/react-native";
import { notificationTapCount, openNowPlaying } from "../rootNavigation";
import useNowPlayingTap, { RETURN_SETTLE_MS } from "./useNowPlayingTap";

jest.mock("react-native-track-player", () => ({
  __esModule: true,
  default: { getPlaybackState: jest.fn() },
  State: { Playing: "playing", Buffering: "buffering", Paused: "paused" },
}));
jest.mock("../rootNavigation", () => ({
  notificationTapCount: jest.fn(() => 0),
  NOW_PLAYING_TAP_URL: "trackplayer://notification.click",
  openNowPlaying: jest.fn(() => Promise.resolve()),
}));
jest.mock("../firebase/crashlytics", () => ({ logError: jest.fn() }));

let mockUrlListener;
beforeEach(() => {
  jest.clearAllMocks();
  Linking.getInitialURL = jest.fn(() => Promise.resolve(null));
  Linking.addEventListener = jest.fn((event, handler) => {
    mockUrlListener = handler;
    return { remove: jest.fn() };
  });
});

describe("useNowPlayingTap", () => {
  const originalOS = Platform.OS;
  beforeEach(() => {
    Platform.OS = "android";
  });
  afterEach(() => {
    Platform.OS = originalOS;
  });

  it("opens what is playing when the tap started the app's screen", async () => {
    Linking.getInitialURL.mockResolvedValueOnce("trackplayer://notification.click");
    renderHook(() => useNowPlayingTap());
    await waitFor(() => expect(openNowPlaying).toHaveBeenCalledTimes(1));
  });

  it("opens what is playing on a tap while the app is up", async () => {
    renderHook(() => useNowPlayingTap());
    await waitFor(() => expect(Linking.getInitialURL).toHaveBeenCalled());
    mockUrlListener({ url: "trackplayer://notification.click" });
    expect(openNowPlaying).toHaveBeenCalledTimes(1);
  });

  it("leaves every other link alone", async () => {
    Linking.getInitialURL.mockResolvedValueOnce("sundargutka://login?code=1");
    renderHook(() => useNowPlayingTap());
    await waitFor(() => expect(Linking.getInitialURL).toHaveBeenCalled());
    mockUrlListener({ url: "sundargutka://logout" });
    expect(openNowPlaying).not.toHaveBeenCalled();
  });

  it("stops listening when unmounted", () => {
    const { unmount } = renderHook(() => useNowPlayingTap());
    const sub = Linking.addEventListener.mock.results[0].value;
    unmount();
    expect(sub.remove).toHaveBeenCalled();
  });
});

// iOS reports nothing for a tap on its Now Playing card, so coming back to the
// app while the audio plays stands in for it.
describe("coming back to the app on iOS", () => {
  const originalOS = Platform.OS;
  let appStateListener;
  let appStateSpy;

  beforeEach(() => {
    jest.useFakeTimers();
    Platform.OS = "ios";
    notificationTapCount.mockReturnValue(0);
    TrackPlayer.getPlaybackState.mockResolvedValue({ state: "playing" });
    appStateSpy = jest.spyOn(AppState, "addEventListener").mockImplementation((_, handler) => {
      appStateListener = handler;
      return { remove: jest.fn() };
    });
  });
  afterEach(() => {
    Platform.OS = originalOS;
    appStateSpy.mockRestore();
    jest.useRealTimers();
  });

  const settle = () => jest.advanceTimersByTimeAsync(RETURN_SETTLE_MS);

  it("opens what is playing", async () => {
    renderHook(() => useNowPlayingTap());
    ["inactive", "background", "inactive", "active"].forEach((s) => appStateListener(s));
    await settle();
    expect(openNowPlaying).toHaveBeenCalledTimes(1);
    const { leaveIfInFront, unless } = openNowPlaying.mock.calls[0][0];
    expect(leaveIfInFront).toBe(true);
    expect(unless()).toBe(false);
  });

  it("stays put when the audio is paused", async () => {
    TrackPlayer.getPlaybackState.mockResolvedValue({ state: "paused" });
    renderHook(() => useNowPlayingTap());
    ["background", "active"].forEach((s) => appStateListener(s));
    await settle();
    expect(openNowPlaying).not.toHaveBeenCalled();
  });

  it("stays put when the app was only covered, as by Control Center", async () => {
    renderHook(() => useNowPlayingTap());
    ["inactive", "active"].forEach((s) => appStateListener(s));
    await settle();
    expect(openNowPlaying).not.toHaveBeenCalled();
  });

  it.each(["before", "after"])(
    "leaves the way to a notification tapped, reported %s the app is active",
    async (when) => {
      renderHook(() => useNowPlayingTap());
      appStateListener("background");
      if (when === "before") notificationTapCount.mockReturnValue(1);
      appStateListener("active");
      notificationTapCount.mockReturnValue(1);
      await settle();
      expect(openNowPlaying).not.toHaveBeenCalled();
    }
  );

  it("leaves the way to a link", async () => {
    renderHook(() => useNowPlayingTap());
    appStateListener("background");
    mockUrlListener({ url: "sundargutka://login?code=1" });
    appStateListener("active");
    await settle();
    expect(openNowPlaying).not.toHaveBeenCalled();
  });

  it("stays put when the app is left again at once", async () => {
    renderHook(() => useNowPlayingTap());
    ["background", "active", "background"].forEach((s) => appStateListener(s));
    await settle();
    expect(openNowPlaying).not.toHaveBeenCalled();
  });

  it("does not listen on Android, which reports the tap itself", () => {
    Platform.OS = "android";
    renderHook(() => useNowPlayingTap());
    expect(appStateSpy).not.toHaveBeenCalled();
  });
});
