/* eslint-env jest */
import React from "react";

import { fireEvent, render } from "@testing-library/react-native";

import Header from "./header";

jest.mock("@theme/reader", () => ({
  useReaderTheme: () => ({
    theme: { chrome: { headerBackground: "#111111", headerForeground: "#fafafa" } },
  }),
}));
jest.mock("@common/deviceForm", () => ({
  foldableTopSpace: () => 0,
  useFoldableInsetTop: () => null,
}));
jest.mock("@common/hooks/useTokens", () => () => ({
  layout: { header: { minHeight: 56, topClearance: 48 }, hitSlop: 10 },
}));
jest.mock("@common/icons", () => ({
  BackArrowIcon: () => null,
  BookmarkIcon: () => null,
  PlusIcon: () => null,
}));
jest.mock("@common", () => {
  const { Text } = require("react-native");
  return {
    constant: { POTHI_ENABLED: true },
    CustomText: Text,
    GradientDivider: () => null,
    STRINGS: { bookmarks: "Bookmarks", POTHI_ADD_TO: "Add to pothi" },
    useThemedStyles: () => ({}),
  };
});

const mount = (props = {}) =>
  render(
    <Header
      title="Morning"
      handleBackPress={jest.fn()}
      isHeader
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...props}
    />
  );

describe("Reader header", () => {
  it("names the bani a pothi is in under the pothi's name, in the header colour", () => {
    const screen = mount({ subtitle: "ਜਪੁ ਜੀ ਸਾਹਿਬ" });
    expect(screen.getByText("Morning")).toBeTruthy();
    const subtitle = screen.getByText("ਜਪੁ ਜੀ ਸਾਹਿਬ");
    expect(subtitle.props.style).toEqual(expect.arrayContaining([{ color: "#fafafa" }]));
  });

  it("shows only the title without a subtitle", () => {
    const screen = mount();
    expect(screen.getAllByText(/./)).toHaveLength(1);
  });

  it("reports its height as it lays out", () => {
    const onHeightChange = jest.fn();
    const screen = mount({ onHeightChange });
    fireEvent(screen.root, "layout", { nativeEvent: { layout: { height: 131 } } });
    expect(onHeightChange).toHaveBeenCalledWith(131);
  });
});
