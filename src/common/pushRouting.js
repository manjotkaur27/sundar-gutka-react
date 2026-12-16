// Where a tapped push notification takes the user — the pure half, so every
// route rule has a unit test and the navigation code only has to act on the
// answer.
//
// A campaign puts its destination in the message DATA, never in the title or
// body, as `route` plus whatever that route needs:
//
//   route=reader        id=<baniId> [gurmukhi=<title>]   open a bani
//   route=seva                                            the Seva page
//   route=update                                          Database Update
//   route=dashboard                                       the Dashboard
//   route=settings                                        Settings
//   route=url           url=<https://…>                   the in-app browser
//   route=store                                           this app's store page
//
// A message with no `route` but with an `id` is a reminder (the shape the
// app's own scheduled notifications have always used) and opens the bani. A
// message with neither, or with a route this build does not know, opens the
// app on whatever screen it was on — an old build must not break on a new
// campaign, and a typo in the console must not either.

export const ROUTE_READER = "reader";
export const ROUTE_SEVA = "seva";
export const ROUTE_UPDATE = "update";
export const ROUTE_DASHBOARD = "dashboard";
export const ROUTE_SETTINGS = "settings";
export const ROUTE_URL = "url";
export const ROUTE_STORE = "store";

const HTTPS = /^https:\/\/\S+$/i;

const str = (value) => (value == null ? "" : String(value).trim());

/**
 * @param {object|undefined} data the notification's data payload
 * @returns {null | { route: string, id?: string, title?: string, url?: string }}
 */
export const routeForNotification = (data) => {
  if (!data || typeof data !== "object") return null;
  const route = str(data.route).toLowerCase();
  const id = str(data.id);

  if (route === ROUTE_READER || (!route && id)) {
    // A bani id is a positive integer; anything else is not a bani.
    if (!/^\d+$/.test(id)) return null;
    return { route: ROUTE_READER, id, title: str(data.gurmukhi) || undefined };
  }
  if (route === ROUTE_URL) {
    const url = str(data.url);
    return HTTPS.test(url) ? { route: ROUTE_URL, url } : null;
  }
  if ([ROUTE_SEVA, ROUTE_UPDATE, ROUTE_DASHBOARD, ROUTE_SETTINGS, ROUTE_STORE].includes(route)) {
    return { route };
  }
  return null;
};

/** How long after a tap a second report of the same notification is the same tap. */
export const REPEAT_TAP_WINDOW_MS = 60 * 1000;

/**
 * A filter that recognises a second report of the same tap, by notification id.
 *
 * One tap can reach the app twice when it launches the app from closed:
 *   - Android, a notification the app posted (a reminder, or a campaign shown
 *     through notifee): notifee hands the press to the background handler in
 *     index.js AND returns it from getInitialNotification.
 *   - iOS, a push: React Native Firebase stores the tap for
 *     getInitialNotification and also emits it as "opened", queuing that event
 *     until onNotificationOpenedApp is listening
 *     (RNFBMessaging+UNUserNotificationCenter.m, RNFBRCTEventEmitter.m).
 * Acted on twice, a `url` campaign opens the browser twice.
 *
 * Both reports carry the same id (notifee's notification id, or the push's
 * messageId) and arrive within seconds of each other. A window rather than a
 * permanent record, because a reminder keeps its id from one day to the next
 * (notifications.reminderNotificationId) and tomorrow's tap must still open.
 * A report without an id is never a repeat: there is nothing to match it by.
 *
 * @returns {(id: string|undefined, now?: number) => boolean} true for a repeat
 */
export const repeatTapFilter = (windowMs = REPEAT_TAP_WINDOW_MS) => {
  const seen = new Map();
  return (id, now = Date.now()) => {
    if (!id) return false;
    seen.forEach((at, key) => {
      if (now - at >= windowMs) seen.delete(key);
    });
    if (seen.has(id)) return true;
    seen.set(id, now);
    return false;
  };
};

export default routeForNotification;
