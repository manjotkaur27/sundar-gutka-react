/* eslint-env jest */
import {
  closeSitting,
  countListenWithSitting,
  markSittingComplete,
  openSitting,
  resetSittings,
} from "./readingSittings";

const MIN = 60 * 1000;

const sittingOf = (baniId, now, { complete = false } = {}) => {
  const state = { complete, credited: 0 };
  const sitting = openSitting(baniId, {
    now,
    isComplete: () => state.complete,
    credit: () => {
      state.credited += 1;
    },
  });
  return { sitting, state };
};

beforeEach(() => resetSittings());

describe("countListenWithSitting", () => {
  it("is the listen's own paath with no sitting of that bani", () => {
    sittingOf(9, 0);
    expect(countListenWithSitting(2, 0, 20 * MIN)).toBe("own");
  });

  it("completes the open sitting the listen played along with, once", () => {
    const { state } = sittingOf(2, 0);
    expect(countListenWithSitting(2, 1 * MIN, 20 * MIN)).toBe("credited");
    expect(state.credited).toBe(1);
  });

  it("counts nothing more when the sitting was read through during the listen", () => {
    // Sync-scroll took the text to the end before the audio got there.
    const { state } = sittingOf(2, 0, { complete: true });
    expect(countListenWithSitting(2, 1 * MIN, 20 * MIN)).toBe("counted");
    expect(state.credited).toBe(0);
  });

  it("counts nothing more for a sitting completed during the listen and since closed", () => {
    const { sitting } = sittingOf(2, 0);
    markSittingComplete(sitting, 15 * MIN);
    closeSitting(sitting, 16 * MIN);
    expect(countListenWithSitting(2, 1 * MIN, 20 * MIN)).toBe("counted");
  });

  it("is a paath of its own when the sitting was read through before the listen began", () => {
    // Read in the morning, the Reader left open, listened to in the evening.
    const { sitting, state } = sittingOf(2, 0, { complete: true });
    markSittingComplete(sitting, 10 * MIN);
    expect(countListenWithSitting(2, 600 * MIN, 620 * MIN)).toBe("own");
    expect(state.credited).toBe(0);
  });

  it("is a paath of its own when the sitting it overlapped closed unread", () => {
    // The Reader was left part way and the audio played on in the background.
    const { sitting } = sittingOf(2, 0);
    closeSitting(sitting, 5 * MIN);
    expect(countListenWithSitting(2, 1 * MIN, 20 * MIN)).toBe("own");
  });

  it("ignores a sitting that closed before the listen began", () => {
    const { sitting } = sittingOf(2, 0);
    markSittingComplete(sitting, 2 * MIN);
    closeSitting(sitting, 3 * MIN);
    expect(countListenWithSitting(2, 10 * MIN, 30 * MIN)).toBe("own");
  });

  it("completes a sitting opened part way through the listen", () => {
    const { state } = sittingOf(2, 10 * MIN);
    expect(countListenWithSitting(2, 0, 20 * MIN)).toBe("credited");
    expect(state.credited).toBe(1);
  });

  it("matches the bani whether its id is a number or a string", () => {
    sittingOf("2", 0);
    expect(countListenWithSitting(2, 0, 20 * MIN)).toBe("credited");
  });
});
