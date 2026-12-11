// How a picture sits behind the text — chosen the way a profile picture is
// cropped: the user drags it inside a frame shaped like the screen and pinches
// to zoom. One rule for every surface that draws a theme's picture: the
// Reader's WebView paints it with CSS, the previews and the crop editor with
// native views, so a picture lands in the same place on each.
//
// A LAYOUT holds one PLACEMENT per orientation, because the same picture
// crops differently on a portrait and a landscape screen and each deserves its
// own choice:
//
//   fit    "fill" covers the screen, cropping what does not fit;
//          "fit" shows the whole picture, the theme's colour around it.
//   x, y   the focus, 0–1 across and down. The point that far across the
//          picture sits that far across the screen — CSS's own rule for a
//          percentage background-position — so 0 shows the left (or top)
//          edge, 1 the right (or bottom), ½ the middle. A focus works on any
//          screen size, which a stored pixel offset would not.
//   zoom   how far past "just covers" the picture is enlarged, 1–4, about
//          that same point. A whole picture is never zoomed.
//
// The drag and pinch arithmetic runs on the UI thread during a gesture, so
// those functions are worklets; they are plain functions everywhere else.

export const PICTURE_FITS = ["fill", "fit"];
export const ORIENTATIONS = ["portrait", "landscape"];
export const MAX_PICTURE_ZOOM = 4;

export const DEFAULT_PLACEMENT = Object.freeze({ fit: "fill", x: 0.5, y: 0.5, zoom: 1 });
export const DEFAULT_PICTURE_LAYOUT = Object.freeze({
  portrait: DEFAULT_PLACEMENT,
  landscape: DEFAULT_PLACEMENT,
});

const clamp = (value, min, max) => {
  "worklet";

  return Math.min(max, Math.max(min, value));
};

const rounded = (value, places) => Math.round(value * 10 ** places) / 10 ** places;
const numberOr = (value, fallback) =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;

/**
 * A placement reduced to valid values, rounded so a stored one stays short and
 * two that look the same compare equal.
 */
export const sanitizePlacement = (raw) => {
  const p = raw && typeof raw === "object" ? raw : {};
  const fit = PICTURE_FITS.includes(p.fit) ? p.fit : DEFAULT_PLACEMENT.fit;
  return {
    fit,
    x: rounded(clamp(numberOr(p.x, 0.5), 0, 1), 3),
    y: rounded(clamp(numberOr(p.y, 0.5), 0, 1), 3),
    zoom: fit === "fill" ? rounded(clamp(numberOr(p.zoom, 1), 1, MAX_PICTURE_ZOOM), 2) : 1,
  };
};

/** A layout reduced to valid values: a placement for each orientation. */
export const sanitizePictureLayout = (raw) => {
  const layout = raw && typeof raw === "object" ? raw : {};
  return {
    portrait: sanitizePlacement(layout.portrait),
    landscape: sanitizePlacement(layout.landscape),
  };
};

export const samePictureLayout = (a, b) =>
  JSON.stringify(sanitizePictureLayout(a)) === JSON.stringify(sanitizePictureLayout(b));

export const isDefaultPictureLayout = (layout) => samePictureLayout(layout, DEFAULT_PICTURE_LAYOUT);

/** The orientation a box of this size is: landscape only when wider than tall, as CSS has it. */
export const orientationOf = ({ width, height }) => (width > height ? "landscape" : "portrait");

/** The theme record's background fields for a picture laid out this way. */
export const pictureBackground = (layout) => ({
  imageRepeat: "no-repeat",
  imageSize: "cover",
  imagePlacement: sanitizePictureLayout(layout),
});

const percent = (fraction) => `${rounded(fraction * 100, 1)}%`;

/**
 * A placement as CSS declarations for a full-screen picture layer: the size
 * and focus as background-size and -position, the zoom as a scale about the
 * same point. Scaling the layer about the focus keeps the picture's focus
 * point where it was, which is exactly pictureFrame's arithmetic.
 */
export const placementCss = (placement) => {
  const p = sanitizePlacement(placement);
  const at = `${percent(p.x)} ${percent(p.y)}`;
  return [
    `background-size: ${p.fit === "fit" ? "contain" : "cover"};`,
    `background-position: ${at};`,
    `transform-origin: ${at};`,
    `transform: scale(${p.zoom});`,
  ].join(" ");
};

/**
 * Where a picture of `image`'s size lands inside `box` under `placement`:
 * scaled to cover the box (or, shown whole, to fit inside it) keeping its
 * proportions, enlarged by the zoom, then moved so the point (x, y) of the
 * picture meets the same point of the box — offset = (box − picture) × focus.
 * The same rule as CSS background-size with a percentage background-position,
 * so a native view drawn with this matches the Reader.
 *
 * @returns {{left, top, width, height}|null} null until both sizes are known.
 */
export const pictureFrame = (box, image, placement) => {
  "worklet";

  if (!box || !image || !placement) return null;
  if (!(box.width > 0 && box.height > 0 && image.width > 0 && image.height > 0)) return null;
  const across = box.width / image.width;
  const down = box.height / image.height;
  const whole = placement.fit === "fit";
  const scale = whole ? Math.min(across, down) : Math.max(across, down) * placement.zoom;
  const width = image.width * scale;
  const height = image.height * scale;
  return {
    left: (box.width - width) * placement.x,
    top: (box.height - height) * placement.y,
    width,
    height,
  };
};

// The focus along one axis after the picture moves `travel` px, given the
// room left beside it (box − picture: negative when cropped). The picture
// follows the finger and stops where an edge would come into view — or, shown
// whole, at the frame's edge. With no room there is nothing to move.
const movedAlong = (focus, travel, room) => {
  "worklet";

  if (Math.abs(room) < 0.5) return focus;
  return clamp((room * focus + travel) / room, 0, 1);
};

/** The placement after the picture is dragged by (dx, dy) px inside `box`. */
export const draggedPlacement = (box, image, placement, dx, dy) => {
  "worklet";

  const frame = pictureFrame(box, image, placement);
  if (!frame) return placement;
  return {
    fit: placement.fit,
    x: movedAlong(placement.x, dx, box.width - frame.width),
    y: movedAlong(placement.y, dy, box.height - frame.height),
    zoom: placement.zoom,
  };
};

/** The placement after a pinch of `factor` (or a zoom to it); a whole picture is never zoomed. */
export const zoomedPlacement = (placement, factor) => {
  "worklet";

  if (placement.fit !== "fill") return placement;
  return {
    fit: placement.fit,
    x: placement.x,
    y: placement.y,
    zoom: clamp(placement.zoom * factor, 1, MAX_PICTURE_ZOOM),
  };
};

/**
 * The placement that brings the point tapped at (px, py) in the box as near
 * the middle as the picture allows — the one-finger, no-drag way to choose
 * the part in view.
 */
export const centredPlacement = (box, image, placement, px, py) => {
  "worklet";

  return draggedPlacement(box, image, placement, box.width / 2 - px, box.height / 2 - py);
};
