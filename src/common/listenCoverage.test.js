/* eslint-env jest */
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  addHeard,
  forgetHeard,
  heardSeconds,
  isHeardThrough,
  isPlayedStep,
  keepHeard,
  KEEP_HEARD_MS,
  keptHeard,
  resetKeptHeard,
} from "./listenCoverage";

beforeEach(async () => {
  await AsyncStorage.clear();
  resetKeptHeard();
});

describe("addHeard", () => {
  it("joins parts that touch or overlap, and keeps apart ones that don't", () => {
    let ranges = [];
    ranges = addHeard(ranges, 0, 10);
    ranges = addHeard(ranges, 10, 20);
    ranges = addHeard(ranges, 40, 50);
    ranges = addHeard(ranges, 45, 60);
    expect(ranges).toEqual([
      [0, 20],
      [40, 60],
    ]);
  });

  it("counts a part played twice once", () => {
    const once = addHeard([], 0, 40);
    const twice = addHeard(once, 0, 40);
    expect(heardSeconds(twice)).toBe(40);
  });

  it("bridges the parts a new one spans", () => {
    const ranges = addHeard(addHeard(addHeard([], 0, 5), 10, 15), 3, 12);
    expect(ranges).toEqual([[0, 15]]);
  });

  it("ignores an empty or backward part", () => {
    expect(addHeard([[0, 5]], 7, 7)).toEqual([[0, 5]]);
    expect(addHeard([[0, 5]], 9, 7)).toEqual([[0, 5]]);
  });
});

describe("isPlayedStep", () => {
  it("is play when the place moved as far as the time covers", () => {
    expect(isPlayedStep({ from: 10, to: 12, elapsedMs: 2000, rate: 1 })).toBe(true);
  });

  it("allows for the faster speed", () => {
    expect(isPlayedStep({ from: 10, to: 13.2, elapsedMs: 2000, rate: 1.6 })).toBe(true);
    expect(isPlayedStep({ from: 10, to: 13.2, elapsedMs: 2000, rate: 0.5 })).toBe(false);
  });

  it("still counts reports the system held back in the background", () => {
    expect(isPlayedStep({ from: 100, to: 140, elapsedMs: 40000, rate: 1 })).toBe(true);
  });

  it("is a seek when the place jumped further than play could take it", () => {
    expect(isPlayedStep({ from: 10, to: 22, elapsedMs: 2000, rate: 1 })).toBe(false);
    expect(isPlayedStep({ from: 10, to: 600, elapsedMs: 2000, rate: 1.6 })).toBe(false);
  });

  it("is not play when the place went back or stayed", () => {
    expect(isPlayedStep({ from: 50, to: 10, elapsedMs: 2000, rate: 1 })).toBe(false);
    expect(isPlayedStep({ from: 50, to: 50, elapsedMs: 2000, rate: 1 })).toBe(false);
  });
});

describe("isHeardThrough", () => {
  it("needs 80% heard and the place past 90%", () => {
    expect(isHeardThrough([[0, 85]], 91, 100)).toBe(true);
    expect(isHeardThrough([[0, 85]], 89, 100)).toBe(false);
    expect(isHeardThrough([[0, 79]], 95, 100)).toBe(false);
  });

  it("is never true without a length", () => {
    expect(isHeardThrough([[0, 85]], 91, 0)).toBe(false);
  });
});

describe("what is kept of a recording heard in part", () => {
  const NOW = 1_800_000_000_000;

  it("comes back as it was kept", async () => {
    await keepHeard("77:a", [[0, 30]], NOW);
    resetKeptHeard();
    expect(await keptHeard("77:a", NOW + 1000)).toEqual([[0, 30]]);
  });

  it("is gone once forgotten", async () => {
    await keepHeard("77:a", [[0, 30]], NOW);
    await forgetHeard("77:a");
    resetKeptHeard();
    expect(await keptHeard("77:a", NOW)).toEqual([]);
  });

  it("is not taken up after a day", async () => {
    await keepHeard("77:a", [[0, 30]], NOW);
    expect(await keptHeard("77:a", NOW + KEEP_HEARD_MS + 1)).toEqual([]);
  });

  it("keeps only the twenty newest recordings", async () => {
    for (let i = 0; i < 25; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      await keepHeard(`b${i}`, [[0, 1]], NOW + i);
    }
    resetKeptHeard();
    expect(await keptHeard("b4", NOW + 100)).toEqual([]);
    expect(await keptHeard("b5", NOW + 100)).toEqual([[0, 1]]);
    expect(await keptHeard("b24", NOW + 100)).toEqual([[0, 1]]);
  });

  it("is empty when storage holds nothing usable", async () => {
    await AsyncStorage.setItem("listenCoverage:v1", "not json");
    resetKeptHeard();
    expect(await keptHeard("77:a", NOW)).toEqual([]);
  });
});
