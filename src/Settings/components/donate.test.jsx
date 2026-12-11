/* eslint-env jest */
import React from "react";

import { render } from "@testing-library/react-native";

import Donate from "./donate";

// The Donate row opens the Seva tab from either copy of Settings: the tab, or
// the stack screen the Reader pushes. From the stack it has to go back to the
// existing tabs rather than push a second set on top of the Reader.

const mockNavigate = jest.fn();
jest.mock("@react-navigation/native", () => ({
  useNavigation: () => ({ navigate: mockNavigate }),
}));
jest.mock("@common", () => ({ STRINGS: { donate: "Donate" } }));
let mockRowProps;
jest.mock("./comon/SettingsRow", () => (props) => {
  mockRowProps = props;
  return null;
});

it("opens the Seva tab through MainTabs, going back to it", () => {
  render(<Donate />);
  mockRowProps.onPress();
  expect(mockNavigate).toHaveBeenCalledWith("MainTabs", { screen: "Seva" }, { pop: true });
});
