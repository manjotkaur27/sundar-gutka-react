/* eslint-env jest */
import { DeviceEventEmitter, NativeModules, Platform } from "react-native";

import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, renderHook } from "@testing-library/react-native";

import useInAppUpdate from "./useInAppUpdate";

// The app offers its own update: Play's flexible flow on Android, the App
// Store page on iOS. These pin when it asks, what a "not now" does, and that
// a finished download always ends in the restart prompt.

const mockShowConfirm = jest.fn();
jest.mock("@common/components/ConfirmDialog", () => ({
  showConfirm: (options) => mockShowConfirm(options),
}));
const mockOpenStore = jest.fn(() => Promise.resolve());
jest.mock("@common/rootNavigation", () => ({ openOwnStoreListing: () => mockOpenStore() }));
jest.mock("@common/firebase/crashlytics", () => ({ logError: jest.fn(), logMessage: jest.fn() }));
jest.mock("@common/localization", () => ({
  __esModule: true,
  default: {
    UPDATE_AVAILABLE_TITLE: "Update available",
    UPDATE_AVAILABLE_BODY: "A new version is available.",
    UPDATE_NOW: "Update",
    UPDATE_LATER: "Not now",
    UPDATE_READY_TITLE: "Update ready",
    UPDATE_READY_BODY: "Restart to finish.",
    UPDATE_RESTART: "Restart",
  },
}));
let mockStoreVersion = null;
jest.mock("./storeVersion", () => () => Promise.resolve(mockStoreVersion));
jest.mock("react-native-device-info", () => ({ getVersion: () => "7.0.1" }));

const FIRST_CHECK_DELAY_MS = 4000;

const info = (over = {}) => ({
  availability: "available",
  installStatus: "unknown",
  flexibleAllowed: true,
  availableVersionCode: 192,
  ...over,
});

const mockNative = (checkResult, flowResult = "accepted") => {
  NativeModules.InAppUpdate = {
    check: jest.fn(() => Promise.resolve(checkResult)),
    startFlexibleUpdate: jest.fn(() => Promise.resolve(flowResult)),
    completeUpdate: jest.fn(() => Promise.resolve(true)),
    addListener: jest.fn(),
    removeListeners: jest.fn(),
  };
  return NativeModules.InAppUpdate;
};

// Runs the delayed first check and lets its promise chain settle.
const runFirstCheck = async () => {
  await act(async () => {
    jest.advanceTimersByTime(FIRST_CHECK_DELAY_MS);
  });
  for (let i = 0; i < 5; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {});
  }
};

const lastDialog = () => mockShowConfirm.mock.calls[mockShowConfirm.mock.calls.length - 1][0];

beforeEach(async () => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockStoreVersion = null;
  await AsyncStorage.clear();
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  delete NativeModules.InAppUpdate;
});

describe("Android", () => {
  beforeEach(() => {
    Platform.OS = "android";
  });

  it("shows Play's dialog when an update is available", async () => {
    const native = mockNative(info());
    renderHook(() => useInAppUpdate());
    await runFirstCheck();
    expect(native.startFlexibleUpdate).toHaveBeenCalledTimes(1);
  });

  it("does nothing on an install Play cannot help (sideloaded, no store)", async () => {
    const native = mockNative(null);
    renderHook(() => useInAppUpdate());
    await runFirstCheck();
    expect(native.startFlexibleUpdate).not.toHaveBeenCalled();
    expect(mockShowConfirm).not.toHaveBeenCalled();
  });

  it("does not offer a version the user just declined", async () => {
    mockNative(info(), "declined");
    const first = renderHook(() => useInAppUpdate());
    await runFirstCheck();
    first.unmount();

    const native = mockNative(info());
    renderHook(() => useInAppUpdate());
    await runFirstCheck();
    expect(native.startFlexibleUpdate).not.toHaveBeenCalled();
  });

  it("offers a newer version than the one declined", async () => {
    mockNative(info(), "declined");
    const first = renderHook(() => useInAppUpdate());
    await runFirstCheck();
    first.unmount();

    const native = mockNative(info({ availableVersionCode: 193 }));
    renderHook(() => useInAppUpdate());
    await runFirstCheck();
    expect(native.startFlexibleUpdate).toHaveBeenCalledTimes(1);
  });

  it.each(["pending", "downloading", "installing"])(
    "does not offer again an update that is already %s",
    async (installStatus) => {
      const native = mockNative(info({ installStatus }));
      renderHook(() => useInAppUpdate());
      await runFirstCheck();
      expect(native.startFlexibleUpdate).not.toHaveBeenCalled();
    }
  );

  it("asks for the restart when a downloaded update is waiting", async () => {
    const native = mockNative(info({ installStatus: "downloaded" }));
    renderHook(() => useInAppUpdate());
    await runFirstCheck();

    expect(native.startFlexibleUpdate).not.toHaveBeenCalled();
    expect(lastDialog().title).toBe("Update ready");
    lastDialog().onConfirm();
    expect(native.completeUpdate).toHaveBeenCalledTimes(1);
  });

  it("asks for the restart as soon as a download finishes in the open app", async () => {
    mockNative(info({ availability: "none" }));
    renderHook(() => useInAppUpdate());
    await act(async () => {
      DeviceEventEmitter.emit("InAppUpdateStatus", { status: "downloaded" });
    });
    expect(lastDialog().confirmText).toBe("Restart");
  });
});

describe("iOS", () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  // A release old enough to offer, installable on this device.
  const release = (version, over = {}) => ({
    version,
    releasedAt: Date.now() - 2 * DAY_MS,
    minimumOsVersion: "15.1",
    ...over,
  });

  beforeEach(() => {
    Platform.OS = "ios";
    jest.spyOn(Platform, "Version", "get").mockReturnValue("16.4");
  });

  it("offers the App Store page when the store has a newer version", async () => {
    mockStoreVersion = release("7.1.0");
    renderHook(() => useInAppUpdate());
    await runFirstCheck();

    expect(lastDialog().title).toBe("Update available");
    await act(async () => lastDialog().onConfirm());
    expect(mockOpenStore).toHaveBeenCalledTimes(1);
  });

  it("stays quiet when this build is current", async () => {
    mockStoreVersion = release("7.0.1");
    renderHook(() => useInAppUpdate());
    await runFirstCheck();
    expect(mockShowConfirm).not.toHaveBeenCalled();
  });

  it("waits a day after a release, until the store can deliver it", async () => {
    mockStoreVersion = release("7.1.0", { releasedAt: Date.now() - 60 * 60 * 1000 });
    renderHook(() => useInAppUpdate());
    await runFirstCheck();
    expect(mockShowConfirm).not.toHaveBeenCalled();
  });

  it("does not offer a build this iPhone's iOS cannot install", async () => {
    jest.spyOn(Platform, "Version", "get").mockReturnValue("12.5.7");
    mockStoreVersion = release("7.1.0", { minimumOsVersion: "15.1" });
    renderHook(() => useInAppUpdate());
    await runFirstCheck();
    expect(mockShowConfirm).not.toHaveBeenCalled();
  });

  it("remembers a 'not now' for that version", async () => {
    mockStoreVersion = release("7.1.0");
    const first = renderHook(() => useInAppUpdate());
    await runFirstCheck();
    await act(async () => lastDialog().onCancel());
    first.unmount();
    mockShowConfirm.mockClear();

    renderHook(() => useInAppUpdate());
    await runFirstCheck();
    expect(mockShowConfirm).not.toHaveBeenCalled();
  });
});
