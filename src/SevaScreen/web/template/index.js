import { paletteFor, themeForScreen } from "@theme/screenPalettes";
import {
  buildBundledMeansPage,
  buildBundledSevaLayout,
} from "../../../services/sevaBundledContent";
import { SEVA_MEANS_PATHS } from "../../../services/sevaMeans";
import { buildMainDocument, buildMeansDocument } from "./document";
import { parseFragment } from "./fragment";

/**
 * The BUNDLED Seva documents — what the WebView shows when no server HTML is
 * available (a fresh install opened offline, or a server document that failed
 * to render).
 *
 * The modules beside this file (document, baseCss, widgetScript, icons,
 * socialIcons, fragment) are a JavaScript copy of the backend's default
 * template (khalis-users-api src/seva-web/templates/), generated from it so the
 * two produce the same page. Change them THERE first, then re-copy.
 *
 * Two inputs differ from the backend's, both app-native:
 *  - copy comes from the app's bundled fragments (services/sevaBundledContent)
 *    and STRINGS, so it is already in the app language;
 *  - colours come from the active theme itself, so every theme — including a
 *    designed one the backend has never seen — gets a matching offline page.
 */
export const tokensForTheme = (theme) => {
  const { c } = themeForScreen(theme, "seva");
  const p = paletteFor("seva", theme);
  return {
    scheme: theme?.mode === "dark" ? "dark" : "light",
    pageBg: c.backgroundAlt,
    cardBg: c.surface,
    panelBg: c.surfaceElevated,
    insetBg: c.surfaceSelected,
    heading: c.textPrimary,
    bodyText: p.bodyText ?? c.textSecondary,
    mutedText: c.textSecondary,
    link: c.link ?? c.accent,
    border: c.border,
    borderStrong: c.borderStrong,
    selectedBg: c.controlAccent,
    selectedText: c.onControlAccent,
    error: c.error,
    meansTints: p.meansTints,
  };
};

/** The bundled main Seva page for this language and theme. */
export const buildBundledSevaDocument = ({ lang, theme, title = "Seva" }) =>
  buildMainDocument(
    lang,
    tokensForTheme(theme),
    parseFragment(buildBundledSevaLayout(lang)),
    title
  );

/** The bundled "Seva by other means" page (`page` is an app key, e.g. "coding"). */
export const buildBundledMeansDocument = ({ page, lang, theme }) => {
  const bundled = buildBundledMeansPage(SEVA_MEANS_PATHS[page] || page, lang);
  return {
    title: bundled?.title || "",
    html: buildMeansDocument(
      lang,
      tokensForTheme(theme),
      parseFragment(bundled?.content || ""),
      bundled?.title || ""
    ),
  };
};
