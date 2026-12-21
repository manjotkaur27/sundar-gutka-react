import { getLanguages } from "./strings";

const strings = { default: "Default", english: "English" };

describe("getLanguages", () => {
  it("offers English once, as the default", () => {
    const languages = getLanguages(strings);
    const english = languages.filter((l) => l.title.includes("English"));
    expect(english).toEqual([{ key: "DEFAULT", title: "Default (English)" }]);
    expect(languages.map((l) => l.key)).not.toContain("en-US");
  });

  it("offers each of the other five app languages", () => {
    expect(getLanguages(strings).map((l) => l.key)).toEqual([
      "DEFAULT",
      "es",
      "fr",
      "it",
      "hi",
      "pa",
    ]);
  });
});
