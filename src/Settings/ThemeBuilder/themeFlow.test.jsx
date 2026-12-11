import React from "react";
import * as ReactRedux from "react-redux";

import { configureStore } from "@reduxjs/toolkit";
import { act, fireEvent, render } from "@testing-library/react-native";
import { hexToHsl } from "@theme/colorUtils";
import { remoteThemeRows } from "@theme/reader/__fixtures__/remoteThemes";
import { mergeThemeRegistry } from "@theme/reader/registry";

import { applyTheme, saveCustomTheme } from "@common/actions";
import * as actionTypes from "@common/actions/actionTypes";
import reducer from "@common/reducer";
import { applySyncResult, snapshotSettings } from "@common/settings/syncModel";

import { showConfirm } from "@common";

import ThemeComponent from "../components/theme";
import Themes from "../Themes";

import { STEPS } from "./flow";
import ThemeBuilder from "./index";

// The Theme Builder and the Themes menu against the REAL store: real reducers,
// real action creators, real selectors. The screen tests mock the store, which
// is exactly why they could not see the two screens disagree about which theme
// is chosen. These walk the paths a person takes and check what each screen
// then shows.

jest.mock("react-redux", () => {
  const { useSyncExternalStore } = require("react");
  let store;
  return {
    setTestStore: (next) => {
      store = next;
    },
    useDispatch: () => store.dispatch,
    useStore: () => store,
    useSelector: (select) => useSyncExternalStore(store.subscribe, () => select(store.getState())),
    Provider: ({ children }) => children,
  };
});
jest.mock("@common/firebase/analytics", () => ({
  trackSettingEvent: jest.fn(),
  trackBaniArtistDefault: jest.fn(),
}));
jest.mock("../../services/themes/useRemoteThemesSync", () => ({
  useThemePickerRefresh: () => {},
}));
jest.mock("react-native-linear-gradient", () => "LinearGradient");
// The crop editor's drag and pinch; these flows crop with its screen-reader
// actions, which take the same path to the saved crop.
jest.mock("react-native-gesture-handler", () => {
  const { View } = require("react-native");
  const gesture = () => {
    const chain = {};
    ["onStart", "onUpdate", "onEnd"].forEach((name) => {
      chain[name] = () => chain;
    });
    return chain;
  };
  return {
    GestureHandlerRootView: View,
    GestureDetector: ({ children }) => children,
    Gesture: {
      Pan: gesture,
      Pinch: gesture,
      Tap: gesture,
      Race: () => ({}),
      Simultaneous: () => ({}),
    },
  };
});
jest.mock("react-native-reanimated", () => {
  const { useRef } = require("react");
  const RN = require("react-native");
  return {
    __esModule: true,
    default: { View: RN.View, Image: RN.Image },
    useSharedValue: (initial) => useRef({ value: initial }).current,
    useAnimatedStyle: (fn) => fn(),
    runOnJS: (fn) => fn,
    withTiming: (to) => to,
    withSpring: (to) => to,
    Easing: { out: (fn) => fn, cubic: (t) => t },
    Extrapolation: { CLAMP: "clamp" },
  };
});
// The preset catalog is fetched by its own hook; these flows are not about that.
jest.mock("../../services/themePresets/useThemePresets", () => ({
  usePresetPickerRefresh: () => {},
  reconcilePresetFiles: jest.fn(() => Promise.resolve()),
  releaseTriedPresets: () => {},
}));
jest.mock("react-native-image-picker", () => ({ launchImageLibrary: jest.fn() }));
jest.mock("@miblanchard/react-native-slider", () => {
  const { View } = require("react-native");
  return { Slider: (props) => require("react").createElement(View, props) };
});
jest.mock("../components/comon/SelectSheet", () => () => null);
jest.mock("@common/icons", () =>
  require("@common/test-utils/mocks/icons").createIconsMock({
    PencilIcon: () => null,
    ThemeIcon: () => null,
  })
);
jest.mock("@common", () => ({
  ...require("@common/test-utils/mocks/common").createCommonMock(),
  GradientDivider: () => null,
  STRINGS: require("../../common/localization").default,
  baseFontSize: require("../../common/helpers").default,
}));

const navigation = { goBack: jest.fn(), navigate: jest.fn(), setOptions: jest.fn() };

const newStore = () => {
  const store = configureStore({
    reducer,
    middleware: (defaults) => defaults({ serializableCheck: false, immutableCheck: false }),
  });
  ReactRedux.setTestStore(store);
  return store;
};

const builder = () => render(<ThemeBuilder navigation={navigation} />);
const menu = () => render(<Themes navigation={navigation} />);

// The Themes menu's tiles as [label, selected].
const tiles = (screen) =>
  screen
    .getAllByRole("radio")
    .map((tile) => [
      tile.props.accessibilityLabel.split(" — ")[0],
      tile.props.accessibilityState.selected,
    ]);
const chosenTiles = (screen) => tiles(screen).filter(([, selected]) => selected);

const saveAs = (screen, name) => {
  fireEvent.changeText(screen.getByTestId("theme-name-input"), name);
  fireEvent.press(screen.getByTestId("save-theme-confirm"));
};

// On the background question: a single colour of the user's own.
const setBackground = (screen, hex) => {
  fireEvent.press(screen.getByTestId("ground-custom"));
  fireEvent.changeText(screen.getByTestId("hex-input"), hex);
  fireEvent.press(screen.getByTestId("color-done"));
};
const STEP_COUNT = STEPS.length;
const next = (screen) => fireEvent.press(screen.getByTestId("step-next"));
// From the background question through the rest to the review.
const toReview = (screen) => {
  for (let i = 0; i < STEP_COUNT; i += 1) next(screen);
};
const useTheme = (screen) => fireEvent.press(screen.getByTestId("use-theme"));
const saveTheme = (screen) => fireEvent.press(screen.getByTestId("save-theme"));
// A saved theme's background question, from its review.
const editBackground = (screen, id) => {
  fireEvent.press(screen.getByTestId(`saved-theme-${id}`));
  fireEvent.press(screen.getByTestId("change-background"));
};

const hue = (hex) => hexToHsl(hex).h;
const hueDistance = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

beforeEach(() => jest.clearAllMocks());

describe("a new theme", () => {
  it("is named on Apply and then chosen in both screens, with no extra tile", () => {
    const store = newStore();
    const first = builder();
    fireEvent.press(first.getByTestId("create-theme"));
    setBackground(first, "5A1426");
    toReview(first);
    useTheme(first);
    expect(store.getState().theme).not.toBe("custom");
    saveAs(first, "Wine");
    first.unmount();

    const state = store.getState();
    expect(state.theme).toBe("custom");
    expect(state.savedCustomThemes.map((t) => t.name)).toEqual(["Wine"]);
    expect(state.customThemeConfig.id).toBe(state.savedCustomThemes[0].id);

    const picker = menu();
    expect(chosenTiles(picker)).toEqual([["Wine", true]]);
    expect(tiles(picker).filter(([label]) => label === "Custom")).toEqual([]);
    picker.unmount();

    const row = render(<ThemeComponent navigate={jest.fn()} />);
    expect(row.getByText("Wine")).toBeTruthy();
    row.unmount();

    const again = builder();
    const savedRow = again.getByTestId(`saved-theme-${state.customThemeConfig.id}`);
    expect(savedRow.props.accessibilityState).toEqual({ selected: true });
    expect(savedRow.props.accessibilityLabel).toBe("Wine, In use");
  });

  it("recolours the app's accent from a wine background, not the app blue", () => {
    const store = newStore();
    const screen = builder();
    fireEvent.press(screen.getByTestId("create-theme"));
    setBackground(screen, "5A1426");
    toReview(screen);
    useTheme(screen);
    saveAs(screen, "Wine");
    const { customThemeConfig } = store.getState();
    expect(customThemeConfig.accentColor).toBeNull();
    const record = mergeThemeRegistry(null, customThemeConfig).byId.custom;
    expect(hueDistance(hue(record.app.accent), hue("#5A1426"))).toBeLessThan(15);
    expect(record.app.headerFg).toBe(record.app.accent);
    expect(record.app.controlAccent).toBe(record.app.accent);
  });
});

describe("a saved theme", () => {
  const twoSaved = () => {
    const store = newStore();
    store.dispatch(
      saveCustomTheme({
        id: "custom_1",
        name: "Night",
        backgroundType: "solid",
        backgroundColor: "#131416",
      })
    );
    store.dispatch(
      saveCustomTheme({
        id: "custom_2",
        name: "Wine",
        backgroundType: "solid",
        backgroundColor: "#5A1426",
      })
    );
    return store;
  };

  it("tapped in the builder and applied is the one chosen everywhere", () => {
    const store = twoSaved();
    const screen = builder();
    fireEvent.press(screen.getByTestId("saved-theme-custom_2"));
    useTheme(screen);
    screen.unmount();

    expect(store.getState().customThemeConfig).toMatchObject({ id: "custom_2", name: "Wine" });
    const picker = menu();
    expect(chosenTiles(picker)).toEqual([["Wine", true]]);
    expect(tiles(picker).filter(([label]) => ["Night", "Wine", "Custom"].includes(label))).toEqual([
      ["Night", false],
      ["Wine", true],
    ]);
  });

  it("edited and applied saves the edit into it — still one tile, still chosen", () => {
    const store = twoSaved();
    store.dispatch(applyTheme("Default"));
    const screen = builder();
    editBackground(screen, "custom_1");
    setBackground(screen, "0B3D20");
    next(screen);
    useTheme(screen);
    screen.unmount();

    const state = store.getState();
    expect(state.savedCustomThemes).toHaveLength(2);
    expect(state.savedCustomThemes[0]).toMatchObject({
      id: "custom_1",
      backgroundColor: "#0B3D20",
    });
    expect(state.customThemeConfig).toEqual(state.savedCustomThemes[0]);
    expect(chosenTiles(menu())).toEqual([["Night", true]]);
  });

  it("chosen in the Themes menu is the one the builder marks applied", () => {
    twoSaved();
    const picker = menu();
    fireEvent.press(picker.getByLabelText(/^Night — /));
    expect(chosenTiles(picker)).toEqual([["Night", true]]);
    picker.unmount();
    const screen = builder();
    expect(screen.getByTestId("saved-theme-custom_1").props.accessibilityState).toEqual({
      selected: true,
    });
    expect(screen.getByTestId("saved-theme-custom_2").props.accessibilityState).toEqual({
      selected: false,
    });
  });

  it("deleted while applied returns the app to its default theme", () => {
    const store = twoSaved();
    const picker = menu();
    fireEvent.press(picker.getByLabelText(/^Wine — /));
    picker.unmount();

    const screen = builder();
    fireEvent.press(screen.getByLabelText("Delete Wine"));
    act(() => showConfirm.mock.calls[0][0].onConfirm());
    screen.unmount();

    const state = store.getState();
    expect(state.theme).toBe("Default");
    expect(state.customThemeConfig).toBeNull();
    expect(state.savedCustomThemes.map((t) => t.name)).toEqual(["Night"]);
    const after = menu();
    expect(chosenTiles(after)).toEqual([["Default", true]]);
  });
});

describe("a theme from another device", () => {
  it("arrives filed among the saved themes, and chosen", () => {
    const store = newStore();
    // What settings sync dispatches: the plain actions.
    store.dispatch({
      type: actionTypes.SET_CUSTOM_THEME,
      value: {
        id: "custom_9",
        name: "Remote",
        backgroundType: "solid",
        backgroundColor: "#202830",
      },
    });
    store.dispatch({ type: actionTypes.SET_THEME, value: "custom" });
    expect(chosenTiles(menu())).toEqual([["Remote", true]]);
  });
});

describe("settings sync", () => {
  it("never puts back the old theme when a sync lands right after Apply", () => {
    const store = newStore();
    store.dispatch(
      saveCustomTheme({
        id: "custom_1",
        name: "Night",
        backgroundType: "solid",
        backgroundColor: "#131416",
      })
    );
    store.dispatch(
      saveCustomTheme({
        id: "custom_2",
        name: "Wine",
        backgroundType: "solid",
        backgroundColor: "#5A1426",
      })
    );
    const night = store.getState().savedCustomThemes[0];
    // The server last told this phone "custom" / Night, at clock 100.
    const server = {
      settings: {
        theme: { value: "custom", updatedAt: 100 },
        customThemeConfig: { value: night, updatedAt: 100 },
      },
      syncedAt: 200,
    };
    const meta = { clocks: {}, base: { theme: 100, customThemeConfig: 100 }, lastSyncedAt: 200 };

    // Wine applied in the builder; its clock is not stamped yet when the
    // answer to a sync already in flight comes back with the old value.
    const screen = builder();
    fireEvent.press(screen.getByTestId("saved-theme-custom_2"));
    useTheme(screen);
    const { actions } = applySyncResult(server, {
      snapshot: snapshotSettings(store.getState()),
      meta,
    });
    actions.forEach((action) => store.dispatch(action));
    expect(actions).toEqual([]);
    expect(store.getState().customThemeConfig.id).toBe("custom_2");
  });
});

// The themes we provide take one change: a curated picture behind them, chosen
// in the builder the way a saved theme is edited.
describe("a built-in theme in the builder", () => {
  const dawn = {
    id: "dawn",
    names: { en: "Golden dawn" },
    opacity: 0.25,
    version: "111111111111",
  };
  const dusk = { ...dawn, id: "dusk", names: { en: "Dusk" } };
  const withCatalog = (store) => {
    store.dispatch({
      type: actionTypes.SET_REMOTE_THEMES,
      payload: { version: 1, fetchedAt: 1, themes: remoteThemeRows },
    });
    store.dispatch({
      type: actionTypes.SET_THEME_PRESETS,
      value: { list: [dawn, dusk], fetchedAt: 1 },
    });
    store.dispatch({
      type: actionTypes.SET_PRESET_FILE,
      payload: { id: "dawn", file: "preset-dawn-111111111111.jpg" },
    });
    return store;
  };
  const checked = (screen, id) => screen.getByTestId(id).props.accessibilityState.checked;

  it("lists Light, Dark and every theme the backend serves, with no rename or delete", () => {
    withCatalog(newStore());
    const screen = builder();
    ["light", "dark", ...remoteThemeRows.map((r) => r.id)].forEach((id) =>
      expect(screen.getByTestId(`built-in-theme-${id}`)).toBeTruthy()
    );
    expect(screen.queryByTestId("rename-theme-puratan")).toBeNull();
    expect(screen.queryByTestId("delete-theme-puratan")).toBeNull();
  });

  it("marks the one the app is wearing", () => {
    const store = withCatalog(newStore());
    store.dispatch(applyTheme("puratan"));
    const screen = builder();
    expect(screen.getByTestId("built-in-theme-puratan").props.accessibilityState).toEqual({
      selected: true,
    });
    expect(screen.getByTestId("built-in-theme-light").props.accessibilityState).toEqual({
      selected: false,
    });
  });

  it("loads with only our pictures to choose from — no own photo, colours or font", () => {
    withCatalog(newStore());
    const screen = builder();
    fireEvent.press(screen.getByTestId("built-in-theme-puratan"));
    expect(screen.getByTestId("builder-built-in")).toBeTruthy();
    expect(screen.getByText("Puratan")).toBeTruthy();
    expect(checked(screen, "built-in-preset-none")).toBe(true);
    expect(screen.getByTestId("built-in-preset-dawn")).toBeTruthy();
    expect(screen.queryByTestId("pick-image")).toBeNull();
    expect(screen.queryByTestId("builder-preset")).toBeNull();
    expect(screen.queryByTestId("color-field-background")).toBeNull();
    expect(screen.queryByTestId("ground-custom")).toBeNull();
    expect(screen.queryByText("Accent Color")).toBeNull();
  });

  it("applies the picture and the theme together, leaving the user's own themes alone", () => {
    const store = withCatalog(newStore());
    const screen = builder();
    fireEvent.press(screen.getByTestId("built-in-theme-puratan"));
    fireEvent.press(screen.getByTestId("built-in-preset-dawn"));
    useTheme(screen);
    const state = store.getState();
    expect(state.theme).toBe("puratan");
    expect(state.themeBackgrounds).toEqual({ puratan: "dawn" });
    expect(navigation.goBack).toHaveBeenCalled();
    // Nothing of the user's own themes changed.
    expect(state.savedCustomThemes).toEqual([]);
    expect(state.customThemeConfig).toBeNull();
  });

  it("applies Light as the Light appearance, not as a designed theme", () => {
    const store = withCatalog(newStore());
    const screen = builder();
    fireEvent.press(screen.getByTestId("built-in-theme-light"));
    fireEvent.press(screen.getByTestId("built-in-preset-dawn"));
    useTheme(screen);
    expect(store.getState().theme).toBe("Light");
    expect(store.getState().themeBackgrounds).toEqual({ light: "dawn" });
  });

  it("saves the picture without asking for a name, and keeps the theme the app wears", () => {
    const store = withCatalog(newStore());
    const screen = builder();
    fireEvent.press(screen.getByTestId("built-in-theme-blue"));
    fireEvent.press(screen.getByTestId("built-in-preset-dusk"));
    saveTheme(screen);
    expect(screen.queryByTestId("theme-name-input")).toBeNull();
    expect(store.getState().themeBackgrounds).toEqual({ blue: "dusk" });
    expect(store.getState().theme).toBe("Default");
  });

  it("opens on the picture saved for it, and None takes it away", () => {
    const store = withCatalog(newStore());
    store.dispatch({ type: actionTypes.SET_THEME_BACKGROUNDS, value: { sanjh: "dawn" } });
    const screen = builder();
    fireEvent.press(screen.getByTestId("built-in-theme-sanjh"));
    expect(checked(screen, "built-in-preset-dawn")).toBe(true);
    fireEvent.press(screen.getByTestId("built-in-preset-none"));
    saveTheme(screen);
    expect(store.getState().themeBackgrounds).toEqual({});
  });

  it("asks before leaving with a picture chosen but not kept, and not otherwise", () => {
    withCatalog(newStore());
    const screen = builder();
    fireEvent.press(screen.getByTestId("built-in-theme-kesari"));
    fireEvent.press(screen.getByLabelText("Go back"));
    expect(showConfirm).not.toHaveBeenCalled();
    expect(screen.getByTestId("builder-home")).toBeTruthy();
    fireEvent.press(screen.getByTestId("built-in-theme-kesari"));
    fireEvent.press(screen.getByTestId("built-in-preset-dawn"));
    fireEvent.press(screen.getByLabelText("Go back"));
    expect(showConfirm).toHaveBeenCalledTimes(1);
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it("goes back to the themes, and from there to a saved theme or a new one", () => {
    const store = withCatalog(newStore());
    store.dispatch(
      saveCustomTheme({
        id: "custom_1",
        name: "Night",
        backgroundType: "solid",
        backgroundColor: "#131416",
      })
    );
    const screen = builder();
    fireEvent.press(screen.getByTestId("built-in-theme-puratan"));
    fireEvent.press(screen.getByLabelText("Go back"));
    editBackground(screen, "custom_1");
    expect(screen.getByTestId("ground-custom")).toBeTruthy();
    expect(screen.queryByTestId("built-in-preset-none")).toBeNull();
    next(screen);
    fireEvent.press(screen.getByLabelText("Go back"));
    // This theme names no font, so it opens on the user's own: a change to confirm dropping.
    act(() => showConfirm.mock.calls[0][0].onConfirm());
    fireEvent.press(screen.getByTestId("create-theme"));
    expect(screen.getByTestId("builder-step-background")).toBeTruthy();
  });

  it("leaves a theme the backend withdraws while it is loaded", () => {
    const store = withCatalog(newStore());
    const screen = builder();
    fireEvent.press(screen.getByTestId("built-in-theme-puratan"));
    act(() => {
      store.dispatch({
        type: actionTypes.SET_REMOTE_THEMES,
        payload: {
          version: 2,
          fetchedAt: 2,
          themes: remoteThemeRows.map((r) => (r.id === "puratan" ? { ...r, enabled: false } : r)),
        },
      });
    });
    expect(screen.queryByTestId("built-in-theme-puratan")).toBeNull();
    expect(screen.queryByTestId("built-in-preset-none")).toBeNull();
    expect(screen.getByTestId("builder-home")).toBeTruthy();
  });

  it("shows the picture in the Themes menu once applied", () => {
    const store = withCatalog(newStore());
    const screen = builder();
    fireEvent.press(screen.getByTestId("built-in-theme-puratan"));
    fireEvent.press(screen.getByTestId("built-in-preset-dawn"));
    useTheme(screen);
    screen.unmount();
    expect(chosenTiles(menu())).toEqual([["Puratan", true]]);
    expect(store.getState().themeBackgrounds.puratan).toBe("dawn");
  });
});

// A picture is cropped the way a profile picture is: in a screen-shaped frame,
// each orientation on its own. These crop through the editor's screen-reader
// actions — the drag and pinch reach the same saved crop (see
// PictureCropModal.test) — and check what is stored and synced.
describe("cropping a theme's picture", () => {
  const dawn = {
    id: "dawn",
    names: { en: "Golden dawn" },
    opacity: 0.25,
    version: "111111111111",
  };
  const dusk = { ...dawn, id: "dusk", names: { en: "Dusk" } };
  const withCatalog = (store) => {
    store.dispatch({
      type: actionTypes.SET_REMOTE_THEMES,
      payload: { version: 1, fetchedAt: 1, themes: remoteThemeRows },
    });
    store.dispatch({
      type: actionTypes.SET_THEME_PRESETS,
      value: { list: [dawn, dusk], fetchedAt: 1 },
    });
    store.dispatch({
      type: actionTypes.SET_PRESET_FILE,
      payload: { id: "dawn", file: "preset-dawn-111111111111.jpg" },
    });
    return store;
  };
  // Opens the crop, lets the phone report the frame's space and the picture's
  // size, zooms in once, and keeps it.
  const cropZoomedIn = (screen) => {
    fireEvent.press(screen.getByTestId("adjust-picture"));
    fireEvent(screen.getByTestId("picture-crop-area"), "layout", {
      nativeEvent: { layout: { width: 400, height: 640 } },
    });
    fireEvent(screen.getByTestId("picture-crop-image"), "load", {
      nativeEvent: { source: { width: 494, height: 619 } },
    });
    fireEvent(screen.getByTestId("picture-crop-frame"), "accessibilityAction", {
      nativeEvent: { actionName: "zoomIn" },
    });
    fireEvent.press(screen.getByTestId("picture-crop-done"));
  };
  const zoomedIn = {
    portrait: { fit: "fill", x: 0.5, y: 0.5, zoom: 1.25 },
    landscape: { fit: "fill", x: 0.5, y: 0.5, zoom: 1 },
  };

  it("keeps a built-in theme's crop with its picture, in the synced setting", () => {
    const store = withCatalog(newStore());
    const screen = builder();
    fireEvent.press(screen.getByTestId("built-in-theme-puratan"));
    fireEvent.press(screen.getByTestId("built-in-preset-dawn"));
    cropZoomedIn(screen);
    saveTheme(screen);
    expect(store.getState().themeBackgrounds).toEqual({
      puratan: { preset: "dawn", layout: zoomedIn },
    });
    expect(snapshotSettings(store.getState()).themeBackgrounds).toEqual({
      puratan: { preset: "dawn", layout: zoomedIn },
    });
  });

  it("opens a built-in theme on its saved crop, and a crop alone is a change to keep", () => {
    const store = withCatalog(newStore());
    store.dispatch({
      type: actionTypes.SET_THEME_BACKGROUNDS,
      value: { puratan: { preset: "dawn", layout: zoomedIn } },
    });
    const screen = builder();
    fireEvent.press(screen.getByTestId("built-in-theme-puratan"));
    fireEvent.press(screen.getByLabelText("Go back"));
    expect(showConfirm).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId("built-in-theme-puratan"));
    cropZoomedIn(screen);
    fireEvent.press(screen.getByLabelText("Go back"));
    expect(showConfirm).toHaveBeenCalledTimes(1);
  });

  it("starts a different picture uncropped", () => {
    const store = withCatalog(newStore());
    store.dispatch({
      type: actionTypes.SET_PRESET_FILE,
      payload: { id: "dusk", file: "preset-dusk-111111111111.jpg" },
    });
    const screen = builder();
    fireEvent.press(screen.getByTestId("built-in-theme-puratan"));
    fireEvent.press(screen.getByTestId("built-in-preset-dawn"));
    cropZoomedIn(screen);
    fireEvent.press(screen.getByTestId("built-in-preset-dusk"));
    saveTheme(screen);
    expect(store.getState().themeBackgrounds).toEqual({ puratan: "dusk" });
  });

  it("offers no crop before the picture is on the phone, or with no picture", () => {
    withCatalog(newStore());
    const screen = builder();
    fireEvent.press(screen.getByTestId("built-in-theme-puratan"));
    expect(screen.queryByTestId("adjust-picture")).toBeNull();
    fireEvent.press(screen.getByTestId("built-in-preset-dusk"));
    expect(screen.queryByTestId("adjust-picture")).toBeNull();
    fireEvent.press(screen.getByTestId("built-in-preset-dawn"));
    expect(screen.getByTestId("adjust-picture")).toBeTruthy();
  });

  it("keeps a theme of the user's own's crop in the theme, which is what syncs", () => {
    const store = withCatalog(newStore());
    const screen = builder();
    fireEvent.press(screen.getByTestId("create-theme"));
    fireEvent.press(screen.getByTestId("background-kind-image"));
    fireEvent.press(screen.getByTestId("builder-preset-dawn"));
    cropZoomedIn(screen);
    toReview(screen);
    useTheme(screen);
    saveAs(screen, "Dawn crop");
    const state = store.getState();
    expect(state.savedCustomThemes[0].backgroundImageLayout).toEqual(zoomedIn);
    expect(state.customThemeConfig.backgroundImageLayout).toEqual(zoomedIn);
  });
});
