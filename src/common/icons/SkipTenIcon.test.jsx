/* eslint-disable react/jsx-props-no-spreading */
/* eslint-env jest */
import React from "react";

import { render } from "@testing-library/react-native";

import SkipTenIcon from "./SkipTenIcon";

// The SVG primitives as plain views, so their props can be read back.
jest.mock("react-native-svg", () => {
  const { View } = require("react-native");
  const shape = (name) => (props) => <View testID={name} {...props} />;
  return {
    __esModule: true,
    default: shape("svg"),
    Path: shape("path"),
    Polyline: shape("polyline"),
    Rect: shape("rect"),
  };
});

const draw = (direction, props = {}) =>
  render(<SkipTenIcon direction={direction} color="#123456" {...props} />);

const arrowOf = (utils) => ({
  head: utils.getByTestId("polyline").props.points,
  arc: utils.getAllByTestId("path")[0].props.d,
});

describe("SkipTenIcon", () => {
  it("points the arrow back for back and forward for forward", () => {
    const back = arrowOf(draw("back"));
    const forward = arrowOf(draw("forward"));
    expect(back.head).not.toBe(forward.head);
    expect(back.arc).not.toBe(forward.arc);
  });

  it("mirrors only the arrow: the 10 reads the same both ways", () => {
    const back = draw("back");
    const forward = draw("forward");
    expect(back.getAllByTestId("path")[1].props.d).toBe(forward.getAllByTestId("path")[1].props.d);
    expect(back.getByTestId("rect").props.x).toBe(forward.getByTestId("rect").props.x);
  });

  it("draws every stroke in the colour it is given", () => {
    const utils = draw("forward");
    [
      utils.getByTestId("polyline"),
      ...utils.getAllByTestId("path"),
      utils.getByTestId("rect"),
    ].forEach((node) => expect(node.props.stroke).toBe("#123456"));
  });

  it("takes its size, square", () => {
    const svg = draw("back", { size: 28 }).getByTestId("svg");
    expect(svg.props.width).toBe(28);
    expect(svg.props.height).toBe(28);
  });
});
