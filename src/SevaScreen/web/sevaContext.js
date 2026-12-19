import { Platform } from "react-native";
import { getVersion } from "react-native-device-info";
import { resolveCurrency, resolveLocalPresets, minLocalAmount } from "../../services/currency";
import { themeKeyOf } from "./resolveSevaHtml";

/** Bumped when the shape of SevaApp.context changes incompatibly. */
export const SEVA_CONTEXT_SCHEMA = 2;

/**
 * What the page is told about the donor and the device, as `SevaApp.context`.
 *
 * Everything money-related is resolved HERE, natively, from the same functions
 * the native screen used — the page only displays it. Exchange rates live in
 * the app, so the page must never hard-code a local amount.
 *
 * Tax note: US donors get the tax-deductible wording, everyone else the
 * non-US one; and when the config is the bundled fallback (offline, never
 * fetched) the donor's country is only a guess, so no note at all.
 */
export const buildSevaContext = ({ config, theme, lang, fontScale }) => {
  const currency = resolveCurrency(config?.countryCode);
  const presets = resolveLocalPresets(currency, config?.amounts, config?.amountPresets);
  const isOfflineFallback = config?.source === "fallback";
  const isUS = (config?.country ?? "US").toUpperCase() === "US";
  const content = config?.content ?? {};
  let taxMessage = null;
  if (!isOfflineFallback) taxMessage = isUS ? content.taxMessage : content.nonUsTaxMessage;
  return {
    schema: SEVA_CONTEXT_SCHEMA,
    lang,
    theme: themeKeyOf(theme),
    mode: theme?.mode === "dark" ? "dark" : "light",
    currency: {
      code: currency.code,
      symbol: currency.symbol,
      presets,
      min: minLocalAmount(currency),
    },
    tax: { show: !isOfflineFallback, isUS, message: taxMessage },
    fontScale: fontScale || 1,
    platform: Platform.OS,
    appVersion: getVersion(),
  };
};

export default buildSevaContext;
