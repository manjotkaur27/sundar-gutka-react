import { Platform } from "react-native";

/** The theme a Seva document is chosen by: a designed theme's id, else light/dark. */
export const themeKeyOf = (theme) =>
  theme?.designedTheme || (theme?.mode === "dark" ? "dark" : "light");

/**
 * Picks the document for the active theme from a v2 `html` map:
 * the theme's own document, else its base (light/dark) one, else null (the
 * caller then renders the bundled template).
 */
export const pickThemeHtml = (htmlByTheme, theme) => {
  if (!htmlByTheme || typeof htmlByTheme !== "object") return null;
  const key = themeKeyOf(theme);
  const base = theme?.mode === "dark" ? "dark" : "light";
  const doc = htmlByTheme[key] || htmlByTheme[base];
  return typeof doc === "string" && doc.trim() ? doc : null;
};

// The app's bundled Baloo faces, addressed the way the Reader's WebView does:
// relative to the bundle on iOS (baseUrl "./"), from the APK assets on Android.
const fontUrl = (file) =>
  Platform.select({ ios: `${file}.ttf`, android: `file:///android_asset/fonts/${file}.ttf` });

/** The base URL documents load against — the same one the Reader uses, so the fonts resolve. */
export const SEVA_BASE_URL = Platform.OS === "ios" ? "./" : "";

/**
 * What the app adds to every Seva document, server or bundled. Only DEFAULTS:
 * it goes first in <head>, so anything the page declares later wins. It never
 * restyles the page — it only makes the app's fonts available by name
 * (`BalooPaaji`, `BalooPaajiSemiBold`) and supplies a viewport when the page
 * has none, so a document that forgot one still lays out at device width.
 */
const headPrefix = (html, bridge) => {
  // The bridge goes inline, FIRST, so window.SevaApp exists before any of the
  // page's own scripts run. Android's injectedJavaScriptBeforeContentLoaded
  // can land after an inline page script in an html-source document, and a
  // page that starts before the bridge falls back to its stub: "$" figures
  // and a Donate that does nothing. The bridge is idempotent, so the injected
  // copy that may follow is a no-op.
  const script = bridge ? `<script>${bridge}</script>` : "";
  const viewport = /<meta[^>]+name=["']viewport["']/i.test(html)
    ? ""
    : '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">';
  return `${script}${viewport}<style>
@font-face { font-family: 'BalooPaaji'; src: url('${fontUrl(
    "BalooPaaji2-Regular"
  )}') format('truetype'); font-display: swap; }
@font-face { font-family: 'BalooPaajiSemiBold'; src: url('${fontUrl(
    "BalooPaaji2-SemiBold"
  )}') format('truetype'); font-display: swap; }
</style>`;
};

/**
 * Adds the head prefix (and, when given, the bridge script) to a full
 * document. A function replacer, never a string
 * one: a `$` in the document must not be read as a replacement pattern.
 */
export const prepareSevaHtml = (html, bridge = "") => {
  const prefix = headPrefix(html, bridge);
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => m + prefix);
  if (/<html[^>]*>/i.test(html)) {
    return html.replace(/<html[^>]*>/i, (m) => `${m}<head>${prefix}</head>`);
  }
  return `<!DOCTYPE html><html><head>${prefix}</head><body>${html}</body></html>`;
};

export default prepareSevaHtml;
