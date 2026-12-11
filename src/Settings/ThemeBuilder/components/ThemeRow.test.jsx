import React from "react";
import { StyleSheet, View } from "react-native";

import { render } from "@testing-library/react-native";

import ThemeRow from "./ThemeRow";

jest.mock("@common", () => ({
  ...require("@common/test-utils/mocks/common").createCommonMock(),
  STRINGS: require("../../../common/localization").default,
}));
// The window the phone reports: its width and the OS text size.
let mockWindow = { width: 400, height: 860, scale: 2, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));

const row = () =>
  render(
    <ThemeRow
      name="Amritvela"
      swatch={<View />}
      inUse
      onPress={jest.fn()}
      hint="Opens it"
      testID="row"
    >
      <View testID="rename" />
      <View testID="delete" />
    </ThemeRow>
  );
const direction = (screen) =>
  StyleSheet.flatten(screen.getByTestId("row-container").props.style).flexDirection;

describe("ThemeRow", () => {
  it("keeps its controls beside the name while both fit", () => {
    mockWindow = { width: 400, height: 860, scale: 2, fontScale: 1 };
    expect(direction(row())).toBe("row");
  });

  it("puts its controls under the name at a large text size, so no word breaks", () => {
    mockWindow = { width: 320, height: 700, scale: 3, fontScale: 1.5 };
    expect(direction(row())).toBe("column");
  });

  it("says it is in use, and offers both controls either way", () => {
    mockWindow = { width: 320, height: 700, scale: 3, fontScale: 1.5 };
    const screen = row();
    expect(screen.getByTestId("row").props.accessibilityLabel).toBe("Amritvela, In use");
    expect(screen.getByTestId("rename")).toBeTruthy();
    expect(screen.getByTestId("delete")).toBeTruthy();
  });
});
