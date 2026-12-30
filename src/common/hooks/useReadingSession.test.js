/* eslint-env jest */
import { AppState } from "react-native";
import { act, renderHook } from "@testing-library/react-native";

import useReadingSession, { READ_SAVE_EVERY_MS } from "./useReadingSession";

const mockInsertReadSession = jest.fn();
const mockUpdateReadSession = jest.fn(() => Promise.resolve());
const mockUpsertDailyActivity = jest.fn(() => Promise.resolve());
const mockIncrementBaniReadCount = jest.fn(() => Promise.resolve());
const mockRequestPush = jest.fn();
let mockAccount = "anon";

jest.mock("@common", () => ({
  logError: jest.fn(),
  trackBaniCompleted: jest.fn(() => Promise.resolve()),
}));

jest.mock("../../database/analytics", () => ({
  currentAccountKey: () => mockAccount,
  insertReadSession: (...a) => mockInsertReadSession(...a),
  updateReadSession: (...a) => mockUpdateReadSession(...a),
  upsertDailyActivity: (...a) => mockUpsertDailyActivity(...a),
  incrementBaniReadCount: (...a) => mockIncrementBaniReadCount(...a),
}));

jest.mock("../../services/dashboard/syncSignal", () => ({
  requestPush: (...a) => mockRequestPush(...a),
}));

const T0 = new Date("2026-08-20T10:00:00Z").getTime();

const savedBanis = () => mockInsertReadSession.mock.calls.map(([row]) => row.bani_id);

// Seconds of reading added to each day, across every save.
const readingByDay = () =>
  mockUpsertDailyActivity.mock.calls.reduce((byDay, [{ date, reading_seconds_delta: s }]) => {
    // eslint-disable-next-line no-param-reassign
    byDay[date] = (byDay[date] ?? 0) + s;
    return byDay;
  }, {});

// The saves of one sitting run one after another on a promise chain.
const flush = () =>
  act(async () => {
    for (let i = 0; i < 10; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      await Promise.resolve();
    }
  });

describe("useReadingSession", () => {
  let listeners;
  let focused;
  let navigation;
  let appStateChange;
  let nextRowId;

  const render = (baniId) =>
    renderHook(
      ({ id }) =>
        useReadingSession({
          baniId: id,
          baniTitle: `bani ${id}`,
          navigation,
          scrollPercentRef: { current: 0 },
        }),
      { initialProps: { id: baniId } }
    );

  beforeEach(() => {
    listeners = {};
    focused = true;
    mockAccount = "anon";
    nextRowId = 1;
    navigation = {
      addListener: (event, cb) => {
        listeners[event] = cb;
        return () => {};
      },
      isFocused: () => focused,
    };
    jest.spyOn(AppState, "addEventListener").mockImplementation((event, cb) => {
      appStateChange = cb;
      return { remove: () => {} };
    });
    mockInsertReadSession.mockReset();
    mockInsertReadSession.mockImplementation(() => {
      const insertId = nextRowId;
      nextRowId += 1;
      return Promise.resolve({ insertId });
    });
    mockUpdateReadSession.mockClear();
    mockUpsertDailyActivity.mockClear();
    mockIncrementBaniReadCount.mockClear();
    mockRequestPush.mockClear();
    jest.useFakeTimers();
    jest.setSystemTime(T0);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("records the bani being left and times the new one when it swaps in place", async () => {
    const { rerender } = render(1);

    jest.setSystemTime(T0 + 60_000);
    // A pothi's Previous / Next changes the params only: no focus, no blur.
    rerender({ id: 2 });
    await flush();
    expect(savedBanis()).toEqual([1]);
    expect(mockInsertReadSession.mock.calls[0][0].duration_seconds).toBe(60);

    jest.setSystemTime(T0 + 90_000);
    act(() => listeners.blur());
    await flush();
    expect(savedBanis()).toEqual([1, 2]);
    expect(mockInsertReadSession.mock.calls[1][0].duration_seconds).toBe(30);
  });

  it("does not start timing while another screen is on top", async () => {
    focused = false;
    const { rerender } = render(1);
    jest.setSystemTime(T0 + 60_000);
    rerender({ id: 2 });
    act(() => listeners.blur());
    await flush();
    expect(savedBanis()).toEqual([]);
  });

  it("records one session however many exit signals fire", async () => {
    const { unmount } = render(1);
    jest.setSystemTime(T0 + 45_000);
    act(() => {
      listeners.beforeRemove();
      listeners.blur();
    });
    unmount();
    await flush();
    expect(savedBanis()).toEqual([1]);
    expect(mockIncrementBaniReadCount).toHaveBeenCalledTimes(1);
  });

  it("records nothing while there is no bani yet, then times the one that arrives", async () => {
    // A pothi read as one scroll has no current bani until its contents load.
    const { rerender } = render(null);
    jest.setSystemTime(T0 + 30_000);
    act(() => listeners.blur());
    await flush();
    expect(savedBanis()).toEqual([]);

    rerender({ id: 3 });
    jest.setSystemTime(T0 + 50_000);
    act(() => listeners.blur());
    await flush();
    expect(savedBanis()).toEqual([3]);
    expect(mockInsertReadSession.mock.calls[0][0].duration_seconds).toBe(20);
  });

  it("saves the reading while the Reader stays open, so an app that is ended keeps it", async () => {
    render(1);

    // Three periodic saves and no exit signal: the app is ended right after.
    for (let i = 0; i < 3; i += 1) {
      act(() => jest.advanceTimersByTime(READ_SAVE_EVERY_MS));
      // eslint-disable-next-line no-await-in-loop
      await flush();
    }

    expect(mockInsertReadSession).toHaveBeenCalledTimes(1);
    expect(mockUpdateReadSession).toHaveBeenCalledTimes(2);
    expect(mockUpdateReadSession.mock.calls[1]).toEqual([
      1,
      expect.objectContaining({ duration_seconds: 90 }),
    ]);
    expect(readingByDay()).toEqual({ "2026-08-20": 90 });
    expect(mockIncrementBaniReadCount).toHaveBeenCalledTimes(1);
    // Only the end of a sitting asks for a push.
    expect(mockRequestPush).not.toHaveBeenCalled();
  });

  it("adds only what the periodic saves left over when the sitting ends", async () => {
    render(1);
    act(() => jest.advanceTimersByTime(READ_SAVE_EVERY_MS * 2));
    await flush();

    jest.setSystemTime(Date.now() + 12_400);
    act(() => listeners.blur());
    await flush();

    // One row for the sitting, brought up to its full length.
    expect(mockInsertReadSession).toHaveBeenCalledTimes(1);
    const lastUpdate = mockUpdateReadSession.mock.calls.at(-1);
    expect(lastUpdate).toEqual([1, expect.objectContaining({ duration_seconds: 72 })]);
    // The day's reading adds up to exactly the sitting.
    expect(readingByDay()).toEqual({ "2026-08-20": 72 });
    expect(mockIncrementBaniReadCount).toHaveBeenCalledTimes(1);
    expect(mockRequestPush).toHaveBeenCalledTimes(1);
  });

  it("saves on iOS's inactive state and carries on timing the same sitting", async () => {
    render(1);
    jest.setSystemTime(T0 + 40_000);
    act(() => appStateChange("inactive"));
    await flush();
    expect(readingByDay()).toEqual({ "2026-08-20": 40 });

    // Back from the app switcher without leaving: the same sitting goes on.
    act(() => appStateChange("active"));
    jest.setSystemTime(T0 + 50_000);
    act(() => appStateChange("background"));
    await flush();

    expect(mockInsertReadSession).toHaveBeenCalledTimes(1);
    expect(mockUpdateReadSession.mock.calls.at(-1)).toEqual([
      1,
      expect.objectContaining({ duration_seconds: 50 }),
    ]);
    expect(readingByDay()).toEqual({ "2026-08-20": 50 });
  });

  it("writes nothing on a periodic save while no sitting is in progress", async () => {
    focused = false;
    render(1);
    act(() => jest.advanceTimersByTime(READ_SAVE_EVERY_MS * 3));
    await flush();
    expect(mockInsertReadSession).not.toHaveBeenCalled();
    expect(mockUpsertDailyActivity).not.toHaveBeenCalled();
  });

  it("splits a sitting saved along the way at local midnight", async () => {
    const beforeMidnight = new Date(2026, 7, 20, 23, 59, 40).getTime();
    jest.setSystemTime(beforeMidnight);
    render(1);
    act(() => jest.advanceTimersByTime(READ_SAVE_EVERY_MS));
    await flush();

    jest.setSystemTime(beforeMidnight + 50_000);
    act(() => listeners.blur());
    await flush();

    expect(readingByDay()).toEqual({ "2026-08-20": 20, "2026-08-21": 30 });
  });

  it("starts a new row when the account changes mid-sitting", async () => {
    render(1);
    act(() => jest.advanceTimersByTime(READ_SAVE_EVERY_MS));
    await flush();

    mockAccount = "account-a";
    jest.setSystemTime(Date.now() + 10_000);
    act(() => listeners.blur());
    await flush();

    expect(mockInsertReadSession).toHaveBeenCalledTimes(2);
    expect(mockUpdateReadSession).not.toHaveBeenCalled();
  });
});
