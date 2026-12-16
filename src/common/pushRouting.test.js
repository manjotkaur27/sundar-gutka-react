/* eslint-env jest */
import {
  REPEAT_TAP_WINDOW_MS,
  ROUTE_READER,
  ROUTE_SEVA,
  ROUTE_STORE,
  ROUTE_URL,
  repeatTapFilter,
  routeForNotification,
} from "./pushRouting";

// The data a campaign author types into the Firebase console is untrusted
// input as far as the app is concerned: these pin that a typo, an old build
// or a missing field opens the app rather than crashing it or navigating
// somewhere odd.

describe("routeForNotification", () => {
  it("opens a bani for a reminder-shaped payload with no route", () => {
    expect(routeForNotification({ id: "21", gurmukhi: "ਜਪੁਜੀ ਸਾਹਿਬ" })).toEqual({
      route: ROUTE_READER,
      id: "21",
      title: "ਜਪੁਜੀ ਸਾਹਿਬ",
    });
  });

  it("opens a bani for an explicit reader route", () => {
    expect(routeForNotification({ route: "reader", id: 4 })).toEqual({
      route: ROUTE_READER,
      id: "4",
      title: undefined,
    });
  });

  it("refuses a reader route whose id is not a bani id", () => {
    expect(routeForNotification({ route: "reader", id: "japji" })).toBeNull();
    expect(routeForNotification({ route: "reader" })).toBeNull();
  });

  it("accepts the named screens, case-insensitively", () => {
    expect(routeForNotification({ route: "Seva" })).toEqual({ route: ROUTE_SEVA });
    expect(routeForNotification({ route: "store" })).toEqual({ route: ROUTE_STORE });
  });

  it("opens only https urls in the browser", () => {
    const url = "https://khalisfoundation.org/donate";
    expect(routeForNotification({ route: "url", url })).toEqual({ route: ROUTE_URL, url });
    expect(routeForNotification({ route: "url", url: "http://insecure.example" })).toBeNull();
    expect(routeForNotification({ route: "url", url: "not a url" })).toBeNull();
    expect(routeForNotification({ route: "url" })).toBeNull();
  });

  it("answers null for an unknown route, an empty payload and a missing one", () => {
    expect(routeForNotification({ route: "lottery" })).toBeNull();
    expect(routeForNotification({})).toBeNull();
    expect(routeForNotification(undefined)).toBeNull();
    expect(routeForNotification("seva")).toBeNull();
  });
});

describe("repeatTapFilter", () => {
  // A tap that launches the app is reported twice: notifee's background
  // handler and getInitialNotification on Android, both Firebase handlers on
  // iOS. Only the first report may act.
  it("passes the first report of a tap and stops the second", () => {
    const isRepeat = repeatTapFilter();
    expect(isRepeat("0:1764230000000000%abc", 1000)).toBe(false);
    expect(isRepeat("0:1764230000000000%abc", 3000)).toBe(true);
  });

  it("passes every different notification", () => {
    const isRepeat = repeatTapFilter();
    expect(isRepeat("a", 1000)).toBe(false);
    expect(isRepeat("b", 1000)).toBe(false);
  });

  // A reminder is posted under the same id every day.
  it("passes the same id again once the window has gone by", () => {
    const isRepeat = repeatTapFilter();
    expect(isRepeat("reminder-21", 0)).toBe(false);
    expect(isRepeat("reminder-21", REPEAT_TAP_WINDOW_MS - 1)).toBe(true);
    expect(isRepeat("reminder-21", REPEAT_TAP_WINDOW_MS)).toBe(false);
  });

  it("measures the window from the first report, not the repeat", () => {
    const isRepeat = repeatTapFilter(100);
    expect(isRepeat("x", 0)).toBe(false);
    expect(isRepeat("x", 90)).toBe(true);
    expect(isRepeat("x", 100)).toBe(false);
  });

  it("never stops a report with no id, since there is nothing to match", () => {
    const isRepeat = repeatTapFilter();
    expect(isRepeat(undefined, 1000)).toBe(false);
    expect(isRepeat(undefined, 1000)).toBe(false);
    expect(isRepeat("", 1000)).toBe(false);
  });

  it("keeps a separate record per filter", () => {
    const first = repeatTapFilter();
    const second = repeatTapFilter();
    expect(first("a", 1000)).toBe(false);
    expect(second("a", 1000)).toBe(false);
  });
});
