/* eslint-env jest */
import { createDownloadTask } from "@kesha-antonov/react-native-background-downloader";
import NetInfo from "@react-native-community/netinfo";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { ensureArtistDirectory } from "../../ReaderScreen/components/AudioPlayer/utils/audioDownloader";
import useGlobalDownloadManager from "./globalDownloadManager";

let mockState;
const mockDispatch = jest.fn();
jest.mock("react-redux", () => ({
  useSelector: (select) => select(mockState),
  useDispatch: () => mockDispatch,
}));
const mockTask = () => {
  const task = { start: jest.fn(), stop: jest.fn(() => Promise.resolve()) };
  ["begin", "progress", "done", "error"].forEach((event) => {
    task[event] = jest.fn(() => task);
  });
  return task;
};
jest.mock("@kesha-antonov/react-native-background-downloader", () => ({
  createDownloadTask: jest.fn(() => mockTask()),
  getExistingDownloadTasks: jest.fn(() => Promise.resolve([])),
  completeHandler: jest.fn(),
  setConfig: jest.fn(),
}));
jest.mock("@react-native-community/netinfo", () => ({
  fetch: jest.fn(),
  addEventListener: jest.fn(() => () => {}),
}));
jest.mock("react-native-fs", () => ({
  exists: jest.fn(() => Promise.resolve(false)),
  stat: jest.fn(),
  unlink: jest.fn(() => Promise.resolve()),
  readDir: jest.fn(() => Promise.resolve([])),
  getFSInfo: jest.fn(() => Promise.resolve({ freeSpace: 1e12 })),
}));
jest.mock("@common", () => ({
  logNetworkError: jest.fn(),
  logMessage: jest.fn(),
  trackTrackDownload: jest.fn(),
  showSuccessToast: jest.fn(),
  requestNotificationPermission: jest.fn(() => Promise.resolve(true)),
  STRINGS: {},
}));
jest.mock("../../ReaderScreen/components/AudioPlayer/utils/audioDownloader", () => ({
  AUDIO_DIRECTORY_PATH: "/audio",
  downloadLyricsOnly: jest.fn(() => Promise.resolve()),
  ensureArtistDirectory: jest.fn(() => Promise.resolve()),
}));
jest.mock("../actions", () => ({
  updateDownloadStatus: (trackKey, status) => ({ type: "status", trackKey, status }),
  updateDownloadProgress: () => ({ type: "progress" }),
  removeDownloadQueueEntry: (trackKey) => ({ type: "remove", trackKey }),
  requeuePausedDownloads: (statuses) => ({ type: "requeue", statuses }),
  addDownloadEntry: () => ({ type: "add" }),
  enqueueDownload: () => ({ type: "enqueue" }),
}));

const KEY = "artist/japji.m4a";
const entry = (status) => ({
  trackKey: KEY,
  audioUrl: `https://cdn/${KEY}`,
  displayName: "Artist",
  status,
});
const statusesSent = (status) =>
  mockDispatch.mock.calls.filter(([a]) => a.type === "status" && a.status === status);

// Starts a download with Wi-Fi only off, on the network given.
const startDownload = async (type) => {
  NetInfo.fetch.mockResolvedValue({ isConnected: true, type });
  mockState = {
    downloadQueue: { [KEY]: entry("queued") },
    downloadWifiOnly: false,
    downloadRegistry: {},
  };
  const hook = renderHook(() => useGlobalDownloadManager());
  await waitFor(() => expect(createDownloadTask).toHaveBeenCalledTimes(1));
  mockState = { ...mockState, downloadQueue: { [KEY]: entry("downloading") } };
  hook.rerender();
  return { ...hook, task: createDownloadTask.mock.results[0].value };
};

const turnWifiOnlyOn = (hook) => {
  mockState = { ...mockState, downloadWifiOnly: true };
  act(() => hook.rerender());
};

describe("useGlobalDownloadManager and Wi-Fi only", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // The engine's network and permission deadlines would outlive the suite.
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it("stops a download running on mobile data when Wi-Fi only is turned on", async () => {
    const hook = await startDownload("cellular");
    turnWifiOnlyOn(hook);
    expect(hook.task.stop).toHaveBeenCalled();
    expect(statusesSent("paused_wifi_only")).toHaveLength(1);
    hook.unmount();
  });

  it("leaves a download on Wi-Fi running when Wi-Fi only is turned on", async () => {
    const hook = await startDownload("wifi");
    turnWifiOnlyOn(hook);
    expect(hook.task.stop).not.toHaveBeenCalled();
    expect(statusesSent("paused_wifi_only")).toHaveLength(0);
    hook.unmount();
  });

  it("does not start a download that Wi-Fi only was turned on for mid-start", async () => {
    let finishSetup;
    ensureArtistDirectory.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishSetup = resolve;
        })
    );
    NetInfo.fetch.mockResolvedValue({ isConnected: true, type: "cellular" });
    mockState = {
      downloadQueue: { [KEY]: entry("queued") },
      downloadWifiOnly: false,
      downloadRegistry: {},
    };
    const hook = renderHook(() => useGlobalDownloadManager());
    await waitFor(() => expect(finishSetup).toBeDefined());

    turnWifiOnlyOn(hook);
    await act(async () => finishSetup());
    expect(createDownloadTask).not.toHaveBeenCalled();
    expect(statusesSent("downloading")).toHaveLength(0);
    expect(statusesSent("paused_wifi_only").length).toBeGreaterThan(0);
    hook.unmount();
  });
});
