import { hexToHsl, hslToHex, mix } from "@theme/colorUtils";
import { neutral } from "@theme/palette";
import { AA_CONTRAST, contrastRatio } from "./contrast";
import { CUSTOM_THEME_ID, minContrast, PRESET_ID } from "./customTheme";
import { PRESET_FILE_PREFIX, themeImageUri } from "./customThemeImage";
import {
  DEFAULT_PICTURE_LAYOUT,
  isDefaultPictureLayout,
  pictureBackground,
  sanitizePictureLayout,
} from "./pictureLayout";
import { THEME_ID_PATTERN } from "./registry";

// The curated background pictures ("presets") — the pure half.
//
// The catalog is the server's (khalis-users-api, theme_background_presets),
// DB-driven like the audio catalog: a picture is added, replaced or withdrawn
// there with no app release. Each preset carries a `version` that changes
// whenever its picture does, so the file a phone keeps is named after it —
// a replaced picture is a new file, and nothing anywhere shows a stale copy
// from an image cache keyed by the old name.
//
// A preset goes on a Theme Builder theme (`backgroundPresetId`, synced; the
// file in `backgroundImage`, on this phone only — exactly as a downloaded
// photo), or behind any of the themes we provide — Light, Dark and every theme
// the backend serves (`themeBackgrounds`, a synced setting) — the only change
// those themes allow.

export { PRESET_ID };
const VERSION = /^[0-9a-f]{12}$/;
const HEX = /^#[0-9A-F]{6}$/i;
// Without measured tones a picture is assumed to reach pure black and white.
const UNKNOWN_TONES = { dark: neutral[1000], light: neutral[0] };
const OPACITY = { min: 0.05, max: 0.7 };

/**
 * How large the setting may grow, serialised. It syncs as ONE value and the
 * server refuses a value over 8 KB — which fails the whole settings sync, not
 * just this setting — so it is held well under that. An entry's size depends
 * on its ids and on whether it carries a crop, so the cap is on bytes, not on
 * a count of themes. 7.5 KB holds a hundred uncropped entries at the longest
 * ids (a theme id is at most 32 characters, a preset id 36).
 */
export const MAX_THEME_BACKGROUNDS_BYTES = 7.5 * 1024;

export const emptyThemeBackgrounds = () => ({});

const cleanNames = (raw) => {
  if (!raw || typeof raw !== "object") return null;
  const names = {};
  Object.entries(raw).forEach(([lang, name]) => {
    if (typeof name === "string" && name.trim()) names[lang] = name.trim();
  });
  return names.en ? names : null;
};

/** The catalog as the server sent it, reduced to presets this build can use. */
export const sanitizePresets = (raw) =>
  (Array.isArray(raw) ? raw : [])
    .map((p) => {
      if (!p || !PRESET_ID.test(p.id) || !VERSION.test(p.version)) return null;
      const names = cleanNames(p.names);
      const opacity = Number(p.opacity);
      if (!names || !Number.isFinite(opacity)) return null;
      const tones =
        HEX.test(p.tones?.dark) && HEX.test(p.tones?.light)
          ? { dark: p.tones.dark.toUpperCase(), light: p.tones.light.toUpperCase() }
          : UNKNOWN_TONES;
      return {
        id: p.id,
        names,
        version: p.version,
        opacity: Math.min(OPACITY.max, Math.max(OPACITY.min, opacity)),
        tones,
      };
    })
    .filter(Boolean);

/**
 * One theme's entry in the setting, read: `{ preset, layout }`, or null when
 * it names no valid picture. An entry is stored as the preset id alone when
 * the picture fills the screen from its centre in both orientations — the form
 * every entry had before a picture could be cropped, so those read unchanged —
 * and as `{ preset, layout }` otherwise (see pictureLayout).
 */
export const themeBackgroundEntry = (raw) => {
  if (typeof raw === "string") {
    return PRESET_ID.test(raw) ? { preset: raw, layout: DEFAULT_PICTURE_LAYOUT } : null;
  }
  // `test` would read a missing id as the string "undefined", a valid one.
  if (!raw || typeof raw.preset !== "string" || !PRESET_ID.test(raw.preset)) return null;
  return { preset: raw.preset, layout: sanitizePictureLayout(raw.layout) };
};

/** An entry as the setting stores it: see themeBackgroundEntry. */
export const storedThemeBackground = (entry) => {
  const read = themeBackgroundEntry(entry);
  if (!read) return null;
  return isDefaultPictureLayout(read.layout) ? read.preset : read;
};

/** True when two entries (either form, or null) put the same picture the same way. */
export const sameThemeBackground = (a, b) =>
  JSON.stringify(storedThemeBackground(a)) === JSON.stringify(storedThemeBackground(b));

/**
 * The setting — `{ [themeId]: entry }` — reduced to valid entries, each in its
 * stored form. A theme with no picture has no entry. A Theme Builder theme
 * carries its own picture, so the custom id never has one here.
 *
 * Entries are kept for themes this phone does not list right now (withdrawn
 * for a while, or not fetched yet): the theme comes back with its picture, and
 * another device's choice is never dropped. The earliest entries win the cap;
 * setThemeBackground puts the newest choice first.
 */
export const sanitizeThemeBackgrounds = (raw) => {
  const value = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return value;
  let full = false;
  Object.entries(raw).forEach(([themeId, entry]) => {
    if (full || themeId === CUSTOM_THEME_ID || !THEME_ID_PATTERN.test(themeId)) return;
    const stored = storedThemeBackground(entry);
    if (!stored) return;
    value[themeId] = stored;
    if (JSON.stringify(value).length > MAX_THEME_BACKGROUNDS_BYTES) {
      delete value[themeId];
      full = true;
    }
  });
  return value;
};

/** The file a phone keeps for one version of a preset. */
export const presetFileName = (id, version) => `${PRESET_FILE_PREFIX}${id}-${version}.jpg`;

/** A preset's name in the app's language, English when it has none. */
export const presetName = (preset, lang) => {
  const short = typeof lang === "string" ? lang.split("-")[0] : "en";
  return preset?.names?.[short] || preset?.names?.en || "";
};

/** Every preset this phone needs a file for: on its own themes, or behind one of ours. */
export const presetsInUse = ({ savedCustomThemes, customThemeConfig, themeBackgrounds }) => {
  const ids = new Set();
  [...(savedCustomThemes || []), customThemeConfig].forEach((t) => {
    if (t?.backgroundPresetId) ids.add(t.backgroundPresetId);
  });
  Object.values(themeBackgrounds || {}).forEach((entry) => {
    const read = themeBackgroundEntry(entry);
    if (read) ids.add(read.preset);
  });
  return [...ids].sort();
};

/**
 * What to do about the presets in use, given a catalog this phone just
 * fetched — as the audio reconcile does for downloaded tracks:
 *
 *   • gone from the catalog (withdrawn) → drop the file; themes using it show
 *     their colour until it comes back;
 *   • a new version (the picture was replaced) → fetch the new file;
 *   • the same version already here → nothing.
 *
 * @returns {{ download: {id, file}[], withdraw: string[] }}
 */
export const planPresetFiles = ({ inUse, catalog, files }) => {
  const byId = new Map((catalog || []).map((p) => [p.id, p]));
  const download = [];
  const withdraw = [];
  inUse.forEach((id) => {
    const preset = byId.get(id);
    if (!preset) {
      if (files?.[id]) withdraw.push(id);
      return;
    }
    const file = presetFileName(id, preset.version);
    if (files?.[id] !== file) download.push({ id, file });
  });
  return { download, withdraw };
};

const SEARCH_STEPS = 16;

/** The colours a picture drawn at `opacity` can make the ground. */
export const pictureGrounds = (ground, opacity, tones = UNKNOWN_TONES) => [
  mix(ground, tones.dark, opacity),
  mix(ground, tones.light, opacity),
];

/**
 * How strongly a picture may be drawn behind text in `inks`: `wanted`, or less
 * where that would take any of them below AA.
 *
 * Every pixel that matters lies between the picture's darkest and lightest
 * tones (measured by the server from the file itself), so text that holds AA
 * against the ground faded toward each holds it against the whole picture.
 */
export const safePictureOpacity = (ground, inks, wanted, tones = UNKNOWN_TONES) => {
  const holds = (o) =>
    inks.every((ink) => minContrast(ink, pictureGrounds(ground, o, tones)) >= AA_CONTRAST);
  if (holds(wanted)) return wanted;
  let lo = 0;
  let hi = wanted;
  for (let i = 0; i < SEARCH_STEPS; i += 1) {
    const mid = (lo + hi) / 2;
    if (holds(mid)) lo = mid;
    else hi = mid;
  }
  return Math.floor(lo * 100) / 100;
};

/**
 * `color` made readable against every ground by changing its lightness alone —
 * darker over a light page, lighter over a dark one — so an orange Vishram
 * mark stays orange and a blue heading stays blue, only deeper or paler. The
 * text ink is the fallback when no lightness of that hue is readable.
 */
export const readableKeepingHue = (color, grounds, ink) => {
  if (!color || minContrast(color, grounds) >= AA_CONTRAST) return color;
  const hsl = hexToHsl(color);
  if (!hsl) return ink;
  const darker = (contrastRatio(ink, "#000000") ?? 1) < (contrastRatio(ink, "#FFFFFF") ?? 1);
  for (let step = 1; step <= 50; step += 1) {
    const l = darker ? hsl.l - step * 2 : hsl.l + step * 2;
    if (l < 0 || l > 100) break;
    const candidate = hslToHex(hsl.h, hsl.s, l);
    if (minContrast(candidate, grounds) >= AA_CONTRAST) return candidate;
  }
  return ink;
};

/**
 * One of our theme records — Light, Dark or one the backend serves — with a
 * preset drawn behind it.
 *
 * The theme's main text — Gurbani and translation — keeps its exact colour; the
 * picture is drawn only as strongly as that text can carry at AA against the
 * picture's own measured tones. The accent colours (headings, transliteration,
 * the Vishram marks) keep their hue and change lightness only as far as
 * reading over the picture needs (readableKeepingHue) — so with a picture
 * behind it every line of the page reads at AA, and a mark still looks like
 * itself.
 *
 * The picture takes the place of the theme's own texture or gradient, over the
 * theme's ground colour. That is what keeps the AA guarantee exact — it is
 * worked out against that one ground — and choosing no picture gives the theme
 * back exactly as designed. Nothing else of the theme changes: the picture is
 * the one change these themes allow. The file is carried as `customImage` too,
 * so the Reader's WebView inlines it as it does a Theme Builder photo.
 *
 * `layout` places the picture in each orientation (see pictureLayout); it
 * fills the screen from its centre when not given.
 */
export const withThemeBackground = (record, preset, file, layout = DEFAULT_PICTURE_LAYOUT) => {
  if (!record || !preset || !file) return record;
  const ground = record.background?.color;
  const ink = record.text?.gurbani?.color;
  if (!ground || !ink) return record;
  const main = [ink, record.text.translation?.color].filter(Boolean);
  const tones = preset.tones || UNKNOWN_TONES;
  const opacity = safePictureOpacity(ground, main, preset.opacity, tones);
  const grounds = pictureGrounds(ground, opacity, tones);
  const readable = (color) => readableKeepingHue(color, grounds, ink);
  const mark = (role) => (role ? { ...role, color: readable(role.color) } : role);
  return Object.freeze({
    ...record,
    background: {
      ...record.background,
      gradientCss: null,
      image: themeImageUri(file),
      imageOpacity: opacity,
      ...pictureBackground(layout),
    },
    text: {
      ...record.text,
      gurbaniHeading: mark(record.text.gurbaniHeading),
      transliteration: mark(record.text.transliteration),
    },
    vishraam: {
      ...record.vishraam,
      main: readable(record.vishraam?.main),
      yamki: readable(record.vishraam?.yamki),
      mainGradient: readable(record.vishraam?.mainGradient),
      yamkiGradient: readable(record.vishraam?.yamkiGradient),
    },
    customImage: { name: file, opacity },
    presetBackground: { id: preset.id },
  });
};

/**
 * A theme record as the user has it: with the picture they chose for that
 * theme, once this phone has its file — the one rule the Reader and the theme
 * picker's previews both draw from. A Theme Builder theme is returned as it
 * is: its picture is part of its own definition.
 *
 * @param record  a resolved theme record.
 * @param backgrounds  `state.themeBackgrounds`.
 * @param presets      `state.themePresets.list`.
 * @param files        `state.presetFiles`.
 */
export const withChosenBackground = (record, { backgrounds, presets, files }) => {
  if (!record || record.isCustom) return record;
  const entry = themeBackgroundEntry(backgrounds?.[record.id]);
  const preset = entry ? (presets || []).find((p) => p.id === entry.preset) : null;
  return preset ? withThemeBackground(record, preset, files?.[entry.preset], entry.layout) : record;
};
