import { themeBuilderChoices, themeBuilderDefaults } from "@theme/palette";
import { AA_CONTRAST } from "@theme/reader/contrast";
import { minContrast, sanitizeCustomTheme, themeGrounds } from "@theme/reader/customTheme";
import { hexToHsl, hslToHex, normalizeHex } from "./colorPickerUtils";

// The guided Theme Builder: one setting per screen, in this order, then a
// review. Background comes first because every colour after it is offered as
// it reads on that background. Each screen is titled with the setting's own
// name (labelKey), the name the review lists it by; hintKey, where there is
// one, is a line under it. Pure, so each rule has a test.

export const STEPS = [
  { key: "background", hintKey: "step_background_hint", labelKey: "background", focus: null },
  { key: "letters", labelKey: "bani_font_face", focus: "gurbani" },
  { key: "size", hintKey: "step_size_hint", labelKey: "font_size", focus: null },
  { key: "align", hintKey: "step_align_hint", labelKey: "verse_alignment", focus: null },
  {
    key: "translation",
    field: "translationColor",
    labelKey: "translation_color",
    focus: "translation",
  },
  {
    key: "transliteration",
    field: "transliterationColor",
    labelKey: "transliteration_color",
    focus: "transliteration",
  },
  {
    key: "vishraam",
    hintKey: "step_vishraam_hint",
    labelKey: "vishraam_colors",
    focus: "vishraam",
  },
  {
    key: "accent",
    field: "accentColor",
    hintKey: "step_accent_hint",
    labelKey: "accent_color",
    focus: "accent",
  },
];

export const stepIndexOf = (key) => STEPS.findIndex((step) => step.key === key);

// How a verse can be lined up: the Reader's own first (left, "Recommended",
// stored as null), then each of VERSE_ALIGNMENTS. The marks are the platform's own
// alignment icons, so each choice shows what it does before its name is read.
export const ALIGN_CHOICES = [
  {
    id: "auto",
    value: null,
    titleKey: "align_left",
    descriptionKey: "recommended",
    icon: "format-align-left",
  },
  { id: "center", value: "center", titleKey: "align_center", icon: "format-align-center" },
  { id: "right", value: "right", titleKey: "align_right", icon: "format-align-right" },
  { id: "justify", value: "justify", titleKey: "align_justify", icon: "format-align-justify" },
];

/** The alignment choice holding `value`; the Reader's own for anything else. */
export const alignChoiceFor = (value) =>
  ALIGN_CHOICES.find((choice) => choice.value === (value ?? null)) ?? ALIGN_CHOICES[0];

export const HUE_NAMES = {
  grey: "color_gray",
  gold: "color_gold",
  saffron: "color_saffron",
  orange: "color_orange",
  rose: "color_rose",
  lavender: "color_lavender",
  sky: "color_sky",
  teal: "color_teal",
  green: "color_green",
  blue: "color_blue",
  red: "color_red",
};

const GROUND_NAMES = {
  night: "ground_night",
  midnight: "ground_midnight",
  warmBrown: "ground_warm_brown",
  forest: "ground_forest",
  paper: "ground_paper",
  white: "ground_white",
  mist: "ground_mist",
};

const BLEND_NAMES = {
  nightSky: "blend_night_sky",
  dawn: "blend_dawn",
  ember: "blend_ember",
  forest: "ground_forest",
  morning: "blend_morning",
};

// The hues each colour step offers, most fitting first.
const FIELD_HUES = {
  translationColor: ["grey", "gold", "saffron", "sky", "green", "lavender", "rose"],
  transliterationColor: ["gold", "saffron", "sky", "teal", "green", "lavender", "rose"],
  accentColor: ["blue", "gold", "saffron", "teal", "green", "lavender", "rose"],
};

// Long pause first, short second: warm against cool, so the two marks differ
// in hue AND in lightness and can be told apart without seeing colour well.
const PAUSE_PAIRS = [
  ["orange", "blue"],
  ["orange", "green"],
  ["saffron", "teal"],
  ["rose", "sky"],
  ["red", "blue"],
];

const hex = (color) => normalizeHex(color);
export const sameColor = (a, b) => Boolean(a && b) && hex(a) === hex(b);

// The grounds a colour is read on, as checkThemeContrast measures it: the
// accent sits on every screen's ground as well as the Reader's page.
const groundsFor = (field, def) => {
  const { reader, chrome } = themeGrounds(def);
  return field === "accentColor" ? [...reader, ...chrome] : reader;
};

// How far apart the lightness steps are when a hue is made readable.
const LIGHTNESS_STEP = 2;

// A hue made readable on `grounds`: the same hue at the same strength, only
// lighter or darker — toward the page's ink — until it reads, so a gold on a
// white page is a deep gold rather than a dull one. Null when no lightness of
// it reads there.
const readableHue = (hue, ink, grounds) => {
  const { h, s, l: start } = hexToHsl(themeBuilderChoices.hues[hue]);
  const step = hexToHsl(ink).l < 50 ? -LIGHTNESS_STEP : LIGHTNESS_STEP;
  for (let l = start; l >= 0 && l <= 100; l += step) {
    const color = hex(hslToHex(h, s, l));
    if (minContrast(color, grounds) >= AA_CONTRAST) return color;
  }
  return null;
};

/**
 * The named colours a colour step offers for this theme, each made readable on
 * its background: `[{ id, nameKey, color }]`. Ones that come out the same, or
 * the same as the automatic colour ("Recommended", offered separately), are left
 * out, so no two swatches look alike.
 *
 * @param field       "translationColor" | "transliterationColor" | "accentColor"
 * @param definition  the draft
 * @param theme       the draft built as the Reader builds it (its ink and automatic colours)
 * @param automatic   the colour the field takes when nothing is picked
 */
export const colorChoices = (field, definition, theme, automatic = null) => {
  const def = sanitizeCustomTheme(definition);
  if (!def || !theme) return [];
  const ink = theme.text.gurbani.color;
  const grounds = groundsFor(field, def);
  const seen = new Set(automatic ? [hex(automatic)] : []);
  return FIELD_HUES[field].flatMap((hue) => {
    const color = readableHue(hue, ink, grounds);
    if (!color || seen.has(color)) return [];
    seen.add(color);
    return [{ id: hue, nameKey: HUE_NAMES[hue], color }];
  });
};

/**
 * The pause-colour pairs offered for this theme, both colours readable on the
 * Reader's page: `[{ id, long, short, longKey, shortKey }]`. A pair whose two
 * colours come out the same, or the same as the automatic pair, is left out.
 */
export const pauseChoices = (definition, theme) => {
  const def = sanitizeCustomTheme(definition);
  if (!def || !theme) return [];
  const ink = theme.text.gurbani.color;
  const { reader } = themeGrounds(def);
  const seen = new Set([`${hex(theme.vishraam.main)}/${hex(theme.vishraam.yamki)}`]);
  return PAUSE_PAIRS.flatMap(([longHue, shortHue]) => {
    const long = readableHue(longHue, ink, reader);
    const short = readableHue(shortHue, ink, reader);
    const key = `${long}/${short}`;
    if (!long || !short || sameColor(long, short) || seen.has(key)) return [];
    seen.add(key);
    return [
      {
        id: `${longHue}-${shortHue}`,
        long,
        short,
        longKey: HUE_NAMES[longHue],
        shortKey: HUE_NAMES[shortHue],
      },
    ];
  });
};

/**
 * The single colours offered for the background, the app's own ground first
 * ("Recommended"): `[{ id, nameKey, color, ourPick }]`. The app's ground is one of
 * the named ones in light and dark mode alike, so it is not offered twice.
 */
export const groundChoices = (ownGround) => {
  const named = Object.entries(themeBuilderChoices.grounds).map(([id, color]) => ({
    id,
    nameKey: GROUND_NAMES[id],
    color: hex(color),
    ourPick: false,
  }));
  const own = named.find((choice) => sameColor(choice.color, ownGround));
  const first = own
    ? { ...own, ourPick: true }
    : { id: "own", nameKey: null, color: hex(ownGround), ourPick: true };
  return [first, ...named.filter((choice) => choice.id !== first.id)];
};

/** The two-colour blends offered, the builder's starting one first ("Recommended"). */
export const blendChoices = () =>
  Object.entries(themeBuilderChoices.blends).map(([id, stops]) => ({
    id,
    nameKey: BLEND_NAMES[id],
    stops: stops.map(hex),
    ourPick: stops === themeBuilderDefaults.gradientStops,
  }));

/** The id of the choice holding `color`, or null when it is the user's own. */
export const choiceIdFor = (color, choices) =>
  choices.find((choice) => sameColor(choice.color, color))?.id ?? null;

export const blendIdFor = (stops, choices) =>
  choices.find(
    (choice) => sameColor(choice.stops[0], stops?.[0]) && sameColor(choice.stops[1], stops?.[1])
  )?.id ?? null;

export const pauseIdFor = (long, short, choices) =>
  choices.find((choice) => sameColor(choice.long, long) && sameColor(choice.short, short))?.id ??
  null;

/**
 * A name for a new theme the user has not named yet: `base`, or `base 2`,
 * `base 3`… when a saved theme already has that name.
 */
export const suggestedName = (base, savedThemes) => {
  const taken = new Set(savedThemes.map((theme) => theme.name.trim().toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  let n = 2;
  while (taken.has(`${base} ${n}`.toLowerCase())) n += 1;
  return `${base} ${n}`;
};
