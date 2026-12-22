/* eslint-env jest */
import TrackPlayer from "react-native-track-player";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { handlePlayerError } from "@common/TrackPlayerUtils";
import {
  clearQueuedPothi,
  openPothiReader,
  queuedPothiSnapshot,
  setQueuedPothi,
} from "./queuedPothi";
import usePothiQueueKeeper, { keepQueueInStep } from "./usePothiQueueKeeper";

jest.mock("react-native-track-player", () => ({
  __esModule: true,
  default: {
    add: jest.fn(() => Promise.resolve()),
    remove: jest.fn(() => Promise.resolve()),
    removeUpcomingTracks: jest.fn(() => Promise.resolve()),
    reset: jest.fn(() => Promise.resolve()),
    load: jest.fn(() => Promise.resolve()),
    getQueue: jest.fn(() => Promise.resolve([])),
    getActiveTrackIndex: jest.fn(() => Promise.resolve(undefined)),
  },
}));
let mockState;
jest.mock("react-redux", () => ({
  useSelector: (select) => select(mockState),
}));
let mockInitialized = true;
jest.mock("@common/TrackPlayerUtils", () => ({
  getTrackPlayerState: () => ({ isInitialized: mockInitialized }),
  handlePlayerError: jest.fn(),
}));
jest.mock("@common/localAudioSwap", () => ({
  replaceActiveTrack: jest.fn(() => Promise.resolve()),
}));
jest.mock("../../ReaderScreen/components/AudioPlayer/utils/urlHelper", () => ({
  ...jest.requireActual("../../ReaderScreen/components/AudioPlayer/utils/urlHelper"),
  formatUrlForTrackPlayer: (url) => url,
}));
jest.mock("react-native-fs", () => ({
  exists: jest.fn(() => Promise.resolve(true)),
}));
// Every bani has a recording but bani 9.
jest.mock("./pothiPlaylist", () => ({
  ...jest.requireActual("./pothiPlaylist"),
  buildPothiPlaylist: ({ baniIds }) =>
    baniIds.map((baniId) => ({
      baniId,
      track:
        baniId === 9
          ? null
          : {
              id: `t${baniId}`,
              displayName: "Reciter",
              audioUrl: `https://cdn/t${baniId}.m4a`,
              trackLengthSec: 300,
              localPath: null,
            },
    })),
}));

const entry = (baniId) => ({
  baniId,
  track:
    baniId === 9
      ? null
      : { id: `t${baniId}`, audioUrl: `https://cdn/t${baniId}.m4a`, localPath: null },
});
const queued = (ids, pothiId = "p1") =>
  ids.map((id) => ({
    id,
    pothiId,
    url: id.endsWith(":ting") ? { uri: "ting" } : `https://cdn/${id.split(":")[1]}.m4a`,
  }));
const idsOf = (tracks) => tracks.map((t) => t.id);
const step = (list) =>
  keepQueueInStep({ pothiId: "p1", albumTitle: "My pothi", list, titleFor: () => "Bani" });
const folderOf = (baniIds) => ({ id: "p1", items: baniIds.map((baaniId) => ({ baaniId })) });
const BANI_LIST = [2, 4, 7, 9].map((id) => ({ id, gurmukhiUni: `Bani ${id}` }));
const stateWith = (baniIds) => ({
  pothis: { folders: [folderOf(baniIds)] },
  baniList: BANI_LIST,
  audioCatalog: {},
  audioManifest: {},
  downloadRegistry: {},
  defaultAudio: {},
  baniLength: "medium",
});

beforeEach(() => {
  jest.clearAllMocks();
  mockInitialized = true;
  clearQueuedPothi("p1");
});

describe("keepQueueInStep", () => {
  it("queues a bani added to the pothi, the one playing playing on", async () => {
    TrackPlayer.getQueue.mockResolvedValueOnce(queued(["2:t2", "4:t4"]));
    TrackPlayer.getActiveTrackIndex.mockResolvedValueOnce(0);
    await step([entry(2), entry(4), entry(9)]);
    expect(TrackPlayer.removeUpcomingTracks).toHaveBeenCalled();
    expect(idsOf(TrackPlayer.add.mock.calls[0][0])).toEqual(["4:t4", "9:ting"]);
    expect(TrackPlayer.reset).not.toHaveBeenCalled();
    expect(TrackPlayer.load).not.toHaveBeenCalled();
  });

  it("leaves a queue already in step alone", async () => {
    TrackPlayer.getQueue.mockResolvedValueOnce(queued(["2:t2", "9:ting"]));
    TrackPlayer.getActiveTrackIndex.mockResolvedValueOnce(1);
    await step([entry(2), entry(9)]);
    expect(TrackPlayer.add).not.toHaveBeenCalled();
    expect(TrackPlayer.remove).not.toHaveBeenCalled();
  });

  it("stops the audio when the bani playing was taken out of the pothi", async () => {
    setQueuedPothi("p1", "My pothi");
    TrackPlayer.getQueue.mockResolvedValueOnce(queued(["2:t2", "4:t4"]));
    TrackPlayer.getActiveTrackIndex.mockResolvedValueOnce(1);
    await step([entry(2)]);
    expect(TrackPlayer.reset).toHaveBeenCalled();
    expect(queuedPothiSnapshot().pothiId).toBeNull();
  });

  it("lets go of the pothi once the player holds other audio", async () => {
    setQueuedPothi("p1", "My pothi");
    TrackPlayer.getQueue.mockResolvedValueOnce(queued(["2:t2"], "p2"));
    TrackPlayer.getActiveTrackIndex.mockResolvedValueOnce(0);
    await step([entry(2), entry(4)]);
    expect(TrackPlayer.add).not.toHaveBeenCalled();
    expect(TrackPlayer.reset).not.toHaveBeenCalled();
    expect(queuedPothiSnapshot().pothiId).toBeNull();
  });

  it("does nothing before the player is set up, and reports a player failure", async () => {
    mockInitialized = false;
    await step([entry(2)]);
    expect(TrackPlayer.getQueue).not.toHaveBeenCalled();
    mockInitialized = true;
    TrackPlayer.getQueue.mockRejectedValueOnce(new Error("gone"));
    await step([entry(2)]);
    expect(handlePlayerError).toHaveBeenCalledWith("updating pothi playback", expect.any(Error));
  });
});

describe("usePothiQueueKeeper", () => {
  it("puts a bani added on the pothi's screen into the queue at once", async () => {
    mockState = stateWith([2, 4]);
    setQueuedPothi("p1", "My pothi");
    TrackPlayer.getQueue.mockResolvedValue(queued(["2:t2", "4:t4"]));
    TrackPlayer.getActiveTrackIndex.mockResolvedValue(0);
    const { rerender } = renderHook(() => usePothiQueueKeeper());
    await waitFor(() => expect(TrackPlayer.getQueue).toHaveBeenCalledTimes(1));
    expect(TrackPlayer.add).not.toHaveBeenCalled();

    mockState = stateWith([2, 4, 9]);
    await act(async () => {
      rerender();
    });
    await waitFor(() => expect(TrackPlayer.add).toHaveBeenCalled());
    expect(idsOf(TrackPlayer.add.mock.calls[0][0])).toEqual(["4:t4", "9:ting"]);
    TrackPlayer.getQueue.mockReset();
    TrackPlayer.getActiveTrackIndex.mockReset();
  });

  it("leaves the queue to the Reader while one is open on the pothi", async () => {
    mockState = stateWith([2, 4, 9]);
    setQueuedPothi("p1", "My pothi");
    const close = openPothiReader("p1");
    const { unmount } = renderHook(() => usePothiQueueKeeper());
    await act(async () => {});
    expect(TrackPlayer.getQueue).not.toHaveBeenCalled();
    unmount();
    close();
  });

  it("does nothing with no pothi's audio queued", async () => {
    mockState = stateWith([2, 4, 9]);
    renderHook(() => usePothiQueueKeeper());
    await act(async () => {});
    expect(TrackPlayer.getQueue).not.toHaveBeenCalled();
  });
});
