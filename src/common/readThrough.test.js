/* eslint-env jest */
import { createPothiReadThrough, scrolledIntoEnd } from "./readThrough";

describe("scrolledIntoEnd", () => {
  it("is reaching the end when scrolled down into it", () => {
    expect(scrolledIntoEnd(0, 95)).toBe(true);
    expect(scrolledIntoEnd(94, 100)).toBe(true);
  });

  it("is not reaching it short of the end", () => {
    expect(scrolledIntoEnd(0, 94)).toBe(false);
  });

  it("is not reaching it when already there: opened at a saved end, or scrolled up from it", () => {
    expect(scrolledIntoEnd(100, 97)).toBe(false);
    expect(scrolledIntoEnd(97, 100)).toBe(false);
  });

  it("is reaching it again after scrolling back up above it", () => {
    expect(scrolledIntoEnd(60, 98)).toBe(true);
  });
});

describe("createPothiReadThrough", () => {
  it("reads a bani whose last line comes on screen from above it", () => {
    const pothi = createPothiReadThrough();
    pothi.enter("2", null, false);
    expect(pothi.endShown("2", false)).toBe(false);
    expect(pothi.endShown("2", true)).toBe(true);
  });

  it("reads a bani come forward into when its last line comes on screen at once", () => {
    // A bani short enough to fit on screen when its top reaches the top.
    const pothi = createPothiReadThrough();
    pothi.enter("2", null, false);
    pothi.endShown("2", false);
    pothi.enter("4", "2", true);
    expect(pothi.endShown("4", true)).toBe(true);
  });

  it("does not read the bani opened in with its last line already on screen", () => {
    const pothi = createPothiReadThrough();
    pothi.enter("10", null, false);
    expect(pothi.endShown("10", true)).toBe(false);
  });

  it("reads a bani scrolled on past after being above its end", () => {
    const pothi = createPothiReadThrough();
    pothi.enter("2", null, false);
    pothi.endShown("2", false);
    expect(pothi.enter("4", "2", true)).toBe(true);
    // Come forward into, so already above its end when left forward.
    expect(pothi.enter("6", "4", true)).toBe(true);
  });

  it("does not read a bani only scrolled up into from the next and back out", () => {
    const pothi = createPothiReadThrough();
    pothi.enter("4", null, false);
    pothi.endShown("4", false);
    pothi.enter("6", "4", true);
    // Up into the end of 4 — its last line on screen — and straight back down.
    expect(pothi.enter("4", "6", false)).toBe(false);
    expect(pothi.endShown("4", true)).toBe(false);
    expect(pothi.enter("6", "4", true)).toBe(false);
  });

  it("reads a bani scrolled back up into once the reader goes above its end and down again", () => {
    const pothi = createPothiReadThrough();
    pothi.enter("6", null, false);
    pothi.enter("4", "6", false);
    expect(pothi.endShown("4", true)).toBe(false);
    pothi.endShown("4", false);
    expect(pothi.endShown("4", true)).toBe(true);
  });

  it("does not read the bani opened in when left forward before going above its end", () => {
    const pothi = createPothiReadThrough();
    pothi.enter("9", null, false);
    expect(pothi.enter("10", "9", true)).toBe(false);
  });
});
