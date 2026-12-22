/* eslint-env jest */
import { exists, stat } from "react-native-fs";
import TrackPlayer from "react-native-track-player";
import { touchPrefetchTrack } from "../ReaderScreen/components/AudioPlayer/utils/audioDownloader";
import { formatUrlForTrackPlayer } from "../ReaderScreen/components/AudioPlayer/utils/urlHelper";
import {
  localCopyFor,
  onLocalSwap,
  replaceActiveTrack,
  runExclusive,
  switchToLocalCopy,
} from "./localAudioSwap";

jest.mock("react-native-fs", () => ({
  exists: jest.fn(() => Promise.resolve(false)),
  stat: jest.fn(() => Promise.resolve({ size: 0 })),
}));
jest.mock("react-native-track-player", () => ({
  __esModule: true,
  default: {
    getActiveTrack: jest.fn(),
    getProgress: jest.fn(() => Promise.resolve({ position: 42 })),
    getPlayWhenReady: jest.fn(() => Promise.resolve(true)),
    load: jest.fn(() => Promise.resolve()),
    seekTo: jest.fn(() => Promise.resolve()),
    play: jest.fn(() => Promise.resolve()),
  },
}));
jest.mock("../ReaderScreen/components/AudioPlayer/utils/audioDownloader", () => ({
  getFullLocalTrackPath: (url) => `/docs/audio/${url.split("/").pop()}`,
  getFullPrefetchTrackPath: (url) => `/cache/prefetch/${url.split("/").pop()}`,
  touchPrefetchTrack: jest.fn(() => Promise.resolve()),
}));
let mockInitialized = true;
jest.mock("./TrackPlayerUtils", () => ({
  getTrackPlayerState: () => ({ isInitialized: mockInitialized }),
}));

const MB = 1024 * 1024;
const DOWNLOAD = "/docs/audio/japji.m4a";
const PREFETCH = "/cache/prefetch/japji.m4a";
const stream = { id: 7, url: "https://cdn/a/japji.m4a", trackSizeMB: 10, title: "Japji" };

// Files on disk, by path, with their sizes.
const onDisk = (files) => {
  exists.mockImplementation((path) => Promise.resolve(path in files));
  stat.mockImplementation((path) => Promise.resolve({ size: files[path] }));
};

// The player as a test sets it: `load` makes its track the one playing.
let mockActive;
beforeEach(() => {
  jest.clearAllMocks();
  mockInitialized = true;
  mockActive = stream;
  TrackPlayer.getActiveTrack.mockImplementation(() => Promise.resolve(mockActive));
  TrackPlayer.load.mockImplementation((track) => {
    mockActive = track;
    return Promise.resolve();
  });
  onDisk({});
});

describe("localCopyFor", () => {
  it("finds the download of a streaming track once it is whole", async () => {
    onDisk({ [DOWNLOAD]: 10 * MB });
    await expect(localCopyFor(stream)).resolves.toBe(DOWNLOAD);
  });

  it("takes the copy fetched for seeking when there is no whole download", async () => {
    onDisk({ [DOWNLOAD]: 2 * MB, [PREFETCH]: 10 * MB });
    await expect(localCopyFor(stream)).resolves.toBe(PREFETCH);
    expect(touchPrefetchTrack).toHaveBeenCalledWith(stream.url);
  });

  it("takes any copy on disk when the track's size is not known", async () => {
    onDisk({ [DOWNLOAD]: 1 });
    await expect(localCopyFor({ ...stream, trackSizeMB: undefined })).resolves.toBe(DOWNLOAD);
  });

  it("has nothing for a track already playing from a file, or no copy", async () => {
    onDisk({ [DOWNLOAD]: 10 * MB });
    await expect(localCopyFor({ ...stream, url: DOWNLOAD })).resolves.toBeNull();
    await expect(localCopyFor({ ...stream, url: `file://${DOWNLOAD}` })).resolves.toBeNull();
    await expect(localCopyFor(undefined)).resolves.toBeNull();
    onDisk({});
    await expect(localCopyFor(stream)).resolves.toBeNull();
  });

  it("has nothing for a clip bundled with the app, without looking on disk", async () => {
    // The player holds a require()d file's url as its asset object.
    const ting = { id: "9:ting", url: { uri: "assets_sounds_pothi_no_audio_ting" } };
    await expect(localCopyFor(ting)).resolves.toBeNull();
    expect(exists).not.toHaveBeenCalled();
  });

  it("has nothing when the disk cannot be read", async () => {
    exists.mockRejectedValue(new Error("EACCES"));
    await expect(localCopyFor(stream)).resolves.toBeNull();
  });
});

describe("switchToLocalCopy", () => {
  it("plays a streaming track from its download, where it had reached, still playing", async () => {
    onDisk({ [DOWNLOAD]: 10 * MB });
    const heard = jest.fn();
    const stop = onLocalSwap(heard);

    await expect(switchToLocalCopy()).resolves.toBe(true);
    stop();

    const local = { ...stream, url: formatUrlForTrackPlayer(DOWNLOAD) };
    expect(TrackPlayer.load).toHaveBeenCalledWith(local);
    expect(TrackPlayer.seekTo).toHaveBeenCalledWith(42);
    expect(TrackPlayer.play).toHaveBeenCalled();
    // Told before the player has it, so the highlight never sees the reload.
    expect(heard).toHaveBeenCalledWith({ track: local, position: 42 });
    expect(heard.mock.invocationCallOrder[0]).toBeLessThan(
      TrackPlayer.load.mock.invocationCallOrder[0]
    );
  });

  it("leaves a paused track paused", async () => {
    onDisk({ [DOWNLOAD]: 10 * MB });
    TrackPlayer.getPlayWhenReady.mockResolvedValueOnce(false);
    await expect(switchToLocalCopy()).resolves.toBe(true);
    expect(TrackPlayer.seekTo).toHaveBeenCalledWith(42);
    expect(TrackPlayer.play).not.toHaveBeenCalled();
  });

  it("leaves the player alone with no copy, a local track, nothing playing, or no player", async () => {
    await expect(switchToLocalCopy()).resolves.toBe(false);

    onDisk({ [DOWNLOAD]: 10 * MB });
    mockActive = { ...stream, url: DOWNLOAD };
    await expect(switchToLocalCopy()).resolves.toBe(false);

    mockActive = undefined;
    await expect(switchToLocalCopy()).resolves.toBe(false);

    mockActive = stream;
    mockInitialized = false;
    await expect(switchToLocalCopy()).resolves.toBe(false);

    expect(TrackPlayer.load).not.toHaveBeenCalled();
  });

  it("leaves a track that changed while its copy was looked for", async () => {
    onDisk({ [DOWNLOAD]: 10 * MB });
    TrackPlayer.getActiveTrack
      .mockResolvedValueOnce(stream)
      .mockResolvedValueOnce({ id: 8, url: "https://cdn/a/rehras.m4a" });
    await expect(switchToLocalCopy()).resolves.toBe(false);
    expect(TrackPlayer.load).not.toHaveBeenCalled();
  });

  it("reloads a stream once when two callers see it at once", async () => {
    onDisk({ [DOWNLOAD]: 10 * MB });
    const results = await Promise.all([switchToLocalCopy(), switchToLocalCopy()]);
    expect(results).toEqual([true, false]);
    expect(TrackPlayer.load).toHaveBeenCalledTimes(1);
  });
});

describe("replaceActiveTrack", () => {
  const local = { ...stream, url: DOWNLOAD };

  it("plays the given track in place, from the same point", async () => {
    await expect(replaceActiveTrack(local, { id: 7 })).resolves.toBe(true);
    expect(TrackPlayer.load).toHaveBeenCalledWith(local);
    expect(TrackPlayer.seekTo).toHaveBeenCalledWith(42);
  });

  it("does nothing when that file already plays, or another track does", async () => {
    mockActive = local;
    await expect(replaceActiveTrack(local)).resolves.toBe(false);
    mockActive = stream;
    await expect(replaceActiveTrack(local, { id: 8 })).resolves.toBe(false);
    expect(TrackPlayer.load).not.toHaveBeenCalled();
  });
});

describe("runExclusive", () => {
  it("runs the next operation after one that failed", async () => {
    const failed = runExclusive(() => Promise.reject(new Error("load failed")));
    const next = runExclusive(() => Promise.resolve("ran"));
    await expect(failed).rejects.toThrow("load failed");
    await expect(next).resolves.toBe("ran");
  });
});
