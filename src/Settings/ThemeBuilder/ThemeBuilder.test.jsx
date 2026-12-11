import React from "react";
import { StyleSheet } from "react-native";
import RNFS from "react-native-fs";

import { act, fireEvent, render, waitFor } from "@testing-library/react-native";

import { getMockDispatch, setMockState } from "@common/test-utils/mocks/react-redux";

import { showConfirm, showErrorToast } from "@common";

import { STEPS, stepIndexOf } from "./flow";
import ThemeBuilder from "./index";

jest.mock("react-native-linear-gradient", () => "LinearGradient");
// The preset catalog is fetched by its own hook; these screens are not about that.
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
jest.mock("@common/icons", () =>
  require("@common/test-utils/mocks/icons").createIconsMock({ PencilIcon: () => null })
);
jest.mock("@common/actions", () => ({
  applyTheme: jest.fn((value) => ({ type: "applyTheme", value })),
  setCustomTheme: jest.fn((value) => ({ type: "setCustomTheme", value })),
  saveCustomTheme: jest.fn((value) => ({ type: "saveCustomTheme", value })),
  renameCustomTheme: jest.fn((id, name) => ({ type: "renameCustomTheme", id, name })),
  deleteCustomTheme: jest.fn((id) => ({ type: "deleteCustomTheme", id })),
  chooseBaniFontFace: jest.fn((value) => ({ type: "chooseBaniFontFace", value })),
}));
jest.mock("@common", () => {
  const { createCommonMock } = require("@common/test-utils/mocks/common");
  return {
    ...createCommonMock(),
    GradientDivider: () => null,
    STRINGS: require("../../common/localization").default,
    baseFontSize: require("../../common/helpers").default,
  };
});

const night = {
  id: "custom_1",
  name: "Night",
  fontFamily: "AnmolLipiSG",
  backgroundType: "solid",
  backgroundColor: "#131416",
  gradientStops: null,
  gradientDirectionKey: "vertical",
  backgroundImage: null,
  backgroundImageOpacity: 0.25,
  translationColor: "#CED2D9",
  transliterationColor: "#67A2E4",
  vishraamLongColor: "#F3B13F",
  vishraamShortColor: "#6ECF96",
};

const navigation = { goBack: jest.fn(), navigate: jest.fn(), setOptions: jest.fn() };
const open = (params) =>
  render(<ThemeBuilder navigation={navigation} route={params ? { params } : undefined} />);
const dispatched = () => getMockDispatch().mock.calls.map(([action]) => action);
const ofType = (type) => dispatched().filter((a) => a.type === type);
const checked = (node) => node.props.accessibilityState?.checked;
// The app wearing `theme`, which — like every applied theme — is a saved one.
const wearing = (theme, others = []) =>
  setMockState({
    theme: "custom",
    customThemeConfig: theme,
    savedCustomThemes: [theme, ...others],
  });

// Through the flow as a person would: a new theme through every question to
// its review; a saved theme opened (its review); one question from a review.
const STEP_COUNT = STEPS.length;
const toReview = (screen) => {
  fireEvent.press(screen.getByTestId("create-theme"));
  for (let i = 0; i < STEP_COUNT; i += 1) fireEvent.press(screen.getByTestId("step-next"));
};
const openSaved = (screen, id = "custom_1") =>
  fireEvent.press(screen.getByTestId(`saved-theme-${id}`));
const toStep = (screen, key) => fireEvent.press(screen.getByTestId(`change-${key}`));
const done = (screen) => fireEvent.press(screen.getByTestId("step-next"));
const back = (screen) => fireEvent.press(screen.getByLabelText("Go back"));

beforeEach(() => {
  jest.clearAllMocks();
  setMockState({
    theme: "Default",
    fontSize: "SMALL",
    baniFontFace: "GurbaniAkharTrue",
    ownBaniFontFace: "GurbaniAkharTrue",
    language: "en-US",
    savedCustomThemes: [night],
    customThemeConfig: null,
  });
});

describe("Theme Builder — the flow", () => {
  it("opens on the themes, with one big way to make a new one", () => {
    const screen = open();
    expect(screen.getByTestId("builder-home")).toBeTruthy();
    expect(screen.getByTestId("create-theme").props.accessibilityLabel).toBe("Create Theme");
  });

  it("shows one setting per screen, in order, titled with the setting's own name", () => {
    const screen = open();
    fireEvent.press(screen.getByTestId("create-theme"));
    const steps = [
      ["background", "Background"],
      ["letters", "Bani Font"],
      ["size", "Font Size"],
      ["align", "Alignment"],
      ["translation", "Translation Color"],
      ["transliteration", "Transliteration Color"],
      ["vishraam", "Vishraam Colors"],
      ["accent", "Accent Color"],
    ];
    steps.forEach(([key, title], i) => {
      expect(screen.getByTestId(`builder-step-${key}`)).toBeTruthy();
      expect(screen.getByText(`Step ${i + 1} of 8`)).toBeTruthy();
      expect(screen.getByText(title)).toBeTruthy();
      done(screen);
    });
    expect(screen.getByTestId("builder-review")).toBeTruthy();
    expect(screen.getByText("Your Theme")).toBeTruthy();
  });

  it("names the way on: Next, then Review on the last setting", () => {
    const screen = open();
    fireEvent.press(screen.getByTestId("create-theme"));
    expect(screen.getByTestId("step-next").props.accessibilityLabel).toBe("Next");
    for (let i = 0; i < STEP_COUNT - 1; i += 1) done(screen);
    expect(screen.getByTestId("step-next").props.accessibilityLabel).toBe("Review");
  });

  it("offers Exit on every step and on the review", () => {
    const screen = open();
    fireEvent.press(screen.getByTestId("create-theme"));
    for (let i = 0; i < STEP_COUNT; i += 1) {
      expect(screen.getByTestId("exit-theme").props.accessibilityLabel).toBe("Exit");
      done(screen);
    }
    expect(screen.getByTestId("builder-review")).toBeTruthy();
    expect(screen.getByTestId("exit-theme")).toBeTruthy();
  });

  it("exits a new theme straight back to the themes when nothing changed", () => {
    const screen = open();
    fireEvent.press(screen.getByTestId("create-theme"));
    done(screen);
    fireEvent.press(screen.getByTestId("exit-theme"));
    expect(showConfirm).not.toHaveBeenCalled();
    expect(screen.getByTestId("builder-home")).toBeTruthy();
  });

  it("asks before exiting with changes, and drops them on Discard", () => {
    const screen = open();
    fireEvent.press(screen.getByTestId("create-theme"));
    fireEvent.press(screen.getByTestId("background-kind-gradient"));
    done(screen);
    fireEvent.press(screen.getByTestId("exit-theme"));
    const options = showConfirm.mock.calls[0][0];
    expect(options.title).toBe("Discard changes?");
    act(() => options.onConfirm());
    expect(screen.getByTestId("builder-home")).toBeTruthy();
    expect(ofType("saveCustomTheme")).toEqual([]);
  });

  it("exits out of the builder when the theme was started from the Themes menu", () => {
    const screen = open({ start: "new" });
    fireEvent.press(screen.getByTestId("exit-theme"));
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it("goes back one question at a time, and from the review to the last one", () => {
    const screen = open();
    toReview(screen);
    back(screen);
    expect(screen.getByTestId("builder-step-accent")).toBeTruthy();
    back(screen);
    expect(screen.getByTestId("builder-step-vishraam")).toBeTruthy();
  });

  it("opens one question from the review, and Done comes straight back", () => {
    const screen = open();
    toReview(screen);
    toStep(screen, "letters");
    expect(screen.getByTestId("builder-step-letters")).toBeTruthy();
    expect(screen.getByTestId("step-next").props.accessibilityLabel).toBe("Done");
    fireEvent.press(screen.getByTestId("font-AnmolLipiSG"));
    done(screen);
    expect(screen.getByTestId("builder-review")).toBeTruthy();
    expect(screen.getByTestId("change-letters").props.accessibilityLabel).toBe(
      "Bani Font, Anmol Lipi"
    );
  });

  it("from the Themes menu's Create Theme, starts at the first question and Back returns there", () => {
    const screen = open({ start: "new" });
    expect(screen.getByTestId("builder-step-background")).toBeTruthy();
    back(screen);
    expect(showConfirm).not.toHaveBeenCalled();
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });
});

describe("Theme Builder — opened from a theme's menu", () => {
  it("opens a saved theme straight on its review, and Back returns to the menu", () => {
    const screen = open({ edit: "custom_1" });
    expect(screen.getByTestId("builder-review")).toBeTruthy();
    back(screen);
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it("opens one of ours straight on its picture, and Back returns to the menu", () => {
    const screen = open({ builtIn: "light" });
    expect(screen.getByTestId("builder-built-in")).toBeTruthy();
    back(screen);
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it("shows the first screen for a theme no longer saved", () => {
    const screen = open({ edit: "custom_gone" });
    expect(screen.getByTestId("builder-home")).toBeTruthy();
  });
});

describe("Theme Builder — saved themes", () => {
  it("labels rename and delete per theme, at a full touch target", () => {
    const { getByLabelText } = open();
    [getByLabelText("Rename Night"), getByLabelText("Delete Night")].forEach((button) => {
      expect(button.props.accessibilityRole).toBe("button");
    });
  });

  it("renames from the pencil without crashing, and without saving the theme", () => {
    const { getByLabelText, getByTestId } = open();
    fireEvent.press(getByLabelText("Rename Night"));
    const input = getByTestId("theme-name-input");
    expect(input.props.value).toBe("Night");
    fireEvent.changeText(input, "Evening");
    fireEvent.press(getByTestId("save-theme-confirm"));
    expect(ofType("renameCustomTheme")).toEqual([
      { type: "renameCustomTheme", id: "custom_1", name: "Evening" },
    ]);
    expect(ofType("saveCustomTheme")).toEqual([]);
  });

  it("asks before deleting, in the app's language, then deletes", () => {
    const { getByLabelText } = open();
    fireEvent.press(getByLabelText("Delete Night"));
    const options = showConfirm.mock.calls[0][0];
    expect(options).toMatchObject({
      title: "Delete theme?",
      message: "“Night” will be deleted. This cannot be undone.",
      confirmText: "Delete",
      destructive: true,
    });
    act(() => options.onConfirm());
    expect(ofType("deleteCustomTheme")).toEqual([{ type: "deleteCustomTheme", id: "custom_1" }]);
  });

  it("opens a saved theme on its review, under its own name", () => {
    const screen = open();
    openSaved(screen);
    expect(screen.getByTestId("builder-review")).toBeTruthy();
    expect(screen.getByText("Night")).toBeTruthy();
  });
});

describe("Theme Builder — size and alignment", () => {
  const toQuestion = (screen, key) => {
    fireEvent.press(screen.getByTestId("create-theme"));
    for (let i = 0; i < stepIndexOf(key); i += 1) done(screen);
  };
  const saveAs = (screen, name) => {
    fireEvent.press(screen.getByTestId("save-theme"));
    fireEvent.changeText(screen.getByTestId("theme-name-input"), name);
    fireEvent.press(screen.getByTestId("save-theme-confirm"));
    return ofType("saveCustomTheme")[0].value;
  };

  it("asks the size starting from the app's own, and keeps the one chosen", () => {
    setMockState({ fontSize: "MEDIUM" });
    const screen = open();
    toQuestion(screen, "size");
    expect(checked(screen.getByTestId("size-MEDIUM"))).toBe(true);
    fireEvent.press(screen.getByTestId("size-EXTRA_LARGE"));
    expect(checked(screen.getByTestId("size-EXTRA_LARGE"))).toBe(true);
    for (let i = stepIndexOf("size"); i < STEP_COUNT; i += 1) done(screen);
    expect(screen.getByTestId("change-size").props.accessibilityLabel).toBe(
      "Font Size, Extra Large"
    );
    expect(saveAs(screen, "Big").fontSize).toBe("EXTRA_LARGE");
  });

  it("starts verses as the Reader lines them, and keeps an alignment chosen", () => {
    const screen = open();
    toQuestion(screen, "align");
    expect(checked(screen.getByTestId("align-auto"))).toBe(true);
    fireEvent.press(screen.getByTestId("align-justify"));
    expect(checked(screen.getByTestId("align-justify"))).toBe(true);
    for (let i = stepIndexOf("align"); i < STEP_COUNT; i += 1) done(screen);
    expect(screen.getByTestId("change-align").props.accessibilityLabel).toBe("Alignment, Justify");
    expect(saveAs(screen, "Even").verseAlign).toBe("justify");
  });

  it("shows the app's size for a theme saved without one, and opening it is no change", () => {
    setMockState({ fontSize: "LARGE" });
    const screen = open({ edit: "custom_1" });
    expect(screen.getByTestId("change-size").props.accessibilityLabel).toBe("Font Size, Large");
    back(screen);
    expect(showConfirm).not.toHaveBeenCalled();
  });

  // Choosing it again is what brings a theme's letters and size onto the app.
  it("puts a theme saved over the one the app is wearing on again", () => {
    wearing(night);
    const screen = open({ edit: "custom_1" });
    toStep(screen, "size");
    fireEvent.press(screen.getByTestId("size-LARGE"));
    done(screen);
    fireEvent.press(screen.getByTestId("save-theme"));
    fireEvent.press(screen.getByTestId("save-theme-confirm"));
    expect(ofType("saveCustomTheme")[0].value).toMatchObject({ id: "custom_1", fontSize: "LARGE" });
    expect(ofType("applyTheme")).toEqual([{ type: "applyTheme", value: "custom" }]);
  });

  it("leaves the theme the app is wearing alone when another is saved", () => {
    wearing({ ...night, id: "custom_9", name: "Other" }, [night]);
    const screen = open({ edit: "custom_1" });
    toStep(screen, "align");
    fireEvent.press(screen.getByTestId("align-center"));
    done(screen);
    fireEvent.press(screen.getByTestId("save-theme"));
    fireEvent.press(screen.getByTestId("save-theme-confirm"));
    expect(ofType("saveCustomTheme")[0].value).toMatchObject({ verseAlign: "center" });
    expect(ofType("applyTheme")).toEqual([]);
  });
});

describe("Theme Builder — saving", () => {
  it("saves a new theme under a new id, suggesting a name, then shows it among the themes", () => {
    const screen = open();
    toReview(screen);
    fireEvent.press(screen.getByTestId("save-theme"));
    expect(screen.queryByTestId("save-as-new")).toBeNull();
    expect(screen.getByTestId("theme-name-input").props.value).toBe("My theme");
    fireEvent.changeText(screen.getByTestId("theme-name-input"), "Mine");
    fireEvent.press(screen.getByTestId("save-theme-confirm"));
    const [{ value }] = ofType("saveCustomTheme");
    expect(value.name).toBe("Mine");
    expect(value.id).toMatch(/^custom_\d+$/);
    expect(value.id).not.toBe("custom_1");
    expect(screen.getByTestId("builder-home")).toBeTruthy();
  });

  it("suggests a name no saved theme has", () => {
    setMockState({ savedCustomThemes: [night, { ...night, id: "custom_2", name: "My theme" }] });
    const screen = open();
    toReview(screen);
    fireEvent.press(screen.getByTestId("save-theme"));
    expect(screen.getByTestId("theme-name-input").props.value).toBe("My theme 2");
  });

  it("offers Save and Save as new for a saved theme", () => {
    const screen = open();
    openSaved(screen);
    // Save updates the theme…
    fireEvent.press(screen.getByTestId("save-theme"));
    fireEvent.press(screen.getByTestId("save-theme-confirm"));
    expect(ofType("saveCustomTheme")[0].value).toMatchObject({ id: "custom_1", name: "Night" });

    // …and Save as new keeps it, adding a copy.
    openSaved(screen);
    fireEvent.press(screen.getByTestId("save-theme"));
    fireEvent.changeText(screen.getByTestId("theme-name-input"), "Night copy");
    fireEvent.press(screen.getByTestId("save-as-new"));
    const copy = ofType("saveCustomTheme")[1].value;
    expect(copy.name).toBe("Night copy");
    expect(copy.id).not.toBe("custom_1");
  });
});

describe("Theme Builder — reset and apply", () => {
  it("resets the builder only, never the app's theme", () => {
    wearing({ ...night, backgroundColor: "#222222" });
    const screen = open();
    openSaved(screen);
    toStep(screen, "background");
    // #222222 is none of the named colours: it shows as the user's own.
    expect(checked(screen.getByTestId("ground-custom"))).toBe(true);
    done(screen);

    fireEvent.press(screen.getByLabelText("Reset Theme Settings"));
    const options = showConfirm.mock.calls[0][0];
    expect(options.title).toBe("Reset Theme Settings");
    act(() => options.onConfirm());

    expect(dispatched()).toEqual([]);
    // A new theme from the first question, on the plain appearance's own ground.
    expect(screen.getByTestId("builder-step-background")).toBeTruthy();
    expect(checked(screen.getByTestId("ground-custom"))).toBe(false);
    expect(checked(screen.getByTestId("ground-white"))).toBe(true);
  });

  it("names a theme never saved before applying it, then saves and applies it", () => {
    const screen = open();
    toReview(screen);
    fireEvent.press(screen.getByTestId("use-theme"));
    // Nothing goes on the app until it has a name.
    expect(ofType("setCustomTheme")).toEqual([]);
    expect(screen.getByText("Save and Apply")).toBeTruthy();

    fireEvent.changeText(screen.getByTestId("theme-name-input"), "Mine");
    fireEvent.press(screen.getByTestId("save-theme-confirm"));
    const [{ value: saved }] = ofType("saveCustomTheme");
    expect(saved).toMatchObject({ name: "Mine" });
    expect(saved.id).toMatch(/^custom_\d+$/);
    expect(ofType("setCustomTheme")).toEqual([{ type: "setCustomTheme", value: saved }]);
    expect(ofType("applyTheme")).toEqual([{ type: "applyTheme", value: "custom" }]);
    expect(ofType("chooseBaniFontFace")).toEqual([]);
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it("applies an unchanged saved theme as it is, without saving it again", () => {
    const screen = open();
    openSaved(screen);
    fireEvent.press(screen.getByTestId("use-theme"));
    expect(ofType("saveCustomTheme")).toEqual([]);
    expect(ofType("setCustomTheme")[0].value).toBe(night);
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it("saves changes into the theme being edited when applying it", () => {
    const screen = open();
    openSaved(screen);
    toStep(screen, "background");
    fireEvent.press(screen.getByTestId("background-kind-gradient"));
    done(screen);
    fireEvent.press(screen.getByTestId("use-theme"));
    const [{ value: saved }] = ofType("saveCustomTheme");
    expect(saved).toMatchObject({ id: "custom_1", name: "Night", backgroundType: "gradient" });
    expect(ofType("setCustomTheme")).toEqual([{ type: "setCustomTheme", value: saved }]);
  });
});

describe("Theme Builder — readability", () => {
  it("names a Vishraam colour below AA for text on the review, and only there", () => {
    wearing({ ...night, vishraamLongColor: "#D35400" });
    const screen = open();
    openSaved(screen);
    expect(screen.getByText("Low Contrast")).toBeTruthy();
    expect(screen.getByText("• Vishraam")).toBeTruthy();
    toStep(screen, "vishraam");
    expect(screen.queryByText("Low Contrast")).toBeNull();
    expect(screen.queryByText("• Vishraam")).toBeNull();
  });

  it("shows no warning for a readable theme", () => {
    wearing(night);
    const screen = open();
    openSaved(screen);
    expect(screen.queryByText("Low Contrast")).toBeNull();
  });
});

describe("Theme Builder — keyboard Return in the save dialog", () => {
  it("saves a new theme on Return, when Save is the only choice", () => {
    const screen = open();
    toReview(screen);
    fireEvent.press(screen.getByTestId("save-theme"));
    const input = screen.getByTestId("theme-name-input");
    fireEvent.changeText(input, "Mine");
    fireEvent(input, "submitEditing");
    expect(ofType("saveCustomTheme")).toHaveLength(1);
  });

  it("does not overwrite on Return when Save as New is also offered", () => {
    const screen = open();
    openSaved(screen);
    fireEvent.press(screen.getByTestId("save-theme"));
    const input = screen.getByTestId("theme-name-input");
    expect(input.props.onSubmitEditing).toBeUndefined();
    expect(ofType("saveCustomTheme")).toEqual([]);
  });
});

describe("Theme Builder — a theme from another device", () => {
  it("lists a theme applied on another device among the saved ones, in use", () => {
    const remote = { ...night, id: "custom_9", name: "Remote" };
    wearing(remote, [night]);
    const screen = open();
    expect(screen.getByTestId("saved-theme-custom_9").props.accessibilityLabel).toBe(
      "Remote, In use"
    );
    openSaved(screen, "custom_9");
    fireEvent.press(screen.getByTestId("use-theme"));
    expect(ofType("saveCustomTheme")).toEqual([]);
    expect(ofType("setCustomTheme")[0].value).toMatchObject({ id: "custom_9", name: "Remote" });
  });

  it("treats an image this device does not have as absent", async () => {
    RNFS.exists.mockResolvedValue(false);
    wearing({
      ...night,
      backgroundType: "image",
      backgroundImage: "bg-9.jpg",
      backgroundImageOpacity: 0.7,
    });
    const screen = open();
    openSaved(screen);
    // Measured against the colour actually shown, so no image warnings.
    await waitFor(() => expect(screen.queryByText(/Lowering the image opacity/)).toBeNull());
    expect(screen.queryByText("Low Contrast")).toBeNull();
    toStep(screen, "background");
    expect(
      await screen.findByText(
        "This theme's image is not on this device. Choose one to use it here."
      )
    ).toBeTruthy();
    RNFS.exists.mockReset();
    RNFS.exists.mockResolvedValue(false);
  });
});

describe("Theme Builder — in use", () => {
  it("marks the theme the app is wearing as in use, and no other", () => {
    wearing(night, [{ ...night, id: "custom_2", name: "Day", backgroundColor: "#FFFFFF" }]);
    const { getByTestId } = open();
    expect(getByTestId("saved-theme-custom_1").props.accessibilityLabel).toBe("Night, In use");
    expect(getByTestId("saved-theme-custom_1").props.accessibilityState).toEqual({
      selected: true,
    });
    expect(getByTestId("saved-theme-custom_2").props.accessibilityLabel).toBe("Day");
    expect(getByTestId("saved-theme-custom_2").props.accessibilityState).toEqual({
      selected: false,
    });
  });

  it("marks none when the app is not wearing a custom theme", () => {
    const { getByTestId } = open();
    expect(getByTestId("saved-theme-custom_1").props.accessibilityLabel).toBe("Night");
    expect(getByTestId("saved-theme-custom_1").props.accessibilityState).toEqual({
      selected: false,
    });
  });
});

describe("Theme Builder — leaving with changes", () => {
  it("leaves straight away from its first screen", () => {
    const screen = open();
    back(screen);
    expect(showConfirm).not.toHaveBeenCalled();
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it("asks before dropping a new theme's changes, and stays unless the user discards", () => {
    const screen = open();
    fireEvent.press(screen.getByTestId("create-theme"));
    fireEvent.press(screen.getByTestId("background-kind-gradient"));
    back(screen);
    const options = showConfirm.mock.calls[0][0];
    expect(options).toMatchObject({
      title: "Discard changes?",
      cancelText: "Keep Editing",
      confirmText: "Discard",
      destructive: true,
    });
    expect(screen.getByTestId("builder-step-background")).toBeTruthy();
    act(() => options.onConfirm());
    expect(screen.getByTestId("builder-home")).toBeTruthy();
    expect(navigation.goBack).not.toHaveBeenCalled();
  });

  it("from the Themes menu, discarding a new theme returns there", () => {
    const screen = open({ start: "new" });
    fireEvent.press(screen.getByTestId("background-kind-gradient"));
    back(screen);
    act(() => showConfirm.mock.calls[0][0].onConfirm());
    expect(navigation.goBack).toHaveBeenCalledTimes(1);
  });

  it("asks about changes to a saved theme too, and not without changes", () => {
    const screen = open();
    openSaved(screen);
    back(screen);
    expect(showConfirm).not.toHaveBeenCalled();
    expect(screen.getByTestId("builder-home")).toBeTruthy();

    openSaved(screen);
    toStep(screen, "background");
    fireEvent.press(screen.getByTestId("background-kind-gradient"));
    done(screen);
    back(screen);
    expect(showConfirm).toHaveBeenCalledTimes(1);
  });

  it("lets the iOS back swipe leave only from the first screen", () => {
    const screen = open();
    expect(navigation.setOptions).toHaveBeenLastCalledWith({ gestureEnabled: true });
    fireEvent.press(screen.getByTestId("create-theme"));
    expect(navigation.setOptions).toHaveBeenLastCalledWith({ gestureEnabled: false });
    back(screen);
    expect(navigation.setOptions).toHaveBeenLastCalledWith({ gestureEnabled: true });
  });
});

describe("Theme Builder — colours", () => {
  const toAccent = (screen) => {
    fireEvent.press(screen.getByTestId("create-theme"));
    for (let i = 0; i < STEP_COUNT - 1; i += 1) done(screen);
  };
  const accentInPreview = (screen) =>
    StyleSheet.flatten(screen.getByText("LIVE PREVIEW").props.style).color;

  it("starts every colour but the background as Recommended, and readable", () => {
    const screen = open();
    toReview(screen);
    ["translation", "transliteration", "vishraam", "accent"].forEach((key) =>
      expect(screen.getByTestId(`change-${key}`).props.accessibilityLabel).toMatch(/, Recommended$/)
    );
    // A theme no one has touched yet has nothing to warn about.
    expect(screen.queryByText("Low Contrast")).toBeNull();
  });

  it("recolours an automatic accent when the background changes", () => {
    const screen = open();
    fireEvent.press(screen.getByTestId("create-theme"));
    const before = accentInPreview(screen);
    fireEvent.press(screen.getByTestId("ground-custom"));
    fireEvent.changeText(screen.getByTestId("hex-input"), "5A1426");
    fireEvent.press(screen.getByTestId("color-done"));
    expect(accentInPreview(screen)).not.toBe(before);
    for (let i = 0; i < STEP_COUNT - 1; i += 1) done(screen);
    expect(checked(screen.getByTestId("swatch-accentColor-auto"))).toBe(true);
  });

  it("puts a named colour on with a tap, readable on the background", () => {
    const screen = open();
    toAccent(screen);
    fireEvent.press(screen.getByTestId("swatch-accentColor-gold"));
    expect(checked(screen.getByTestId("swatch-accentColor-gold"))).toBe(true);
    done(screen);
    expect(screen.getByTestId("change-accent").props.accessibilityLabel).toBe("Accent Color, Gold");
    expect(screen.queryByText("Low Contrast")).toBeNull();
  });

  it("offers the user's own colour right after Recommended", () => {
    const screen = open();
    toAccent(screen);
    const ids = screen
      .getAllByRole("radio")
      .map((node) => node.props.testID)
      .filter((id) => id?.startsWith("swatch-accentColor-"));
    expect(ids.slice(0, 2)).toEqual(["swatch-accentColor-auto", "swatch-accentColor-custom"]);
    expect(screen.queryByText("More colors")).toBeNull();
  });

  it("fixes an accent picked with the + circle, and hands it back to Recommended on request", () => {
    const screen = open();
    toAccent(screen);
    expect(checked(screen.getByTestId("swatch-accentColor-custom"))).toBe(false);
    fireEvent.press(screen.getByTestId("swatch-accentColor-custom"));
    fireEvent.changeText(screen.getByTestId("hex-input"), "7A1630");
    fireEvent.press(screen.getByTestId("color-done"));
    expect(checked(screen.getByTestId("swatch-accentColor-custom"))).toBe(true);
    expect(accentInPreview(screen)).toBe("#7A1630");

    fireEvent.press(screen.getByTestId("swatch-accentColor-auto"));
    expect(checked(screen.getByTestId("swatch-accentColor-auto"))).toBe(true);
    expect(checked(screen.getByTestId("swatch-accentColor-custom"))).toBe(false);
  });

  it("hands a picked colour back to automatic from the picker too", () => {
    const screen = open();
    toAccent(screen);
    fireEvent.press(screen.getByTestId("swatch-accentColor-custom"));
    fireEvent.changeText(screen.getByTestId("hex-input"), "7A1630");
    fireEvent.press(screen.getByTestId("color-done"));
    fireEvent.press(screen.getByTestId("swatch-accentColor-custom"));
    fireEvent.press(screen.getByTestId("color-automatic"));
    expect(checked(screen.getByTestId("swatch-accentColor-auto"))).toBe(true);
  });

  it("says nothing on the step about a hard-to-read accent, and names it on the review", () => {
    const screen = open();
    toAccent(screen);
    fireEvent.press(screen.getByTestId("swatch-accentColor-custom"));
    fireEvent.changeText(screen.getByTestId("hex-input"), "F0C040");
    fireEvent.press(screen.getByTestId("color-done"));
    expect(screen.queryByText("Low Contrast")).toBeNull();
    done(screen);
    expect(screen.getByText("Low Contrast")).toBeTruthy();
    expect(screen.getByText("• Accent Color")).toBeTruthy();
  });

  it("leaves an automatic colour automatic when its picker is closed untouched", () => {
    const screen = open();
    toAccent(screen);
    fireEvent.press(screen.getByTestId("swatch-accentColor-custom"));
    fireEvent.press(screen.getByTestId("color-done"));
    expect(checked(screen.getByTestId("swatch-accentColor-auto"))).toBe(true);
  });

  it("offers no automatic for the background", () => {
    const screen = open();
    fireEvent.press(screen.getByTestId("create-theme"));
    fireEvent.press(screen.getByTestId("ground-custom"));
    expect(screen.queryByTestId("color-automatic")).toBeNull();
  });

  it("opens a gradient of the user's own two colours from the + circle", () => {
    const screen = open();
    fireEvent.press(screen.getByTestId("create-theme"));
    fireEvent.press(screen.getByTestId("background-kind-gradient"));
    expect(screen.queryByTestId("color-field-start")).toBeNull();
    fireEvent.press(screen.getByTestId("blend-custom"));
    expect(screen.getByTestId("color-field-start")).toBeTruthy();
    fireEvent.press(screen.getByTestId("color-field-start"));
    fireEvent.changeText(screen.getByTestId("hex-input"), "5A1426");
    fireEvent.press(screen.getByTestId("color-done"));
    expect(checked(screen.getByTestId("blend-custom"))).toBe(true);
    expect(checked(screen.getByTestId("blend-nightSky"))).toBe(false);
  });

  it("puts a pause pair on with a tap, and keeps two colours of the user's own", () => {
    const screen = open();
    fireEvent.press(screen.getByTestId("create-theme"));
    for (let i = 0; i < stepIndexOf("vishraam"); i += 1) done(screen);
    expect(checked(screen.getByTestId("pause-auto"))).toBe(true);
    fireEvent.press(screen.getByTestId("pause-orange-blue"));
    expect(checked(screen.getByTestId("pause-orange-blue"))).toBe(true);

    fireEvent.press(screen.getByTestId("pause-own"));
    fireEvent.press(screen.getByTestId("color-field-vishraamShortColor"));
    fireEvent.changeText(screen.getByTestId("hex-input"), "0B3D91");
    fireEvent.press(screen.getByTestId("color-done"));
    expect(checked(screen.getByTestId("pause-own"))).toBe(true);
    done(screen);
    done(screen);
    expect(screen.getByTestId("change-vishraam").props.accessibilityLabel).toBe(
      "Vishraam Colors, Custom Colors"
    );
  });
});

describe("Theme Builder — background photo", () => {
  const toPhotoStep = async (screen) => {
    openSaved(screen);
    toStep(screen, "background");
  };

  it("drops a photo the account refused from the draft, so it is not sent again", async () => {
    RNFS.exists.mockResolvedValue(true);
    const withPhoto = { ...night, backgroundType: "image", backgroundImage: "bg-5.jpg" };
    setMockState({
      theme: "custom",
      customThemeConfig: withPhoto,
      savedCustomThemes: [withPhoto],
      refusedThemeImages: ["bg-5.jpg"],
    });
    const screen = open();
    await toPhotoStep(screen);
    // The background is a colour again: the plain choice, no photo controls.
    await waitFor(() => expect(checked(screen.getByTestId("background-kind-solid"))).toBe(true));
    expect(screen.queryByTestId("remove-image")).toBeNull();
  });

  const photoTheme = {
    ...night,
    backgroundType: "image",
    backgroundImage: "bg-9.jpg",
    backgroundImageId: "img-9",
  };
  const picker = () => require("react-native-image-picker").launchImageLibrary;

  beforeEach(() => {
    RNFS.exists.mockResolvedValue(false);
    picker().mockResolvedValue({ assets: [{ uri: "file:///cache/pick.jpg", type: "image/jpg" }] });
  });

  it("says where a photo goes before the first one is chosen, and opens the picker once agreed", async () => {
    wearing(photoTheme);
    const screen = open();
    await toPhotoStep(screen);
    fireEvent.press(await screen.findByTestId("pick-image"));
    expect(picker()).not.toHaveBeenCalled();
    const options = showConfirm.mock.calls[0][0];
    expect(options).toMatchObject({
      title: "Your photo and your account",
      confirmText: "Choose Photo",
      cancelText: "Cancel",
    });
    expect(options.message).toMatch(/checked for safety/);
    await act(async () => {
      options.onConfirm();
    });
    expect(ofType("SEE_THEME_PHOTO_NOTICE")).toHaveLength(1);
    expect(picker()).toHaveBeenCalledWith(
      expect.objectContaining({ maxWidth: 1920, maxHeight: 1920, includeExtra: false })
    );
  });

  const withNoticeSeen = () =>
    setMockState({
      theme: "custom",
      customThemeConfig: photoTheme,
      savedCustomThemes: [photoTheme],
      themePhotoNoticeSeen: true,
    });

  it("goes straight to the picker once the notice has been seen", async () => {
    withNoticeSeen();
    const screen = open();
    await toPhotoStep(screen);
    const pick = await screen.findByTestId("pick-image");
    await act(async () => {
      fireEvent.press(pick);
    });
    expect(showConfirm).not.toHaveBeenCalled();
    expect(picker()).toHaveBeenCalledTimes(1);
  });

  it("a newly picked photo is not yet on the account: its old photo id is dropped", async () => {
    withNoticeSeen();
    const screen = open();
    await toPhotoStep(screen);
    const pick = await screen.findByTestId("pick-image");
    await act(async () => {
      fireEvent.press(pick);
    });
    await waitFor(() => expect(RNFS.copyFile).toHaveBeenCalled());
    done(screen);
    await act(async () => {
      fireEvent.press(screen.getByTestId("use-theme"));
    });
    const [saved] = ofType("saveCustomTheme");
    expect(saved.value.backgroundImage).toMatch(/^bg-\d+\.jpg$/);
    expect(saved.value.backgroundImageId).toBeNull();
  });

  const pickWith = async () => {
    withNoticeSeen();
    const screen = open();
    await toPhotoStep(screen);
    const pick = await screen.findByTestId("pick-image");
    await act(async () => {
      fireEvent.press(pick);
    });
  };

  it("turns away a photo too large for the account at once, and keeps the old one", async () => {
    RNFS.stat.mockResolvedValueOnce({ isFile: () => true, size: 9 * 1024 * 1024 });
    await pickWith();
    await waitFor(() =>
      expect(showErrorToast).toHaveBeenCalledWith(
        "This photo is too large. Please choose a smaller one."
      )
    );
    expect(RNFS.copyFile).not.toHaveBeenCalled();
  });

  it("turns away a file that is not a JPEG, PNG, WebP or GIF (an unconverted HEIC)", async () => {
    // ....ftypheic
    RNFS.read.mockResolvedValueOnce("AAAAGGZ0eXBoZWlj");
    await pickWith();
    await waitFor(() =>
      expect(showErrorToast).toHaveBeenCalledWith(
        "That image could not be used. Please try another one."
      )
    );
    expect(RNFS.copyFile).not.toHaveBeenCalled();
  });
});

describe("Theme Builder — background pictures (presets)", () => {
  const dawn = {
    id: "dawn",
    names: { en: "Golden dawn" },
    opacity: 0.3,
    version: "111111111111",
  };
  const file = "preset-dawn-111111111111.jpg";
  const imageTheme = { ...night, backgroundType: "image", backgroundImage: null };
  const { reconcilePresetFiles } = require("../../services/themePresets/useThemePresets");

  beforeEach(() => {
    RNFS.exists.mockResolvedValue(true);
  });

  const withPresets = (over = {}) =>
    setMockState({
      theme: "custom",
      customThemeConfig: imageTheme,
      savedCustomThemes: [imageTheme],
      themePhotoNoticeSeen: true,
      language: "en-US",
      themePresets: { list: [dawn] },
      presetFiles: {},
      ...over,
    });
  const toPictures = () => {
    const screen = open();
    openSaved(screen);
    toStep(screen, "background");
    return screen;
  };

  it("offers the curated pictures beside the user's own photo", async () => {
    withPresets();
    const screen = toPictures();
    expect((await screen.findByTestId("builder-preset-dawn")).props.accessibilityLabel).toBe(
      "Golden dawn"
    );
    expect(screen.getByText("Background Pictures")).toBeTruthy();
    expect(screen.getByText("Your Own Photo")).toBeTruthy();
  });

  it("puts a picture on the theme, at its own strength, and saves it by id", async () => {
    withPresets({ presetFiles: { dawn: file } });
    const screen = toPictures();
    const tile = await screen.findByTestId("builder-preset-dawn");
    await act(async () => {
      fireEvent.press(tile);
    });
    expect(tile.props.accessibilityState).toEqual({ checked: true });
    done(screen);
    await act(async () => {
      fireEvent.press(screen.getByTestId("use-theme"));
    });
    const [saved] = ofType("saveCustomTheme");
    expect(saved.value).toMatchObject({
      backgroundType: "image",
      backgroundPresetId: "dawn",
      backgroundImage: file,
      backgroundImageId: null,
      backgroundImageOpacity: 0.3,
    });
    expect(reconcilePresetFiles).not.toHaveBeenCalled();
  });

  it("fetches a picture this phone has not got, and keeps it while it is being tried", async () => {
    withPresets();
    const screen = toPictures();
    await act(async () => {
      fireEvent.press(await screen.findByTestId("builder-preset-dawn"));
    });
    expect(reconcilePresetFiles).toHaveBeenCalledWith(expect.anything(), { also: ["dawn"] });
  });

  it("a photo of the user's own replaces the picture", async () => {
    withPresets({ presetFiles: { dawn: file } });
    require("react-native-image-picker").launchImageLibrary.mockResolvedValue({
      assets: [{ uri: "file:///cache/mine.jpg", type: "image/jpeg" }],
    });
    const screen = toPictures();
    await act(async () => {
      fireEvent.press(await screen.findByTestId("builder-preset-dawn"));
    });
    await act(async () => {
      fireEvent.press(await screen.findByTestId("pick-image"));
    });
    done(screen);
    await act(async () => {
      fireEvent.press(screen.getByTestId("use-theme"));
    });
    const [saved] = ofType("saveCustomTheme");
    expect(saved.value.backgroundPresetId).toBeNull();
    expect(saved.value.backgroundImage).toMatch(/^bg-\d+\.jpg$/);
  });

  it("shows no picture strip while the catalog is empty", async () => {
    withPresets({ themePresets: { list: [] } });
    const screen = toPictures();
    await screen.findByTestId("pick-image");
    expect(screen.queryByTestId("builder-preset")).toBeNull();
  });
});
