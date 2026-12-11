import { hexToHsl, hslToHex } from "@theme/colorUtils";
import { neutral } from "@theme/palette";
import { dark as darkColors, light as lightColors } from "@theme/semanticColors";
import { AA_CONTRAST, contrastRatio } from "./contrast";
import {
  buildCustomReaderTheme,
  CUSTOM_THEME_ID,
  gradientColors,
  joinAccountTheme,
  minContrast,
  pickInk,
  sameThemeDefinition,
  sanitizeCustomTheme,
  THEME_FONT_SIZES,
  themeGrounds,
  unsavedAppliedTheme,
  VERSE_ALIGNMENTS,
} from "./customTheme";

const base = {
  backgroundType: "solid",
  backgroundColor: "#131416",
  gradientStops: ["#113979", "#071731"],
  gradientDirectionKey: "vertical",
  translationColor: "#CED2D9",
  transliterationColor: "#67A2E4",
  vishraamLongColor: "#F3B13F",
  vishraamShortColor: "#6ECF96",
};

describe("sanitizeCustomTheme", () => {
  it("rejects what cannot describe a theme", () => {
    expect(sanitizeCustomTheme(null)).toBeNull();
    expect(sanitizeCustomTheme("custom")).toBeNull();
    expect(sanitizeCustomTheme({ backgroundColor: "blue" })).toBeNull();
  });

  it("keeps only known fields and upper-cases colours", () => {
    const def = sanitizeCustomTheme({ ...base, backgroundColor: "#abcdef", updatedAt: 5 });
    expect(def.backgroundColor).toBe("#ABCDEF");
    expect(def).not.toHaveProperty("updatedAt");
  });

  it("keeps one of the app's font sizes, and none for anything else", () => {
    THEME_FONT_SIZES.forEach((size) =>
      expect(sanitizeCustomTheme({ ...base, fontSize: size }).fontSize).toBe(size)
    );
    ["HUGE", 18, "", undefined].forEach((size) =>
      expect(sanitizeCustomTheme({ ...base, fontSize: size }).fontSize).toBeNull()
    );
  });

  it("keeps a known verse alignment, and the Reader's own for anything else", () => {
    VERSE_ALIGNMENTS.forEach((align) =>
      expect(sanitizeCustomTheme({ ...base, verseAlign: align }).verseAlign).toBe(align)
    );
    ["left", "middle", 1, undefined].forEach((align) =>
      expect(sanitizeCustomTheme({ ...base, verseAlign: align }).verseAlign).toBeNull()
    );
  });

  it("tells apart two themes that differ only in size or alignment", () => {
    const a = sanitizeCustomTheme(base);
    expect(sameThemeDefinition(a, { ...a, fontSize: "LARGE" })).toBe(false);
    expect(sameThemeDefinition(a, { ...a, verseAlign: "center" })).toBe(false);
  });

  it("gives the Reader the alignment, and nothing for its own", () => {
    expect(buildCustomReaderTheme({ ...base, verseAlign: "justify" }).typography.verseAlign).toBe(
      "justify"
    );
    expect(buildCustomReaderTheme(base).typography.verseAlign).toBeNull();
  });

  it("falls back to solid when a gradient has no usable stops", () => {
    const def = sanitizeCustomTheme({ ...base, backgroundType: "gradient", gradientStops: ["x"] });
    expect(def.backgroundType).toBe("solid");
    expect(def.gradientStops).toBeNull();
  });

  it("clamps the image opacity and defaults a bad direction", () => {
    const def = sanitizeCustomTheme({
      ...base,
      backgroundImageOpacity: 5,
      gradientDirectionKey: "x",
    });
    expect(def.backgroundImageOpacity).toBe(0.7);
    expect(def.gradientDirectionKey).toBe("vertical");
  });

  it("keeps an image only as a stored file name", () => {
    expect(sanitizeCustomTheme({ ...base, backgroundImage: "bg-1.jpg" }).backgroundImage).toBe(
      "bg-1.jpg"
    );
    expect(
      sanitizeCustomTheme({ ...base, backgroundImage: "/data/user/0/x/bg.jpg" }).backgroundImage
    ).toBeNull();
    expect(
      sanitizeCustomTheme({ ...base, backgroundImage: "https://example.com/a.jpg" }).backgroundImage
    ).toBeNull();
  });

  it("keeps a legacy base64 image only when asked to (rehydrate)", () => {
    const legacy = { ...base, backgroundImage: "data:image/jpeg;base64,AAAA" };
    expect(sanitizeCustomTheme(legacy).backgroundImage).toBeNull();
    expect(sanitizeCustomTheme(legacy, { allowLegacyImage: true }).backgroundImage).toBe(
      legacy.backgroundImage
    );
  });

  it("trims and caps a name, and nulls an empty one", () => {
    expect(sanitizeCustomTheme({ ...base, name: "  Night   theme " }).name).toBe("Night theme");
    expect(sanitizeCustomTheme({ ...base, name: "x".repeat(50) }).name).toHaveLength(30);
    expect(sanitizeCustomTheme({ ...base, name: "   " }).name).toBeNull();
  });
});

describe("joinAccountTheme", () => {
  const photo = { ...base, id: "custom_1", name: "Mine", backgroundType: "image" };

  it("keeps a photo still waiting on this phone when the account's copy names no picture", () => {
    const waiting = { ...photo, backgroundImage: "bg-1.jpg", backgroundImageId: null };
    const fromAccount = {
      ...photo,
      name: "Renamed",
      backgroundImage: null,
      backgroundImageId: null,
    };
    expect(joinAccountTheme(fromAccount, waiting)).toMatchObject({
      name: "Renamed",
      backgroundImage: "bg-1.jpg",
      backgroundImageId: null,
    });
  });

  it("takes the account's picture when it names one: its own photo, or a preset", () => {
    const waiting = { ...photo, backgroundImage: "bg-1.jpg", backgroundImageId: null };
    expect(
      joinAccountTheme({ ...photo, backgroundImage: null, backgroundImageId: "img-2" }, waiting)
    ).toMatchObject({ backgroundImage: null, backgroundImageId: "img-2" });
    expect(
      joinAccountTheme({ ...photo, backgroundImage: null, backgroundPresetId: "dawn" }, waiting)
    ).toMatchObject({ backgroundImage: null, backgroundPresetId: "dawn" });
  });

  it("takes the account's copy when it is no longer a picture theme", () => {
    const waiting = { ...photo, backgroundImage: "bg-1.jpg", backgroundImageId: null };
    const solid = { ...photo, backgroundType: "solid", backgroundImage: null };
    expect(joinAccountTheme(solid, waiting).backgroundImage).toBeNull();
  });

  it("pairs an uploaded photo as before: the account's id, this phone's file", () => {
    const uploaded = { ...photo, backgroundImage: "bg-1.jpg", backgroundImageId: "img-1" };
    expect(
      joinAccountTheme({ ...photo, backgroundImage: null, backgroundImageId: "img-1" }, uploaded)
    ).toMatchObject({ backgroundImage: "bg-1.jpg", backgroundImageId: "img-1" });
  });
});

describe("sameThemeDefinition", () => {
  it("compares the look and ignores identity", () => {
    const a = sanitizeCustomTheme({ ...base, id: "a", name: "A" });
    const b = sanitizeCustomTheme({ ...base, id: "b", name: "B" });
    expect(sameThemeDefinition(a, b)).toBe(true);
    expect(sameThemeDefinition(a, { ...b, translationColor: "#000000" })).toBe(false);
    expect(sameThemeDefinition(a, null)).toBe(false);
  });

  it("ignores what the background type does not use", () => {
    // A solid theme keeps its last gradient only so switching back restores
    // it; two solid themes with different spare gradients look the same.
    const a = sanitizeCustomTheme({ ...base, gradientStops: null });
    const b = sanitizeCustomTheme({ ...base, gradientStops: ["#000000", "#FFFFFF"] });
    expect(sameThemeDefinition(a, b)).toBe(true);
    expect(
      sameThemeDefinition(
        { ...a, backgroundType: "gradient" },
        { ...b, backgroundType: "gradient" }
      )
    ).toBe(false);
  });
});

describe("themeGrounds", () => {
  it("uses every colour along a gradient for the app and the page", () => {
    const def = sanitizeCustomTheme({ ...base, backgroundType: "gradient" });
    const { chrome, reader } = themeGrounds(def);
    expect(reader).toBe(chrome);
    expect(chrome[0]).toBe("#113979");
    expect(chrome[chrome.length - 1]).toBe("#071731");
    expect(chrome).toHaveLength(33);
  });

  it("finds where a two-hue gradient is darkest, between its ends", () => {
    // sRGB blending of #FF0000 and #00A0FF dips near 42%: black text clears
    // 5:1 at both ends and only 3.3:1 there.
    const colors = gradientColors(["#FF0000", "#00A0FF"]);
    expect(minContrast("#000000", ["#FF0000", "#00A0FF"])).toBeGreaterThan(5);
    expect(minContrast("#000000", colors)).toBeLessThan(3.4);
    expect(colors[16]).toBe(
      `#${[128, 80, 128].map((v) => v.toString(16).padStart(2, "0")).join("")}`
    );
  });

  it("bounds an image by the darkest and lightest it can make the page", () => {
    const def = sanitizeCustomTheme({
      ...base,
      backgroundType: "image",
      backgroundImage: "bg-1.jpg",
      backgroundImageOpacity: 0.5,
    });
    const { chrome, reader } = themeGrounds(def);
    expect(chrome).toEqual(["#131416"]);
    expect(reader).toEqual(["#0a0a0b", "#898a8b"]);
  });

  it("is just the colour for a solid ground, and for an image type with no image", () => {
    const def = sanitizeCustomTheme({ ...base, backgroundType: "image" });
    expect(themeGrounds(def).reader).toEqual(["#131416"]);
  });
});

describe("pickInk", () => {
  it("uses the app's own body text when it clears AA", () => {
    expect(pickInk(["#FFFFFF"]).ink).toBe(lightColors.textPrimary);
    expect(pickInk(["#131416"]).ink).toBe(darkColors.textPrimary);
  });

  it("puts dark ink on pure yellow, which an HSL lightness test got wrong", () => {
    const { ink, mode } = pickInk(["#FFFF00"]);
    expect(mode).toBe("light");
    expect(contrastRatio(ink, "#FFFF00")).toBeGreaterThan(10);
  });

  it("falls back to pure black or white on a mid tone", () => {
    const { ink } = pickInk(["#777777"]);
    expect(ink).toBe(neutral[1000]);
    expect(contrastRatio(ink, "#777777")).toBeGreaterThanOrEqual(AA_CONTRAST);
  });

  it("clears AA on every single colour", () => {
    // Every colour has at least 4.58:1 against black or white, so a solid
    // background can never leave the Gurbani unreadable.
    for (let r = 0; r <= 255; r += 51) {
      for (let g = 0; g <= 255; g += 51) {
        for (let b = 0; b <= 255; b += 51) {
          const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
          expect(minContrast(pickInk([hex]).ink, [hex])).toBeGreaterThanOrEqual(AA_CONTRAST);
        }
      }
    }
  });
});

describe("buildCustomReaderTheme", () => {
  it("returns null for an unusable definition", () => {
    expect(buildCustomReaderTheme(null)).toBeNull();
    expect(buildCustomReaderTheme({ backgroundColor: "nope" })).toBeNull();
  });

  it("builds a custom record with the user's colours and font", () => {
    const record = buildCustomReaderTheme({ ...base, fontFamily: "AnmolLipiSG", name: "Night" });
    expect(record.id).toBe(CUSTOM_THEME_ID);
    expect(record.isCustom).toBe(true);
    expect(record.base).toBe("dark");
    expect(record.background.color).toBe("#131416");
    expect(record.text.translation.color).toBe(base.translationColor);
    expect(record.text.transliteration.color).toBe(base.transliterationColor);
    expect(record.vishraam.main).toBe(base.vishraamLongColor);
    expect(record.vishraam.yamki).toBe(base.vishraamShortColor);
    expect(record.typography.preferredFontFace).toBe("AnmolLipiSG");
    expect(record.names).toEqual({ en: "Night" });
  });

  it("never carries a font size of its own", () => {
    const record = buildCustomReaderTheme({ ...base, fontSize: "EXTRA_LARGE" });
    expect(record).not.toHaveProperty("customFontSize");
    // The base theme's neutral scale: the app's Font Size setting decides size.
    expect(record.typography.fontScale).toBe(1);
  });

  it("picks a light base and readable ink for a yellow page", () => {
    const record = buildCustomReaderTheme({ ...base, backgroundColor: "#FFFF00" });
    expect(record.base).toBe("light");
    expect(contrastRatio(record.text.gurbani.color, "#FFFF00")).toBeGreaterThanOrEqual(AA_CONTRAST);
    expect(contrastRatio(record.app.textSecondary, "#FFFF00")).toBeGreaterThanOrEqual(AA_CONTRAST);
  });

  it("describes a gradient for both the app and the Reader's CSS", () => {
    const record = buildCustomReaderTheme({
      ...base,
      backgroundType: "gradient",
      gradientDirectionKey: "diagonal",
    });
    expect(record.customGradient).toEqual({
      stops: base.gradientStops,
      start: { x: 0, y: 0 },
      end: { x: 1, y: 1 },
    });
    expect(record.background.gradientCss).toBe("linear-gradient(135deg, #113979, #071731)");
  });

  it("points an image at its file and tells the Reader its name", () => {
    const record = buildCustomReaderTheme({
      ...base,
      backgroundType: "image",
      backgroundImage: "bg-7.png",
      backgroundImageOpacity: 0.3,
    });
    expect(record.background.image).toBe("file:///test/documents/theme-backgrounds/bg-7.png");
    expect(record.background.imageOpacity).toBe(0.3);
    expect(record.customImage).toEqual({ name: "bg-7.png", opacity: 0.3 });
    expect(record.customGradient).toBeNull();
  });

  it("still draws a legacy base64 image inline until it is migrated", () => {
    const dataUri = "data:image/jpeg;base64,AAAA";
    const record = buildCustomReaderTheme({
      ...base,
      backgroundType: "image",
      backgroundImage: dataUri,
    });
    expect(record.background.image).toBe(dataUri);
    expect(record.customImage).toBeNull();
  });

  it("derives readable text colours when none are given", () => {
    const record = buildCustomReaderTheme({
      backgroundColor: "#FAF6ED",
      backgroundType: "solid",
    });
    const ground = ["#FAF6ED"];
    expect(minContrast(record.text.translation.color, ground)).toBeGreaterThanOrEqual(AA_CONTRAST);
    expect(minContrast(record.text.transliteration.color, ground)).toBeGreaterThanOrEqual(
      AA_CONTRAST
    );
  });
});

describe("the accent", () => {
  // The same backgrounds the user complained about: a wine red, and its
  // neighbours round the colour wheel, light and dark.
  const solid = (backgroundColor) => ({ backgroundType: "solid", backgroundColor });
  const hueOf = (hex) => hexToHsl(hex).h;
  const hueDistance = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
  const grounds = (record, def) => {
    const g = themeGrounds(def);
    return [...g.reader, ...g.chrome];
  };

  it("follows a coloured background's hue when none is picked", () => {
    const wine = solid("#5A1426");
    const record = buildCustomReaderTheme(wine);
    expect(hueDistance(hueOf(record.app.accent), hueOf("#5A1426"))).toBeLessThan(15);
    // …and so does everything the accent paints across the app.
    ["headerFg", "link", "controlAccent", "textBrand"].forEach((role) =>
      expect(record.app[role]).toBe(record.app.accent)
    );
    expect(record.text.gurbaniHeading.color).toBe(record.app.accent);
  });

  it("is readable on every ground, whatever the background", () => {
    for (let h = 0; h < 360; h += 30) {
      [12, 35, 60, 88].forEach((l) => {
        const def = solid(hslToHex(h, 70, l));
        const record = buildCustomReaderTheme(def);
        expect(minContrast(record.app.accent, grounds(record, def))).toBeGreaterThanOrEqual(
          AA_CONTRAST
        );
      });
    }
  });

  it("keeps the app's own accent hue on a background with no colour to lend", () => {
    [neutral[0], neutral[1000], "#808080", "#131416"].forEach((bg) => {
      const record = buildCustomReaderTheme(solid(bg));
      const mode = record.base === "dark" ? darkColors : lightColors;
      expect(hueDistance(hueOf(record.app.accent), hueOf(mode.textBrand))).toBeLessThan(15);
    });
  });

  it("uses a picked accent exactly, and keeps it through sanitising", () => {
    const def = { ...solid("#5A1426"), accentColor: "#f0c040" };
    expect(sanitizeCustomTheme(def).accentColor).toBe("#F0C040");
    expect(buildCustomReaderTheme(def).app.accent).toBe("#F0C040");
  });

  it("follows the middle of a gradient", () => {
    const def = {
      backgroundType: "gradient",
      backgroundColor: "#000000",
      gradientStops: ["#0B3D20", "#145A32"],
    };
    expect(
      hueDistance(hueOf(buildCustomReaderTheme(def).app.accent), hueOf("#145A32"))
    ).toBeLessThan(15);
  });

  it("leaves an automatic transliteration as it was when the accent is chosen", () => {
    const before = buildCustomReaderTheme(solid("#F4ECDC"));
    const after = buildCustomReaderTheme({ ...solid("#F4ECDC"), accentColor: "#8B1A1A" });
    expect(after.text.transliteration.color).toBe(before.text.transliteration.color);
  });

  it("gives an automatic transliteration the brand colour Light and Dark use", () => {
    const record = buildCustomReaderTheme(solid("#FFFFFF"));
    expect(record.text.transliteration.color.toLowerCase()).toBe(
      lightColors.textBrand.toLowerCase()
    );
  });

  it("counts toward how the theme looks", () => {
    expect(
      sameThemeDefinition(solid("#5A1426"), { ...solid("#5A1426"), accentColor: "#F0C040" })
    ).toBe(false);
  });
});

describe("automatic pause colours", () => {
  it("keep their orange and green, and read as text on any background", () => {
    for (let h = 0; h < 360; h += 45) {
      [10, 50, 92].forEach((l) => {
        const def = { backgroundType: "solid", backgroundColor: hslToHex(h, 60, l) };
        const record = buildCustomReaderTheme(def);
        const { reader } = themeGrounds(def);
        [record.vishraam.main, record.vishraam.yamki].forEach((color) =>
          expect(minContrast(color, reader)).toBeGreaterThanOrEqual(AA_CONTRAST)
        );
      });
    }
    const onWhite = buildCustomReaderTheme({ backgroundType: "solid", backgroundColor: "#FFFFFF" });
    expect(hexToHsl(onWhite.vishraam.main).h).toBeGreaterThan(10);
    expect(hexToHsl(onWhite.vishraam.main).h).toBeLessThan(40);
    expect(hexToHsl(onWhite.vishraam.yamki).h).toBeGreaterThan(140);
    expect(hexToHsl(onWhite.vishraam.yamki).h).toBeLessThan(190);
  });
});

describe("unsavedAppliedTheme", () => {
  const night = { ...base, id: "custom_1", name: "Night" };

  it("is null for nothing applied, or a theme already saved", () => {
    expect(unsavedAppliedTheme(null, [], "Custom")).toBeNull();
    expect(unsavedAppliedTheme(night, [night], "Custom")).toBeNull();
  });

  it("names and ids a theme that was applied without being saved", () => {
    const filed = unsavedAppliedTheme({ ...base, id: null, name: null }, [night], "Custom");
    expect(filed.name).toBe("Custom");
    expect(filed.id).toMatch(/^custom_\d+$/);
    expect(filed.id).not.toBe("custom_1");
  });

  it("keeps the id and name of one that arrived from another device", () => {
    expect(unsavedAppliedTheme({ ...night, id: "custom_9" }, [night], "Custom")).toMatchObject({
      id: "custom_9",
      name: "Night",
    });
  });

  it("waits while the image is still inline, for the migration to move it", () => {
    const legacy = { ...base, backgroundType: "image", backgroundImage: "data:image/png;base64,A" };
    expect(unsavedAppliedTheme(legacy, [], "Custom")).toBeNull();
  });
});
