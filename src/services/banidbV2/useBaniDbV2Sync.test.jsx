/* eslint-env jest */
import { AppState, InteractionManager } from "react-native";

import { renderHook } from "@testing-library/react-native";

import useBaniDbV2Sync from "./useBaniDbV2Sync";

const mockSync = jest.fn(async () => true);
jest.mock("./englishCache", () => ({
  syncBaniDbV2English: (...args) => mockSync(...args),
}));

let mockState;
jest.mock("react-redux", () => ({
  useSelector: (selector) => selector(mockState),
}));

let mockOnline;
jest.mock("../../common/context", () => ({
  useNetwork: () => ({ isOnline: mockOnline }),
}));

jest.mock("../../common/constant", () => ({
  BANIDB_V2_CHECK_INTERVAL_MS: 24 * 60 * 60 * 1000,
  TRANSLATION_SOURCE_LEGACY: "banidb",
  TRANSLATION_SOURCE_V2: "banidbV2",
}));

let appStateListener;
const removeListener = jest.fn();
const cancelTask = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  mockState = { _persist: { rehydrated: true }, translationSource: "banidbV2" };
  mockOnline = true;
  appStateListener = null;
  jest.spyOn(InteractionManager, "runAfterInteractions").mockImplementation((task) => {
    task();
    return { cancel: cancelTask };
  });
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
    appStateListener = listener;
    return { remove: removeListener };
  });
});

describe("useBaniDbV2Sync", () => {
  it("syncs once launch settles while v2 is chosen", () => {
    renderHook(() => useBaniDbV2Sync());
    expect(mockSync).toHaveBeenCalledTimes(1);
  });

  it("syncs again when the app returns to the foreground", () => {
    renderHook(() => useBaniDbV2Sync());
    appStateListener("background");
    expect(mockSync).toHaveBeenCalledTimes(1);
    appStateListener("active");
    expect(mockSync).toHaveBeenCalledTimes(2);
  });

  it.each([
    [
      "the legacy source is chosen",
      () => {
        mockState.translationSource = "banidb";
      },
    ],
    [
      "the store has not rehydrated",
      () => {
        mockState = { ...mockState, _persist: { rehydrated: false } };
      },
    ],
    [
      "the device is offline",
      () => {
        mockOnline = false;
      },
    ],
  ])("does nothing while %s", (_, arrange) => {
    arrange();
    renderHook(() => useBaniDbV2Sync());
    expect(mockSync).not.toHaveBeenCalled();
    expect(AppState.addEventListener).not.toHaveBeenCalled();
  });

  it("checks again every 24 hours while the app stays open, until switched off", () => {
    jest.useFakeTimers();
    const { rerender } = renderHook(() => useBaniDbV2Sync());
    expect(mockSync).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(24 * 60 * 60 * 1000);
    expect(mockSync).toHaveBeenCalledTimes(2);

    mockState = { ...mockState, translationSource: "banidb" };
    rerender();
    jest.advanceTimersByTime(48 * 60 * 60 * 1000);
    expect(mockSync).toHaveBeenCalledTimes(2);
    jest.useRealTimers();
  });

  it("starts when v2 is chosen, and stops listening when switched back", () => {
    mockState.translationSource = "banidb";
    const { rerender } = renderHook(() => useBaniDbV2Sync());
    expect(mockSync).not.toHaveBeenCalled();

    mockState = { ...mockState, translationSource: "banidbV2" };
    rerender();
    expect(mockSync).toHaveBeenCalledTimes(1);

    mockState = { ...mockState, translationSource: "banidb" };
    rerender();
    expect(cancelTask).toHaveBeenCalled();
    expect(removeListener).toHaveBeenCalled();
  });
});
