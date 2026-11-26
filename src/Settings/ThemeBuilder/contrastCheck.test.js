import {
  checkThemeContrast,
  TEXT_CONTRAST_THRESHOLD,
  ACCENT_CONTRAST_THRESHOLD,
} from "./contrastCheck";

describe("checkThemeContrast", () => {
  it("passes with standard high contrast colors on dark background", () => {
    const result = checkThemeContrast({
      backgroundType: "solid",
      backgroundColor: "#1A1D24",
      translationColor: "#E2E8F0",
      transliterationColor: "#F59E0B",
      vishraamLongColor: "#D35400",
      vishraamShortColor: "#16A085",
    });

    expect(result.hasWarnings).toBe(false);
    expect(result.warnings).toHaveLength(0);
    expect(result.items.translation.isWarning).toBe(false);
  });

  it("warns when translation has poor contrast against dark background", () => {
    const result = checkThemeContrast({
      backgroundType: "solid",
      backgroundColor: "#1A1D24",
      translationColor: "#2A2E39", // Almost same as background
      transliterationColor: "#F59E0B",
      vishraamLongColor: "#D35400",
      vishraamShortColor: "#16A085",
    });

    expect(result.hasWarnings).toBe(true);
    expect(result.warnings.some((w) => w.id === "translation")).toBe(true);
    expect(result.items.translation.isWarning).toBe(true);
    expect(result.items.translation.ratio).toBeLessThan(TEXT_CONTRAST_THRESHOLD);
  });

  it("checks both ends of a gradient", () => {
    // Gradient from dark to white: text that is light might pass on dark end but fail on white end
    const result = checkThemeContrast({
      backgroundType: "gradient",
      gradientStops: ["#1A1D24", "#FFFFFF"],
      translationColor: "#F9FAFB", // Fine on #1A1D24, but fails on #FFFFFF
      transliterationColor: "#67A2E4",
      vishraamLongColor: "#D35400",
      vishraamShortColor: "#16A085",
    });

    expect(result.hasWarnings).toBe(true);
    expect(result.items.translation.isWarning).toBe(true);
    expect(result.items.translation.ratio).toBeLessThan(TEXT_CONTRAST_THRESHOLD);
  });

  it("warns when pause accent colors fall below 3.0 ratio", () => {
    const result = checkThemeContrast({
      backgroundType: "solid",
      backgroundColor: "#1A1D24",
      translationColor: "#FFFFFF",
      transliterationColor: "#FFFFFF",
      vishraamLongColor: "#22252C", // Low contrast against #1A1D24
      vishraamShortColor: "#FFFFFF",
    });

    expect(result.hasWarnings).toBe(true);
    expect(result.items.vishraamLong.isWarning).toBe(true);
    expect(result.items.vishraamLong.ratio).toBeLessThan(ACCENT_CONTRAST_THRESHOLD);
  });
});
