import React from "react";
import { View } from "react-native";

import { render } from "@testing-library/react-native";

import FlowScreen from "./FlowScreen";

jest.mock("@common", () => ({
  ...require("@common/test-utils/mocks/common").createCommonMock(),
  GradientDivider: () => null,
  STRINGS: require("../../../common/localization").default,
}));
jest.mock("@common/icons", () => require("@common/test-utils/mocks/icons").createIconsMock());
let mockWindow = { width: 400, height: 860, scale: 2, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));

const screen = () =>
  render(
    <FlowScreen
      headerTitle="Step 1 of 6"
      onBack={jest.fn()}
      progress={{ current: 1, total: 6 }}
      title="What would you like behind the Gurbani?"
      footer={<View testID="footer" />}
    >
      <View testID="content" />
    </FlowScreen>
  );

describe("FlowScreen", () => {
  it("keeps the way on fixed at the bottom of a tall screen", () => {
    mockWindow = { width: 400, height: 860, scale: 2, fontScale: 1 };
    const s = screen();
    expect(s.getByTestId("footer")).toBeTruthy();
    expect(s.queryByTestId("flow-footer-scrolls")).toBeNull();
  });

  it("scrolls the way on with the content on a short screen, so the choices keep their room", () => {
    mockWindow = { width: 860, height: 320, scale: 3, fontScale: 1.5 };
    const s = screen();
    expect(s.getByTestId("flow-footer-scrolls")).toBeTruthy();
    expect(s.getAllByTestId("footer")).toHaveLength(1);
  });

  it("asks its question as a heading", () => {
    mockWindow = { width: 400, height: 860, scale: 2, fontScale: 1 };
    expect(
      screen().getByRole("header", { name: "What would you like behind the Gurbani?" })
    ).toBeTruthy();
  });
});
