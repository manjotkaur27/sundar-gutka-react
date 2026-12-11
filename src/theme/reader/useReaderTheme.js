import { useMemo } from "react";
import { useSelector } from "react-redux";
import useTheme from "@common/context";
import resolveReaderTheme, { isDesignedTheme } from "./resolve";
import { withChosenBackground } from "./themePresets";
import useThemeRegistry from "./useThemeRegistry";

/**
 * The single entry point for reading-theme values.
 *
 * Returns:
 *   theme        the resolved record (never null)
 *   selectedId   the stored setting, so Settings can mark the right tile
 *   isDesigned   whether that setting is a designed theme rather than a plain
 *                Default/Light/Dark appearance
 *
 * There is ONE setting behind this — `state.theme`. When it names a designed
 * theme, ThemeProvider has already put the app into that theme's paired
 * appearance, so `appTheme.mode` below agrees with the record by construction.
 * When it does not, the Reader follows the app exactly as it always has.
 * Either way, the curated picture the user chose for the theme the Reader
 * lands on is drawn behind it, once this phone has its file (see themePresets).
 */
const useReaderTheme = () => {
  const selectedId = useSelector((state) => state.theme);
  const backgrounds = useSelector((state) => state.themeBackgrounds);
  const presetFiles = useSelector((state) => state.presetFiles);
  const presets = useSelector((state) => state.themePresets?.list);
  const { theme: appTheme } = useTheme();
  const appIsDark = appTheme.mode === "dark";
  const { byId } = useThemeRegistry();

  return useMemo(() => {
    const isDesigned = isDesignedTheme(selectedId, byId);
    const resolved = resolveReaderTheme(selectedId, appIsDark, byId);
    return {
      theme: withChosenBackground(resolved, { backgrounds, presets, files: presetFiles }),
      selectedId,
      isDesigned,
    };
  }, [selectedId, appIsDark, byId, backgrounds, presetFiles, presets]);
};

export default useReaderTheme;
