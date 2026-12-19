import React from "react";

import { fireEvent, render } from "@testing-library/react-native";

import ThemedSwitch from "./index";

jest.mock("@common/hooks/useTokens", () => ({
  __esModule: true,
  default: () => ({
    c: { controlTrackOff: "#888888", controlAccent: "#0000ff", surface: "#ffffff" },
    scale: { container: 1 },
  }),
}));

describe("ThemedSwitch", () => {
  it("names what it controls for a screen reader", () => {
    const { getByRole } = render(
      <ThemedSwitch value={false} accessibilityLabel="Nanakshahi calendar" />
    );
    expect(getByRole("switch", { name: "Nanakshahi calendar" })).toBeTruthy();
  });

  it("reports its state and flips it on press", () => {
    const onValueChange = jest.fn();
    const { getByRole } = render(
      <ThemedSwitch value onValueChange={onValueChange} accessibilityLabel="label" />
    );
    const control = getByRole("switch");
    expect(control.props.accessibilityState).toEqual({ checked: true, disabled: false });
    fireEvent.press(control);
    expect(onValueChange).toHaveBeenCalledWith(false);
  });

  it("ignores a press while disabled", () => {
    const onValueChange = jest.fn();
    const { getByRole } = render(
      <ThemedSwitch value={false} disabled onValueChange={onValueChange} />
    );
    fireEvent.press(getByRole("switch"));
    expect(onValueChange).not.toHaveBeenCalled();
  });
});
