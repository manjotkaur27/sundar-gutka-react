/* eslint-env jest */
import {
  NO_AUDIO_SHARE,
  buildPothiPlaylist,
  chooseTrack,
  clockAt,
  isNoAudioId,
  locateOnTimeline,
  pothiAudioSeconds,
  pothiTimeline,
  queueIdFor,
  resumePointFor,
  roundedMinutes,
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

describe("pothiTimeline", () => {
  // 180 s of audio, so each bani without any takes 4.5 s of the bar.
  const slice = 180 * NO_AUDIO_SHARE;

  it("puts every bani on the bar, a bani without audio as a slice the clock does not count", () => {
    expect(pothiTimeline(entries)).toEqual({
      parts: [
        { index: 0, start: 0, length: 100, hasAudio: true, clockStart: 0 },
        { index: 1, start: 100, length: 50, hasAudio: true, clockStart: 100 },
        { index: 2, start: 150, length: slice, hasAudio: false, clockStart: 150 },
        { index: 3, start: 150 + slice, length: 30, hasAudio: true, clockStart: 150 },
        { index: 4, start: 180 + slice, length: slice, hasAudio: false, clockStart: 180 },
      ],
      total: 180 + 2 * slice,
      audioTotal: 180,
    });
  });

  it("uses the playing bani's decoded length", () => {
    const timeline = pothiTimeline(entries, { index: 1, length: 52 });
    expect(timeline.audioTotal).toBe(182);
    expect(timeline.parts[2].clockStart).toBe(152);
  });

  it("has no length for a pothi with no audio", () => {
    expect(pothiTimeline([{ track: null }]).total).toBe(0);
    expect(pothiTimeline(undefined)).toEqual({ parts: [], total: 0, audioTotal: 0 });
  });
});

describe("locateOnTimeline and clockAt", () => {
  const timeline = pothiTimeline(entries);
  const slice = 180 * NO_AUDIO_SHARE;

  it("finds the bani a point on the bar falls in, by entry index, and how far into it", () => {
    expect(locateOnTimeline(timeline, 40)).toEqual({ index: 0, offset: 40 });
    expect(locateOnTimeline(timeline, 100)).toEqual({ index: 1, offset: 0 });
    expect(locateOnTimeline(timeline, 152)).toEqual({ index: 2, offset: 2 });
    expect(locateOnTimeline(timeline, 160 + slice)).toEqual({ index: 3, offset: 10 });
  });

  it("clamps a point to the bar, and has nothing for an empty one", () => {
    expect(locateOnTimeline(timeline, -5)).toEqual({ index: 0, offset: 0 });
    expect(locateOnTimeline(timeline, "bad")).toEqual({ index: 0, offset: 0 });
    expect(locateOnTimeline(timeline, 9999).index).toBe(4);
    expect(locateOnTimeline({ parts: [], total: 0 }, 10)).toBeNull();
  });

  it("counts only audio on the clock, the same anywhere in a slice", () => {
    expect(clockAt(timeline, 40)).toBe(40);
    expect(clockAt(timeline, 151)).toBe(150);
    expect(clockAt(timeline, 154)).toBe(150);
    expect(clockAt(timeline, 160 + slice)).toBe(160);
    expect(clockAt({ parts: [], total: 0 }, 10)).toBe(0);
  });
});

describe("queue ids and resumePointFor", () => {
  const entry = (baniId, id) => ({ baniId, track: id ? { id } : null });
  const pothi = [
    entry(2, "a"),
    entry(4, "b"),
    entry(6, "c"),
    entry(9, null),
    entry(10, "d"),
    entry(11, "e"),
  ];

  it("names a recording by bani and track, and a bani without one by its ting", () => {
    expect(queueIdFor(pothi[1])).toBe("4:b");
    expect(queueIdFor(pothi[3])).toBe("9:ting");
    expect(isNoAudioId("9:ting")).toBe(true);
    expect(isNoAudioId("4:b")).toBe(false);
    expect(isNoAudioId(undefined)).toBe(false);
  });

  it("takes up the saved bani at its point", () => {
    expect(resumePointFor(pothi, { trackId: "6:c", position: 42 })).toEqual({
      atEntry: 2,
      position: 42,
    });
    expect(resumePointFor(pothi, { trackId: "11:e", position: 5 })).toEqual({
      atEntry: 5,
      position: 5,
    });
  });

  it("takes up a bani left during its ting with the ting", () => {
    expect(resumePointFor(pothi, { trackId: "9:ting", position: 3 })).toEqual({
      atEntry: 3,
      position: 0,
    });
    expect(resumePointFor(pothi, { trackId: "77:ting", position: 3 })).toBeNull();
  });

  it("starts a bani whose Sevadar has changed from its top", () => {
    expect(resumePointFor(pothi, { trackId: "4:old", position: 42 })).toEqual({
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
