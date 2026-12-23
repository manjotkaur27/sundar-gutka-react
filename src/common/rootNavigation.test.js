/* eslint-env jest */
import TrackPlayer from "react-native-track-player";
import { openInAppBrowser } from "./inAppBrowser";
import { clearNowPlaying, setNowPlaying } from "./nowPlaying";
import {
  flushPendingNotificationRoute,
  navigateTo,
  navigationRef,
  openNowPlaying,
} from "./rootNavigation";

// A reminder tapped while the app is fully closed is reported before the
// navigator exists. Its bani must still open once the navigator is ready,
// instead of the app landing on its default screen.

jest.mock("@react-navigation/native", () => ({
  createNavigationContainerRef: () => ({
    isReady: jest.fn(),
    navigate: jest.fn(),
    getCurrentRoute: jest.fn(),
  }),
}));
jest.mock("@database", () => ({
  getBaniByID: jest.fn(async () => ({ gurmukhiUni: "ਗੁਰ ਮੰਤ੍ਰ" })),
}));
jest.mock("./firebase/crashlytics", () => ({ logError: jest.fn(), logMessage: jest.fn() }));
jest.mock("./inAppBrowser", () => ({ openInAppBrowser: jest.fn(() => Promise.resolve()) }));
jest.mock("./openAppLink", () => ({ storeUrlsFor: jest.fn() }));

const reminderTap = (id) => ({
  notification: { data: { id: String(id), gurmukhi: "gur mMqR", translit: "" } },
});

const readerFor = (id) => [
  "Reader",
  { key: `Reader-${id}`, params: { id: String(id), title: "gur mMqR", titleUni: "ਗੁਰ ਮੰਤ੍ਰ" } },
];

beforeEach(() => {
  navigationRef.isReady.mockReset();
  navigationRef.navigate.mockReset();
  openInAppBrowser.mockClear();
  // Nothing held over from the test before.
  navigationRef.isReady.mockReturnValue(true);
  flushPendingNotificationRoute();
  navigationRef.navigate.mockReset();
});

describe("a tapped reminder", () => {
  it("opens its bani straight away when the app is already running", async () => {
    navigationRef.isReady.mockReturnValue(true);
    await navigateTo(reminderTap(1));
    expect(navigationRef.navigate).toHaveBeenCalledWith(...readerFor(1));
  });

  it("opens its bani once the navigator is ready, when it launched the app", async () => {
    navigationRef.isReady.mockReturnValue(false);
    await navigateTo(reminderTap(1));
    expect(navigationRef.navigate).not.toHaveBeenCalled();

    navigationRef.isReady.mockReturnValue(true);
    flushPendingNotificationRoute();
    expect(navigationRef.navigate).toHaveBeenCalledWith(...readerFor(1));
  });

  it("is taken only once", async () => {
    navigationRef.isReady.mockReturnValue(false);
    await navigateTo(reminderTap(1));
    navigationRef.isReady.mockReturnValue(true);
    flushPendingNotificationRoute();
    flushPendingNotificationRoute();
    expect(navigationRef.navigate).toHaveBeenCalledTimes(1);
  });

  it("follows the last tap when two arrive before the navigator is ready", async () => {
    navigationRef.isReady.mockReturnValue(false);
    await navigateTo(reminderTap(1));
    await navigateTo(reminderTap(2));
    navigationRef.isReady.mockReturnValue(true);
    flushPendingNotificationRoute();
    expect(navigationRef.navigate).toHaveBeenCalledTimes(1);
    expect(navigationRef.navigate.mock.calls[0][1].params.id).toBe("2");
  });

  it("holds nothing when the app was opened some other way", () => {
    navigationRef.isReady.mockReturnValue(true);
    flushPendingNotificationRoute();
    expect(navigationRef.navigate).not.toHaveBeenCalled();
  });
});

// Seva and Dashboard exist only as tabs inside the root stack's MainTabs. A
// bare navigate("Seva") reached them only while the tabs were showing; from
// the Reader no navigator had that route and the tap did nothing.
describe("a tapped campaign for a tab", () => {
  const campaignTap = (route) => ({ notification: { data: { route } } });
  const tabFor = (screen) => ["MainTabs", { screen }, { pop: true }];

  it.each([
    ["seva", "Seva"],
    ["dashboard", "Dashboard"],
  ])("opens %s through MainTabs without stacking another", async (route, screen) => {
    navigationRef.isReady.mockReturnValue(true);
    await navigateTo(campaignTap(route));
    expect(navigationRef.navigate).toHaveBeenCalledTimes(1);
    expect(navigationRef.navigate).toHaveBeenCalledWith(...tabFor(screen));
  });

  it("is held with the same arguments when it launched the app", async () => {
    navigationRef.isReady.mockReturnValue(false);
    await navigateTo(campaignTap("seva"));
    expect(navigationRef.navigate).not.toHaveBeenCalled();

    navigationRef.isReady.mockReturnValue(true);
    flushPendingNotificationRoute();
    expect(navigationRef.navigate).toHaveBeenCalledWith(...tabFor("Seva"));
  });
});

// A tap that launches the app is reported twice: on Android by notifee's
// background handler and by getInitialNotification, on iOS by both Firebase
// handlers. Each report carries the notification's id.
describe("a tap reported twice", () => {
  const tapWithId = (id, route = "seva") => ({ notification: { id, data: { route } } });

  it("is acted on once", async () => {
    navigationRef.isReady.mockReturnValue(true);
    await navigateTo(tapWithId("twice-1"));
    await navigateTo(tapWithId("twice-1"));
    expect(navigationRef.navigate).toHaveBeenCalledTimes(1);
  });

  it("does not stop a different notification", async () => {
    navigationRef.isReady.mockReturnValue(true);
    await navigateTo(tapWithId("twice-2"));
    await navigateTo(tapWithId("twice-3", "dashboard"));
    expect(navigationRef.navigate).toHaveBeenCalledTimes(2);
  });
});

describe("a tapped link", () => {
  const linkTap = (id) => ({
    notification: { id, data: { route: "url", url: "https://khalisfoundation.org/" } },
  });

  it("opens straight away when the app is already running", async () => {
    navigationRef.isReady.mockReturnValue(true);
    await navigateTo(linkTap("link-1"));
    expect(openInAppBrowser).toHaveBeenCalledWith("https://khalisfoundation.org/");
  });

  // The in-app browser needs an Activity, which a cold start has not got yet.
  it("waits for the app to be up when it launched the app", async () => {
    navigationRef.isReady.mockReturnValue(false);
    await navigateTo(linkTap("link-2"));
    expect(openInAppBrowser).not.toHaveBeenCalled();

    navigationRef.isReady.mockReturnValue(true);
    flushPendingNotificationRoute();
    expect(openInAppBrowser).toHaveBeenCalledTimes(1);
  });

  it("opens once when the launching tap is reported twice", async () => {
    navigationRef.isReady.mockReturnValue(false);
    await navigateTo(linkTap("link-3"));
    await navigateTo(linkTap("link-3"));
    navigationRef.isReady.mockReturnValue(true);
    flushPendingNotificationRoute();
    flushPendingNotificationRoute();
    expect(openInAppBrowser).toHaveBeenCalledTimes(1);
  });
});

describe("a tap on the audio player's notification", () => {
  const pothi = { id: "p1", title: "Morning", banis: [{ id: 2 }] };
  beforeEach(() => {
    jest.spyOn(Date, "now").mockReturnValue(555);
    setNowPlaying("pothi-p1", {
      matches: (track) => track.album === "Morning",
      screen: { kind: "pothi", pothi },
    });
    setNowPlaying("bani-2", {
      matches: (track) => !track.album && track.title === "ਜਪੁ",
      screen: { kind: "bani", id: 2, title: "jpu", titleUni: "ਜਪੁ", pothiBanis: null },
    });
  });
  afterEach(() => {
    Date.now.mockRestore();
    clearNowPlaying("pothi-p1");
    clearNowPlaying("bani-2");
  });

  it("opens the pothi playing, with its player up", async () => {
    TrackPlayer.getActiveTrack.mockResolvedValueOnce({ id: "2:a", album: "Morning" });
    await openNowPlaying();
    expect(navigationRef.navigate).toHaveBeenCalledWith("Reader", {
      key: "Reader-pothi-p1",
      params: { pothi, resumeAudio: 555 },
    });
  });

  it("opens the bani playing, with its player up", async () => {
    TrackPlayer.getActiveTrack.mockResolvedValueOnce({ id: "a", title: "ਜਪੁ" });
    await openNowPlaying();
    expect(navigationRef.navigate).toHaveBeenCalledWith("Reader", {
      key: "Reader-2",
      params: { id: 2, title: "jpu", titleUni: "ਜਪੁ", resumeAudio: 555 },
    });
  });

  it("waits for the navigator when the tap brought the app's screen up", async () => {
    navigationRef.isReady.mockReturnValue(false);
    TrackPlayer.getActiveTrack.mockResolvedValueOnce({ id: "2:a", album: "Morning" });
    await openNowPlaying();
    expect(navigationRef.navigate).not.toHaveBeenCalled();
    navigationRef.isReady.mockReturnValue(true);
    flushPendingNotificationRoute();
    expect(navigationRef.navigate).toHaveBeenCalledTimes(1);
  });

  it("leaves the screen alone when asked to and it is already in front", async () => {
    const reader = (params) => ({ name: "Reader", params: { params } });
    TrackPlayer.getActiveTrack.mockResolvedValue({ id: "a", title: "ਜਪੁ" });
    navigationRef.getCurrentRoute.mockReturnValue(reader({ id: "2" }));
    await openNowPlaying({ leaveIfInFront: true });
    expect(navigationRef.navigate).not.toHaveBeenCalled();

    // Another bani in front, and the same bani inside a pothi, are not it.
    navigationRef.getCurrentRoute.mockReturnValue(reader({ id: 4 }));
    await openNowPlaying({ leaveIfInFront: true });
    navigationRef.getCurrentRoute.mockReturnValue(reader({ id: 2, pothi }));
    await openNowPlaying({ leaveIfInFront: true });
    expect(navigationRef.navigate).toHaveBeenCalledTimes(2);

    TrackPlayer.getActiveTrack.mockResolvedValue({ id: "2:a", album: "Morning" });
    await openNowPlaying({ leaveIfInFront: true });
    expect(navigationRef.navigate).toHaveBeenCalledTimes(2);
    TrackPlayer.getActiveTrack.mockResolvedValue(null);
  });

  it("stays put when `unless` says so", async () => {
    TrackPlayer.getActiveTrack.mockResolvedValueOnce({ id: "a", title: "ਜਪੁ" });
    await openNowPlaying({ unless: () => true });
    expect(navigationRef.navigate).not.toHaveBeenCalled();
  });

  it("does nothing when the player's track belongs to no screen, or there is none", async () => {
    TrackPlayer.getActiveTrack.mockResolvedValueOnce({ id: "x", title: "other" });
    await openNowPlaying();
    TrackPlayer.getActiveTrack.mockResolvedValueOnce(null);
    await openNowPlaying();
    TrackPlayer.getActiveTrack.mockRejectedValueOnce(new Error("no player"));
    await openNowPlaying();
    expect(navigationRef.navigate).not.toHaveBeenCalled();
  });
});
