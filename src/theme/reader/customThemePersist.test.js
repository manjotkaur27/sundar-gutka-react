import { combineReducers, configureStore } from "@reduxjs/toolkit";
import { persistReducer, persistStore } from "redux-persist";
import customThemePersistTransform, {
  restoreCustomThemeConfig,
  restoreSavedCustomThemes,
} from "./customThemePersist";

const look = { backgroundType: "solid", backgroundColor: "#131416" };

// Storage holding one persisted root, serialised the way redux-persist writes it.
const storageWith = (slices) => ({
  getItem: jest.fn(async () =>
    JSON.stringify(
      Object.fromEntries(Object.entries(slices).map(([k, v]) => [k, JSON.stringify(v)]))
    )
  ),
  setItem: jest.fn(async () => {}),
  removeItem: jest.fn(async () => {}),
});

// The two real-shaped slices, behind the same persistReducer setup the app
// uses (autoMergeLevel1 is redux-persist's default reconciler).
const rehydrate = async (slices) => {
  const reducer = combineReducers({
    customThemeConfig: (state = null) => state,
    savedCustomThemes: (state = []) => state,
  });
  const persisted = persistReducer(
    { key: "root", storage: storageWith(slices), transforms: [customThemePersistTransform] },
    reducer
  );
  const store = configureStore({
    reducer: persisted,
    middleware: (getDefault) => getDefault({ serializableCheck: false }),
  });
  await new Promise((resolve) => {
    persistStore(store, null, resolve);
  });
  return store.getState();
};

describe("custom theme persist transform", () => {
  it("rejects a stored config that is not a theme, instead of restoring it raw", async () => {
    // The case a reducer could not handle: sanitising to null equals the
    // initial state, so autoMergeLevel1 put the raw value back.
    const state = await rehydrate({ customThemeConfig: { junk: true }, savedCustomThemes: [] });
    expect(state.customThemeConfig).toBeNull();
  });

  it("restores a valid config cleaned of unknown fields", async () => {
    const state = await rehydrate({ customThemeConfig: { ...look, fontSize: "LARGE", junk: 1 } });
    expect(state.customThemeConfig).toMatchObject({ ...look, fontSize: "LARGE" });
    expect(state.customThemeConfig).not.toHaveProperty("junk");
  });

  it("drops saved themes that are not themes", async () => {
    const state = await rehydrate({
      savedCustomThemes: [{ ...look, id: "a", name: "A" }, { ...look, id: "b" }, "junk"],
    });
    expect(state.savedCustomThemes.map((t) => t.id)).toEqual(["a"]);
  });

  it("keeps a legacy base64 image for the migration to move out", () => {
    const legacy = { ...look, backgroundImage: "data:image/png;base64,QQ" };
    expect(restoreCustomThemeConfig(legacy).backgroundImage).toBe(legacy.backgroundImage);
    expect(restoreSavedCustomThemes([{ ...legacy, id: "a", name: "A" }])[0].backgroundImage).toBe(
      legacy.backgroundImage
    );
  });

  it("turns a non-list of saved themes into an empty list", () => {
    expect(restoreSavedCustomThemes({ nope: 1 })).toEqual([]);
  });
});
