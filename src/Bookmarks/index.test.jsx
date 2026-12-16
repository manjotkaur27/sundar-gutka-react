/* eslint-env jest */
import React from "react";

import { fireEvent, render, within } from "@testing-library/react-native";

import Bookmarks from "./index";

const mockDispatch = jest.fn();
let mockState;
const mockShowConfirm = jest.fn();

jest.mock("react-redux", () => ({
  useDispatch: () => mockDispatch,
  useSelector: (selector) => selector(mockState),
}));

jest.mock("@common/context", () => {
  const { createContextMock } = require("@common/test-utils/mocks/context");
  return createContextMock();
});

jest.mock("@rneui/themed", () => {
  const { View } = require("react-native");
  return { Icon: () => <View /> };
});

jest.mock("./hooks/useBookmarks", () => () => ({ bookmarksData: [] }));

jest.mock("../common/components/ui", () => {
  const { Text, View } = require("react-native");
  return {
    ScreenHeader: () => <View testID="screen-header" />,
    Text: ({ children, accessibilityRole }) => (
      <Text accessibilityRole={accessibilityRole}>{children}</Text>
    ),
  };
});

jest.mock("@common", () => {
  const { View } = require("react-native");
  return {
    actions: {
      setBookmarkPosition: (value) => ({ type: "SET_BOOKMARK_POSITION", value }),
      removeTukBookmark: (baniId, elementId) => ({
        type: "REMOVE_TUK_BOOKMARK",
        payload: { baniId, elementId },
      }),
    },
    BaniList: ({ ListHeaderComponent }) => <View testID="bani-list">{ListHeaderComponent}</View>,
    // The theme's type scale reads font names from here.
    constant: require("../common/constant").default,
    GradientDivider: () => null,
    SafeArea: ({ children }) => <View>{children}</View>,
    showConfirm: (...args) => mockShowConfirm(...args),
    StatusBarComponent: () => null,
    STRINGS: {
      bookmarks: "bookmarks",
      cancel: "cancel",
      delete: "delete",
      GO_BACK: "GO_BACK",
      SAVED_TUKS: "SAVED_TUKS",
      TUK_BOOKMARK_REMOVE_TITLE: "TUK_BOOKMARK_REMOVE_TITLE",
    },
  };
});

const navigation = { goBack: jest.fn(), setOptions: jest.fn() };
const route = { params: { id: 31 } };

describe("Bookmarks: saved Tuks", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockState = {
      fontFace: "GurbaniAkharTrue",
      tukBookmarks: {
        31: [
          { elementId: "9", tukText: "ਵਾਹਿਗੁਰੂ\nWonderful Lord" },
          { elementId: 12, tukText: "ਸਤਿ ਨਾਮੁ" },
        ],
        40: [{ elementId: "1", tukText: "another bani" }],
      },
    };
  });

  it("lists this bani's saved Tuks, under a localised heading", () => {
    const { getAllByRole, getByText, queryByText } = render(
      <Bookmarks navigation={navigation} route={route} />
    );
    const headings = getAllByRole("header").map((h) => h.props.children);
    expect(headings).toEqual(["SAVED_TUKS", "bookmarks"]);
    expect(getByText("ਸਤਿ ਨਾਮੁ")).toBeTruthy();
    expect(queryByText("another bani")).toBeNull();
  });

  it("puts the saved Tuks inside the bookmarks list, so they scroll with it", () => {
    const { getByTestId } = render(<Bookmarks navigation={navigation} route={route} />);
    const list = within(getByTestId("bani-list"));
    expect(list.getByText("ਸਤਿ ਨਾਮੁ")).toBeTruthy();
    expect(list.getAllByRole("header")).toHaveLength(2);
  });

  it("shows no Saved Tuks section for a bani with none", () => {
    const { queryAllByRole } = render(
      <Bookmarks navigation={navigation} route={{ params: { id: 99 } }} />
    );
    expect(queryAllByRole("header")).toHaveLength(0);
  });

  it("opens a saved Tuk at its line", () => {
    const { getByLabelText } = render(<Bookmarks navigation={navigation} route={route} />);
    fireEvent.press(getByLabelText("ਸਤਿ ਨਾਮੁ"));
    expect(mockDispatch).toHaveBeenCalledWith({ type: "SET_BOOKMARK_POSITION", value: 12 });
    expect(navigation.goBack).toHaveBeenCalled();
  });

  it("asks before removing a saved Tuk, and removes it only on confirm", () => {
    const { getAllByLabelText } = render(<Bookmarks navigation={navigation} route={route} />);
    fireEvent.press(getAllByLabelText("delete")[1]);

    expect(mockDispatch).not.toHaveBeenCalled();
    const dialog = mockShowConfirm.mock.calls[0][0];
    expect(dialog).toMatchObject({
      title: "TUK_BOOKMARK_REMOVE_TITLE",
      message: "ਸਤਿ ਨਾਮੁ",
      cancelText: "cancel",
      confirmText: "delete",
      destructive: true,
    });

    dialog.onConfirm();
    expect(mockDispatch).toHaveBeenCalledWith({
      type: "REMOVE_TUK_BOOKMARK",
      payload: { baniId: 31, elementId: 12 },
    });
  });

  it("keeps the delete button out of the row's own button, so a screen reader reaches it", () => {
    const { getByLabelText } = render(<Bookmarks navigation={navigation} route={route} />);
    const openButton = getByLabelText("ਸਤਿ ਨਾਮੁ");
    expect(within(openButton).queryByLabelText("delete")).toBeNull();
  });

  it("gives the delete button a full tap target", () => {
    const { getAllByLabelText } = render(<Bookmarks navigation={navigation} route={route} />);
    const style = [getAllByLabelText("delete")[0].props.style]
      .flat()
      .reduce((a, s) => ({ ...a, ...s }), {});
    expect(style.width).toBeGreaterThanOrEqual(44);
    expect(style.height).toBeGreaterThanOrEqual(44);
  });
});
