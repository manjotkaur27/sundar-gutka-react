/* eslint-env jest */
import formatClock from "./formatClock";
import mapManifestItems from "./manifestTracks";
import { sanitizeDuration, shownDuration } from "./trackDuration";

describe("formatClock", () => {
  it("reads m:ss under an hour and h:mm:ss from an hour up", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(65.9)).toBe("1:05");
    expect(formatClock(3600)).toBe("1:00:00");
    expect(formatClock(5530)).toBe("1:32:10");
  });

  it("reads 0:00 for anything that is not a finite, non-negative number", () => {
    expect(formatClock(-5)).toBe("0:00");
    expect(formatClock(NaN)).toBe("0:00");
    expect(formatClock(undefined)).toBe("0:00");
    expect(formatClock("abc")).toBe("0:00");
  });
});

describe("sanitizeDuration", () => {
  it("keeps a positive length and caps a corrupt spike at twelve hours", () => {
    expect(sanitizeDuration(90)).toBe(90);
    expect(sanitizeDuration("90")).toBe(90);
    expect(sanitizeDuration(1e9)).toBe(12 * 60 * 60);
  });

  it("is 0 for no length", () => {
    expect(sanitizeDuration(0)).toBe(0);
    expect(sanitizeDuration(-1)).toBe(0);
    expect(sanitizeDuration(undefined)).toBe(0);
  });
});

describe("shownDuration", () => {
  it("shows the native length when it agrees with the catalogue", () => {
    expect(shownDuration(605, 600)).toBe(605);
  });

  it("shows the catalogue's length when the native one runs well past it", () => {
    // A trimmed file whose edit list still names the full recording.
    expect(shownDuration(1800, 600)).toBe(600);
  });

  it("shows the native length when the catalogue has none, and 0 before either", () => {
    expect(shownDuration(300, undefined)).toBe(300);
    expect(shownDuration(0, 600)).toBe(0);
  });
});

describe("mapManifestItems", () => {
  const item = {
    track_id: 7,
    artist_id: 3,
    track_url: "https://cdn/a/japji.m4a",
    artist_name: "Bhai A",
    track_length_seconds: 1200,
    track_size_mb: 9.5,
  };

  it("turns an API item into the player's track", () => {
    expect(mapManifestItems([item])).toEqual([
      {
        id: 7,
        track_id: 7,
        artistID: 3,
        audioUrl: "https://cdn/a/japji.m4a",
        remoteUrl: "https://cdn/a/japji.m4a",
        displayName: "Bhai A",
        trackLengthSec: 1200,
        trackSizeMB: 9.5,
        lyricsUrl: "https://cdn/a/japji.json",
        isLocallyDownloaded: false,
      },
    ]);
  });

  it("uses the lyrics URL the backend sends, even a null one", () => {
    expect(mapManifestItems([{ ...item, lyrics_url: "https://x/l.json" }])[0].lyricsUrl).toBe(
      "https://x/l.json"
    );
    expect(mapManifestItems([{ ...item, lyrics_url: null }])[0].lyricsUrl).toBeNull();
  });

  it("drops items with no file, and is empty for no items", () => {
    expect(mapManifestItems([null, { ...item, track_url: "" }])).toEqual([]);
    expect(mapManifestItems(undefined)).toEqual([]);
    expect(mapManifestItems([])).toEqual([]);
  });
});
