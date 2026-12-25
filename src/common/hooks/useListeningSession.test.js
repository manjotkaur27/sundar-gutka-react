/* eslint-env jest */
import { act, renderHook } from "@testing-library/react-native";
import { trackAudioStarted } from "@common";
import useListeningSession from "./useListeningSession";

const mockUpsertDailyActivity = jest.fn();
const mockInsertAudioSession = jest.fn();
let mockNavigation;

jest.mock("@common", () => ({
  logError: jest.fn(),
  logMessage: jest.fn(),
  trackAudioStarted: jest.fn(() => Promise.resolve()),
  trackAudioCompleted: jest.fn(() => Promise.resolve()),
}));

jest.mock("@react-navigation/native", () => ({
  useNavigation: () => mockNavigation,
}));

jest.mock("../../database/analytics", () => ({
  insertAudioSession: (...a) => mockInsertAudioSession(...a),
  upsertDailyActivity: (...a) => mockUpsertDailyActivity(...a),
  // The real one queues fn(); run it at once.
  enqueueAnalyticsWrite: (fn) => fn(),
}));

jest.mock("../../services/dashboard/syncSignal", () => ({
  requestPush: jest.fn(),
}));

const START = new Date("2026-08-20T09:00:00Z").getTime();
const at = (seconds) => jest.setSystemTime(START + seconds * 1000);

// Each saved listen, as [bani, audio id, seconds].
const sessions = () =>
  mockInsertAudioSession.mock.calls.map(([row]) => [
    row.bani_id,
    row.audio_id,
    row.duration_played,
  ]);

const BANIS = {
  2: { baniTitle: "Japji Sahib", currentPlayingId: "t2", artistId: "a1", artistName: "Bhai A" },
  4: { baniTitle: "Jaap Sahib", currentPlayingId: "t4", artistId: "a2", artistName: "Bhai B" },
};

const mountPlayer = (initialProps) =>
  renderHook(
    ({ baniId, playing }) => useListeningSession({ baniId, ...BANIS[baniId], isPlaying: playing }),
    { initialProps }
  );

describe("useListeningSession", () => {
  let listeners;

  beforeEach(() => {
    jest.clearAllMocks();
    listeners = {};
    mockNavigation = {
      addListener: (event, cb) => {
        listeners[event] = cb;
        return () => {};
      },
    };
    jest.useFakeTimers();
    at(0);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("saves one listen of a bani, paused and played again, as the screen is left", () => {
    const { rerender } = mountPlayer({ baniId: 2, playing: true });
    at(60);
    rerender({ baniId: 2, playing: false });
    at(100);
    rerender({ baniId: 2, playing: true });
    at(130);
    act(() => listeners.blur());

    expect(sessions()).toEqual([[2, "t2", 90]]);
    expect(mockUpsertDailyActivity).toHaveBeenCalledWith({
      date: "2026-08-20",
      reading_seconds_delta: 0,
      listening_seconds_delta: 90,
    });
    expect(trackAudioStarted).toHaveBeenCalledTimes(1);
  });

  it("credits each bani its own time as the audio plays on from one to the next", () => {
    const { rerender, unmount } = mountPlayer({ baniId: 2, playing: true });
    at(300);
    rerender({ baniId: 4, playing: true });
    at(420);
    unmount();

    expect(sessions()).toEqual([
      [2, "t2", 300],
      [4, "t4", 120],
    ]);
    expect(trackAudioStarted.mock.calls).toEqual([
      ["t2", "Japji Sahib", "Bhai A"],
      ["t4", "Jaap Sahib", "Bhai B"],
    ]);
  });

  it("credits a bani moved to while paused only once it plays", () => {
    const { rerender, unmount } = mountPlayer({ baniId: 2, playing: true });
    at(50);
    rerender({ baniId: 2, playing: false });
    at(80);
    rerender({ baniId: 4, playing: false });
    at(200);
    rerender({ baniId: 4, playing: true });
    at(230);
    unmount();

    expect(sessions()).toEqual([
      [2, "t2", 50],
      [4, "t4", 30],
    ]);
  });

  it("saves nothing when nothing played", () => {
    const { rerender, unmount } = mountPlayer({ baniId: 2, playing: false });
    at(60);
    rerender({ baniId: 4, playing: false });
    unmount();

    expect(mockInsertAudioSession).not.toHaveBeenCalled();
    expect(trackAudioStarted).not.toHaveBeenCalled();
  });
});
