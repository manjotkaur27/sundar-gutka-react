import {
  applyTheme,
  deleteCustomTheme,
  leaveCustomTheme,
  renameCustomTheme,
  saveCustomTheme,
  setCustomTheme,
  setThemeBackground,
} from "./actions";
import * as actionTypes from "./actions/actionTypes";
import rootReducer from "./reducer";
import { SYNCED_SETTINGS } from "./settings/syncModel";

// The Theme Builder's state: the applied custom theme and the saved ones, as
// the store holds them. One copy of each, kept in step by the reducers, is
// what stops the saved theme and the applied one drifting apart.

jest.mock("./firebase/analytics", () => ({
  trackSettingEvent: jest.fn(),
  trackBaniArtistDefault: jest.fn(),
}));
jest.mock("./localization", () => ({ __esModule: true, default: {} }));

const look = {
  backgroundType: "solid",
  backgroundColor: "#131416",
  translationColor: "#CED2D9",
  transliterationColor: "#67A2E4",
  vishraamLongColor: "#F3B13F",
  vishraamShortColor: "#6ECF96",
  fontFamily: "AnmolLipiSG",
};
const night = { ...look, id: "custom_1", name: "Night" };

// A tiny store over the real root reducer, for the thunks.
const storeWith = (state) => {
  let current = state;
  const dispatch = (action) => {
    if (typeof action === "function") return action(dispatch, () => current);
    current = rootReducer(current, action);
    return action;
  };
  return { dispatch, getState: () => current };
};

const initial = () => rootReducer(undefined, { type: "@@INIT" });

describe("customThemeConfig", () => {
  it("starts empty", () => {
    expect(initial().customThemeConfig).toBeNull();
    expect(initial().savedCustomThemes).toEqual([]);
  });

  it("sanitises what it is given, wherever it came from", () => {
    const state = rootReducer(initial(), setCustomTheme({ ...look, fontSize: "HUGE", junk: 1 }));
    expect(state.customThemeConfig.fontSize).toBeNull();
    expect(state.customThemeConfig).not.toHaveProperty("junk");
    expect(rootReducer(initial(), setCustomTheme({ nope: true })).customThemeConfig).toBeNull();
    expect(rootReducer(initial(), setCustomTheme(null)).customThemeConfig).toBeNull();
  });

  it("refuses a base64 image when set, so one can never be synced", () => {
    const state = rootReducer(
      initial(),
      setCustomTheme({
        ...look,
        backgroundType: "image",
        backgroundImage: "data:image/png;base64,A",
      })
    );
    expect(state.customThemeConfig.backgroundImage).toBeNull();
  });

  it("syncs with the theme setting, so another device gets the definition too", () => {
    expect(SYNCED_SETTINGS.customThemeConfig).toBe(actionTypes.SET_CUSTOM_THEME);
    expect(JSON.stringify(rootReducer(initial(), setCustomTheme(night)).customThemeConfig).length)
      // The settings server refuses a value over 8 KB.
      .toBeLessThan(8 * 1024);
  });
});

describe("saved custom themes", () => {
  it("adds a new theme and overwrites one with the same id", () => {
    const { dispatch, getState } = storeWith(initial());
    dispatch(saveCustomTheme(night));
    dispatch(saveCustomTheme({ ...night, backgroundColor: "#000000" }));
    dispatch(saveCustomTheme({ ...night, id: "custom_2", name: "Copy" }));
    expect(getState().savedCustomThemes.map((t) => [t.id, t.backgroundColor])).toEqual([
      ["custom_1", "#000000"],
      ["custom_2", "#131416"],
    ]);
  });

  it("will not save a theme without an id or a name", () => {
    const { dispatch, getState } = storeWith(initial());
    dispatch(saveCustomTheme({ ...look, id: "custom_1" }));
    dispatch(saveCustomTheme({ ...look, name: "No id" }));
    expect(getState().savedCustomThemes).toEqual([]);
  });

  it("updates the applied copy when the theme in use is saved again", () => {
    const { dispatch, getState } = storeWith(initial());
    dispatch(saveCustomTheme(night));
    dispatch(setCustomTheme(night));
    dispatch(saveCustomTheme({ ...night, backgroundColor: "#222222" }));
    expect(getState().customThemeConfig.backgroundColor).toBe("#222222");
  });

  it("leaves an applied theme alone when a DIFFERENT one is saved", () => {
    const { dispatch, getState } = storeWith(initial());
    dispatch(setCustomTheme(night));
    dispatch(
      saveCustomTheme({ ...look, id: "custom_9", name: "Other", backgroundColor: "#FFFFFF" })
    );
    expect(getState().customThemeConfig.backgroundColor).toBe("#131416");
  });

  it("files an applied theme among the saved ones, as it arrives from another device", () => {
    const { dispatch, getState } = storeWith(initial());
    dispatch(setCustomTheme(night));
    expect(getState().savedCustomThemes).toEqual([getState().customThemeConfig]);
    // Arriving again, edited on the other device: the saved copy follows.
    dispatch(setCustomTheme({ ...night, backgroundColor: "#202830" }));
    expect(getState().savedCustomThemes).toHaveLength(1);
    expect(getState().savedCustomThemes[0].backgroundColor).toBe("#202830");
  });

  it("does not file an applied theme that has no id or no name", () => {
    const { dispatch, getState } = storeWith(initial());
    dispatch(setCustomTheme(look));
    dispatch(setCustomTheme({ ...look, id: "custom_5" }));
    expect(getState().savedCustomThemes).toEqual([]);
  });

  it("keeps the saved list as it is when the applied theme is set to its own saved copy", () => {
    const { dispatch, getState } = storeWith(initial());
    dispatch(saveCustomTheme(night));
    const before = getState().savedCustomThemes;
    dispatch(setCustomTheme(night));
    expect(getState().savedCustomThemes).toBe(before);
  });

  it("renames the saved theme and the applied copy together", () => {
    const { dispatch, getState } = storeWith(initial());
    dispatch(saveCustomTheme(night));
    dispatch(setCustomTheme(night));
    dispatch(renameCustomTheme("custom_1", "  Evening  "));
    expect(getState().savedCustomThemes[0].name).toBe("Evening");
    expect(getState().customThemeConfig.name).toBe("Evening");
  });

  it("ignores a rename to nothing, in both copies", () => {
    const { dispatch, getState } = storeWith(initial());
    dispatch(saveCustomTheme(night));
    dispatch(setCustomTheme(night));
    dispatch(renameCustomTheme("custom_1", "   "));
    expect(getState().savedCustomThemes[0].name).toBe("Night");
    expect(getState().customThemeConfig.name).toBe("Night");
  });

  it("deleting the applied theme takes it off and returns the app to its default theme", () => {
    const { dispatch, getState } = storeWith({ ...initial(), theme: "custom" });
    dispatch(saveCustomTheme(night));
    dispatch(setCustomTheme(night));
    dispatch(deleteCustomTheme("custom_1"));
    expect(getState().savedCustomThemes).toEqual([]);
    expect(getState().customThemeConfig).toBeNull();
    expect(getState().theme).toBe("Default");
  });

  it("deleting another saved theme leaves the applied one on", () => {
    const { dispatch, getState } = storeWith({ ...initial(), theme: "custom" });
    dispatch(saveCustomTheme(night));
    dispatch(saveCustomTheme({ ...night, id: "custom_2", name: "Day" }));
    dispatch(setCustomTheme(night));
    dispatch(deleteCustomTheme("custom_2"));
    expect(getState().customThemeConfig.id).toBe("custom_1");
    expect(getState().theme).toBe("custom");
  });
});

describe("applying a custom theme", () => {
  const run = (state) => {
    const dispatched = [];
    const dispatch = (action) => {
      dispatched.push(action);
      return action;
    };
    applyTheme("custom")(dispatch, () => ({ ...initial(), ...state, theme: "custom" }));
    return dispatched;
  };

  it("wears the theme's font without recording it as the reader's own", () => {
    const acts = run({
      customThemeConfig: rootReducer(initial(), setCustomTheme(night)).customThemeConfig,
      baniFontFace: "GurbaniAkharTrue",
      ownBaniFontFace: "GurbaniAkharTrue",
    });
    expect(acts).toContainEqual({ type: actionTypes.SET_BANI_FONT_FACE, value: "AnmolLipiSG" });
    expect(acts.some((a) => a.type === actionTypes.SET_OWN_BANI_FONT_FACE)).toBe(false);
  });

  it("puts the reader's own font back when they leave the custom theme", () => {
    const dispatched = [];
    applyTheme("Default")(
      (action) => {
        dispatched.push(action);
        return action;
      },
      () => ({
        ...initial(),
        // Being LEFT: applyTheme reads the outgoing theme before switching.
        theme: "custom",
        customThemeConfig: rootReducer(initial(), setCustomTheme(night)).customThemeConfig,
        baniFontFace: "AnmolLipiSG",
        ownBaniFontFace: "GurbaniAkharTrue",
      })
    );
    expect(dispatched).toContainEqual({
      type: actionTypes.SET_BANI_FONT_FACE,
      value: "GurbaniAkharTrue",
    });
  });
});

describe("theme photos and the account", () => {
  const photoTheme = (over = {}) => ({
    ...night,
    backgroundType: "image",
    backgroundImage: "bg-1.jpg",
    backgroundImageId: null,
    ...over,
  });
  const wearing = (t) => {
    const store = storeWith(initial());
    store.dispatch(saveCustomTheme(t));
    store.dispatch(setCustomTheme(t));
    return store;
  };

  it("files the account's id for a photo on every theme showing that file", () => {
    const store = wearing(photoTheme());
    store.dispatch({
      type: actionTypes.THEME_IMAGE_UPLOADED,
      payload: { backgroundImage: "bg-1.jpg", backgroundImageId: "img-1" },
    });
    const { savedCustomThemes, customThemeConfig } = store.getState();
    expect(savedCustomThemes[0].backgroundImageId).toBe("img-1");
    expect(customThemeConfig.backgroundImageId).toBe("img-1");
  });

  it("does not file an upload onto a theme whose photo was changed meanwhile", () => {
    const store = wearing(photoTheme({ backgroundImage: "bg-2.jpg" }));
    store.dispatch({
      type: actionTypes.THEME_IMAGE_UPLOADED,
      payload: { backgroundImage: "bg-1.jpg", backgroundImageId: "img-1" },
    });
    expect(store.getState().savedCustomThemes[0].backgroundImageId).toBeNull();
  });

  it("puts a downloaded photo's file on every theme naming that photo", () => {
    const store = wearing(photoTheme({ backgroundImage: null, backgroundImageId: "img-1" }));
    store.dispatch({
      type: actionTypes.THEME_IMAGE_DOWNLOADED,
      payload: { backgroundImageId: "img-1", backgroundImage: "bg-9.jpg" },
    });
    expect(store.getState().savedCustomThemes[0].backgroundImage).toBe("bg-9.jpg");
    expect(store.getState().customThemeConfig.backgroundImage).toBe("bg-9.jpg");
  });

  it("takes a refused photo off its themes, back to their colour", () => {
    const store = wearing(photoTheme());
    store.dispatch({
      type: actionTypes.THEME_IMAGE_REFUSED,
      payload: { backgroundImage: "bg-1.jpg" },
    });
    const [saved] = store.getState().savedCustomThemes;
    expect(saved).toMatchObject({ backgroundImage: null, backgroundType: "solid" });
    expect(store.getState().customThemeConfig.backgroundType).toBe("solid");
  });

  it("keeps the file when the account's copy of the applied theme arrives without it", () => {
    const store = wearing(photoTheme({ backgroundImageId: "img-1" }));
    // What settings sync dispatches: the theme as the account holds it.
    store.dispatch({
      type: actionTypes.SET_CUSTOM_THEME,
      value: { ...photoTheme({ backgroundImageId: "img-1" }), backgroundImage: null, name: "Night 2" },
    });
    const { customThemeConfig, savedCustomThemes } = store.getState();
    expect(customThemeConfig).toMatchObject({ name: "Night 2", backgroundImage: "bg-1.jpg" });
    expect(savedCustomThemes[0]).toMatchObject({ name: "Night 2", backgroundImage: "bg-1.jpg" });
  });

  it("keeps the account's id when the builder saves the same file again", () => {
    const store = wearing(photoTheme({ backgroundImageId: "img-1" }));
    store.dispatch(saveCustomTheme({ ...photoTheme(), name: "Renamed" }));
    expect(store.getState().savedCustomThemes[0].backgroundImageId).toBe("img-1");
    expect(store.getState().customThemeConfig.backgroundImageId).toBe("img-1");
  });

  it("replaces the saved list with the account's, and the applied theme follows its copy", () => {
    const store = wearing(photoTheme({ backgroundImageId: "img-1" }));
    store.dispatch({
      type: actionTypes.REPLACE_SAVED_CUSTOM_THEMES,
      payload: {
        themes: [
          { ...photoTheme({ backgroundImageId: "img-1" }), backgroundImage: null, name: "From account" },
          { ...look, id: "custom_2", name: "Other" },
        ],
        removedIds: [],
      },
    });
    const { savedCustomThemes, customThemeConfig } = store.getState();
    expect(savedCustomThemes.map((t) => t.name)).toEqual(["From account", "Other"]);
    // The file on this phone is kept for the same photo.
    expect(savedCustomThemes[0].backgroundImage).toBe("bg-1.jpg");
    expect(customThemeConfig).toMatchObject({ name: "From account", backgroundImage: "bg-1.jpg" });
  });

  it("takes the applied theme off when the account deleted it", () => {
    const store = wearing(night);
    store.dispatch({
      type: actionTypes.REPLACE_SAVED_CUSTOM_THEMES,
      payload: { themes: [], removedIds: [night.id] },
    });
    expect(store.getState().customThemeConfig).toBeNull();
  });
});

describe("custom theme sync bookkeeping", () => {
  it("remembers a refused photo, so it is never offered again", () => {
    let state = initial();
    ["a.jpg", "b.jpg", "a.jpg"].forEach((backgroundImage) => {
      state = rootReducer(state, {
        type: actionTypes.THEME_IMAGE_REFUSED,
        payload: { backgroundImage },
      });
    });
    expect(state.refusedThemeImages).toEqual(["b.jpg", "a.jpg"]);
  });

  it("keeps only the most recent refusals", () => {
    let state = initial();
    for (let i = 0; i < 25; i += 1) {
      state = rootReducer(state, {
        type: actionTypes.THEME_IMAGE_REFUSED,
        payload: { backgroundImage: `f${i}.jpg` },
      });
    }
    expect(state.refusedThemeImages).toHaveLength(20);
    expect(state.refusedThemeImages[19]).toBe("f24.jpg");
  });

  const rehydrate = (payload) =>
    rootReducer(initial(), { type: "persist/REHYDRATE", key: "root", payload });

  it("gives themes saved before sync existed the lowest clock, so they go up but never overwrite", () => {
    const state = rehydrate({ savedCustomThemes: [night, { ...night, id: "custom_2" }] });
    expect(state.customThemesSync.clocks).toEqual({ custom_1: 1, custom_2: 1 });
  });

  it("does not do it again once the bookkeeping has been stored — not after a sign-out either", () => {
    const state = rehydrate({
      savedCustomThemes: [night],
      customThemesSync: { clocks: {}, tombstones: {}, base: {}, lastSyncedAt: 0 },
    });
    expect(state.customThemesSync.clocks).toEqual({});
  });

  it("takes the themes, the applied one and their clocks off the phone with the account", () => {
    let state = storeWith(initial());
    state.dispatch(saveCustomTheme(night));
    state.dispatch(setCustomTheme(night));
    state.dispatch({
      type: actionTypes.MERGE_CUSTOM_THEMES_SYNC_META,
      payload: { clocks: { custom_1: 5 }, base: { custom_1: 4 } },
    });
    state = rootReducer(state.getState(), { type: actionTypes.CLEAR_USER_DATA });
    expect(state.savedCustomThemes).toEqual([]);
    expect(state.customThemeConfig).toBeNull();
    expect(state.customThemesSync).toEqual({
      clocks: {},
      tombstones: {},
      base: {},
      lastSyncedAt: 0,
      rejected: [],
    });
  });
});

describe("the account's themes leaving the phone", () => {
  // What a sign-out does to the store (sso/accountScope.purgeLocalUserData):
  // off the account's custom theme, then the account's data cleared.
  const signOut = (store) => {
    store.dispatch(leaveCustomTheme());
    store.dispatch({ type: actionTypes.CLEAR_USER_DATA });
  };
  const signedInPhone = (theme) => {
    const store = storeWith({ ...initial(), theme: "Default" });
    store.dispatch(saveCustomTheme(night));
    store.dispatch(saveCustomTheme({ ...night, id: "custom_2", name: "Day" }));
    store.dispatch(setCustomTheme(night));
    store.dispatch({ type: actionTypes.SET_THEME, value: theme });
    store.dispatch({
      type: actionTypes.MERGE_CUSTOM_THEMES_SYNC_META,
      payload: { clocks: { custom_1: 5 }, base: { custom_2: 4 }, lastSyncedAt: 9 },
    });
    store.dispatch({
      type: actionTypes.ENQUEUE_SYNC_OP,
      payload: { feature: "customThemes", kind: "upsert", key: "custom_1" },
    });
    store.dispatch({ type: actionTypes.SET_PRESET_FILE, payload: { id: "dawn", file: "p.jpg" } });
    return store;
  };

  it("moves the app off a custom theme it is wearing, to the default theme", () => {
    const { dispatch, getState } = storeWith({ ...initial(), theme: "custom" });
    dispatch(saveCustomTheme(night));
    dispatch(setCustomTheme(night));
    dispatch(leaveCustomTheme());
    expect(getState().theme).toBe("Default");
  });

  it("leaves a built-in theme alone — it is the phone's, not the account's", () => {
    const dispatched = [];
    leaveCustomTheme()(
      (action) => {
        dispatched.push(action);
        return action;
      },
      () => ({ ...initial(), theme: "Dark", customThemeConfig: night })
    );
    expect(dispatched).toEqual([]);
  });

  it("a sign-out wearing a custom theme: default theme, and nothing of the account left", () => {
    const store = signedInPhone("custom");
    signOut(store);
    const state = store.getState();
    expect(state.theme).toBe("Default");
    expect(state.savedCustomThemes).toEqual([]);
    expect(state.customThemeConfig).toBeNull();
    expect(state.customThemesSync).toEqual({
      clocks: {},
      tombstones: {},
      base: {},
      lastSyncedAt: 0,
      rejected: [],
    });
    expect(state.syncOutbox).toEqual({ ops: {}, seq: 0 });
    // The phone's own: the files for curated pictures stay.
    expect(state.presetFiles).toEqual({ dawn: "p.jpg" });
  });

  it("a sign-out wearing a built-in theme keeps it, and still takes the themes", () => {
    const store = signedInPhone("Dark");
    signOut(store);
    const state = store.getState();
    expect(state.theme).toBe("Dark");
    expect(state.savedCustomThemes).toEqual([]);
    expect(state.customThemeConfig).toBeNull();
  });
});

describe("curated background pictures (presets)", () => {
  const presetTheme = (over = {}) => ({
    ...night,
    backgroundType: "image",
    backgroundPresetId: "dawn",
    backgroundImage: null,
    ...over,
  });

  it("every theme showing a preset follows its file: arriving, replaced, withdrawn", () => {
    const store = storeWith(initial());
    store.dispatch(saveCustomTheme(presetTheme()));
    store.dispatch(setCustomTheme(presetTheme()));
    const fileOf = () => [
      store.getState().savedCustomThemes[0].backgroundImage,
      store.getState().customThemeConfig.backgroundImage,
    ];
    store.dispatch({
      type: actionTypes.SET_PRESET_FILE,
      payload: { id: "dawn", file: "preset-dawn-111111111111.jpg" },
    });
    expect(fileOf()).toEqual(["preset-dawn-111111111111.jpg", "preset-dawn-111111111111.jpg"]);
    store.dispatch({
      type: actionTypes.SET_PRESET_FILE,
      payload: { id: "dawn", file: "preset-dawn-222222222222.jpg" },
    });
    expect(fileOf()).toEqual(["preset-dawn-222222222222.jpg", "preset-dawn-222222222222.jpg"]);
    store.dispatch({ type: actionTypes.SET_PRESET_FILE, payload: { id: "dawn", file: null } });
    expect(fileOf()).toEqual([null, null]);
    // The preset itself stays on the theme, to come back when it does.
    expect(store.getState().savedCustomThemes[0].backgroundPresetId).toBe("dawn");
    expect(store.getState().presetFiles).toEqual({});
  });

  it("leaves a theme with a different picture alone", () => {
    const store = storeWith(initial());
    store.dispatch(saveCustomTheme(presetTheme({ backgroundPresetId: "dusk" })));
    store.dispatch({
      type: actionTypes.SET_PRESET_FILE,
      payload: { id: "dawn", file: "preset-dawn-111111111111.jpg" },
    });
    expect(store.getState().savedCustomThemes[0].backgroundImage).toBeNull();
  });

  it("keeps this phone's file when the account's copy of the theme arrives without it", () => {
    const store = storeWith(initial());
    const local = presetTheme({ backgroundImage: "preset-dawn-111111111111.jpg" });
    store.dispatch(saveCustomTheme(local));
    store.dispatch(setCustomTheme(local));
    store.dispatch({
      type: actionTypes.SET_CUSTOM_THEME,
      value: { ...local, backgroundImage: null, name: "Renamed elsewhere" },
    });
    expect(store.getState().customThemeConfig).toMatchObject({
      name: "Renamed elsewhere",
      backgroundImage: "preset-dawn-111111111111.jpg",
    });
  });

  it("a preset theme never uploads its preset file as a photo", () => {
    const { needsImageUpload } = require("./customThemes/syncModel");
    expect(
      needsImageUpload(presetTheme({ backgroundImage: "preset-dawn-111111111111.jpg" }))
    ).toBe(false);
  });

  it("syncs the picture chosen behind each of our themes like any other setting", () => {
    expect(SYNCED_SETTINGS.themeBackgrounds).toBe(actionTypes.SET_THEME_BACKGROUNDS);
    const state = rootReducer(initial(), {
      type: actionTypes.SET_THEME_BACKGROUNDS,
      value: { light: "dawn", dark: "<script>", puratan: "dusk", custom: "dawn" },
    });
    expect(state.themeBackgrounds).toEqual({ light: "dawn", puratan: "dusk" });
  });

  it("keeps the pictures behind our themes through a sign-out, as the other settings", () => {
    let state = rootReducer(initial(), {
      type: actionTypes.SET_THEME_BACKGROUNDS,
      value: { light: "dawn", puratan: "dusk" },
    });
    state = rootReducer(state, { type: actionTypes.CLEAR_USER_DATA });
    expect(state.themeBackgrounds).toEqual({ light: "dawn", puratan: "dusk" });
  });

  it("chooses a picture for one theme without touching the others, newest first", () => {
    const store = storeWith(initial());
    store.dispatch(setThemeBackground("light", "dawn"));
    store.dispatch(setThemeBackground("puratan", "dusk"));
    store.dispatch(setThemeBackground("light", "dusk"));
    expect(store.getState().themeBackgrounds).toEqual({ light: "dusk", puratan: "dusk" });
    expect(Object.keys(store.getState().themeBackgrounds)).toEqual(["light", "puratan"]);
    store.dispatch(setThemeBackground("puratan", "night"));
    expect(Object.keys(store.getState().themeBackgrounds)).toEqual(["puratan", "light"]);
  });

  it("forgets a theme's picture when None is chosen for it", () => {
    const store = storeWith(initial());
    store.dispatch(setThemeBackground("light", "dawn"));
    store.dispatch(setThemeBackground("puratan", "dusk"));
    store.dispatch(setThemeBackground("puratan", null));
    expect(store.getState().themeBackgrounds).toEqual({ light: "dawn" });
  });
});
