/**
 * @jest-environment jsdom
 *
 * Regression tests for the sync-scroll line enlargement in the injected
 * WebView script. The old implementation derived sizes from getComputedStyle
 * and wrote absolute px back to el.style.fontSize; under Android's textZoom
 * (computed = specified × system font scale) that multiplied a line's size by
 * the font scale on every highlight/restore cycle, so lines drifted smaller or
 * larger without bound. These tests lock the class-based replacement:
 * exactly one .sync-enlarged node while highlighted (the sung Gurmukhi line
 * only), zero after any reset, and inline font-size never rewritten.
 */
/* global window, document, Element */
// eslint-disable-next-line import/order -- the theme is required after jest.mock below
import script from "./gutkaScript";

jest.mock("react-native", () => ({ Platform: { OS: "ios" } }));

// The real light reading-theme record, not a hand-written stub: the highlight
// behind a sung verse comes from the theme now, and a stub would drift from the
// app the moment a slot was added or renamed.
const theme = require("@theme/reader/themes").READER_THEMES_BY_ID.light;

// Mirrors the DOM that loadHTML/createDiv emit in line mode: one .text-item
// per verse, each holding a gurmukhi div plus translit/translation siblings.
// The Punjabi translation div carries the gurmukhi CLASS (font) but a
// translation data-type — the enlargement must key on data-type.
const LINE_MODE_HTML = `
  <div id="101" class="text-item" data-sequence="1">
    <div class="content-item gurmukhi center" data-type="gurmukhi" style="--fs: 32.4px; font-size: var(--fs);">verse one</div>
    <div class="content-item transliteration center" data-type="transliteration" style="--fs: 25.92px; font-size: var(--fs);">translit one</div>
    <div class="content-item gurmukhi center" data-type="translation" style="--fs: 25.92px; font-size: var(--fs);">punjabi translation one</div>
  </div>
  <div id="102" class="text-item" data-sequence="2">
    <div class="content-item gurmukhi center" data-type="gurmukhi" style="--fs: 32.4px; font-size: var(--fs);">verse two</div>
  </div>
`;

// Mirrors paragraph mode: verses merged into one .text-item, each verse
// wrapped by db.js in a .pline span carrying its sequence and its row ID.
const PARAGRAPH_MODE_HTML = `
  <div id="201" class="text-item" data-sequence="1" data-sequences="|1|2|3|">
    <div class="content-item gurmukhi left" data-type="gurmukhi" style="--fs: 32.4px; font-size: var(--fs);">
      <span class="pline" data-pseq="1" data-id="201">verse one</span>
      <span class="pline" data-pseq="2" data-id="202">verse two</span>
      <span class="pline" data-pseq="3" data-id="203">verse three</span>
    </div>
    <div class="content-item transliteration left" data-type="transliteration" style="--fs: 25.92px; font-size: var(--fs);">translit paragraph</div>
  </div>
`;

const send = (payload) => {
  window.dispatchEvent(new window.MessageEvent("message", { data: JSON.stringify(payload) }));
};

const scrollToSequence = (sequence, isParagraphMode = false, timeout = 5000) =>
  send({ action: "scrollToSequence", sequence, behavior: "auto", timeout, isParagraphMode });

const enlargedNodes = () => document.querySelectorAll(".sync-enlarged");

let scrolledTo;
let scrollOptions;

beforeAll(() => {
  window.ReactNativeWebView = { postMessage: jest.fn() };
  // jsdom implements neither scrollIntoView nor layout; record the targets.
  Element.prototype.scrollIntoView = function scrollIntoViewStub(options) {
    scrolledTo.push(this);
    scrollOptions.push(options);
  };
  // The script attaches its listeners once; per-test state is cleared through
  // its own resetHighlight path in beforeEach below.
  // Executing the generated script string in the jsdom window is exactly how
  // the WebView runs it in production.
  // eslint-disable-next-line no-eval
  window.eval(script(theme));
});

beforeEach(() => {
  jest.useFakeTimers();
  scrolledTo = [];
  scrollOptions = [];
  send({ resetHighlight: true });
  document.body.innerHTML = LINE_MODE_HTML;
});

afterEach(() => {
  jest.useRealTimers();
});

describe("sync-scroll enlargement (line mode)", () => {
  it("enlarges only the sung verse's Gurmukhi line", () => {
    scrollToSequence(1);

    const enlarged = enlargedNodes();
    expect(enlarged).toHaveLength(1);
    expect(enlarged[0]).toBe(
      document.getElementById("101").querySelector('[data-type="gurmukhi"]')
    );
    // Neither the transliteration nor the Punjabi translation (which shares
    // the gurmukhi CSS class) may enlarge.
    expect(
      document.getElementById("101").querySelector(".transliteration").classList
    ).not.toContain("sync-enlarged");
    expect(
      document.getElementById("101").querySelector('[data-type="translation"]').classList
    ).not.toContain("sync-enlarged");
  });

  it("moves the enlargement when the sung line changes", () => {
    scrollToSequence(1);
    scrollToSequence(2);

    const enlarged = enlargedNodes();
    expect(enlarged).toHaveLength(1);
    expect(enlarged[0]).toBe(
      document.getElementById("102").querySelector('[data-type="gurmukhi"]')
    );
  });

  it("clears every enlargement on resetHighlight", () => {
    scrollToSequence(1);
    send({ resetHighlight: true });

    expect(enlargedNodes()).toHaveLength(0);
  });

  it("never rewrites inline font-size across repeated highlight/reset cycles (textZoom drift regression)", () => {
    const gurmukhi = document.getElementById("101").querySelector('[data-type="gurmukhi"]');
    const originalInlineStyle = gurmukhi.getAttribute("style");

    for (let cycle = 0; cycle < 5; cycle += 1) {
      scrollToSequence(1);
      // The inline style must never be touched, highlighted or not — sizing is
      // class-driven. (Asserting on the raw attribute, not style.fontSize:
      // jsdom's CSSOM can't represent var() values.)
      expect(gurmukhi.getAttribute("style")).toBe(originalInlineStyle);
      send({ resetHighlight: true });
    }

    expect(enlargedNodes()).toHaveLength(0);
    expect(gurmukhi.getAttribute("style")).toBe(originalInlineStyle);
  });

  it("removes the enlargement when the highlight timeout elapses", () => {
    scrollToSequence(1, false, 700);
    expect(enlargedNodes()).toHaveLength(1);

    jest.advanceTimersByTime(800);
    expect(enlargedNodes()).toHaveLength(0);
  });

  it("keeps the enlargement when frozen (audio paused)", () => {
    scrollToSequence(1, false, 700);
    send({ freezeHighlight: true });

    jest.advanceTimersByTime(5000);
    expect(enlargedNodes()).toHaveLength(1);
  });
});

describe("sync-scroll highlight", () => {
  // jsdom runs no transitions, so each background write is recorded with the
  // transition the line had at that moment.
  const recordBackgrounds = (line) => {
    const writes = [];
    Object.defineProperty(line.style, "backgroundColor", {
      configurable: true,
      get() {
        return this.getPropertyValue("background-color");
      },
      set(value) {
        writes.push({ value, transition: this.transition });
        this.setProperty("background-color", value);
      },
    });
    return writes;
  };
  const line = (id) => document.getElementById(id);

  it("switches between lines without the background fade", () => {
    const first = recordBackgrounds(line("101"));
    const second = recordBackgrounds(line("102"));
    scrollToSequence(1);
    scrollToSequence(2);

    expect(first.map((w) => w.value)).toEqual([theme.highlight.color, ""]);
    expect(second.map((w) => w.value)).toEqual([theme.highlight.color]);
    [...first, ...second].forEach((w) => expect(w.transition).toBe("none"));
    // The line it left is back to its own width, and fades again for a tuk press.
    expect(line("101").style.width).toBe("");
    expect(line("101").style.transition).toBe("");
    expect(line("102").style.transition).toBe("");
  });

  it("clears without the fade, at the line's end and on a reset", () => {
    const writes = recordBackgrounds(line("101"));
    scrollToSequence(1, false, 700);
    jest.advanceTimersByTime(800);
    scrollToSequence(1);
    send({ resetHighlight: true });

    expect(writes.map((w) => w.value)).toEqual([
      theme.highlight.color,
      "",
      theme.highlight.color,
      "",
    ]);
    writes.forEach((w) => expect(w.transition).toBe("none"));
    expect(line("101").style.width).toBe("");
    expect(line("101").style.transition).toBe("");
  });
});

describe("sync-scroll enlargement (paragraph mode)", () => {
  beforeEach(() => {
    document.body.innerHTML = PARAGRAPH_MODE_HTML;
  });

  it("enlarges only the sung verse's .pline span, not the whole paragraph", () => {
    scrollToSequence(2, true);

    const enlarged = enlargedNodes();
    expect(enlarged).toHaveLength(1);
    expect(enlarged[0]).toBe(document.querySelector('.pline[data-pseq="2"]'));
    expect(document.querySelector('[data-type="gurmukhi"]').classList).not.toContain(
      "sync-enlarged"
    );
  });

  it("moves the enlargement and re-scrolls for a line change WITHIN one paragraph", () => {
    scrollToSequence(2, true);
    const scrollsAfterFirst = scrolledTo.length;
    scrollToSequence(3, true);

    const enlarged = enlargedNodes();
    expect(enlarged).toHaveLength(1);
    expect(enlarged[0]).toBe(document.querySelector('.pline[data-pseq="3"]'));
    // The old element-level check skipped this scroll (same .text-item), so
    // later lines of a long paragraph could sit off-screen.
    expect(scrolledTo.length).toBeGreaterThan(scrollsAfterFirst);
    expect(scrolledTo[scrolledTo.length - 1]).toBe(document.querySelector('.pline[data-pseq="3"]'));
  });

  it("clears the paragraph span enlargement on resetHighlight", () => {
    scrollToSequence(1, true);
    send({ resetHighlight: true });

    expect(enlargedNodes()).toHaveLength(0);
  });
});

describe("opening at a saved position", () => {
  it("opens at a saved verse inside a paragraph, not the paragraph's top", () => {
    document.body.innerHTML = PARAGRAPH_MODE_HTML;
    send({ action: "scrollToPosition", elementId: "203", sequence: "3" });

    expect(scrolledTo).toEqual([document.querySelector('.pline[data-id="203"]')]);
  });

  it("opens at a row by its own id in line mode", () => {
    send({ action: "scrollToPosition", elementId: "102" });

    expect(scrolledTo).toEqual([document.getElementById("102")]);
  });

  it("goes to the last scroll position when the page does not have the saved line", () => {
    send({ action: "scrollToPosition", elementId: "999", fallback: { elementId: "102" } });

    expect(scrolledTo).toEqual([document.getElementById("102")]);
  });

  it("goes to the last scroll position by its place when its id is not on the page", () => {
    send({
      action: "scrollToPosition",
      elementId: "999",
      fallback: { elementId: "gone", sequence: "2" },
    });

    expect(scrolledTo).toEqual([document.getElementById("102")]);
  });

  it("centres a saved line, as a tapped bookmark is", () => {
    send({ action: "scrollToPosition", elementId: "102", center: true, topInset: 100 });

    expect(scrolledTo).toEqual([document.getElementById("102")]);
    expect(scrollOptions).toEqual([expect.objectContaining({ block: "center" })]);
  });

  it("puts the last scroll position at the top when the page does not have the saved line", () => {
    send({
      action: "scrollToPosition",
      elementId: "999",
      center: true,
      fallback: { elementId: "102" },
    });

    expect(scrolledTo).toEqual([document.getElementById("102")]);
    expect(scrollOptions).toEqual([expect.objectContaining({ block: "start" })]);
  });

  describe("a saved line and where the reader left off", () => {
    it("opens where the reader left off when that is below the saved line", () => {
      window.scrollBy = jest.fn();
      send({
        action: "scrollToPosition",
        elementId: "101",
        center: true,
        topInset: 100,
        fallback: { elementId: "102" },
      });

      expect(scrolledTo).toEqual([document.getElementById("102")]);
      expect(scrollOptions).toEqual([expect.objectContaining({ block: "start" })]);
      expect(window.scrollBy).toHaveBeenCalledWith(0, -100);
    });

    it("finds a place below the saved line by its sequence when its id is gone", () => {
      send({
        action: "scrollToPosition",
        elementId: "101",
        center: true,
        fallback: { elementId: "gone", sequence: "2" },
      });

      expect(scrolledTo).toEqual([document.getElementById("102")]);
      expect(scrollOptions).toEqual([expect.objectContaining({ block: "start" })]);
    });

    it("opens scrolled to the end when the reader read to the end past the saved line", () => {
      window.scrollTo = jest.fn();
      send({
        action: "scrollToPosition",
        elementId: "101",
        center: true,
        topInset: 100,
        fallback: { atEnd: true },
      });

      expect(scrolledTo).toEqual([]);
      expect(window.scrollTo).toHaveBeenCalledWith(0, document.documentElement.scrollHeight);
    });

    it("centres a saved last line when the reader read to the end", () => {
      send({
        action: "scrollToPosition",
        elementId: "102",
        center: true,
        fallback: { atEnd: true },
      });

      expect(scrolledTo).toEqual([document.getElementById("102")]);
      expect(scrollOptions).toEqual([expect.objectContaining({ block: "center" })]);
    });

    it("centres the saved line when the reader left off above it", () => {
      send({
        action: "scrollToPosition",
        elementId: "102",
        center: true,
        fallback: { elementId: "101" },
      });

      expect(scrolledTo).toEqual([document.getElementById("102")]);
      expect(scrollOptions).toEqual([expect.objectContaining({ block: "center" })]);
    });

    it("centres the saved line when the reader left off on it", () => {
      send({
        action: "scrollToPosition",
        elementId: "102",
        center: true,
        fallback: { elementId: "102" },
      });

      expect(scrolledTo).toEqual([document.getElementById("102")]);
      expect(scrollOptions).toEqual([expect.objectContaining({ block: "center" })]);
    });

    it("centres a saved verse when the reader left off on the paragraph holding it", () => {
      document.body.innerHTML = PARAGRAPH_MODE_HTML;
      send({
        action: "scrollToPosition",
        elementId: "203",
        center: true,
        fallback: { elementId: "201" },
      });

      expect(scrolledTo).toEqual([document.querySelector('.pline[data-id="203"]')]);
      expect(scrollOptions).toEqual([expect.objectContaining({ block: "center" })]);
    });

    it("opens in a later pothi bani the reader scrolled on into", () => {
      document.body.innerHTML = `
        <div class="pothi-bani" data-bani="1"><div id="301" class="text-item">a</div></div>
        <div class="pothi-bani" data-bani="2"><div id="401" class="text-item">b</div></div>`;
      send({
        action: "scrollToPosition",
        elementId: "301",
        center: true,
        fallback: { elementId: "401" },
      });

      expect(scrolledTo).toEqual([document.getElementById("401")]);
      expect(scrollOptions).toEqual([expect.objectContaining({ block: "start" })]);
    });

    it("centres the saved line in a later pothi bani over a place in an earlier one", () => {
      document.body.innerHTML = `
        <div class="pothi-bani" data-bani="1"><div id="301" class="text-item">a</div></div>
        <div class="pothi-bani" data-bani="2"><div id="401" class="text-item">b</div></div>`;
      send({
        action: "scrollToPosition",
        elementId: "401",
        center: true,
        fallback: { elementId: "301" },
      });

      expect(scrolledTo).toEqual([document.getElementById("401")]);
      expect(scrollOptions).toEqual([expect.objectContaining({ block: "center" })]);
    });
  });

  describe("the position reported after opening", () => {
    // jsdom has no layout: every line measures at the top, so a re-measure
    // reports the first line. A page taller than the screen keeps it off the end.
    const fireScroll = () => (window.onscroll || document.onscroll)(new Event("scroll"));
    const lastReport = () =>
      window.ReactNativeWebView.postMessage.mock.calls
        .map(([data]) => data)
        .filter((data) => String(data).startsWith("scroll-elementId-"))
        .pop();

    beforeEach(() => {
      Object.defineProperty(document.documentElement, "scrollHeight", {
        configurable: true,
        value: 10000,
      });
      window.ReactNativeWebView.postMessage.mockClear();
    });

    afterEach(() => {
      delete document.documentElement.scrollHeight;
    });

    it("reports the line it opened at, not the line above it", () => {
      send({ action: "scrollToPosition", elementId: "102", topInset: 100 });
      fireScroll();

      expect(lastReport()).toBe("scroll-elementId-102|seq-2");
    });

    it("measures again once the opening jump has settled", () => {
      send({ action: "scrollToPosition", elementId: "102", topInset: 100 });
      jest.advanceTimersByTime(800);
      fireScroll();

      expect(lastReport()).toBe("scroll-elementId-101|seq-1");
    });

    it("reports the line above a centred saved line, as measured", () => {
      send({ action: "scrollToPosition", elementId: "102", center: true });
      fireScroll();

      expect(lastReport()).toBe("scroll-elementId-101|seq-1");
    });
  });

  it("keeps the room for the bottom bar in place before it scrolls", () => {
    document.body.style.paddingBottom = "";
    send({ action: "scrollToPosition", elementId: "102", center: true, bottomInset: 150 });

    expect(document.body.style.paddingBottom).toBe("150px");
  });
});

// Auto-scroll rate. The slider runs 1-100 and maps onto px/s through fixed
// points, straight between them. This pins the points, so a "make it faster"
// change is deliberate rather than a side effect.
describe("auto-scroll rate", () => {
  const RATE_POINTS = [
    [1, 20],
    [20, 70],
    [40, 100],
    [70, 140],
    [90, 175],
    [100, 240],
  ];
  const expectedRate = (speed) => {
    const i = RATE_POINTS.findIndex(([step]) => speed <= step);
    if (i <= 0) return RATE_POINTS[0][1];
    const [fromStep, fromRate] = RATE_POINTS[i - 1];
    const [toStep, toRate] = RATE_POINTS[i];
    return fromRate + ((speed - fromStep) / (toStep - fromStep)) * (toRate - fromRate);
  };

  // Stop the loop and give it a frame to notice, so each measurement starts
  // from a dead loop whatever the previous one left behind.
  const stop = () => {
    send({ autoScroll: 0 });
    jest.advanceTimersByTime(100);
  };

  const measure = (speed) => {
    stop();
    // jsdom has no layout: give the page somewhere to scroll to.
    Object.defineProperty(document.documentElement, "scrollHeight", {
      configurable: true,
      value: 100000,
    });
    window.innerHeight = 800;
    window.scrollBy = jest.fn();

    const started = window.performance.now();
    send({ autoScroll: speed });
    // Long enough that the sub-half-pixel remainder the loop holds back each
    // frame is negligible even at the slowest setting.
    for (let i = 0; i < 200; i += 1) jest.advanceTimersByTime(16);
    const elapsedSec = (window.performance.now() - started) / 1000;
    const scrolled = window.scrollBy.mock.calls.reduce((sum, [, px]) => sum + px, 0);
    stop();
    return scrolled / elapsedSec;
  };

  it.each([1, 20, 50, 90, 100])("scrolls slider step %i at its mapped px/s", (speed) => {
    // Within 3%: the loop holds back any sub-pixel remainder each frame.
    expect(Math.abs(measure(speed) / expectedRate(speed) - 1)).toBeLessThan(0.03);
  });

  it("scrolls only whole pixels (>= 1) per scrollBy call to avoid iOS sub-pixel rounding", () => {
    measure(1);
    expect(window.scrollBy).toHaveBeenCalled();
    window.scrollBy.mock.calls.forEach(([, px]) => {
      expect(Number.isInteger(px)).toBe(true);
      expect(px).toBeGreaterThanOrEqual(1);
    });
  });

  it("makes each speed preset clearly faster than the one before", () => {
    const rates = [20, 40, 70, 90, 100].map(measure);
    rates.slice(1).forEach((rate, i) => expect(rate / rates[i]).toBeGreaterThan(1.2));
  });
});

// A foldable's page margin changes with the fold. It is applied by message so
// the page never reloads, and the page scrolls by exactly the change so the
// line being read stays where it was.
describe("setTopMargin", () => {
  const setScrollY = (y) => {
    Object.defineProperty(window, "scrollY", { value: y, configurable: true });
  };

  beforeEach(() => {
    window.scrollBy = jest.fn();
    document.body.style.marginTop = "50px";
  });

  afterEach(() => {
    setScrollY(0);
  });

  it("sets the body margin", () => {
    setScrollY(0);
    send({ action: "setTopMargin", value: 54 });
    expect(document.body.style.marginTop).toBe("54px");
  });

  it("scrolls by the change, so a scrolled page keeps its line", () => {
    setScrollY(900);
    send({ action: "setTopMargin", value: 54 });
    expect(window.scrollBy).toHaveBeenCalledWith(0, 4);
    send({ action: "setTopMargin", value: 50 });
    expect(window.scrollBy).toHaveBeenLastCalledWith(0, -4);
  });

  it("does not scroll a page that is at the top", () => {
    setScrollY(0);
    send({ action: "setTopMargin", value: 54 });
    expect(window.scrollBy).not.toHaveBeenCalled();
  });

  it("does nothing when the margin is unchanged", () => {
    setScrollY(900);
    send({ action: "setTopMargin", value: 50 });
    expect(window.scrollBy).not.toHaveBeenCalled();
    expect(document.body.style.marginTop).toBe("50px");
  });

  it("ignores a value that is not a margin", () => {
    setScrollY(900);
    ["abc", -5].forEach((value) => send({ action: "setTopMargin", value }));
    expect(window.scrollBy).not.toHaveBeenCalled();
    expect(document.body.style.marginTop).toBe("50px");
  });
});

// Arriving at the very top or end of the bani brings the bars back: the page
// reports "edge" once on arrival, in place of the "hide" the same scroll would
// have sent. Mid-bani, scrolling still hides and shows the bars as before.
describe("edge arrival", () => {
  // 1000px of reading range: document 2000, viewport 1000, no bottom inset.
  const scrollTo = (y) => {
    Object.defineProperty(window, "scrollY", { value: y, configurable: true });
    Object.defineProperty(window, "pageYOffset", { value: y, configurable: true });
    window.onscroll();
  };
  const posted = () => window.ReactNativeWebView.postMessage.mock.calls.map(([m]) => m);
  const bars = () => posted().filter((m) => m === "edge" || m === "hide" || m === "show");

  beforeEach(() => {
    Object.defineProperty(document.documentElement, "scrollHeight", {
      value: 2000,
      configurable: true,
    });
    Object.defineProperty(window, "innerHeight", { value: 1000, configurable: true });
    document.body.style.paddingBottom = "0px";
    send({ autoScroll: 0 });
    // Clear any restore/sync guard an earlier test left running.
    jest.advanceTimersByTime(5000);
    scrollTo(500);
    window.ReactNativeWebView.postMessage.mockClear();
  });

  afterEach(() => {
    scrollTo(0);
  });

  it("reports the end once, instead of hiding the bars", () => {
    scrollTo(800);
    scrollTo(1000);
    scrollTo(1000);
    expect(bars()).toEqual(["hide", "edge"]);
  });

  // The blank inset under the last line (body padding-bottom) is there for the
  // nav bar to land on. Progress reaches 100% as the last line touches the
  // bottom of the screen, but the bars must wait until the inset is fully in
  // view — brought back at 100%, they came down over the last lines instead.
  it("brings the bars back only once the bottom inset is fully in view", () => {
    document.body.style.paddingBottom = "100px"; // reading range now ends at 900
    scrollTo(800);
    scrollTo(900);
    expect(posted()).toContain("scroll-progress-1.0000");
    scrollTo(950);
    expect(bars()).not.toContain("edge");

    scrollTo(1000); // the page can scroll no further
    expect(bars()).toEqual(["hide", "hide", "hide", "edge"]);
  });

  it("reports the top on arrival", () => {
    scrollTo(200);
    scrollTo(0);
    expect(bars()).toEqual(["show", "edge"]);
  });

  it("hides and shows mid-bani exactly as before", () => {
    scrollTo(700);
    scrollTo(400);
    expect(bars()).toEqual(["hide", "show"]);
  });

  it("reports the edge again after leaving and coming back", () => {
    scrollTo(1000);
    scrollTo(900);
    scrollTo(1000);
    expect(bars().filter((m) => m === "edge")).toHaveLength(2);
  });

  it("does not report an edge for a position-restore jump", () => {
    send({ action: "scrollToPosition", elementId: "101" });
    scrollTo(1000);
    expect(bars()).not.toContain("edge");
  });
});

// A pothi read whole is one page with a section per bani. The page tells the
// Reader which bani the top line is in, and whether that bani's last line is on
// screen, so each bani is credited as the reader passes through it.
describe("pothi read whole", () => {
  // Document layout, in page pixels, for a 1000px viewport:
  // bani 1 spans 0–1500 (lines 401 and 402), bani 2 spans 1500–3000 (line 501).
  const POTHI_HTML = `
    <section class="pothi-bani" data-bani="1" data-top="0" data-height="1500">
      <div id="401" class="text-item" data-sequence="1" data-top="0" data-height="750"></div>
      <div id="402" class="text-item" data-sequence="2" data-top="750" data-height="750"></div>
    </section>
    <section class="pothi-bani" data-bani="2" data-top="1500" data-height="1500">
      <div id="501" class="text-item" data-sequence="1" data-top="1500" data-height="1500"></div>
    </section>
  `;
  const realRect = Element.prototype.getBoundingClientRect;
  const scrollTo = (y) => {
    Object.defineProperty(window, "scrollY", { value: y, configurable: true });
    Object.defineProperty(window, "pageYOffset", { value: y, configurable: true });
    window.onscroll();
  };
  const pothiMessages = () =>
    window.ReactNativeWebView.postMessage.mock.calls
      .map(([m]) => m)
      .filter((m) => m.startsWith("pothi-"));

  beforeEach(() => {
    Element.prototype.getBoundingClientRect = function layoutStub() {
      const top = Number(this.getAttribute("data-top") || 0) - window.scrollY;
      const height = Number(this.getAttribute("data-height") || 0);
      return { top, bottom: top + height, height, left: 0, right: 0, width: 0 };
    };
    Object.defineProperty(document.documentElement, "scrollHeight", {
      value: 3000,
      configurable: true,
    });
    Object.defineProperty(window, "innerHeight", { value: 1000, configurable: true });
    document.body.innerHTML = POTHI_HTML;
    send({ autoScroll: 0 });
    // Each test's fake clock starts from the real time, so a restore window an
    // earlier test opened can still be running; a minute is past any of them.
    jest.advanceTimersByTime(60 * 1000);
    // Every test starts in bani 2, so what it reports does not depend on
    // where the test before it stopped.
    scrollTo(1500);
    window.ReactNativeWebView.postMessage.mockClear();
  });

  afterEach(() => {
    Element.prototype.getBoundingClientRect = realRect;
    scrollTo(0);
  });

  it("reports the bani the top line is in, once each time it changes", () => {
    scrollTo(0);
    scrollTo(750);
    scrollTo(1500);
    expect(pothiMessages().filter((m) => m.startsWith("pothi-bani-"))).toEqual([
      "pothi-bani-1",
      "pothi-bani-2",
    ]);
  });

  it("reports when the reader brings a bani's last line on screen, and when it leaves", () => {
    scrollTo(0);
    scrollTo(600);
    scrollTo(650);
    scrollTo(100);
    expect(pothiMessages()).toEqual([
      "pothi-bani-1",
      "pothi-end-1-0",
      "pothi-end-1-1",
      "pothi-end-1-0",
    ]);
  });

  it("does not count a position restore as reaching a bani's end", () => {
    send({ action: "scrollToPosition", elementId: "402" });
    scrollTo(600);
    expect(pothiMessages()).toEqual(["pothi-bani-1"]);

    jest.advanceTimersByTime(1000);
    scrollTo(610);
    expect(pothiMessages()).toEqual(["pothi-bani-1", "pothi-end-1-1"]);
  });

  it("reports nothing for a single bani, which has no sections", () => {
    document.body.innerHTML = LINE_MODE_HTML;
    scrollTo(0);
    scrollTo(10);
    expect(pothiMessages()).toEqual([]);
  });
});

// Skipped while long press to save a Tuk is switched off (commented out in
// gutkaScript.js's touchstart handler). Un-skip when it is brought back.
describe.skip("Tuk long-press", () => {
  const touch = (type, target, x = 0, y = 0) => {
    const event = new window.Event(type, { bubbles: true });
    event.touches = type === "touchend" ? [] : [{ clientX: x, clientY: y }];
    target.dispatchEvent(event);
  };

  const tukMessages = () =>
    window.ReactNativeWebView.postMessage.mock.calls
      .map(([m]) => m)
      .filter((m) => m.startsWith("{"))
      .map((m) => JSON.parse(m))
      .filter((m) => m.type === "tukLongPress");

  beforeEach(() => {
    window.ReactNativeWebView.postMessage.mockClear();
  });

  it("sends the pressed line's Gurmukhi after half a second", () => {
    const translation = document.getElementById("101").querySelector('[data-type="translation"]');
    touch("touchstart", translation);
    jest.advanceTimersByTime(499);
    expect(tukMessages()).toHaveLength(0);

    jest.advanceTimersByTime(1);
    expect(tukMessages()).toEqual([
      {
        type: "tukLongPress",
        elementId: "101",
        baniId: null,
        sequence: "1",
        tukText: "verse one",
        translationText: "punjabi translation one",
      },
    ]);
  });

  it("takes the Gurmukhi by its data-type, not by being the first line", () => {
    document.body.innerHTML = `
      <div id="301" class="text-item" data-sequence="4">
        <div class="content-item transliteration" data-type="transliteration">translit first</div>
        <div class="content-item gurmukhi" data-type="gurmukhi">the gurbani</div>
      </div>`;
    touch("touchstart", document.getElementById("301"));
    jest.advanceTimersByTime(500);
    expect(tukMessages()[0].tukText).toBe("the gurbani");
  });

  it("names the bani a line belongs to when a pothi is read whole", () => {
    document.body.innerHTML = `
      <section class="pothi-bani" data-bani="2">
        <div id="401" class="text-item" data-sequence="1">
          <div class="content-item gurmukhi" data-type="gurmukhi">pothi line</div>
        </div>
      </section>`;
    touch("touchstart", document.getElementById("401"));
    jest.advanceTimersByTime(500);
    expect(tukMessages()[0]).toMatchObject({ elementId: "401", baniId: "2" });
  });

  it("does not fire when the finger moves (a scroll, not a press)", () => {
    const line = document.getElementById("101").querySelector('[data-type="gurmukhi"]');
    touch("touchstart", line, 0, 0);
    touch("touchmove", line, 0, 40);
    jest.advanceTimersByTime(1000);
    expect(tukMessages()).toHaveLength(0);
  });

  it("does not fire when the finger lifts early", () => {
    const line = document.getElementById("101").querySelector('[data-type="gurmukhi"]');
    touch("touchstart", line);
    jest.advanceTimersByTime(300);
    touch("touchend", line);
    jest.advanceTimersByTime(1000);
    expect(tukMessages()).toHaveLength(0);
  });

  it("does not toggle the bars when a long-press lifts", () => {
    const line = document.getElementById("101").querySelector('[data-type="gurmukhi"]');
    touch("touchstart", line);
    jest.advanceTimersByTime(600);
    touch("touchend", line);
    expect(window.ReactNativeWebView.postMessage).not.toHaveBeenCalledWith("toggle");
  });

  it("marks exactly the saved Tuks the Reader sends", () => {
    send({ bookmarkedTuks: [102] });
    expect(document.getElementById("101").classList).not.toContain("tuk-bookmarked");
    expect(document.getElementById("102").classList).toContain("tuk-bookmarked");

    send({ bookmarkedTuks: ["101"] });
    expect(document.getElementById("101").classList).toContain("tuk-bookmarked");
    expect(document.getElementById("102").classList).not.toContain("tuk-bookmarked");

    send({ bookmarkedTuks: [] });
    expect(document.querySelectorAll(".tuk-bookmarked")).toHaveLength(0);
  });

  describe("in paragraph mode", () => {
    beforeEach(() => {
      document.body.innerHTML = PARAGRAPH_MODE_HTML;
    });

    const verse = (id) => document.querySelector(`.pline[data-id="${id}"]`);

    it("names the pressed verse by its own row ID, the id it has in line mode", () => {
      touch("touchstart", verse(202));
      jest.advanceTimersByTime(500);
      expect(tukMessages()).toEqual([
        {
          type: "tukLongPress",
          elementId: "202",
          baniId: null,
          sequence: "2",
          tukText: "verse two",
          translationText: "",
        },
      ]);
    });

    it("takes the paragraph's first verse when the press lands outside the Gurmukhi", () => {
      touch("touchstart", document.querySelector('[data-type="transliteration"]'));
      jest.advanceTimersByTime(500);
      expect(tukMessages()[0]).toMatchObject({
        elementId: "201",
        sequence: "1",
        tukText: "verse one",
        translationText: "",
      });
    });

    it("highlights the pressed verse, not the whole paragraph", () => {
      touch("touchstart", verse(203));
      jest.advanceTimersByTime(200);
      expect(verse(203).classList).toContain("tuk-pressing");
      expect(document.getElementById("201").classList).not.toContain("tuk-pressing");
    });

    it("marks saved verses one by one and never the paragraph itself", () => {
      send({ bookmarkedTuks: ["201", 203] });
      expect(verse(201).classList).toContain("tuk-bookmarked");
      expect(verse(202).classList).not.toContain("tuk-bookmarked");
      expect(verse(203).classList).toContain("tuk-bookmarked");
      expect(document.getElementById("201").classList).not.toContain("tuk-bookmarked");

      send({ bookmarkedTuks: [] });
      expect(document.querySelectorAll(".tuk-bookmarked")).toHaveLength(0);
    });

    it("jumps to a verse inside a paragraph and reports the paragraph's sequences", () => {
      window.ReactNativeWebView.postMessage.mockClear();
      send({ bookmark: 202 });
      expect(scrolledTo).toEqual([verse(202)]);
      expect(window.ReactNativeWebView.postMessage).toHaveBeenCalledWith("sequenceString-1");
    });

    it("centres a tapped bookmark, clear of the header and bottom bar", () => {
      send({ bookmark: 202, block: "center" });
      expect(scrolledTo).toEqual([verse(202)]);
      expect(scrollOptions[0].block).toBe("center");
    });

    it("takes any other jump to the top", () => {
      send({ bookmark: 202 });
      expect(scrollOptions[0].block).toBe("start");
    });

    it("ignores a bookmark that is on neither a line nor a verse", () => {
      send({ bookmark: 999 });
      expect(scrolledTo).toEqual([]);
    });
  });
});
