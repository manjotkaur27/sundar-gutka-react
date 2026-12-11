import React from "react";

import { fireEvent, render } from "@testing-library/react-native";

import ColorPickerModal from "./ColorPickerModal";

jest.mock("react-native-linear-gradient", () => "LinearGradient");
jest.mock("@miblanchard/react-native-slider", () => {
  const { View } = require("react-native");
  return { Slider: (props) => require("react").createElement(View, props) };
});
jest.mock("@common", () => {
  const { createCommonMock } = require("@common/test-utils/mocks/common");
  return { ...createCommonMock(), STRINGS: require("../../../common/localization").default };
});

const open = ({ initialColor = "#D35400" } = {}) => {
  const onSelect = jest.fn();
  const onClose = jest.fn();
  const utils = render(
    <ColorPickerModal
      visible
      title="Translation Color"
      initialColor={initialColor}
      onSelect={onSelect}
      onClose={onClose}
    />
  );
  return { ...utils, onSelect, onClose };
};

// Types one character at a time, the way a keyboard does.
const typeInto = (input, text) => {
  let value = "";
  text.split("").forEach((ch) => {
    value += ch;
    fireEvent.changeText(input, value);
  });
};

describe("ColorPickerModal", () => {
  it("hands back exactly the colour it opened with when nothing moved", () => {
    const { getByText, onSelect, onClose } = open();
    fireEvent.press(getByText("Done"));
    expect(onSelect).toHaveBeenCalledWith("#D35400");
    expect(onClose).toHaveBeenCalled();
  });

  it("lets a six-digit code be typed straight through", () => {
    const { getByTestId, getByText, onSelect } = open();
    const input = getByTestId("hex-input");
    fireEvent.changeText(input, "");
    typeInto(input, "123456");
    expect(input.props.value).toBe("123456");
    fireEvent.press(getByText("Done"));
    expect(onSelect).toHaveBeenCalledWith("#123456");
  });

  it("does not expand three digits while typing", () => {
    const { getByTestId } = open();
    const input = getByTestId("hex-input");
    fireEvent.changeText(input, "");
    typeInto(input, "123");
    expect(input.props.value).toBe("123");
  });

  it("expands a three-digit shorthand when the field is committed", () => {
    const { getByTestId, getByText, onSelect } = open();
    const input = getByTestId("hex-input");
    fireEvent.changeText(input, "abc");
    fireEvent.press(getByText("Done"));
    expect(onSelect).toHaveBeenCalledWith("#AABBCC");
  });

  it("puts an unfinished code back to the colour shown when the field is left", () => {
    const { getByTestId } = open();
    const input = getByTestId("hex-input");
    fireEvent.changeText(input, "12");
    fireEvent(input, "blur");
    expect(input.props.value).toBe("D35400");
  });

  it("takes a pasted code with its #", () => {
    const { getByTestId, getByText, onSelect } = open();
    const input = getByTestId("hex-input");
    expect(input.props.maxLength).toBe(7);
    fireEvent.changeText(input, "#16a085");
    fireEvent.press(getByText("Done"));
    expect(onSelect).toHaveBeenCalledWith("#16A085");
  });

  it("labels every swatch for a screen reader and picks it", () => {
    const { getByLabelText, getByText, onSelect } = open();
    const swatch = getByLabelText("Color #FFFFFF");
    expect(swatch.props.accessibilityRole).toBe("radio");
    fireEvent.press(swatch);
    fireEvent.press(getByText("Done"));
    expect(onSelect).toHaveBeenCalledWith("#FFFFFF");
  });

  it("makes the sliders adjustable controls with a value", () => {
    const { getByLabelText } = open();
    const hue = getByLabelText("Hue");
    expect(hue.props.accessibilityRole).toBe("adjustable");
    expect(hue.props.accessibilityValue).toEqual({ text: "24°" });
    fireEvent(hue, "accessibilityAction", { nativeEvent: { actionName: "increment" } });
    expect(getByLabelText("Hue").props.accessibilityValue).toEqual({ text: "34°" });
  });

  it("says nothing about contrast: that is told on the theme's review", () => {
    expect(open({ initialColor: "#777777" }).queryByText(/Contrast/)).toBeNull();
  });

  it("closes from its labelled close button", () => {
    const { getByLabelText, onClose, onSelect } = open();
    fireEvent.press(getByLabelText("Close"));
    expect(onClose).toHaveBeenCalled();
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("can give a grey a hue, through saturation", () => {
    const { getByLabelText, getByText, onSelect } = open({ initialColor: "#808080" });
    const saturation = getByLabelText("Saturation");
    expect(saturation.props.accessibilityRole).toBe("adjustable");
    expect(saturation.props.accessibilityValue).toEqual({ text: "0%" });
    // Moving the hue of a grey changes nothing…
    fireEvent(getByLabelText("Hue"), "accessibilityAction", {
      nativeEvent: { actionName: "increment" },
    });
    fireEvent.press(getByText("Done"));
    expect(onSelect).toHaveBeenLastCalledWith("#808080");
    // …until it has some saturation.
    fireEvent(saturation, "accessibilityAction", { nativeEvent: { actionName: "increment" } });
    expect(getByLabelText("Saturation").props.accessibilityValue).toEqual({ text: "5%" });
    fireEvent.press(getByText("Done"));
    expect(onSelect).not.toHaveBeenLastCalledWith("#808080");
  });
});
