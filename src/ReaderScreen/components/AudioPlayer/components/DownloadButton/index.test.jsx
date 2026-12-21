/* eslint-env jest */
import React from "react";
import { Pressable } from "react-native";
import { unlink } from "react-native-fs";

import NetInfo from "@react-native-community/netinfo";
import { act, render } from "@testing-library/react-native";

import { downloadControls } from "@common/services/globalDownloadManager";

import { showConfirm, showInfoToast } from "@common";

import DownloadButton from "./index";

let mockState;
const mockDispatch = jest.fn();
jest.mock("react-redux", () => ({
  useSelector: (select) => select(mockState),
  useDispatch: () => mockDispatch,
}));
jest.mock("react-native-fs", () => ({ unlink: jest.fn(() => Promise.resolve()) }));
jest.mock("@react-native-community/netinfo", () => ({ fetch: jest.fn() }));
jest.mock("@rneui/themed", () => {
  const { View } = require("react-native");
  return { Icon: ({ name }) => <View testID={`icon-${name}`} /> };
});
jest.mock("@common/actions", () => ({
  enqueueDownload: (payload) => ({ type: "ENQUEUE_DOWNLOAD", payload }),
  retryDownload: (trackKey) => ({ type: "RETRY_DOWNLOAD", trackKey }),
  removeDownloadQueueEntry: (trackKey) => ({ type: "REMOVE_QUEUE_ENTRY", trackKey }),
  removeDownloadEntries: (keys) => ({ type: "REMOVE_DOWNLOAD_ENTRIES", keys }),
  toggleDownloadWifiOnly: (value) => ({ type: "TOGGLE_WIFI_ONLY", value }),
}));
jest.mock("@common/components/ui", () => {
  const { View } = require("react-native");
  return { Spinner: () => <View testID="spinner" /> };
});
jest.mock("@common/icons", () => {
  const { View } = require("react-native");
  return { DownloadIcon: () => <View testID="icon-download" /> };
});
jest.mock("@common/services/globalDownloadManager", () => ({
  downloadControls: { cancel: jest.fn() },
}));
jest.mock("@common", () => ({
  STRINGS: {
    DOWNLOAD_STARTED: "Download started",
    CANCEL_DOWNLOAD_TITLE: "Stop download?",
    CANCEL_DOWNLOAD_BODY: "Stop downloading the audio by {title}?",
    POTHI_CANCEL_DOWNLOAD_BODY: "Stop downloading the audio for {title}?",
    REMOVE_DOWNLOAD_TITLE: "Remove offline audio?",
    REMOVE_DOWNLOAD_BODY: "Remove the saved audio by {title}?",
    POTHI_REMOVE_DOWNLOAD_BODY: "Remove the saved audio of every bani in {title}?",
    NOT_ENOUGH_STORAGE_TITLE: "Not enough storage",
  },
  showConfirm: jest.fn(),
  showInfoToast: jest.fn(),
  navigate: jest.fn(),
}));
jest.mock("../../useAudioTheme", () => ({
  useAudioTheme: () => ({ theme: { c: { textBrand: "#123", error: "#f00" } } }),
}));
jest.mock("../../utils/audioDownloader", () => ({
  AUDIO_DIRECTORY_PATH: "/audio",
  getLocalTrackPath: (url) => url.split("/").slice(-2).join("/"),
}));

const track = (artist, file) => ({
  audioUrl: `https://cdn/${artist}/${file}`,
  displayName: `Bhai ${artist}`,
});
const ITEMS = [
  { track: track("a", "japji.m4a"), baniTitle: "japji", baniNameUni: "ਜਪੁਜੀ", baniId: "2" },
  { track: track("a", "jaap.m4a"), baniTitle: "jaap", baniNameUni: "ਜਾਪੁ", baniId: "4" },
  { track: track("b", "rehras.m4a"), baniTitle: "rehras", baniNameUni: "ਰਹਰਾਸਿ", baniId: "21" },
];

const actionsOf = (type) => mockDispatch.mock.calls.map(([a]) => a).filter((a) => a.type === type);
const press = async (screen) => {
  await act(async () => {
    screen.UNSAFE_getByType(Pressable).props.onPress();
  });
};
const confirmed = async () => {
  await act(async () => {
    await showConfirm.mock.calls.at(-1)[0].onConfirm();
  });
};
const mountPothi = () => render(<DownloadButton items={ITEMS} title="My pothi" />);

beforeEach(() => {
  jest.clearAllMocks();
  mockState = { downloadQueue: {}, downloadRegistry: {}, downloadWifiOnly: false };
});

describe("one button for a pothi's audio", () => {
  it("downloads every bani not yet on the phone, with one toast", async () => {
    mockState.downloadRegistry = { "a/japji.m4a": {} };
    const screen = mountPothi();
    expect(screen.getByTestId("icon-download")).toBeTruthy();
    await press(screen);
    expect(
      actionsOf("ENQUEUE_DOWNLOAD").map((a) => [a.payload.trackKey, a.payload.baniId])
    ).toEqual([
      ["a/jaap.m4a", "4"],
      ["b/rehras.m4a", "21"],
    ]);
    expect(showInfoToast).toHaveBeenCalledTimes(1);
  });

  it("asks once before using mobile data for all of them", async () => {
    mockState.downloadWifiOnly = true;
    NetInfo.fetch.mockResolvedValue({ type: "cellular" });
    const screen = mountPothi();
    await press(screen);
    expect(showConfirm).toHaveBeenCalledTimes(1);
    expect(actionsOf("ENQUEUE_DOWNLOAD")).toHaveLength(0);
    await confirmed();
    expect(actionsOf("TOGGLE_WIFI_ONLY")).toEqual([{ type: "TOGGLE_WIFI_ONLY", value: false }]);
    expect(actionsOf("ENQUEUE_DOWNLOAD")).toHaveLength(3);
  });

  it("shows the downloads under way, and stopping stops only those", async () => {
    mockState.downloadQueue = {
      "a/japji.m4a": { status: "downloading" },
      "a/jaap.m4a": { status: "queued" },
    };
    mockState.downloadRegistry = { "b/rehras.m4a": {} };
    const screen = mountPothi();
    expect(screen.getByTestId("spinner")).toBeTruthy();
    await press(screen);
    expect(showConfirm.mock.calls[0][0].message).toBe("Stop downloading the audio for My pothi?");
    await confirmed();
    expect(downloadControls.cancel.mock.calls.map(([key]) => key)).toEqual([
      "a/japji.m4a",
      "a/jaap.m4a",
    ]);
  });

  it("shows done once every bani is downloaded, and removing removes them all", async () => {
    mockState.downloadRegistry = { "a/japji.m4a": {}, "a/jaap.m4a": {}, "b/rehras.m4a": {} };
    const screen = mountPothi();
    expect(screen.getByTestId("icon-offline-pin")).toBeTruthy();
    await press(screen);
    expect(showConfirm.mock.calls[0][0].message).toBe(
      "Remove the saved audio of every bani in My pothi?"
    );
    await confirmed();
    expect(unlink).toHaveBeenCalledWith("/audio/b/rehras.m4a");
    expect(unlink).toHaveBeenCalledWith("/audio/b/rehras.json");
    expect(actionsOf("REMOVE_DOWNLOAD_ENTRIES")).toEqual([
      { type: "REMOVE_DOWNLOAD_ENTRIES", keys: ["a/japji.m4a", "a/jaap.m4a", "b/rehras.m4a"] },
    ]);
    expect(actionsOf("REMOVE_QUEUE_ENTRY")).toHaveLength(3);
  });

  it("tries a failed download again, with any not started", async () => {
    mockState.downloadQueue = { "a/japji.m4a": { status: "failed" } };
    mockState.downloadRegistry = { "a/jaap.m4a": {} };
    const screen = mountPothi();
    expect(screen.getByTestId("icon-error-outline")).toBeTruthy();
    await press(screen);
    expect(actionsOf("RETRY_DOWNLOAD")).toEqual([
      { type: "RETRY_DOWNLOAD", trackKey: "a/japji.m4a" },
    ]);
    expect(actionsOf("ENQUEUE_DOWNLOAD").map((a) => a.payload.trackKey)).toEqual([
      "b/rehras.m4a",
    ]);
  });

  it("says the phone is full instead of retrying into it", async () => {
    mockState.downloadQueue = {
      "a/japji.m4a": { status: "failed", errorMessage: "NOT_ENOUGH_STORAGE" },
    };
    const screen = mountPothi();
    await press(screen);
    expect(showConfirm.mock.calls[0][0].title).toBe("Not enough storage");
    expect(actionsOf("RETRY_DOWNLOAD")).toHaveLength(0);
  });

  it("shows nothing for a pothi without audio", () => {
    expect(render(<DownloadButton items={[]} title="My pothi" />).toJSON()).toBeNull();
  });
});

describe("one recording", () => {
  it("downloads just that recording", async () => {
    const screen = render(<DownloadButton track={ITEMS[0].track} baniTitle="japji" baniId="2" />);
    await press(screen);
    expect(actionsOf("ENQUEUE_DOWNLOAD").map((a) => a.payload)).toEqual([
      {
        trackKey: "a/japji.m4a",
        audioUrl: "https://cdn/a/japji.m4a",
        displayName: "Bhai a",
        baniTitle: "japji",
        baniNameUni: "japji",
        baniId: "2",
        sizeMB: undefined,
      },
    ]);
  });

  it("names its Sevadar when stopping", async () => {
    mockState.downloadQueue = { "a/japji.m4a": { status: "downloading" } };
    const screen = render(<DownloadButton track={ITEMS[0].track} />);
    await press(screen);
    expect(showConfirm.mock.calls[0][0].message).toBe("Stop downloading the audio by Bhai a?");
  });

  it("shows nothing without a recording", () => {
    expect(render(<DownloadButton track={null} />).toJSON()).toBeNull();
  });
});
