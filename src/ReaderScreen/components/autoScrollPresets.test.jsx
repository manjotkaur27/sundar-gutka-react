/* eslint-env jest */
import React from "react";

import { fireEvent, render } from "@testing-library/react-native";

import AutoScrollComponent from "./autoScrollComponent";

const mockDispatch = jest.fn();
const mockTrackReaderEvent = jest.fn();
let mockState;

jest.mock("react-redux", () => ({
  useDispatch: () => mockDispatch,
  useSelector: (selector) => selector(mockState),
}));

jest.mock("@react-navigation/native", () => ({ useIsFocused: () => true }));

jest.mock("@miblanchard/react-native-slider", () => {
  const { View } = require("react-native");
  return { Slider: () => <View testID="slider" /> };
});

jest.mock("@rneui/themed", () => {
  const { View } = require("react-native");
  return { Icon: () => <View /> };
});

jest.mock("@common", () => {
  const { Text } = require("react-native");
  const theme = {
    ...require("@theme/lightTheme").default,
    c: require("@theme/semanticColors").light,
  };
  return {
    constant: { ...require("../../common/constant").default, DEFAULT_SPEED: 50 },
    actions: {
      setAutoScrollSpeed: (value) => ({ type: "SET_AUTO_SCROLL_SPEED", value }),
    },
    trackReaderEvent: (...args) => mockTrackReaderEvent(...args),
    logError: jest.fn(),
    CustomText: ({ children }) => <Text>{children}</Text>,
    STRINGS: {
      AUTO_SCROLL_PLAY: "AUTO_SCROLL_PLAY",
      AUTO_SCROLL_PAUSE: "AUTO_SCROLL_PAUSE",
      AUTO_SCROLL_SPEED_PRESET: "AUTO_SCROLL_SPEED_PRESET",
      formatString: (template, values) => `${template}:${values.speed}`,
    },
    useTheme: () => ({ theme }),
    useThemedStyles: (createStyles) => createStyles(theme),
  };
});

const webViewRef = { current: { postMessage: jest.fn() } };
const flatten = (style) => [style].flat().reduce((a, s) => ({ ...a, ...s }), {});

describe("auto-scroll speed presets", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockState = { isAutoScroll: true, autoScrollSpeed: 40, autoScrollSpeedObj: {} };
  });

  it("names each preset as a speed, in the app's language", () => {
    const { getByLabelText } = render(<AutoScrollComponent shabadID={1} webViewRef={webViewRef} />);
    [20, 40, 70, 90, 100].forEach((speed) => {
      expect(getByLabelText(`AUTO_SCROLL_SPEED_PRESET:${speed}`)).toBeTruthy();
    });
  });

  it("marks the preset matching the current speed as selected", () => {
    const { getByLabelText } = render(<AutoScrollComponent shabadID={1} webViewRef={webViewRef} />);
    expect(getByLabelText("AUTO_SCROLL_SPEED_PRESET:40").props.accessibilityState).toEqual({
      selected: true,
    });
    expect(getByLabelText("AUTO_SCROLL_SPEED_PRESET:70").props.accessibilityState).toEqual({
      selected: false,
    });
  });

  it("sets and records the speed a preset is pressed for", () => {
    const onActivity = jest.fn();
    const { getByLabelText } = render(
      <AutoScrollComponent shabadID={1} webViewRef={webViewRef} onActivity={onActivity} />
    );
    fireEvent.press(getByLabelText("AUTO_SCROLL_SPEED_PRESET:90"));
    expect(mockDispatch).toHaveBeenCalledWith({ type: "SET_AUTO_SCROLL_SPEED", value: 90 });
    expect(mockTrackReaderEvent).toHaveBeenCalledWith("autoScrollSpeed", 90);
    expect(onActivity).toHaveBeenCalled();
  });

  it("reaches a full tap target on every preset and on play / pause", () => {
    const { getByLabelText } = render(<AutoScrollComponent shabadID={1} webViewRef={webViewRef} />);
    const reach = (node) => {
      const style = flatten(node.props.style);
      const slop = node.props.hitSlop ?? {};
      return (style.minHeight ?? style.height) + (slop.top ?? 0) + (slop.bottom ?? 0);
    };
    expect(reach(getByLabelText("AUTO_SCROLL_SPEED_PRESET:20"))).toBeGreaterThanOrEqual(44);
    expect(reach(getByLabelText("AUTO_SCROLL_PLAY"))).toBeGreaterThanOrEqual(44);
  });

  it("clamps a saved speed outside 1–100 into range", () => {
    mockState.autoScrollSpeed = 250;
    const { getByLabelText } = render(<AutoScrollComponent shabadID={1} webViewRef={webViewRef} />);
    expect(getByLabelText("AUTO_SCROLL_SPEED_PRESET:100").props.accessibilityState).toEqual({
      selected: true,
    });
  });
});
