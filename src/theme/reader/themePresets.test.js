/* eslint-env jest */
import { mix } from "@theme/colorUtils";
import { neutral } from "@theme/palette";
import { remoteThemeRows } from "./__fixtures__/remoteThemes";
import { AA_CONTRAST, contrastRatio } from "./contrast";
import { buildCustomReaderTheme } from "./customTheme";
import { DEFAULT_PICTURE_LAYOUT } from "./pictureLayout";
import { mergeThemeRegistry } from "./registry";
import {
  MAX_THEME_BACKGROUNDS_BYTES,
  planPresetFiles,
  presetFileName,
  presetName,
  presetsInUse,
  readableKeepingHue,
  safePictureOpacity,
  sanitizePresets,
  sameThemeBackground,
  sanitizeThemeBackgrounds,
  storedThemeBackground,
  themeBackgroundEntry,
  withChosenBackground,
  withThemeBackground,
} from "./themePresets";

const preset = (id, over = {}) => ({
  id,
  names: { en: `${id} en`, pa: `${id} pa` },
  opacity: 0.3,
  version: "0123456789ab",
  ...over,
});

describe("the catalog", () => {
  it("keeps only presets this build can use", () => {
    expect(
      sanitizePresets([
        preset("ok"),
        preset("Bad_ID"),
        preset("no-version", { version: "x" }),
        preset("no-english", { names: { pa: "ਸਿਰਫ਼" } }),
        preset("strong", { opacity: 0.95 }),
        null,
      ]).map((p) => [p.id, p.opacity])
    ).toEqual([
      ["ok", 0.3],
      ["strong", 0.7],
    ]);
    expect(sanitizePresets("nonsense")).toEqual([]);
  });

  it("names a preset in the app's language, English where it has none", () => {
    const p = preset("dawn");
    expect(presetName(p, "pa")).toBe("dawn pa");
    expect(presetName(p, "en-US")).toBe("dawn en");
    expect(presetName(p, "fr")).toBe("dawn en");
  });

  it("names the file after the version, so a replaced picture is a new file", () => {
    expect(presetFileName("dawn", "0123456789ab")).toBe("preset-dawn-0123456789ab.jpg");
    expect(presetFileName("dawn", "ba9876543210")).not.toBe(presetFileName("dawn", "0123456789ab"));
  });
});

describe("the picture-per-theme setting", () => {
  it("holds a valid preset id for any theme id, and nothing for a theme with none", () => {
    expect(
      sanitizeThemeBackgrounds({
        light: "dawn",
        dark: "NOT OK",
        "sepia-night": "dusk",
        puratan: null,
        "Bad Id": "dawn",
      })
    ).toEqual({ light: "dawn", "sepia-night": "dusk" });
  });

  it("is empty for anything that is not a map", () => {
    [null, undefined, "dawn", ["dawn"], 3].forEach((raw) =>
      expect(sanitizeThemeBackgrounds(raw)).toEqual({})
    );
  });

  // A Theme Builder theme carries its own preset in its definition.
  it("never holds the custom theme", () => {
    expect(sanitizeThemeBackgrounds({ custom: "dawn", light: "dawn" })).toEqual({ light: "dawn" });
  });

  // One synced value: over the server's 8 KB the whole settings sync is refused.
  it("is capped, keeping the earliest entries, and stays under the server's 8 KB", () => {
    const cropped = {
      portrait: { fit: "fill", x: 0.123, y: 0.987, zoom: 3.25 },
      landscape: { fit: "fit", x: 0.111, y: 0.999, zoom: 1 },
    };
    const raw = {};
    for (let i = 0; i < 200; i += 1) {
      raw[`t${String(i).padStart(3, "0")}${"x".repeat(28)}`] = {
        preset: `p${"y".repeat(35)}`,
        layout: cropped,
      };
    }
    const value = sanitizeThemeBackgrounds(raw);
    const keys = Object.keys(value);
    expect(keys.length).toBeGreaterThan(10);
    expect(keys.length).toBeLessThan(200);
    expect(keys).toEqual(Object.keys(raw).slice(0, keys.length));
    expect(keys[0]).toHaveLength(32);
    expect(JSON.stringify(value).length).toBeLessThanOrEqual(MAX_THEME_BACKGROUNDS_BYTES);
    expect(MAX_THEME_BACKGROUNDS_BYTES).toBeLessThan(8 * 1024);
  });

  it("keeps a hundred uncropped pictures, as before crops existed", () => {
    const raw = {};
    for (let i = 0; i < 100; i += 1) {
      raw[`t${String(i).padStart(3, "0")}${"x".repeat(28)}`] = `p${"y".repeat(35)}`;
    }
    expect(Object.keys(sanitizeThemeBackgrounds(raw))).toHaveLength(100);
  });
});

describe("one theme's picture and its crop", () => {
  const cropped = {
    portrait: { fit: "fill", x: 0.25, y: 0, zoom: 2 },
    landscape: DEFAULT_PICTURE_LAYOUT.landscape,
  };

  it("reads a bare preset id, as every entry was stored before, as filling from the centre", () => {
    expect(themeBackgroundEntry("dawn")).toEqual({
      preset: "dawn",
      layout: DEFAULT_PICTURE_LAYOUT,
    });
  });

  it("reads a cropped entry, and refuses one that names no valid picture", () => {
    expect(themeBackgroundEntry({ preset: "dawn", layout: cropped })).toEqual({
      preset: "dawn",
      layout: cropped,
    });
    expect(themeBackgroundEntry({ preset: "Not Valid", layout: cropped })).toBeNull();
    expect(themeBackgroundEntry({ layout: cropped })).toBeNull();
    expect(themeBackgroundEntry(7)).toBeNull();
    expect(themeBackgroundEntry(null)).toBeNull();
  });

  it("stores an uncropped choice as the id alone, so the setting stays as it was", () => {
    expect(storedThemeBackground({ preset: "dawn", layout: DEFAULT_PICTURE_LAYOUT })).toBe("dawn");
    expect(storedThemeBackground({ preset: "dawn" })).toBe("dawn");
    expect(storedThemeBackground({ preset: "dawn", layout: cropped })).toEqual({
      preset: "dawn",
      layout: cropped,
    });
  });

  it("cleans a crop arriving from another device", () => {
    const value = sanitizeThemeBackgrounds({
      light: {
        preset: "dawn",
        layout: { portrait: { fit: "stretch", x: 9, y: -1, zoom: 99 }, landscape: "junk" },
      },
    });
    expect(value.light.layout).toEqual({
      portrait: { fit: "fill", x: 1, y: 0, zoom: 4 },
      landscape: DEFAULT_PICTURE_LAYOUT.landscape,
    });
  });

  it("compares choices by what they show, whichever form they are in", () => {
    expect(sameThemeBackground("dawn", { preset: "dawn", layout: DEFAULT_PICTURE_LAYOUT })).toBe(
      true
    );
    expect(sameThemeBackground("dawn", { preset: "dawn", layout: cropped })).toBe(false);
    expect(sameThemeBackground("dawn", "dusk")).toBe(false);
    expect(sameThemeBackground(null, null)).toBe(true);
    expect(sameThemeBackground(null, "dawn")).toBe(false);
  });

  it("is drawn with its crop on the theme it is behind", () => {
    const presets = [preset("dawn")];
    const record = mergeThemeRegistry({ themes: [] }).byId.light;
    const drawn = withChosenBackground(record, {
      backgrounds: { light: { preset: "dawn", layout: cropped } },
      presets,
      files: { dawn: "preset-dawn-0123456789ab.jpg" },
    });
    expect(drawn.background.imagePlacement).toEqual(cropped);
    const plain = withChosenBackground(record, {
      backgrounds: { light: "dawn" },
      presets,
      files: { dawn: "preset-dawn-0123456789ab.jpg" },
    });
    expect(plain.background.imagePlacement).toEqual(DEFAULT_PICTURE_LAYOUT);
  });
});

describe("which presets this phone needs", () => {
  it("is every preset on a theme or behind one of ours, once", () => {
    expect(
      presetsInUse({
        savedCustomThemes: [{ backgroundPresetId: "a" }, { backgroundPresetId: null }],
        customThemeConfig: { backgroundPresetId: "b" },
        themeBackgrounds: {
          light: "a",
          dark: "c",
          puratan: { preset: "d", layout: DEFAULT_PICTURE_LAYOUT },
          gone: "e",
        },
      })
    ).toEqual(["a", "b", "c", "d", "e"]);
  });

  it("is nothing with no themes and no setting", () => {
    expect(presetsInUse({})).toEqual([]);
  });
});

describe("planPresetFiles — the reconcile, as for downloaded audio", () => {
  const catalog = [preset("a"), preset("b", { version: "bbbbbbbbbbbb" })];

  it("fetches a preset in use that this phone has no file for", () => {
    expect(planPresetFiles({ inUse: ["a"], catalog, files: {} })).toEqual({
      download: [{ id: "a", file: presetFileName("a", "0123456789ab") }],
      withdraw: [],
    });
  });

  it("fetches the new file when the picture was replaced (version moved)", () => {
    const plan = planPresetFiles({
      inUse: ["b"],
      catalog,
      files: { b: presetFileName("b", "000000000000") },
    });
    expect(plan.download).toEqual([{ id: "b", file: presetFileName("b", "bbbbbbbbbbbb") }]);
  });

  it("does nothing for a file that is already the current version", () => {
    expect(
      planPresetFiles({ inUse: ["a"], catalog, files: { a: presetFileName("a", "0123456789ab") } })
    ).toEqual({ download: [], withdraw: [] });
  });

  it("withdraws a preset the catalog no longer lists", () => {
    expect(
      planPresetFiles({ inUse: ["gone"], catalog, files: { gone: "preset-gone-x.jpg" } })
    ).toEqual({ download: [], withdraw: ["gone"] });
  });
});

describe("how strongly a picture is drawn", () => {
  it("keeps the strength asked for when the text can carry it", () => {
    expect(safePictureOpacity("#FFFFFF", ["#000000"], 0.1)).toBe(0.1);
  });

  it("draws fainter where the text could not carry the strength asked for", () => {
    const o = safePictureOpacity("#FFFFFF", ["#595959"], 0.7);
    expect(o).toBeLessThan(0.7);
    const worst = Math.min(
      contrastRatio("#595959", mix("#FFFFFF", neutral[1000], o)),
      contrastRatio("#595959", mix("#FFFFFF", neutral[0], o))
    );
    expect(worst).toBeGreaterThanOrEqual(AA_CONTRAST);
  });
});

describe("a picture behind one of our themes", () => {
  // Light and Dark, every theme the backend fixtures serve, and a backend
  // theme with a gradient of its own.
  const gradientRow = {
    ...remoteThemeRows[0],
    id: "gradient-test",
    record: {
      ...remoteThemeRows[0].record,
      background: { gradientCss: "linear-gradient(180deg, #102030, #405060)" },
    },
  };
  const { byId } = mergeThemeRegistry({ themes: [...remoteThemeRows, gradientRow] });
  const ids = ["light", "dark", ...remoteThemeRows.map((r) => r.id), "gradient-test"];
  const p = preset("dawn", { opacity: 0.3 });
  const file = "preset-dawn-0123456789ab.jpg";
  const inksOf = (r) =>
    [
      r.text.gurbani.color,
      r.text.gurbaniHeading.color,
      r.text.translation.color,
      r.text.transliteration.color,
      r.vishraam.main,
      r.vishraam.yamki,
    ].filter(Boolean);

  it.each(ids)("is actually visible behind %s", (id) => {
    const record = withThemeBackground(byId[id], p, file);
    expect(record.background.imageOpacity).toBeGreaterThanOrEqual(0.2);
    expect(record.background.image).toMatch(/theme-backgrounds\/preset-dawn-0123456789ab\.jpg$/);
    expect(record.background).toMatchObject({ imageRepeat: "no-repeat", imageSize: "cover" });
    expect(record.customImage).toEqual({ name: file, opacity: record.background.imageOpacity });
  });

  it.each(ids)("keeps every line of %s text at AA over any picture", (id) => {
    const record = withThemeBackground(byId[id], p, file);
    const ground = record.background.color;
    const o = record.background.imageOpacity;
    const grounds = [mix(ground, neutral[1000], o), mix(ground, neutral[0], o)];
    inksOf(record).forEach((ink) => {
      grounds.forEach((g) => expect(contrastRatio(ink, g)).toBeGreaterThanOrEqual(AA_CONTRAST));
    });
  });

  it.each(ids)("keeps %s's main text and everything else as it was", (id) => {
    const plain = byId[id];
    const record = withThemeBackground(plain, p, file);
    expect(record.text.gurbani).toEqual(plain.text.gurbani);
    expect(record.text.translation).toEqual(plain.text.translation);
    expect(record.background.color).toBe(plain.background.color);
    expect(record.app).toBe(plain.app);
    expect(record.border).toBe(plain.border);
    expect(record.typography).toBe(plain.typography);
    expect(record.id).toBe(plain.id);
  });

  // The AA guarantee is worked out against the theme's one ground colour, so
  // the picture takes the place of whatever the theme drew there itself.
  it("takes the place of the theme's own texture", () => {
    expect(byId.puratan.background.image).toMatch(/^data:image\/svg/);
    const record = withThemeBackground(byId.puratan, p, file);
    expect(record.background.image).toMatch(/preset-dawn/);
    expect(record.background.imageRepeat).toBe("no-repeat");
  });

  it("takes the place of the theme's own gradient", () => {
    expect(byId["gradient-test"].background.gradientCss).toMatch(/linear-gradient/);
    expect(withThemeBackground(byId["gradient-test"], p, file).background.gradientCss).toBeNull();
  });

  it("is the plain theme while this phone has no file for the picture", () => {
    expect(withThemeBackground(byId.dark, p, null)).toBe(byId.dark);
    expect(withThemeBackground(byId.dark, null, "x.jpg")).toBe(byId.dark);
  });
});

describe("the picture a user chose, on the theme they are in", () => {
  const { byId } = mergeThemeRegistry({ themes: remoteThemeRows });
  const presets = [preset("dawn"), preset("dusk")];
  const files = { dawn: "preset-dawn-0123456789ab.jpg", dusk: "preset-dusk-0123456789ab.jpg" };
  const backgrounds = { light: "dawn", puratan: "dusk" };
  const chosen = (record, over = {}) =>
    withChosenBackground(record, { backgrounds, presets, files, ...over });

  it("is drawn behind the theme it was chosen for, by id", () => {
    expect(chosen(byId.light).customImage.name).toBe(files.dawn);
    expect(chosen(byId.puratan).customImage.name).toBe(files.dusk);
    expect(chosen(byId.puratan).presetBackground).toEqual({ id: "dusk" });
  });

  it("leaves a theme with no picture chosen exactly as it is", () => {
    expect(chosen(byId.dark)).toBe(byId.dark);
    expect(chosen(byId.sanjh)).toBe(byId.sanjh);
  });

  it("is not drawn without the file, or once the catalog no longer lists it", () => {
    expect(chosen(byId.puratan, { files: {} })).toBe(byId.puratan);
    expect(chosen(byId.puratan, { presets: [preset("dawn")] })).toBe(byId.puratan);
    expect(chosen(byId.puratan, { presets: undefined })).toBe(byId.puratan);
  });

  // Its picture is part of its own definition, set in the Theme Builder.
  it("never touches a Theme Builder theme", () => {
    const custom = buildCustomReaderTheme({
      id: "custom_1",
      name: "Mine",
      backgroundType: "solid",
      backgroundColor: "#202830",
    });
    expect(chosen(custom, { backgrounds: { custom: "dawn" } })).toBe(custom);
  });

  it("passes a missing record through", () => {
    expect(chosen(null)).toBeNull();
  });
});

describe("an accent colour kept readable over a picture", () => {
  const hue = (hex) => require("@theme/colorUtils").hexToHsl(hex).h;
  const lightness = (hex) => require("@theme/colorUtils").hexToHsl(hex).l;

  it("changes lightness only, so an orange mark stays orange", () => {
    const grounds = ["#D8C9A0", "#F6F0DC"];
    const kept = readableKeepingHue("#D35400", grounds, "#31343A");
    expect(Math.abs(hue(kept) - hue("#D35400"))).toBeLessThan(4);
    grounds.forEach((g) => expect(contrastRatio(kept, g)).toBeGreaterThanOrEqual(AA_CONTRAST));
  });

  it("goes paler over a dark page", () => {
    const kept = readableKeepingHue("#3B82F6", ["#3A3D52", "#202124"], "#F9FAFB");
    expect(lightness(kept)).toBeGreaterThan(lightness("#3B82F6"));
  });

  it("leaves a colour alone when it already reads", () => {
    expect(readableKeepingHue("#113979", ["#F3F4F6"], "#31343A")).toBe("#113979");
  });
});
