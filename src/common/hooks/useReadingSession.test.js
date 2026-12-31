/* eslint-env jest */
import { AppState } from "react-native";
import { act, renderHook } from "@testing-library/react-native";
import { countListenWithSitting, resetSittings } from "../readingSittings";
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
const savedCompleted = () => mockInsertReadSession.mock.calls.map(([row]) => row.completed);

describe("useReadingSession", () => {
  let listeners;
  let focused;
  let navigation;
  let appStateChange;

  const render = (baniId) =>
    renderHook(
      ({ id }) =>
        useReadingSession({
          baniId: id,
          baniTitle: `bani ${id}`,
          navigation,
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
    jest.spyOn(AppState, "addEventListener").mockImplementation((event, cb) => {
      appStateChange = cb;
      return { remove: () => {} };
    });
    mockInsertReadSession.mockClear();
    resetSittings();
    jest.useFakeTimers();
    jest.setSystemTime(T0);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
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

  it("saves nothing while the Reader stays open, only when it is left", () => {
    render(1);
    act(() => jest.advanceTimersByTime(10 * 60_000));
    expect(savedBanis()).toEqual([]);

    act(() => listeners.blur());
    expect(savedBanis()).toEqual([1]);
  });

  it("is not read until it is reported read through", () => {
    render(1);
    jest.setSystemTime(T0 + 60_000);
    act(() => listeners.blur());
    expect(savedCompleted()).toEqual([false]);
  });

  it("stays read once read through, wherever it is scrolled after", () => {
    const { result } = render(1);
    jest.setSystemTime(T0 + 20_000);
    act(() => result.current.markRead(1));
    // Scrolled straight back to the top and left soon after: no later report
    // undoes it.
    jest.setSystemTime(T0 + 25_000);
    act(() => listeners.blur());
    expect(savedCompleted()).toEqual([true]);
  });

  it("takes no report for a bani other than the sitting's own", () => {
    const { result } = render(1);
    jest.setSystemTime(T0 + 20_000);
    act(() => result.current.markRead(2));
    act(() => listeners.blur());
    expect(savedCompleted()).toEqual([false]);
  });

  it("takes no report once the sitting has ended", () => {
    const { result } = render(1);
    jest.setSystemTime(T0 + 20_000);
    act(() => appStateChange("background"));
    act(() => result.current.markRead(1));

    act(() => appStateChange("active"));
    jest.setSystemTime(T0 + 40_000);
    act(() => appStateChange("background"));
    expect(savedCompleted()).toEqual([false, false]);
  });

  it("starts the sitting after a return to the app unread", () => {
    const { result } = render(1);
    jest.setSystemTime(T0 + 20_000);
    act(() => result.current.markRead(1));
    act(() => appStateChange("background"));

    act(() => appStateChange("active"));
    jest.setSystemTime(T0 + 40_000);
    act(() => appStateChange("background"));
    expect(savedCompleted()).toEqual([true, false]);
  });

  describe("with a listen to the same bani", () => {
    it("is completed by a listen heard through while it is open", () => {
      render(1);
      jest.setSystemTime(T0 + 60_000);
      expect(countListenWithSitting(1, T0, Date.now())).toBe("credited");

      act(() => listeners.blur());
      expect(savedCompleted()).toEqual([true]);
    });

    it("already counts the paath when it was read through during the listen", () => {
      // Sync-scroll took the text to the end first, then the reader scrolled up.
      const { result } = render(1);
      jest.setSystemTime(T0 + 50_000);
      act(() => result.current.markRead(1));

      jest.setSystemTime(T0 + 60_000);
      expect(countListenWithSitting(1, T0, Date.now())).toBe("counted");
      act(() => listeners.blur());
      expect(savedCompleted()).toEqual([true]);
    });

    it("leaves a listen begun after it was read through as a paath of its own", () => {
      const { result } = render(1);
      jest.setSystemTime(T0 + 10_000);
      act(() => result.current.markRead(1));

      const listenStart = T0 + 60_000;
      jest.setSystemTime(listenStart + 600_000);
      expect(countListenWithSitting(1, listenStart, Date.now())).toBe("own");
    });

    it("is not taken by a listen to another bani", () => {
      render(1);
      jest.setSystemTime(T0 + 60_000);
      expect(countListenWithSitting(2, T0, Date.now())).toBe("own");
    });

    it("is not taken once the Reader has been left", () => {
      render(1);
      jest.setSystemTime(T0 + 30_000);
      act(() => listeners.blur());
      jest.setSystemTime(T0 + 600_000);
      expect(countListenWithSitting(1, T0, Date.now())).toBe("own");
    });
  });
});
