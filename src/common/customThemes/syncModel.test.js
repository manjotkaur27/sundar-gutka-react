/* eslint-env jest */
import { THEME_NAME_MAX_LENGTH } from "../../theme/reader/customTheme";
import { DEFAULT_PICTURE_LAYOUT } from "../../theme/reader/pictureLayout";
import {
  ACCOUNT_THEME_LIMIT,
  adoptSignedOutThemes,
  applySyncResult,
  buildSyncPayload,
  diffThemes,
  emptyCustomThemesSync,
  fromWire,
  imagesToDownload,
  needsImageUpload,
  pastServerClock,
  sentMarks,
  themesToResend,
  toWire,
  uniqueThemeName,
  unsentThemeIds,
} from "./syncModel";

const theme = (id, over = {}) => ({
  id,
  name: id,
  fontFamily: null,
  fontSize: null,
  verseAlign: null,
  backgroundType: "solid",
  backgroundColor: "#202830",
  gradientStops: null,
  gradientDirectionKey: "vertical",
  backgroundImage: null,
  backgroundImageId: null,
  backgroundPresetId: null,
  backgroundImageOpacity: 0.25,
  backgroundImageLayout: DEFAULT_PICTURE_LAYOUT,
  accentColor: null,
  translationColor: null,
  transliterationColor: null,
  vishraamLongColor: null,
  vishraamShortColor: null,
  ...over,
});
const row = (t, updatedAt = 500) => ({ id: t.id, ...toWire(t), updatedAt });
const meta = (over = {}) => ({ ...emptyCustomThemesSync(), ...over });

describe("the wire form", () => {
  it("carries the account's photo id but never this phone's file", () => {
    const wire = toWire(theme("a", { backgroundImage: "bg-1.jpg", backgroundImageId: "img-1" }));
    expect(wire.name).toBe("a");
    expect(wire.definition.backgroundImageId).toBe("img-1");
    expect(wire.definition).not.toHaveProperty("backgroundImage");
    expect(wire.definition).not.toHaveProperty("id");
    expect(wire.definition).not.toHaveProperty("name");
  });

  it("comes back as the same theme, minus the file", () => {
    const t = theme("a", {
      backgroundImage: "bg-1.jpg",
      backgroundImageId: "img-1",
    });
    expect(fromWire(row(t))).toEqual({ ...t, backgroundImage: null });
  });

  it("carries the theme's size and alignment up and back down", () => {
    const t = theme("a", { fontSize: "LARGE", verseAlign: "justify" });
    expect(toWire(t).definition).toMatchObject({ fontSize: "LARGE", verseAlign: "justify" });
    expect(fromWire(row(t))).toEqual(t);
  });

  it("carries the picture's crop up and back down", () => {
    const layout = {
      portrait: { fit: "fill", x: 0.2, y: 0.8, zoom: 1.5 },
      landscape: { fit: "fit", x: 0.5, y: 0, zoom: 1 },
    };
    const t = theme("a", { backgroundType: "image", backgroundImageLayout: layout });
    expect(toWire(t).definition.backgroundImageLayout).toEqual(layout);
    expect(fromWire(row(t)).backgroundImageLayout).toEqual(layout);
  });

  it("reads a theme saved before pictures could be cropped as filling from the centre", () => {
    const older = theme("a");
    delete older.backgroundImageLayout;
    expect(fromWire(row(older)).backgroundImageLayout).toEqual(DEFAULT_PICTURE_LAYOUT);
  });

  it("refuses a server row that cannot be a theme", () => {
    expect(fromWire({ id: "a", name: "A", definition: { backgroundColor: "nope" } })).toBeNull();
  });
});

describe("diffThemes", () => {
  it("turns adds and edits into upserts and removals into deletes", () => {
    const a = theme("a");
    const b = theme("b");
    const { upserts, deletes } = diffThemes([a, b], [{ ...a, name: "A2" }, theme("c")]);
    expect(upserts.map((t) => t.id)).toEqual(["a", "c"]);
    expect(deletes).toEqual(["b"]);
  });

  it("does not count a downloaded photo landing as an edit", () => {
    const before = theme("a", {
      backgroundType: "image",
      backgroundImageId: "img-1",
    });
    const after = { ...before, backgroundImage: "bg-9.jpg" };
    expect(diffThemes([before], [after])).toEqual({ upserts: [], deletes: [] });
  });

  it("counts the account's id for a photo arriving as an edit (it must go up)", () => {
    const before = theme("a", {
      backgroundType: "image",
      backgroundImage: "bg-1.jpg",
    });
    const after = { ...before, backgroundImageId: "img-1" };
    expect(diffThemes([before], [after]).upserts).toHaveLength(1);
  });
});

describe("buildSyncPayload", () => {
  it("sends only the themes this device changed, and its deletions — deletions first", () => {
    const body = buildSyncPayload({
      themes: [theme("a"), theme("b")],
      meta: meta({
        clocks: { a: 900, gone: 950 },
        tombstones: { gone: 950 },
        lastSyncedAt: 7,
      }),
    });
    expect(body.lastSyncedAt).toBe(7);
    // The server takes the body in order: the room a deletion makes is there
    // for a new theme after it.
    expect(body.themes).toEqual([
      expect.objectContaining({ id: "gone", updatedAt: 950, deletedAt: 950 }),
      { id: "a", ...toWire(theme("a")), updatedAt: 900 },
    ]);
  });

  it("sends nothing from a device that changed nothing", () => {
    expect(buildSyncPayload({ themes: [theme("a")], meta: meta() }).themes).toEqual([]);
  });
});

describe("applySyncResult", () => {
  it("takes the account's copy in place, adds its new themes at the end, spends the clocks", () => {
    const local = [theme("a"), theme("b")];
    const sent = { a: { updatedAt: 900, deletedAt: null } };
    const result = {
      themes: [
        row({ ...local[0], name: "A from account" }, 1000),
        row(local[1], 800),
        row(theme("z"), 700),
      ],
      deletedThemeIds: [],
      rejectedThemeIds: [],
      syncedAt: 1200,
    };
    const out = applySyncResult(result, {
      themes: local,
      meta: meta({ clocks: { a: 900 } }),
      sent,
    });
    expect(out.themes.map((t) => [t.id, t.name])).toEqual([
      ["a", "A from account"],
      ["b", "b"],
      ["z", "z"],
    ]);
    expect(out.meta).toEqual({
      clocks: {},
      tombstones: {},
      base: { a: 1000, b: 800, z: 700 },
      lastSyncedAt: 1200,
      rejected: [],
    });
  });

  it("removes a theme another device deleted", () => {
    const out = applySyncResult(
      { themes: [], deletedThemeIds: ["a"], rejectedThemeIds: [], syncedAt: 5 },
      { themes: [theme("a"), theme("b")], meta: meta({ base: { a: 1 } }) }
    );
    expect(out.themes.map((t) => t.id)).toEqual(["b"]);
    expect(out.removedIds).toEqual(["a"]);
  });

  it("keeps a theme only this phone has that the account never saw", () => {
    const out = applySyncResult(
      { themes: [], deletedThemeIds: [], rejectedThemeIds: [], syncedAt: 5 },
      { themes: [theme("local")], meta: meta() }
    );
    expect(out.themes.map((t) => t.id)).toEqual(["local"]);
  });

  it("drops a theme the account once had and no longer mentions (its tombstone expired)", () => {
    const out = applySyncResult(
      { themes: [], deletedThemeIds: [], rejectedThemeIds: [], syncedAt: 5 },
      { themes: [theme("old")], meta: meta({ base: { old: 3 } }) }
    );
    expect(out.removedIds).toEqual(["old"]);
  });

  it("keeps a theme the account had no room for, and stops sending it", () => {
    const sent = { x: { updatedAt: 900, deletedAt: null } };
    const out = applySyncResult(
      { themes: [], deletedThemeIds: [], rejectedThemeIds: ["x"], syncedAt: 5 },
      { themes: [theme("x")], meta: meta({ clocks: { x: 900 } }), sent }
    );
    expect(out.themes.map((t) => t.id)).toEqual(["x"]);
    expect(out.meta.clocks).toEqual({});
    expect(out.meta.rejected).toEqual(["x"]);
  });

  it("forgets a turned-away theme once the account holds it, or this device no longer has it", () => {
    const out = applySyncResult(
      { themes: [row(theme("x"), 1000)], deletedThemeIds: [], rejectedThemeIds: [], syncedAt: 5 },
      { themes: [theme("x")], meta: meta({ rejected: ["x", "y"] }) }
    );
    expect(out.meta.rejected).toEqual([]);
  });

  describe("a change made while the request was on the wire", () => {
    it("keeps this device's newer copy, its clock moved past the account's", () => {
      const edited = theme("a", { name: "edited meanwhile" });
      const out = applySyncResult(
        {
          themes: [row(theme("a"), 1000)],
          deletedThemeIds: [],
          rejectedThemeIds: [],
          syncedAt: 5,
        },
        {
          themes: [edited],
          meta: meta({ clocks: { a: 950 } }),
          sent: { a: { updatedAt: 900, deletedAt: null } },
        }
      );
      expect(out.themes[0].name).toBe("edited meanwhile");
      // Made on top of what the account stamped 1000, so it must order after it.
      expect(out.meta.clocks).toEqual({ a: 1001 });
      expect(out.meta.base).toEqual({ a: 1000 });
    });

    it("does not bring back a theme deleted meanwhile, and keeps its tombstone, moved past the account's clock", () => {
      const out = applySyncResult(
        {
          themes: [row(theme("a"), 1000)],
          deletedThemeIds: [],
          rejectedThemeIds: [],
          syncedAt: 5,
        },
        {
          themes: [],
          meta: meta({ tombstones: { a: 990 }, clocks: { a: 990 } }),
          sent: {},
        }
      );
      expect(out.themes).toEqual([]);
      expect(out.meta.tombstones).toEqual({ a: 1001 });
      expect(out.meta.clocks).toEqual({ a: 1001 });
    });
  });

  it("confirms a deletion the request carried, whatever the server decided", () => {
    const sent = { a: { updatedAt: 900, deletedAt: 900 } };
    const out = applySyncResult(
      // Another device edited it after this one deleted it: the account kept it.
      {
        themes: [row(theme("a"), 1000)],
        deletedThemeIds: [],
        rejectedThemeIds: [],
        syncedAt: 5,
      },
      {
        themes: [],
        meta: meta({ tombstones: { a: 900 }, clocks: { a: 900 } }),
        sent,
      }
    );
    expect(out.themes.map((t) => t.id)).toEqual(["a"]);
    expect(out.meta.tombstones).toEqual({});
    expect(out.meta.clocks).toEqual({});
  });
});

describe("pastServerClock", () => {
  it("moves a clock behind the account's to just after it", () => {
    expect(pastServerClock(950, 1000)).toBe(1001);
  });

  it("leaves a clock already after the account's, or with no account clock, alone", () => {
    expect(pastServerClock(2000, 1000)).toBe(2000);
    expect(pastServerClock(950, undefined)).toBe(950);
  });

  it("keeps a waiting change whose clock is already later as it is", () => {
    const out = applySyncResult(
      { themes: [row(theme("a"), 1000)], deletedThemeIds: [], rejectedThemeIds: [], syncedAt: 5 },
      {
        themes: [theme("a", { name: "later" })],
        meta: meta({ clocks: { a: 3000 } }),
        sent: { a: { updatedAt: 900, deletedAt: null } },
      }
    );
    expect(out.meta.clocks).toEqual({ a: 3000 });
  });
});

describe("sentMarks", () => {
  it("records what each theme in the body carried", () => {
    expect(
      sentMarks({
        themes: [
          { id: "a", updatedAt: 1 },
          { id: "b", updatedAt: 2, deletedAt: 2 },
        ],
      })
    ).toEqual({
      a: { updatedAt: 1, deletedAt: null },
      b: { updatedAt: 2, deletedAt: 2 },
    });
  });
});

describe("photos", () => {
  it("needs an upload only for a photo theme whose file has no account id", () => {
    expect(
      needsImageUpload(theme("a", { backgroundType: "image", backgroundImage: "f.jpg" }))
    ).toBe(true);
    expect(
      needsImageUpload(
        theme("a", {
          backgroundType: "image",
          backgroundImage: "f.jpg",
          backgroundImageId: "i",
        })
      )
    ).toBe(false);
    expect(
      needsImageUpload(theme("a", { backgroundType: "solid", backgroundImage: "f.jpg" }))
    ).toBe(false);
  });

  it("downloads each account photo once, only when this phone lacks the file", () => {
    const themes = [
      theme("a", { backgroundImageId: "i1" }),
      theme("b", { backgroundImageId: "i1" }),
      theme("c", { backgroundImageId: "i2", backgroundImage: "here.jpg" }),
      theme("d", { backgroundImageId: "i3", backgroundImage: "lost.jpg" }),
    ];
    expect(imagesToDownload(themes, (name) => name === "here.jpg")).toEqual(["i1", "i3"]);
  });
});

describe("themesToResend", () => {
  const onAccount = (n) => {
    const themes = Array.from({ length: n }, (_, i) => theme(`on${i}`));
    const base = Object.fromEntries(themes.map((t) => [t.id, 1]));
    return { themes, base };
  };

  it("sends turned-away themes again once the account has room — as many as fit", () => {
    const { themes, base } = onAccount(ACCOUNT_THEME_LIMIT - 2);
    const list = [...themes, theme("x"), theme("y"), theme("z")];
    expect(
      themesToResend({ themes: list, meta: meta({ base, rejected: ["x", "y", "z"] }) })
    ).toEqual(["x", "y"]);
  });

  it("sends none while the account is still full", () => {
    const { themes, base } = onAccount(ACCOUNT_THEME_LIMIT);
    expect(
      themesToResend({ themes: [...themes, theme("x")], meta: meta({ base, rejected: ["x"] }) })
    ).toEqual([]);
  });

  it("skips one this device no longer has, and has nothing to do without turned-away themes", () => {
    expect(themesToResend({ themes: [], meta: meta({ rejected: ["gone"] }) })).toEqual([]);
    expect(themesToResend({ themes: [theme("a")], meta: meta() })).toEqual([]);
  });
});

describe("uniqueThemeName", () => {
  const taken = (...keys) => new Set(keys);

  it("adds the first free number", () => {
    expect(uniqueThemeName("Rose", taken("rose"))).toBe("Rose (2)");
  });

  it("steps past numbers already in use", () => {
    expect(uniqueThemeName("Rose", taken("rose", "rose (2)"))).toBe("Rose (3)");
    expect(uniqueThemeName("Rose", taken("rose", "rose (2)", "rose (3)"))).toBe("Rose (4)");
  });

  it("reads names in use regardless of letter case", () => {
    expect(uniqueThemeName("ROSE", taken("rose", "rose (2)"))).toBe("ROSE (3)");
  });

  it("shortens a full-length name so the number still fits the limit", () => {
    const name = "A".repeat(THEME_NAME_MAX_LENGTH);
    const out = uniqueThemeName(name, taken(name.toLowerCase()));
    expect(out).toBe(`${"A".repeat(THEME_NAME_MAX_LENGTH - 4)} (2)`);
    expect(out).toHaveLength(THEME_NAME_MAX_LENGTH);
  });

  it("shortens one character more for a two-digit number", () => {
    const name = "A".repeat(THEME_NAME_MAX_LENGTH);
    const short = "a".repeat(THEME_NAME_MAX_LENGTH - 4);
    const inUse = [2, 3, 4, 5, 6, 7, 8, 9].map((n) => `${short} (${n})`);
    const out = uniqueThemeName(name, taken(name.toLowerCase(), ...inUse));
    expect(out).toBe(`${"A".repeat(THEME_NAME_MAX_LENGTH - 5)} (10)`);
    expect(out).toHaveLength(THEME_NAME_MAX_LENGTH);
  });

  it("does not leave a space before the number where the cut falls on one", () => {
    // 25 letters, a space, 4 letters: the cut at 26 ends on the space.
    const name = `${"b".repeat(25)} wxyz`;
    expect(uniqueThemeName(name, taken(name))).toBe(`${"b".repeat(25)} (2)`);
  });

  // A UTF-16 half of an emoji left on its own: what cutting one in two leaves.
  const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;

  it("never cuts an emoji in half: a full-length name ending in one", () => {
    // 25 letters, then an emoji across the cut at 26, a letter and an emoji.
    const name = `${"A".repeat(25)}🌹C🌹`;
    expect(name).toHaveLength(THEME_NAME_MAX_LENGTH);
    const out = uniqueThemeName(name, taken(name.toLowerCase()));
    expect(out).toBe(`${"A".repeat(25)} (2)`);
    expect(out).not.toMatch(LONE_SURROGATE);
  });

  it("keeps an emoji that fits before the number", () => {
    const name = `${"A".repeat(24)}🌹BBBB`;
    expect(uniqueThemeName(name, taken(name.toLowerCase()))).toBe(`${"A".repeat(24)}🌹 (2)`);
  });

  it("shortens a name of emoji only by whole emoji", () => {
    const name = "🌹".repeat(THEME_NAME_MAX_LENGTH / 2);
    const out = uniqueThemeName(name, taken(name));
    expect(out).toBe(`${"🌹".repeat(13)} (2)`);
    expect(out.length).toBeLessThanOrEqual(THEME_NAME_MAX_LENGTH);
    expect(out).not.toMatch(LONE_SURROGATE);
    expect(uniqueThemeName("🌹", taken("🌹"))).toBe("🌹 (2)");
  });

  it("numbers Gurmukhi and Hindi names the same way, within the limit", () => {
    expect(uniqueThemeName("ਸਵੇਰ ਦੀ ਅਰਦਾਸ", taken("ਸਵੇਰ ਦੀ ਅਰਦਾਸ"))).toBe("ਸਵੇਰ ਦੀ ਅਰਦਾਸ (2)");
    expect(uniqueThemeName("सुबह", taken("सुबह", "सुबह (2)"))).toBe("सुबह (3)");
    const long = "ਵਾਹਿਗੁਰੂ".repeat(5).slice(0, THEME_NAME_MAX_LENGTH);
    const out = uniqueThemeName(long, taken(long));
    expect(out.length).toBeLessThanOrEqual(THEME_NAME_MAX_LENGTH);
    expect(out.endsWith(" (2)")).toBe(true);
  });
});

describe("adoptSignedOutThemes", () => {
  // `local` is this phone's list, `clocks` the themes made or edited signed
  // out, `account` the account's own themes as the first read returned them.
  const adopt = ({ local, clocks = {}, account = [], over = {} }) =>
    adoptSignedOutThemes({
      themes: local,
      meta: meta({ clocks, ...over }),
      accountThemes: account,
    });
  const names = (out) => out.themes.map((t) => [t.id, t.name]);
  const gradient = (over = {}) => ({
    backgroundType: "gradient",
    gradientStops: ["#112233", "#445566"],
    gradientDirectionKey: "vertical",
    ...over,
  });
  const preset = (over = {}) => ({
    backgroundType: "image",
    backgroundPresetId: "dawn",
    backgroundImage: "preset-dawn-1.jpg",
    backgroundImageOpacity: 0.25,
    ...over,
  });

  describe("a theme that only shares a name with an account theme", () => {
    it("is kept under the next free name, with its clock, so it goes up", () => {
      const out = adopt({
        local: [theme("custom_1", { name: "Rose", backgroundColor: "#111111" })],
        clocks: { custom_1: 900 },
        account: [theme("acc_1", { name: "Rose" })],
      });
      expect(names(out)).toEqual([["custom_1", "Rose (2)"]]);
      expect(out.themes[0].backgroundColor).toBe("#111111");
      expect(out.meta.clocks).toEqual({ custom_1: 900 });
      expect(out.wear).toEqual({});
    });

    it("matches names regardless of letter case and spacing", () => {
      const out = adopt({
        local: [
          theme("custom_1", { name: "rose", backgroundColor: "#111111" }),
          theme("custom_2", { name: "Rose Garden", backgroundColor: "#111111" }),
        ],
        clocks: { custom_1: 900, custom_2: 901 },
        account: [theme("acc_1", { name: "ROSE" }), theme("acc_2", { name: "  rose   garden " })],
      });
      expect(names(out)).toEqual([
        ["custom_1", "rose (2)"],
        ["custom_2", "Rose Garden (2)"],
      ]);
    });

    it("skips a number the account already uses", () => {
      const out = adopt({
        local: [theme("custom_1", { name: "Rose", backgroundColor: "#111111" })],
        clocks: { custom_1: 900 },
        account: [theme("acc_1", { name: "Rose" }), theme("acc_2", { name: "Rose (2)" })],
      });
      expect(names(out)).toEqual([["custom_1", "Rose (3)"]]);
    });

    it("skips a number another theme on this phone already uses", () => {
      const out = adopt({
        local: [
          theme("custom_1", { name: "Rose", backgroundColor: "#111111" }),
          theme("custom_2", { name: "Rose (2)", backgroundColor: "#222222" }),
        ],
        clocks: { custom_1: 900, custom_2: 901 },
        account: [theme("acc_1", { name: "Rose" })],
      });
      expect(names(out)).toEqual([
        ["custom_1", "Rose (3)"],
        ["custom_2", "Rose (2)"],
      ]);
    });

    it("gives two signed-out themes with that name a number each", () => {
      const out = adopt({
        local: [
          theme("custom_1", { name: "Rose", backgroundColor: "#111111" }),
          theme("custom_2", { name: "rose", backgroundColor: "#222222" }),
        ],
        clocks: { custom_1: 900, custom_2: 901 },
        account: [theme("acc_1", { name: "Rose" })],
      });
      expect(names(out)).toEqual([
        ["custom_1", "Rose (2)"],
        ["custom_2", "rose (3)"],
      ]);
      expect(out.meta.clocks).toEqual({ custom_1: 900, custom_2: 901 });
    });

    it("shortens a full-length name to fit its number", () => {
      const long = "M".repeat(THEME_NAME_MAX_LENGTH);
      const out = adopt({
        local: [theme("custom_1", { name: long, backgroundColor: "#111111" })],
        clocks: { custom_1: 900 },
        account: [theme("acc_1", { name: long })],
      });
      expect(out.themes[0].name).toBe(`${"M".repeat(THEME_NAME_MAX_LENGTH - 4)} (2)`);
    });

    it("numbers Gurmukhi and Hindi names", () => {
      const out = adopt({
        local: [
          theme("custom_1", { name: "ਸਵੇਰ", backgroundColor: "#111111" }),
          theme("custom_2", { name: "सुबह", backgroundColor: "#111111" }),
        ],
        clocks: { custom_1: 900, custom_2: 901 },
        account: [theme("acc_1", { name: "ਸਵੇਰ" }), theme("acc_2", { name: "सुबह" })],
      });
      expect(names(out)).toEqual([
        ["custom_1", "ਸਵੇਰ (2)"],
        ["custom_2", "सुबह (2)"],
      ]);
    });

    it("keeps a name no account theme has as it is", () => {
      const out = adopt({
        local: [theme("custom_1", { name: "Lily" })],
        clocks: { custom_1: 900 },
        account: [theme("acc_1", { name: "Rose" })],
      });
      expect(names(out)).toEqual([["custom_1", "Lily"]]);
      expect(out.meta.clocks).toEqual({ custom_1: 900 });
    });
  });

  describe("a theme identical to an account theme", () => {
    it("gives way to the account's copy, which is not sent back", () => {
      const twin = theme("acc_1", { name: "Rose" });
      const out = adopt({
        local: [theme("custom_1", { name: "Rose" })],
        clocks: { custom_1: 900 },
        account: [twin],
      });
      expect(out.themes).toEqual([twin]);
      expect(out.meta.clocks).toEqual({});
      expect(out.wear).toEqual({ custom_1: twin });
    });

    it("is the same theme whatever the letter case or spacing of its name", () => {
      const twin = theme("acc_1", { name: "Rose  Garden" });
      const out = adopt({
        local: [theme("custom_1", { name: "rose garden" })],
        clocks: { custom_1: 900 },
        account: [twin],
      });
      // The account's own name is the one kept.
      expect(names(out)).toEqual([["acc_1", "Rose  Garden"]]);
    });

    it("takes the account copy's place in the list, keeping the order", () => {
      const out = adopt({
        local: [
          theme("custom_1", { name: "First", backgroundColor: "#111111" }),
          theme("custom_2", { name: "Rose" }),
          theme("custom_3", { name: "Last", backgroundColor: "#333333" }),
        ],
        clocks: { custom_1: 1, custom_2: 2, custom_3: 3 },
        account: [theme("acc_1", { name: "Rose" })],
      });
      expect(out.themes.map((t) => t.id)).toEqual(["custom_1", "acc_1", "custom_3"]);
      expect(out.meta.clocks).toEqual({ custom_1: 1, custom_3: 3 });
    });

    it("counts a solid theme's unused gradient as no difference", () => {
      const out = adopt({
        local: [theme("custom_1", { name: "Rose", gradientStops: ["#000000", "#FFFFFF"] })],
        clocks: { custom_1: 900 },
        account: [theme("acc_1", { name: "Rose" })],
      });
      expect(out.themes.map((t) => t.id)).toEqual(["acc_1"]);
    });

    it("drops a gradient with the same stops and direction", () => {
      const out = adopt({
        local: [theme("custom_1", { name: "Dusk", ...gradient() })],
        clocks: { custom_1: 900 },
        account: [theme("acc_1", { name: "Dusk", ...gradient() })],
      });
      expect(out.themes.map((t) => t.id)).toEqual(["acc_1"]);
      expect(Object.keys(out.wear)).toEqual(["custom_1"]);
    });

    it("keeps a gradient that runs another way, or between other colours, renamed", () => {
      const out = adopt({
        local: [
          theme("custom_1", { name: "Dusk", ...gradient({ gradientDirectionKey: "diagonal" }) }),
          theme("custom_2", {
            name: "Dusk",
            ...gradient({ gradientStops: ["#112233", "#000000"] }),
          }),
        ],
        clocks: { custom_1: 900, custom_2: 901 },
        account: [theme("acc_1", { name: "Dusk", ...gradient() })],
      });
      expect(names(out)).toEqual([
        ["custom_1", "Dusk (2)"],
        ["custom_2", "Dusk (3)"],
      ]);
      expect(out.wear).toEqual({});
    });

    it("drops a preset theme at the same strength, keeping this phone's file for the preset", () => {
      // The account's copy has no file on this phone yet.
      const twin = theme("acc_1", { name: "Dawn", ...preset({ backgroundImage: null }) });
      const out = adopt({
        local: [theme("custom_1", { name: "Dawn", ...preset() })],
        clocks: { custom_1: 900 },
        account: [twin],
      });
      expect(out.themes).toEqual([{ ...twin, backgroundImage: "preset-dawn-1.jpg" }]);
      expect(out.wear.custom_1).toEqual({ ...twin, backgroundImage: "preset-dawn-1.jpg" });
      expect(out.meta.clocks).toEqual({});
    });

    it("keeps a preset theme at another strength, or with another preset, renamed", () => {
      const out = adopt({
        local: [
          theme("custom_1", { name: "Dawn", ...preset({ backgroundImageOpacity: 0.5 }) }),
          theme("custom_2", {
            name: "Dawn",
            ...preset({ backgroundPresetId: "dusk", backgroundImage: "preset-dusk-1.jpg" }),
          }),
        ],
        clocks: { custom_1: 900, custom_2: 901 },
        account: [theme("acc_1", { name: "Dawn", ...preset({ backgroundImage: null }) })],
      });
      expect(names(out)).toEqual([
        ["custom_1", "Dawn (2)"],
        ["custom_2", "Dawn (3)"],
      ]);
    });

    it("drops two signed-out copies of one account theme, keeping the account's once", () => {
      const twin = theme("acc_1", { name: "Rose" });
      const out = adopt({
        local: [theme("custom_1", { name: "Rose" }), theme("custom_2", { name: "ROSE" })],
        clocks: { custom_1: 900, custom_2: 901 },
        account: [twin],
      });
      expect(out.themes).toEqual([twin]);
      expect(out.wear).toEqual({ custom_1: twin, custom_2: twin });
    });
  });

  describe("photos", () => {
    const photo = { backgroundType: "image", backgroundImageOpacity: 0.25 };

    it("never counts a theme with the user's own photo as identical — it is renamed", () => {
      const out = adopt({
        local: [theme("custom_1", { name: "Me", ...photo, backgroundImage: "bg-1.jpg" })],
        clocks: { custom_1: 900 },
        // Everything else alike, the account's copy showing no picture.
        account: [theme("acc_1", { name: "Me", ...photo })],
      });
      expect(names(out)).toEqual([["custom_1", "Me (2)"]]);
      expect(out.themes[0].backgroundImage).toBe("bg-1.jpg");
      expect(out.meta.clocks).toEqual({ custom_1: 900 });
    });

    it("never counts one as identical to an account theme with a photo of its own", () => {
      const out = adopt({
        local: [theme("custom_1", { name: "Me", ...photo })],
        clocks: { custom_1: 900 },
        account: [theme("acc_1", { name: "Me", ...photo, backgroundImageId: "img-1" })],
      });
      expect(names(out)).toEqual([["custom_1", "Me (2)"]]);
      expect(out.wear).toEqual({});
    });
  });

  describe("what is left alone", () => {
    it("keeps a theme this phone has not touched, unrenamed and unsent", () => {
      const out = adopt({
        local: [theme("old_1", { name: "Rose", backgroundColor: "#111111" })],
        account: [theme("acc_1", { name: "Rose" })],
      });
      expect(names(out)).toEqual([["old_1", "Rose"]]);
      expect(out.meta.clocks).toEqual({});
    });

    it("leaves a theme whose id the account holds to the usual merge, clock and all", () => {
      const local = theme("custom_1", { name: "Rose", backgroundColor: "#111111" });
      const out = adopt({
        local: [local],
        clocks: { custom_1: 1 },
        account: [
          theme("custom_1", { name: "Rose" }),
          // Even with another account theme it is identical to.
          theme("acc_2", { name: "Rose", backgroundColor: "#111111" }),
        ],
      });
      expect(out.themes).toEqual([local]);
      expect(out.meta.clocks).toEqual({ custom_1: 1 });
      expect(out.wear).toEqual({});
    });

    it("sends every signed-out theme as it is to an account with none", () => {
      const local = [theme("custom_1", { name: "Rose" }), theme("custom_2", { name: "Lily" })];
      [[], undefined, null].forEach((account) => {
        const out = adopt({ local, clocks: { custom_1: 1, custom_2: 2 }, account });
        expect(out.themes).toEqual(local);
        expect(out.meta.clocks).toEqual({ custom_1: 1, custom_2: 2 });
        expect(out.wear).toEqual({});
      });
    });

    it("ignores account rows that are not themes", () => {
      const out = adopt({
        local: [theme("custom_1", { name: "Rose" })],
        clocks: { custom_1: 1 },
        account: [null, theme(null, { name: "Rose" }), theme("acc_x", { name: null })],
      });
      expect(names(out)).toEqual([["custom_1", "Rose"]]);
      expect(out.meta.clocks).toEqual({ custom_1: 1 });
    });
  });

  it("does not send a deletion made signed out, nor anything turned away before", () => {
    const out = adopt({
      local: [theme("custom_1", { name: "Rose" })],
      clocks: { custom_1: 900, gone: 950 },
      over: { tombstones: { gone: 950 }, rejected: ["custom_1"], base: { x: 1 } },
    });
    expect(out.meta).toEqual({
      ...meta({ base: { x: 1 } }),
      clocks: { custom_1: 900 },
      tombstones: {},
      rejected: [],
    });
    expect(buildSyncPayload({ themes: out.themes, meta: out.meta }).themes).toEqual([
      expect.objectContaining({ id: "custom_1" }),
    ]);
  });

  it("is settled after one pass: a second pass changes nothing more", () => {
    const first = adopt({
      local: [
        theme("custom_1", { name: "Rose", backgroundColor: "#111111" }),
        theme("custom_2", { name: "Lily" }),
      ],
      clocks: { custom_1: 900, custom_2: 901 },
      account: [theme("acc_1", { name: "Rose" }), theme("acc_2", { name: "Lily" })],
    });
    const second = adoptSignedOutThemes({
      themes: first.themes,
      meta: first.meta,
      accountThemes: [theme("acc_1", { name: "Rose" }), theme("acc_2", { name: "Lily" })],
    });
    expect(second.themes).toEqual(first.themes);
    expect(second.meta).toEqual(first.meta);
    expect(second.wear).toEqual({});
  });
});

describe("unsentThemeIds", () => {
  const photoTheme = (id, over = {}) =>
    theme(id, { backgroundType: "image", backgroundImage: `${id}.jpg`, ...over });

  it("names a theme with a change waiting to go up", () => {
    expect(
      unsentThemeIds({ themes: [theme("a"), theme("b")], meta: meta({ clocks: { a: 5 } }) })
    ).toEqual(["a"]);
  });

  it("names a theme the account had no room for", () => {
    expect(
      unsentThemeIds({ themes: [theme("a"), theme("b")], meta: meta({ rejected: ["b"] }) })
    ).toEqual(["b"]);
  });

  it("names a theme whose own photo has not reached the account", () => {
    expect(unsentThemeIds({ themes: [photoTheme("a")], meta: meta() })).toEqual(["a"]);
  });

  it("names nothing when everything is on the account", () => {
    const themes = [
      theme("a"),
      photoTheme("b", { backgroundImageId: "img-b" }),
      // A preset's file is the catalog's, never uploaded.
      photoTheme("c", { backgroundPresetId: "dawn" }),
    ];
    expect(unsentThemeIds({ themes, meta: meta({ base: { a: 1, b: 1, c: 1 } }) })).toEqual([]);
  });

  it("names each theme once, however many reasons it has", () => {
    expect(
      unsentThemeIds({
        themes: [photoTheme("a")],
        meta: meta({ clocks: { a: 5 }, rejected: ["a"] }),
      })
    ).toEqual(["a"]);
  });

  it("ignores clocks and refusals for themes no longer on the phone", () => {
    expect(
      unsentThemeIds({
        themes: [theme("a")],
        meta: meta({ clocks: { gone: 5 }, rejected: ["also-gone"], lastSyncedAt: 7 }),
      })
    ).toEqual([]);
  });

  it("names a deletion the account has not confirmed", () => {
    expect(
      unsentThemeIds({
        themes: [theme("a")],
        meta: meta({ clocks: { gone: 5 }, tombstones: { gone: 5 }, lastSyncedAt: 7 }),
      })
    ).toEqual(["gone"]);
  });

  it("does not name a deletion made before the first sync — the account never had it", () => {
    expect(
      unsentThemeIds({
        themes: [theme("a")],
        meta: meta({ clocks: { gone: 5 }, tombstones: { gone: 5 }, lastSyncedAt: 0 }),
      })
    ).toEqual([]);
  });

  it("names a theme with a change and a deletion once", () => {
    expect(
      unsentThemeIds({
        themes: [theme("a")],
        meta: meta({ clocks: { a: 5 }, tombstones: { a: 5 }, lastSyncedAt: 7 }),
      })
    ).toEqual(["a"]);
  });

  it("copes with no themes and no bookkeeping", () => {
    expect(unsentThemeIds({ themes: undefined, meta: undefined })).toEqual([]);
    expect(unsentThemeIds({ themes: [theme("a")], meta: undefined })).toEqual([]);
  });
});
