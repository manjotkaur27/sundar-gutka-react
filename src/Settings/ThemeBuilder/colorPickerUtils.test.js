import { hexToHsl, hslToHex, normalizeHex, parseHexInput } from "./colorPickerUtils";

describe("normalizeHex", () => {
  it("turns every colour form the app holds into #RRGGBB", () => {
    expect(normalizeHex("#abc")).toBe("#AABBCC");
    expect(normalizeHex("#d35400")).toBe("#D35400");
    expect(normalizeHex("rgb(17, 57, 121)")).toBe("#113979");
    expect(normalizeHex("rgba(0, 0, 0, 0.5)")).toBe("#000000");
  });

  it("rejects what is not a colour", () => {
    expect(normalizeHex("blue")).toBeNull();
    expect(normalizeHex("#12345")).toBeNull();
    expect(normalizeHex(undefined)).toBeNull();
  });
});

describe("parseHexInput", () => {
  it("accepts a complete six-digit code, with or without #", () => {
    expect(parseHexInput("D35400")).toBe("#D35400");
    expect(parseHexInput("#d35400")).toBe("#D35400");
  });

  it("does not expand three digits while the user is still typing", () => {
    // The bug: "123" became "112233" and the field then refused the rest.
    expect(parseHexInput("123")).toBeNull();
    expect(parseHexInput("1234")).toBeNull();
    expect(parseHexInput("12345")).toBeNull();
    expect(parseHexInput("123456")).toBe("#123456");
  });

  it("expands a three-digit shorthand once the field is committed", () => {
    expect(parseHexInput("123", { allowShort: true })).toBe("#112233");
    expect(parseHexInput("12", { allowShort: true })).toBeNull();
  });
});

describe("hexToHsl / hslToHex", () => {
  it("round-trips without drifting", () => {
    // #D35400 came back as #D15400 through the old rounded HSL.
    [
      "#D35400",
      "#16A085",
      "#113979",
      "#FAF6ED",
      "#000000",
      "#FFFFFF",
      "#7F7F7F",
      "#0D4F9C",
    ].forEach((hex) => {
      const { h, s, l } = hexToHsl(hex);
      expect(hslToHex(h, s, l)).toBe(hex);
    });
  });

  it("round-trips every colour on a coarse grid", () => {
    for (let r = 0; r <= 255; r += 17) {
      for (let g = 0; g <= 255; g += 17) {
        for (let b = 0; b <= 255; b += 17) {
          const hex = normalizeHex(`rgb(${r}, ${g}, ${b})`);
          const { h, s, l } = hexToHsl(hex);
          expect(hslToHex(h, s, l)).toBe(hex);
        }
      }
    }
  });

  it("gives the primaries at their hues", () => {
    expect(hslToHex(0, 100, 50)).toBe("#FF0000");
    expect(hslToHex(120, 100, 50)).toBe("#00FF00");
    expect(hslToHex(240, 100, 50)).toBe("#0000FF");
    expect(hslToHex(360, 100, 50)).toBe("#FF0000");
    expect(hexToHsl("#00FF00")).toEqual({ h: 120, s: 100, l: 50 });
  });

  it("returns null for an unparseable colour", () => {
    expect(hexToHsl("nope")).toBeNull();
  });
});
