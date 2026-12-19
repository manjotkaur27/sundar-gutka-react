import STRINGS from "../../../common/localization";

// The donate widget's labels for the BUNDLED (offline) Seva document. The
// backend's default document carries the same copy server-side
// (khalis-users-api src/seva-web/seva-web.constants.ts → WIDGET_STRINGS); the
// bundled copy reads the app's own STRINGS, which are already in the app
// language.
const KEYS = {
  donate: "donate",
  other: "SEVA_OTHER",
  monthly: "SEVA_MONTHLY",
  one_time: "SEVA_ONE_TIME",
  per_month: "SEVA_PER_MONTH",
  min_amount: "SEVA_MIN_AMOUNT",
  tax_us: "SEVA_TAX_DEDUCTIBLE",
  tax_non_us: "SEVA_NON_US_TAX",
};

// `lang` is accepted for signature parity with the backend and unused: STRINGS
// is already set to the app language.
// eslint-disable-next-line no-unused-vars
export const widgetText = (key, lang) => STRINGS[KEYS[key]] ?? key;

export default widgetText;
