/* eslint-env jest */
import TrackPlayer from "react-native-track-player";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import { replaceActiveTrack } from "@common/localAudioSwap";
import usePothiPlayer from "./usePothiPlayer";

// The player's own events, captured so a test can raise them.
const mockListeners = {};
let mockPlaybackState = { state: "paused" };
let mockProgress = { position: 0, duration: 0 };
jest.mock("react-native-track-player", () => ({
  __esModule: true,
  default: {
    add: jest.fn(() => Promise.resolve()),
    play: jest.fn(() => Promise.resolve()),
    pause: jest.fn(() => Promise.resolve()),
    reset: jest.fn(() => Promise.resolve()),
    seekTo: jest.fn(() => Promise.resolve()),
    setRate: jest.fn(() => Promise.resolve()),
    skip: jest.fn(() => Promise.resolve()),
    remove: jest.fn(() => Promise.resolve()),
    removeUpcomingTracks: jest.fn(() => Promise.resolve()),
    load: jest.fn(() => Promise.resolve()),
    getProgress: jest.fn(() => Promise.resolve({ position: 0 })),
    getPlaybackState: jest.fn(() => Promise.resolve({ state: "paused" })),
    getQueue: jest.fn(() => Promise.resolve([])),
    getActiveTrackIndex: jest.fn(() => Promise.resolve(undefined)),
    getActiveTrack: jest.fn(() => Promise.resolve(undefined)),
    getPlayWhenReady: jest.fn(() => Promise.resolve(false)),
    addEventListener: jest.fn((event, handler) => {
      mockListeners[event] = handler;
      return { remove: jest.fn() };
    }),
  },
  Event: {
    PlaybackActiveTrackChanged: "active-track-changed",
    PlaybackQueueEnded: "queue-ended",
  },
  State: {
    Playing: "playing",
    Paused: "paused",
    Ready: "ready",
    Buffering: "buffering",
    Loading: "loading",
    Stopped: "stopped",
    None: "none",
  },
  usePlaybackState: () => mockPlaybackState,
  useProgress: () => mockProgress,
}));
jest.mock("react-redux", () => ({
  useSelector: (select) => select({ audioPlaybackSpeed: 1 }),
}));
jest.mock("@common/TrackPlayerUtils", () => ({
  TrackPlayerSetup: jest.fn(() => Promise.resolve()),
  getTrackPlayerState: () => ({ isInitialized: true }),
  handlePlayerError: jest.fn(),
}));
jest.mock("../../ReaderScreen/components/AudioPlayer/utils/urlHelper", () => ({
  ...jest.requireActual("../../ReaderScreen/components/AudioPlayer/utils/urlHelper"),
  formatUrlForTrackPlayer: (url) => url,
}));
jest.mock("react-native-fs", () => ({
  exists: jest.fn(() => Promise.resolve(true)),
}));

const track = (id, seconds) => ({
  id,
  displayName: `Reciter ${id}`,
  audioUrl: `https://cdn/${id}.m4a`,
  trackLengthSec: seconds,
  localPath: null,
});
// Three banis with audio, one without, then one more with audio.
const ENTRIES = [
  { baniId: 2, track: track("a", 1200) },
  { baniId: 4, track: track("b", 600) },
  { baniId: 6, track: track("c", 200) },
  { baniId: 9, track: null },
  { baniId: 10, track: track("d", 300) },
];

const renderPlayer = (entries = ENTRIES, resumePoint = null) =>
  renderHook(
    (props) =>
      usePothiPlayer({
        entries: props.entries,
        pothiId: "p1",
        titleFor: (baniId) => `Bani ${baniId}`,
        albumTitle: "My pothi",
        enabled: true,
        resumePoint: props.resumePoint,
      }),
    { initialProps: { entries, resumePoint } }
  );
const render = (entries = ENTRIES) => renderPlayer(entries).result;

// A promise the test settles, to hold a player call in flight.
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => {
    resolve = done;
  });
  return { promise, resolve };
};

beforeEach(() => {
  jest.clearAllMocks();
  mockPlaybackState = { state: "paused" };
  mockProgress = { position: 0, duration: 0 };
});

// Every bani in the queue, in the pothi's order: bani 9 as its ting.
const ALL_IDS = ["2:a", "4:b", "6:c", "9:ting", "10:d"];
// On the bar, bani 9's slice is 2.5% of the 2300 s of audio, from 2000 s.
const SLICE = 2300 * 0.025;
const idsOf = (tracks) => tracks.map((t) => t.id);

// Queued and playing the bani at `index`.
const startPlaying = async (result, index = 0, options) => {
  await act(async () => {
    await result.current.startAt(0, options);
  });
  if (index > 0) act(() => mockListeners["active-track-changed"]({ index }));
};

describe("starting the pothi", () => {
  it("queues every bani in order, one without audio as its ting, named for the lock screen", async () => {
    const result = render();
    await act(async () => {
      expect(await result.current.startAt(0)).toBe(true);
    });

    const queued = TrackPlayer.add.mock.calls[0][0];
    expect(idsOf(queued)).toEqual(ALL_IDS);
    // The ting and the wait after it, one clip in the bani's place.
    // Each track says whose it is, for a queue found later to be told apart.
    queued.forEach((item) => expect(item.pothiId).toBe("p1"));
    expect(queued[3]).toMatchObject({
      title: "Bani 9",
      album: "My pothi",
      duration: 6.5,
    });
    expect(queued[3].url).toBeDefined();
    expect(queued[0]).toMatchObject({
      title: "Bani 2",
      artist: "Reciter a",
      album: "My pothi",
      duration: 1200,
      contentType: "audio/mp4",
    });
    expect(TrackPlayer.reset).toHaveBeenCalled();
    expect(TrackPlayer.play).toHaveBeenCalled();
    expect(result.current.isActive).toBe(true);
    expect(result.current.currentEntryIndex).toBe(0);
  });

  it("starts at the bani asked for; one without audio from its ting", async () => {
    const result = render();
    await act(async () => {
      await result.current.startAt(2, { position: 40 });
    });
    expect(TrackPlayer.skip).toHaveBeenLastCalledWith(2, 40);
    expect(result.current.currentEntryIndex).toBe(2);

    await act(async () => {
      await result.current.startAt(3, { position: 40 });
    });
    expect(TrackPlayer.skip).toHaveBeenLastCalledWith(3, 0);
    expect(result.current.noAudioAt).toBe(3);
  });

  it("reports false for a pothi with no audio at all", async () => {
    const silent = render([{ baniId: 1, track: null }]);
    await act(async () => {
      expect(await silent.current.startAt(0)).toBe(false);
    });
    expect(TrackPlayer.add).not.toHaveBeenCalled();
  });
});

describe("following the player", () => {
  it("moves to the bani the player moved to", async () => {
    const result = render();
    await startPlaying(result, 2);
    expect(result.current.currentEntryIndex).toBe(2);
  });

  it("puts the whole pothi on its bar, with the playing bani at its decoded length", async () => {
    mockProgress = { position: 30, duration: 1201 };
    const result = render();
    await startPlaying(result);
    const { timeline } = result.current;
    expect(timeline.parts.map((p) => p.hasAudio)).toEqual([true, true, true, false, true]);
    expect(timeline.parts[0].length).toBe(1201);
    expect(timeline.audioTotal).toBe(2301);
    expect(result.current.position).toBe(30);
  });

  it("has the whole pothi's bar before anything plays", () => {
    const result = render();
    expect(result.current.timeline.total).toBeCloseTo(2300 + SLICE);
    expect(result.current.timeline.audioTotal).toBe(2300);
    expect(result.current.position).toBe(0);
    expect(result.current.isActive).toBe(false);
  });

  it("rings the ting at a bani without audio, the dot crossing its slice through the wait", async () => {
    mockPlaybackState = { state: "playing" };
    const result = render();
    await startPlaying(result);
    mockProgress = { position: 3.25, duration: 6.5 };
    act(() => mockListeners["active-track-changed"]({ index: 3 }));
    expect(result.current.noAudioAt).toBe(3);
    expect(result.current.currentEntryIndex).toBe(3);
    // The wait is not audio: Play shows, so a tap goes on.
    expect(result.current.isPlaying).toBe(false);
    expect(result.current.position).toBeCloseTo(2000 + SLICE / 2);
  });

  it("goes on to the next bani at once when Play is tapped during the wait", async () => {
    const result = render();
    await startPlaying(result, 3);
    TrackPlayer.play.mockClear();
    await act(async () => {
      await result.current.toggle();
    });
    expect(TrackPlayer.skip).toHaveBeenLastCalledWith(4);
    expect(TrackPlayer.play).toHaveBeenCalled();
  });

  it("finishes the pothi when its last bani has played out", async () => {
    const result = render();
    await startPlaying(result, 4);
    act(() => mockListeners["queue-ended"]({ track: 4, position: 299 }));
    expect(result.current.isActive).toBe(false);
    expect(result.current.currentEntryIndex).toBeNull();
  });

  it("finishes the pothi after the ting of a last bani without audio", async () => {
    const result = render(ENTRIES.slice(0, 4));
    await startPlaying(result, 3);
    act(() => mockListeners["queue-ended"]({ track: 3, position: 6.5 }));
    expect(result.current.isActive).toBe(false);
  });

  it("finishes the pothi when Play is tapped during the last bani's wait", async () => {
    const result = render(ENTRIES.slice(0, 4));
    await startPlaying(result, 3);
    TrackPlayer.reset.mockClear();
    await act(async () => {
      await result.current.toggle();
    });
    expect(TrackPlayer.reset).toHaveBeenCalled();
    expect(result.current.isActive).toBe(false);
  });

  it("does not take a queue that ended early, or on an earlier bani, as the pothi's end", async () => {
    const result = render();
    await startPlaying(result, 4);
    act(() => mockListeners["queue-ended"]({ track: 4, position: 10 }));
    expect(result.current.isActive).toBe(true);
    act(() => mockListeners["queue-ended"]({ track: 1, position: 600 }));
    expect(result.current.isActive).toBe(true);
    act(() => mockListeners["queue-ended"]({ track: null, position: 0 }));
    expect(result.current.isActive).toBe(true);
  });
});

describe("controls", () => {
  it("jumps to a bani within the queue, and starts the pothi there when nothing is queued", async () => {
    const result = render();
    await act(async () => {
      await result.current.playEntry(2);
    });
    expect(idsOf(TrackPlayer.add.mock.calls[0][0])).toEqual(ALL_IDS);
    expect(TrackPlayer.skip).toHaveBeenLastCalledWith(2, 0);

    TrackPlayer.add.mockClear();
    await act(async () => {
      await result.current.playEntry(4);
    });
    expect(TrackPlayer.skip).toHaveBeenLastCalledWith(4);
    expect(TrackPlayer.add).not.toHaveBeenCalled();
  });

  it("seeks within the bani playing, never onto its last frame", async () => {
    const result = render();
    await startPlaying(result);
    await act(async () => {
      await result.current.seekTo(100);
    });
    expect(TrackPlayer.seekTo).toHaveBeenLastCalledWith(100);
    await act(async () => {
      await result.current.seekTo(1199.9);
    });
    expect(TrackPlayer.seekTo).toHaveBeenLastCalledWith(1199.5);
    await act(async () => {
      await result.current.seekTo(-5);
    });
    expect(TrackPlayer.seekTo).toHaveBeenLastCalledWith(0);
  });

  it("seeks into another bani at its point on the bar", async () => {
    const result = render();
    await startPlaying(result);
    await act(async () => {
      await result.current.seekTo(1500);
    });
    expect(TrackPlayer.skip).toHaveBeenLastCalledWith(1, 300);
    expect(result.current.currentEntryIndex).toBe(1);
    expect(result.current.seekSync).toMatchObject({ position: 300, bani: 4 });
  });

  it("seeks past a bani without audio into the one after it, still playing", async () => {
    mockPlaybackState = { state: "playing" };
    const result = render();
    await startPlaying(result);
    TrackPlayer.play.mockClear();
    await act(async () => {
      await result.current.seekTo(2000 + SLICE + 100);
    });
    expect(TrackPlayer.skip).toHaveBeenLastCalledWith(4, 100);
    expect(TrackPlayer.play).toHaveBeenCalled();
    expect(result.current.seekSync).toMatchObject({ position: 100, bani: 10 });
  });

  it("seeks onto a bani without audio to its ting, from the top", async () => {
    const result = render();
    await startPlaying(result);
    await act(async () => {
      await result.current.seekTo(2000 + SLICE / 2);
    });
    expect(TrackPlayer.skip).toHaveBeenLastCalledWith(3, 0);
    expect(result.current.noAudioAt).toBe(3);
  });

  it("keeps a seek past the pothi's end on its last bani, clear of its last frame", async () => {
    const result = render();
    await startPlaying(result);
    await act(async () => {
      await result.current.seekTo(99999);
    });
    expect(TrackPlayer.skip).toHaveBeenLastCalledWith(4, 299.5);
  });

  it("pulls a seek that the file is too short for back clear of the file's end, and plays it out", async () => {
    const result = render();
    await startPlaying(result);
    TrackPlayer.play.mockClear();
    // The last bani's file is 0.4 s shorter than the catalogue's 300 s; the
    // player has its length a moment after the skip.
    TrackPlayer.getProgress
      .mockResolvedValueOnce({ position: 299.5, duration: 0 })
      .mockResolvedValue({ position: 299.6, duration: 299.6 });
    await act(async () => {
      await result.current.seekTo(99999);
    });
    expect(TrackPlayer.skip).toHaveBeenLastCalledWith(4, 299.5);
    await waitFor(() => expect(TrackPlayer.seekTo).toHaveBeenCalledWith(299.1));
    await waitFor(() => expect(TrackPlayer.play).toHaveBeenCalledTimes(2));
    TrackPlayer.getProgress.mockReset();
    TrackPlayer.getProgress.mockResolvedValue({ position: 0 });
  });

  it("leaves a seek the file has room for, and a length that is not the file's, alone", async () => {
    const result = render();
    await startPlaying(result);
    TrackPlayer.getProgress.mockResolvedValue({ position: 299.5, duration: 300.4 });
    await act(async () => {
      await result.current.seekTo(99999);
    });
    // The bani before's length, not yet the new file's.
    TrackPlayer.getProgress.mockResolvedValue({ position: 50, duration: 1200 });
    await act(async () => {
      await result.current.seekTo(1300);
    });
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 300);
      });
    });
    expect(TrackPlayer.seekTo).not.toHaveBeenCalled();
    TrackPlayer.getProgress.mockReset();
    TrackPlayer.getProgress.mockResolvedValue({ position: 0 });
  });

  it("steps ten seconds back across the start of a bani into the one before", async () => {
    mockProgress = { position: 3, duration: 0 };
    const result = render();
    await startPlaying(result, 1);
    expect(result.current.position).toBe(1203);
    await act(async () => {
      await result.current.seekBy(-10);
    });
    expect(TrackPlayer.skip).toHaveBeenLastCalledWith(0, 1193);
  });

  it("skips out of a bani without audio from the side of its slice it leaves by", async () => {
    const result = render();
    await startPlaying(result, 3);
    await act(async () => {
      await result.current.seekBy(10);
    });
    expect(TrackPlayer.skip).toHaveBeenLastCalledWith(4, 10);

    const back = render();
    await startPlaying(back, 3);
    await act(async () => {
      await back.current.seekBy(-10);
    });
    expect(TrackPlayer.skip).toHaveBeenLastCalledWith(2, 190);
  });

  it("does not seek with nothing queued", async () => {
    const result = render();
    await act(async () => {
      await result.current.seekTo(30);
    });
    expect(TrackPlayer.seekTo).not.toHaveBeenCalled();
    expect(TrackPlayer.skip).not.toHaveBeenCalled();
  });

  it("plays when paused, and pauses when playing", async () => {
    const result = render();
    await startPlaying(result, 0, { autoplay: false });
    TrackPlayer.play.mockClear();
    await act(async () => {
      await result.current.toggle();
    });
    expect(TrackPlayer.play).toHaveBeenCalled();

    mockPlaybackState = { state: "playing" };
    const playing = render();
    await startPlaying(playing);
    expect(playing.current.isPlaying).toBe(true);
    await act(async () => {
      await playing.current.toggle();
    });
    expect(TrackPlayer.pause).toHaveBeenCalled();
  });

  it("empties the player and the queue on close", async () => {
    const result = render();
    await startPlaying(result);
    TrackPlayer.reset.mockClear();
    await act(async () => {
      await result.current.close();
    });
    expect(TrackPlayer.reset).toHaveBeenCalled();
    expect(result.current.isActive).toBe(false);
    expect(result.current.currentEntryIndex).toBeNull();
  });
});

describe("seeking while playing", () => {
  it("plays again once a seek lands, as Android pauses after one", async () => {
    const result = render();
    await startPlaying(result);
    TrackPlayer.play.mockClear();
    await act(async () => {
      await result.current.seekBy(10);
    });
    expect(TrackPlayer.seekTo).toHaveBeenLastCalledWith(10);
    expect(TrackPlayer.play).toHaveBeenCalledTimes(1);
  });

  it("leaves paused audio paused", async () => {
    const result = render();
    await startPlaying(result, 0, { autoplay: false });
    await act(async () => {
      await result.current.seekTo(100);
    });
    expect(TrackPlayer.seekTo).toHaveBeenLastCalledWith(100);
    expect(TrackPlayer.play).not.toHaveBeenCalled();
  });

  it("shows the seek's point at once, and adds taps in a row up from it", async () => {
    const result = render();
    await startPlaying(result);
    const held = deferred();
    TrackPlayer.seekTo.mockImplementationOnce(() => held.promise);
    let first;
    let second;
    let third;
    act(() => {
      first = result.current.seekBy(10);
    });
    expect(result.current.position).toBe(10);
    act(() => {
      second = result.current.seekBy(10);
    });
    act(() => {
      third = result.current.seekBy(10);
    });
    expect(result.current.position).toBe(30);
    await act(async () => {
      held.resolve();
      await Promise.all([first, second, third]);
    });
    // The first seek, then only the last one asked for while it was out.
    expect(TrackPlayer.seekTo.mock.calls.map(([at]) => at)).toEqual([10, 30]);
  });

  it("tells sync scroll of each seek, even two to the same point", async () => {
    const result = render();
    await startPlaying(result);
    await act(async () => {
      await result.current.seekTo(1500);
    });
    const { ts } = result.current.seekSync;
    await act(async () => {
      await result.current.seekTo(1500);
    });
    expect(result.current.seekSync.ts).not.toBe(ts);
  });
});

describe("taking up the queue on return", () => {
  // As the player gives its queue back: a ting's url is the asset object it
  // made of the require()d clip, not a string.
  const queueOf = (ids, pothiId = "p1") =>
    ids.map((id) => ({
      id,
      pothiId,
      album: "My pothi",
      url: id.endsWith(":ting")
        ? { uri: "assets_sounds_pothi_no_audio_ting" }
        : `https://cdn/${id}.m4a`,
    }));

  it("adopts the player's queue when it is this pothi's", async () => {
    TrackPlayer.getQueue.mockResolvedValueOnce(queueOf(ALL_IDS));
    TrackPlayer.getActiveTrackIndex.mockResolvedValueOnce(2);
    const result = render();
    await act(async () => {
      expect(await result.current.adoptQueue()).toBe(true);
    });
    expect(result.current.isActive).toBe(true);
    expect(result.current.currentEntryIndex).toBe(2);
    expect(TrackPlayer.reset).not.toHaveBeenCalled();
    expect(TrackPlayer.add).not.toHaveBeenCalled();
  });

  it("queues again around the bani playing when banis were added meanwhile", async () => {
    TrackPlayer.getQueue.mockResolvedValueOnce(queueOf(["2:a", "4:b", "9:ting", "10:d"]));
    TrackPlayer.getActiveTrackIndex.mockResolvedValue(1);
    const result = render();
    await act(async () => {
      expect(await result.current.adoptQueue()).toBe(true);
    });
    await waitFor(() => expect(TrackPlayer.add).toHaveBeenCalledTimes(2));
    expect(TrackPlayer.removeUpcomingTracks).toHaveBeenCalled();
    expect(TrackPlayer.remove).toHaveBeenCalledWith([0]);
    expect(idsOf(TrackPlayer.add.mock.calls[0][0])).toEqual(["2:a"]);
    expect(TrackPlayer.add.mock.calls[0][1]).toBe(0);
    expect(idsOf(TrackPlayer.add.mock.calls[1][0])).toEqual(["6:c", "9:ting", "10:d"]);
    expect(TrackPlayer.reset).not.toHaveBeenCalled();
    expect(TrackPlayer.load).not.toHaveBeenCalled();
    expect(result.current.currentEntryIndex).toBe(1);
    TrackPlayer.getActiveTrackIndex.mockReset();
  });

  it("leaves a queue that belongs to something else", async () => {
    // Another pothi of the same name and banis.
    TrackPlayer.getQueue.mockResolvedValueOnce(queueOf(ALL_IDS, "p2"));
    TrackPlayer.getActiveTrackIndex.mockResolvedValueOnce(0);
    const result = render();
    await act(async () => {
      expect(await result.current.adoptQueue()).toBe(false);
    });
    TrackPlayer.getQueue.mockResolvedValueOnce(queueOf(["77:x"]));
    TrackPlayer.getActiveTrackIndex.mockResolvedValueOnce(0);
    await act(async () => {
      expect(await result.current.adoptQueue()).toBe(false);
    });
    expect(result.current.isActive).toBe(false);
  });

  it("plays the pothi's own recording from its top when the one playing was replaced", async () => {
    TrackPlayer.getQueue.mockResolvedValueOnce(queueOf(["2:a", "4:old", "6:c", "9:ting", "10:d"]));
    TrackPlayer.getActiveTrackIndex.mockResolvedValue(1);
    const result = render();
    await act(async () => {
      await result.current.adoptQueue();
    });
    await waitFor(() =>
      expect(TrackPlayer.load).toHaveBeenCalledWith(expect.objectContaining({ id: "4:b" }))
    );
    expect(TrackPlayer.reset).not.toHaveBeenCalled();
    expect(TrackPlayer.seekTo).not.toHaveBeenCalled();
    TrackPlayer.getActiveTrackIndex.mockReset();
  });
});

describe("the pothi changing while it plays", () => {
  const start = async (playingAt = 1) => {
    const hook = renderPlayer();
    await startPlaying(hook.result, playingAt);
    TrackPlayer.getActiveTrackIndex.mockResolvedValue(playingAt);
    [TrackPlayer.add, TrackPlayer.remove, TrackPlayer.reset, TrackPlayer.skip].forEach((fn) =>
      fn.mockClear()
    );
    return hook;
  };
  const withTrack = (index, next) =>
    ENTRIES.map((entry, i) => (i === index ? { ...entry, track: next } : entry));
  const downloaded = (index) =>
    withTrack(index, {
      ...ENTRIES[index].track,
      localPath: `/audio/${ENTRIES[index].track.id}.m4a`,
    });
  // The bani playing, streaming.
  const streaming = { id: "4:b", url: "https://cdn/b.m4a" };
  afterEach(() => {
    TrackPlayer.getActiveTrackIndex.mockReset();
    TrackPlayer.getActiveTrack.mockReset();
  });

  it("swaps a bani's finished download in for its stream, in place", async () => {
    const { result, rerender } = await start(1);
    await act(async () => {
      rerender({ entries: downloaded(2), resumePoint: null });
    });
    await waitFor(() => expect(TrackPlayer.remove).toHaveBeenCalledWith(3));
    expect(TrackPlayer.add).toHaveBeenCalledWith(
      expect.objectContaining({ id: "6:c", url: "/audio/c.m4a" }),
      2
    );
    expect(TrackPlayer.load).not.toHaveBeenCalled();
    expect(TrackPlayer.reset).not.toHaveBeenCalled();
    expect(result.current.currentEntryIndex).toBe(1);
  });

  it("swaps the playing bani's download in under it, at the point it has reached", async () => {
    TrackPlayer.getProgress.mockResolvedValueOnce({ position: 42 });
    TrackPlayer.getActiveTrack.mockResolvedValue(streaming);
    const { result, rerender } = await start(1);
    await act(async () => {
      rerender({ entries: downloaded(1), resumePoint: null });
    });
    await waitFor(() => expect(TrackPlayer.seekTo).toHaveBeenCalledWith(42));
    expect(TrackPlayer.load).toHaveBeenCalledWith(
      expect.objectContaining({ id: "4:b", url: "/audio/b.m4a" })
    );
    expect(TrackPlayer.add).not.toHaveBeenCalled();
    expect(TrackPlayer.reset).not.toHaveBeenCalled();
    // Sync scroll holds the line through the swap.
    expect(result.current.seekSync).toMatchObject({ position: 42, bani: 4 });
    expect(result.current.currentEntryIndex).toBe(1);
  });

  it("leaves the playing bani be when its file already plays", async () => {
    // The app-wide move onto downloads got there first.
    TrackPlayer.getActiveTrack.mockResolvedValue({
      id: "4:b",
      url: "/audio/b.m4a",
    });
    const { result, rerender } = await start(1);
    await act(async () => {
      rerender({ entries: downloaded(1), resumePoint: null });
    });
    await waitFor(() => expect(TrackPlayer.getActiveTrack).toHaveBeenCalled());
    await act(
      () =>
        new Promise((done) => {
          setTimeout(done, 0);
        })
    );
    expect(TrackPlayer.load).not.toHaveBeenCalled();
    expect(TrackPlayer.reset).not.toHaveBeenCalled();
    expect(result.current.currentEntryIndex).toBe(1);
  });

  it("holds the highlight when the app-wide move plays the bani's file in its place", async () => {
    TrackPlayer.getProgress.mockResolvedValueOnce({ position: 75 });
    TrackPlayer.getActiveTrack.mockResolvedValue(streaming);
    const { result } = await start(1);
    await act(async () => {
      await replaceActiveTrack({ ...streaming, url: "/audio/b.m4a" });
    });
    expect(result.current.seekSync).toMatchObject({ position: 75, bani: 4 });
  });

  it("queues again around the bani playing when one is put in front of it, which plays on", async () => {
    const { result, rerender } = await start(1);
    const added = [{ baniId: 1, track: track("z", 90) }, ...ENTRIES];
    await act(async () => {
      rerender({ entries: added, resumePoint: null });
    });
    await waitFor(() => expect(TrackPlayer.add).toHaveBeenCalledTimes(2));
    expect(TrackPlayer.removeUpcomingTracks).toHaveBeenCalled();
    expect(TrackPlayer.remove).toHaveBeenCalledWith([0]);
    expect(idsOf(TrackPlayer.add.mock.calls[0][0])).toEqual(["1:z", "2:a"]);
    expect(TrackPlayer.add.mock.calls[0][1]).toBe(0);
    expect(idsOf(TrackPlayer.add.mock.calls[1][0])).toEqual(["6:c", "9:ting", "10:d"]);
    expect(TrackPlayer.reset).not.toHaveBeenCalled();
    expect(TrackPlayer.skip).not.toHaveBeenCalled();
    expect(TrackPlayer.load).not.toHaveBeenCalled();
    expect(result.current.currentEntryIndex).toBe(2);
    // The bar and its clock take the new bani in.
    expect(result.current.timeline.audioTotal).toBe(2390);
  });

  it("queues again around the bani playing when one after it is taken out", async () => {
    const { result, rerender } = await start(1);
    await act(async () => {
      rerender({
        entries: ENTRIES.filter((e) => e.baniId !== 6),
        resumePoint: null,
      });
    });
    await waitFor(() => expect(TrackPlayer.add).toHaveBeenCalledTimes(2));
    expect(idsOf(TrackPlayer.add.mock.calls[1][0])).toEqual(["9:ting", "10:d"]);
    expect(TrackPlayer.reset).not.toHaveBeenCalled();
    expect(result.current.currentEntryIndex).toBe(1);
    expect(result.current.timeline.audioTotal).toBe(2100);
  });

  it("stops when the playing bani is taken out of the pothi", async () => {
    const { result, rerender } = await start(1);
    await act(async () => {
      rerender({
        entries: ENTRIES.filter((e) => e.baniId !== 4),
        resumePoint: null,
      });
    });
    await waitFor(() => expect(result.current.isActive).toBe(false));
    expect(TrackPlayer.reset).toHaveBeenCalled();
    expect(TrackPlayer.add).not.toHaveBeenCalled();
  });

  it("puts a recording in place of the ting when a bani without audio gets one", async () => {
    const { result, rerender } = await start(1);
    await act(async () => {
      rerender({ entries: withTrack(3, track("x", 100)), resumePoint: null });
    });
    await waitFor(() => expect(TrackPlayer.remove).toHaveBeenCalledWith(4));
    expect(TrackPlayer.add).toHaveBeenCalledWith(expect.objectContaining({ id: "9:x" }), 3);
    expect(result.current.currentEntryIndex).toBe(1);
  });

  it("plays a recording from its top in place of the ting playing", async () => {
    const { rerender } = await start(3);
    await act(async () => {
      rerender({ entries: withTrack(3, track("x", 100)), resumePoint: null });
    });
    await waitFor(() =>
      expect(TrackPlayer.load).toHaveBeenCalledWith(expect.objectContaining({ id: "9:x" }))
    );
    expect(TrackPlayer.reset).not.toHaveBeenCalled();
  });
});

describe("a Sevadar changed while the pothi plays", () => {
  const withTrack = (index, next) =>
    ENTRIES.map((entry, i) => (i === index ? { ...entry, track: next } : entry));
  afterEach(() => TrackPlayer.getActiveTrackIndex.mockReset());

  it("swaps another bani's recording in place, keeping the one playing", async () => {
    const { result, rerender } = renderPlayer();
    await startPlaying(result, 1);
    TrackPlayer.getActiveTrackIndex.mockResolvedValue(1);
    TrackPlayer.reset.mockClear();
    TrackPlayer.add.mockClear();
    await act(async () => {
      rerender({ entries: withTrack(2, track("c2", 210)), resumePoint: null });
    });
    await waitFor(() => expect(TrackPlayer.remove).toHaveBeenCalledWith(3));
    expect(TrackPlayer.add).toHaveBeenCalledWith(expect.objectContaining({ id: "6:c2" }), 2);
    expect(TrackPlayer.reset).not.toHaveBeenCalled();
    expect(result.current.currentEntryIndex).toBe(1);
  });

  it("plays the bani playing in its new Sevadar's voice from the top, in place", async () => {
    const { result, rerender } = renderPlayer();
    await startPlaying(result, 1);
    TrackPlayer.getActiveTrackIndex.mockResolvedValue(1);
    TrackPlayer.reset.mockClear();
    TrackPlayer.add.mockClear();
    await act(async () => {
      rerender({ entries: withTrack(1, track("b2", 620)), resumePoint: null });
    });
    await waitFor(() =>
      expect(TrackPlayer.load).toHaveBeenCalledWith(expect.objectContaining({ id: "4:b2" }))
    );
    expect(TrackPlayer.seekTo).not.toHaveBeenCalled();
    expect(TrackPlayer.reset).not.toHaveBeenCalled();
    expect(TrackPlayer.add).not.toHaveBeenCalled();
    expect(result.current.currentEntryIndex).toBe(1);
  });
});

describe("taking up where the audio was left", () => {
  it("plays from the saved bani and point when nothing is queued", async () => {
    const { result } = renderPlayer(ENTRIES, { atEntry: 2, position: 75 });
    await act(async () => {
      await result.current.play();
    });
    expect(idsOf(TrackPlayer.add.mock.calls[0][0])).toEqual(ALL_IDS);
    expect(TrackPlayer.skip).toHaveBeenCalledWith(2, 75);
    expect(result.current.currentEntryIndex).toBe(2);
  });

  it("starts at the first bani with nothing saved, with its ting when it has no audio", async () => {
    const { result } = renderPlayer([{ baniId: 1, track: null }, ...ENTRIES]);
    expect(result.current.startIndex).toBe(0);
    await act(async () => {
      await result.current.play();
    });
    expect(idsOf(TrackPlayer.add.mock.calls[0][0])[0]).toBe("1:ting");
    expect(TrackPlayer.skip).not.toHaveBeenCalled();
    expect(TrackPlayer.play).toHaveBeenCalled();
    expect(result.current.currentEntryIndex).toBe(0);
    expect(result.current.noAudioAt).toBe(0);
  });

  it("says Play starts at the saved bani, or the first when that is gone", () => {
    expect(renderPlayer(ENTRIES, { atEntry: 2, position: 75 }).result.current.startIndex).toBe(2);
    expect(renderPlayer(ENTRIES, { atEntry: 99, position: 75 }).result.current.startIndex).toBe(0);
  });

  it("starts the pothi over when the saved bani is no longer in it", async () => {
    const { result } = renderPlayer(ENTRIES, { atEntry: 99, position: 75 });
    await act(async () => {
      await result.current.play();
    });
    expect(TrackPlayer.add).toHaveBeenCalledTimes(1);
    expect(TrackPlayer.skip).not.toHaveBeenCalled();
    expect(TrackPlayer.seekTo).not.toHaveBeenCalled();
    expect(result.current.currentEntryIndex).toBe(0);
  });
});
