/* eslint-env jest */
import {
  applySyncResult,
  buildSyncPayload,
  diffTuks,
  emptyTukBookmarksSync,
  flattenTuks,
  isSyncable,
  MAX_SYNC_TUKS,
  toWire,
  tukFromRow,
  verseIdOf,
} from "./syncModel";

const tuk = (elementId, over = {}) => ({
  baniId: 2,
  baniTitle: "ਜਪੁਜੀ ਸਾਹਿਬ",
  elementId: String(elementId),
  sequence: "3",
  tukText: "ਆਦਿ ਸਚੁ ਜੁਗਾਦਿ ਸਚੁ ॥\nTrue In The Primal Beginning.",
  savedAt: 1_000,
  ...over,
});

const row = (verseId, over = {}) => ({
  verseId,
  baniId: 2,
  baniTitle: "ਜਪੁਜੀ ਸਾਹਿਬ",
  sequence: 3,
  text: "ਆਦਿ ਸਚੁ ਜੁਗਾਦਿ ਸਚੁ ॥\nTrue In The Primal Beginning.",
  savedAt: 1_000,
  updatedAt: 5_000,
  ...over,
});

const meta = (over = {}) => ({ ...emptyTukBookmarksSync(), ...over });

const byBani = (...tuks) => {
  const map = {};
  tuks.forEach((t) => {
    const key = String(t.baniId);
    map[key] = [...(map[key] || []), t];
  });
  return map;
};

describe("verseIdOf", () => {
  it.each([
    ["14", 14],
    [14, 14],
    ["0", null],
    ["-3", null],
    ["1.5", null],
    ["abc", null],
    [undefined, null],
  ])("reads %p as %p", (elementId, expected) => {
    expect(verseIdOf({ elementId })).toBe(expected);
  });
});

describe("flattenTuks", () => {
  it("indexes every bani's Tuks by verse and skips any that names no verse", () => {
    const flat = flattenTuks({
      2: [tuk(14), tuk("x")],
      21: [tuk(900, { baniId: 21 })],
      bad: "not a list",
    });
    expect([...flat.keys()].sort()).toEqual([14, 900]);
  });

  it("is empty for no map", () => {
    expect(flattenTuks(undefined).size).toBe(0);
  });
});

describe("toWire", () => {
  it("keeps what the account stores, as the server's types", () => {
    expect(toWire(tuk(14, { baniTitle: "  ਜਪੁਜੀ ਸਾਹਿਬ  " }))).toEqual({
      baniId: 2,
      baniTitle: "ਜਪੁਜੀ ਸਾਹਿਬ",
      sequence: 3,
      text: "ਆਦਿ ਸਚੁ ਜੁਗਾਦਿ ਸਚੁ ॥\nTrue In The Primal Beginning.",
      savedAt: 1_000,
    });
  });

  it("sends no position for a Tuk without one", () => {
    expect(toWire(tuk(14, { sequence: null })).sequence).toBeNull();
    expect(toWire(tuk(14, { sequence: "" })).sequence).toBeNull();
  });

  it("refuses to sync a Tuk the server would reject", () => {
    expect(isSyncable(toWire(tuk(14)))).toBe(true);
    expect(isSyncable(toWire(tuk(14, { tukText: "  " })))).toBe(false);
    expect(isSyncable(toWire(tuk(14, { baniTitle: "" })))).toBe(false);
    expect(isSyncable(toWire(tuk(14, { baniId: undefined })))).toBe(false);
  });
});

describe("diffTuks", () => {
  it("finds saves, edits and removals by verse", () => {
    const { upserts, deletes } = diffTuks(
      byBani(tuk(14), tuk(15)),
      byBani(tuk(14, { savedAt: 2_000 }), tuk(16))
    );
    expect(upserts.map((u) => u.verseId).sort()).toEqual([14, 16]);
    expect(deletes).toEqual([{ verseId: 15, wire: toWire(tuk(15)) }]);
  });

  it("sees no change when only the order moved", () => {
    expect(diffTuks(byBani(tuk(14), tuk(15)), byBani(tuk(15), tuk(14)))).toEqual({
      upserts: [],
      deletes: [],
    });
  });

  it("leaves out a Tuk the server would refuse", () => {
    expect(diffTuks({}, byBani(tuk(14, { tukText: "" }))).upserts).toEqual([]);
  });
});

describe("buildSyncPayload", () => {
  it("sends a Tuk the account has never seen, at its save time", () => {
    const body = buildSyncPayload({ byBani: byBani(tuk(14)), meta: meta({ lastSyncedAt: 9 }) });
    expect(body).toEqual({
      tukBookmarks: [{ verseId: 14, ...toWire(tuk(14)), updatedAt: 1_000 }],
      lastSyncedAt: 9,
    });
  });

  it("does not resend a Tuk the account already holds at this clock", () => {
    const body = buildSyncPayload({
      byBani: byBani(tuk(14), tuk(15)),
      meta: meta({ clocks: { 14: 5_000, 15: 7_000 }, base: { 14: 5_000, 15: 6_000 } }),
    });
    expect(body.tukBookmarks.map((t) => [t.verseId, t.updatedAt])).toEqual([[15, 7_000]]);
  });

  it("sends a removal with the line it removed", () => {
    const body = buildSyncPayload({
      byBani: {},
      meta: meta({ tombstones: { 15: { deletedAt: 8_000, wire: toWire(tuk(15)) } } }),
    });
    expect(body.tukBookmarks).toEqual([
      { verseId: 15, ...toWire(tuk(15)), updatedAt: 8_000, deletedAt: 8_000 },
    ]);
  });

  it("stays under the server's cap, newest first", () => {
    const many = Array.from({ length: MAX_SYNC_TUKS + 5 }, (_, i) =>
      tuk(i + 1, { savedAt: i + 1 })
    );
    const body = buildSyncPayload({ byBani: byBani(...many), meta: meta() });
    expect(body.tukBookmarks).toHaveLength(MAX_SYNC_TUKS);
    expect(body.tukBookmarks[0].verseId).toBe(MAX_SYNC_TUKS + 5);
  });
});

describe("tukFromRow", () => {
  it("rebuilds the Tuk the Reader would have saved", () => {
    expect(tukFromRow(row(14))).toEqual(tuk(14));
    expect(tukFromRow(row(14, { sequence: null })).sequence).toBeNull();
  });
});

describe("applySyncResult", () => {
  const result = (rows, over = {}) => ({
    tukBookmarks: rows,
    deletedVerseIds: [],
    rejectedVerseIds: [],
    syncedAt: 9_000,
    ...over,
  });

  it("takes the account's Tuks and clocks", () => {
    const applied = applySyncResult(result([row(14), row(900, { baniId: 21 })]), {
      byBani: {},
      meta: meta(),
      sent: [],
    });
    expect(applied.changed).toBe(true);
    expect(applied.byBani).toEqual({ 2: [tuk(14)], 21: [tuk(900, { baniId: 21 })] });
    expect(applied.meta).toEqual({
      clocks: { 14: 5_000, 900: 5_000 },
      tombstones: {},
      base: { 14: 5_000, 900: 5_000 },
      lastSyncedAt: 9_000,
    });
    expect(applied.pending).toEqual([]);
  });

  it("keeps the same map when nothing changed", () => {
    const local = byBani(tuk(14));
    const applied = applySyncResult(result([row(14)]), {
      byBani: local,
      meta: meta(),
      sent: [{ verseId: 14, updatedAt: 1_000 }],
    });
    expect(applied.changed).toBe(false);
    expect(applied.byBani).toBe(local);
  });

  it("drops a Tuk the account no longer has", () => {
    const applied = applySyncResult(result([], { deletedVerseIds: [14] }), {
      byBani: byBani(tuk(14)),
      meta: meta({ clocks: { 14: 5_000 }, base: { 14: 5_000 } }),
      sent: [],
    });
    expect(applied.byBani).toEqual({});
    expect(applied.meta.clocks).toEqual({});
  });

  it("takes another device's newer copy of a line", () => {
    const applied = applySyncResult(result([row(14, { text: "theirs", updatedAt: 8_000 })]), {
      byBani: byBani(tuk(14)),
      meta: meta({ clocks: { 14: 5_000 }, base: { 14: 5_000 } }),
      sent: [],
    });
    expect(applied.byBani[2][0].tukText).toBe("theirs");
  });

  it("forgets a removal the account has honoured", () => {
    const applied = applySyncResult(result([], { deletedVerseIds: [15] }), {
      byBani: {},
      meta: meta({ tombstones: { 15: { deletedAt: 8_000, wire: toWire(tuk(15)) } } }),
      sent: [{ verseId: 15, updatedAt: 8_000, deletedAt: 8_000 }],
    });
    expect(applied.meta.tombstones).toEqual({});
    expect(applied.pending).toEqual([]);
  });

  it("takes back a line another device saved after this one removed it", () => {
    const applied = applySyncResult(result([row(15, { updatedAt: 9_000 })]), {
      byBani: {},
      meta: meta({ tombstones: { 15: { deletedAt: 8_000, wire: toWire(tuk(15)) } } }),
      sent: [{ verseId: 15, updatedAt: 8_000, deletedAt: 8_000 }],
    });
    expect(applied.byBani[2].map((t) => t.elementId)).toEqual(["15"]);
    expect(applied.meta.tombstones).toEqual({});
  });

  describe("a change made while the request was out", () => {
    it("keeps a line saved after sending, and queues it again", () => {
      const applied = applySyncResult(result([]), {
        byBani: byBani(tuk(16, { savedAt: 9_500 })),
        meta: meta({ clocks: { 16: 9_500 } }),
        sent: [],
      });
      expect(applied.byBani[2].map((t) => t.elementId)).toEqual(["16"]);
      expect(applied.pending).toEqual([
        { verseId: 16, kind: "upsert", wire: toWire(tuk(16, { savedAt: 9_500 })), at: 9_500 },
      ]);
      expect(applied.meta.clocks[16]).toBe(9_500);
    });

    it("keeps a line edited after sending over the account's copy", () => {
      const applied = applySyncResult(result([row(14, { updatedAt: 6_000 })]), {
        byBani: byBani(tuk(14, { tukText: "mine, newer" })),
        meta: meta({ clocks: { 14: 7_000 }, base: { 14: 5_000 } }),
        sent: [{ verseId: 14, updatedAt: 6_500 }],
      });
      expect(applied.byBani[2][0].tukText).toBe("mine, newer");
      expect(applied.meta.base[14]).toBe(6_000);
      expect(applied.pending.map((p) => [p.verseId, p.kind])).toEqual([[14, "upsert"]]);
    });

    it("keeps a removal made after sending, and queues it again", () => {
      const applied = applySyncResult(result([row(14)]), {
        byBani: {},
        meta: meta({
          clocks: { 14: 9_500 },
          base: { 14: 5_000 },
          tombstones: { 14: { deletedAt: 9_500, wire: toWire(tuk(14)) } },
        }),
        sent: [{ verseId: 14, updatedAt: 1_000 }],
      });
      expect(applied.byBani).toEqual({});
      expect(applied.meta.tombstones[14].deletedAt).toBe(9_500);
      expect(applied.pending.map((p) => [p.verseId, p.kind])).toEqual([[14, "delete"]]);
    });

    it("keeps a line that was over the payload cap for the next sync", () => {
      const applied = applySyncResult(result([]), {
        byBani: byBani(tuk(17)),
        meta: meta(),
        sent: [],
      });
      expect(applied.byBani[2].map((t) => t.elementId)).toEqual(["17"]);
      expect(applied.pending.map((p) => p.verseId)).toEqual([17]);
    });
  });

  it("keeps a Tuk the server would refuse on this phone without queueing it", () => {
    const applied = applySyncResult(result([]), {
      byBani: byBani(tuk(18, { baniTitle: "" })),
      meta: meta(),
      sent: [],
    });
    expect(applied.byBani[2].map((t) => t.elementId)).toEqual(["18"]);
    expect(applied.pending).toEqual([]);
  });

  it("orders each bani's Tuks newest save first", () => {
    const applied = applySyncResult(
      result([
        row(14, { savedAt: 1_000 }),
        row(15, { savedAt: 3_000 }),
        row(16, { savedAt: 2_000 }),
      ]),
      { byBani: {}, meta: meta(), sent: [] }
    );
    expect(applied.byBani[2].map((t) => t.elementId)).toEqual(["15", "16", "14"]);
  });
});
