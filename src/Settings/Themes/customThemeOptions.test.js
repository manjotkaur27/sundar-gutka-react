import { customThemeOptions } from "./options";

const look = { backgroundType: "solid", backgroundColor: "#131416" };
const a = { ...look, id: "a", name: "A" };
const b = { ...look, id: "b", name: "B", backgroundColor: "#FFFFFF" };

const tiles = (args) =>
  customThemeOptions({ selected: "custom", ...args }).map((t) => [t.key, t.label, t.selected]);

describe("customThemeOptions", () => {
  it("lists every saved theme, choosing only the one applied", () => {
    expect(tiles({ saved: [a, b], applied: b })).toEqual([
      ["a", "A", false],
      ["b", "B", true],
    ]);
  });

  it("never adds a tile for an applied theme that is not a saved one", () => {
    // Every applied theme is filed among the saved ones; until one is, there is
    // no unnamed extra tile to appear and then vanish.
    expect(tiles({ saved: [a], applied: { ...look, id: null, name: null } })).toEqual([
      ["a", "A", false],
    ]);
    expect(tiles({ saved: [a], applied: { ...b, id: "gone" } })).toEqual([["a", "A", false]]);
  });

  it("chooses none while another theme is selected", () => {
    expect(tiles({ saved: [a], applied: a, selected: "blue" })).toEqual([["a", "A", false]]);
  });

  it("builds a preview record for each tile and skips an unusable one", () => {
    const options = customThemeOptions({
      saved: [a, { id: "bad", name: "Bad" }],
      applied: null,
      selected: "Default",
    });
    expect(options).toHaveLength(1);
    expect(options[0].record.isCustom).toBe(true);
    expect(options[0].definition).toBe(a);
  });

  it("is empty with nothing saved or applied", () => {
    expect(tiles({})).toEqual([]);
  });
});
