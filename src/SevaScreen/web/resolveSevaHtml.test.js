/* eslint-env jest */
import { pickThemeHtml, prepareSevaHtml } from "./resolveSevaHtml";

const light = { mode: "light" };
const dark = { mode: "dark" };
const puratan = { mode: "light", designedTheme: "puratan" };

describe("pickThemeHtml", () => {
  const html = { light: "L", dark: "D", puratan: "P" };

  it("picks the designed theme's document, then its base, then nothing", () => {
    expect(pickThemeHtml(html, puratan)).toBe("P");
    expect(pickThemeHtml({ light: "L", dark: "D" }, puratan)).toBe("L");
    expect(pickThemeHtml(html, dark)).toBe("D");
    expect(pickThemeHtml({}, light)).toBeNull();
    expect(pickThemeHtml(null, light)).toBeNull();
    expect(pickThemeHtml({ light: "   " }, light)).toBeNull();
  });
});

describe("prepareSevaHtml", () => {
  it("adds the fonts first in <head> and keeps the page's own viewport", () => {
    const doc =
      '<html><head><meta name="viewport" content="width=device-width"><style>a{}</style></head></html>';
    const out = prepareSevaHtml(doc);
    expect(out.indexOf("BalooPaaji")).toBeLessThan(out.indexOf("a{}"));
    expect(out.match(/name="viewport"/g)).toHaveLength(1);
  });

  it("supplies a viewport when the page has none, so it still lays out at device width", () => {
    expect(prepareSevaHtml("<html><head></head></html>")).toContain('name="viewport"');
  });

  it("wraps a bare fragment into a document", () => {
    const out = prepareSevaHtml("<p>hi</p>");
    expect(out).toMatch(/^<!DOCTYPE html><html><head>/);
    expect(out).toContain("<body><p>hi</p></body>");
  });

  it("leaves `$` sequences in the page untouched", () => {
    const doc = "<html><head></head><body>$' $& $1 ₹100 $10</body></html>";
    expect(prepareSevaHtml(doc)).toContain("$' $& $1 ₹100 $10");
  });
});
