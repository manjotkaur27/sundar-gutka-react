export const CUSTOM_THEME_STORAGE_KEY = "@custom_theme_config";
export const SAVED_CUSTOM_THEMES_KEY = "@saved_custom_themes";
export const ACTIVE_CUSTOM_THEME_ID_KEY = "@active_custom_theme_id";

export const FONT_SIZE_MAP = {
  EXTRA_SMALL: 18,
  SMALL: 22,
  MEDIUM: 26,
  LARGE: 32,
  EXTRA_LARGE: 38,
};

export const SAMPLE_GURBANI = "ਸਤਿ ਨਾਮੁ ਕਰਤਾ ਪੁਰਖੁ";
export const SAMPLE_TRANSLITERATION = "sat naam kartaa purakh";
export const SAMPLE_TRANSLATION = "One Universal Creator, Truth is the Name";

export const GRADIENT_DIRECTIONS = [
  { key: "vertical", label: "Vertical ↓", start: { x: 0, y: 0 }, end: { x: 0, y: 1 } },
  { key: "horizontal", label: "Horizontal →", start: { x: 0, y: 0 }, end: { x: 1, y: 0 } },
  { key: "diagonal", label: "Diagonal ↘", start: { x: 0, y: 0 }, end: { x: 1, y: 1 } },
  { key: "diagonalLeft", label: "Diagonal ↙", start: { x: 1, y: 0 }, end: { x: 0, y: 1 } },
];
