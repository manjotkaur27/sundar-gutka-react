/* eslint-env jest */
import { createSevaActionHandler, routeSevaLink } from "./sevaBridge";
import { newFunnel } from "./sevaFunnel";

// Real currency maths and the real Qgiv URL builder: what this file pins down
// is that a page can only ever cause the charge the native screen would have.

jest.mock("../../services/exchangeRates", () => ({ getLiveRate: () => null }));
jest.mock("../../services/sevaMeans", () => ({
  SEVA_MEANS_PAGE_KEYS: ["social", "coding", "qa", "other"],
}));
jest.mock("../../common/localization", () => ({}));
jest.mock("@common", () => ({ constant: {}, logNetworkError: jest.fn() }));

const setup = (config = { countryCode: "US" }, overrides = {}) => {
  const funnel = newFunnel();
  const deps = {
    getConfig: () => config,
    getFunnel: () => funnel,
    openBrowser: jest.fn(),
    isBrowserOpen: jest.fn(() => false),
    navigateToMeans: jest.fn(),
    track: jest.fn(),
    ...overrides,
  };
  return { handle: createSevaActionHandler(deps), deps, funnel };
};

describe("donate", () => {
  it("opens the same Qgiv URL the native screen built — monthly, USD", () => {
    const { handle, deps } = setup();
    expect(handle({ action: "donate", payload: { amount: 50, frequency: "Monthly" } })).toEqual({
      ok: true,
    });
    expect(deps.openBrowser).toHaveBeenCalledWith(
      "https://secure.qgiv.com/for/khalisfoundation/amount/other/50.00/frequency/m"
    );
  });

  it("one time is explicit, so Qgiv does not default it to monthly", () => {
    const { handle, deps } = setup();
    handle({ action: "donate", payload: { amount: 10, frequency: "One Time" } });
    expect(deps.openBrowser).toHaveBeenCalledWith(
      "https://secure.qgiv.com/for/khalisfoundation/amount/other/10.00/onetime"
    );
  });

  it("converts a local INR amount to whole US dollars natively", () => {
    const { handle, deps } = setup({ countryCode: "IN" });
    handle({ action: "donate", payload: { amount: 1000, frequency: "Monthly", isCustom: true } });
    const url = deps.openBrowser.mock.calls[0][0];
    const usd = Number(url.match(/amount\/other\/([\d.]+)/)[1]);
    expect(Number.isInteger(usd)).toBe(true);
    expect(usd).toBeGreaterThanOrEqual(1);
    expect(usd).toBeLessThan(1000);
  });

  it.each([
    [{ amount: 0 }, "no_amount"],
    [{ amount: "abc" }, "no_amount"],
    [{}, "no_amount"],
  ])("refuses %j (%s) and records nothing", (payload, reason) => {
    const { handle, deps, funnel } = setup();
    expect(handle({ action: "donate", payload })).toEqual({ ok: false, reason });
    expect(deps.openBrowser).not.toHaveBeenCalled();
    expect(deps.track).not.toHaveBeenCalled();
    expect(funnel.donated).toBe(false);
  });

  it("refuses an INR amount under the minimum", () => {
    const { handle, deps } = setup({ countryCode: "IN" });
    expect(handle({ action: "donate", payload: { amount: 1 } })).toEqual({
      ok: false,
      reason: "below_minimum",
    });
    expect(deps.openBrowser).not.toHaveBeenCalled();
  });

  it("refuses while a browser is already open", () => {
    const { handle, deps } = setup(undefined, { isBrowserOpen: () => true });
    expect(handle({ action: "donate", payload: { amount: 50 } })).toEqual({
      ok: false,
      reason: "busy",
    });
    expect(deps.track).not.toHaveBeenCalled();
  });

  it("marks the visit as donated at payment_started", () => {
    const { handle, funnel } = setup();
    handle({ action: "donate", payload: { amount: 50 } });
    expect(funnel.donated).toBe(true);
    expect(funnel.maxStep).toBe(4);
  });

  it("is refused on a page that has no donate widget", () => {
    const { handle } = setup(undefined, { allowDonate: false });
    expect(handle({ action: "donate", payload: { amount: 50 } })).toEqual({
      ok: false,
      reason: "unsupported",
    });
  });
});

describe("track / navigate / openUrl", () => {
  it("adds the required params to amount_selected", () => {
    const { handle, deps } = setup();
    handle({ action: "track", payload: { event: "amount_selected", params: { is_custom: true } } });
    expect(deps.track).toHaveBeenCalledWith("amount_selected", {
      is_custom: true,
      amount_bucket: "custom",
      donation_type: "recurring",
    });
  });

  it("reports below_minimum with the currency CODE", () => {
    const { handle, deps } = setup({ countryCode: "IN" });
    handle({ action: "track", payload: { event: "below_minimum", params: { amount: 5 } } });
    expect(deps.track).toHaveBeenCalledWith(
      "below_minimum",
      expect.objectContaining({ currency: "INR" })
    );
  });

  it("refuses events the page may not send", () => {
    const { handle, deps } = setup();
    expect(handle({ action: "track", payload: { event: "payment_success" } }).ok).toBe(false);
    expect(deps.track).not.toHaveBeenCalled();
  });

  it("navigates only to known sub-pages and opens only https", () => {
    const { handle, deps } = setup();
    expect(handle({ action: "navigate", payload: { page: "coding" } })).toEqual({ ok: true });
    expect(handle({ action: "navigate", payload: { page: "Settings" } }).ok).toBe(false);
    expect(deps.navigateToMeans).toHaveBeenCalledTimes(1);
    expect(handle({ action: "openUrl", payload: { url: "javascript:alert(1)" } }).ok).toBe(false); // eslint-disable-line no-script-url
    expect(handle({ action: "openUrl", payload: { url: "http://x.org" } }).ok).toBe(false);
    expect(handle({ action: "openUrl", payload: { url: "https://x.org" } })).toEqual({ ok: true });
  });

  it("refuses unknown actions", () => {
    const { handle } = setup();
    expect(handle({ action: "eval" })).toEqual({ ok: false, reason: "unknown_action" });
  });
});

describe("routeSevaLink", () => {
  const deps = () => ({
    openBrowser: jest.fn(),
    navigateToMeans: jest.fn(),
    openExternal: jest.fn(),
  });

  it("never lets the WebView navigate away", () => {
    const d = deps();
    // eslint-disable-next-line no-script-url
    ["seva-means:coding", "https://a.org", "mailto:a@b.c", "javascript:x", "intent://x"].forEach(
      (u) => expect(routeSevaLink(u, d)).toBe(false)
    );
  });

  it("routes each scheme to its native handler", () => {
    const d = deps();
    routeSevaLink("seva-means:coding", d);
    routeSevaLink(`seva-means:qa?open=${encodeURIComponent("https://forms.gle/x?a=1&b=2")}`, d);
    routeSevaLink("https://a.org/", d);
    routeSevaLink("mailto:seva@khalis.org", d);
    routeSevaLink("seva-means:unknown", d);
    expect(d.navigateToMeans.mock.calls).toEqual([["coding"]]);
    expect(d.openBrowser.mock.calls).toEqual([["https://forms.gle/x?a=1&b=2"], ["https://a.org/"]]);
    expect(d.openExternal).toHaveBeenCalledWith("mailto:seva@khalis.org");
  });
});
