/* eslint-env jest */
import { act, renderHook } from "@testing-library/react-native";
import { enqueueDownloads } from "../../ReaderScreen/components/AudioPlayer/utils/downloadTracks";
import usePothiDownloads from "./usePothiDownloads";

let mockState;
const mockDispatch = jest.fn();
// One store, as react-redux gives.
const mockStore = { getState: () => mockState };
jest.mock("react-redux", () => ({
  useSelector: (select) => select(mockState),
  useDispatch: () => mockDispatch,
  useStore: () => mockStore,
}));
jest.mock("@common/hooks/useBaniTitle", () => () => ({
  titleFor: (bani) => `title ${bani.id}`,
}));
jest.mock("@common/reminders/title", () => ({ baniName: (bani) => `ਬਾਣੀ ${bani.id}` }));
// The queueing itself (and the Wi-Fi question) is the helper's, covered by its
// own suite; the real key and status rules are used.
jest.mock("@react-native-community/netinfo", () => ({ fetch: jest.fn() }));
jest.mock("@common/actions", () => ({}));
jest.mock("@common", () => ({ STRINGS: {}, showConfirm: jest.fn() }));
jest.mock("../../ReaderScreen/components/AudioPlayer/utils/downloadTracks", () => ({
  ...jest.requireActual("../../ReaderScreen/components/AudioPlayer/utils/downloadTracks"),
  enqueueDownloads: jest.fn(() => Promise.resolve()),
}));
jest.mock("../../ReaderScreen/components/AudioPlayer/utils/audioDownloader", () => ({
  getLocalTrackPath: (url) => url.split("/").slice(-2).join("/"),
}));

const track = (artist, file) => ({ id: file, audioUrl: `https://cdn/${artist}/${file}` });
const ENTRIES = [
  { baniId: 2, track: track("a", "japji.m4a") },
  { baniId: 9, track: null },
  { baniId: 4, track: track("a", "jaap.m4a") },
];
const BANIS = [{ id: 2 }, { id: 9 }, { id: 4 }];

const queuedKeys = (call = -1) =>
  enqueueDownloads.mock.calls.at(call)[0].items.map(({ trackKey }) => trackKey);

const mount = (props) =>
  renderHook((p) => usePothiDownloads(p), {
    initialProps: { entries: ENTRIES, banis: BANIS, streaming: false, ...props },
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockState = {
    autoDownloadOnStream: true,
    downloadWifiOnly: false,
    downloadQueue: {},
    downloadRegistry: {},
  };
});

describe("the pothi's downloads", () => {
  it("is every bani's chosen recording, named as its own player names it", () => {
    const { result } = mount();
    expect(result.current).toEqual([
      {
        track: ENTRIES[0].track,
        trackKey: "a/japji.m4a",
        baniTitle: "title 2",
        baniNameUni: "ਬਾਣੀ 2",
        baniId: "2",
      },
      expect.objectContaining({ trackKey: "a/jaap.m4a", baniId: "4" }),
    ]);
  });

  it("leaves a bani out until its record has loaded", () => {
    const { result } = mount({ banis: [null, null, { id: 4 }] });
    expect(result.current.map(({ trackKey }) => trackKey)).toEqual(["a/jaap.m4a"]);
  });
});

describe("auto-download on stream", () => {
  it("queues every bani not yet on the phone once the audio plays", () => {
    mockState.downloadRegistry = { "a/japji.m4a": {} };
    const { rerender } = mount();
    expect(enqueueDownloads).not.toHaveBeenCalled();

    rerender({ entries: ENTRIES, banis: BANIS, streaming: true });
    expect(enqueueDownloads).toHaveBeenCalledTimes(1);
    expect(queuedKeys()).toEqual(["a/jaap.m4a"]);
    expect(enqueueDownloads.mock.calls[0][0].downloadWifiOnly).toBe(false);
  });

  it("leaves a download already in the queue alone", () => {
    mockState.downloadQueue = { "a/japji.m4a": { status: "downloading" } };
    mount({ streaming: true });
    expect(queuedKeys()).toEqual(["a/jaap.m4a"]);
  });

  it("downloads nothing with the setting off", () => {
    mockState.autoDownloadOnStream = false;
    mount({ streaming: true });
    expect(enqueueDownloads).not.toHaveBeenCalled();
  });

  it("does not start a stopped download again as the list is rebuilt", () => {
    const { rerender } = mount({ streaming: true });
    expect(enqueueDownloads).toHaveBeenCalledTimes(1);
    // A download finishing rebuilds the entries; the recordings are the same.
    rerender({ entries: ENTRIES.map((e) => ({ ...e })), banis: BANIS, streaming: true });
    expect(enqueueDownloads).toHaveBeenCalledTimes(1);
  });

  it("downloads a newly chosen Sevadar", () => {
    const { rerender } = mount({ streaming: true });
    mockState.downloadQueue = { "a/japji.m4a": { status: "queued" } };
    const changed = [ENTRIES[0], ENTRIES[1], { baniId: 4, track: track("b", "jaap.m4a") }];
    rerender({ entries: changed, banis: BANIS, streaming: true });
    expect(enqueueDownloads).toHaveBeenCalledTimes(2);
    expect(queuedKeys()).toEqual(["b/jaap.m4a"]);
  });

  it("drops a request still waiting on the network when the pothi closes", () => {
    const { unmount } = mount({ streaming: true });
    const { isCancelled } = enqueueDownloads.mock.calls[0][0];
    expect(isCancelled()).toBe(false);
    act(() => unmount());
    expect(isCancelled()).toBe(true);
  });
});
