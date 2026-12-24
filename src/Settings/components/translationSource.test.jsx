/* eslint-env jest */
import React from "react";

import { render } from "@testing-library/react-native";

import { setTranslationSource } from "@common/actions";

import TranslationSourceComponent from "./translationSource";

// The Translations Source row: two choices, legacy and v2, with the current one
// shown, and picking one stores it through setTranslationSource.

let mockState;
jest.mock("react-redux", () => ({ useSelector: (fn) => fn(mockState) }));
jest.mock("@common/actions", () => ({ setTranslationSource: jest.fn() }));
jest.mock("@common", () => ({
  STRINGS: {
    translations_source: "Translations Source",
    banidb_legacy: "BaniDB (legacy)",
    banidb_v2: "BaniDB v2",
  },
}));

const mockListItem = jest.fn(() => null);
const mockSheet = jest.fn(() => null);
jest.mock("./comon", () => ({
  ListItemComponent: (props) => mockListItem(props),
  BottomSheetComponent: (props) => mockSheet(props),
}));

const SOURCES = [
  { key: "banidb", title: "BaniDB (legacy)" },
  { key: "banidbV2", title: "BaniDB v2" },
];

beforeEach(() => {
  jest.clearAllMocks();
  mockState = { translationSource: "banidb", isEnglishTranslation: true };
});

it("lists legacy then v2 and shows the current choice", () => {
  render(<TranslationSourceComponent />);
  const row = mockListItem.mock.calls.at(-1)[0];
  expect(row.title).toBe("Translations Source");
  expect(row.value).toBe("banidb");
  expect(row.actionConstant).toEqual(SOURCES);
});

it("stores the picked source through setTranslationSource", () => {
  mockState = { translationSource: "banidbV2", isEnglishTranslation: true };
  render(<TranslationSourceComponent />);
  const sheet = mockSheet.mock.calls.at(-1)[0];
  expect(sheet.value).toBe("banidbV2");
  expect(sheet.actionConstant).toEqual(SOURCES);
  expect(sheet.action).toBe(setTranslationSource);
});

it("hides the row and its sheet while every translation is off", () => {
  mockState = {
    translationSource: "banidbV2",
    isEnglishTranslation: false,
    isPunjabiTranslation: false,
    isSpanishTranslation: false,
    isHindiTranslation: false,
  };
  const screen = render(<TranslationSourceComponent />);
  expect(mockListItem).not.toHaveBeenCalled();
  expect(mockSheet).not.toHaveBeenCalled();
  expect(screen.toJSON()).toBeNull();
});

it.each([
  "isEnglishTranslation",
  "isPunjabiTranslation",
  "isSpanishTranslation",
  "isHindiTranslation",
])("shows the row while only %s is on", (key) => {
  mockState = { translationSource: "banidb", [key]: true };
  render(<TranslationSourceComponent />);
  expect(mockListItem).toHaveBeenCalled();
});
