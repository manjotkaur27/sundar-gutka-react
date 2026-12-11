import constant from "../../common/constant";
import { sampleGurbaniFor } from "./constants";

// The Reader draws Gurbani in Baloo Paaji from Unicode and in every other Bani
// font from the older Latin-letter encoding; a preview has to do the same, or
// those fonts have no glyphs and every one falls back to the phone's own.
describe("sampleGurbaniFor", () => {
  it("gives Baloo Paaji the Unicode line", () => {
    expect(Object.values(sampleGurbaniFor(constant.BALOO_PAAJI)).join("")).toBe(
      "ਹੁਕਮਿ ਰਜਾਈ ਚਲਣਾ ਨਾਨਕ ਲਿਖਿਆ ਨਾਲਿ ॥੧॥"
    );
  });

  it("gives every other Bani font the line in its own encoding, split the same way", () => {
    [
      constant.GURBANI_AKHAR_TRUE,
      constant.GURBANI_AKHAR_HEAVY_TRUE,
      constant.GURBANI_AKHAR_THICK_TRUE,
      constant.ANMOL_LIPI,
      constant.PURATAN_HASTLIKHAT,
    ].forEach((face) => {
      const line = sampleGurbaniFor(face);
      expect(Object.values(line).join("")).toBe("hukim rjweI clxw nwnk iliKAw nwil ]1]");
      // The long and short pause words are the same words in both.
      expect(Object.keys(line)).toEqual(Object.keys(sampleGurbaniFor(constant.BALOO_PAAJI)));
    });
  });
});
