/* eslint-env jest */
import React from "react";

import { act, fireEvent, render } from "@testing-library/react-native";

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
  // Props passed on, so a drag can be played through its callbacks.
  // eslint-disable-next-line react/jsx-props-no-spreading
  return { Slider: (props) => <View testID="slider" {...props} /> };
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

  // Dragged to and fro, the thumb passes over the presets; lighting each as it
  // went by made the row flicker. They light once the thumb settles.
  it("lights no preset while the slider is dragged, and the one it settles on after", () => {
    const view = render(<AutoScrollComponent shabadID={1} webViewRef={webViewRef} />);
    const slider = () => view.getByTestId("slider");
    const selected = (speed) =>
      view.getByLabelText(`AUTO_SCROLL_SPEED_PRESET:${speed}`).props.accessibilityState.selected;

    act(() => slider().props.onSlidingStart([40]));
    expect(selected(40)).toBe(false);
    act(() => slider().props.onValueChange([70]));
    expect(selected(70)).toBe(false);
    act(() => slider().props.onValueChange([90]));
    expect(selected(90)).toBe(false);

    act(() => slider().props.onValueChange([70]));
    act(() => slider().props.onSlidingComplete([70]));
    expect(selected(70)).toBe(true);
    expect(mockDispatch).toHaveBeenCalledWith({ type: "SET_AUTO_SCROLL_SPEED", value: 70 });
  });

  it("clamps a saved speed outside 1–100 into range", () => {
    mockState.autoScrollSpeed = 250;
    const { getByLabelText } = render(<AutoScrollComponent shabadID={1} webViewRef={webViewRef} />);
    expect(getByLabelText("AUTO_SCROLL_SPEED_PRESET:100").props.accessibilityState).toEqual({
      selected: true,
    });
  });
});
