import { localToUsd, minLocalAmount, resolveCurrency } from "../../services/currency";
import { buildQgivUrl } from "../../services/sevaConfig";
import { SEVA_MEANS_PAGE_KEYS } from "../../services/sevaMeans";
import { bucketAmount, donationTypeOf, markStep } from "./sevaFunnel";

/**
 * The native side of `window.SevaApp`: every request a Seva page makes arrives
 * here, and only an allowlisted action with a valid payload does anything.
 *
 * The page owns presentation; this owns every consequence. Above all, the page
 * never builds a payment URL — it asks to donate a LOCAL amount and this
 * re-derives the charge (USD conversion, the per-currency minimum) with the
 * same functions the native screen used, then opens Qgiv itself. A page that
 * shows the wrong figure can therefore never charge the wrong one.
 *
 * Pure apart from its injected collaborators, so it is unit-tested directly.
 *
 * @param {object} deps
 * @param {() => object} deps.getConfig      the current Seva config (country, amounts…)
 * @param {() => object} deps.getFunnel      the current visit's funnel (mutated)
 * @param {(url: string) => Promise} deps.openBrowser  opens a URL in the in-app browser
 * @param {() => boolean} deps.isBrowserOpen true while a browser tab is up
 * @param {(page: string) => void} deps.navigateToMeans
 * @param {(event: string, params: object) => void} deps.track  trackSevaEvent
 * @param {boolean} [deps.allowDonate=true]  false on the sub-pages
 */
export const createSevaActionHandler = ({
  getConfig,
  getFunnel,
  openBrowser,
  isBrowserOpen,
  navigateToMeans,
  track,
  allowDonate = true,
}) => {
  const currencyNow = () => resolveCurrency(getConfig()?.countryCode);

  const donate = (payload = {}) => {
    if (!allowDonate) return { ok: false, reason: "unsupported" };
    const funnel = getFunnel();
    const frequency = ["Monthly", "Annually", "One Time"].includes(payload.frequency)
      ? payload.frequency
      : funnel.frequency;
    const isCustom = !!payload.isCustom;
    const local = Number(payload.amount);
    const currency = currencyNow();
    const usd = localToUsd(local, currency);
    // No hand-off without an amount the donor chose: an empty box once opened
    // Qgiv at a substituted $10.
    if (!(local > 0) || !(usd > 0)) return { ok: false, reason: "no_amount" };
    // Below the floor, Qgiv's whole-dollar minimum would charge MORE than the
    // donor typed (₹1 → $1 ≈ ₹96).
    if (local < minLocalAmount(currency)) return { ok: false, reason: "below_minimum" };
    // A tap that cannot reach Qgiv must not enter the funnel: a fast double tap
    // used to book a second payment_success.
    if (isBrowserOpen()) return { ok: false, reason: "busy" };

    const donationType = donationTypeOf(frequency);
    funnel.donated = true;
    funnel.frequency = frequency;
    markStep(funnel, "payment_started");
    // Payment INTENT — Qgiv holds payment truth, the app cannot see it.
    // amount_bucket stays USD-based so the funnel compares across regions.
    track("payment_started", {
      provider: "qgiv",
      is_custom: isCustom,
      amount_bucket: bucketAmount(usd),
      donation_type: donationType,
    });
    const url = buildQgivUrl({ amount: usd, isCustomAmount: isCustom, donationType, frequency });
    // Not awaited, so payment_success fires at the hand-off, as before.
    openBrowser(url);
    // Counted as a successful donation per product decision (the app cannot
    // observe Qgiv's real confirmation).
    track("payment_success", {
      provider: "qgiv",
      amount_bucket: bucketAmount(usd),
      donation_type: donationType,
    });
    return { ok: true };
  };

  const trackFromPage = ({ event, params = {} } = {}) => {
    if (!allowDonate) return { ok: false, reason: "unsupported" };
    const funnel = getFunnel();
    if (event === "amount_selected") {
      const isCustom = !!params.is_custom;
      funnel.interacted = true;
      markStep(funnel, "amount_selected");
      track("amount_selected", {
        is_custom: isCustom,
        amount_bucket: isCustom ? "custom" : bucketAmount(params.amount),
        donation_type: donationTypeOf(funnel.frequency),
      });
      return { ok: true };
    }
    if (event === "frequency_changed") {
      const freq = ["Monthly", "Annually", "One Time"].includes(params.frequency)
        ? params.frequency
        : null;
      if (!freq) return { ok: false, reason: "invalid" };
      const changed = freq !== funnel.frequency;
      funnel.frequency = freq;
      funnel.interacted = true;
      markStep(funnel, "donation_type_selected");
      // Re-tapping the selected option is an interaction but not a change.
      if (changed) {
        track("frequency_changed", { frequency: freq, donation_type: donationTypeOf(freq) });
      }
      return { ok: true };
    }
    if (event === "below_minimum") {
      const currency = currencyNow();
      track("below_minimum", {
        // The CODE — Firebase stringifies an object to "[object Object]".
        currency: currency.code,
        amount_bucket: bucketAmount(localToUsd(params.amount, currency)),
        donation_type: donationTypeOf(funnel.frequency),
      });
      return { ok: true };
    }
    return { ok: false, reason: "unknown_event" };
  };

  const navigate = ({ page } = {}) => {
    if (!SEVA_MEANS_PAGE_KEYS.includes(page)) return { ok: false, reason: "unknown_page" };
    navigateToMeans(page);
    return { ok: true };
  };

  const openUrl = ({ url } = {}) => {
    if (typeof url !== "string" || !/^https:\/\//i.test(url)) {
      return { ok: false, reason: "invalid_url" };
    }
    openBrowser(url);
    return { ok: true };
  };

  const handlers = { donate, track: trackFromPage, navigate, openUrl };

  /** Handles one bridge message; returns the result to send back to the page. */
  return ({ action, payload } = {}) => {
    const handler = handlers[action];
    if (!handler) return { ok: false, reason: "unknown_action" };
    try {
      return handler(payload || {});
    } catch (e) {
      return { ok: false, reason: "error" };
    }
  };
};

/**
 * Routes a link the page tried to navigate to. Returns true when the WebView
 * may load it itself (only the document's own first load does).
 *
 *   seva-means:<page>[?open=<encoded url>]  → the sub-page, or that URL in the browser
 *   http(s)://…                              → the in-app browser
 *   mailto: / tel: / sms:                    → the OS
 *   anything else                            → blocked
 */
export const routeSevaLink = (url, { openBrowser, navigateToMeans, openExternal }) => {
  const u = String(url || "");
  if (u.startsWith("seva-means:")) {
    const target = u.slice("seva-means:".length);
    const [page, query = ""] = target.split("?");
    const openMatch = query.match(/(?:^|&)open=([^&]*)/);
    if (openMatch) {
      let openTarget = null;
      try {
        openTarget = decodeURIComponent(openMatch[1]);
      } catch (_) {
        openTarget = null;
      }
      if (openTarget && /^https?:\/\//i.test(openTarget)) {
        openBrowser(openTarget);
        return false;
      }
    }
    if (SEVA_MEANS_PAGE_KEYS.includes(page)) navigateToMeans(page);
    return false;
  }
  if (/^https?:\/\//i.test(u)) {
    openBrowser(u);
    return false;
  }
  if (/^(mailto|tel|sms):/i.test(u)) {
    openExternal(u);
    return false;
  }
  return false;
};

export default createSevaActionHandler;
