/* eslint-env jest */
import { clearNowPlaying, nowPlayingFor, setNowPlaying } from "./nowPlaying";

const pothiOwner = {
  matches: (track) => track.album === "Morning",
  screen: { kind: "pothi", pothi: { id: "p1", title: "Morning", banis: [] } },
};
const baniOwner = {
  matches: (track) => !track.album && track.title === "ਜਪੁ ਜੀ ਸਾਹਿਬ",
  screen: { kind: "bani", id: 2, title: "jpu jI swihb" },
};

afterEach(() => {
  clearNowPlaying("pothi-p1");
  clearNowPlaying("bani-2");
});

describe("nowPlaying", () => {
  it("gives the screen whose audio the player holds, whichever was opened last", () => {
    setNowPlaying("pothi-p1", pothiOwner);
    setNowPlaying("bani-2", baniOwner);
    expect(nowPlayingFor({ id: "2:a", album: "Morning" })).toBe(pothiOwner);
    expect(nowPlayingFor({ id: "a", title: "ਜਪੁ ਜੀ ਸਾਹਿਬ" })).toBe(baniOwner);
  });

  it("gives nothing for a track no screen owns, or no track", () => {
    setNowPlaying("pothi-p1", pothiOwner);
    expect(nowPlayingFor({ id: "7", title: "other" })).toBeNull();
    expect(nowPlayingFor(null)).toBeNull();
  });

  it("forgets a screen that is cleared", () => {
    setNowPlaying("pothi-p1", pothiOwner);
    clearNowPlaying("pothi-p1");
    expect(nowPlayingFor({ id: "2:a", album: "Morning" })).toBeNull();
  });

  it("prefers the newest of two screens that both match", () => {
    const again = { ...pothiOwner, screen: { kind: "pothi", pothi: { id: "p2" } } };
    setNowPlaying("pothi-p1", pothiOwner);
    setNowPlaying("pothi-p2", again);
    expect(nowPlayingFor({ id: "2:a", album: "Morning" })).toBe(again);
    clearNowPlaying("pothi-p2");
  });

  it("treats a matcher that throws as no match", () => {
    setNowPlaying("bani-9", {
      matches: () => {
        throw new Error("bad");
      },
      screen: { kind: "bani", id: 9, title: "x" },
    });
    expect(nowPlayingFor({ id: "1" })).toBeNull();
    clearNowPlaying("bani-9");
  });

  it("keeps a bounded number of screens, dropping the oldest", () => {
    setNowPlaying("pothi-p1", pothiOwner);
    for (let n = 0; n < 25; n += 1) {
      setNowPlaying(`bani-x${n}`, { matches: () => false, screen: { kind: "bani", id: n } });
    }
    expect(nowPlayingFor({ id: "2:a", album: "Morning" })).toBeNull();
    for (let n = 0; n < 25; n += 1) clearNowPlaying(`bani-x${n}`);
  });
});
