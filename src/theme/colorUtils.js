// Small colour helpers, so no call site has to hand-write a colour that a token
// already defines.
//
// These exist because of one specific failure: the Dashboard's activity heat
// map carried its own `isDark ? "85,141,231" : "17,57,121"` rgb pair, hand-typed
// beside the blue every other element on the same screen took from the theme.
// The two then drifted, and the heat cells ended up a visibly different blue to
// the ring around today. Deriving the ramp from the token makes that impossible.

import { parseColor } from "./reader/contrast";

/**
 * `"#113979"` -> `"17,57,121"`, ready to drop into an `rgba(...)` string.
 * Accepts 3- or 6-digit hex, with or without the leading `#`.
 *
 * Returns null for anything it cannot parse, so a caller can fall back rather
 * than render `rgba(NaN,NaN,NaN,0.5)` — which paints nothing and is invisible
 * to look at but very visible as a missing element.
 */
export const hexToRgb = (hex) => {
  if (typeof hex !== "string") return null;
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  const n = parseInt(h, 16);
  /* eslint-disable no-bitwise */
  return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
  /* eslint-enable no-bitwise */
};

/**
 * A token colour at partial strength, as an `rgba()` string.
 *
 * Prefer a real semantic role where one exists — this is for genuine ramps
 * (a heat map, a fading gradient) where a discrete token per step would be
 * inventing a dozen roles nobody names.
 */
export const withAlpha = (hex, alpha) => {
  const rgb = hexToRgb(hex);
  return rgb ? `rgba(${rgb},${alpha})` : "transparent";
};

/**
 * An OPAQUE blend of two hex colours: `t` of 0 returns `from`, 1 returns `to`.
 *
 * Different from `withAlpha`, and the difference matters. `withAlpha` produces a
 * translucent colour whose final appearance depends on whatever it lands on;
 * this produces a fixed colour that looks the same everywhere. Use it to derive
 * a step BETWEEN two tokens — a translation colour one notch down from the body
 * ink — where a translucent value would shift against a background image or a
 * highlight and stop being the step you designed.
 *
 * Returns `from` unchanged if either colour cannot be parsed, so a caller gets a
 * real colour rather than `rgba(NaN,…)`, which paints nothing.
 */
export const mix = (from, to, t) => {
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  if (!a || !b) return from;
  const ca = a.split(",").map(Number);
  const cb = b.split(",").map(Number);
  const channel = (i) => Math.round(ca[i] + (cb[i] - ca[i]) * t);
  const hex = [0, 1, 2].map((i) => channel(i).toString(16).padStart(2, "0")).join("");
  return `#${hex}`;
};

// HSL here is exact — no rounding. A hex that goes through HSL and back with
// rounding at each step comes out a shade off (#D35400 became #D15400), so the
// hex stays the colour and HSL is only ever a way to reason about it.

const toHexByte = (n) =>
  Math.min(255, Math.max(0, Math.round(n)))
    .toString(16)
    .padStart(2, "0")
    .toUpperCase();

/**
 * Any colour string the app holds (`#rgb`, `#rrggbb`, `rgb()`, `rgba()`) as
 * `#RRGGBB`, or null. Alpha is dropped: a theme colour is always opaque.
 */
export const normalizeHex = (input) => {
  const rgb = parseColor(input);
  if (!rgb) return null;
  return `#${rgb.map(toHexByte).join("")}`;
};

/** `#RRGGBB` → `{ h: 0–360, s: 0–100, l: 0–100 }`, unrounded. */
export const hexToHsl = (hex) => {
  const rgb = parseColor(hex);
  if (!rgb) return null;
  const [r, g, b] = rgb.map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (delta !== 0) {
    s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
    if (max === r) h = ((g - b) / delta + (g < b ? 6 : 0)) * 60;
    else if (max === g) h = ((b - r) / delta + 2) * 60;
    else h = ((r - g) / delta + 4) * 60;
  }
  return { h, s: s * 100, l: l * 100 };
};

/** `{ h, s, l }` → `#RRGGBB`. */
export const hslToHex = (h, s, l) => {
  const sN = s / 100;
  const lN = l / 100;
  const k = (n) => (n + h / 30) % 12;
  const a = sN * Math.min(lN, 1 - lN);
  const f = (n) => lN - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return `#${[f(0), f(8), f(4)].map((v) => toHexByte(v * 255)).join("")}`;
};

export default { hexToRgb, withAlpha, mix };

/**
 * Picks the variant of a value that belongs to the active theme.
 *
 * For things that legitimately differ by mode but are NOT colours the token
 * layer can hold — a screenshot shot against a dark UI, another company's icon
 * ground. Keeping them keyed by mode means the call site reads a lookup instead
 * of repeating `mode === "dark" ? … : …`, and a third theme later is a new key
 * rather than a new branch at every site.
 *
 * @param {{mode: string}} theme The active theme.
 * @param {Object} byMode `{ light, dark }`.
 * @param {*} [fallback] Used when the active mode has no entry.
 */
export const pickByMode = (theme, byMode, fallback = undefined) =>
  (byMode && byMode[theme.mode]) ?? fallback;
