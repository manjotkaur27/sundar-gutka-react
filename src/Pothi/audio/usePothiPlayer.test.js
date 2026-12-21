/* eslint-env jest */
import TrackPlayer from "react-native-track-player";
import { act, renderHook, waitFor } from "@testing-library/react-native";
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
    getQueue: jest.fn(() => Promise.resolve([])),
    getActiveTrackIndex: jest.fn(() => Promise.resolve(undefined)),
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
jest.mock("react-redux", () => ({ useSelector: (select) => select({ audioPlaybackSpeed: 1 }) }));
jest.mock("@common/TrackPlayerUtils", () => ({
  TrackPlayerSetup: jest.fn(() => Promise.resolve()),
  getTrackPlayerState: () => ({ isInitialized: true }),
  handlePlayerError: jest.fn(),
}));
jest.mock("../../ReaderScreen/components/AudioPlayer/utils/urlHelper", () => ({
  formatUrlForTrackPlayer: (url) => url,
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

describe("starting a run", () => {
  it("queues every bani with audio up to the next gap, named for the lock screen, and plays", async () => {
    const result = render();
    await act(async () => {
      expect(await result.current.startAt(0)).toBe(true);
    });

    const queued = TrackPlayer.add.mock.calls[0][0];
    expect(queued.map((t) => t.id)).toEqual(["2:a", "4:b", "6:c"]);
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
    expect(result.current.run).toEqual([0, 1, 2]);
    expect(result.current.currentEntryIndex).toBe(0);
  });

  it("starts from the next bani with audio, and reports false when none is left", async () => {
    const result = render();
    await act(async () => {
      await result.current.startAt(3);
    });
    expect(TrackPlayer.add.mock.calls[0][0].map((t) => t.id)).toEqual(["10:d"]);

    const silent = render([{ baniId: 1, track: null }]);
    await act(async () => {
      expect(await silent.current.startAt(0)).toBe(false);
    });
  });
});

describe("following the player", () => {
  it("moves to the bani the player moved to", async () => {
    const result = render();
    await act(async () => {
      await result.current.startAt(0);
    });
    act(() => mockListeners["active-track-changed"]({ index: 2 }));
    expect(result.current.currentEntryIndex).toBe(2);
  });

  it("puts the run on one clock, with the playing bani at its decoded length", async () => {
    mockProgress = { position: 30, duration: 1201 };
    const result = render();
    await act(async () => {
      await result.current.startAt(0);
    });
    expect(result.current.timeline).toEqual({
      parts: [
        { index: 0, start: 0, length: 1201 },
        { index: 1, start: 1201, length: 600 },
        { index: 2, start: 1801, length: 200 },
      ],
      total: 2001,
    });
    expect(result.current.position).toBe(30);
  });

  it("has an empty clock with nothing queued", () => {
    const result = render();
    expect(result.current.timeline).toEqual({ parts: [], total: 0 });
    expect(result.current.position).toBe(0);
  });

  it("stops at the bani without audio once the last bani has played to its end", async () => {
    const result = render();
    await act(async () => {
      await result.current.startAt(0);
    });
    act(() => mockListeners["queue-ended"]({ track: 2, position: 199 }));

    expect(result.current.stoppedAt).toBe(3);
    expect(result.current.isActive).toBe(false);
  });

  it("does not take a queue that ended early, or on an earlier bani, as the end of the run", async () => {
    const result = render();
    await act(async () => {
      await result.current.startAt(0);
    });
    act(() => mockListeners["queue-ended"]({ track: 2, position: 20 }));
    act(() => mockListeners["queue-ended"]({ track: 1, position: 600 }));
    act(() => mockListeners["queue-ended"]({ track: null, position: 0 }));

    expect(result.current.stoppedAt).toBeNull();
    expect(result.current.isActive).toBe(true);
  });

  it("carries on with the bani after a stop when Play is pressed", async () => {
    const result = render();
    await act(async () => {
      await result.current.startAt(0);
    });
    act(() => mockListeners["queue-ended"]({ track: 2, position: 200 }));
    TrackPlayer.add.mockClear();
    await act(async () => {
      await result.current.play();
    });
    expect(TrackPlayer.add.mock.calls[0][0].map((t) => t.id)).toEqual(["10:d"]);
    expect(result.current.stoppedAt).toBeNull();
  });
});

describe("controls", () => {
  it("skips within the queued run, and starts a new run for a bani outside it", async () => {
    const result = render();
    await act(async () => {
      await result.current.startAt(0);
    });
    await act(async () => {
      await result.current.playEntry(1);
    });
    expect(TrackPlayer.skip).toHaveBeenCalledWith(1);

    TrackPlayer.add.mockClear();
    await act(async () => {
      await result.current.playEntry(4);
    });
    expect(TrackPlayer.add.mock.calls[0][0].map((t) => t.id)).toEqual(["10:d"]);
  });

  it("seeks within the bani playing, never before the run's start or onto a last frame", async () => {
    mockProgress = { position: 5, duration: 1200 };
    const result = render();
    await act(async () => {
      await result.current.startAt(0);
    });
    await act(async () => {
      await result.current.seekBy(-10);
    });
    expect(TrackPlayer.seekTo).toHaveBeenLastCalledWith(0);
    await act(async () => {
      await result.current.seekTo(1199.9);
    });
    expect(TrackPlayer.seekTo).toHaveBeenLastCalledWith(1199.5);
    expect(TrackPlayer.skip).not.toHaveBeenCalled();
  });

  it("seeks into another bani of the run at the point on the run's clock", async () => {
    const result = render();
    await act(async () => {
      await result.current.startAt(0);
    });
    await act(async () => {
      await result.current.seekTo(1500);
    });
    expect(TrackPlayer.skip).toHaveBeenLastCalledWith(1, 300);
    expect(result.current.currentEntryIndex).toBe(1);

    // Past the run's end: the last bani, clear of its last frame.
    await act(async () => {
      await result.current.seekTo(5000);
    });
    expect(TrackPlayer.skip).toHaveBeenLastCalledWith(2, 199.5);
    expect(TrackPlayer.seekTo).not.toHaveBeenCalled();
  });

  it("steps ten seconds back across the start of a bani into the one before", async () => {
    mockProgress = { position: 3, duration: 0 };
    const result = render();
    await act(async () => {
      await result.current.startAt(0);
    });
    act(() => mockListeners["active-track-changed"]({ index: 1 }));
    expect(result.current.position).toBe(1203);
    await act(async () => {
      await result.current.seekBy(-10);
    });
    expect(TrackPlayer.skip).toHaveBeenLastCalledWith(0, 1193);
  });

  it("does not seek with nothing queued", async () => {
    const result = render();
    await act(async () => {
      await result.current.seekTo(30);
    });
    expect(TrackPlayer.seekTo).not.toHaveBeenCalled();
  });

  it("pauses when playing, and plays when not", async () => {
    const result = render();
    await act(async () => {
      await result.current.startAt(0, { autoplay: false });
    });
    TrackPlayer.play.mockClear();
    await act(async () => {
      await result.current.toggle();
    });
    expect(TrackPlayer.play).toHaveBeenCalled();
  });

  it("pauses from toggle while playing", async () => {
    mockPlaybackState = { state: "playing" };
    const result = render();
    await act(async () => {
      await result.current.startAt(0);
    });
    expect(result.current.isPlaying).toBe(true);
    await act(async () => {
      await result.current.toggle();
    });
    expect(TrackPlayer.pause).toHaveBeenCalled();
  });

  it("empties the player and the run on close", async () => {
    const result = render();
    await act(async () => {
      await result.current.startAt(0);
    });
    TrackPlayer.reset.mockClear();
    await act(async () => {
      await result.current.close();
    });
    expect(TrackPlayer.reset).toHaveBeenCalled();
    expect(result.current.isActive).toBe(false);
    expect(result.current.currentEntryIndex).toBeNull();
  });
});

describe("taking up the queue on return", () => {
  it("adopts the player's queue when it is this pothi's run", async () => {
    TrackPlayer.getQueue.mockResolvedValueOnce([
      { id: "2:a", album: "My pothi" },
      { id: "4:b", album: "My pothi" },
      { id: "6:c", album: "My pothi" },
    ]);
    TrackPlayer.getActiveTrackIndex.mockResolvedValueOnce(1);
    const result = render();
    await act(async () => {
      expect(await result.current.adoptQueue()).toBe(true);
    });
    await waitFor(() => expect(result.current.currentEntryIndex).toBe(1));
    expect(TrackPlayer.add).not.toHaveBeenCalled();
  });

  it("leaves a queue that belongs to something else", async () => {
    TrackPlayer.getQueue.mockResolvedValueOnce([{ id: "2:a", album: "A bani" }]);
    TrackPlayer.getActiveTrackIndex.mockResolvedValueOnce(0);
    const result = render();
    await act(async () => {
      expect(await result.current.adoptQueue()).toBe(false);
    });
    expect(result.current.isActive).toBe(false);
  });

  it("leaves a queue that no longer matches the pothi's recordings", async () => {
    TrackPlayer.getQueue.mockResolvedValueOnce([{ id: "2:old", album: "My pothi" }]);
    TrackPlayer.getActiveTrackIndex.mockResolvedValueOnce(0);
    const result = render();
    await act(async () => {
      expect(await result.current.adoptQueue()).toBe(false);
    });
  });
});

describe("seeking while playing", () => {
  it("plays again once a seek lands, as Android pauses after one", async () => {
    const result = render();
    await act(async () => {
      await result.current.startAt(0);
    });
    TrackPlayer.play.mockClear();
    await act(async () => {
      await result.current.seekBy(10);
    });
    expect(TrackPlayer.seekTo).toHaveBeenLastCalledWith(10);
    expect(TrackPlayer.play).toHaveBeenCalledTimes(1);
  });

  it("leaves paused audio paused", async () => {
    const result = render();
    await act(async () => {
      await result.current.startAt(0, { autoplay: false });
    });
    await act(async () => {
      await result.current.seekTo(100);
    });
    expect(TrackPlayer.seekTo).toHaveBeenLastCalledWith(100);
    expect(TrackPlayer.play).not.toHaveBeenCalled();
  });

  it("shows the seek's point at once, and adds taps in a row up from it", async () => {
    const result = render();
    await act(async () => {
      await result.current.startAt(0);
    });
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

  it("tells sync scroll which bani a seek lands in and how far into it", async () => {
    const result = render();
    await act(async () => {
      await result.current.startAt(0);
    });
    await act(async () => {
      await result.current.seekTo(1500);
    });
    expect(result.current.seekSync).toMatchObject({ position: 300, bani: 4 });
    const { ts } = result.current.seekSync;
    await act(async () => {
      await result.current.seekTo(1500);
    });
    expect(result.current.seekSync.ts).not.toBe(ts);
  });
});

describe("a Sevadar changed while a run plays", () => {
  const withTrack = (index, next) =>
    ENTRIES.map((entry, i) => (i === index ? { ...entry, track: next } : entry));

  it("swaps another bani's recording in place, keeping every bani and the one playing", async () => {
    const { result, rerender } = renderPlayer();
    await act(async () => {
      await result.current.startAt(0);
    });
    act(() => mockListeners["active-track-changed"]({ index: 1 }));
    TrackPlayer.reset.mockClear();
    TrackPlayer.add.mockClear();
    await act(async () => {
      rerender({ entries: withTrack(2, track("c2", 210)), resumePoint: null });
    });
    await waitFor(() => expect(TrackPlayer.remove).toHaveBeenCalledWith(3));
    expect(TrackPlayer.add).toHaveBeenCalledWith(expect.objectContaining({ id: "6:c2" }), 2);
    expect(TrackPlayer.reset).not.toHaveBeenCalled();
    expect(result.current.run).toEqual([0, 1, 2]);
    expect(result.current.currentEntryIndex).toBe(1);
  });

  it("queues the whole run again for the bani playing, from its top, still playing", async () => {
    mockProgress = { position: 40, duration: 600 };
    const { result, rerender } = renderPlayer();
    await act(async () => {
      await result.current.startAt(0);
    });
    act(() => mockListeners["active-track-changed"]({ index: 1 }));
    TrackPlayer.add.mockClear();
    TrackPlayer.play.mockClear();
    await act(async () => {
      rerender({ entries: withTrack(1, track("b2", 620)), resumePoint: null });
    });
    await waitFor(() => expect(TrackPlayer.skip).toHaveBeenCalledWith(1, 0));
    // The first bani is still in the run: nothing before the one playing is cut.
    expect(TrackPlayer.add.mock.calls[0][0].map((t) => t.id)).toEqual(["2:a", "4:b2", "6:c"]);
    expect(TrackPlayer.play).toHaveBeenCalled();
    expect(result.current.run).toEqual([0, 1, 2]);
    expect(result.current.currentEntryIndex).toBe(1);
  });

  it("keeps a paused run paused through the change", async () => {
    const { result, rerender } = renderPlayer();
    await act(async () => {
      await result.current.startAt(0, { autoplay: false });
    });
    await act(async () => {
      rerender({ entries: withTrack(0, track("a2", 1100)), resumePoint: null });
    });
    await waitFor(() => expect(TrackPlayer.add).toHaveBeenCalledTimes(2));
    expect(TrackPlayer.play).not.toHaveBeenCalled();
  });
});

describe("taking up where the audio was left", () => {
  it("plays from the saved bani and point when nothing is queued", async () => {
    const { result } = renderPlayer(ENTRIES, { fromEntry: 0, atEntry: 2, position: 75 });
    await act(async () => {
      await result.current.play();
    });
    expect(TrackPlayer.add.mock.calls[0][0].map((t) => t.id)).toEqual(["2:a", "4:b", "6:c"]);
    expect(TrackPlayer.skip).toHaveBeenCalledWith(2, 75);
    expect(result.current.currentEntryIndex).toBe(2);
  });

  it("starts the pothi over when the saved bani is not in its run", async () => {
    const { result } = renderPlayer(ENTRIES, { fromEntry: 4, atEntry: 1, position: 75 });
    await act(async () => {
      await result.current.play();
    });
    expect(TrackPlayer.add.mock.calls[0][0].map((t) => t.id)).toEqual(["10:d"]);
    expect(TrackPlayer.skip).not.toHaveBeenCalled();
    expect(TrackPlayer.seekTo).not.toHaveBeenCalled();
  });
});
