/* eslint-env jest */
import {
  audioRunFrom,
  buildPothiPlaylist,
  chooseTrack,
  locateOnTimeline,
  missingAfterRun,
  pothiAudioSeconds,
  queueIdFor,
  resumePointFor,
  roundedMinutes,
  runTimeline,
  tracksForBani,
} from "./pothiPlaylist";

// Which recordings a bani has at a length is the audio API's rule, covered by
// its own suite; here the catalogue entry for a bani IS its list of items.
jest.mock("../../services/audioApi", () => ({
  selectTracksForBani: (groups) => groups ?? [],
}));
jest.mock("../../ReaderScreen/components/AudioPlayer/utils/audioDownloader", () => ({
  AUDIO_DIRECTORY_PATH: "/audio",
  getLocalTrackPath: (url) => url.split("/").slice(-2).join("/"),
}));

const item = (trackId, artistId, url, seconds = 60) => ({
  track_id: trackId,
  artist_id: artistId,
  track_url: url,
  artist_name: `Reciter ${artistId}`,
  track_length_seconds: seconds,
});

const catalog = {
  2: {
    groups: [
      item("t2a", 1, "https://cdn/a/japji.m4a", 1200),
      item("t2b", 2, "https://cdn/b/japji.m4a"),
    ],
  },
  4: { groups: [item("t4a", 1, "https://cdn/a/jaap.m4a", 1170)] },
  // 9 has no recording at all.
};

describe("tracksForBani", () => {
  it("lists each recording of the bani with no local file when none is downloaded", () => {
    const tracks = tracksForBani({ catalog, audioManifest: {}, baniId: 2, baniLength: "LONG" });
    expect(tracks.map((t) => [t.id, t.displayName, t.localPath])).toEqual([
      ["t2a", "Reciter 1", null],
      ["t2b", "Reciter 2", null],
    ]);
  });

  it("points at the downloaded file only when it is the same file the catalogue names", () => {
    const audioManifest = {
      2: [
        { id: "t2a", remoteUrl: "https://cdn/a/japji.m4a", audioUrl: "a/japji.m4a" },
        // Same track id, another length's file: must not stand in for this one.
        { id: "t2b", remoteUrl: "https://cdn/b/japji-short.m4a", audioUrl: "b/japji-short.m4a" },
      ],
    };
    const [first, second] = tracksForBani({
      catalog,
      audioManifest,
      baniId: 2,
      baniLength: "LONG",
    });
    expect(first.localPath).toBe("/audio/a/japji.m4a");
    expect(first.isLocallyDownloaded).toBe(true);
    expect(second.localPath).toBeNull();
  });

  it("points at a file downloaded from a pothi, which only the download registry records", () => {
    const [first, second] = tracksForBani({
      catalog,
      audioManifest: {},
      // Another length's file of the second recording: not this one.
      downloadRegistry: { "a/japji.m4a": {}, "b/japji-short.m4a": {} },
      baniId: 2,
      baniLength: "LONG",
    });
    expect(first.localPath).toBe("/audio/a/japji.m4a");
    expect(first.isLocallyDownloaded).toBe(true);
    expect(second.localPath).toBeNull();
  });

  it("is empty for a bani the catalogue does not hold", () => {
    expect(tracksForBani({ catalog, audioManifest: {}, baniId: 9, baniLength: "LONG" })).toEqual(
      []
    );
  });
});

describe("chooseTrack", () => {
  const tracks = [
    { id: "a", artistID: 1 },
    { id: "b", artistID: 2 },
  ];

  it("takes the reciter the user chose for the bani", () => {
    expect(chooseTrack(tracks, "2").id).toBe("b");
  });

  it("falls back to the first reciter when the choice is absent or gone", () => {
    expect(chooseTrack(tracks, null).id).toBe("a");
    expect(chooseTrack(tracks, 99).id).toBe("a");
  });

  it("is null when the bani has no recording", () => {
    expect(chooseTrack([], 1)).toBeNull();
    expect(chooseTrack(undefined, 1)).toBeNull();
  });
});

describe("buildPothiPlaylist", () => {
  it("gives one entry per bani in the pothi's order, null where there is no recording", () => {
    const entries = buildPothiPlaylist({
      baniIds: [4, 9, 2],
      catalog,
      audioManifest: {},
      defaultAudio: { 2: { artistID: 2 } },
      baniLength: "LONG",
    });
    expect(entries.map((e) => [e.baniId, e.track?.id ?? null])).toEqual([
      [4, "t4a"],
      [9, null],
      [2, "t2b"],
    ]);
  });

  it("plays a downloaded recording from the phone", () => {
    const [entry] = buildPothiPlaylist({
      baniIds: [4],
      catalog,
      audioManifest: {},
      downloadRegistry: { "a/jaap.m4a": {} },
      defaultAudio: {},
      baniLength: "LONG",
    });
    expect(entry.track.localPath).toBe("/audio/a/jaap.m4a");
  });

  it("is empty with no banis", () => {
    expect(buildPothiPlaylist({ baniIds: undefined, catalog })).toEqual([]);
  });
});

const entries = [
  { track: { trackLengthSec: 100 } },
  { track: { trackLengthSec: 50 } },
  { track: null },
  { track: { trackLengthSec: 30 } },
  { track: null },
];

describe("audioRunFrom", () => {
  it("runs from the first bani with audio through each one after it that has audio", () => {
    expect(audioRunFrom(entries, 0)).toEqual([0, 1]);
  });

  it("skips ahead to the next bani with audio", () => {
    expect(audioRunFrom(entries, 2)).toEqual([3]);
  });

  it("is empty when nothing from there on has audio", () => {
    expect(audioRunFrom(entries, 4)).toEqual([]);
    expect(audioRunFrom([], 0)).toEqual([]);
  });

  it("treats a negative start as the first bani", () => {
    expect(audioRunFrom(entries, -3)).toEqual([0, 1]);
  });
});

describe("missingAfterRun", () => {
  it("names the bani without audio the run stops at", () => {
    expect(missingAfterRun(entries, [0, 1])).toBe(2);
    expect(missingAfterRun(entries, [3])).toBe(4);
  });

  it("is null when the run ends the pothi, or there is no run", () => {
    expect(missingAfterRun(entries.slice(0, 2), [0, 1])).toBeNull();
    expect(missingAfterRun(entries, [])).toBeNull();
    expect(missingAfterRun(entries, null)).toBeNull();
  });
});

describe("pothiAudioSeconds and roundedMinutes", () => {
  it("adds up the length of every bani with a recording", () => {
    expect(pothiAudioSeconds(entries)).toBe(180);
    expect(pothiAudioSeconds([{ track: { trackLengthSec: "bad" } }])).toBe(0);
    expect(pothiAudioSeconds(undefined)).toBe(0);
  });

  it("rounds to whole minutes, never showing 0 for a recording that exists", () => {
    expect(roundedMinutes(0)).toBe(0);
    expect(roundedMinutes(10)).toBe(1);
    expect(roundedMinutes(3599)).toBe(60);
  });
});

describe("runTimeline", () => {
  const run = [0, 1];

  it("places each bani of a run on one clock, in queue order", () => {
    expect(runTimeline(entries, run)).toEqual({
      parts: [
        { index: 0, start: 0, length: 100 },
        { index: 1, start: 100, length: 50 },
      ],
      total: 150,
    });
  });

  it("uses the playing bani's decoded length when it has one", () => {
    expect(runTimeline(entries, run, { index: 0, length: 102 }).parts[1].start).toBe(102);
    expect(runTimeline(entries, run, { index: 0, length: 0 }).total).toBe(150);
  });

  it("is empty with no run", () => {
    expect(runTimeline(entries, [])).toEqual({ parts: [], total: 0 });
    expect(runTimeline(entries, null)).toEqual({ parts: [], total: 0 });
  });
});

describe("locateOnTimeline", () => {
  const timeline = runTimeline(entries, [0, 1]);

  it("finds the bani a point falls in and how far into it", () => {
    expect(locateOnTimeline(timeline, 40)).toEqual({ queueIndex: 0, offset: 40 });
    expect(locateOnTimeline(timeline, 100)).toEqual({ queueIndex: 1, offset: 0 });
    expect(locateOnTimeline(timeline, 120)).toEqual({ queueIndex: 1, offset: 20 });
  });

  it("clamps a point to the run", () => {
    expect(locateOnTimeline(timeline, -5)).toEqual({ queueIndex: 0, offset: 0 });
    expect(locateOnTimeline(timeline, 999)).toEqual({ queueIndex: 1, offset: 50 });
    expect(locateOnTimeline(timeline, "bad")).toEqual({ queueIndex: 0, offset: 0 });
  });

  it("is null for an empty run", () => {
    expect(locateOnTimeline({ parts: [], total: 0 }, 10)).toBeNull();
  });
});

describe("resumePointFor", () => {
  const entry = (baniId, id) => ({ baniId, track: id ? { id } : null });
  // Two runs: banis 2, 4, 6, then a bani without audio, then 10 and 11.
  const pothi = [
    entry(2, "a"),
    entry(4, "b"),
    entry(6, "c"),
    entry(9, null),
    entry(10, "d"),
    entry(11, "e"),
  ];

  it("names a recording by bani and track, as the queue does", () => {
    expect(queueIdFor(pothi[1])).toBe("4:b");
  });

  it("takes up the saved bani at its point, in the run it belongs to", () => {
    expect(resumePointFor(pothi, { trackId: "6:c", position: 42 })).toEqual({
      fromEntry: 0,
      atEntry: 2,
      position: 42,
    });
    expect(resumePointFor(pothi, { trackId: "11:e", position: 5 })).toEqual({
      fromEntry: 4,
      atEntry: 5,
      position: 5,
    });
  });

  it("starts a bani whose Sevadar has changed from its top", () => {
    expect(resumePointFor(pothi, { trackId: "4:old", position: 42 })).toEqual({
      fromEntry: 0,
      atEntry: 1,
      position: 0,
    });
  });

  it("has nothing for a bani gone from the pothi, or without audio now, or no save", () => {
    expect(resumePointFor(pothi, { trackId: "77:x", position: 1 })).toBeNull();
    expect(resumePointFor(pothi, { trackId: "9:x", position: 1 })).toBeNull();
    expect(resumePointFor(pothi, undefined)).toBeNull();
    expect(resumePointFor([], { trackId: "4:b", position: 1 })).toBeNull();
  });

  it("never resumes before a bani's start", () => {
    expect(resumePointFor(pothi, { trackId: "2:a", position: -3 }).position).toBe(0);
  });
});
