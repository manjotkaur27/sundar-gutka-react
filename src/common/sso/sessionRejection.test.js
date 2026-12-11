/* eslint-env jest */
/**
 * The line between the requests that hear a 401 and the one hook that owns the
 * session. What it must guarantee: every subscriber hears each refused token,
 * an unsubscribed listener hears nothing more, and a call with no token —
 * a request that was never authenticated — reports nothing at all.
 */
import { onTokenRejected, reportTokenRejected } from "./sessionRejection";

const mockLogError = jest.fn();
jest.mock("../firebase/crashlytics", () => ({ logError: (...a) => mockLogError(...a) }));

const unsubscribers = [];

beforeEach(() => jest.clearAllMocks());
const subscribe = (listener) => {
  const unsubscribe = onTokenRejected(listener);
  unsubscribers.push(unsubscribe);
  return unsubscribe;
};

afterEach(() => {
  unsubscribers.splice(0).forEach((unsubscribe) => unsubscribe());
});

describe("reportTokenRejected", () => {
  it("hands the refused token to a subscriber", () => {
    const listener = jest.fn();
    subscribe(listener);

    reportTokenRejected("tok-a");

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith("tok-a");
  });

  it("reaches every subscriber", () => {
    const first = jest.fn();
    const second = jest.fn();
    subscribe(first);
    subscribe(second);

    reportTokenRejected("tok-a");

    expect(first).toHaveBeenCalledWith("tok-a");
    expect(second).toHaveBeenCalledWith("tok-a");
  });

  it.each([
    ["null", null],
    ["undefined", undefined],
    ["an empty string", ""],
  ])("reports nothing without a token (%s)", (_label, token) => {
    const listener = jest.fn();
    subscribe(listener);

    reportTokenRejected(token);

    expect(listener).not.toHaveBeenCalled();
  });

  it("reports each refusal, not just the first", () => {
    const listener = jest.fn();
    subscribe(listener);

    reportTokenRejected("tok-a");
    reportTokenRejected("tok-a");
    reportTokenRejected("tok-b");

    expect(listener.mock.calls).toEqual([["tok-a"], ["tok-a"], ["tok-b"]]);
  });

  it("is harmless with no subscriber at all", () => {
    expect(() => reportTokenRejected("tok-a")).not.toThrow();
  });
});

describe("a listener that throws", () => {
  it("is logged, and does not throw into the request that reported", () => {
    subscribe(() => {
      throw new Error("listener broke");
    });

    expect(() => reportTokenRejected("tok-a")).not.toThrow();
    expect(mockLogError).toHaveBeenCalledTimes(1);
    expect(mockLogError.mock.calls[0][0]).toBeInstanceOf(Error);
    expect(mockLogError.mock.calls[0][0].message).toContain("listener broke");
  });

  it("does not stop the listeners after it from hearing the refusal", () => {
    const before = jest.fn();
    const after = jest.fn();
    subscribe(before);
    subscribe(() => {
      throw new Error("listener broke");
    });
    subscribe(after);

    reportTokenRejected("tok-a");

    expect(before).toHaveBeenCalledWith("tok-a");
    expect(after).toHaveBeenCalledWith("tok-a");
  });

  it("logs a thrown non-Error value too", () => {
    subscribe(() => {
      // eslint-disable-next-line no-throw-literal
      throw "plain string";
    });

    reportTokenRejected("tok-a");

    expect(mockLogError.mock.calls[0][0].message).toContain("plain string");
  });

  it("logs nothing when every listener succeeds", () => {
    subscribe(jest.fn());

    reportTokenRejected("tok-a");

    expect(mockLogError).not.toHaveBeenCalled();
  });
});

describe("onTokenRejected", () => {
  it("returns an unsubscribe after which the listener hears nothing", () => {
    const listener = jest.fn();
    const unsubscribe = subscribe(listener);

    unsubscribe();
    reportTokenRejected("tok-a");

    expect(listener).not.toHaveBeenCalled();
  });

  it("removes only the listener it was returned for", () => {
    const kept = jest.fn();
    const removed = jest.fn();
    subscribe(kept);
    const unsubscribe = subscribe(removed);

    unsubscribe();
    reportTokenRejected("tok-a");

    expect(kept).toHaveBeenCalledWith("tok-a");
    expect(removed).not.toHaveBeenCalled();
  });

  it("can be unsubscribed twice without disturbing anyone else", () => {
    const kept = jest.fn();
    subscribe(kept);
    const unsubscribe = subscribe(jest.fn());

    unsubscribe();
    expect(() => unsubscribe()).not.toThrow();
    reportTokenRejected("tok-a");

    expect(kept).toHaveBeenCalledTimes(1);
  });

  it("lets a listener unsubscribe itself while being notified", () => {
    const later = jest.fn();
    let unsubscribeSelf;
    const once = jest.fn(() => unsubscribeSelf());
    unsubscribeSelf = subscribe(once);
    subscribe(later);

    reportTokenRejected("tok-a");
    reportTokenRejected("tok-b");

    expect(once).toHaveBeenCalledTimes(1);
    expect(later.mock.calls).toEqual([["tok-a"], ["tok-b"]]);
  });

  it("can subscribe again after unsubscribing (a remount)", () => {
    const listener = jest.fn();
    subscribe(listener)();
    subscribe(listener);

    reportTokenRejected("tok-a");

    expect(listener).toHaveBeenCalledTimes(1);
  });
});
