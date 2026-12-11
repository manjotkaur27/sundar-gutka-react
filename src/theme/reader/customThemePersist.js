import { createTransform } from "redux-persist";
import { sanitizeCustomTheme } from "./customTheme";

// What redux-persist hands back for the two custom-theme slices, cleaned on
// the way out of storage.
//
// A transform, not a REHYDRATE handler in the reducer: redux-persist's
// autoMergeLevel1 keeps a slice's stored value whenever the reducer leaves it
// equal to its initial state. A rejected `customThemeConfig` sanitises to null,
// which IS the initial state, so a reducer handler could not reject it — the
// raw stored value was written straight back. A transform runs before that
// merge, so what it returns is what lands in the store.
//
// A legacy base64 image survives this step only: the migration
// (customThemeMigration.js) then writes it out to a file. Everywhere else a
// base64 image is refused.
const LEGACY_IMAGE_OK = { allowLegacyImage: true };

export const restoreCustomThemeConfig = (stored) => sanitizeCustomTheme(stored, LEGACY_IMAGE_OK);

export const restoreSavedCustomThemes = (stored) =>
  Array.isArray(stored)
    ? stored.map((t) => sanitizeCustomTheme(t, LEGACY_IMAGE_OK)).filter((t) => t?.id && t.name)
    : [];

const RESTORERS = {
  customThemeConfig: restoreCustomThemeConfig,
  savedCustomThemes: restoreSavedCustomThemes,
};

const customThemePersistTransform = createTransform(
  (inbound) => inbound,
  (outbound, key) => RESTORERS[key](outbound),
  { whitelist: Object.keys(RESTORERS) }
);

export default customThemePersistTransform;
