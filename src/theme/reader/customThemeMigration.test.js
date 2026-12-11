import RNFS from "react-native-fs";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as actionTypes from "../../common/actions/actionTypes";
import { logError } from "../../common/firebase/crashlytics";
import rootReducer from "../../common/reducer";
import { LEGACY_STORAGE_KEYS, migrateLegacyCustomThemes } from "./customThemeMigration";

jest.mock("../../common/firebase/crashlytics", () => ({
  logError: jest.fn(),
  logMessage: jest.fn(),
}));

const look = {
  backgroundType: "solid",
  backgroundColor: "#131416",
  translationColor: "#CED2D9",
  transliterationColor: "#67A2E4",
  vishraamLongColor: "#F3B13F",
  vishraamShortColor: "#6ECF96",
};
const DATA = "data:image/jpeg;base64,QUJD";

const run = async (state) => {
  const dispatched = [];
  await migrateLegacyCustomThemes({
    getState: () => ({ savedCustomThemes: [], customThemeConfig: null, ...state }),
    dispatch: (action) => dispatched.push(action),
  });
  return dispatched;
};

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

describe("migrateLegacyCustomThemes", () => {
  it("does nothing when there is nothing legacy", async () => {
    expect(await run({ savedCustomThemes: [{ ...look, id: "a", name: "A" }] })).toEqual([]);
    expect(RNFS.writeFile).not.toHaveBeenCalled();
  });

  it("moves the applied theme's base64 image out to a file", async () => {
    const acts = await run({
      customThemeConfig: { ...look, backgroundType: "image", backgroundImage: DATA },
    });
    expect(RNFS.writeFile).toHaveBeenCalledWith(
      expect.stringMatching(/bg-\d+\.jpg$/),
      "QUJD",
      "base64"
    );
    expect(acts).toHaveLength(1);
    expect(acts[0].type).toBe(actionTypes.SET_CUSTOM_THEME);
    expect(acts[0].value.backgroundImage).toMatch(/^bg-\d+\.jpg$/);
  });

  it("moves a saved theme's base64 image out to a file", async () => {
    const acts = await run({
      savedCustomThemes: [{ ...look, id: "a", name: "A", backgroundImage: DATA }],
    });
    expect(acts).toEqual([
      {
        type: actionTypes.SAVE_CUSTOM_THEME,
        value: expect.objectContaining({ id: "a", backgroundImage: expect.stringMatching(/^bg-/) }),
      },
    ]);
  });

  it("drops an image it cannot write rather than losing the theme", async () => {
    RNFS.writeFile.mockRejectedValueOnce(new Error("disk full"));
    const acts = await run({ customThemeConfig: { ...look, backgroundImage: DATA } });
    expect(acts[0].value).toMatchObject({ backgroundColor: "#131416", backgroundImage: null });
  });

  it("imports the first build's saved themes and removes its keys", async () => {
    await AsyncStorage.setItem(
      LEGACY_STORAGE_KEYS[1],
      JSON.stringify([
        { ...look, id: "old", name: "Old", backgroundImage: DATA, fontSize: "LARGE" },
        { ...look, id: "kept", name: "Already here" },
        { junk: true },
      ])
    );
    await AsyncStorage.setItem(LEGACY_STORAGE_KEYS[2], "old");
    const acts = await run({ savedCustomThemes: [{ ...look, id: "kept", name: "Kept" }] });

    expect(acts).toHaveLength(1);
    expect(acts[0].value).toMatchObject({ id: "old", name: "Old" });
    expect(acts[0].value.backgroundImage).toMatch(/^bg-/);
    // The size it was saved with comes back with it.
    expect(acts[0].value.fontSize).toBe("LARGE");
    const left = await AsyncStorage.multiGet(LEGACY_STORAGE_KEYS);
    expect(left.every(([, v]) => v === null)).toBe(true);
  });

  it("survives malformed legacy storage", async () => {
    await AsyncStorage.setItem(LEGACY_STORAGE_KEYS[1], "{not json");
    expect(await run({})).toEqual([]);
    expect(await AsyncStorage.getItem(LEGACY_STORAGE_KEYS[1])).toBeNull();
  });

  it("moves a linked theme's image once, leaving the applied copy linked", async () => {
    // The applied theme IS the saved one (same id). Saving it already carries
    // the file name onto the applied copy; converting a stale copy afterwards
    // wrote the image twice and unlinked the two.
    const night = {
      ...look,
      id: "n",
      name: "Night",
      backgroundType: "image",
      backgroundImage: DATA,
    };
    let state = rootReducer(undefined, { type: "@@INIT" });
    state = { ...state, savedCustomThemes: [night], customThemeConfig: night };
    const store = {
      getState: () => state,
      dispatch: (action) => {
        state = rootReducer(state, action);
      },
    };
    await migrateLegacyCustomThemes(store);

    expect(RNFS.writeFile).toHaveBeenCalledTimes(1);
    const [saved] = state.savedCustomThemes;
    expect(saved.backgroundImage).toMatch(/^bg-\d+\.jpg$/);
    expect(state.customThemeConfig).toMatchObject({
      id: "n",
      name: "Night",
      backgroundImage: saved.backgroundImage,
    });
  });

  it("gives up once on saved themes too large to read, and logs it", async () => {
    // Android throws on every read of a row past the CursorWindow limit.
    const keys = new Set(LEGACY_STORAGE_KEYS);
    const storage = {
      getAllKeys: jest.fn(async () => [...keys]),
      getItem: jest.fn(async () => {
        throw new Error("Row too big to fit into CursorWindow");
      }),
      multiRemove: jest.fn(async (removed) => removed.forEach((k) => keys.delete(k))),
    };
    const store = {
      getState: () => ({ savedCustomThemes: [], customThemeConfig: null }),
      dispatch: jest.fn(),
    };

    await migrateLegacyCustomThemes(store, storage);
    expect(logError).toHaveBeenCalledWith(
      "customThemeMigration: legacy saved themes unreadable:",
      expect.any(Error)
    );
    expect(store.dispatch).not.toHaveBeenCalled();
    expect(keys.size).toBe(0);

    // The next launch does not try again.
    await migrateLegacyCustomThemes(store, storage);
    expect(storage.getItem).toHaveBeenCalledTimes(1);
  });
});
