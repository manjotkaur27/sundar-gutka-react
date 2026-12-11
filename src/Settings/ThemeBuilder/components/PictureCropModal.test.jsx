import React from "react";
import { StyleSheet } from "react-native";

import { act, fireEvent, render, within } from "@testing-library/react-native";
import { DEFAULT_PICTURE_LAYOUT, pictureFrame } from "@theme/reader/pictureLayout";

import PictureCropModal from "./PictureCropModal";

// Each gesture's handlers, captured so a drag, a pinch or a tap can be played
// through them as the UI thread would.
const mockGestures = {};
jest.mock("react-native-gesture-handler", () => {
  const { View } = require("react-native");
  const gesture = (kind) => () => {
    const handlers = {};
    mockGestures[kind] = handlers;
    const chain = {};
    ["onStart", "onUpdate", "onEnd"].forEach((name) => {
      chain[name] = (fn) => {
        handlers[name] = fn;
        return chain;
      };
    });
    return chain;
  };
  return {
    GestureHandlerRootView: View,
    GestureDetector: ({ children }) => children,
    Gesture: {
      Pan: gesture("pan"),
      Pinch: gesture("pinch"),
      Tap: gesture("tap"),
      Race: () => ({}),
      Simultaneous: () => ({}),
    },
  };
});
// Shared values as plain objects kept across renders, styles worked out at
// render: what a test can see of what the UI thread would draw.
jest.mock("react-native-reanimated", () => {
  const { useRef } = require("react");
  const RN = require("react-native");
  return {
    __esModule: true,
    default: { View: RN.View, Image: RN.Image },
    useSharedValue: (initial) => useRef({ value: initial }).current,
    useAnimatedStyle: (fn) => fn(),
    runOnJS: (fn) => fn,
    // What the app's sheets, loaded alongside, need at import.
    withTiming: (to) => to,
    withSpring: (to) => to,
    Easing: { out: (fn) => fn, cubic: (t) => t },
    Extrapolation: { CLAMP: "clamp" },
  };
});
jest.mock("react-native-linear-gradient", () => "LinearGradient");
jest.mock("@miblanchard/react-native-slider", () => {
  const { View } = require("react-native");
  return { Slider: (props) => require("react").createElement(View, props) };
});
jest.mock("@common", () => ({
  ...require("@common/test-utils/mocks/common").createCommonMock(),
  STRINGS: require("../../../common/localization").default,
}));
// The window the phone reports; upright unless a test turns it.
const PORTRAIT_WINDOW = { width: 400, height: 860, scale: 2, fontScale: 1 };
let mockWindow = PORTRAIT_WINDOW;
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));

beforeEach(() => {
  mockWindow = PORTRAIT_WINDOW;
});

const kirpan = { width: 494, height: 619 };
const saved = {
  portrait: { fit: "fill", x: 0.5, y: 0.5, zoom: 2 },
  landscape: { fit: "fit", x: 0, y: 0.5, zoom: 1 },
};

const crop = (visible, onDone = jest.fn(), onClose = jest.fn()) => (
  <PictureCropModal
    visible={visible}
    image="file:///kirpan.jpg"
    ground="#F5F5F5"
    layout={saved}
    onDone={onDone}
    onClose={onClose}
  />
);

const open = () => {
  const onDone = jest.fn();
  const onClose = jest.fn();
  const screen = render(crop(true, onDone, onClose));
  // The space for the frame, and the picture's own size, as the phone reports them.
  fireEvent(screen.getByTestId("picture-crop-area"), "layout", {
    nativeEvent: { layout: { width: 400, height: 640 } },
  });
  fireEvent(screen.getByTestId("picture-crop-image"), "load", {
    nativeEvent: { source: kirpan },
  });
  return { screen, onDone, onClose };
};
const done = (screen, onDone) => {
  fireEvent.press(screen.getByTestId("picture-crop-done"));
  return onDone.mock.calls[0][0];
};
const frameBox = (screen) => {
  const { width, height } = StyleSheet.flatten(
    screen.getByTestId("picture-crop-frame").props.style
  );
  return { width, height };
};
const zoomShown = (screen) => screen.getByLabelText("Zoom").props.accessibilityValue.text;
const play = (handlers, ...events) =>
  act(() => {
    handlers.onStart?.();
    events.forEach((e) => handlers.onUpdate(e));
    handlers.onEnd?.();
  });

describe("cropping a theme's picture", () => {
  it("draws nothing while closed", () => {
    const screen = render(crop(false));
    expect(screen.queryByTestId("picture-crop-frame")).toBeNull();
  });

  it("lays the picture over the frame, unseen, until its size is known, so it can load", () => {
    const screen = render(crop(true));
    fireEvent(screen.getByTestId("picture-crop-area"), "layout", {
      nativeEvent: { layout: { width: 400, height: 640 } },
    });
    const box = frameBox(screen);
    const image = StyleSheet.flatten(screen.getByTestId("picture-crop-image").props.style);
    expect(image).toMatchObject({ opacity: 0, left: 0, top: 0, ...box });
    expect(box.width).toBeGreaterThan(0);
  });

  it("opens on the saved crop, in the orientation the phone is in, in a screen-shaped frame", () => {
    const { screen } = open();
    expect(screen.getByLabelText("Portrait").props.accessibilityState.checked).toBe(true);
    expect(zoomShown(screen)).toBe("2.0×");
    const box = frameBox(screen);
    expect(box.height).toBeGreaterThan(box.width);
    const image = StyleSheet.flatten(screen.getByTestId("picture-crop-image").props.style);
    expect(image).toMatchObject(pictureFrame(box, kirpan, saved.portrait));
  });

  it("moves the picture with a drag, as far as its edge", () => {
    const { screen, onDone } = open();
    play(mockGestures.pan, { translationX: 5000, translationY: 0 });
    const layout = done(screen, onDone);
    expect(layout.portrait).toMatchObject({ x: 0, y: 0.5, zoom: 2 });
    expect(layout.landscape).toEqual(saved.landscape);
  });

  it("zooms with a pinch, no further than four times", () => {
    const { screen, onDone } = open();
    play(mockGestures.pinch, { scale: 1.5 });
    expect(zoomShown(screen)).toBe("3.0×");
    play(mockGestures.pinch, { scale: 10 });
    expect(done(screen, onDone).portrait.zoom).toBe(4);
  });

  it("brings a tapped spot to the middle", () => {
    const { screen, onDone } = open();
    const box = frameBox(screen);
    act(() => mockGestures.tap.onEnd({ x: box.width / 4, y: box.height / 2 }, true));
    expect(done(screen, onDone).portrait.x).toBeLessThan(0.5);
  });

  it("ignores a tap that turned into something else", () => {
    const { screen, onDone } = open();
    act(() => mockGestures.tap.onEnd({ x: 0, y: 0 }, false));
    expect(done(screen, onDone)).toEqual(saved);
  });

  it("offers the same moves to a screen reader", () => {
    const { screen, onDone } = open();
    const frame = screen.getByTestId("picture-crop-frame");
    expect(frame.props.accessibilityLabel).toBe("Adjust Picture, Portrait");
    expect(frame.props.accessibilityActions.map((a) => a.label)).toEqual([
      "Move picture left",
      "Move picture right",
      "Move picture up",
      "Move picture down",
      "Zoom in",
      "Zoom out",
    ]);
    fireEvent(frame, "accessibilityAction", { nativeEvent: { actionName: "zoomIn" } });
    fireEvent(screen.getByTestId("picture-crop-frame"), "accessibilityAction", {
      nativeEvent: { actionName: "moveRight" },
    });
    const layout = done(screen, onDone);
    expect(layout.portrait.zoom).toBe(2.5);
    expect(layout.portrait.x).toBeLessThan(0.5);
  });

  it("keeps a separate crop for landscape, in a landscape-shaped frame", () => {
    const { screen, onDone } = open();
    fireEvent.press(screen.getByLabelText("Landscape"));
    const box = frameBox(screen);
    expect(box.width).toBeGreaterThan(box.height);
    // Shown whole there, so there is nothing to zoom.
    expect(screen.queryByLabelText("Zoom")).toBeNull();
    expect(
      screen.getByTestId("picture-crop-frame").props.accessibilityActions.map((a) => a.name)
    ).not.toContain("zoomIn");
    play(mockGestures.pan, { translationX: 5000, translationY: 0 });
    const layout = done(screen, onDone);
    expect(layout.portrait).toEqual(saved.portrait);
    expect(layout.landscape.fit).toBe("fit");
    expect(layout.landscape.x).toBe(1);
  });

  it("switches between filling the screen and showing the whole picture", () => {
    const { screen, onDone } = open();
    fireEvent.press(screen.getByLabelText("Whole Picture"));
    expect(screen.queryByLabelText("Zoom")).toBeNull();
    const layout = done(screen, onDone);
    expect(layout.portrait).toMatchObject({ fit: "fit", zoom: 1 });
  });

  it("puts this orientation back to filling from the centre on Reset", () => {
    const { screen, onDone } = open();
    fireEvent.press(screen.getByTestId("picture-crop-reset"));
    const layout = done(screen, onDone);
    expect(layout.portrait).toEqual(DEFAULT_PICTURE_LAYOUT.portrait);
    expect(layout.landscape).toEqual(saved.landscape);
  });

  it("changes nothing when cancelled", () => {
    const { screen, onDone, onClose } = open();
    play(mockGestures.pan, { translationX: 5000, translationY: 0 });
    fireEvent.press(screen.getByText("Cancel"));
    expect(onClose).toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("opens on the landscape crop with its controls beside the frame when the phone is sideways", () => {
    mockWindow = { width: 860, height: 400, scale: 2, fontScale: 1 };
    const { screen } = open();
    expect(screen.getByLabelText("Landscape").props.accessibilityState.checked).toBe(true);
    const body = screen.getByTestId("picture-crop-body");
    expect(StyleSheet.flatten(body.props.style).flexDirection).toBe("row");
    const box = frameBox(screen);
    expect(box.width).toBeGreaterThan(box.height);
  });

  it("gives the title a row of its own, so a long translation never shares its width with the buttons", () => {
    const { screen } = open();
    // The nearest container holding both buttons is the row they share.
    let row = screen.getByTestId("picture-crop-done").parent;
    while (!within(row).queryByText("Cancel")) {
      row = row.parent;
    }
    expect(StyleSheet.flatten(row.props.style).flexDirection).toBe("row");
    expect(within(row).queryByText("Adjust Picture")).toBeNull();
    expect(screen.getByTestId("picture-crop-title")).toHaveTextContent("Adjust Picture");
  });

  it("starts again from the saved crop each time it opens", () => {
    const { screen } = open();
    play(mockGestures.pinch, { scale: 1.5 });
    screen.rerender(crop(false));
    screen.rerender(crop(true));
    expect(zoomShown(screen)).toBe("2.0×");
  });
});
