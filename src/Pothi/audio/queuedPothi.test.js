/* eslint-env jest */
import {
  clearQueuedPothi,
  openPothiReader,
  queuedPothiSnapshot,
  setQueuedPothi,
  subscribeQueuedPothi,
} from "./queuedPothi";

beforeEach(() => {
  clearQueuedPothi(queuedPothiSnapshot().pothiId);
});

describe("queuedPothi", () => {
  it("says which pothi is queued, and whether a Reader is open on it", () => {
    setQueuedPothi("p1", "My pothi");
    expect(queuedPothiSnapshot()).toEqual({
      pothiId: "p1",
      title: "My pothi",
      readerOpen: false,
    });
    const close = openPothiReader("p1");
    expect(queuedPothiSnapshot().readerOpen).toBe(true);
    close();
    expect(queuedPothiSnapshot().readerOpen).toBe(false);
  });

  it("counts a Reader on another pothi as no Reader on this one", () => {
    setQueuedPothi("p1", "My pothi");
    const close = openPothiReader("p2");
    expect(queuedPothiSnapshot().readerOpen).toBe(false);
    close();
  });

  it("keeps a Reader open until every one opened has closed, each closing once", () => {
    const first = openPothiReader("p1");
    const second = openPothiReader("p1");
    setQueuedPothi("p1", "My pothi");
    first();
    first();
    expect(queuedPothiSnapshot().readerOpen).toBe(true);
    second();
    expect(queuedPothiSnapshot().readerOpen).toBe(false);
  });

  it("is cleared only by the pothi queued", () => {
    setQueuedPothi("p1", "My pothi");
    clearQueuedPothi("p2");
    expect(queuedPothiSnapshot().pothiId).toBe("p1");
    clearQueuedPothi("p1");
    expect(queuedPothiSnapshot()).toEqual({ pothiId: null, title: null, readerOpen: false });
  });

  it("tells listeners of a change, and keeps its snapshot while nothing changes", () => {
    const listener = jest.fn();
    const unsubscribe = subscribeQueuedPothi(listener);
    setQueuedPothi("p1", "My pothi");
    const snapshot = queuedPothiSnapshot();
    setQueuedPothi("p1", "My pothi");
    expect(listener).toHaveBeenCalledTimes(1);
    expect(queuedPothiSnapshot()).toBe(snapshot);
    unsubscribe();
    clearQueuedPothi("p1");
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
