/* eslint-env jest */
import { AppState } from "react-native";
import { requestPush } from "../services/dashboard/syncSignal";
import { trackAudioCompleted, trackAudioStarted } from "./firebase/analytics";
import startListeningRecorder, { SAVE_EVERY_MS } from "./listeningRecorder";
import { clearNowPlaying, setNowPlaying } from "./nowPlaying";

const mockListeners = {};
const mockPlayer = { track: null };

jest.mock("react-native-track-player", () => ({
  __esModule: true,
  default: {
    addEventListener: jest.fn((event, handler) => {
      mockListeners[event] = handler;
      return { remove: jest.fn() };
    }),
    getActiveTrack: jest.fn(() => Promise.resolve(mockPlayer.track)),
  },
  Event: {
    PlaybackProgressUpdated: "progress",
    PlaybackState: "state",
    PlaybackActiveTrackChanged: "track-changed",
    PlaybackQueueEnded: "queue-ended",
  },
  State: {
    Playing: "playing",
    Paused: "paused",
    Stopped: "stopped",
    Ended: "ended",
    None: "none",
    Error: "error",
    Buffering: "buffering",
  },
}));

let mockRowId = 0;
let mockAccount = "anon";
const mockInsert = jest.fn(() => {
  mockRowId += 1;
  return Promise.resolve({ insertId: mockRowId });
});
const mockAdd = jest.fn(() => Promise.resolve());
const mockDay = jest.fn(() => Promise.resolve());
jest.mock("../database/analytics", () => ({
  insertAudioSession: (...a) => mockInsert(...a),
  addAudioSessionSeconds: (...a) => mockAdd(...a),
  upsertDailyActivity: (...a) => mockDay(...a),
  currentAccountKey: () => mockAccount,
}));
jest.mock("../services/dashboard/syncSignal", () => ({ requestPush: jest.fn() }));
jest.mock("./firebase/analytics", () => ({
  trackAudioStarted: jest.fn(() => Promise.resolve()),
  trackAudioCompleted: jest.fn(() => Promise.resolve()),
}));
jest.mock("./firebase/crashlytics", () => ({ logError: jest.fn(), logMessage: jest.fn() }));

// TZ is pinned to UTC by jest.config.js, so local time is UTC here.
const START = new Date("2026-08-20T09:00:00Z").getTime();
let now = START;
const at = (seconds) => {
  now = START + seconds * 1000;
};

// Lets the recorder's writes, which run one after another, finish.
const settle = () =>
  new Promise((resolve) => {
    setImmediate(resolve);
  });

const fire = async (event, payload = {}) => {
  mockListeners[event]?.(payload);
  await settle();
};
const play = () => fire("state", { state: "playing" });
const pause = () => fire("state", { state: "paused" });
const progress = () => fire("progress", { position: 1 });
const changeTrack = (track) => {
  mockPlayer.track = track;
  return fire("track-changed", { track });
};

// What the listening history holds: each listen's row, as [bani, seconds].
const history = () => {
  const rows = mockInsert.mock.calls.map(([row], i) => ({
    id: i + 1,
    bani: row.bani_id,
    seconds: row.duration_played,
  }));
  mockAdd.mock.calls.forEach(([id, seconds]) => {
    rows.find((row) => row.id === id).seconds += seconds;
  });
  return rows.map(({ bani, seconds }) => [bani, seconds]);
};
// The day's listening, as { date: seconds }.
const days = () =>
  mockDay.mock.calls.reduce((byDay, [row]) => {
    expect(row.reading_seconds_delta).toBe(0);
    return { ...byDay, [row.date]: (byDay[row.date] ?? 0) + row.listening_seconds_delta };
  }, {});

const JAPJI = { id: 77, title: "ਜਪੁਜੀ ਸਾਹਿਬ", artist: "Bhai A" };
const POTHI_JAAP = { id: "4:t4", pothiId: "p1", title: "ਜਾਪੁ ਸਾਹਿਬ", artist: "Bhai B" };
const POTHI_TING = { id: "9:ting", pothiId: "p1", title: "ਬਾਣੀ 9" };
const POTHI_REHRAS = { id: "21:t21", pothiId: "p1", title: "ਰਹਿਰਾਸ ਸਾਹਿਬ", artist: "Bhai C" };

const ownBani = () =>
  setNowPlaying("bani-77", {
    matches: (track) => track.id === 77,
    listenFor: (track) => ({
      baniId: 77,
      baniTitle: "ਜਪੁਜੀ ਸਾਹਿਬ",
      audioId: track.id,
      artistId: "a1",
      artistName: track.artist,
    }),
  });
const ownPothi = () =>
  setNowPlaying("pothi-p1", {
    matches: (track) => track.pothiId === "p1",
    listenFor: (track) => {
      const [baniId, audioId] = track.id.split(":");
      if (audioId === "ting") return null;
      return { baniId: Number(baniId), baniTitle: track.title, audioId, artistId: null };
    },
  });

let mockAppStateListener;
let stop;
let spies;

beforeEach(() => {
  jest.clearAllMocks();
  mockRowId = 0;
  mockAccount = "anon";
  mockPlayer.track = null;
  at(0);
  spies = [
    jest.spyOn(Date, "now").mockImplementation(() => now),
    jest.spyOn(AppState, "addEventListener").mockImplementation((event, listener) => {
      mockAppStateListener = listener;
      return { remove: jest.fn() };
    }),
  ];
  stop = startListeningRecorder();
});

afterEach(() => {
  stop();
  clearNowPlaying("bani-77");
  clearNowPlaying("pothi-p1");
  spies.forEach((spy) => spy.mockRestore());
});

describe("listeningRecorder", () => {
  it("saves a bani's listen as it plays, one row that grows", async () => {
    ownBani();
    await changeTrack(JAPJI);
    await play();
    at(4);
    await progress();
    expect(mockInsert).not.toHaveBeenCalled();
    at(12);
    await progress();
    expect(history()).toEqual([[77, 12]]);
    at(24);
    await progress();
    at(30);
    await pause();

    expect(history()).toEqual([[77, 30]]);
    expect(mockInsert).toHaveBeenCalledTimes(1);
    expect(mockInsert.mock.calls[0][0]).toMatchObject({
      audio_id: 77,
      bani_title: "ਜਪੁਜੀ ਸਾਹਿਬ",
      artist_id: "a1",
      artist_name: "Bhai A",
    });
    expect(days()).toEqual({ "2026-08-20": 30 });
    expect(requestPush).toHaveBeenCalledWith("listening-session");
    expect(trackAudioStarted).toHaveBeenCalledTimes(1);
  });

  it("keeps counting with the screen gone and the app in the background", async () => {
    ownBani();
    await changeTrack(JAPJI);
    await play();
    at(5);
    mockAppStateListener("background");
    await settle();
    // Saved as the app went, in case it never comes back.
    expect(history()).toEqual([[77, 5]]);
    expect(requestPush).toHaveBeenCalledTimes(1);

    // The screen that played it is gone; the audio plays on.
    clearNowPlaying("bani-77");
    ownBani();
    for (let s = 7; s <= 61; s += 2) {
      at(s);
      // eslint-disable-next-line no-await-in-loop
      await progress();
    }
    // Saved every few seconds, so a closed app loses at most that.
    expect(history()[0][1]).toBeGreaterThanOrEqual(61 - SAVE_EVERY_MS / 1000);
    at(65);
    await pause();
    expect(history()).toEqual([[77, 65]]);
  });

  it("credits each bani of a pothi its own time, and its ting none", async () => {
    ownPothi();
    await changeTrack(POTHI_JAAP);
    await play();
    at(40);
    await changeTrack(POTHI_TING);
    at(46.5);
    await changeTrack(POTHI_REHRAS);
    at(70);
    await fire("state", { state: "ended" });
    await fire("queue-ended", { track: 2 });

    expect(history()).toEqual([
      [4, 40],
      [21, 24],
    ]);
    expect(days()).toEqual({ "2026-08-20": 64 });
    expect(trackAudioStarted).toHaveBeenCalledTimes(2);
    expect(trackAudioCompleted.mock.calls).toEqual([
      [40, null],
      [24, null],
    ]);
  });

  it("does not count buffering, but keeps it one listen", async () => {
    ownBani();
    await changeTrack(JAPJI);
    await play();
    at(8);
    await fire("state", { state: "buffering" });
    at(20);
    await play();
    at(26);
    await pause();
    expect(history()).toEqual([[77, 14]]);
  });

  it("is one listen when the same track is loaded again from its download", async () => {
    ownBani();
    await changeTrack(JAPJI);
    await play();
    at(15);
    await changeTrack({ ...JAPJI, url: "file:///japji.m4a" });
    at(25);
    await pause();
    expect(history()).toEqual([[77, 25]]);
  });

  it("takes up audio already playing when it hears only its progress", async () => {
    ownBani();
    mockPlayer.track = JAPJI;
    await progress();
    at(20);
    await pause();
    expect(history()).toEqual([[77, 20]]);
  });

  it("holds time played before the screen claimed the track, and credits it once claimed", async () => {
    await changeTrack(JAPJI);
    await play();
    at(12);
    await progress();
    expect(mockInsert).not.toHaveBeenCalled();
    ownBani();
    at(18);
    await pause();
    expect(history()).toEqual([[77, 18]]);
  });

  it("records nothing for audio no screen claims", async () => {
    await changeTrack({ id: "preview" });
    await play();
    at(30);
    await pause();
    await changeTrack(null);
    expect(mockInsert).not.toHaveBeenCalled();
    expect(mockDay).not.toHaveBeenCalled();
    expect(trackAudioCompleted).not.toHaveBeenCalled();
  });

  it("credits a listen past midnight to both days", async () => {
    const before = new Date("2026-08-20T23:50:00Z").getTime();
    now = before;
    ownBani();
    await changeTrack(JAPJI);
    await play();
    now = new Date("2026-08-21T00:06:00Z").getTime();
    await pause();
    expect(days()).toEqual({ "2026-08-20": 600, "2026-08-21": 360 });
    expect(history()).toEqual([[77, 960]]);
  });

  it("starts a new row when the account changes mid-listen", async () => {
    ownBani();
    await changeTrack(JAPJI);
    await play();
    at(12);
    await progress();
    mockAccount = "acct-1";
    at(24);
    await progress();
    expect(history()).toEqual([
      [77, 12],
      [77, 12],
    ]);
  });
});
