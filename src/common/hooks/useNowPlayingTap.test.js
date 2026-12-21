/* eslint-env jest */
import { Linking } from "react-native";
import { renderHook, waitFor } from "@testing-library/react-native";
import { openNowPlaying } from "../rootNavigation";
import useNowPlayingTap from "./useNowPlayingTap";

jest.mock("../rootNavigation", () => ({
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
