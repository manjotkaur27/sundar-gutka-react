/* eslint-env jest */
import React from "react";
import { StyleSheet } from "react-native";

import { act, render } from "@testing-library/react-native";

import PlayerClock from "./PlayerClock";

jest.mock("@common", () => {
  const { Text } = require("react-native");
  return {
    // eslint-disable-next-line react/jsx-props-no-spreading
    CustomText: (props) => <Text {...props} />,
    constant: require("../../../../common/constant").default,
  };
});

jest.mock("../useAudioTheme", () => ({
  useAudioThemedStyles: (create) =>
    create({
      ...require("@theme/lightTheme").default,
      c: require("@theme/semanticColors").light,
    }),
}));

describe("PlayerClock", () => {
  it("shows the elapsed time on the left and the length on the right", () => {
    const { getAllByText, getByText } = render(
      <PlayerClock elapsed="1:04:05" duration="1:07:10" />
    );
    expect(StyleSheet.flatten(getByText("1:04:05").props.style).textAlign).toBe("left");
    // The length, and its invisible measuring copy.
    const [shown] = getAllByText("1:07:10");
    expect(StyleSheet.flatten(shown.props.style).textAlign).toBe("right");
  });

  it("reads as one time, not three numbers", () => {
    const { getByTestId } = render(<PlayerClock elapsed="9:59" duration="20:00" />);
    expect(getByTestId("player-clock").props.accessibilityLabel).toBe("9:59 / 20:00");
  });

  // It sits over the bottom of the seek bar's touch box.
  it("lets touches through to the seek bar", () => {
    const { getByTestId } = render(<PlayerClock elapsed="9:59" duration="20:00" />);
    expect(getByTestId("player-clock").props.pointerEvents).toBe("none");
  });

  // Both labels hold the length's width, so the elapsed time gaining a digit
  // (9:59 to 10:00) moves nothing.
  it("holds both labels at the measured width of the length", () => {
    const { getAllByText, getByText } = render(<PlayerClock elapsed="9:59" duration="20:00" />);
    const measure = getAllByText("20:00", { includeHiddenElements: true }).find(
      (n) => n.props.accessibilityElementsHidden
    );
    act(() => measure.props.onLayout({ nativeEvent: { layout: { width: 42 } } }));
    expect(StyleSheet.flatten(getByText("9:59").props.style).minWidth).toBe(42);
    const shown = getAllByText("20:00").find((n) => n !== measure);
    expect(StyleSheet.flatten(shown.props.style).minWidth).toBe(42);
  });
});
