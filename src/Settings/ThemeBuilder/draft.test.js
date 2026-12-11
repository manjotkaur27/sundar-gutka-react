import { dark as darkColors, light as lightColors } from "@theme/semanticColors";
import { defaultDraft, definitionFromDraft, draftFromTheme, newThemeId } from "./draft";

describe("defaultDraft", () => {
  it("starts from the plain appearance the user is in, every other colour automatic", () => {
    const light = defaultDraft(lightColors, "GurbaniAkharTrue");
    expect(light).toMatchObject({
      fontFamily: "GurbaniAkharTrue",
      backgroundType: "solid",
      backgroundColor: lightColors.background.toUpperCase(),
      accentColor: null,
      translationColor: null,
      transliterationColor: null,
      vishraamLongColor: null,
      vishraamShortColor: null,
      backgroundImage: null,
    });
    expect(defaultDraft(darkColors, "x").backgroundColor).toBe(darkColors.background.toUpperCase());
  });

  it("starts at the app's Font Size, with verses lined up as the Reader lines them", () => {
    const draft = defaultDraft(lightColors, "GurbaniAkharTrue", "LARGE");
    expect(draft).toMatchObject({ fontSize: "LARGE", verseAlign: null });
    expect(definitionFromDraft(draft)).toMatchObject({ fontSize: "LARGE", verseAlign: null });
  });

  it("holds only #RRGGBB colours, which the definition accepts", () => {
    const draft = defaultDraft(darkColors, "GurbaniAkharTrue");
    expect(definitionFromDraft(draft)).not.toBeNull();
    expect(draft.gradientStops).toHaveLength(2);
    draft.gradientStops.forEach((stop) => expect(stop).toMatch(/^#[0-9A-F]{6}$/));
  });
});

describe("draftFromTheme", () => {
  const base = defaultDraft(lightColors, "GurbaniAkharTrue");

  it("loads every field the theme has", () => {
    const draft = draftFromTheme(
      {
        id: "a",
        name: "A",
        backgroundType: "gradient",
        backgroundColor: "#000000",
        gradientStops: ["#111111", "#222222"],
        gradientDirectionKey: "horizontal",
        translationColor: "#ABCDEF",
        fontFamily: "AnmolLipiSG",
      },
      base
    );
    expect(draft).toMatchObject({
      backgroundType: "gradient",
      backgroundColor: "#000000",
      gradientStops: ["#111111", "#222222"],
      gradientDirectionKey: "horizontal",
      translationColor: "#ABCDEF",
      fontFamily: "AnmolLipiSG",
    });
    expect(draft).not.toHaveProperty("id");
    expect(draft).not.toHaveProperty("name");
  });

  it("fills what the theme lacks from the base", () => {
    const draft = draftFromTheme({ backgroundColor: "#000000" }, base);
    expect(draft.gradientStops).toEqual(base.gradientStops);
    expect(draft.gradientDirectionKey).toBe(base.gradientDirectionKey);
  });

  it("keeps an automatic colour automatic, even over a base that picked one", () => {
    const picked = { ...base, accentColor: "#123456", translationColor: "#ABCDEF" };
    const draft = draftFromTheme({ backgroundColor: "#000000", accentColor: null }, picked);
    expect(draft.accentColor).toBeNull();
    expect(draft.translationColor).toBeNull();
  });

  it("loads a theme's size and alignment", () => {
    const draft = draftFromTheme(
      { backgroundColor: "#000000", fontSize: "EXTRA_LARGE", verseAlign: "right" },
      { ...base, fontSize: "SMALL" }
    );
    expect(draft).toMatchObject({ fontSize: "EXTRA_LARGE", verseAlign: "right" });
  });

  // Opening it is then no change: the size step shows the app's own until a
  // size is chosen.
  it("keeps no size for a theme saved before it carried one", () => {
    const draft = draftFromTheme({ backgroundColor: "#000000" }, { ...base, fontSize: "SMALL" });
    expect(draft.fontSize).toBeNull();
    expect(draft.verseAlign).toBeNull();
  });

  it("loads a picked accent", () => {
    expect(
      draftFromTheme({ backgroundColor: "#000000", accentColor: "#c23b54" }, base)
    ).toMatchObject({ accentColor: "#C23B54" });
  });

  it("falls back to the base for something that is not a theme", () => {
    expect(draftFromTheme({ nope: 1 }, base)).toBe(base);
  });

  // A preset theme loaded and applied used to lose its preset and keep the
  // preset's file — which then read as the user's own photo, and was uploaded
  // to the account as one.
  describe("a curated picture", () => {
    const presetTheme = {
      id: "custom_1",
      name: "Lotus",
      backgroundType: "image",
      backgroundColor: "#131416",
      backgroundPresetId: "lotus",
      backgroundImage: "preset-lotus-78c60bc58dd3.jpg",
      backgroundImageOpacity: 0.3,
    };

    it("is loaded with its preset", () => {
      expect(draftFromTheme(presetTheme, base)).toMatchObject({
        backgroundPresetId: "lotus",
        backgroundImage: "preset-lotus-78c60bc58dd3.jpg",
        backgroundImageId: null,
      });
    });

    it("comes back out of the builder as the same preset theme, not a photo", () => {
      const out = definitionFromDraft(draftFromTheme(presetTheme, base), {
        id: presetTheme.id,
        name: presetTheme.name,
      });
      expect(out).toMatchObject({
        backgroundPresetId: "lotus",
        backgroundImageId: null,
        backgroundImageOpacity: 0.3,
      });
    });

    it("does not stay on the draft when a theme without one is loaded after it", () => {
      const onPreset = draftFromTheme(presetTheme, base);
      expect(draftFromTheme({ backgroundColor: "#000000" }, base).backgroundPresetId).toBeNull();
      expect(onPreset.backgroundPresetId).toBe("lotus");
    });
  });
});

describe("definitionFromDraft", () => {
  it("adds an identity when given one", () => {
    const base = defaultDraft(lightColors, "GurbaniAkharTrue");
    expect(definitionFromDraft(base)).toMatchObject({ id: null, name: null });
    expect(definitionFromDraft(base, { id: "custom_1", name: "Mine" })).toMatchObject({
      id: "custom_1",
      name: "Mine",
    });
  });
});

describe("newThemeId", () => {
  it("is time-based and steps past an id already taken", () => {
    expect(newThemeId([], 1000)).toBe("custom_1000");
    expect(newThemeId([{ id: "custom_1000" }, { id: "custom_1001" }], 1000)).toBe("custom_1002");
  });
});
