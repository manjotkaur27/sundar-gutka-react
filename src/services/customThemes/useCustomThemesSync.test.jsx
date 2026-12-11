/* eslint-env jest */
import React from "react";
import { Provider } from "react-redux";

import { configureStore } from "@reduxjs/toolkit";
import { act, render } from "@testing-library/react-native";

import * as actionTypes from "@common/actions/actionTypes";
import { toWire } from "@common/customThemes/syncModel";
import rootReducer from "@common/reducer";
import { clearingAccountData } from "@common/sync/accountBoundary";

import useSettingsSync, { ENQUEUE_DEBOUNCE_MS } from "../settings/useSettingsSync";

import useCustomThemesSync, { FEATURE } from "./useCustomThemesSync";

// The store is REAL (the app's reducer), so the outbox, the clocks, the saved
// themes and the applied one behave exactly as on a phone; only the network
// and the file system are mocked.
jest.mock("react-redux", () => require("@common/test-utils/mocks/storeRedux").mock);

const mockApi = {
  putCustomTheme: jest.fn(),
  deleteCustomTheme: jest.fn(),
  syncCustomThemes: jest.fn(),
  uploadThemeImage: jest.fn(),
  downloadThemeImage: jest.fn(),
};
jest.mock("../customThemesApi", () => ({
  putCustomTheme: (...a) => mockApi.putCustomTheme(...a),
  deleteCustomTheme: (...a) => mockApi.deleteCustomTheme(...a),
  syncCustomThemes: (...a) => mockApi.syncCustomThemes(...a),
  uploadThemeImage: (...a) => mockApi.uploadThemeImage(...a),
  downloadThemeImage: (...a) => mockApi.downloadThemeImage(...a),
}));
// The settings sync, mounted beside this one where a test needs to see what it
// records of the applied theme.
jest.mock("../settingsApi", () => ({
  putSetting: jest.fn(() => Promise.resolve({ ok: true, status: 200, data: {} })),
  syncSettings: jest.fn(),
}));
const mockRegister = jest.fn(() => () => {});
jest.mock("../sync/syncRegistry", () => ({
  OUTCOME_DONE: "done",
  OUTCOME_RETRY: "retry",
  OUTCOME_CONFLICT: "conflict",
  OUTCOME_FATAL: "fatal",
  registerSyncFeature: (...a) => mockRegister(...a),
}));
const mockToast = jest.fn();
jest.mock("@common", () => ({
  constant: { Default: "Default" },
  logMessage: jest.fn(),
  showErrorToast: (...a) => mockToast(...a),
  STRINGS: {
    theme_photo_refused: "refused",
    image_import_failed: "unusable",
    theme_photo_limit: "limit",
  },
}));
jest.mock("@common/actions", () => {
  const types = jest.requireActual("@common/actions/actionTypes");
  return {
    applyTheme: (value) => ({ type: types.SET_THEME, value }),
    clearSyncFeature: (feature) => ({
      type: types.CLEAR_SYNC_FEATURE,
      payload: { feature },
    }),
    enqueueSyncOp: (op) => ({ type: types.ENQUEUE_SYNC_OP, payload: op }),
    mergeCustomThemesSyncMeta: (patch) => ({
      type: types.MERGE_CUSTOM_THEMES_SYNC_META,
      payload: patch,
    }),
    mergeSettingsSyncMeta: (patch) => ({ type: types.MERGE_SETTINGS_SYNC_META, payload: patch }),
    setCustomTheme: (value) => ({ type: types.SET_CUSTOM_THEME, value }),
  };
});
const mockFiles = new Set();
const mockDiscard = jest.fn(() => Promise.resolve());
let mockStamp = 0;
jest.mock("@theme/reader/customThemeImage", () => ({
  ...jest.requireActual("@theme/reader/customThemeImage"),
  themeImagePath: (name) => `/docs/theme-backgrounds/${name}`,
  themeImageExists: (name) => Promise.resolve(mockFiles.has(name)),
  reserveThemeImage: () => {
    mockStamp += 1;
    const name = `bg-dl${mockStamp}.jpg`;
    return Promise.resolve({ name, path: `/docs/theme-backgrounds/${name}` });
  },
  discardThemeImage: (...a) => mockDiscard(...a),
}));

const theme = (id, over = {}) => ({
  id,
  name: id,
  backgroundType: "solid",
  backgroundColor: "#202830",
  ...over,
});
const row = (t, updatedAt) => ({ id: t.id, ...toWire(t), updatedAt });
const answer = (themes = [], over = {}) => ({
  ok: true,
  status: 200,
  data: {
    themes,
    deletedThemeIds: [],
    rejectedThemeIds: [],
    syncedAt: 99,
    ...over,
  },
});

// A phone that has synced with the account before, unless `fresh`: one that
// never has — a first sign-in, or the first after a sign-out — reads the
// account before sending anything (see "meeting the account" below).
const makeStore = ({ fresh = false } = {}) => {
  const store = configureStore({
    reducer: rootReducer,
    middleware: (gdm) => gdm({ serializableCheck: false, immutableCheck: false }),
  });
  if (!fresh) {
    store.dispatch({
      type: actionTypes.MERGE_CUSTOM_THEMES_SYNC_META,
      payload: { lastSyncedAt: 1 },
    });
  }
  return store;
};

const Host = () => {
  useCustomThemesSync();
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

const save = (store, t) =>
  act(async () => {
    store.dispatch({ type: actionTypes.SAVE_CUSTOM_THEME, value: t });
  });

const ops = (store) => Object.values(store.getState().syncOutbox.ops);
const themes = (store) => store.getState().savedCustomThemes;
const settle = () =>
  act(async () => {
    for (let i = 0; i < 6; i += 1) await Promise.resolve(); // eslint-disable-line no-await-in-loop
  });

describe("useCustomThemesSync", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFiles.clear();
    mockApi.syncCustomThemes.mockResolvedValue(answer());
    mockApi.putCustomTheme.mockResolvedValue({
      ok: true,
      status: 200,
      data: { updatedAt: 500 },
    });
    mockApi.deleteCustomTheme.mockResolvedValue({
      ok: true,
      status: 204,
      data: null,
    });
    mockApi.downloadThemeImage.mockResolvedValue(200);
  });

  it("registers the custom themes feature", async () => {
    await mount(makeStore());
    expect(mockRegister).toHaveBeenCalledWith(FEATURE, expect.any(Object));
  });

  describe("a change on this phone", () => {
    it("becomes a stamped upsert, and a deletion a tombstone", async () => {
      const store = makeStore();
      await mount(store);
      await save(store, theme("custom_1"));
      expect(ops(store).map((o) => [o.kind, o.key])).toEqual([["upsert", "custom_1"]]);
      expect(store.getState().customThemesSync.clocks.custom_1).toEqual(expect.any(Number));

      await act(async () => {
        store.dispatch({
          type: actionTypes.DELETE_CUSTOM_THEME,
          value: "custom_1",
        });
      });
      expect(ops(store).some((o) => o.kind === "delete" && o.key === "custom_1")).toBe(true);
      expect(store.getState().customThemesSync.tombstones.custom_1).toEqual(expect.any(Number));
    });

    it("is stamped after the account's clock for the version it was made on, even on a slow clock", async () => {
      const store = makeStore();
      await mount(store);
      const ahead = Date.now() + 60 * 60 * 1000;
      store.dispatch({
        type: actionTypes.MERGE_CUSTOM_THEMES_SYNC_META,
        payload: { base: { custom_1: ahead } },
      });
      await save(store, theme("custom_1"));
      expect(store.getState().customThemesSync.clocks.custom_1).toBe(ahead + 1);
    });

    it("a deletion on a full account sends a theme it turned away, behind the deletion", async () => {
      const store = makeStore();
      const onAccount = Array.from({ length: 100 }, (_, i) => theme(`custom_${i}`));
      onAccount.forEach((t) => store.dispatch({ type: actionTypes.SAVE_CUSTOM_THEME, value: t }));
      store.dispatch({ type: actionTypes.SAVE_CUSTOM_THEME, value: theme("custom_extra") });
      store.dispatch({
        type: actionTypes.MERGE_CUSTOM_THEMES_SYNC_META,
        payload: {
          replace: {
            base: Object.fromEntries(onAccount.map((t) => [t.id, 1])),
            rejected: ["custom_extra"],
          },
        },
      });
      await mount(store);
      await act(async () => {
        store.dispatch({ type: actionTypes.DELETE_CUSTOM_THEME, value: "custom_0" });
      });
      expect(ops(store).map((o) => [o.kind, o.key])).toEqual([
        ["delete", "custom_0"],
        ["upsert", "custom_extra"],
      ]);
      const meta = store.getState().customThemesSync;
      expect(meta.clocks.custom_extra).toEqual(expect.any(Number));
      expect(meta.rejected).toEqual([]);
    });

    it("is not the account's own copy arriving, nor a sign-out wiping the themes", async () => {
      const store = makeStore();
      await save(store, theme("custom_1"));
      await mount(store);
      await act(async () => {
        clearingAccountData(() => store.dispatch({ type: actionTypes.CLEAR_USER_DATA }));
      });
      // The themes leave with the account; their going is not a deletion of
      // them from it.
      expect(themes(store)).toEqual([]);
      expect(ops(store)).toEqual([]);
      expect(store.getState().customThemesSync.tombstones).toEqual({});
    });
  });

  describe("sending one theme", () => {
    it("puts the freshest copy with the base it last saw, and spends its clock", async () => {
      const store = makeStore();
      signIn(store);
      const impl = await mount(store);
      await save(store, theme("custom_1"));
      store.dispatch({
        type: actionTypes.MERGE_CUSTOM_THEMES_SYNC_META,
        payload: { base: { custom_1: 400 } },
      });
      await act(async () => {
        await expect(impl.drain({ kind: "upsert", key: "custom_1" })).resolves.toBe("done");
      });
      expect(mockApi.putCustomTheme).toHaveBeenCalledWith("custom_1", {
        ...toWire(themes(store)[0]),
        baseUpdatedAt: 400,
      });
      expect(store.getState().customThemesSync.base.custom_1).toBe(500);
      expect(store.getState().customThemesSync.clocks.custom_1).toBeUndefined();
    });

    it("moves an edit made while it was on the wire past the account's new clock", async () => {
      const store = makeStore();
      signIn(store);
      const impl = await mount(store);
      await save(store, theme("custom_1"));
      const later = Date.now() + 60 * 60 * 1000;
      let respond;
      mockApi.putCustomTheme.mockReturnValueOnce(
        new Promise((resolve) => {
          respond = resolve;
        })
      );
      let sending;
      await act(async () => {
        sending = impl.drain({ kind: "upsert", key: "custom_1" });
      });
      await save(store, theme("custom_1", { name: "edited on the way" }));
      await act(async () => {
        respond({ ok: true, status: 200, data: { updatedAt: later } });
        await sending;
      });
      const meta = store.getState().customThemesSync;
      expect(meta.base.custom_1).toBe(later);
      expect(meta.clocks.custom_1).toBe(later + 1);
    });

    it("hands a conflict to the bulk sync and a dropped connection to a retry", async () => {
      const store = makeStore();
      const impl = await mount(store);
      await save(store, theme("custom_1"));
      mockApi.putCustomTheme.mockResolvedValueOnce({ ok: false, status: 409 });
      await expect(impl.drain({ kind: "upsert", key: "custom_1" })).resolves.toBe("conflict");
      mockApi.putCustomTheme.mockResolvedValueOnce({ ok: false, status: 0 });
      await expect(impl.drain({ kind: "upsert", key: "custom_1" })).resolves.toBe("retry");
    });

    it("uploads the theme's photo first and sends the account's id with it", async () => {
      const store = makeStore();
      const impl = await mount(store);
      await save(
        store,
        theme("custom_1", {
          backgroundType: "image",
          backgroundImage: "bg-1.jpg",
        })
      );
      mockApi.uploadThemeImage.mockResolvedValue({
        ok: true,
        status: 201,
        data: { id: "img-1" },
      });
      await act(async () => {
        await impl.drain({ kind: "upsert", key: "custom_1" });
      });
      expect(mockApi.uploadThemeImage).toHaveBeenCalledWith("/docs/theme-backgrounds/bg-1.jpg");
      expect(mockApi.putCustomTheme.mock.calls[0][1].definition.backgroundImageId).toBe("img-1");
      expect(mockApi.putCustomTheme.mock.calls[0][1].definition).not.toHaveProperty(
        "backgroundImage"
      );
      expect(themes(store)[0]).toMatchObject({
        backgroundImage: "bg-1.jpg",
        backgroundImageId: "img-1",
      });
    });

    it("takes a refused photo off the theme, tells the user, and syncs the theme without it", async () => {
      const store = makeStore();
      const impl = await mount(store);
      await save(
        store,
        theme("custom_1", {
          backgroundType: "image",
          backgroundImage: "bg-1.jpg",
        })
      );
      mockApi.uploadThemeImage.mockResolvedValue({
        ok: false,
        status: 422,
        data: { code: "image_refused" },
      });
      await act(async () => {
        await impl.drain({ kind: "upsert", key: "custom_1" });
      });
      expect(mockToast).toHaveBeenCalledWith("refused");
      expect(themes(store)[0]).toMatchObject({
        backgroundType: "solid",
        backgroundImage: null,
      });
      expect(mockApi.putCustomTheme.mock.calls[0][1].definition.backgroundType).toBe("solid");
    });

    it("keeps a photo that cannot go up yet, and sends the theme meanwhile", async () => {
      const store = makeStore();
      const impl = await mount(store);
      await save(
        store,
        theme("custom_1", {
          backgroundType: "image",
          backgroundImage: "bg-1.jpg",
        })
      );
      mockApi.uploadThemeImage.mockResolvedValue({
        ok: false,
        status: 503,
        data: { code: "images_unavailable" },
      });
      await act(async () => {
        await impl.drain({ kind: "upsert", key: "custom_1" });
      });
      expect(mockToast).not.toHaveBeenCalled();
      expect(themes(store)[0]).toMatchObject({
        backgroundImage: "bg-1.jpg",
        backgroundImageId: null,
      });
      expect(mockApi.putCustomTheme).toHaveBeenCalledTimes(1);
    });

    it("tells the user once a session when the account is at its photo limit", async () => {
      const store = makeStore();
      const impl = await mount(store);
      await save(
        store,
        theme("custom_1", {
          backgroundType: "image",
          backgroundImage: "bg-1.jpg",
        })
      );
      mockApi.uploadThemeImage.mockResolvedValue({
        ok: false,
        status: 422,
        data: { code: "image_quota" },
      });
      await impl.drain({ kind: "upsert", key: "custom_1" });
      await impl.drain({ kind: "upsert", key: "custom_1" });
      expect(mockToast).toHaveBeenCalledTimes(1);
      expect(mockToast).toHaveBeenCalledWith("limit");
    });

    it("confirms a deletion, even one the account never had", async () => {
      const store = makeStore();
      const impl = await mount(store);
      store.dispatch({
        type: actionTypes.MERGE_CUSTOM_THEMES_SYNC_META,
        payload: { tombstones: { gone: 5 }, clocks: { gone: 5 } },
      });
      mockApi.deleteCustomTheme.mockResolvedValueOnce({
        ok: false,
        status: 404,
      });
      await expect(impl.drain({ kind: "delete", key: "gone" })).resolves.toBe("done");
      expect(store.getState().customThemesSync.tombstones).toEqual({});
      expect(store.getState().customThemesSync.clocks).toEqual({});
    });
  });

  describe("a bulk sync", () => {
    it("does nothing signed out", async () => {
      const impl = await mount(makeStore());
      await expect(impl.reconcile()).resolves.toBe(false);
      expect(mockApi.syncCustomThemes).not.toHaveBeenCalled();
    });

    it("sends this phone's changes and takes the account's list", async () => {
      const store = makeStore();
      signIn(store);
      const impl = await mount(store);
      await save(store, theme("custom_1", { name: "Mine" }));
      mockApi.syncCustomThemes.mockResolvedValue(
        answer([row(theme("custom_1", { name: "Mine" }), 600), row(theme("custom_9"), 610)])
      );
      await act(async () => {
        await impl.reconcile();
      });
      expect(mockApi.syncCustomThemes.mock.calls[0][0].themes).toEqual([
        expect.objectContaining({ id: "custom_1", name: "Mine" }),
      ]);
      expect(themes(store).map((t) => t.id)).toEqual(["custom_1", "custom_9"]);
      // The account's own copy arriving queues nothing.
      expect(ops(store)).toEqual([]);
      expect(store.getState().customThemesSync).toMatchObject({
        clocks: {},
        base: { custom_1: 600, custom_9: 610 },
        lastSyncedAt: 99,
      });
    });

    it("uploads waiting photos before the sync, so the theme goes up with its photo", async () => {
      const store = makeStore();
      await save(
        store,
        theme("custom_1", {
          backgroundType: "image",
          backgroundImage: "bg-1.jpg",
        })
      );
      signIn(store);
      const impl = await mount(store);
      mockApi.uploadThemeImage.mockResolvedValue({
        ok: true,
        status: 201,
        data: { id: "img-1" },
      });
      await act(async () => {
        await impl.reconcile();
      });
      const sent = mockApi.syncCustomThemes.mock.calls[0][0].themes[0];
      expect(sent.definition.backgroundImageId).toBe("img-1");
    });

    it("never offers a refused photo again", async () => {
      const store = makeStore();
      await save(
        store,
        theme("custom_1", { backgroundType: "image", backgroundImage: "bg-1.jpg" })
      );
      store.dispatch({
        type: actionTypes.THEME_IMAGE_REFUSED,
        payload: { backgroundImage: "bg-other.jpg" },
      });
      // As if the theme still held a refused file (an older copy, say).
      store.dispatch({
        type: actionTypes.THEME_IMAGE_REFUSED,
        payload: { backgroundImage: "bg-1.jpg" },
      });
      signIn(store);
      const impl = await mount(store);
      await act(async () => {
        await impl.reconcile();
      });
      expect(mockApi.uploadThemeImage).not.toHaveBeenCalled();
    });

    it("moves the app to its default theme when another device deleted the one it wears", async () => {
      const store = makeStore();
      signIn(store);
      store.dispatch({
        type: actionTypes.SET_CUSTOM_THEME,
        value: theme("custom_1"),
      });
      store.dispatch({ type: actionTypes.SET_THEME, value: "custom" });
      store.dispatch({
        type: actionTypes.MERGE_CUSTOM_THEMES_SYNC_META,
        payload: { replace: { base: { custom_1: 5 }, lastSyncedAt: 5 } },
      });
      const impl = await mount(store);
      mockApi.syncCustomThemes.mockResolvedValue(answer([], { deletedThemeIds: ["custom_1"] }));
      await act(async () => {
        await impl.reconcile();
      });
      expect(themes(store)).toEqual([]);
      expect(store.getState().customThemeConfig).toBeNull();
      expect(store.getState().theme).toBe("Default");
    });

    it("keeps an edit made while it was on the wire, and queues it", async () => {
      const store = makeStore();
      signIn(store);
      const impl = await mount(store);
      await save(store, theme("custom_1", { name: "First" }));
      let release;
      mockApi.syncCustomThemes.mockImplementation(
        () =>
          new Promise((resolve) => {
            release = () => resolve(answer([row(theme("custom_1", { name: "First" }), 600)]));
          })
      );
      let done;
      await act(async () => {
        done = impl.reconcile();
        await Promise.resolve();
      });
      // The user renames it while the request is out.
      await save(store, theme("custom_1", { name: "Second" }));
      await act(async () => {
        release();
        await done;
      });
      expect(themes(store)[0].name).toBe("Second");
      expect(store.getState().customThemesSync.clocks.custom_1).toEqual(expect.any(Number));
      expect(ops(store).map((o) => [o.kind, o.key])).toEqual([["upsert", "custom_1"]]);
    });
  });

  describe("meeting the account", () => {
    const SettingsHost = () => {
      useSettingsSync();
      return null;
    };
    // Both syncs, as the app runs them; returns this feature's registration.
    const mountWithSettings = async (store) => {
      render(
        <Provider store={store}>
          <Host />
          <SettingsHost />
        </Provider>
      );
      await act(async () => {
        await Promise.resolve();
      });
      return mockRegister.mock.calls.filter(([feature]) => feature === FEATURE).pop()[1];
    };
    const settingsSettle = () =>
      act(
        () =>
          new Promise((resolve) => {
            setTimeout(resolve, ENQUEUE_DEBOUNCE_MS + 50);
          })
      );

    // A phone as a sign-out leaves it, holding themes made since: never synced
    // with any account, each theme clocked (900, 901, …) by the edit that made
    // it. `wearing` is the theme the app has on.
    const signedOutPhone = (local, { wearing = null } = {}) => {
      const store = makeStore({ fresh: true });
      local.forEach((t) => store.dispatch({ type: actionTypes.SAVE_CUSTOM_THEME, value: t }));
      store.dispatch({
        type: actionTypes.MERGE_CUSTOM_THEMES_SYNC_META,
        payload: { clocks: Object.fromEntries(local.map((t, i) => [t.id, 900 + i])) },
      });
      if (wearing) {
        store.dispatch({ type: actionTypes.SET_CUSTOM_THEME, value: wearing });
        store.dispatch({ type: actionTypes.SET_THEME, value: "custom" });
      }
      signIn(store);
      return store;
    };
    // The account read answers with `account`; the sync after it with `then`.
    const accountHolds = (account, then = answer()) =>
      mockApi.syncCustomThemes
        .mockResolvedValueOnce(answer(account, { syncedAt: 50 }))
        .mockResolvedValueOnce(then);
    const body = (n) => mockApi.syncCustomThemes.mock.calls[n][0];
    const names = (store) => themes(store).map((t) => [t.id, t.name]);

    const rose = theme("custom_1", { name: "Rose", backgroundColor: "#111111" });
    const lily = theme("custom_2", { name: "Lily" });
    const accountRose = theme("acc_rose", { name: "Rose" });
    const accountLily = theme("acc_lily", { name: "Lily" });

    it("reads the account with nothing sent before sending this phone's themes", async () => {
      const store = signedOutPhone([rose]);
      const impl = await mount(store);
      accountHolds([]);
      await act(async () => {
        await expect(impl.reconcile()).resolves.toBe(true);
      });
      expect(mockApi.syncCustomThemes).toHaveBeenCalledTimes(2);
      expect(body(0)).toEqual({ themes: [], lastSyncedAt: 0 });
      expect(body(1).themes).toEqual([
        expect.objectContaining({ id: "custom_1", name: "Rose", updatedAt: 900 }),
      ]);
    });

    it("sends a theme that only shares a name renamed, and never one identical to the account's", async () => {
      const store = signedOutPhone([rose, lily]);
      const impl = await mount(store);
      accountHolds(
        [row(accountRose, 10), row(accountLily, 11)],
        answer([
          row(accountRose, 10),
          row(accountLily, 11),
          row({ ...rose, name: "Rose (2)" }, 600),
        ])
      );
      await act(async () => {
        await impl.reconcile();
      });
      expect(body(1).themes).toEqual([
        expect.objectContaining({ id: "custom_1", name: "Rose (2)", updatedAt: 900 }),
      ]);
      expect(names(store)).toEqual([
        ["custom_1", "Rose (2)"],
        ["acc_lily", "Lily"],
        ["acc_rose", "Rose"],
      ]);
      // Nothing left over to send: the dropped theme's queued upsert went with the sync.
      expect(ops(store)).toEqual([]);
      expect(store.getState().customThemesSync).toMatchObject({ clocks: {}, lastSyncedAt: 99 });
    });

    it("wears the account's copy of a theme it was wearing that gave way, and settings records it", async () => {
      const store = signedOutPhone([rose, lily], { wearing: lily });
      const impl = await mountWithSettings(store);
      accountHolds([row(accountLily, 11)], answer([row(accountLily, 11), row(rose, 600)]));
      await act(async () => {
        await impl.reconcile();
      });
      expect(store.getState().theme).toBe("custom");
      expect(store.getState().customThemeConfig).toMatchObject({ id: "acc_lily", name: "Lily" });
      expect(themes(store).some((t) => t.id === "custom_2")).toBe(false);
      await settingsSettle();
      // A change of the applied theme, sent to the account like any other.
      expect(store.getState().settingsSync.clocks.customThemeConfig).toEqual(expect.any(Number));
      expect(ops(store)).toContainEqual(
        expect.objectContaining({ feature: "settings", key: "customThemeConfig" })
      );
    });

    it("wears a renamed theme under its new name", async () => {
      const store = signedOutPhone([rose], { wearing: rose });
      const impl = await mount(store);
      accountHolds([row(accountRose, 10)]);
      await act(async () => {
        await impl.reconcile();
      });
      expect(store.getState().theme).toBe("custom");
      expect(store.getState().customThemeConfig).toMatchObject({
        id: "custom_1",
        name: "Rose (2)",
      });
    });

    it("does not send a deletion made while signed out", async () => {
      const store = makeStore({ fresh: true });
      signIn(store);
      const impl = await mount(store);
      await save(store, rose);
      await save(store, lily);
      await act(async () => {
        store.dispatch({ type: actionTypes.DELETE_CUSTOM_THEME, value: "custom_1" });
      });
      expect(store.getState().customThemesSync.tombstones.custom_1).toEqual(expect.any(Number));
      accountHolds([]);
      await act(async () => {
        await impl.reconcile();
      });
      expect(body(1).themes).toEqual([expect.objectContaining({ id: "custom_2" })]);
      expect(body(1).themes.some((t) => t.deletedAt)).toBe(false);
      expect(store.getState().customThemesSync.tombstones).toEqual({});
      expect(ops(store)).toEqual([]);
    });

    it("sends nothing at all, and changes nothing, when the account cannot be read", async () => {
      const store = signedOutPhone([rose, lily]);
      const impl = await mount(store);
      const before = { themes: themes(store), meta: store.getState().customThemesSync };
      mockApi.syncCustomThemes.mockResolvedValueOnce({ ok: false, status: 0, error: "offline" });
      await act(async () => {
        await expect(impl.reconcile()).resolves.toBe(false);
      });
      expect(mockApi.syncCustomThemes).toHaveBeenCalledTimes(1);
      expect(body(0)).toEqual({ themes: [], lastSyncedAt: 0 });
      expect(themes(store)).toEqual(before.themes);
      expect(store.getState().customThemesSync).toEqual(before.meta);
    });

    it("holds a queued change until the first sync, rather than sending it", async () => {
      const store = makeStore({ fresh: true });
      signIn(store);
      const impl = await mount(store);
      await save(store, rose);
      await expect(impl.drain({ kind: "upsert", key: "custom_1" })).resolves.toBe("conflict");
      await expect(impl.drain({ kind: "delete", key: "custom_1" })).resolves.toBe("conflict");
      expect(mockApi.putCustomTheme).not.toHaveBeenCalled();
      expect(mockApi.deleteCustomTheme).not.toHaveBeenCalled();
      expect(mockApi.uploadThemeImage).not.toHaveBeenCalled();
    });

    it("reads the account only once: later syncs send straight away", async () => {
      const store = signedOutPhone([rose]);
      const impl = await mount(store);
      accountHolds([]);
      await act(async () => {
        await impl.reconcile();
      });
      await act(async () => {
        await impl.reconcile();
      });
      expect(mockApi.syncCustomThemes).toHaveBeenCalledTimes(3);
      expect(body(2).lastSyncedAt).toBe(99);
    });

    it("reads again after a send that failed, and renames nothing twice", async () => {
      const store = signedOutPhone([rose, lily]);
      const impl = await mount(store);
      mockApi.syncCustomThemes
        .mockResolvedValueOnce(answer([row(accountRose, 10), row(accountLily, 11)]))
        .mockResolvedValueOnce({ ok: false, status: 503 })
        .mockResolvedValueOnce(answer([row(accountRose, 10), row(accountLily, 11)]))
        .mockResolvedValueOnce(answer());
      await act(async () => {
        await expect(impl.reconcile()).resolves.toBe(false);
      });
      expect(store.getState().customThemesSync.lastSyncedAt).toBe(0);
      await act(async () => {
        await expect(impl.reconcile()).resolves.toBe(true);
      });
      expect(body(2)).toEqual({ themes: [], lastSyncedAt: 0 });
      expect(body(3).themes).toEqual([
        expect.objectContaining({ id: "custom_1", name: "Rose (2)" }),
      ]);
    });

    it("leaves a theme whose id the account holds to the usual merge", async () => {
      // An install upgraded from before theme sync: its theme reached the
      // account through another device.
      const store = signedOutPhone([rose]);
      const impl = await mount(store);
      accountHolds([row({ ...rose, backgroundColor: "#202830" }, 10)]);
      await act(async () => {
        await impl.reconcile();
      });
      expect(body(1).themes).toEqual([
        expect.objectContaining({ id: "custom_1", name: "Rose", updatedAt: 900 }),
      ]);
    });

    it("brings the account's themes back to a phone signed back in", async () => {
      const store = makeStore({ fresh: true });
      signIn(store);
      const impl = await mount(store);
      accountHolds(
        [row(accountRose, 10), row(accountLily, 11)],
        answer([row(accountRose, 10), row(accountLily, 11)])
      );
      await act(async () => {
        await impl.reconcile();
      });
      expect(body(1).themes).toEqual([]);
      expect(names(store)).toEqual([
        ["acc_rose", "Rose"],
        ["acc_lily", "Lily"],
      ]);
      expect(ops(store)).toEqual([]);
    });
  });

  describe("an answer landing after a sign-out", () => {
    const later = () => {
      let resolve;
      const promise = new Promise((r) => {
        resolve = r;
      });
      return { promise, resolve };
    };
    const signOutNow = (store) =>
      act(async () => {
        clearingAccountData(() => store.dispatch({ type: actionTypes.CLEAR_USER_DATA }));
      });
    const leftNothing = (store) => {
      expect(themes(store)).toEqual([]);
      expect(store.getState().customThemeConfig).toBeNull();
      expect(store.getState().customThemesSync).toEqual({
        clocks: {},
        tombstones: {},
        base: {},
        lastSyncedAt: 0,
        rejected: [],
      });
      expect(ops(store)).toEqual([]);
    };

    it("does not put a bulk sync's themes back", async () => {
      const store = makeStore();
      signIn(store);
      const impl = await mount(store);
      await save(store, theme("custom_1"));
      const reply = later();
      mockApi.syncCustomThemes.mockReturnValueOnce(reply.promise);
      let pending;
      await act(async () => {
        pending = impl.reconcile();
        await Promise.resolve();
      });
      await signOutNow(store);
      await act(async () => {
        reply.resolve(
          answer([
            row(theme("custom_1"), 600),
            row(theme("custom_9", { backgroundType: "image", backgroundImageId: "img-9" }), 610),
          ])
        );
        await expect(pending).resolves.toBe(false);
      });
      await settle();
      leftNothing(store);
      expect(mockApi.downloadThemeImage).not.toHaveBeenCalled();
    });

    it("does not put the account read back, nor send anything after it", async () => {
      const store = makeStore({ fresh: true });
      signIn(store);
      const impl = await mount(store);
      await save(store, theme("custom_1", { name: "Rose" }));
      const reply = later();
      mockApi.syncCustomThemes.mockReturnValueOnce(reply.promise);
      let pending;
      await act(async () => {
        pending = impl.reconcile();
        await Promise.resolve();
      });
      await signOutNow(store);
      await act(async () => {
        reply.resolve(answer([row(theme("acc_1", { name: "Rose" }), 10)]));
        await expect(pending).resolves.toBe(false);
      });
      expect(mockApi.syncCustomThemes).toHaveBeenCalledTimes(1);
      leftNothing(store);
    });

    it("does not record the account's clock for a theme sent just before", async () => {
      const store = makeStore();
      signIn(store);
      const impl = await mount(store);
      await save(store, theme("custom_1"));
      const reply = later();
      mockApi.putCustomTheme.mockReturnValueOnce(reply.promise);
      let pending;
      await act(async () => {
        pending = impl.drain({ kind: "upsert", key: "custom_1" });
        await Promise.resolve();
      });
      await signOutNow(store);
      await act(async () => {
        reply.resolve({ ok: true, status: 200, data: { updatedAt: 500 } });
        await expect(pending).resolves.toBe("done");
      });
      leftNothing(store);
    });

    it("does not retry a deletion for an outbox that has gone", async () => {
      const store = makeStore();
      signIn(store);
      const impl = await mount(store);
      const reply = later();
      mockApi.deleteCustomTheme.mockReturnValueOnce(reply.promise);
      let pending;
      await act(async () => {
        pending = impl.drain({ kind: "delete", key: "custom_1" });
        await Promise.resolve();
      });
      await signOutNow(store);
      await act(async () => {
        reply.resolve({ ok: false, status: 503 });
        await expect(pending).resolves.toBe("done");
      });
      leftNothing(store);
    });

    it("throws away a photo downloaded for a theme that has left", async () => {
      const store = makeStore();
      store.dispatch({
        type: actionTypes.REPLACE_SAVED_CUSTOM_THEMES,
        payload: {
          themes: [theme("custom_1", { backgroundType: "image", backgroundImageId: "img-1" })],
          removedIds: [],
        },
      });
      const reply = later();
      mockApi.downloadThemeImage.mockReturnValueOnce(reply.promise);
      signIn(store);
      await mount(store);
      await settle();
      expect(mockApi.downloadThemeImage).toHaveBeenCalledWith("img-1", expect.any(String));
      const file = mockApi.downloadThemeImage.mock.calls[0][1].split("/").pop();
      await signOutNow(store);
      await act(async () => {
        reply.resolve(200);
      });
      await settle();
      expect(mockDiscard).toHaveBeenCalledWith(file);
      leftNothing(store);
    });

    it("keeps no photo for a sign-out made while it checked which photos it has", async () => {
      const store = makeStore();
      store.dispatch({
        type: actionTypes.REPLACE_SAVED_CUSTOM_THEMES,
        payload: {
          themes: [theme("custom_1", { backgroundType: "image", backgroundImageId: "img-1" })],
          removedIds: [],
        },
      });
      signIn(store);
      // The download starts on mount and is at its first await (the file
      // checks) when the sign-out lands.
      render(
        <Provider store={store}>
          <Host />
        </Provider>
      );
      act(() => {
        clearingAccountData(() => store.dispatch({ type: actionTypes.CLEAR_USER_DATA }));
      });
      await settle();
      await settle();
      // Whatever was fetched is thrown away again.
      const fetched = mockApi.downloadThemeImage.mock.calls.map(([, path]) =>
        path.split("/").pop()
      );
      fetched.forEach((file) => expect(mockDiscard).toHaveBeenCalledWith(file));
      leftNothing(store);
    });
  });

  describe("photos from the account", () => {
    it("downloads a photo a theme names but this phone has not got", async () => {
      const store = makeStore();
      // As a sync leaves it: the theme arrived, its photo has not.
      store.dispatch({
        type: actionTypes.REPLACE_SAVED_CUSTOM_THEMES,
        payload: {
          themes: [
            theme("custom_1", {
              backgroundType: "image",
              backgroundImageId: "img-1",
            }),
          ],
          removedIds: [],
        },
      });
      signIn(store);
      await mount(store);
      await settle();
      expect(mockApi.downloadThemeImage).toHaveBeenCalledWith(
        "img-1",
        expect.stringMatching(/theme-backgrounds\/bg-dl\d+\.jpg$/)
      );
      expect(themes(store)[0].backgroundImage).toMatch(/^bg-dl\d+\.jpg$/);
      // Not an edit: nothing to send back.
      expect(ops(store)).toEqual([]);
    });

    it("does not ask again for a photo the account no longer has", async () => {
      mockApi.downloadThemeImage.mockResolvedValue(404);
      const store = makeStore();
      signIn(store);
      const impl = await mount(store);
      await act(async () => {
        store.dispatch({
          type: actionTypes.REPLACE_SAVED_CUSTOM_THEMES,
          payload: {
            themes: [
              theme("custom_1", {
                backgroundType: "image",
                backgroundImageId: "img-x",
              }),
            ],
            removedIds: [],
          },
        });
      });
      await settle();
      await act(async () => {
        await impl.reconcile();
      });
      await settle();
      expect(mockApi.downloadThemeImage).toHaveBeenCalledTimes(1);
      expect(themes(store)[0].backgroundImage).toBeNull();
    });

    it("waits until signed in", async () => {
      const store = makeStore();
      await mount(store);
      await act(async () => {
        store.dispatch({
          type: actionTypes.REPLACE_SAVED_CUSTOM_THEMES,
          payload: {
            themes: [
              theme("custom_1", {
                backgroundType: "image",
                backgroundImageId: "img-1",
              }),
            ],
            removedIds: [],
          },
        });
      });
      await settle();
      expect(mockApi.downloadThemeImage).not.toHaveBeenCalled();
    });
  });
});
