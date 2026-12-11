/* eslint-env jest */
import React from "react";
import RNFS from "react-native-fs";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import * as actionTypes from "@common/actions/actionTypes";
import rootReducer from "@common/reducer";
import useThemePresets, {
  reconcilePresetFiles,
  refreshThemePresets,
  releaseTriedPresets,
  resetThemePresetsState,
} from "./useThemePresets";

// The preset reconcile against the app's REAL reducer: only the network and
// the file system are mocked. Each case is one thing a maintainer does in the
// database or the container, and what a phone then does about it.

jest.mock("react-redux", () => require("@common/test-utils/mocks/storeRedux").mock);

const mockFetch = jest.fn();
const mockDownload = jest.fn();
jest.mock("../themePresetsApi", () => ({
  fetchThemePresets: (...a) => mockFetch(...a),
  downloadPresetImage: (...a) => mockDownload(...a),
}));
const mockFiles = new Set();
jest.mock("react-native-fs", () => ({
  DocumentDirectoryPath: "/docs",
  mkdir: jest.fn(() => Promise.resolve()),
  exists: jest.fn((p) => Promise.resolve(mockFiles.has(p.split("/").pop()))),
  unlink: jest.fn((p) => {
    mockFiles.delete(p.split("/").pop());
    return Promise.resolve();
  }),
}));
jest.mock("@common", () => ({ logMessage: jest.fn() }));

const v1 = "111111111111";
const v2 = "222222222222";
const preset = (id, version = v1) => ({ id, names: { en: id }, opacity: 0.25, version });
const catalog = (...presets) => ({ ok: true, status: 200, data: { presets } });

const makeStore = () =>
  configureStore({
    reducer: rootReducer,
    middleware: (gdm) => gdm({ serializableCheck: false, immutableCheck: false }),
  });
const withPresetTheme = (store, presetId) =>
  store.dispatch({
    type: actionTypes.SAVE_CUSTOM_THEME,
    value: {
      id: "custom_1",
      name: "Mine",
      backgroundType: "image",
      backgroundColor: "#202830",
      backgroundPresetId: presetId,
    },
  });
const behind = (store, themeId, presetId) =>
  store.dispatch({
    type: actionTypes.SET_THEME_BACKGROUNDS,
    value: { ...store.getState().themeBackgrounds, [themeId]: presetId },
  });
const behindLight = (store, presetId) => behind(store, "light", presetId);

beforeEach(() => {
  jest.clearAllMocks();
  mockFiles.clear();
  resetThemePresetsState();
  mockDownload.mockImplementation((id, path) => {
    mockFiles.add(path.split("/").pop());
    return Promise.resolve(200);
  });
});

describe("a preset coming into use", () => {
  it("is fetched, and every theme naming it gets the file", async () => {
    const store = makeStore();
    mockFetch.mockResolvedValue(catalog(preset("dawn")));
    withPresetTheme(store, "dawn");
    await refreshThemePresets(store);
    const file = `preset-dawn-${v1}.jpg`;
    expect(mockDownload).toHaveBeenCalledWith("dawn", `/docs/theme-backgrounds/${file}`);
    expect(store.getState().presetFiles).toEqual({ dawn: file });
    expect(store.getState().savedCustomThemes[0].backgroundImage).toBe(file);
  });

  it("is fetched for Light or Dark too, signed in or not", async () => {
    const store = makeStore();
    mockFetch.mockResolvedValue(catalog(preset("dawn")));
    behindLight(store, "dawn");
    await refreshThemePresets(store);
    expect(store.getState().presetFiles.dawn).toBe(`preset-dawn-${v1}.jpg`);
  });

  it("is fetched for a theme the backend serves, like Light and Dark", async () => {
    const store = makeStore();
    mockFetch.mockResolvedValue(catalog(preset("dawn")));
    behind(store, "puratan", "dawn");
    await refreshThemePresets(store);
    expect(store.getState().presetFiles.dawn).toBe(`preset-dawn-${v1}.jpg`);
  });

  it("arriving on a synced theme after the file did, is given the file", async () => {
    const store = makeStore();
    mockFetch.mockResolvedValue(catalog(preset("dawn")));
    behindLight(store, "dawn");
    await refreshThemePresets(store);
    // A theme from another phone: the preset id, never a file.
    withPresetTheme(store, "dawn");
    expect(store.getState().savedCustomThemes[0].backgroundImage).toBeNull();
    await reconcilePresetFiles(store);
    expect(mockDownload).toHaveBeenCalledTimes(1);
    expect(store.getState().savedCustomThemes[0].backgroundImage).toBe(`preset-dawn-${v1}.jpg`);
  });
});

describe("the maintainer replaces the picture", () => {
  it("fetches the new version under a new name and deletes the old file", async () => {
    const store = makeStore();
    withPresetTheme(store, "dawn");
    mockFetch.mockResolvedValue(catalog(preset("dawn", v1)));
    await refreshThemePresets(store);
    mockFetch.mockResolvedValue(catalog(preset("dawn", v2)));
    await refreshThemePresets(store, { minIntervalMs: 0 });
    expect(store.getState().presetFiles.dawn).toBe(`preset-dawn-${v2}.jpg`);
    expect(store.getState().savedCustomThemes[0].backgroundImage).toBe(`preset-dawn-${v2}.jpg`);
    expect(RNFS.unlink).toHaveBeenCalledWith(`/docs/theme-backgrounds/preset-dawn-${v1}.jpg`);
    expect(mockFiles.has(`preset-dawn-${v1}.jpg`)).toBe(false);
  });

  it("keeps the old picture if the new one cannot be fetched yet", async () => {
    const store = makeStore();
    withPresetTheme(store, "dawn");
    mockFetch.mockResolvedValue(catalog(preset("dawn", v1)));
    await refreshThemePresets(store);
    mockFetch.mockResolvedValue(catalog(preset("dawn", v2)));
    mockDownload.mockResolvedValue(0);
    await refreshThemePresets(store, { minIntervalMs: 0 });
    expect(store.getState().presetFiles.dawn).toBe(`preset-dawn-${v1}.jpg`);
    expect(mockFiles.has(`preset-dawn-${v1}.jpg`)).toBe(true);
  });
});

describe("the maintainer withdraws a preset", () => {
  it("drops the file; themes show their colour but keep the preset, to come back", async () => {
    const store = makeStore();
    withPresetTheme(store, "dawn");
    behindLight(store, "dawn");
    mockFetch.mockResolvedValue(catalog(preset("dawn")));
    await refreshThemePresets(store);
    mockFetch.mockResolvedValue(catalog());
    await refreshThemePresets(store, { minIntervalMs: 0 });
    const state = store.getState();
    expect(state.presetFiles).toEqual({});
    expect(state.savedCustomThemes[0]).toMatchObject({
      backgroundPresetId: "dawn",
      backgroundImage: null,
    });
    expect(state.themeBackgrounds.light).toBe("dawn");
    expect(mockFiles.size).toBe(0);

    // Turned back on: it returns to the same theme.
    mockFetch.mockResolvedValue(catalog(preset("dawn")));
    await refreshThemePresets(store, { minIntervalMs: 0 });
    expect(store.getState().savedCustomThemes[0].backgroundImage).toBe(`preset-dawn-${v1}.jpg`);
  });

  it("withdraws nothing when the catalog could not be fetched", async () => {
    const store = makeStore();
    withPresetTheme(store, "dawn");
    mockFetch.mockResolvedValue(catalog(preset("dawn")));
    await refreshThemePresets(store);
    mockFetch.mockResolvedValue({ ok: false, status: 0, error: "network" });
    await refreshThemePresets(store, { minIntervalMs: 0 });
    expect(store.getState().presetFiles.dawn).toBe(`preset-dawn-${v1}.jpg`);
  });
});

describe("files nothing uses", () => {
  it("go when no theme uses the preset any more", async () => {
    const store = makeStore();
    behindLight(store, "dawn");
    mockFetch.mockResolvedValue(catalog(preset("dawn")));
    await refreshThemePresets(store);
    behindLight(store, null);
    await reconcilePresetFiles(store);
    expect(store.getState().presetFiles).toEqual({});
    expect(mockFiles.size).toBe(0);
  });

  it("stays while any one of our themes still uses it", async () => {
    const store = makeStore();
    behindLight(store, "dawn");
    behind(store, "puratan", "dawn");
    mockFetch.mockResolvedValue(catalog(preset("dawn")));
    await refreshThemePresets(store);
    behindLight(store, null);
    await reconcilePresetFiles(store);
    expect(store.getState().presetFiles.dawn).toBe(`preset-dawn-${v1}.jpg`);
    behind(store, "puratan", null);
    await reconcilePresetFiles(store);
    expect(store.getState().presetFiles).toEqual({});
    expect(mockFiles.size).toBe(0);
  });

  it("but a preset being tried in the builder is kept until it closes", async () => {
    const store = makeStore();
    mockFetch.mockResolvedValue(catalog(preset("dawn")));
    await refreshThemePresets(store);
    await reconcilePresetFiles(store, { also: ["dawn"] });
    expect(store.getState().presetFiles.dawn).toBeTruthy();
    await reconcilePresetFiles(store);
    expect(store.getState().presetFiles.dawn).toBeTruthy();
    releaseTriedPresets();
    await reconcilePresetFiles(store);
    expect(store.getState().presetFiles).toEqual({});
  });
});

describe("how often the catalog is read", () => {
  it("not again within the interval, and a lost file is fetched anyway", async () => {
    const store = makeStore();
    behindLight(store, "dawn");
    mockFetch.mockResolvedValue(catalog(preset("dawn")));
    await refreshThemePresets(store);
    mockFiles.clear(); // the phone's storage was cleared
    await refreshThemePresets(store);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockDownload).toHaveBeenCalledTimes(2);
  });
});

describe("a preset arriving that the stored catalog does not list", () => {
  const mount = (store) =>
    renderHook(() => useThemePresets(), {
      wrapper: ({ children }) => React.createElement(Provider, { store }, children),
    });
  // A catalog read ten minutes ago: recent enough that launch does not read it again.
  const readEarlier = (store, ...presets) =>
    store.dispatch({
      type: actionTypes.SET_THEME_PRESETS,
      value: { list: presets, fetchedAt: Date.now() - 10 * 60 * 1000 },
    });

  it("reads the catalog again — the preset was added since — and fetches its file", async () => {
    const store = makeStore();
    readEarlier(store, preset("dawn"));
    mount(store);
    expect(mockFetch).not.toHaveBeenCalled();
    mockFetch.mockResolvedValue(catalog(preset("dawn"), preset("lotus")));
    await act(async () => {
      withPresetTheme(store, "lotus"); // as a synced theme arrives
    });
    await waitFor(() => expect(store.getState().presetFiles.lotus).toBe(`preset-lotus-${v1}.jpg`));
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("does not read it again within five minutes for one still not listed (withdrawn)", async () => {
    const store = makeStore();
    readEarlier(store, preset("dawn"));
    mount(store);
    mockFetch.mockResolvedValue(catalog(preset("dawn")));
    await act(async () => {
      withPresetTheme(store, "gone");
    });
    await waitFor(() => expect(mockFetch).toHaveBeenCalledTimes(1));
    await act(async () => {
      behindLight(store, "gone");
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("only reconciles files when every preset in use is listed", async () => {
    const store = makeStore();
    readEarlier(store, preset("dawn"));
    mount(store);
    await act(async () => {
      behindLight(store, "dawn");
    });
    await waitFor(() => expect(store.getState().presetFiles.dawn).toBe(`preset-dawn-${v1}.jpg`));
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
