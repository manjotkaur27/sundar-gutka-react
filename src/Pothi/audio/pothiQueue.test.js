/* eslint-env jest */
import { Image } from "react-native";
import { exists } from "react-native-fs";
import TrackPlayer from "react-native-track-player";
import { replaceActiveTrack } from "@common/localAudioSwap";
import {
  applyPothiChanges,
  readPothiQueue,
  runQueueOp,
  sameSlots,
  slotOf,
  slotOfQueued,
  toPlayerTrack,
} from "./pothiQueue";

jest.mock("react-native-track-player", () => ({
  __esModule: true,
  default: {
    add: jest.fn(() => Promise.resolve()),
    remove: jest.fn(() => Promise.resolve()),
    removeUpcomingTracks: jest.fn(() => Promise.resolve()),
    load: jest.fn(() => Promise.resolve()),
    getQueue: jest.fn(() => Promise.resolve([])),
    getActiveTrackIndex: jest.fn(() => Promise.resolve(undefined)),
  },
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

const track = (id, extra = {}) => ({
  id,
  displayName: `Reciter ${id}`,
  audioUrl: `https://cdn/${id}.m4a`,
  trackLengthSec: 300,
  localPath: null,
  ...extra,
});
// The bundled ting, as the player gives a `require()`d file back.
const TING_URL = { uri: "assets_sounds_pothi_no_audio_ting" };
const queued = (id, pothiId = "p1") => ({
  id,
  pothiId,
  url: id.endsWith(":ting") ? TING_URL : `https://cdn/${id}.m4a`,
});
const OPTIONS = { pothiId: "p1", albumTitle: "My pothi", titleFor: (baniId) => `Bani ${baniId}` };
const trackFor = (entry) => toPlayerTrack(entry, OPTIONS);
const idsOf = (tracks) => tracks.map((t) => t.id);

beforeEach(() => jest.clearAllMocks());

describe("runQueueOp", () => {
  it("runs each change after the one before has finished, even one that failed", async () => {
    const order = [];
    let finishFirst;
    const first = runQueueOp(() =>
      new Promise((resolve) => {
        finishFirst = resolve;
      }).then(() => order.push("first"))
    );
    const failing = runQueueOp(() => {
      order.push("failing");
      throw new Error("no player");
    });
    const last = runQueueOp(() => {
      order.push("last");
      return "done";
    });
    await Promise.resolve();
    expect(order).toEqual([]);
    finishFirst();
    await first;
    await expect(failing).rejects.toThrow("no player");
    await expect(last).resolves.toBe("done");
    expect(order).toEqual(["first", "failing", "last"]);
  });
});

describe("slots", () => {
  it("reads a queued ting, a stream and a downloaded file back as the entries they were", () => {
    expect(slotOfQueued(queued("9:ting"))).toEqual({ baniId: "9", trackId: null, local: false });
    expect(slotOfQueued(queued("2:a"))).toEqual({ baniId: "2", trackId: "a", local: false });
    expect(slotOfQueued({ id: "2:a", url: "file:///audio/a.m4a" })).toEqual({
      baniId: "2",
      trackId: "a",
      local: true,
    });
    const entries = [
      { baniId: 2, track: track("a") },
      { baniId: 9, track: null },
    ];
    expect(sameSlots(entries, [queued("2:a"), queued("9:ting")].map(slotOfQueued))).toBe(true);
    expect(sameSlots(entries, [queued("2:a")].map(slotOfQueued))).toBe(false);
    expect(slotOf(entries[1])).toEqual({ baniId: "9", trackId: null, local: false });
  });
});

describe("toPlayerTrack", () => {
  it("gives a bani without audio its ting, under the pothi", async () => {
    const item = await trackFor({ baniId: 9, track: null });
    expect(item).toMatchObject({
      id: "9:ting",
      pothiId: "p1",
      title: "Bani 9",
      album: "My pothi",
      duration: 6.5,
    });
    expect(item.url).toBeDefined();
  });

  it("plays a recording from its file when the file is there, else streams it", async () => {
    const downloaded = track("a", { localPath: "/data/a.m4a", artistID: 5 });
    expect(await trackFor({ baniId: 2, track: downloaded })).toMatchObject({
      id: "2:a",
      pothiId: "p1",
      url: "/data/a.m4a",
      artist: "Reciter a",
      artistId: 5,
      duration: 300,
      contentType: "audio/mp4",
    });
    exists.mockResolvedValueOnce(false);
    expect((await trackFor({ baniId: 2, track: downloaded })).url).toBe("https://cdn/a.m4a");
  });
});

describe("readPothiQueue", () => {
  it("reads the queue when it is this pothi's", async () => {
    TrackPlayer.getQueue.mockResolvedValueOnce([queued("2:a"), queued("9:ting")]);
    TrackPlayer.getActiveTrackIndex.mockResolvedValueOnce(1);
    expect(await readPothiQueue("p1")).toEqual({
      slots: [
        { baniId: "2", trackId: "a", local: false },
        { baniId: "9", trackId: null, local: false },
      ],
      active: 1,
    });
  });

  it("is null for another pothi's queue, a bani's own, or none", async () => {
    TrackPlayer.getQueue.mockResolvedValueOnce([queued("2:a", "p2")]);
    TrackPlayer.getActiveTrackIndex.mockResolvedValueOnce(0);
    expect(await readPothiQueue("p1")).toBeNull();
    TrackPlayer.getQueue.mockResolvedValueOnce([{ id: "2", url: "https://cdn/2.m4a" }]);
    TrackPlayer.getActiveTrackIndex.mockResolvedValueOnce(0);
    expect(await readPothiQueue("p1")).toBeNull();
    TrackPlayer.getQueue.mockResolvedValueOnce([]);
    expect(await readPothiQueue("p1")).toBeNull();
  });
});

describe("applyPothiChanges", () => {
  const OLD = ["2:a", "4:b", "9:ting"].map((id) => slotOfQueued(queued(id)));

  it("stops at nothing when the bani playing was taken out", async () => {
    const list = [
      { baniId: 2, track: track("a") },
      { baniId: 9, track: null },
    ];
    expect(await applyPothiChanges({ old: OLD, active: 1, list, trackFor })).toBeNull();
    expect(TrackPlayer.add).not.toHaveBeenCalled();
    expect(TrackPlayer.remove).not.toHaveBeenCalled();
  });

  it("swaps one changed bani in place, leaving the one playing alone", async () => {
    const list = [
      { baniId: 2, track: track("a") },
      { baniId: 4, track: track("b") },
      { baniId: 9, track: track("n") },
    ];
    const result = await applyPothiChanges({ old: OLD, active: 1, list, trackFor });
    expect(result.at).toBe(1);
    expect(TrackPlayer.add).toHaveBeenCalledWith(expect.objectContaining({ id: "9:n" }), 2);
    expect(TrackPlayer.remove).toHaveBeenCalledWith(3);
    expect(TrackPlayer.load).not.toHaveBeenCalled();
    expect(replaceActiveTrack).not.toHaveBeenCalled();
  });

  it("queues every bani around the one playing again when banis were added or moved", async () => {
    const list = [
      { baniId: 9, track: null },
      { baniId: 7, track: track("x") },
      { baniId: 4, track: track("b") },
      { baniId: 2, track: track("a") },
    ];
    const result = await applyPothiChanges({ old: OLD, active: 1, list, trackFor });
    expect(result).toEqual({ next: list.map(slotOf), at: 2 });
    expect(TrackPlayer.removeUpcomingTracks).toHaveBeenCalled();
    expect(TrackPlayer.remove).toHaveBeenCalledWith([0]);
    expect(idsOf(TrackPlayer.add.mock.calls[0][0])).toEqual(["9:ting", "7:x"]);
    expect(TrackPlayer.add.mock.calls[0][1]).toBe(0);
    expect(idsOf(TrackPlayer.add.mock.calls[1][0])).toEqual(["2:a"]);
    expect(TrackPlayer.load).not.toHaveBeenCalled();
  });

  it("moves the bani playing onto its file at the point it has reached", async () => {
    const list = [
      { baniId: 2, track: track("a") },
      { baniId: 4, track: track("b", { localPath: "/data/b.m4a" }) },
      { baniId: 9, track: null },
    ];
    await applyPothiChanges({ old: OLD, active: 1, list, trackFor });
    expect(replaceActiveTrack).toHaveBeenCalledWith(
      expect.objectContaining({ id: "4:b", url: "/data/b.m4a" }),
      { id: "4:b" }
    );
    expect(TrackPlayer.load).not.toHaveBeenCalled();
  });

  // TrackPlayer.load passes a track to the native side untouched, and iOS
  // crashes on the number `require` gives for a bundled file.
  it("loads another Sevadar, or a ting, with its bundled files resolved", async () => {
    const resolved = { uri: "file:///app/bundled" };
    const resolve = jest.spyOn(Image, "resolveAssetSource").mockReturnValue(resolved);
    const listWith = (playing) => [
      { baniId: 2, track: track("a") },
      { baniId: 4, track: playing },
      { baniId: 9, track: null },
    ];
    await applyPothiChanges({ old: OLD, active: 1, list: listWith(track("c")), trackFor });
    expect(TrackPlayer.load).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: "4:c", url: "https://cdn/c.m4a", artwork: resolved })
    );
    await applyPothiChanges({ old: OLD, active: 1, list: listWith(null), trackFor });
    expect(TrackPlayer.load).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: "4:ting", url: resolved, artwork: resolved })
    );
    resolve.mockRestore();
  });
});
