/* eslint-env jest */
import { getShabadFromID } from "./db";

// getShabadFromID against a fake SQLite result set: what each line's
// translations are, and how the "BaniDB v2" English is laid over them.

jest.mock("@common", () => ({
  constant: jest.requireActual("@common/constant").default,
  logError: jest.fn(),
  logMessage: jest.fn(),
}));

let mockRows = [];
jest.mock(
  "./connect",
  () => () =>
    Promise.resolve({
      transaction: (run) =>
        run({
          executeSql: (_sql, _params, onSuccess) =>
            onSuccess(null, { rows: { length: mockRows.length, item: (i) => mockRows[i] } }),
        }),
    })
);

const row = (ID, Seq, Paragraph, translations) => ({
  ID,
  Seq,
  Paragraph,
  header: 0,
  Gurmukhi: "siq nwmu",
  GurmukhiUni: "ਸਤਿ ਨਾਮੁ",
  Visraam: "{}",
  Transliterations: null,
  Translations: JSON.stringify(translations),
});

beforeEach(() => {
  mockRows = [
    row(12, 1, 1, { en: { bdb: "Legacy 12" }, hi: { ss: "हिंदी 12", sts: "other 12" } }),
    row(13, 2, 1, { en: { bdb: "Legacy 13" }, hi: { ss: "हिंदी 13" } }),
    row(14, 3, 2, { en: { bdb: "Legacy 14" } }),
  ];
});

const read = (paragraphMode, override) =>
  getShabadFromID(
    2,
    "MEDIUM",
    "english",
    "sttm",
    "",
    false,
    false,
    paragraphMode,
    false,
    "",
    override
  );

describe("getShabadFromID translations", () => {
  it("reads Sahib Singh's Hindi (ss) for each line, blank where a line has none", async () => {
    const lines = await read(false);
    expect(lines.map((line) => line.hindiTranslations)).toEqual(["हिंदी 12", "हिंदी 13", " "]);
  });

  it("keeps the bundled English when there is no override", async () => {
    const lines = await read(false, null);
    expect(lines.map((line) => line.englishTranslations)).toEqual([
      "Legacy 12",
      "Legacy 13",
      "Legacy 14",
    ]);
  });

  it("replaces English only on the lines the override has text for", async () => {
    const lines = await read(false, { 13: "V2 13", 99: "not in this bani" });
    expect(lines.map((line) => line.englishTranslations)).toEqual([
      "Legacy 12",
      "V2 13",
      "Legacy 14",
    ]);
    expect(lines[1].hindiTranslations).toBe("हिंदी 13");
  });

  it("joins Hindi and the mixed English per paragraph in paragraph mode", async () => {
    const paragraphs = await read(true, { 12: "V2 12" });
    expect(paragraphs.map((p) => p.englishTranslations)).toEqual(["V2 12 Legacy 13", "Legacy 14"]);
    expect(paragraphs.map((p) => p.hindiTranslations)).toEqual(["हिंदी 12 हिंदी 13", " "]);
  });
});
