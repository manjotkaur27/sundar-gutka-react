/* eslint-env jest */
import React from "react";

import { fireEvent, render } from "@testing-library/react-native";

import TranslationComponent from "./translation";

// The Translations chooser: Hindi sits beside English, Punjabi and Spanish, and
// "Off" clears it with the rest.

let mockState;
const mockDispatch = jest.fn();
jest.mock("react-redux", () => ({
  useSelector: (fn) => fn(mockState),
  useDispatch: () => mockDispatch,
}));

const toggle = (type) => (value) => ({ type, value });
jest.mock("@common/actions", () => ({
  toggleEnglishTranslation: toggle("EN"),
  togglePunjabiTranslation: toggle("PU"),
  toggleSpanishTranslation: toggle("ES"),
  toggleHindiTranslation: toggle("HI"),
}));
jest.mock("@common", () => ({
  STRINGS: {
    translations: "Translations",
    en_translations: "English Translations",
    pu_translations: "Punjabi Translations",
    es_translations: "Spanish Translations",
    hi_translations: "Hindi Translations",
    off: "Off",
    none: "None",
    cancel: "Cancel",
    N_SELECTED: "{count} selected",
  },
}));
jest.mock("../../common/components/ui", () => {
  const { Pressable, Text, View } = require("react-native");
  const ReactModule = require("react");
  return {
    Sheet: ({ children }) => ReactModule.createElement(View, null, children),
    Row: ({ title, onPress, accessibilityState }) =>
      ReactModule.createElement(
        Pressable,
        { onPress, accessibilityState, testID: `row-${title}` },
        ReactModule.createElement(Text, null, title)
      ),
  };
});
jest.mock("./comon/SelectSheet", () => ({ SelectedMark: () => null }));
jest.mock("./comon/SettingsRow", () => {
  const { Text } = require("react-native");
  const ReactModule = require("react");
  return {
    __esModule: true,
    default: ({ value }) => ReactModule.createElement(Text, { testID: "summary" }, value),
  };
});

beforeEach(() => {
  jest.clearAllMocks();
  mockState = {
    isEnglishTranslation: false,
    isPunjabiTranslation: false,
    isSpanishTranslation: false,
    isHindiTranslation: false,
  };
});

it("offers Hindi as a translation and turns it on", () => {
  const { getByTestId } = render(<TranslationComponent />);
  fireEvent.press(getByTestId("row-Hindi Translations"));
  expect(mockDispatch).toHaveBeenCalledWith({ type: "HI", value: true });
});

it("counts Hindi in the summary and shows it checked", () => {
  mockState = { ...mockState, isEnglishTranslation: true, isHindiTranslation: true };
  const { getByTestId } = render(<TranslationComponent />);
  expect(getByTestId("summary").props.children).toBe("2 selected");
  expect(getByTestId("row-Hindi Translations").props.accessibilityState).toEqual({
    checked: true,
  });
});

it("turns Hindi off with the rest from Off", () => {
  mockState = { ...mockState, isSpanishTranslation: true, isHindiTranslation: true };
  const { getByTestId } = render(<TranslationComponent />);
  fireEvent.press(getByTestId("row-Off"));
  expect(mockDispatch.mock.calls).toEqual([
    [{ type: "ES", value: false }],
    [{ type: "HI", value: false }],
  ]);
});
