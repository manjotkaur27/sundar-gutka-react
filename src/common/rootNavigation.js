import { Linking } from "react-native";
import TrackPlayer from "react-native-track-player";
import { createNavigationContainerRef } from "@react-navigation/native";
import { getBaniByID } from "@database";
import constant from "./constant";
import { logError, logMessage } from "./firebase/crashlytics";
import { openInAppBrowser } from "./inAppBrowser";
import { nowPlayingFor } from "./nowPlaying";
import { storeUrlsFor } from "./openAppLink";
import {
  ROUTE_DASHBOARD,
  ROUTE_READER,
  ROUTE_SETTINGS,
  ROUTE_SEVA,
  ROUTE_STORE,
  ROUTE_UPDATE,
  ROUTE_URL,
  repeatTapFilter,
  routeForNotification,
} from "./pushRouting";

export const navigationRef = createNavigationContainerRef();

export const navigate = (name, params) => {
  if (navigationRef.isReady()) {
    navigationRef.navigate(name, params);
  }
};

// A notification tapped while the app is fully closed is reported before the
// navigator exists: the app has to load its saved state before the first
// screen mounts. `navigate` drops a call made then, so a reminder opened the
// app on its default screen instead of its bani. What a notification does is
// therefore held until the navigator is ready, and done then. Only the latest
// is kept — the one the user tapped last is the one they want.
//
// That includes opening a link. On Android the tap that launches the app is
// reported while there is no Activity yet, and the in-app browser cannot open
// without one: it failed, fell back to the system browser, and the same tap
// reported again a moment later opened the in-app browser on top of it.
let pendingNotificationAction = null;

const whenReady = (action) => {
  if (navigationRef.isReady()) {
    action();
  } else {
    pendingNotificationAction = action;
  }
};

// Takes navigate's own arguments (name, params, options) and passes them on as
// they came, so a held destination is taken exactly as it would have been.
const navigateWhenReady = (...args) => whenReady(() => navigationRef.navigate(...args));

/** Does a notification's held action. Called once the navigator is ready. */
export const flushPendingNotificationRoute = () => {
  if (!pendingNotificationAction || !navigationRef.isReady()) return;
  const action = pendingNotificationAction;
  pendingNotificationAction = null;
  action();
};

// One tap that launches the app is reported twice (see repeatTapFilter).
const isRepeatTap = repeatTapFilter();

// Opens a screen that exists only as a tab (Seva, Dashboard).
//
// The tabs live inside the root stack's "MainTabs" screen, and React
// Navigation 7 does not search a nested navigator for a bare screen name. A
// bare navigate("Seva") therefore worked only while the tabs were showing; with
// the Reader or any other stack screen on top, no navigator had that route and
// the tap did nothing. Naming the parent reaches the tab from anywhere.
//
// `pop` makes the stack go back to the existing MainTabs, closing whatever is
// above it, as Back would. Without it the stack pushes a SECOND MainTabs on
// top: a whole extra tab navigator, with the old screens still underneath.
const openTab = (screen) => navigateWhenReady("MainTabs", { screen }, { pop: true });

// Opens the bani a reminder or a campaign points at.
const openBani = async ({ id, title }) => {
  // The Reader wants the Unicode title too; a campaign will not carry one,
  // so it is looked up. A miss is not fatal — the header falls back to `title`.
  let titleUni;
  try {
    titleUni = (await getBaniByID(id))?.gurmukhiUni;
  } catch (_) {
    titleUni = undefined;
  }
  navigateWhenReady(constant.READER, {
    key: `Reader-${id}`,
    params: { id, title, ...(titleUni && { titleUni }) },
  });
};

// The URL react-native-track-player gives the app's launch intent when its
// notification is tapped (Android only: iOS reports no URL for it).
export const NOW_PLAYING_TAP_URL = "trackplayer://notification.click";

// Whether the Reader in front is already on this screen (see nowPlaying).
const isInFront = (screen) => {
  const route = navigationRef.isReady() ? navigationRef.getCurrentRoute() : null;
  if (route?.name !== constant.READER) return false;
  const { id, pothi } = route.params?.params ?? {};
  if (screen.kind === "pothi") return pothi != null && String(pothi.id) === String(screen.pothi.id);
  return pothi == null && String(id) === String(screen.id);
};

/**
 * Opens the screen of the audio in the player — the bani, or the pothi played
 * whole — with its player showing. `resumeAudio` changes on every tap, so a
 * Reader already open with these params still sees it. Does nothing when the
 * player's track belongs to nothing this run of the app opened.
 *
 * @param {object} [options]
 * @param {() => boolean} [options.unless] asked last, just before opening:
 *   true leaves the app where it is.
 * @param {boolean} [options.leaveIfInFront] do nothing when that screen is
 *   already the one showing, so its player is not brought up again.
 */
export const openNowPlaying = async ({ unless, leaveIfInFront = false } = {}) => {
  let track = null;
  try {
    track = await TrackPlayer.getActiveTrack();
  } catch (_) {
    track = null;
  }
  const owner = nowPlayingFor(track);
  if (!owner) {
    logMessage("openNowPlaying: the player's track belongs to no open screen");
    return;
  }
  const { screen } = owner;
  if (unless?.() || (leaveIfInFront && isInFront(screen))) return;
  const resumeAudio = Date.now();
  if (screen.kind === "pothi") {
    navigateWhenReady(constant.READER, {
      // The key FolderScreen opens a pothi under, so an open pothi is brought
      // back rather than opened twice.
      key: `Reader-pothi-${screen.pothi.id}`,
      params: { pothi: screen.pothi, resumeAudio },
    });
    return;
  }
  navigateWhenReady(constant.READER, {
    key: `Reader-${screen.id}`,
    params: {
      id: screen.id,
      title: screen.title,
      ...(screen.titleUni && { titleUni: screen.titleUni }),
      // A bani read from a folder keeps its Previous / Next.
      ...(screen.pothiBanis && { pothiBanis: screen.pothiBanis }),
      resumeAudio,
    },
  });
};

// This app's own store page — the destination of an "update available" push,
// and of the iOS in-app update prompt (services/appUpdate). The store app
// first, the web listing in the in-app browser if there is none.
export const openOwnStoreListing = async () => {
  const urls = storeUrlsFor({
    androidPkg: constant.APP_ANDROID_PACKAGE,
    iosAppId: constant.APP_IOS_APP_ID,
  });
  if (!urls) return;
  try {
    await Linking.openURL(urls.app);
  } catch (_) {
    await openInAppBrowser(urls.web);
  }
};

// How many notification taps have been reported, so that useNowPlayingTap can
// tell a return to the app that a notification caused.
let notificationTaps = 0;
export const notificationTapCount = () => notificationTaps;

/**
 * Where a tapped notification goes. Takes the notifee event detail (the
 * shape both the reminder scheduler and a push campaign arrive in) and acts
 * on its data payload — see pushRouting for the routes. A payload this build
 * cannot place opens the app where it was, and says so in the breadcrumbs.
 * A second report of a tap already acted on is dropped.
 */
export const navigateTo = async (incoming) => {
  notificationTaps += 1;
  if (isRepeatTap(incoming?.notification?.id)) {
    logMessage("navigateTo: the same tap reported again");
    return;
  }
  const target = routeForNotification(incoming?.notification?.data);
  if (!target) {
    logMessage("navigateTo: notification carried no route this build knows");
    return;
  }
  switch (target.route) {
    case ROUTE_READER:
      await openBani(target);
      return;
    case ROUTE_SEVA:
      openTab(constant.SEVA);
      return;
    case ROUTE_UPDATE:
      navigateWhenReady(constant.DATABASE_UPDATE);
      return;
    case ROUTE_DASHBOARD:
      openTab(constant.DASHBOARD);
      return;
    case ROUTE_SETTINGS:
      navigateWhenReady(constant.SETTINGS);
      return;
    case ROUTE_URL:
      whenReady(() => openInAppBrowser(target.url).catch(logError));
      return;
    case ROUTE_STORE:
      whenReady(() => openOwnStoreListing().catch(logError));
      return;
    default:
      logError(new Error(`navigateTo: unhandled route ${target.route}`));
  }
};
