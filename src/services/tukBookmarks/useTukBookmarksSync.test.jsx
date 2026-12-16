/* eslint-env jest */
import React from "react";
import { Provider } from "react-redux";

import { configureStore } from "@reduxjs/toolkit";
import { act, render } from "@testing-library/react-native";

import * as actionTypes from "@common/actions/actionTypes";
import rootReducer from "@common/reducer";

import useTukBookmarksSync, { FEATURE } from "./useTukBookmarksSync";

// The store is REAL (the app's reducer), so the outbox, the clocks and the
// saved Tuks behave exactly as on a phone; only the network is mocked.
// setupTests replaces react-redux with a static stub app-wide; this suite
// needs one wired to a live store.
jest.mock("react-redux", () => require("@common/test-utils/mocks/storeRedux").mock);

const mockApi = {
  putTukBookmark: jest.fn(),
  deleteTukBookmark: jest.fn(),
  syncTukBookmarks: jest.fn(),
};
jest.mock("../tukBookmarksApi", () => ({
  putTukBookmark: (...a) => mockApi.putTukBookmark(...a),
  deleteTukBookmark: (...a) => mockApi.deleteTukBookmark(...a),
  syncTukBookmarks: (...a) => mockApi.syncTukBookmarks(...a),
}));
const mockRegister = jest.fn(() => () => {});
jest.mock("../sync/syncRegistry", () => ({
  OUTCOME_DONE: "done",
  OUTCOME_RETRY: "retry",
  OUTCOME_CONFLICT: "conflict",
  OUTCOME_FATAL: "fatal",
  registerSyncFeature: (...a) => mockRegister(...a),
}));
jest.mock("@common", () => ({ logMessage: jest.fn() }));
jest.mock("@common/actions", () => {
  const types = jest.requireActual("@common/actions/actionTypes");
  return {
    clearSyncFeature: (feature) => ({ type: types.CLEAR_SYNC_FEATURE, payload: { feature } }),
    enqueueSyncOp: (op) => ({ type: types.ENQUEUE_SYNC_OP, payload: op }),
    mergeTukBookmarksSyncMeta: (patch) => ({
      type: types.MERGE_TUK_BOOKMARKS_SYNC_META,
      payload: patch,
    }),
    setTukBookmarks: (byBani) => ({ type: types.SET_TUK_BOOKMARKS, payload: byBani }),
  };
});

const tuk = (elementId, over = {}) => ({
  baniId: 2,
  baniTitle: "ਜਪੁਜੀ ਸਾਹਿਬ",
  elementId: String(elementId),
  sequence: "3",
  tukText: "ਆਦਿ ਸਚੁ ਜੁਗਾਦਿ ਸਚੁ ॥",
  savedAt: 1_000,
  ...over,
});
const wireOf = (t) => ({
  baniId: t.baniId,
  baniTitle: t.baniTitle,
  sequence: Number(t.sequence),
  text: t.tukText,
  savedAt: t.savedAt,
});
const row = (verseId, over = {}) => ({
  verseId,
  baniId: 2,
  baniTitle: "ਜਪੁਜੀ ਸਾਹਿਬ",
  sequence: 3,
  text: "ਆਦਿ ਸਚੁ ਜੁਗਾਦਿ ਸਚੁ ॥",
  savedAt: 1_000,
  updatedAt: 50,
  ...over,
});

const save = (t) => ({ type: actionTypes.ADD_TUK_BOOKMARK, payload: t });
const remove = (elementId) => ({
  type: actionTypes.REMOVE_TUK_BOOKMARK,
  payload: { baniId: 2, elementId },
});

const makeStore = () =>
  configureStore({
    reducer: rootReducer,
    middleware: (gdm) => gdm({ serializableCheck: false, immutableCheck: false }),
  });

const Host = () => {
  useTukBookmarksSync();
  return null;
};

const signIn = (store) =>
  store.dispatch({
    type: actionTypes.SET_AUTH_SESSION,
    value: { user: { email: "a@x" }, expiresAt: null },
  });

const mount = async (store) => {
  render(
    <Provider store={store}>
      <Host />
    </Provider>
  );
  await act(async () => {
    await Promise.resolve();
  });
  return mockRegister.mock.calls[mockRegister.mock.calls.length - 1][1];
};

const ops = (store) => Object.values(store.getState().syncOutbox.ops);
const meta = (store) => store.getState().tukBookmarksSync;

const emptySync = { tukBookmarks: [], deletedVerseIds: [], rejectedVerseIds: [], syncedAt: 1 };

describe("useTukBookmarksSync", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockApi.syncTukBookmarks.mockResolvedValue({ ok: true, status: 200, data: emptySync });
  });

  it("registers the saved-Tuk feature", async () => {
    await mount(makeStore());
    expect(mockRegister).toHaveBeenCalledWith(FEATURE, expect.any(Object));
  });

  it("turns a save and a removal into stamped outbox ops", async () => {
    const store = makeStore();
    signIn(store);
    await mount(store);

    await act(async () => {
      store.dispatch(save(tuk(14)));
    });
    const [upsert] = ops(store);
    expect(upsert).toMatchObject({ feature: FEATURE, kind: "upsert", key: 14 });
    expect(upsert.payload).toEqual({ wire: wireOf(tuk(14)), at: expect.any(Number) });
    expect(meta(store).clocks[14]).toBe(upsert.payload.at);

    await act(async () => {
      store.dispatch(remove("14"));
    });
    // A queued op for the same verse is replaced, not stacked.
    expect(ops(store).map((o) => [o.kind, o.key])).toEqual([["delete", 14]]);
    expect(meta(store).tombstones[14]).toEqual({
      deletedAt: expect.any(Number),
      wire: wireOf(tuk(14)),
    });

    await act(async () => {
      store.dispatch(save(tuk(14)));
    });
    expect(ops(store).map((o) => [o.kind, o.key])).toEqual([["upsert", 14]]);
    expect(meta(store).tombstones).toEqual({});
  });

  it("does not send the outgoing account's Tuks to the next one as removals", async () => {
    const store = makeStore();
    signIn(store);
    await mount(store);
    await act(async () => {
      store.dispatch(save(tuk(14)));
    });
    await act(async () => {
      store.dispatch({ type: actionTypes.CLEAR_USER_DATA });
    });
    expect(store.getState().tukBookmarks).toEqual({});
    expect(ops(store)).toEqual([]);
    expect(meta(store).tombstones).toEqual({});

    // The watcher is still live for the next account's own edits.
    await act(async () => {
      store.dispatch(save(tuk(15)));
    });
    expect(ops(store).map((o) => [o.kind, o.key])).toEqual([["upsert", 15]]);
  });

  it("does not queue a Tuk that names no verse", async () => {
    const store = makeStore();
    await mount(store);
    await act(async () => {
      store.dispatch(save(tuk("not-a-verse")));
    });
    expect(ops(store)).toEqual([]);
  });

  it("reconcile takes the account's Tuks without mistaking them for edits", async () => {
    mockApi.syncTukBookmarks.mockResolvedValue({
      ok: true,
      status: 200,
      data: {
        tukBookmarks: [row(14), row(900, { baniId: 21, baniTitle: "ਰਹਰਾਸਿ ਸਾਹਿਬ" })],
        deletedVerseIds: [],
        rejectedVerseIds: [],
        syncedAt: 70,
      },
    });
    const store = makeStore();
    store.dispatch(save(tuk(14)));
    signIn(store);
    const impl = await mount(store);

    let ok;
    await act(async () => {
      ok = await impl.reconcile();
    });
    expect(ok).toBe(true);
    expect(mockApi.syncTukBookmarks).toHaveBeenCalledWith({
      tukBookmarks: [{ verseId: 14, ...wireOf(tuk(14)), updatedAt: 1_000 }],
      lastSyncedAt: 0,
    });
    const state = store.getState();
    expect(Object.keys(state.tukBookmarks).sort()).toEqual(["2", "21"]);
    expect(state.tukBookmarks[21][0]).toMatchObject({ elementId: "900", sequence: "3" });
    expect(meta(store)).toMatchObject({ base: { 14: 50, 900: 50 }, lastSyncedAt: 70 });
    expect(ops(store)).toEqual([]);
  });

  it("keeps a Tuk saved while the sync was out, and queues it again", async () => {
    let answer;
    mockApi.syncTukBookmarks.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      })
    );
    const store = makeStore();
    signIn(store);
    const impl = await mount(store);

    let pending;
    await act(async () => {
      pending = impl.reconcile();
    });
    await act(async () => {
      store.dispatch(save(tuk(16)));
    });
    await act(async () => {
      answer({ ok: true, status: 200, data: emptySync });
      await pending;
    });
    expect(store.getState().tukBookmarks[2].map((t) => t.elementId)).toEqual(["16"]);
    expect(ops(store).map((o) => [o.kind, o.key])).toEqual([["upsert", 16]]);
  });

  it("drains ops with the right outcomes", async () => {
    const store = makeStore();
    signIn(store);
    const impl = await mount(store);
    const wire = wireOf(tuk(14));

    // The base clock is taken at SEND time.
    store.dispatch({
      type: actionTypes.MERGE_TUK_BOOKMARKS_SYNC_META,
      payload: { base: { 14: 7 }, clocks: { 14: 40 } },
    });
    mockApi.putTukBookmark.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: { updatedAt: 99 },
    });
    expect(await impl.drain({ kind: "upsert", key: 14, payload: { wire, at: 40 } })).toBe("done");
    expect(mockApi.putTukBookmark).toHaveBeenCalledWith(14, { ...wire, baseUpdatedAt: 7 });
    expect(meta(store).base[14]).toBe(99);
    expect(meta(store).clocks[14]).toBe(99);

    // A newer local change keeps its own clock.
    store.dispatch({
      type: actionTypes.MERGE_TUK_BOOKMARKS_SYNC_META,
      payload: { clocks: { 14: 500 } },
    });
    mockApi.putTukBookmark.mockResolvedValueOnce({
      ok: true,
      status: 200,
      data: { updatedAt: 120 },
    });
    await impl.drain({ kind: "upsert", key: 14, payload: { wire, at: 40 } });
    expect(meta(store).clocks[14]).toBe(500);
    expect(meta(store).base[14]).toBe(120);

    mockApi.putTukBookmark.mockResolvedValueOnce({ ok: false, status: 409 });
    expect(await impl.drain({ kind: "upsert", key: 14, payload: { wire } })).toBe("conflict");
    mockApi.putTukBookmark.mockResolvedValueOnce({ ok: false, status: 0 });
    expect(await impl.drain({ kind: "upsert", key: 14, payload: { wire } })).toBe("retry");
    mockApi.putTukBookmark.mockResolvedValueOnce({ ok: false, status: 401 });
    expect(await impl.drain({ kind: "upsert", key: 14, payload: { wire } })).toBe("retry");
    mockApi.putTukBookmark.mockResolvedValueOnce({ ok: false, status: 422 });
    expect(await impl.drain({ kind: "upsert", key: 14, payload: { wire } })).toBe("fatal");
    expect(await impl.drain({ kind: "upsert", key: 14 })).toBe("fatal");
    expect(await impl.drain({ kind: "unknown", key: 14, payload: { wire } })).toBe("fatal");

    store.dispatch({
      type: actionTypes.MERGE_TUK_BOOKMARKS_SYNC_META,
      payload: { tombstones: { 15: { deletedAt: 60, wire } }, clocks: { 15: 60 } },
    });
    mockApi.deleteTukBookmark.mockResolvedValueOnce({ ok: false, status: 404 });
    expect(await impl.drain({ kind: "delete", key: 15, payload: { wire, at: 60 } })).toBe("done");
    expect(meta(store).tombstones).toEqual({});
    expect(meta(store).clocks[15]).toBeUndefined();

    mockApi.deleteTukBookmark.mockResolvedValueOnce({ ok: false, status: 503 });
    expect(await impl.drain({ kind: "delete", key: 15, payload: { wire, at: 60 } })).toBe("retry");
  });

  it("does nothing while signed out", async () => {
    const store = makeStore();
    const impl = await mount(store);
    expect(await impl.reconcile()).toBe(false);
    expect(mockApi.syncTukBookmarks).not.toHaveBeenCalled();
  });

  it("reports a failed bulk sync and changes nothing", async () => {
    mockApi.syncTukBookmarks.mockResolvedValue({ ok: false, status: 503 });
    const store = makeStore();
    store.dispatch(save(tuk(14)));
    signIn(store);
    const impl = await mount(store);
    let ok;
    await act(async () => {
      ok = await impl.reconcile();
    });
    expect(ok).toBe(false);
    expect(store.getState().tukBookmarks[2]).toHaveLength(1);
  });
});
