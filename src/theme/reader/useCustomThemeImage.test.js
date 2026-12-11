import RNFS from "react-native-fs";
import { renderHook, waitFor } from "@testing-library/react-native";
import { getMockState, setMockState } from "@common/test-utils/mocks/react-redux";
import { cachedThemeImageDataUri, resetThemeImageCache } from "./customThemeImage";
import { migrateLegacyCustomThemes } from "./customThemeMigration";
import {
  useCustomThemeUpkeep,
  useThemeImageOnDevice,
  useWebViewReaderTheme,
} from "./useCustomThemeImage";

jest.mock("./customThemeMigration", () => ({
  migrateLegacyCustomThemes: jest.fn(() => Promise.resolve()),
}));

const theme = (customImage) => ({
  id: "custom",
  background: { color: "#131416", image: "file:///x/bg-1.jpg", imageOpacity: 0.3 },
  customImage,
});

beforeEach(() => {
  jest.clearAllMocks();
  resetThemeImageCache();
});

describe("useWebViewReaderTheme", () => {
  it("passes a theme with no custom image through untouched", () => {
    const plain = { id: "blue", background: { color: "#000000", image: null } };
    const { result } = renderHook(() => useWebViewReaderTheme(plain));
    expect(result.current).toBe(plain);
  });

  it("gives the WebView the image inline once it is read", async () => {
    RNFS.readFile.mockResolvedValueOnce("QUJD");
    const { result } = renderHook(() => useWebViewReaderTheme(theme({ name: "bg-1.jpg" })));
    // Never the file URI, which the WebView may not be allowed to load.
    expect(result.current.background.image).toBeNull();
    await waitFor(() =>
      expect(result.current.background.image).toBe("data:image/jpeg;base64,QUJD")
    );
    expect(result.current.background.imageOpacity).toBe(0.3);
  });

  it("draws no image when the file is not on this device", async () => {
    RNFS.readFile.mockRejectedValueOnce(new Error("ENOENT"));
    const { result } = renderHook(() => useWebViewReaderTheme(theme({ name: "bg-2.jpg" })));
    await waitFor(() => expect(RNFS.readFile).toHaveBeenCalled());
    expect(result.current.background.image).toBeNull();
    expect(result.current.background.color).toBe("#131416");
  });
});

describe("useThemeImageOnDevice", () => {
  it("is false for no image, without touching the disk", () => {
    const { result } = renderHook(() => useThemeImageOnDevice(null));
    expect(result.current).toBe(false);
    expect(RNFS.exists).not.toHaveBeenCalled();
  });

  it("reports an image this device does not have", async () => {
    RNFS.exists.mockResolvedValueOnce(false);
    const { result } = renderHook(() => useThemeImageOnDevice("bg-3.jpg"));
    await waitFor(() => expect(result.current).toBe(false));
  });

  it("reports an image that is here", async () => {
    RNFS.exists.mockResolvedValueOnce(true);
    const { result } = renderHook(() => useThemeImageOnDevice("bg-4.jpg"));
    await waitFor(() => expect(RNFS.exists).toHaveBeenCalled());
    expect(result.current).toBe(true);
  });
});

describe("useCustomThemeUpkeep", () => {
  it("runs the legacy migration on mount, against the store", () => {
    setMockState({ theme: "Default", customThemeConfig: null });
    renderHook(() => useCustomThemeUpkeep());
    expect(migrateLegacyCustomThemes).toHaveBeenCalledTimes(1);
    expect(migrateLegacyCustomThemes.mock.calls[0][0].getState()).toBe(getMockState());
  });

  it("reads the applied theme's image ahead of the Reader", async () => {
    RNFS.readFile.mockResolvedValueOnce("QUJD");
    setMockState({
      theme: "custom",
      customThemeConfig: { backgroundType: "image", backgroundImage: "bg-5.jpg" },
    });
    renderHook(() => useCustomThemeUpkeep());
    await waitFor(() =>
      expect(cachedThemeImageDataUri("bg-5.jpg")).toBe("data:image/jpeg;base64,QUJD")
    );
  });

  it("reads nothing while another theme is chosen", () => {
    setMockState({
      theme: "Default",
      customThemeConfig: { backgroundType: "image", backgroundImage: "bg-6.jpg" },
    });
    renderHook(() => useCustomThemeUpkeep());
    expect(RNFS.readFile).not.toHaveBeenCalled();
  });
});
