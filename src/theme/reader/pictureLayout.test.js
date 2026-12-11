/* eslint-env jest */
import {
  centredPlacement,
  DEFAULT_PICTURE_LAYOUT,
  draggedPlacement,
  isDefaultPictureLayout,
  MAX_PICTURE_ZOOM,
  orientationOf,
  pictureBackground,
  pictureFrame,
  placementCss,
  samePictureLayout,
  sanitizePictureLayout,
  sanitizePlacement,
  zoomedPlacement,
} from "./pictureLayout";

// The kirpan photo a user tried: a little taller than wide.
const kirpan = { width: 494, height: 619 };
const phone = { width: 360, height: 800 };
const phoneSideways = { width: 800, height: 360 };
const at = (over = {}) => ({ fit: "fill", x: 0.5, y: 0.5, zoom: 1, ...over });

describe("a stored placement", () => {
  it("is cleaned to valid, rounded values", () => {
    expect(sanitizePlacement({ fit: "fill", x: 0.12345, y: 2, zoom: 1.23456 })).toEqual({
      fit: "fill",
      x: 0.123,
      y: 1,
      zoom: 1.23,
    });
    expect(sanitizePlacement({ fit: "stretch", x: "a", y: null, zoom: 0 })).toEqual(at());
    expect(sanitizePlacement(undefined)).toEqual(at());
    expect(sanitizePlacement({ zoom: 50 }).zoom).toBe(MAX_PICTURE_ZOOM);
  });

  it("never zooms a whole picture", () => {
    expect(sanitizePlacement({ fit: "fit", zoom: 3 }).zoom).toBe(1);
  });

  it("gives each orientation its own, and fills from the centre when one is missing", () => {
    const layout = sanitizePictureLayout({ landscape: { fit: "fit", x: 0, y: 1 } });
    expect(layout.portrait).toEqual(at());
    expect(layout.landscape).toEqual({ fit: "fit", x: 0, y: 1, zoom: 1 });
    expect(sanitizePictureLayout("junk")).toEqual(DEFAULT_PICTURE_LAYOUT);
  });

  it("compares by what it shows", () => {
    expect(isDefaultPictureLayout({})).toBe(true);
    expect(isDefaultPictureLayout(null)).toBe(true);
    expect(isDefaultPictureLayout({ portrait: at({ x: 0.4 }) })).toBe(false);
    expect(
      samePictureLayout({ portrait: at({ x: 0.1234 }) }, { portrait: at({ x: 0.1231 }) })
    ).toBe(true);
  });
});

describe("orientation", () => {
  it("is landscape only when wider than tall, as CSS has it", () => {
    expect(orientationOf(phone)).toBe("portrait");
    expect(orientationOf(phoneSideways)).toBe("landscape");
    expect(orientationOf({ width: 500, height: 500 })).toBe("portrait");
  });
});

describe("where the picture lands", () => {
  it("fills a portrait phone from the centre, cropping the sides — not pinned to the left", () => {
    const frame = pictureFrame(phone, kirpan, at());
    expect(frame.height).toBeCloseTo(800);
    expect(frame.width).toBeGreaterThan(phone.width);
    // Equal crop on both sides.
    expect(frame.left).toBeCloseTo((phone.width - frame.width) / 2);
    expect(frame.top).toBeCloseTo(0);
  });

  it("shows the left edge at x 0 and the right edge at x 1", () => {
    expect(pictureFrame(phone, kirpan, at({ x: 0 })).left).toBeCloseTo(0);
    const right = pictureFrame(phone, kirpan, at({ x: 1 }));
    expect(right.left + right.width).toBeCloseTo(phone.width);
  });

  it("fills a landscape screen by cropping top and bottom, and y chooses which part", () => {
    const top = pictureFrame(phoneSideways, kirpan, at({ y: 0 }));
    expect(top.width).toBeCloseTo(800);
    expect(top.top).toBeCloseTo(0);
    const bottom = pictureFrame(phoneSideways, kirpan, at({ y: 1 }));
    expect(bottom.top + bottom.height).toBeCloseTo(360);
  });

  it("shows the whole picture inside the screen when asked, placed by the focus", () => {
    const whole = pictureFrame(phoneSideways, kirpan, at({ fit: "fit", x: 0 }));
    expect(whole.height).toBeCloseTo(360);
    expect(whole.width).toBeLessThan(800);
    expect(whole.left).toBeCloseTo(0);
    const centred = pictureFrame(phoneSideways, kirpan, at({ fit: "fit" }));
    expect(centred.left).toBeCloseTo((800 - centred.width) / 2);
  });

  it("zooms about the focus point, which stays where it was", () => {
    const placement = at({ x: 0.3, y: 0.7, zoom: 2 });
    const plain = pictureFrame(phone, kirpan, at({ x: 0.3, y: 0.7 }));
    const zoomed = pictureFrame(phone, kirpan, placement);
    expect(zoomed.width).toBeCloseTo(plain.width * 2);
    // The picture's point (0.3, 0.7) is at the screen's (0.3, 0.7) in both.
    expect(zoomed.left + zoomed.width * 0.3).toBeCloseTo(phone.width * 0.3);
    expect(zoomed.top + zoomed.height * 0.7).toBeCloseTo(phone.height * 0.7);
  });

  it("matches the Reader's CSS: cover at the focus, then scaled about the same point", () => {
    // Played out the way the WebView does it: background-size cover and a
    // percentage background-position, then transform: scale(zoom) with
    // transform-origin at the same percentages.
    const p = at({ x: 0.2, y: 0.9, zoom: 2.5 });
    const cover = Math.max(phone.width / kirpan.width, phone.height / kirpan.height);
    const w = kirpan.width * cover;
    const h = kirpan.height * cover;
    const left = (phone.width - w) * p.x;
    const top = (phone.height - h) * p.y;
    const ox = phone.width * p.x;
    const oy = phone.height * p.y;
    const css = {
      left: ox + (left - ox) * p.zoom,
      top: oy + (top - oy) * p.zoom,
      width: w * p.zoom,
      height: h * p.zoom,
    };
    const frame = pictureFrame(phone, kirpan, p);
    ["left", "top", "width", "height"].forEach((k) => expect(frame[k]).toBeCloseTo(css[k]));
  });

  it("waits for both sizes", () => {
    expect(pictureFrame(null, kirpan, at())).toBeNull();
    expect(pictureFrame(phone, null, at())).toBeNull();
    expect(pictureFrame({ width: 0, height: 10 }, kirpan, at())).toBeNull();
  });
});

describe("the CSS the Reader is given", () => {
  it("sizes, positions and zooms the layer about the focus", () => {
    expect(placementCss(at({ x: 0.25, y: 1, zoom: 1.5 }))).toBe(
      "background-size: cover; background-position: 25% 100%; " +
        "transform-origin: 25% 100%; transform: scale(1.5);"
    );
    expect(placementCss(at({ fit: "fit", x: 0, y: 0.5 }))).toBe(
      "background-size: contain; background-position: 0% 50%; " +
        "transform-origin: 0% 50%; transform: scale(1);"
    );
  });

  it("puts the crop on the theme record", () => {
    const layout = { portrait: at({ x: 0 }), landscape: at({ fit: "fit" }) };
    expect(pictureBackground(layout)).toEqual({
      imageRepeat: "no-repeat",
      imageSize: "cover",
      imagePlacement: sanitizePictureLayout(layout),
    });
  });
});

describe("dragging", () => {
  it("moves the picture with the finger", () => {
    const start = at();
    const frame = pictureFrame(phone, kirpan, start);
    const moved = draggedPlacement(phone, kirpan, start, 50, 0);
    expect(pictureFrame(phone, kirpan, moved).left).toBeCloseTo(frame.left + 50);
    expect(moved.y).toBe(0.5);
  });

  it("stops where an edge would come into view", () => {
    expect(draggedPlacement(phone, kirpan, at(), 10000, 0).x).toBe(0);
    expect(draggedPlacement(phone, kirpan, at(), -10000, 0).x).toBe(1);
  });

  it("does nothing along an axis the picture exactly fills", () => {
    // A portrait phone fills the kirpan's height exactly: no room up or down.
    expect(draggedPlacement(phone, kirpan, at({ y: 0.3 }), 0, 200).y).toBe(0.3);
  });

  it("moves a whole picture within the frame", () => {
    const whole = at({ fit: "fit" });
    expect(draggedPlacement(phoneSideways, kirpan, whole, -10000, 0).x).toBe(0);
    expect(draggedPlacement(phoneSideways, kirpan, whole, 10000, 0).x).toBe(1);
  });

  it("does nothing before the picture's size is known", () => {
    const start = at({ x: 0.2 });
    expect(draggedPlacement(phone, null, start, 40, 40)).toBe(start);
  });
});

describe("zooming", () => {
  it("multiplies, between 1 and the maximum", () => {
    expect(zoomedPlacement(at({ zoom: 2 }), 1.5).zoom).toBe(3);
    expect(zoomedPlacement(at(), 0.5).zoom).toBe(1);
    expect(zoomedPlacement(at({ zoom: 3 }), 10).zoom).toBe(MAX_PICTURE_ZOOM);
  });

  it("leaves a whole picture alone", () => {
    const whole = at({ fit: "fit" });
    expect(zoomedPlacement(whole, 2)).toBe(whole);
  });
});

describe("tapping a spot", () => {
  it("brings it toward the middle, as far as the picture allows", () => {
    const start = at({ zoom: 2 });
    const before = pictureFrame(phone, kirpan, start);
    const tapped = { x: 100, y: 200 };
    const picturePoint = {
      x: (tapped.x - before.left) / before.width,
      y: (tapped.y - before.top) / before.height,
    };
    const after = pictureFrame(phone, kirpan, centredPlacement(phone, kirpan, start, 100, 200));
    expect(after.left + picturePoint.x * after.width).toBeCloseTo(phone.width / 2);
    expect(after.top + picturePoint.y * after.height).toBeCloseTo(phone.height / 2);
  });
});
