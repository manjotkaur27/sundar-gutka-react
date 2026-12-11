import { themeBuilderDefaults } from "@theme/palette";
import {
  GRADIENT_DIRECTIONS,
  IMAGE_OPACITY,
  newThemeId,
  sanitizeCustomTheme,
} from "@theme/reader/customTheme";
import { DEFAULT_PICTURE_LAYOUT } from "@theme/reader/pictureLayout";
import { normalizeHex } from "./colorPickerUtils";

// The Theme Builder's working copy — the "draft" — and the three ways it meets
// stored themes: started fresh, loaded from a theme, and turned back into a
// theme to save or apply. Pure, so each rule has a test.

/**
 * A fresh draft: the ground of the plain app appearance the user is in, their
 * own Bani font and the app's Font Size. `colors` is the light or the dark
 * semantic colour set — never a designed theme's, so a reset always starts
 * from the same place. Verses line up as the Reader lines them (null).
 *
 * Every other colour starts AUTOMATIC (null): worked out from the background,
 * so changing the background recolours the headings, the buttons, the text
 * and the pause marks with it, and a new theme starts readable. Picking one
 * fixes it; the picker can hand it back to automatic.
 */
export const defaultDraft = (colors, fontFamily, fontSize) => ({
  fontFamily,
  fontSize,
  verseAlign: null,
  backgroundType: "solid",
  backgroundColor: normalizeHex(colors.background),
  gradientStops: themeBuilderDefaults.gradientStops.map(normalizeHex),
  gradientDirectionKey: GRADIENT_DIRECTIONS[0].key,
  backgroundImage: null,
  backgroundImageId: null,
  // Listed so that loading a theme brings its preset with it (draftFromTheme
  // takes only the fields named here). Left out, a preset theme loaded and
  // applied kept the preset's file but not its id, and went up to the
  // account as the user's own photo.
  backgroundPresetId: null,
  backgroundImageOpacity: IMAGE_OPACITY.initial,
  backgroundImageLayout: DEFAULT_PICTURE_LAYOUT,
  accentColor: null,
  translationColor: null,
  transliterationColor: null,
  vishraamLongColor: null,
  vishraamShortColor: null,
});

// Fields where null is a choice — automatic — rather than a gap to fill. A
// theme saved before it carried a size keeps none, so opening it is not a
// change; the size step shows the app's own until one is chosen.
const AUTOMATIC_FIELDS = new Set([
  "fontSize",
  "verseAlign",
  "accentColor",
  "translationColor",
  "transliterationColor",
  "vishraamLongColor",
  "vishraamShortColor",
]);

/** A stored theme loaded into the builder; anything it lacks comes from `base`. */
export const draftFromTheme = (theme, base) => {
  const def = sanitizeCustomTheme(theme);
  if (!def) return base;
  const draft = { ...base };
  Object.keys(base).forEach((key) => {
    if (AUTOMATIC_FIELDS.has(key) || (def[key] !== null && def[key] !== undefined)) {
      draft[key] = def[key];
    }
  });
  return draft;
};

/** The draft as a theme definition, optionally with an identity. */
export const definitionFromDraft = (draft, { id = null, name = null } = {}) =>
  sanitizeCustomTheme({ ...draft, id, name });

export { newThemeId };
