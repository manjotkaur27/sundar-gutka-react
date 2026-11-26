import { accent, previewContrast, vishraam } from "@theme/palette";
import { AA_CONTRAST, contrastRatio } from "../../theme/reader/contrast";
import { hexToHsl } from "./colorPickerUtils";

export const TEXT_CONTRAST_THRESHOLD = AA_CONTRAST; // 4.5:1
export const ACCENT_CONTRAST_THRESHOLD = 3.0; // 3.0:1

/**
 * Checks contrast ratios for custom theme colors against the chosen background.
 *
 * @param {object} params
 * @param {string} [params.backgroundType] "solid" | "gradient" | "image"
 * @param {string} [params.backgroundColor] Hex string
 * @param {string[]} [params.gradientStops] Array of hex strings
 * @param {string} [params.translationColor] Hex string
 * @param {string} [params.transliterationColor] Hex string
 * @param {string} [params.vishraamLongColor] Hex string
 * @param {string} [params.vishraamShortColor] Hex string
 * @returns {object} { hasWarnings, warnings, items }
 */
export const checkThemeContrast = ({
  backgroundType = "solid",
  backgroundColor = previewContrast.defaultBackground,
  gradientStops = null,
  translationColor = previewContrast.darkMuted,
  transliterationColor = accent[300],
  vishraamLongColor = vishraam.long,
  vishraamShortColor = vishraam.short,
} = {}) => {
  const isGradient =
    backgroundType === "gradient" && Array.isArray(gradientStops) && gradientStops.length >= 2;
  const bgColors = isGradient
    ? [gradientStops[0], gradientStops[1]]
    : [backgroundColor || previewContrast.defaultBackground];

  const getMinRatio = (fg) => {
    if (!fg) return 21;
    const ratios = bgColors.map((bg) => contrastRatio(fg, bg) || 1);
    return Math.min(...ratios);
  };

  // Determine standard Gurbani text color based on ground luminance
  const ground = bgColors[0];
  let isLight = false;
  try {
    const hsl = hexToHsl(ground);
    isLight = hsl.l >= 60;
  } catch {
    isLight = false;
  }
  const defaultGurbaniColor = isLight ? previewContrast.lightText : previewContrast.darkText;

  const gurbaniRatio = getMinRatio(defaultGurbaniColor);
  const translationRatio = getMinRatio(translationColor);
  const transliterationRatio = getMinRatio(transliterationColor);
  const vishraamLongRatio = getMinRatio(vishraamLongColor);
  const vishraamShortRatio = getMinRatio(vishraamShortColor);

  const isGurbaniWarning = gurbaniRatio < TEXT_CONTRAST_THRESHOLD;
  const isTranslationWarning = translationRatio < TEXT_CONTRAST_THRESHOLD;
  const isTransliterationWarning = transliterationRatio < TEXT_CONTRAST_THRESHOLD;
  const isVishraamLongWarning = vishraamLongRatio < ACCENT_CONTRAST_THRESHOLD;
  const isVishraamShortWarning = vishraamShortRatio < ACCENT_CONTRAST_THRESHOLD;

  const warnings = [];

  if (isGurbaniWarning) {
    warnings.push({
      id: "gurbani",
      labelKey: "contrast_warning_gurbani",
      ratio: Number(gurbaniRatio.toFixed(1)),
      minRequired: TEXT_CONTRAST_THRESHOLD,
    });
  }

  if (isTranslationWarning) {
    warnings.push({
      id: "translation",
      labelKey: "contrast_warning_translation",
      ratio: Number(translationRatio.toFixed(1)),
      minRequired: TEXT_CONTRAST_THRESHOLD,
    });
  }

  if (isTransliterationWarning) {
    warnings.push({
      id: "transliteration",
      labelKey: "contrast_warning_transliteration",
      ratio: Number(transliterationRatio.toFixed(1)),
      minRequired: TEXT_CONTRAST_THRESHOLD,
    });
  }

  if (isVishraamLongWarning || isVishraamShortWarning) {
    warnings.push({
      id: "vishraam",
      labelKey: "contrast_warning_vishraam",
      ratio: Number(Math.min(vishraamLongRatio, vishraamShortRatio).toFixed(1)),
      minRequired: ACCENT_CONTRAST_THRESHOLD,
    });
  }

  return {
    hasWarnings: warnings.length > 0,
    warnings,
    items: {
      gurbani: {
        ratio: Number(gurbaniRatio.toFixed(1)),
        isWarning: isGurbaniWarning,
      },
      translation: {
        ratio: Number(translationRatio.toFixed(1)),
        isWarning: isTranslationWarning,
      },
      transliteration: {
        ratio: Number(transliterationRatio.toFixed(1)),
        isWarning: isTransliterationWarning,
      },
      vishraamLong: {
        ratio: Number(vishraamLongRatio.toFixed(1)),
        isWarning: isVishraamLongWarning,
      },
      vishraamShort: {
        ratio: Number(vishraamShortRatio.toFixed(1)),
        isWarning: isVishraamShortWarning,
      },
    },
  };
};

export default checkThemeContrast;
