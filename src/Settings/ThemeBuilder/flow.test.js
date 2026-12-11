import { hexToHsl } from "@theme/colorUtils";
import { themeBuilderChoices } from "@theme/palette";
import { AA_CONTRAST } from "@theme/reader/contrast";
import {
  buildCustomReaderTheme,
  minContrast,
  themeGrounds,
  VERSE_ALIGNMENTS,
} from "@theme/reader/customTheme";
import {
  ALIGN_CHOICES,
  alignChoiceFor,
  blendChoices,
  blendIdFor,
  choiceIdFor,
  colorChoices,
  groundChoices,
  pauseChoices,
  pauseIdFor,
  STEPS,
  stepIndexOf,
  suggestedName,
} from "./flow";

const theme = (over) => ({
  fontFamily: "GurbaniAkharTrue",
  backgroundType: "solid",
  backgroundColor: "#131416",
  gradientStops: ["#113979", "#071731"],
  gradientDirectionKey: "vertical",
  backgroundImage: null,
  backgroundImageOpacity: 0.25,
  accentColor: null,
  translationColor: null,
  transliterationColor: null,
  vishraamLongColor: null,
  vishraamShortColor: null,
  ...over,
});
const built = (def) => buildCustomReaderTheme(def);
const hueOf = (hex) => hexToHsl(hex).h;
const hueDistance = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

const GROUNDS = {
  dark: theme(),
  white: theme({ backgroundColor: "#FFFFFF" }),
  wine: theme({ backgroundColor: "#5A1426" }),
  blend: theme({ backgroundType: "gradient", gradientStops: ["#1B2440", "#4A2E4E"] }),
  morning: theme({ backgroundType: "gradient", gradientStops: ["#FDF6E7", "#E3ECF7"] }),
};

describe("the steps", () => {
  it("asks the background first, since every colour after it is offered for it", () => {
    expect(STEPS.map((s) => s.key)).toEqual([
      "background",
      "letters",
      "size",
      "align",
      "translation",
      "transliteration",
      "vishraam",
      "accent",
    ]);
    expect(stepIndexOf("vishraam")).toBe(6);
    expect(stepIndexOf("nope")).toBe(-1);
  });
});

describe("ALIGN_CHOICES", () => {
  it("offers the Reader's own first, then every alignment a theme can keep", () => {
    expect(ALIGN_CHOICES.map((choice) => choice.value)).toEqual([null, ...VERSE_ALIGNMENTS]);
  });

  it("names the Reader's own Left, marked Recommended", () => {
    expect(ALIGN_CHOICES[0]).toMatchObject({
      titleKey: "align_left",
      descriptionKey: "recommended",
    });
  });

  it("finds the choice for a value, and the Reader's own for none", () => {
    expect(alignChoiceFor("justify").id).toBe("justify");
    expect(alignChoiceFor(null).id).toBe("auto");
    expect(alignChoiceFor(undefined).id).toBe("auto");
  });
});

describe("colorChoices", () => {
  Object.entries(GROUNDS).forEach(([name, def]) => {
    it(`offers only colours readable on a ${name} background, none alike`, () => {
      const record = built(def);
      ["translationColor", "transliterationColor", "accentColor"].forEach((field) => {
        const choices = colorChoices(field, def, record);
        expect(choices.length).toBeGreaterThanOrEqual(3);
        const { reader, chrome } = themeGrounds(def);
        const grounds = field === "accentColor" ? [...reader, ...chrome] : reader;
        choices.forEach((choice) =>
          expect(minContrast(choice.color, grounds)).toBeGreaterThanOrEqual(AA_CONTRAST)
        );
        expect(new Set(choices.map((c) => c.color)).size).toBe(choices.length);
      });
    });
  });

  it("keeps each hue's own colour where it already reads, and deepens it where it does not", () => {
    const onDark = colorChoices("accentColor", GROUNDS.dark, built(GROUNDS.dark));
    const gold = onDark.find((c) => c.id === "gold");
    expect(gold.color).toBe(themeBuilderChoices.hues.gold.toUpperCase());

    const onWhite = colorChoices("accentColor", GROUNDS.white, built(GROUNDS.white));
    const deep = onWhite.find((c) => c.id === "gold");
    expect(deep.color).not.toBe(gold.color);
    // Still the same hue, so still rightly called gold.
    expect(hueDistance(hueOf(deep.color), hueOf(gold.color))).toBeLessThan(12);
  });

  it("names each colour, and leaves out the automatic one, offered as Recommended", () => {
    const record = built(GROUNDS.dark);
    const all = colorChoices("translationColor", GROUNDS.dark, record);
    all.forEach((c) => expect(c.nameKey).toMatch(/^color_/));
    const without = colorChoices("translationColor", GROUNDS.dark, record, all[0].color);
    expect(without.map((c) => c.id)).not.toContain(all[0].id);
  });

  it("offers nothing for a theme that cannot be built", () => {
    expect(colorChoices("accentColor", null, null)).toEqual([]);
  });
});

describe("pauseChoices", () => {
  Object.entries(GROUNDS).forEach(([name, def]) => {
    it(`offers pairs readable on a ${name} background, the two colours different`, () => {
      const record = built(def);
      const pairs = pauseChoices(def, record);
      expect(pairs.length).toBeGreaterThanOrEqual(2);
      const { reader } = themeGrounds(def);
      pairs.forEach((pair) => {
        expect(minContrast(pair.long, reader)).toBeGreaterThanOrEqual(AA_CONTRAST);
        expect(minContrast(pair.short, reader)).toBeGreaterThanOrEqual(AA_CONTRAST);
        expect(pair.long).not.toBe(pair.short);
        expect(pair.longKey).toMatch(/^color_/);
        expect(pair.shortKey).toMatch(/^color_/);
      });
    });
  });

  it("leaves out the automatic pair, offered as Recommended", () => {
    const record = built(GROUNDS.dark);
    const pairs = pauseChoices(GROUNDS.dark, record);
    const auto = `${record.vishraam.main}/${record.vishraam.yamki}`.toUpperCase();
    expect(pairs.length).toBeGreaterThan(0);
    pairs.forEach((p) => expect(`${p.long}/${p.short}`.toUpperCase()).not.toBe(auto));
  });
});

describe("groundChoices and blendChoices", () => {
  it("puts the app's own ground first as Recommended, named when it is a named one", () => {
    const dark = groundChoices("#131416");
    expect(dark[0]).toMatchObject({ id: "night", ourPick: true });
    expect(dark.filter((g) => g.id === "night")).toHaveLength(1);
    const light = groundChoices("#ffffff");
    expect(light[0]).toMatchObject({ id: "white", ourPick: true });
  });

  it("offers an unnamed own ground as Recommended without a name", () => {
    const choices = groundChoices("#123456");
    expect(choices[0]).toMatchObject({ id: "own", nameKey: null, ourPick: true });
    expect(choices).toHaveLength(Object.keys(themeBuilderChoices.grounds).length + 1);
  });

  it("puts the builder's starting blend first as Recommended", () => {
    const blends = blendChoices();
    expect(blends[0]).toMatchObject({ id: "nightSky", ourPick: true });
    expect(blends.filter((b) => b.ourPick)).toHaveLength(1);
  });
});

describe("matching a value to its choice", () => {
  const choices = [
    { id: "gold", color: "#e8c26a" },
    { id: "sky", color: "#8ec2f5" },
  ];

  it("finds a colour whatever its case, and nothing for a colour of one's own", () => {
    expect(choiceIdFor("#E8C26A", choices)).toBe("gold");
    expect(choiceIdFor("#123456", choices)).toBeNull();
    expect(choiceIdFor(null, choices)).toBeNull();
  });

  it("finds a blend by both its ends, in order", () => {
    const blends = blendChoices();
    expect(blendIdFor(["#113979", "#071731"], blends)).toBe("nightSky");
    expect(blendIdFor(["#071731", "#113979"], blends)).toBeNull();
  });

  it("finds a pause pair by both colours", () => {
    const pairs = [{ id: "orange-blue", long: "#aa5500", short: "#0055aa" }];
    expect(pauseIdFor("#AA5500", "#0055AA", pairs)).toBe("orange-blue");
    expect(pauseIdFor("#AA5500", "#000000", pairs)).toBeNull();
  });
});

describe("suggestedName", () => {
  it("suggests the plain name, or the next number free, ignoring case and spaces", () => {
    expect(suggestedName("My theme", [])).toBe("My theme");
    expect(suggestedName("My theme", [{ name: " my THEME " }])).toBe("My theme 2");
    expect(suggestedName("My theme", [{ name: "My theme" }, { name: "My theme 2" }])).toBe(
      "My theme 3"
    );
  });
});
