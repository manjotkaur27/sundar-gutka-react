import { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";
import * as actionTypes from "../../common/actions/actionTypes";
import STRINGS from "../../common/localization";
import { CUSTOM_THEME_ID, unsavedAppliedTheme } from "./customTheme";
import {
  cachedThemeImageDataUri,
  isThemeImageName,
  readThemeImageDataUri,
  themeImageExists,
} from "./customThemeImage";
import { migrateLegacyCustomThemes } from "./customThemeMigration";

/**
 * A theme image as a data URI, for the Reader's WebView — null while it is
 * being read, and null for good when the file is not on this device. Served
 * from the cache when the image was read before, so a Reader opened after the
 * app has warmed it up builds its page with the image on the first pass rather
 * than reloading the page when the read lands.
 */
export const useThemeImageDataUri = (name) => {
  const [loaded, setLoaded] = useState(null);

  useEffect(() => {
    if (!isThemeImageName(name) || cachedThemeImageDataUri(name)) return undefined;
    let live = true;
    readThemeImageDataUri(name).then((uri) => {
      if (live) setLoaded({ name, uri });
    });
    return () => {
      live = false;
    };
  }, [name]);

  if (!isThemeImageName(name)) return null;
  return cachedThemeImageDataUri(name) ?? (loaded?.name === name ? loaded.uri : null);
};

/**
 * Whether a theme image is on this device: true while it is being checked (so
 * a present image never flickers away), false once found missing — a theme
 * synced from another phone names an image this one never had. Always false
 * for no image.
 */
export const useThemeImageOnDevice = (name) => {
  const [checked, setChecked] = useState(null);

  useEffect(() => {
    if (!isThemeImageName(name)) return undefined;
    let live = true;
    themeImageExists(name).then((exists) => {
      if (live) setChecked({ name, exists });
    });
    return () => {
      live = false;
    };
  }, [name]);

  if (!isThemeImageName(name)) return false;
  return checked?.name === name ? checked.exists : true;
};

/**
 * The reading theme as the Reader's WebView needs it: a custom theme's image
 * inline rather than as a file URI the WebView may not be allowed to load.
 * Every other theme passes through untouched.
 */
export const useWebViewReaderTheme = (theme) => {
  const name = theme?.customImage?.name ?? null;
  const dataUri = useThemeImageDataUri(name);
  return useMemo(
    () => (name ? { ...theme, background: { ...theme.background, image: dataUri } } : theme),
    [theme, name, dataUri]
  );
};

/**
 * App-lifetime housekeeping for custom themes, mounted once at the root:
 * moves anything the first Theme Builder build stored into today's shape,
 * files an applied theme that is not yet a saved one among the saved ones, and
 * reads the applied theme's image ahead of the Reader needing it.
 */
export const useCustomThemeUpkeep = () => {
  const store = useStore();
  const dispatch = useDispatch();
  const applied = useSelector((state) => state.customThemeConfig);
  const saved = useSelector((state) => state.savedCustomThemes);
  const imageName = useSelector((state) =>
    state.theme === CUSTOM_THEME_ID && state.customThemeConfig?.backgroundType === "image"
      ? state.customThemeConfig.backgroundImage
      : null
  );

  useEffect(() => {
    migrateLegacyCustomThemes(store).catch(() => {});
  }, [store]);

  useEffect(() => {
    const toFile = unsavedAppliedTheme(applied, saved || [], STRINGS.reader_theme_custom);
    // The plain action, as the migration dispatches: the action creators pull
    // analytics in, which this theme layer must not depend on.
    if (toFile) dispatch({ type: actionTypes.SET_CUSTOM_THEME, value: toFile });
  }, [applied, saved, dispatch]);

  useEffect(() => {
    if (isThemeImageName(imageName)) readThemeImageDataUri(imageName);
  }, [imageName]);
};
