import AsyncStorage from "@react-native-async-storage/async-storage";
import * as actionTypes from "../../common/actions/actionTypes";
import { logError, logMessage } from "../../common/firebase/crashlytics";
import { sanitizeCustomTheme } from "./customTheme";
import { importLegacyThemeImage, isLegacyImageData } from "./customThemeImage";

// One-off move of what the FIRST build of the Theme Builder stored.
//
// That build kept the saved themes in three AsyncStorage keys of its own, and
// kept a picked image inline as base64 — inside redux-persist's single root
// entry, which Android cannot read back once a row passes the CursorWindow
// limit (about 2 MB), taking every persisted setting with it. Here:
//   • every base64 image in the store is written out to a file, and the theme
//     keeps only the file's name;
//   • the saved themes in the old keys are added to the store (an id already
//     there wins), and the old keys are removed.
// Safe to run on every launch: with nothing legacy left it lists the storage
// keys, finds none of the old ones, and stops.

export const LEGACY_STORAGE_KEYS = [
  "@custom_theme_config",
  "@saved_custom_themes",
  "@active_custom_theme_id",
];
const SAVED_KEY = LEGACY_STORAGE_KEYS[1];
const LEGACY = { allowLegacyImage: true };

// The theme with its image moved to a file. If the write fails the image is
// dropped and the theme shows its background colour — never a theme lost.
const withImageFile = async (theme) => {
  if (!isLegacyImageData(theme.backgroundImage)) return theme;
  try {
    return {
      ...theme,
      backgroundImage: await importLegacyThemeImage(theme.backgroundImage),
    };
  } catch {
    return { ...theme, backgroundImage: null };
  }
};

// The first build's saved themes, or [] when there are none or they cannot be
// read. A list holding base64 images can be past Android's CursorWindow limit,
// and then no read will ever succeed — getItem throws every time. That is
// logged and the themes are given up on: the keys are removed below either
// way, so the import is attempted once, not on every launch for ever.
const readLegacySaved = async (storage) => {
  let raw;
  try {
    raw = await storage.getItem(SAVED_KEY);
  } catch (error) {
    logError("customThemeMigration: legacy saved themes unreadable:", error);
    return [];
  }
  try {
    const parsed = JSON.parse(raw || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    logMessage("customThemeMigration: legacy saved themes were not valid JSON");
    return [];
  }
};

export const migrateLegacyCustomThemes = async ({ getState, dispatch }, storage = AsyncStorage) => {
  // Key names only: reading the values could hit the same oversized row.
  const legacyKeys = (await storage.getAllKeys()).filter((k) => LEGACY_STORAGE_KEYS.includes(k));
  const legacySaved = legacyKeys.includes(SAVED_KEY) ? await readLegacySaved(storage) : [];
  const state = getState();
  const known = new Set((state.savedCustomThemes || []).map((t) => t.id));
  const imported = legacySaved
    .map((t) => sanitizeCustomTheme(t, LEGACY))
    .filter((t) => t?.id && t.name && !known.has(t.id));
  const savedWithData = (state.savedCustomThemes || []).filter((t) =>
    isLegacyImageData(t.backgroundImage)
  );

  // One after another, so only one decoded image is held at a time.
  await [...savedWithData, ...imported].reduce(async (previous, theme) => {
    await previous;
    dispatch({
      type: actionTypes.SAVE_CUSTOM_THEME,
      value: await withImageFile(theme),
    });
  }, Promise.resolve());

  // Read AFTER the saves: saving the theme the app is wearing already moved its
  // image onto the applied copy (same id), and converting the stale copy read
  // earlier would write the image a second time and unlink the two.
  const applied = getState().customThemeConfig;
  if (applied && isLegacyImageData(applied.backgroundImage)) {
    dispatch({
      type: actionTypes.SET_CUSTOM_THEME,
      value: await withImageFile(applied),
    });
  }

  if (legacyKeys.length) {
    try {
      await storage.multiRemove(legacyKeys);
    } catch (error) {
      logError("customThemeMigration: could not remove legacy keys:", error);
    }
  }
};

export default migrateLegacyCustomThemes;
