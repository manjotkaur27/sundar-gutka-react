import React from "react";
import { StyleSheet } from "react-native";

import { fireEvent, render } from "@testing-library/react-native";
import { DEFAULT_PICTURE_LAYOUT, pictureFrame } from "@theme/reader/pictureLayout";

import ThemePicture from "./ThemePicture";

// The window the phone reports; portrait unless a test turns it.
let mockWindow = { width: 360, height: 800, scale: 2, fontScale: 1 };
jest.mock("react-native/Libraries/Utilities/useWindowDimensions", () => ({
  __esModule: true,
  default: () => mockWindow,
}));

const kirpan = { width: 494, height: 619 };
const layout = {
  portrait: { fit: "fill", x: 0, y: 0.5, zoom: 2 },
  landscape: { fit: "fit", x: 1, y: 0.5, zoom: 1 },
};

const layer = (screen) => screen.getByTestId("theme-picture").parent.parent;
const measure = (screen, box, image = kirpan) => {
  fireEvent(layer(screen), "layout", { nativeEvent: { layout: box } });
  fireEvent(screen.getByTestId("theme-picture"), "load", { nativeEvent: { source: image } });
};
const drawn = (screen) => StyleSheet.flatten(screen.getByTestId("theme-picture").props.style);

beforeEach(() => {
  mockWindow = { width: 360, height: 800, scale: 2, fontScale: 1 };
});

describe("a theme's picture in a preview", () => {
  it("covers the area, centred, until it can be placed", () => {
    const screen = render(<ThemePicture source={{ uri: "file:///p.jpg" }} opacity={0.3} />);
    const image = screen.getByTestId("theme-picture");
    expect(image.props.resizeMode).toBe("cover");
    expect(drawn(screen)).toMatchObject({ position: "absolute", top: 0, left: 0, opacity: 0.3 });
  });

  it("is cropped as the Reader crops it once both sizes are known", () => {
    const box = { width: 200, height: 120 };
    const screen = render(
      <ThemePicture source={{ uri: "file:///p.jpg" }} opacity={0.3} layout={layout} />
    );
    measure(screen, box);
    const frame = pictureFrame(box, kirpan, layout.portrait);
    expect(screen.getByTestId("theme-picture").props.resizeMode).toBe("stretch");
    expect(drawn(screen)).toEqual({ position: "absolute", ...frame, opacity: 0.3 });
  });

  it("uses the landscape crop while the phone is sideways", () => {
    mockWindow = { width: 800, height: 360, scale: 2, fontScale: 1 };
    const box = { width: 200, height: 120 };
    const screen = render(<ThemePicture source={{ uri: "file:///p.jpg" }} layout={layout} />);
    measure(screen, box);
    expect(drawn(screen)).toMatchObject(pictureFrame(box, kirpan, layout.landscape));
  });

  it("can be drawn as a given screen shape whatever the phone is doing", () => {
    const box = { width: 200, height: 120 };
    const screen = render(
      <ThemePicture source={{ uri: "file:///p.jpg" }} layout={layout} orientation="landscape" />
    );
    measure(screen, box);
    expect(drawn(screen)).toMatchObject(pictureFrame(box, kirpan, layout.landscape));
  });

  it("fills from the centre when given no crop", () => {
    const box = { width: 200, height: 120 };
    const screen = render(<ThemePicture source={{ uri: "file:///p.jpg" }} />);
    measure(screen, box);
    expect(drawn(screen)).toMatchObject(pictureFrame(box, kirpan, DEFAULT_PICTURE_LAYOUT.portrait));
  });

  it("never stretches a new picture to the last one's size", () => {
    const box = { width: 200, height: 120 };
    const screen = render(<ThemePicture source={{ uri: "file:///a.jpg" }} layout={layout} />);
    measure(screen, box);
    screen.rerender(<ThemePicture source={{ uri: "file:///b.jpg" }} layout={layout} />);
    expect(screen.getByTestId("theme-picture").props.resizeMode).toBe("cover");
    fireEvent(screen.getByTestId("theme-picture"), "load", {
      nativeEvent: { source: { width: 1000, height: 500 } },
    });
    expect(drawn(screen)).toMatchObject(
      pictureFrame(box, { width: 1000, height: 500 }, layout.portrait)
    );
  });
});
