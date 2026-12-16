/* eslint-env jest */
/**
 * Read Pothi: a button above a pothi's bani list opens the Reader with every
 * bani of the pothi, in the pothi's order, as one continuous page.
 */
import React from "react";

import { fireEvent, render } from "@testing-library/react-native";

import FolderScreen from "./FolderScreen";

let mockState;
const mockDispatch = jest.fn();
jest.mock("react-redux", () => ({
  useSelector: (fn) => fn(mockState),
  useDispatch: () => mockDispatch,
}));

// Buttons and menu rows are pressable by their label; the menu renders its rows
// only while open.
jest.mock("../common/components/ui", () => {
  const ReactModule = require("react");
  const { Pressable: RNPressable, Text: RNText, View } = require("react-native");
  const pressable = ({ title, onPress }) =>
    ReactModule.createElement(
      RNPressable,
      { onPress, accessibilityLabel: title },
      ReactModule.createElement(RNText, null, title)
    );
  return {
    Button: pressable,
    Row: pressable,
    ScreenHeader: ({ actions }) => ReactModule.createElement(View, null, actions),
    Sheet: ({ visible, children }) =>
      visible ? ReactModule.createElement(View, { testID: "menu" }, children) : null,
    Text: RNText,
  };
});
jest.mock("@rneui/themed", () => ({ Icon: () => null }));
jest.mock("@common/hooks/useTokens", () => () => ({
  c: {},
  layout: {
    icon: { xs: 12, sm: 16, md: 24 },
    hitSlop: 8,
    touchTarget: 44,
    screenGutter: 16,
    screenPaddingBottom: 0,
  },
  space: { xs: 4, sm: 8, md: 12, lg: 16 },
  radii: { md: 8 },
}));
jest.mock("@common/icons", () => ({ PlusIcon: () => null, ReadIcon: () => null }));
jest.mock("@common", () => ({
  actions: { toggleAudio: (value) => ({ type: "TOGGLE_AUDIO", value }) },
  BaniList: () => null,
  constant: { READER: "Reader" },
  convertToUnicode: (text) => text,
  GradientDivider: () => null,
  SafeArea: require("react-native").View,
  showConfirm: jest.fn(),
  StatusBarComponent: () => null,
  STRINGS: {
    READ_POTHI: "Read Pothi",
    POTHI_ADD_BANIS: "Add banis",
    POTHI_RENAME: "Rename",
    POTHI_DELETE_BANIS: "Delete banis",
    POTHI_DELETE_POTHI: "Delete pothi",
    POTHI_MORE_ACTIONS: "More actions",
    POTHI_NO_BANIS: "No banis",
  },
}));
const mockBaniListData = [
  { id: 2, gurmukhi: "jpu", gurmukhiUni: "ਜਪੁ" },
  { id: 21, gurmukhi: "rhrwis", gurmukhiUni: "ਰਹਰਾਸਿ" },
];
jest.mock("../HomeScreen/hooks", () => ({
  useBaniList: () => ({ baniListData: mockBaniListData }),
}));
jest.mock("../Pothi/components/AddBanisSheet", () => () => null);
jest.mock("../Pothi/components/BaniPickRow", () => () => null);
jest.mock("../Pothi/components/PothiActionsSheet", () => () => null);
jest.mock("../Pothi/hooks/useDeletePothi", () => () => jest.fn());

const bani = (baaniId) => ({ id: `i${baaniId}`, type: "bani", baaniId });

const open = (items, params = { data: [], title: "My pothi", pothiId: "p1" }) => {
  mockState = {
    pothis: { folders: [{ id: "p1", name: "My pothi", items, updatedAt: 1 }] },
  };
  const navigation = { navigate: jest.fn(), goBack: jest.fn(), setOptions: jest.fn() };
  const screen = render(<FolderScreen navigation={navigation} route={{ params: { params } }} />);
  return { screen, navigation };
};

beforeEach(() => jest.clearAllMocks());

it("opens the Reader with the pothi's banis in the pothi's order, audio off", () => {
  const { screen, navigation } = open([bani(21), bani(2)]);
  fireEvent.press(screen.getByLabelText("Read Pothi"));

  expect(mockDispatch).toHaveBeenCalledWith({ type: "TOGGLE_AUDIO", value: false });
  expect(navigation.navigate).toHaveBeenCalledWith("Reader", {
    key: "Reader-pothi-p1",
    params: {
      pothi: {
        id: "p1",
        title: "My pothi",
        banis: [
          { id: 21, title: "rhrwis", titleUni: "ਰਹਰਾਸਿ" },
          { id: 2, title: "jpu", titleUni: "ਜਪੁ" },
        ],
      },
    },
  });
});

it("is a button on the screen, not a row of the overflow menu", () => {
  const { screen } = open([bani(2)]);
  expect(screen.queryByTestId("menu")).toBeNull();
  expect(screen.getByLabelText("Read Pothi")).toBeTruthy();

  fireEvent.press(screen.getByLabelText("More actions"));
  expect(screen.getAllByLabelText("Read Pothi")).toHaveLength(1);
});

it("is not offered for an empty pothi", () => {
  const { screen } = open([]);
  expect(screen.queryByLabelText("Read Pothi")).toBeNull();
});

it("is not offered for a bundled folder, which has no pothi to read whole", () => {
  const { screen } = open([], { data: mockBaniListData, title: "AMRIT BAANI" });
  expect(screen.queryByLabelText("Read Pothi")).toBeNull();
});
