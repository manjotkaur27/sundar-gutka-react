import { AA_CONTRAST } from "@theme/reader/contrast";
import {
  buildCustomReaderTheme,
  minContrast,
  sanitizeCustomTheme,
  themeGrounds,
} from "@theme/reader/customTheme";

// Is a custom theme readable?
//
// Every colour here colours TEXT, so every check is against WCAG AA for text,
// 4.5:1 — the Vishram colours included, since they paint the words themselves
// rather than a mark beside them, and the accent, since it is the colour of
// headings and links as well as of buttons.
//
// Each colour is measured against every colour it can actually sit on (see
// themeGrounds): both ends of a gradient, and for an image the darkest and the
// lightest the image can make the page. And it measures what the app will
// really draw, by building the theme the same way the Reader does — so the
// Gurbani ink and the app's own text checked here are the ones that render.

export const TEXT_CONTRAST_THRESHOLD = AA_CONTRAST;

const round1 = (n) => Math.floor(n * 10) / 10;

/**
 * @param {object} definition the builder's current custom theme definition.
 * @returns {{ warnings: Array<{id: string, labelKey: string, ratio: number, minRequired: number}>,
 *   theme: object|null }}
 *   `warnings` is the review's list of what is hard to read; `theme` is the
 *   built record the previews draw.
 */
export const checkThemeContrast = (definition) => {
  const def = sanitizeCustomTheme(definition);
  const theme = buildCustomReaderTheme(def);
  if (!theme) return { warnings: [], theme: null };

  const { chrome, reader } = themeGrounds(def);

  // The app's own text is drawn on the custom ground wherever a screen shows
  // it, so the weakest of the roles that sit straight on it is what counts.
  // The accent is measured on its own below: it is a colour the user picks.
  const chromeRatio = Math.min(
    ...[theme.app.textPrimary, theme.app.textSecondary].map((color) => minContrast(color, chrome))
  );

  const measured = {
    gurbani: minContrast(theme.text.gurbani.color, reader),
    // Headings sit on the Reader's page and on every other screen's ground.
    accent: minContrast(theme.app.accent, [...reader, ...chrome]),
    translation: minContrast(theme.text.translation.color, reader),
    transliteration: minContrast(theme.text.transliteration.color, reader),
    vishraamLong: minContrast(theme.vishraam.main, reader),
    vishraamShort: minContrast(theme.vishraam.yamki, reader),
    chrome: chromeRatio,
  };

  // One banner line per thing the user can act on; the two Vishram colours
  // share one, reporting the weaker.
  const lines = [
    ["gurbani", "contrast_warning_gurbani", measured.gurbani],
    ["accent", "contrast_warning_accent", measured.accent],
    ["translation", "contrast_warning_translation", measured.translation],
    ["transliteration", "contrast_warning_transliteration", measured.transliteration],
    [
      "vishraam",
      "contrast_warning_vishraam",
      Math.min(measured.vishraamLong, measured.vishraamShort),
    ],
    ["chrome", "contrast_warning_chrome", measured.chrome],
  ];
  const warnings = lines
    .filter(([, , ratio]) => ratio < TEXT_CONTRAST_THRESHOLD)
    .map(([id, labelKey, ratio]) => ({
      id,
      labelKey,
      ratio: round1(ratio),
      minRequired: TEXT_CONTRAST_THRESHOLD,
    }));

  return { warnings, theme };
};

export default checkThemeContrast;
