import RNFS from "react-native-fs";
import {
  cachedThemeImageDataUri,
  checkThemePhoto,
  importLegacyThemeImage,
  importThemeImage,
  isThemeImageName,
  MAX_THEME_PHOTO_BYTES,
  pruneThemeImages,
  readThemeImageDataUri,
  resetThemeImageCache,
  themeImageDir,
  themeImageExists,
  themeImageUri,
} from "./customThemeImage";

// react-native-fs is mocked in setupTests: DocumentDirectoryPath is
// /test/documents and every call resolves.

const DIR = "/test/documents/theme-backgrounds";

beforeEach(() => {
  jest.clearAllMocks();
  resetThemeImageCache();
});

describe("where theme images live", () => {
  it("is a folder in the app's Documents, rebuilt from the current path every time", () => {
    expect(themeImageDir()).toBe(DIR);
  });

  it("resolves only names this module minted", () => {
    expect(themeImageUri("bg-1.jpg")).toBe(`file://${DIR}/bg-1.jpg`);
    expect(themeImageUri("../secrets.txt")).toBeNull();
    expect(themeImageUri("/abs/path.jpg")).toBeNull();
    expect(themeImageUri(null)).toBeNull();
    expect(isThemeImageName("bg-1.jpg")).toBe(true);
    expect(isThemeImageName("bg-1")).toBe(false);
  });

  it("passes a legacy data URI through unchanged", () => {
    expect(themeImageUri("data:image/png;base64,AA")).toBe("data:image/png;base64,AA");
  });
});

describe("importThemeImage", () => {
  it("copies the picked file out of the picker's cache into Documents", async () => {
    const name = await importThemeImage({
      uri: "file:///data/user/0/app/cache/rn_image_picker_lib_temp_1.jpg",
      type: "image/jpeg",
    });
    expect(name).toMatch(/^bg-\d+\.jpg$/);
    expect(RNFS.mkdir).toHaveBeenCalledWith(DIR);
    expect(RNFS.copyFile).toHaveBeenCalledWith(
      "/data/user/0/app/cache/rn_image_picker_lib_temp_1.jpg",
      `${DIR}/${name}`
    );
  });

  it("decodes an iOS file URL and keeps a PNG a PNG", async () => {
    const name = await importThemeImage({ uri: "file:///private/var/tmp/My%20Photo.png" });
    expect(name).toMatch(/\.png$/);
    expect(RNFS.copyFile).toHaveBeenCalledWith("/private/var/tmp/My Photo.png", `${DIR}/${name}`);
  });

  it("never mints the same name twice", async () => {
    const a = await importThemeImage({ uri: "file:///a.jpg" });
    const b = await importThemeImage({ uri: "file:///b.jpg" });
    expect(a).not.toBe(b);
  });
});

describe("checkThemePhoto", () => {
  // The first 12 bytes of a real file of each kind, as RNFS.read hands them.
  const head = (...parts) =>
    Buffer.concat(parts.map((p) => Buffer.from(p, typeof p === "string" ? "latin1" : undefined)))
      .subarray(0, 12)
      .toString("base64");
  const SIZE = [0x10, 0x2a, 0x00, 0x00];
  const FILES = {
    jpeg: head([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10], "JFIF\0\x01"),
    png: head([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]),
    gif89: head("GIF89a\x10\x00\x10\x00\x80\x00"),
    gif87: head("GIF87a\x10\x00\x10\x00\x80\x00"),
    webp: head("RIFF", SIZE, "WEBP"),
    heic: head([0, 0, 0, 0x18], "ftypheic"),
    wav: head("RIFF", SIZE, "WAVE"),
    pdf: head("%PDF-1.7\n%\xe2\xe3"),
  };
  const withFile = (base64, size = 300000) => {
    RNFS.stat.mockResolvedValueOnce({ isFile: () => true, size });
    if (base64) RNFS.read.mockResolvedValueOnce(base64);
  };

  it.each(["jpeg", "png", "gif89", "gif87", "webp"])("accepts a %s", async (kind) => {
    withFile(FILES[kind]);
    await expect(checkThemePhoto("file:///cache/pick.jpg")).resolves.toBeNull();
  });

  it.each(["heic", "wav", "pdf"])("refuses a %s, whatever it is named", async (kind) => {
    withFile(FILES[kind]);
    await expect(checkThemePhoto("file:///cache/pick.jpg")).resolves.toBe("unsupported");
  });

  it("refuses a file past the account's 8 MB without reading it", async () => {
    withFile(null, MAX_THEME_PHOTO_BYTES + 1);
    await expect(checkThemePhoto("file:///cache/big.gif")).resolves.toBe("too_large");
    expect(RNFS.read).not.toHaveBeenCalled();
  });

  it("takes a file of exactly 8 MB", async () => {
    withFile(FILES.jpeg, MAX_THEME_PHOTO_BYTES);
    await expect(checkThemePhoto("file:///cache/pick.jpg")).resolves.toBeNull();
  });

  it("reads the file at the decoded path of an iOS file URL", async () => {
    withFile(FILES.png);
    await checkThemePhoto("file:///private/var/tmp/My%20Photo.png");
    expect(RNFS.stat).toHaveBeenCalledWith("/private/var/tmp/My Photo.png");
    expect(RNFS.read).toHaveBeenCalledWith("/private/var/tmp/My Photo.png", 12, 0, "base64");
  });
});

describe("importLegacyThemeImage", () => {
  it("writes the base64 out to a file", async () => {
    const name = await importLegacyThemeImage("data:image/png;base64,QUJD");
    expect(name).toMatch(/^bg-\d+\.png$/);
    expect(RNFS.writeFile).toHaveBeenCalledWith(`${DIR}/${name}`, "QUJD", "base64");
  });
});

describe("pruneThemeImages", () => {
  it("deletes every image no theme refers to", async () => {
    RNFS.exists.mockResolvedValueOnce(true);
    RNFS.readDir.mockResolvedValueOnce([
      { name: "bg-1.jpg", path: `${DIR}/bg-1.jpg` },
      { name: "bg-2.jpg", path: `${DIR}/bg-2.jpg` },
      { name: "bg-3.png", path: `${DIR}/bg-3.png` },
    ]);
    await pruneThemeImages(["bg-1.jpg", null, "bg-3.png", "data:image/png;base64,AA"]);
    expect(RNFS.unlink).toHaveBeenCalledTimes(1);
    expect(RNFS.unlink).toHaveBeenCalledWith(`${DIR}/bg-2.jpg`);
  });

  it("does nothing when the folder was never made", async () => {
    RNFS.exists.mockResolvedValueOnce(false);
    await pruneThemeImages([]);
    expect(RNFS.readDir).not.toHaveBeenCalled();
  });

  it("swallows a failure — pruning is housekeeping", async () => {
    RNFS.exists.mockRejectedValueOnce(new Error("io"));
    await expect(pruneThemeImages([])).resolves.toBeUndefined();
  });
});

describe("reading an image for the Reader", () => {
  it("returns a data URI and caches it", async () => {
    RNFS.readFile.mockResolvedValueOnce("QUJD");
    await expect(readThemeImageDataUri("bg-1.jpg")).resolves.toBe("data:image/jpeg;base64,QUJD");
    expect(cachedThemeImageDataUri("bg-1.jpg")).toBe("data:image/jpeg;base64,QUJD");
    await readThemeImageDataUri("bg-1.jpg");
    expect(RNFS.readFile).toHaveBeenCalledTimes(1);
  });

  it("returns null when the file is not on this device", async () => {
    RNFS.readFile.mockRejectedValueOnce(new Error("ENOENT"));
    await expect(readThemeImageDataUri("bg-9.jpg")).resolves.toBeNull();
    expect(cachedThemeImageDataUri("bg-9.jpg")).toBeNull();
  });

  it("refuses a name it did not mint", async () => {
    await expect(readThemeImageDataUri("../x.jpg")).resolves.toBeNull();
    expect(RNFS.readFile).not.toHaveBeenCalled();
  });

  it("checks whether an image exists only for its own names", async () => {
    RNFS.exists.mockResolvedValueOnce(true);
    await expect(themeImageExists("bg-1.jpg")).resolves.toBe(true);
    await expect(themeImageExists("nope")).resolves.toBe(false);
  });
});
