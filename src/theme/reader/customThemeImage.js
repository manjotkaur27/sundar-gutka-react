import RNFS from "react-native-fs";

// Where a custom theme's background image lives, and how it is read back.
//
// A picked photo is COPIED into the app's own Documents folder. The picker
// hands back a file in the app's cache (Android) or tmp folder (iOS), which the
// OS may clear at any time, so a theme that pointed there would lose its image.
//
// Only the FILE NAME is stored, never the absolute path: on iOS the container
// path changes when the app is updated, so a stored absolute path would stop
// resolving after an update even though the file is still there. The path is
// rebuilt from DocumentDirectoryPath every time it is needed.
//
// Themes saved by the first build of this feature held the image itself, as a
// base64 data URI, inside redux-persist. Those values are still understood here
// (they pass straight through) until the migration writes them out to files.

const DIR_NAME = "theme-backgrounds";
// Curated pictures share the folder under their own prefix. Their files are
// kept by the preset reconcile (services/themePresets), never by the pruning
// below, which could otherwise delete one while it is still downloading.
export const PRESET_FILE_PREFIX = "preset-";
const LEGACY_PREFIX = "data:image/";
// A name this module minted: letters, digits, dash, underscore and one
// extension. Anything else (a path, a URL) is not ours and is never resolved.
const IMAGE_NAME = /^[A-Za-z0-9_-]{1,64}\.[A-Za-z0-9]{1,5}$/;
const EXTENSIONS = new Set(["jpg", "jpeg", "png", "webp", "heic", "heif", "gif"]);

export const isLegacyImageData = (value) =>
  typeof value === "string" && value.startsWith(LEGACY_PREFIX);

export const isThemeImageName = (value) => typeof value === "string" && IMAGE_NAME.test(value);

export const themeImageDir = () => `${RNFS.DocumentDirectoryPath}/${DIR_NAME}`;

export const themeImagePath = (name) => `${themeImageDir()}/${name}`;

/** What an <Image> loads: the file URI, or a legacy data URI unchanged. */
export const themeImageUri = (value) => {
  if (isLegacyImageData(value)) return value;
  return isThemeImageName(value) ? `file://${themeImagePath(value)}` : null;
};

const extensionOf = (uri, type) => {
  const fromType = typeof type === "string" ? type.split("/")[1] : null;
  const fromUri = typeof uri === "string" ? uri.split(/[?#]/)[0].split(".").pop() : null;
  const ext = String(fromType || fromUri || "")
    .toLowerCase()
    .replace("jpeg", "jpg");
  return EXTENSIONS.has(ext) ? ext : "jpg";
};

// Date-based rather than Math.random: unique enough for one user's picks, and
// it does not depend on a random source (see the note on emulator randomness).
let lastStamp = 0;
const newImageName = (ext) => {
  lastStamp = Math.max(Date.now(), lastStamp + 1);
  return `bg-${lastStamp}.${ext}`;
};

const ensureDir = () => RNFS.mkdir(themeImageDir());

const stripFileScheme = (uri) => (uri.startsWith("file://") ? uri.slice("file://".length) : uri);

// What the account takes for a theme photo — the same limits as
// khalis-users-api (custom-themes/images/theme-image.limits.ts). Checked when
// a photo is picked, so the user hears at once rather than at the next sync.
// The picker usually hands back a small JPEG, but not always: iOS passes a GIF
// through untouched, both platforms keep a PNG as PNG, and Android before 9
// cannot decode HEIC and returns the original.
export const MAX_THEME_PHOTO_BYTES = 8 * 1024 * 1024;

// Each accepted format's first bytes, compared still base64-encoded (Hermes
// has no atob). WebP is "RIFF", a 4-byte size, then "WEBP": characters 0–3
// encode "RIF" and characters 12–15 encode bytes 9–11, "EBP".
const PHOTO_SIGNATURES = [
  (head) => head.startsWith("/9j/"), // JPEG: FF D8 FF
  (head) => head.startsWith("iVBORw0KGgo"), // PNG
  (head) => head.startsWith("R0lGOD"), // GIF87a / GIF89a
  (head) => head.startsWith("UklG") && head.slice(12, 16) === "RUJQ", // WebP
];

/**
 * Why a picked photo cannot be a theme background — "too_large" or
 * "unsupported" — or null when it can. The format is read from the file's
 * bytes: the picker's name and type do not match its contents (Android names
 * a re-encoded HEIC ".heic").
 */
export const checkThemePhoto = async (uri) => {
  const path = decodeURI(stripFileScheme(uri));
  const { size } = await RNFS.stat(path);
  if (Number(size) > MAX_THEME_PHOTO_BYTES) return "too_large";
  const head = await RNFS.read(path, 12, 0, "base64");
  return PHOTO_SIGNATURES.some((matches) => matches(head)) ? null : "unsupported";
};

/**
 * Copies a picked image (react-native-image-picker asset) into the theme
 * folder and returns the stored name.
 */
export const importThemeImage = async ({ uri, type }) => {
  await ensureDir();
  const name = newImageName(extensionOf(uri, type));
  await RNFS.copyFile(decodeURI(stripFileScheme(uri)), themeImagePath(name));
  return name;
};

/** Writes a legacy base64 data URI out to a file and returns the stored name. */
export const importLegacyThemeImage = async (dataUri) => {
  const [header, base64] = dataUri.split(",");
  const type = header.slice("data:".length).split(";")[0];
  await ensureDir();
  const name = newImageName(extensionOf(null, type));
  await RNFS.writeFile(themeImagePath(name), base64, "base64");
  return name;
};

/**
 * A new, empty place in the theme folder for a photo arriving from the
 * account. The caller downloads into `path` and keeps `name`.
 */
export const reserveThemeImage = async () => {
  await ensureDir();
  const name = newImageName("jpg");
  return { name, path: themeImagePath(name) };
};

/** Removes one theme image file — a download that did not complete. */
export const discardThemeImage = (name) =>
  isThemeImageName(name) ? RNFS.unlink(themeImagePath(name)).catch(() => {}) : Promise.resolve();

export const themeImageExists = (name) =>
  isThemeImageName(name) ? RNFS.exists(themeImagePath(name)) : Promise.resolve(false);

/**
 * Deletes every image in the theme folder that no theme refers to any more.
 * `keep` is every name still in use (the applied theme, every saved theme, and
 * an unsaved image the builder is showing). Failures are ignored: an orphan
 * left behind costs disk space, never correctness.
 */
export const pruneThemeImages = async (keep) => {
  const keepSet = new Set(keep.filter(isThemeImageName));
  try {
    if (!(await RNFS.exists(themeImageDir()))) return;
    const entries = await RNFS.readDir(themeImageDir());
    await Promise.all(
      entries
        .filter((entry) => !keepSet.has(entry.name) && !entry.name.startsWith(PRESET_FILE_PREFIX))
        .map((entry) => RNFS.unlink(entry.path).catch(() => {}))
    );
  } catch {
    // Pruning is housekeeping; nothing depends on it succeeding.
  }
};

// The Reader's WebView cannot load a file:// image from Documents on iOS (the
// page is loaded as an HTML string with the app bundle as its base, and WebKit
// only grants read access to that), and on Android it would need file access
// switched on for the whole WebView. So the Reader is given the image inline,
// as a data URI read from the file. One entry is cached: only the applied
// theme's image is ever shown there.
let cached = { name: null, dataUri: null };

const mimeFor = (name) => {
  const ext = name.split(".").pop().toLowerCase();
  return ext === "jpg" ? "image/jpeg" : `image/${ext}`;
};

/** The cached data URI for `name`, or null when it has not been read yet. */
export const cachedThemeImageDataUri = (name) => (cached.name === name ? cached.dataUri : null);

export const readThemeImageDataUri = async (name) => {
  if (!isThemeImageName(name)) return null;
  const hit = cachedThemeImageDataUri(name);
  if (hit) return hit;
  try {
    const base64 = await RNFS.readFile(themeImagePath(name), "base64");
    if (!base64) return null;
    cached = { name, dataUri: `data:${mimeFor(name)};base64,${base64}` };
    return cached.dataUri;
  } catch {
    // Not on this device — a theme synced from another phone, or a file the
    // user cleared. The theme falls back to its background colour.
    return null;
  }
};

/** Test seam: forget the cached image. */
export const resetThemeImageCache = () => {
  cached = { name: null, dataUri: null };
};
