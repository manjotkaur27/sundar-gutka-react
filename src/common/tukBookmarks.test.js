/* eslint-env jest */
import * as actionTypes from "./actions/actionTypes";
import rootReducer from "./reducer";

// The action creators, built from their types: importing ./actions pulls the
// analytics layer in behind it, which jest cannot load.
const addTukBookmark = (payload) => ({ type: actionTypes.ADD_TUK_BOOKMARK, payload });
const removeTukBookmark = (baniId, elementId) => ({
  type: actionTypes.REMOVE_TUK_BOOKMARK,
  payload: { baniId, elementId },
});
const toggleNanakshahiCalendar = (value) => ({
  type: actionTypes.TOGGLE_NANAKSHAHI_CALENDAR,
  value,
});

// Each bani's saved reading position, keyed by bani:
// { [baniId]: [{ elementId, tukText, … }] }, one line per bani.
const reduce = (actions, state = rootReducer(undefined, { type: "@@INIT" })) =>
  actions.reduce((s, a) => rootReducer(s, a), state);

const tuk = (baniId, elementId, tukText = "ਵਾਹਿਗੁਰੂ") => ({ baniId, elementId, tukText });

describe("tukBookmarks", () => {
  it("starts empty", () => {
    expect(reduce([]).tukBookmarks).toEqual({});
  });

  it("files a line under its bani", () => {
    const { tukBookmarks } = reduce([addTukBookmark(tuk(1, "a"))]);
    expect(tukBookmarks["1"].map((b) => b.elementId)).toEqual(["a"]);
  });

  it("replaces the bani's saved line with the newly saved one", () => {
    const { tukBookmarks } = reduce([addTukBookmark(tuk(1, "a")), addTukBookmark(tuk(1, "b"))]);
    expect(tukBookmarks["1"].map((b) => b.elementId)).toEqual(["b"]);
  });

  it("takes a re-saved line's new copy", () => {
    const { tukBookmarks } = reduce([
      addTukBookmark(tuk(1, "a", "old")),
      addTukBookmark(tuk(1, "a", "new")),
    ]);
    expect(tukBookmarks["1"]).toHaveLength(1);
    expect(tukBookmarks["1"][0].tukText).toBe("new");
  });

  it("keeps each bani's saved line apart", () => {
    const { tukBookmarks } = reduce([addTukBookmark(tuk(1, "a")), addTukBookmark(tuk(2, "a"))]);
    expect(Object.keys(tukBookmarks).sort()).toEqual(["1", "2"]);
  });

  it("removes the saved line, matching ids whether stored as number or string", () => {
    const { tukBookmarks } = reduce([addTukBookmark(tuk(1, 7)), removeTukBookmark("1", "7")]);
    expect(tukBookmarks).toEqual({});
  });

  it("leaves the saved line when asked to remove a different one", () => {
    const { tukBookmarks } = reduce([addTukBookmark(tuk(1, 8)), removeTukBookmark(1, 7)]);
    expect(tukBookmarks["1"].map((b) => b.elementId)).toEqual([8]);
  });

  it.each([
    ["no bani", addTukBookmark({ elementId: "a" })],
    ["no line", addTukBookmark({ baniId: 1 })],
    ["nothing at all", addTukBookmark(undefined)],
    ["a removal with no line", removeTukBookmark(1, undefined)],
  ])("ignores %s", (_, action) => {
    const before = reduce([addTukBookmark(tuk(1, "a"))]);
    expect(rootReducer(before, action).tukBookmarks).toBe(before.tukBookmarks);
  });

  it("takes the account's whole map after a sync", () => {
    const synced = { 2: [tuk(2, "14")] };
    const { tukBookmarks } = reduce([
      addTukBookmark(tuk(1, "a")),
      { type: actionTypes.SET_TUK_BOOKMARKS, payload: synced },
    ]);
    expect(tukBookmarks).toBe(synced);
  });

  it("ignores a sync result that is not a map", () => {
    const before = reduce([addTukBookmark(tuk(1, "a"))]);
    const after = rootReducer(before, { type: actionTypes.SET_TUK_BOOKMARKS, payload: null });
    expect(after.tukBookmarks).toBe(before.tukBookmarks);
  });
});

describe("tukBookmarksSync", () => {
  const merge = (payload) => ({ type: actionTypes.MERGE_TUK_BOOKMARKS_SYNC_META, payload });
  const removal = { deletedAt: 8, wire: { baniId: 1 } };

  it("merges clocks, tombstones and bases, and removes on request", () => {
    let s = reduce([merge({ clocks: { 14: 5 }, base: { 14: 4 }, tombstones: { 15: removal } })]);
    expect(s.tukBookmarksSync).toEqual({
      clocks: { 14: 5 },
      tombstones: { 15: removal },
      base: { 14: 4 },
      lastSyncedAt: 0,
    });
    s = reduce([merge({ removeTombstones: [15], removeClocks: [14], lastSyncedAt: 9 })], s);
    expect(s.tukBookmarksSync).toEqual({ clocks: {}, tombstones: {}, base: {}, lastSyncedAt: 9 });
  });

  it("replace swaps the whole record", () => {
    const s = reduce([merge({ clocks: { 14: 5 } }), merge({ replace: { base: { 16: 1 } } })]);
    expect(s.tukBookmarksSync).toEqual({
      clocks: {},
      tombstones: {},
      base: { 16: 1 },
      lastSyncedAt: 0,
    });
  });

  it("goes, with the Tuks themselves, when a different account signs in", () => {
    const s = reduce([
      addTukBookmark(tuk(1, "14")),
      merge({ clocks: { 14: 5 } }),
      { type: actionTypes.CLEAR_USER_DATA },
    ]);
    expect(s.tukBookmarks).toEqual({});
    expect(s.tukBookmarksSync.clocks).toEqual({});
  });
});

describe("isNanakshahiCalendar", () => {
  it("is off by default", () => {
    expect(reduce([]).isNanakshahiCalendar).toBe(false);
  });

  it("follows the toggle, as a boolean", () => {
    expect(reduce([toggleNanakshahiCalendar(true)]).isNanakshahiCalendar).toBe(true);
    expect(reduce([toggleNanakshahiCalendar(1)]).isNanakshahiCalendar).toBe(true);
    expect(
      reduce([toggleNanakshahiCalendar(true), toggleNanakshahiCalendar(false)])
    ).toHaveProperty("isNanakshahiCalendar", false);
  });
});
