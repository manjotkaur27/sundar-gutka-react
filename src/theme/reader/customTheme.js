import { hexToHsl, hslToHex, mix } from "@theme/colorUtils";
import { neutral, vishraam } from "@theme/palette";
import { dark as darkColors, light as lightColors } from "@theme/semanticColors";
import constant from "../../common/constant";
import { AA_CONTRAST, contrastRatio } from "./contrast";
import { isLegacyImageData, isThemeImageName, themeImageUri } from "./customThemeImage";
import { pictureBackground, sanitizePictureLayout } from "./pictureLayout";
import defineReaderTheme from "./schema";

// The user-built theme from the Theme Builder.
//
// A custom theme is stored as a small DEFINITION — the choices the user made —
// and turned into a full reading-theme record here, the same way a bundled
// theme is: through defineReaderTheme, so every derived role (cards, chrome,
// navigation bar) comes from the one derivation every theme uses.
//
// The definition is what gets persisted, saved, compared and synced between
// devices, so it is always passed through sanitizeCustomTheme first: a value
// from storage, from another device or from an older build is reduced to the
// known fields with valid values, or rejected as a whole.

export const CUSTOM_THEME_ID = "custom";

export const BACKGROUND_TYPES = ["solid", "gradient", "image"];

export const IMAGE_OPACITY = { min: 0.05, max: 0.7, step: 0.05, initial: 0.25 };

export const THEME_NAME_MAX_LENGTH = 30;

/** The app's Font Size settings a theme can carry, smallest first. */
export const THEME_FONT_SIZES = [
  constant.EXTRA_SMALL,
  constant.SMALL,
  constant.MEDIUM,
  constant.LARGE,
  constant.EXTRA_LARGE,
];

/**
 * How a theme lines up the Reader's verses, beyond the Reader's own (verses on
 * the left). A verse's transliteration and translation follow it; headings
 * stay centred whatever is chosen.
 */
export const VERSE_ALIGNMENTS = ["center", "right", "justify"];

/**
 * Gradient directions: the React Native coordinates the app paints with, and
 * the matching CSS angle for the Reader's WebView. One table so the two can
 * never disagree about which way a gradient runs.
 */
export const GRADIENT_DIRECTIONS = [
  {
    key: "vertical",
    labelKey: "gradient_vertical",
    arrow: "↓",
    css: "180deg",
    start: { x: 0, y: 0 },
    end: { x: 0, y: 1 },
  },
  {
    key: "horizontal",
    labelKey: "gradient_horizontal",
    arrow: "→",
    css: "90deg",
    start: { x: 0, y: 0 },
    end: { x: 1, y: 0 },
  },
  {
    key: "diagonal",
    labelKey: "gradient_diagonal",
    arrow: "↘",
    css: "135deg",
    start: { x: 0, y: 0 },
    end: { x: 1, y: 1 },
  },
  {
    key: "diagonalLeft",
    labelKey: "gradient_diagonal_left",
    arrow: "↙",
    css: "225deg",
    start: { x: 1, y: 0 },
    end: { x: 0, y: 1 },
  },
];

export const gradientDirection = (key) =>
  GRADIENT_DIRECTIONS.find((d) => d.key === key) || GRADIENT_DIRECTIONS[0];

const HEX = /^#[0-9A-F]{6}$/i;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
/** A curated background picture's id, as the server's catalog names it. */
export const PRESET_ID = /^[a-z0-9][a-z0-9-]{0,35}$/;

const hexOrNull = (value) =>
  typeof value === "string" && HEX.test(value) ? value.toUpperCase() : null;

const cleanName = (value) => {
  if (typeof value !== "string") return null;
  const name = value.replace(/\s+/g, " ").trim().slice(0, THEME_NAME_MAX_LENGTH);
  return name || null;
};

// The fields that decide how a custom theme looks: always the first group,
// and the gradient's or the image's own only when that is the background.
const LOOK_KEYS = [
  "fontFamily",
  "fontSize",
  "verseAlign",
  "backgroundType",
  "backgroundColor",
  "accentColor",
  "translationColor",
  "transliterationColor",
  "vishraamLongColor",
  "vishraamShortColor",
];
const LOOK_KEYS_BY_TYPE = {
  solid: [],
  gradient: ["gradientStops", "gradientDirectionKey"],
  image: [
    "backgroundImage",
    "backgroundPresetId",
    "backgroundImageOpacity",
    "backgroundImageLayout",
  ],
};

/**
 * A custom theme definition reduced to known, valid fields — or null when it
 * cannot describe a theme at all (no usable background colour).
 *
 * The accent, text and pause colours may be null, which means "automatic":
 * the theme works out a readable one from its background. A picture is the
 * user's own photo (`backgroundImageId`, the account's copy) or a curated
 * preset (`backgroundPresetId`) — either syncs — and `backgroundImage`, the
 * file on this phone, kept only as a name this app minted. A legacy base64 data URI is kept
 * only when `allowLegacyImage` is set — on rehydrate, so the migration can
 * move it out to a file — and never on a value being set or synced, because a
 * value that size would be refused by the settings server. How the picture is
 * cropped in each orientation is `backgroundImageLayout` (see pictureLayout);
 * a theme saved before it could be cropped fills the screen from the centre.
 *
 * `fontSize` is one of the app's Font Size settings: choosing the theme sets
 * the app to it (see applyTheme). Null — a theme saved before it carried one —
 * leaves the app's size as it is. `verseAlign` is one of VERSE_ALIGNMENTS, or
 * null for the Reader's own.
 */
export const sanitizeCustomTheme = (raw, { allowLegacyImage = false } = {}) => {
  if (!raw || typeof raw !== "object") return null;
  const backgroundColor = hexOrNull(raw.backgroundColor);
  if (!backgroundColor) return null;

  const stops = Array.isArray(raw.gradientStops) ? raw.gradientStops.map(hexOrNull) : [];
  const gradientStops = stops.length >= 2 && stops[0] && stops[1] ? stops.slice(0, 2) : null;
  let backgroundType = BACKGROUND_TYPES.includes(raw.backgroundType) ? raw.backgroundType : "solid";
  if (backgroundType === "gradient" && !gradientStops) backgroundType = "solid";

  const image =
    isThemeImageName(raw.backgroundImage) ||
    (allowLegacyImage && isLegacyImageData(raw.backgroundImage))
      ? raw.backgroundImage
      : null;
  const opacity = Number(raw.backgroundImageOpacity);

  return {
    id: typeof raw.id === "string" && ID.test(raw.id) ? raw.id : null,
    name: cleanName(raw.name),
    fontFamily:
      typeof raw.fontFamily === "string" && ID.test(raw.fontFamily) ? raw.fontFamily : null,
    fontSize: THEME_FONT_SIZES.includes(raw.fontSize) ? raw.fontSize : null,
    verseAlign: VERSE_ALIGNMENTS.includes(raw.verseAlign) ? raw.verseAlign : null,
    backgroundType,
    backgroundColor,
    gradientStops,
    gradientDirectionKey: gradientDirection(raw.gradientDirectionKey).key,
    backgroundImage: image,
    backgroundImageId:
      typeof raw.backgroundImageId === "string" && ID.test(raw.backgroundImageId)
        ? raw.backgroundImageId
        : null,
    backgroundPresetId:
      typeof raw.backgroundPresetId === "string" && PRESET_ID.test(raw.backgroundPresetId)
        ? raw.backgroundPresetId
        : null,
    backgroundImageOpacity: Number.isFinite(opacity)
      ? Math.min(IMAGE_OPACITY.max, Math.max(IMAGE_OPACITY.min, opacity))
      : IMAGE_OPACITY.initial,
    backgroundImageLayout: sanitizePictureLayout(raw.backgroundImageLayout),
    accentColor: hexOrNull(raw.accentColor),
    translationColor: hexOrNull(raw.translationColor),
    transliterationColor: hexOrNull(raw.transliterationColor),
    vishraamLongColor: hexOrNull(raw.vishraamLongColor),
    vishraamShortColor: hexOrNull(raw.vishraamShortColor),
  };
};

/**
 * True when two definitions LOOK the same, whatever they are called. A field
 * the background type does not use (the gradient of a solid theme) is left
 * out: it is kept only so switching type back restores it.
 */
export const sameThemeDefinition = (a, b) => {
  if (!a || !b) return false;
  const keys = [...LOOK_KEYS, ...(LOOK_KEYS_BY_TYPE[a.backgroundType] || [])];
  return keys.every((key) => JSON.stringify(a[key] ?? null) === JSON.stringify(b[key] ?? null));
};

/**
 * A theme as it is about to be stored, with the half of its picture the change
 * did not carry taken from the copy this device already holds. A change from
 * the builder carries the phone's file but may not yet know the account's id
 * for it; a change from another device carries the account's id but never a
 * file. When both copies name the same picture, the missing half is kept —
 * so an upload is not repeated and a download is not thrown away.
 */
export const pairThemeImage = (next, previous) => {
  if (!next || !previous) return next;
  const { backgroundImage: file, backgroundImageId: imageId, backgroundPresetId: presetId } = next;
  if (presetId) {
    return !file && presetId === previous.backgroundPresetId && previous.backgroundImage
      ? { ...next, backgroundImage: previous.backgroundImage }
      : next;
  }
  if (file && !imageId && file === previous.backgroundImage && previous.backgroundImageId) {
    return { ...next, backgroundImageId: previous.backgroundImageId };
  }
  if (!file && imageId && imageId === previous.backgroundImageId && previous.backgroundImage) {
    return { ...next, backgroundImage: previous.backgroundImage };
  }
  return next;
};

/** True when a theme's picture is on this phone but not yet on the account. */
export const needsImageUpload = (theme) =>
  theme?.backgroundType === "image" &&
  Boolean(theme.backgroundImage) &&
  !theme.backgroundImageId &&
  !theme.backgroundPresetId;

/**
 * A theme arriving from the account, joined to this device's copy: the picture
 * paired as pairThemeImage does, and a photo still waiting on this phone to go
 * up — offline, an upload limit, moderation unavailable — kept. The account's
 * copy names no picture only because that photo has not reached it yet; taken
 * as it is, it would drop the user's photo. A copy that names a picture of its
 * own, or is not a picture theme, replaces this device's as usual.
 */
export const joinAccountTheme = (next, previous) => {
  const paired = pairThemeImage(next, previous);
  const namesNoPicture =
    paired?.backgroundType === "image" &&
    !paired.backgroundImage &&
    !paired.backgroundImageId &&
    !paired.backgroundPresetId;
  return namesNoPicture && needsImageUpload(previous)
    ? { ...paired, backgroundImage: previous.backgroundImage }
    : paired;
};

/**
 * An id for a newly saved theme. Time-based, and stepped past any id already
 * taken, so two saves in one millisecond still differ — without relying on a
 * random source.
 */
export const newThemeId = (saved, now = Date.now()) => {
  const taken = new Set(saved.map((t) => t.id));
  let stamp = now;
  while (taken.has(`custom_${stamp}`)) stamp += 1;
  return `custom_${stamp}`;
};

/**
 * The applied theme as it has to be filed among the saved ones — or null when
 * it already is one, when there is none, or when its image is still inline
 * base64 waiting for the migration to move it to a file.
 *
 * Every applied theme is a saved one. This catches the ones that are not yet:
 * applied before that rule, or arriving from a device on an older build. One
 * with no name is filed as `fallbackName`.
 */
export const unsavedAppliedTheme = (applied, saved, fallbackName) => {
  if (!applied || isLegacyImageData(applied.backgroundImage)) return null;
  if (applied.id && applied.name && saved.some((t) => t.id === applied.id)) return null;
  return { ...applied, id: applied.id || newThemeId(saved), name: applied.name || fallbackName };
};

const hasImage = (def) => def.backgroundType === "image" && Boolean(def.backgroundImage);

// How finely a gradient is sampled. Its ends are not enough: two different hues
// blended in sRGB can be darker (or lighter) in the middle than at either end —
// #FF0000 to #00A0FF dips to 3.3:1 against black near 42% while both ends clear
// 5:1. Every surface that draws the gradient blends the stops linearly in
// gamma-encoded sRGB (react-native-linear-gradient on both platforms, and CSS
// for hex stops), which is exactly what `mix` computes, so sampling it along
// the line finds the colours that are actually on screen.
const GRADIENT_SAMPLES = 32;

export const gradientColors = ([from, to]) =>
  Array.from({ length: GRADIENT_SAMPLES + 1 }, (_, i) => mix(from, to, i / GRADIENT_SAMPLES));

/**
 * The colours text actually sits on.
 *
 *   chrome  the app's own screens: every colour along the gradient when the
 *           background is a gradient (it is painted behind every screen), else
 *           the background colour.
 *   reader  the Reader's page. With an image, the image is drawn over the
 *           background colour at `opacity`, so any pixel lies between the
 *           colour faded toward black and the colour faded toward white by that
 *           much. Text that clears both ends of that range clears every pixel
 *           of any image, which is why a photo can be checked without looking
 *           at it.
 */
export const themeGrounds = (def) => {
  const chrome =
    def.backgroundType === "gradient" && def.gradientStops
      ? gradientColors(def.gradientStops)
      : [def.backgroundColor];
  const reader = hasImage(def)
    ? [
        mix(def.backgroundColor, neutral[1000], def.backgroundImageOpacity),
        mix(def.backgroundColor, neutral[0], def.backgroundImageOpacity),
      ]
    : chrome;
  return { chrome, reader };
};

/** The weakest contrast `color` makes against any of `grounds`. */
export const minContrast = (color, grounds) =>
  Math.min(...grounds.map((ground) => contrastRatio(color, ground) ?? 1));

/**
 * `from`, moved toward `toward` only as far as it takes to clear `target`
 * against EVERY ground — or `toward` itself when nothing short of it does.
 */
export const readableOnAll = (from, toward, grounds, target = AA_CONTRAST) => {
  for (let t = 0; t <= 1; t += 0.05) {
    const candidate = mix(from, toward, t);
    if (minContrast(candidate, grounds) >= target) return candidate;
  }
  return toward;
};

// The Gurbani ink. The user cannot pick it, so it has to be readable on its
// own: the app's light- and dark-mode body text are tried first, so a custom
// theme reads like the rest of the app, and pure black or white only when
// neither clears AA. Every single colour clears 4.5:1 against black or against
// white, so on a solid background the Gurbani is always readable; on a gradient
// or an image the best available ink is used and the builder warns.
const INK_CANDIDATES = [
  { ink: lightColors.textPrimary, mode: "light" },
  { ink: darkColors.textPrimary, mode: "dark" },
  { ink: neutral[1000], mode: "light" },
  { ink: neutral[0], mode: "dark" },
];

export const pickInk = (grounds) => {
  const scored = INK_CANDIDATES.map((c) => ({
    ...c,
    score: minContrast(c.ink, grounds),
  }));
  const best = (list) => list.reduce((a, b) => (b.score > a.score ? b : a));
  const themed = scored.slice(0, 2);
  const bestThemed = best(themed);
  return bestThemed.score >= AA_CONTRAST ? bestThemed : best(scored);
};

// How colourful a background has to be before the automatic accent takes its
// hue. Chroma rather than HSL saturation: a near-black or near-white colour can
// report a high saturation while showing no colour at all.
const MIN_ACCENT_CHROMA = 12;
// Where the accent starts before it is made readable: the background's hue at
// full strength, so it reads as that colour rather than a tint of the page.
const ACCENT_SEED = { saturation: 65, lightness: 50 };

// The colour a theme's background is seen as: the middle of a gradient, else
// the background colour (which an image is drawn over).
const dominantColor = (def) =>
  def.backgroundType === "gradient" && def.gradientStops
    ? mix(def.gradientStops[0], def.gradientStops[1], 0.5)
    : def.backgroundColor;

/**
 * The accent a theme gets when the user has not picked one: the background's
 * own hue, moved toward the ink until it reads as text on every ground. A wine
 * background gets a rose accent, a green one a green accent. A background with
 * no real colour (white, black, a grey) has no hue to lend, so it keeps the
 * app's own accent, made readable the same way.
 */
export const autoAccent = (def, ink, grounds, fallback) => {
  const hsl = hexToHsl(dominantColor(def));
  const chroma = hsl ? hsl.s * (1 - Math.abs((2 * hsl.l) / 100 - 1)) : 0;
  const seed =
    chroma >= MIN_ACCENT_CHROMA
      ? hslToHex(hsl.h, Math.max(hsl.s, ACCENT_SEED.saturation), ACCENT_SEED.lightness)
      : fallback;
  return readableOnAll(seed, ink, grounds);
};

/**
 * The full reading-theme record for a custom theme definition, or null when
 * the definition is unusable.
 */
export const buildCustomReaderTheme = (config) => {
  const def = sanitizeCustomTheme(config, { allowLegacyImage: true });
  if (!def) return null;

  const { chrome, reader } = themeGrounds(def);
  const isGradient = def.backgroundType === "gradient";
  const ground = chrome[0];
  const { ink, mode } = pickInk([...reader, ...chrome]);
  const semantic = mode === "light" ? lightColors : darkColors;
  const muted = readableOnAll(semantic.textSecondary, ink, chrome);
  const accent =
    def.accentColor || autoAccent(def, ink, [...reader, ...chrome], semantic.textBrand);
  const direction = gradientDirection(def.gradientDirectionKey);
  const image = hasImage(def) ? themeImageUri(def.backgroundImage) : null;
  const translation = def.translationColor || readableOnAll(muted, ink, reader);
  // An automatic transliteration takes the app's brand colour for this side
  // (light or dark), as Light and Dark give it, never the accent: choosing an
  // accent later must not repaint a line already chosen.
  const transliteration =
    def.transliterationColor || readableOnAll(semantic.textBrand, ink, reader);
  // Automatic pause colours keep the app's orange and green — the colours
  // that mean "long" and "short" — moved only as far as reading on this
  // background needs.
  const vishraamLong = def.vishraamLongColor || readableOnAll(vishraam.long, ink, reader);
  const vishraamShort = def.vishraamShortColor || readableOnAll(vishraam.short, ink, reader);

  try {
    const record = defineReaderTheme({
      id: CUSTOM_THEME_ID,
      nameKey: "reader_theme_custom",
      base: mode,
      order: 999,
      palette: { ground, ink, muted, accent },
      background: {
        color: ground,
        gradientCss: isGradient
          ? `linear-gradient(${direction.css}, ${def.gradientStops.join(", ")})`
          : null,
        ...(image
          ? {
              image,
              imageOpacity: def.backgroundImageOpacity,
              ...pictureBackground(def.backgroundImageLayout),
            }
          : {}),
      },
      text: {
        translation: { color: translation },
        transliteration: { color: transliteration },
        teeka: { color: translation },
      },
      vishraam: {
        main: vishraamLong,
        yamki: vishraamShort,
        mainGradient: vishraamLong,
        yamkiGradient: vishraamShort,
      },
      typography: {
        preferredFontFace: def.fontFamily || undefined,
        verseAlign: def.verseAlign || undefined,
      },
    });

    return Object.freeze({
      ...record,
      names: def.name ? { en: def.name } : undefined,
      isCustom: true,
      customGradient: isGradient
        ? {
            stops: def.gradientStops,
            start: direction.start,
            end: direction.end,
          }
        : null,
      // The stored image NAME, for the Reader, which has to read the file
      // itself (see customThemeImage.js). Null for a legacy data URI, which
      // `background.image` already carries inline.
      customImage:
        image && isThemeImageName(def.backgroundImage)
          ? { name: def.backgroundImage, opacity: def.backgroundImageOpacity }
          : null,
    });
  } catch (_) {
    return null;
  }
};

export default buildCustomReaderTheme;
