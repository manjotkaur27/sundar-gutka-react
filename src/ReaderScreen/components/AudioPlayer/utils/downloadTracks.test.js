/* eslint-env jest */
import NetInfo from "@react-native-community/netinfo";
import { showConfirm } from "@common";
import {
  combinedDownloadStatus,
  downloadStatusOf,
  enqueueDownloads,
  keyedDownloads,
} from "./downloadTracks";

jest.mock("@react-native-community/netinfo", () => ({ fetch: jest.fn() }));
jest.mock("@common/actions", () => ({
  enqueueDownload: (payload) => ({ type: "ENQUEUE_DOWNLOAD", payload }),
  toggleDownloadWifiOnly: (value) => ({ type: "TOGGLE_WIFI_ONLY", value }),
}));
jest.mock("@common", () => ({
  STRINGS: {
    WIFI_ONLY_ALERT_TITLE: "Wi-Fi only",
    WIFI_ONLY_ALERT_BODY: "Use mobile data?",
    WIFI_ONLY_USE_MOBILE_DATA: "Use mobile data",
    cancel: "Cancel",
  },
  showConfirm: jest.fn(),
}));
jest.mock("./audioDownloader", () => ({
  getLocalTrackPath: (url) => url.split("/").slice(-2).join("/"),
}));

const track = (artist, file) => ({
  audioUrl: `https://cdn/${artist}/${file}`,
  remoteUrl: `https://cdn/${artist}/${file}`,
  displayName: `Bhai ${artist}`,
  trackSizeMB: 4,
});
const item = (artist, file, baniId) => ({
  track: track(artist, file),
  baniTitle: `bani ${baniId}`,
  baniNameUni: `ਬਾਣੀ ${baniId}`,
  baniId: String(baniId),
});

beforeEach(() => jest.clearAllMocks());

describe("keyedDownloads", () => {
  it("keys each recording by its file, once, and skips banis with no recording", () => {
    const list = keyedDownloads([
      item("a", "japji.m4a", 2),
      null,
      { track: null },
      item("a", "japji.m4a", 2),
      item("b", "jaap.m4a", 4),
    ]);
    expect(list.map((d) => [d.trackKey, d.baniId])).toEqual([
      ["a/japji.m4a", "2"],
      ["b/jaap.m4a", "4"],
    ]);
  });

  it("is empty with nothing to download", () => {
    expect(keyedDownloads(undefined)).toEqual([]);
  });
});

describe("downloadStatusOf", () => {
  it("is the queue's status, else done when registered, else not started", () => {
    const queue = { "a/x.m4a": { status: "downloading" } };
    const registry = { "a/y.m4a": {} };
    expect(downloadStatusOf("a/x.m4a", queue, registry)).toBe("downloading");
    expect(downloadStatusOf("a/y.m4a", queue, registry)).toBe("completed");
    expect(downloadStatusOf("a/z.m4a", queue, registry)).toBe("idle");
  });
});

describe("combinedDownloadStatus", () => {
  it("shows a download under way before anything else", () => {
    expect(combinedDownloadStatus(["completed", "idle", "failed", "downloading"])).toBe(
      "downloading"
    );
    expect(combinedDownloadStatus(["completed", "idle", "queued"])).toBe("queued");
  });

  it("shows what needs the user before what is not started", () => {
    expect(combinedDownloadStatus(["idle", "paused_wifi_only"])).toBe("paused_wifi_only");
    expect(combinedDownloadStatus(["idle", "failed"])).toBe("failed");
  });

  it("is done only when every one is", () => {
    expect(combinedDownloadStatus(["completed", "idle"])).toBe("idle");
    expect(combinedDownloadStatus(["completed", "completed"])).toBe("completed");
  });

  it("is a single download's own status", () => {
    ["idle", "queued", "downloading", "failed", "completed"].forEach((status) =>
      expect(combinedDownloadStatus([status])).toBe(status)
    );
  });
});

describe("enqueueDownloads", () => {
  const items = keyedDownloads([item("a", "japji.m4a", 2), item("b", "jaap.m4a", 4)]);
  const queued = (dispatch) =>
    dispatch.mock.calls.filter(([a]) => a.type === "ENQUEUE_DOWNLOAD").map(([a]) => a.payload);

  it("queues every recording, named for Manage Downloads, and says so once", async () => {
    const dispatch = jest.fn();
    const onQueued = jest.fn();
    await enqueueDownloads({ dispatch, items, downloadWifiOnly: false, onQueued });
    expect(queued(dispatch)).toEqual([
      {
        trackKey: "a/japji.m4a",
        audioUrl: "https://cdn/a/japji.m4a",
        displayName: "Bhai a",
        baniTitle: "bani 2",
        baniNameUni: "ਬਾਣੀ 2",
        baniId: "2",
        sizeMB: 4,
      },
      expect.objectContaining({ trackKey: "b/jaap.m4a", baniId: "4" }),
    ]);
    expect(onQueued).toHaveBeenCalledTimes(1);
    expect(NetInfo.fetch).not.toHaveBeenCalled();
  });

  it("queues them on Wi-Fi with Wi-Fi only on", async () => {
    NetInfo.fetch.mockResolvedValue({ type: "wifi" });
    const dispatch = jest.fn();
    await enqueueDownloads({ dispatch, items, downloadWifiOnly: true });
    expect(queued(dispatch)).toHaveLength(2);
    expect(showConfirm).not.toHaveBeenCalled();
  });

  it("asks once before using mobile data, and saying yes turns Wi-Fi only off", async () => {
    NetInfo.fetch.mockResolvedValue({ type: "cellular" });
    const dispatch = jest.fn();
    await enqueueDownloads({ dispatch, items, downloadWifiOnly: true });
    expect(showConfirm).toHaveBeenCalledTimes(1);
    expect(queued(dispatch)).toHaveLength(0);

    showConfirm.mock.calls[0][0].onConfirm();
    expect(dispatch).toHaveBeenCalledWith({ type: "TOGGLE_WIFI_ONLY", value: false });
    expect(queued(dispatch)).toHaveLength(2);
  });

  it("drops the request when its screen has gone", async () => {
    NetInfo.fetch.mockResolvedValue({ type: "wifi" });
    const dispatch = jest.fn();
    await enqueueDownloads({ dispatch, items, downloadWifiOnly: true, isCancelled: () => true });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("does nothing with nothing to download", async () => {
    const dispatch = jest.fn();
    const onQueued = jest.fn();
    await enqueueDownloads({ dispatch, items: [], downloadWifiOnly: false, onQueued });
    expect(dispatch).not.toHaveBeenCalled();
    expect(onQueued).not.toHaveBeenCalled();
  });
});
