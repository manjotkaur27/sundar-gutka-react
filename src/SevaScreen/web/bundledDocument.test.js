/**
 * @jest-environment jsdom
 */
/* eslint-env jest, browser */
import { lightTheme, darkTheme } from "@theme";
import { buildBridgeScript, emitScript, resolveScript } from "./bridgeScript";
import { buildBundledMeansDocument, buildBundledSevaDocument } from "./template";

// The bundled document end to end, in a real DOM: the bridge the app injects
// before the page loads, then the page's own widget script — exactly the pair
// that runs in the WebView. What reaches `ReactNativeWebView.postMessage` is
// what the app's action handler receives.

jest.mock("react-native-device-info", () => ({ getVersion: () => "7.1.0" }));

const CONTEXT = {
  schema: 2,
  lang: "en",
  theme: "light",
  currency: { code: "INR", symbol: "₹", presets: [100, 1000, 5000], min: 100 },
  tax: { show: true, isUS: false },
  fontScale: 1.2,
};

const posted = [];

const load = (html, context = CONTEXT) => {
  posted.length = 0;
  window.ReactNativeWebView = { postMessage: (m) => posted.push(JSON.parse(m)) };
  delete window.SevaApp;
  document.documentElement.innerHTML = html.replace(/^<!DOCTYPE html>/i, "");
  // The app injects the bridge before content; scripts set via innerHTML do
  // not run, so both are run here in that order.
  // eslint-disable-next-line no-eval
  window.eval(buildBridgeScript(context));
  document.querySelectorAll("script").forEach((s) => window.eval(s.textContent)); // eslint-disable-line no-eval
};

const $ = (sel) => document.querySelector(sel);
const messages = (action) => posted.filter((m) => m.action === action);

describe("bundled Seva document", () => {
  beforeEach(() => load(buildBundledSevaDocument({ lang: "en", theme: lightTheme })));

  it("is a complete, responsive document that says ready", () => {
    const html = buildBundledSevaDocument({ lang: "en", theme: lightTheme });
    expect(html.startsWith("<!DOCTYPE html>")).toBe(true);
    expect(html).toContain('name="viewport"');
    expect(html).toContain("max-width: 640px");
    expect(messages("ready")).toHaveLength(1);
  });

  it("renders the currency ladder from the app's context, first tier selected", () => {
    const chips = [...document.querySelectorAll(".chip")].map((c) => c.textContent);
    expect(chips).toEqual(["₹100", "₹1,000", "₹5,000", "Other"]);
    expect($(".chip").getAttribute("aria-pressed")).toBe("true");
    expect($('[data-seva="input"]').value).toBe("100");
  });

  it("applies the system text size as --font-scale", () => {
    expect(document.documentElement.style.getPropertyValue("--font-scale")).toBe("1.2");
  });

  it("shows the non-US tax note the context asks for", () => {
    expect($('[data-seva="tax"]').hidden).toBe(false);
  });

  it("reports a preset pick to the app", () => {
    $('.chip[data-amount="1000"]').click();
    expect(messages("track")).toContainEqual(
      expect.objectContaining({
        payload: { event: "amount_selected", params: { is_custom: false, amount: 1000 } },
      })
    );
  });

  it("asks the app to donate the LOCAL amount and frequency — it never builds a URL", () => {
    $('.chip[data-amount="5000"]').click();
    $('input[value="One Time"]').click();
    $('[data-seva="donate"]').click();
    const [donate] = messages("donate");
    expect(donate.payload).toEqual({ amount: 5000, frequency: "One Time", isCustom: false });
    expect(JSON.stringify(posted)).not.toContain("qgiv");
  });

  it("blocks Donate under the minimum, says why, and reports the crossing once", () => {
    $('.chip[data-amount="other"]').click();
    const input = $('[data-seva="input"]');
    input.value = "5";
    input.dispatchEvent(new Event("input"));
    input.value = "50";
    input.dispatchEvent(new Event("input"));
    expect($('[data-seva="donate"]').disabled).toBe(true);
    expect($('[data-seva="min-notice"]').hidden).toBe(false);
    expect($('[data-seva="min-notice"]').textContent).toContain("₹100");
    expect(messages("track").filter((m) => m.payload.event === "below_minimum")).toHaveLength(1);

    input.value = "150";
    input.dispatchEvent(new Event("input"));
    expect($('[data-seva="donate"]').disabled).toBe(false);
    expect($('[data-seva="min-notice"]').hidden).toBe(true);
  });

  it("keeps typed amounts to digits, at most fifteen", () => {
    $('.chip[data-amount="other"]').click();
    const input = $('[data-seva="input"]');
    input.value = "12a34567890123456789";
    input.dispatchEvent(new Event("input"));
    expect(input.value).toBe("123456789012345");
  });

  it("follows a later context (a currency resolved after load)", () => {
    // eslint-disable-next-line no-eval
    window.eval(
      emitScript("context", {
        ...CONTEXT,
        currency: { code: "USD", symbol: "$", presets: [10, 50, 100], min: 1 },
      })
    );
    const chips = [...document.querySelectorAll(".chip")].map((c) => c.textContent);
    expect(chips).toEqual(["$10", "$50", "$100", "Other"]);
    expect($('[data-seva="input"]').value).toBe("10");
  });

  it("resolves the donate promise with the app's answer", async () => {
    const result = window.SevaApp.donate({ amount: 1 });
    const [{ id }] = messages("donate");
    // eslint-disable-next-line no-eval
    window.eval(resolveScript(id, { ok: false, reason: "below_minimum" }));
    await expect(result).resolves.toEqual({ ok: false, reason: "below_minimum" });
  });

  it("builds in dark too", () => {
    const html = buildBundledSevaDocument({ lang: "en", theme: darkTheme });
    expect(html).toContain("color-scheme: dark");
  });
});

describe("bundled sub-pages", () => {
  it.each(["social", "coding", "qa", "other"])("%s is a full document that says ready", (page) => {
    const { title, html } = buildBundledMeansDocument({ page, lang: "en", theme: lightTheme });
    expect(title).toBeTruthy();
    load(html);
    expect(messages("ready")).toHaveLength(1);
    expect(document.querySelector(".page")).not.toBeNull();
  });
});
