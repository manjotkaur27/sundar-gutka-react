// Seva analytics funnel helpers, shared by the Seva screen (opened /
// checkout_abandoned on focus and blur) and the WebView action handler (the
// in-page steps). Moved here unchanged from SevaScreen/index.jsx.

// donation_type is required on every Seva event and must never be null/empty.
export const donationTypeOf = (freq) => (freq === "One Time" ? "one_time" : "recurring");

// amount_bucket is always a non-empty categorical string (never null) so Firebase
// never records "(not set)". The three presets (10/50/100) fall in distinct
// buckets, and a not-yet-typed custom amount is reported as "custom".
export const bucketAmount = (amount) => {
  const n = Number(amount);
  if (!Number.isFinite(n) || n <= 0) return "unknown";
  if (n < 10) return "under_10";
  if (n < 25) return "10_24";
  if (n < 50) return "25_49";
  if (n < 100) return "50_99";
  if (n < 250) return "100_249";
  return "250_plus";
};

// Observable in-app funnel steps. The furthest reached is emitted on exit as
// checkout_abandoned.last_step_reached when the user leaves before the handoff.
export const SEVA_STEPS = {
  landing_view: 1,
  donation_type_selected: 2,
  amount_selected: 3,
  payment_started: 4,
};
const SEVA_STEP_NAMES = Object.keys(SEVA_STEPS);
export const stepNameOf = (v) => SEVA_STEP_NAMES[v - 1] || "landing_view";

/**
 * A fresh per-visit funnel. A VISIT is the unit of the funnel, so the screen
 * replaces this on every focus — one donation must not suppress
 * checkout_abandoned for the rest of the session.
 */
export const newFunnel = (frequency = "Monthly") => ({
  frequency,
  donated: false,
  interacted: false,
  maxStep: SEVA_STEPS.landing_view,
});

/** Records a step, keeping only the furthest one reached. */
export const markStep = (funnel, name) => {
  const v = SEVA_STEPS[name] || 0;
  if (v > funnel.maxStep) funnel.maxStep = v; // eslint-disable-line no-param-reassign
};
