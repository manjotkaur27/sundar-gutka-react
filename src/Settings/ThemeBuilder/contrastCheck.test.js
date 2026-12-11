import { vishraam } from "@theme/palette";
import { contrastRatio } from "@theme/reader/contrast";
import { checkThemeContrast, TEXT_CONTRAST_THRESHOLD } from "./contrastCheck";

const dark = {
  backgroundType: "solid",
  backgroundColor: "#131416",
  gradientStops: ["#113979", "#071731"],
  gradientDirectionKey: "vertical",
  translationColor: "#CED2D9",
  transliterationColor: "#67A2E4",
  vishraamLongColor: "#F3B13F",
  vishraamShortColor: "#6ECF96",
};

const ids = (report) => report.warnings.map((w) => w.id);

describe("checkThemeContrast", () => {
  it("passes a readable dark theme", () => {
    const report = checkThemeContrast(dark);
    expect(report.warnings).toEqual([]);
    expect(report.theme.id).toBe("custom");
  });

  it("holds every colour to AA for text, 4.5:1", () => {
    expect(TEXT_CONTRAST_THRESHOLD).toBe(4.5);
    checkThemeContrast({ ...dark, translationColor: "#2A2E39" }).warnings.forEach((w) =>
      expect(w.minRequired).toBe(4.5)
    );
  });

  it("warns about a translation colour close to the background", () => {
    const report = checkThemeContrast({ ...dark, translationColor: "#2A2E39" });
    expect(ids(report)).toEqual(["translation"]);
    expect(report.warnings[0].ratio).toBeLessThan(4.5);
  });

  it("warns about the default Vishram orange on a dark page, which passed at 3:1", () => {
    // #D35400 on #131416 is about 4.1:1 — fine for a mark, not for text.
    const report = checkThemeContrast({ ...dark, vishraamLongColor: vishraam.long });
    const [line] = report.warnings;
    expect(line.id).toBe("vishraam");
    expect(line.ratio).toBeGreaterThan(3);
  });

  it("warns about the default Vishram orange on parchment too", () => {
    const report = checkThemeContrast({
      ...dark,
      backgroundColor: "#FAF6ED",
      translationColor: "#616875",
      transliterationColor: "#113979",
      vishraamLongColor: vishraam.long,
      vishraamShortColor: "#1A6639",
    });
    expect(ids(report)).toEqual(["vishraam"]);
  });

  it("keeps the Gurbani and the app's text readable on pure yellow", () => {
    const report = checkThemeContrast({
      ...dark,
      backgroundColor: "#FFFF00",
      translationColor: "#31343A",
      transliterationColor: "#113979",
      vishraamLongColor: "#98231B",
      vishraamShortColor: "#1A6639",
    });
    expect(report.warnings).toEqual([]);
    expect(contrastRatio(report.theme.text.gurbani.color, "#FFFF00")).toBeGreaterThan(10);
  });

  it("checks text against both ends of a gradient", () => {
    const report = checkThemeContrast({
      ...dark,
      backgroundType: "gradient",
      gradientStops: ["#131416", "#FFFFFF"],
      translationColor: "#F9FAFB",
    });
    expect(ids(report)).toEqual(expect.arrayContaining(["gurbani", "translation"]));
  });

  it("checks text against the MIDDLE of a gradient, where two hues can dip", () => {
    // Black on #FF0000 → #00A0FF: 5.25:1 and 7.47:1 at the ends, but the sRGB
    // blend between them falls to about 3.3:1 near 42%.
    expect(contrastRatio("#000000", "#FF0000")).toBeGreaterThan(5);
    expect(contrastRatio("#000000", "#00A0FF")).toBeGreaterThan(7);
    const report = checkThemeContrast({
      ...dark,
      backgroundType: "gradient",
      gradientStops: ["#FF0000", "#00A0FF"],
      translationColor: "#000000",
    });
    const line = report.warnings.find((w) => w.id === "translation");
    expect(line.ratio).toBeLessThan(3.4);
    expect(line.ratio).toBeGreaterThan(3.1);
  });

  it("checks the app's own text on a gradient", () => {
    // The gradient is painted behind every screen, so the app's text must
    // read along all of it too.
    const report = checkThemeContrast({
      ...dark,
      backgroundType: "gradient",
      gradientStops: ["#131416", "#9A9A9A"],
    });
    expect(ids(report)).toContain("chrome");
  });

  it("checks against the darkest and lightest an image can make the page", () => {
    const image = { ...dark, backgroundType: "image", backgroundImage: "bg-1.jpg" };
    expect(checkThemeContrast({ ...image, backgroundImageOpacity: 0.1 }).warnings).toEqual([]);
    const strong = checkThemeContrast({ ...image, backgroundImageOpacity: 0.7 });
    expect(ids(strong)).toEqual(expect.arrayContaining(["gurbani", "translation"]));
  });

  it("reports ratios rounded down, so a near miss never reads as a pass", () => {
    const [w] = checkThemeContrast({ ...dark, translationColor: "#2A2E39" }).warnings;
    expect(Number.isInteger(Math.round(w.ratio * 10))).toBe(true);
    expect(w.ratio).toBeLessThan(w.minRequired);
  });

  it("reports nothing for a definition that is not a theme", () => {
    expect(checkThemeContrast({ backgroundColor: "x" })).toEqual({
      warnings: [],
      theme: null,
    });
  });
});
