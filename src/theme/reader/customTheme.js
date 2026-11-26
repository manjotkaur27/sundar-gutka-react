import { hexToHsl } from "../../Settings/ThemeBuilder/colorPickerUtils";
import defineReaderTheme from "./schema";

const GRADIENT_CSS_DIRECTIONS = {
  vertical: "180deg",
  horizontal: "90deg",
  diagonal: "135deg",
  diagonalLeft: "225deg",
};

const GRADIENT_COORDS = {
  vertical: { start: { x: 0, y: 0 }, end: { x: 0, y: 1 } },
  horizontal: { start: { x: 0, y: 0 }, end: { x: 1, y: 0 } },
  diagonal: { start: { x: 0, y: 0 }, end: { x: 1, y: 1 } },
  diagonalLeft: { start: { x: 1, y: 0 }, end: { x: 0, y: 1 } },
};

/**
 * Builds a validated reading theme record from the custom theme configuration.
 *
 * @param {object} config Saved or draft custom theme settings
 * @returns {object|null}
 */
export const buildCustomReaderTheme = (config) => {
  if (!config) return null;

  const bgType = config.backgroundType || "solid";
  const isGradient = bgType === "gradient";
  const isImage = bgType === "image" && Boolean(config.backgroundImage);
  const gradientStops =
    Array.isArray(config.gradientStops) && config.gradientStops.length >= 2
      ? config.gradientStops
      : ["#1A1D24", "#2A2E39"];
  const gradientDirKey = config.gradientDirectionKey || "vertical";

  // When gradient is selected, ground color is strictly the gradient's start color
  const groundColor = isGradient ? gradientStops[0] : config.backgroundColor || "#1A1D24";

  let isLight = false;
  try {
    const hsl = hexToHsl(groundColor);
    isLight = hsl.l >= 60;
  } catch {
    isLight = false;
  }

  const base = isLight ? "light" : "dark";
  const defaultText = isLight ? "#111827" : "#F9FAFB";
  const defaultMuted = isLight ? "#4B5563" : "#9CA3AF";
  const defaultAccent = isLight ? "#113979" : "#67A2E4";

  const translationColor = config.translationColor || defaultMuted;
  let { transliterationColor } = config;
  if (!transliterationColor || (!isLight && transliterationColor.toUpperCase() === "#113979")) {
    transliterationColor = isLight ? "#B45309" : "#F59E0B";
  }
  const vishraamLong = config.vishraamLongColor || "#D35400";
  const vishraamShort = config.vishraamShortColor || "#16A085";

  let gradientCss = null;
  if (isGradient) {
    const angle = GRADIENT_CSS_DIRECTIONS[gradientDirKey] || "180deg";
    gradientCss = `linear-gradient(${angle}, ${gradientStops.join(", ")})`;
  }

  const themeName = config.name || "Custom";

  try {
    const record = defineReaderTheme({
      id: "custom",
      nameKey: "reader_theme_custom",
      base,
      order: 999,
      palette: {
        ground: groundColor,
        ink: defaultText,
        muted: defaultMuted,
        accent: defaultAccent,
      },
      app: {
        headerFg: isLight ? "#113979" : "#F9FAFB",
        accent: defaultAccent,
        textBrand: defaultAccent,
      },
      background: {
        color: groundColor,
        gradientCss,
        ...(isImage
          ? {
              image: config.backgroundImage,
              imageOpacity:
                typeof config.backgroundImageOpacity === "number"
                  ? config.backgroundImageOpacity
                  : 0.25,
              imageRepeat: "no-repeat",
              imageSize: "cover",
            }
          : {}),
      },
      text: {
        gurbani: { color: defaultText },
        gurbaniHeading: { color: defaultAccent },
        translation: { color: translationColor },
        transliteration: { color: transliterationColor },
        teeka: { color: translationColor },
      },
      vishraam: {
        main: vishraamLong,
        yamki: vishraamShort,
        mainGradient: vishraamLong,
        yamkiGradient: vishraamShort,
      },
      typography: {
        preferredFontFace: config.fontFamily || undefined,
      },
    });

    const coords = GRADIENT_COORDS[gradientDirKey] || GRADIENT_COORDS.vertical;

    return Object.freeze({
      ...record,
      names: { en: themeName },
      isCustom: true,
      customFontSize: config.fontSize || null,
      customGradient: isGradient
        ? {
            stops: gradientStops,
            start: coords.start,
            end: coords.end,
          }
        : null,
      customImage: isImage
        ? {
            uri: config.backgroundImage,
            opacity:
              typeof config.backgroundImageOpacity === "number"
                ? config.backgroundImageOpacity
                : 0.25,
          }
        : null,
    });
  } catch (_) {
    return null;
  }
};

export default buildCustomReaderTheme;
