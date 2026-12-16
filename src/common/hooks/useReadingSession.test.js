/* eslint-env jest */
import { act, renderHook } from "@testing-library/react-native";
import useReadingSession from "./useReadingSession";

const mockInsertReadSession = jest.fn(() => Promise.resolve());

jest.mock("@common", () => ({
  logError: jest.fn(),
  trackBaniCompleted: jest.fn(() => Promise.resolve()),
}));

jest.mock("../../database/analytics", () => ({
  insertReadSession: (...a) => mockInsertReadSession(...a),
  upsertDailyActivity: jest.fn(() => Promise.resolve()),
  incrementBaniReadCount: jest.fn(() => Promise.resolve()),
  enqueueAnalyticsWrite: (fn) => fn(),
}));

jest.mock("../../services/dashboard/syncSignal", () => ({
  requestPush: jest.fn(),
}));

const T0 = new Date("2026-08-20T10:00:00Z").getTime();

const savedBanis = () => mockInsertReadSession.mock.calls.map(([row]) => row.bani_id);

describe("useReadingSession", () => {
  let listeners;
  let focused;
  let navigation;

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
    navigation = {
      addListener: (event, cb) => {
        listeners[event] = cb;
        return () => {};
      },
      isFocused: () => focused,
    };
    mockInsertReadSession.mockClear();
    jest.useFakeTimers();
    jest.setSystemTime(T0);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("records the bani being left and times the new one when it swaps in place", () => {
    const { rerender } = render(1);

    jest.setSystemTime(T0 + 60_000);
    // A pothi's Previous / Next changes the params only: no focus, no blur.
    rerender({ id: 2 });
    expect(savedBanis()).toEqual([1]);
    expect(mockInsertReadSession.mock.calls[0][0].duration_seconds).toBe(60);

    jest.setSystemTime(T0 + 90_000);
    act(() => listeners.blur());
    expect(savedBanis()).toEqual([1, 2]);
    expect(mockInsertReadSession.mock.calls[1][0].duration_seconds).toBe(30);
  });

  it("does not start timing while another screen is on top", () => {
    focused = false;
    const { rerender } = render(1);
    jest.setSystemTime(T0 + 60_000);
    rerender({ id: 2 });
    act(() => listeners.blur());
    expect(savedBanis()).toEqual([]);
  });

  it("records one session however many exit signals fire", () => {
    const { unmount } = render(1);
    jest.setSystemTime(T0 + 45_000);
    act(() => {
      listeners.beforeRemove();
      listeners.blur();
    });
    unmount();
    expect(savedBanis()).toEqual([1]);
  });

  it("records nothing while there is no bani yet, then times the one that arrives", () => {
    // A pothi read as one scroll has no current bani until its contents load.
    const { rerender } = render(null);
    jest.setSystemTime(T0 + 30_000);
    act(() => listeners.blur());
    expect(savedBanis()).toEqual([]);

    rerender({ id: 3 });
    jest.setSystemTime(T0 + 50_000);
    act(() => listeners.blur());
    expect(savedBanis()).toEqual([3]);
    expect(mockInsertReadSession.mock.calls[0][0].duration_seconds).toBe(20);
  });
});
