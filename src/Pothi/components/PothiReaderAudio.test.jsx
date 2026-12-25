/* eslint-env jest */
/* eslint-disable react/jsx-props-no-spreading */
import React from "react";

import { act, render, waitFor } from "@testing-library/react-native";

import useListeningSession from "@common/hooks/useListeningSession";
import { nowPlayingFor } from "@common/nowPlaying";

import requestBaniAudio from "../../ReaderScreen/components/AudioPlayer/utils/requestBaniAudio";
import { clearQueuedPothi, queuedPothiSnapshot, setQueuedPothi } from "../audio/queuedPothi";
import usePothiDownloads from "../audio/usePothiDownloads";

import PothiReaderAudio from "./PothiReaderAudio";

let mockState;
const mockDispatch = jest.fn();
jest.mock("react-redux", () => ({
  useSelector: (select) => select(mockState),
  useDispatch: () => mockDispatch,
}));
let mockFocused = true;
jest.mock("@react-navigation/native", () => ({ useIsFocused: () => mockFocused }));
jest.mock("react-native-track-player", () => ({
  __esModule: true,
  default: { setRate: jest.fn(() => Promise.resolve()) },
}));
jest.mock("@common", () => ({
  actions: {
    toggleAudio: (value) => ({ type: "TOGGLE_AUDIO", value }),
    setAudioProgress: (baniId, trackId, position) => ({
      type: "SET_AUDIO_PROGRESS",
      payload: { baniId, trackId, position },
    }),
    clearAudioProgress: (baniId) => ({ type: "CLEAR_AUDIO_PROGRESS", payload: { baniId } }),
  },
}));
jest.mock("@common/reminders/title", () => ({ baniName: (bani) => bani?.gurmukhiUni ?? "" }));
jest.mock("../../ReaderScreen/components/AudioPlayer/hooks", () => ({
  useAudioSyncScroll: jest.fn(),
}));
jest.mock("../../ReaderScreen/components/AudioPlayer/utils/requestBaniAudio", () => jest.fn());
// The listening record is covered by its own suite.
jest.mock("@common/hooks/useListeningSession", () => jest.fn());
jest.mock("../audio/pothiPlaylist", () => ({
  buildPothiPlaylist: ({ baniIds }) =>
    baniIds.map((baniId) => ({
      baniId,
      track:
        baniId === 9
          ? null
          : { id: `t${baniId}`, lyricsUrl: "l", artistID: 7, displayName: "Bhai A" },
    })),
  queueIdFor: (entry) => `${entry.baniId}:${entry.track ? entry.track.id : "ting"}`,
  resumePointFor: (entries, saved) => (saved ? { saved } : null),
}));
jest.mock(
  "../hooks/usePothiBanis",
  () => (ids) => ids.map((id) => ({ id, gurmukhiUni: `ਬਾਣੀ ${id}` }))
);
// The player hook is covered by its own suite; the test drives its state.
let mockPlayer;
jest.mock("../audio/usePothiPlayer", () => () => mockPlayer);
// Downloads are covered by their own suite.
const mockDownloads = [{ trackKey: "a/t2.m4a" }];
jest.mock("../audio/usePothiDownloads", () => jest.fn(() => mockDownloads));
jest.mock("./PothiPlayer", () => {
  const { View } = require("react-native");
  return (props) => <View testID="pothi-player" {...props} />;
});

const pothi = { id: "p1", title: "My pothi", banis: [{ id: 2 }, { id: 9 }, { id: 4 }] };

const makeNavigation = () => {
  const listeners = {};
  return {
    addListener: jest.fn((event, handler) => {
      listeners[event] = handler;
      return () => delete listeners[event];
    }),
    fire: (event) => listeners[event]?.(),
  };
};

const mount = (props = {}) => {
  const navigation = makeNavigation();
  const postMessage = jest.fn();
  const element = (extra) => (
    <PothiReaderAudio
      pothi={pothi}
      autoplay={false}
      webViewRef={{ current: { postMessage } }}
      navigation={navigation}
      pageLoadTick={0}
      pageReady
      liftStyle={{}}
      onActivity={jest.fn()}
      {...props}
      {...extra}
    />
  );
  const screen = render(element());
  return { screen, navigation, postMessage, rerender: (extra) => screen.rerender(element(extra)) };
};

const jumps = (postMessage) =>
  postMessage.mock.calls.map(([m]) => JSON.parse(m)).filter((m) => m.bookmark);

beforeEach(() => {
  jest.clearAllMocks();
  mockFocused = true;
  mockState = { isAudio: false, isAudioFeatureEnabled: true, isAudioAutoPlay: false };
  mockPlayer = {
    currentEntryIndex: null,
    noAudioAt: null,
    isActive: false,
    isPlaying: false,
    progress: { position: 0 },
    seekSync: null,
    startAt: jest.fn(),
    adoptQueue: jest.fn(() => Promise.resolve(false)),
    play: jest.fn(),
    close: jest.fn(),
  };
});

describe("opening", () => {
  it("opened with Read: puts the player away and takes up a queue left paused", () => {
    mount();
    expect(mockDispatch).toHaveBeenCalledWith({ type: "TOGGLE_AUDIO", value: false });
    expect(mockPlayer.adoptQueue).toHaveBeenCalledTimes(1);
    expect(mockPlayer.startAt).not.toHaveBeenCalled();
  });

  it("opened with Play: brings the player up, takes up its queue if loaded, and plays", async () => {
    mount({ autoplay: true });
    expect(mockDispatch).toHaveBeenCalledWith({ type: "TOGGLE_AUDIO", value: true });
    expect(mockPlayer.adoptQueue).toHaveBeenCalledTimes(1);
    // Play itself starts where the audio was left, or from the first bani.
    await waitFor(() => expect(mockPlayer.play).toHaveBeenCalledTimes(1));
  });

  it("opened from the player's notification: brings the player up on the queue", async () => {
    const { rerender } = mount({ resumeAudio: 111 });
    expect(mockDispatch).toHaveBeenCalledWith({ type: "TOGGLE_AUDIO", value: true });
    expect(mockPlayer.adoptQueue).toHaveBeenCalledTimes(1);
    await act(async () => {});
    expect(mockPlayer.play).not.toHaveBeenCalled();
    // A second tap with the pothi still open.
    mockDispatch.mockClear();
    rerender({ resumeAudio: 222 });
    expect(mockDispatch).toHaveBeenCalledWith({ type: "TOGGLE_AUDIO", value: true });
    expect(mockPlayer.adoptQueue).toHaveBeenCalledTimes(2);
  });

  it("shows the player only while audio is on", () => {
    const { screen } = mount();
    expect(screen.queryByTestId("pothi-player")).toBeNull();

    mockState = { ...mockState, isAudio: true };
    const shown = mount();
    expect(shown.screen.getByTestId("pothi-player").props.banis.map((b) => b.id)).toEqual([
      2, 9, 4,
    ]);
  });

  it("shows no player when audio is switched off for the app", () => {
    mockState = { ...mockState, isAudio: true, isAudioFeatureEnabled: false };
    const { screen } = mount();
    expect(screen.queryByTestId("pothi-player")).toBeNull();
  });

  it("holds the player back until the page is on screen, while the audio gets ready", () => {
    mockState = { ...mockState, isAudio: true };
    const { screen, rerender } = mount({ autoplay: true, pageReady: false });
    expect(screen.queryByTestId("pothi-player")).toBeNull();
    expect(mockPlayer.adoptQueue).toHaveBeenCalled();

    rerender({ pageReady: true });
    expect(screen.getByTestId("pothi-player")).toBeTruthy();
  });
});

describe("the bani player's audio rules", () => {
  it("plays on when the screen is left or goes away, saving where it is", () => {
    mockPlayer = { ...mockPlayer, isActive: true, isPlaying: true, currentEntryIndex: 2 };
    mockPlayer.progress = { position: 33 };
    const { navigation, screen } = mount();
    act(() => navigation.fire("blur"));
    const saved = {
      type: "SET_AUDIO_PROGRESS",
      payload: { baniId: "pothi-p1", trackId: "4:t4", position: 33 },
    };
    expect(mockDispatch).toHaveBeenCalledWith(saved);
    mockDispatch.mockClear();
    screen.unmount();
    expect(mockDispatch).toHaveBeenCalledWith(saved);
    expect(mockPlayer.close).not.toHaveBeenCalled();
  });

  it("records the listening time against the bani playing", () => {
    mockPlayer = { ...mockPlayer, isActive: true, isPlaying: true, currentEntryIndex: 2 };
    const { rerender } = mount();
    expect(useListeningSession).toHaveBeenLastCalledWith({
      baniId: 4,
      baniTitle: "ਬਾਣੀ 4",
      isPlaying: true,
      currentPlayingId: "t4",
      artistId: 7,
      artistName: "Bhai A",
    });

    // A bani with no recording plays only its ting: no listening to record.
    mockPlayer = { ...mockPlayer, isPlaying: false, currentEntryIndex: 1, noAudioAt: 1 };
    rerender();
    expect(useListeningSession).toHaveBeenLastCalledWith(
      expect.objectContaining({ baniId: 9, isPlaying: false, currentPlayingId: null })
    );
  });

  it("carries on when the screen comes back only with Autoplay on", () => {
    mockState = { ...mockState, isAudio: true };
    mockPlayer.isActive = true;
    const off = mount();
    act(() => off.navigation.fire("focus"));
    expect(mockPlayer.play).not.toHaveBeenCalled();

    mockState = { ...mockState, isAudioAutoPlay: true };
    const on = mount();
    act(() => on.navigation.fire("focus"));
    expect(mockPlayer.play).toHaveBeenCalledTimes(1);
  });

  it("plays when the Music tab raises the player, only with Autoplay on", () => {
    mockState = { ...mockState, isAudioAutoPlay: true };
    const { rerender } = mount();
    mockState = { ...mockState, isAudio: true };
    rerender();
    expect(mockPlayer.play).toHaveBeenCalledTimes(1);
  });

  it("does not play when the Music tab raises the player with Autoplay off", () => {
    const { rerender } = mount();
    mockState = { ...mockState, isAudio: true };
    rerender();
    expect(mockPlayer.play).not.toHaveBeenCalled();
  });

  it("does not take the panel it sets on opening for a Music tap", () => {
    mockState = { ...mockState, isAudioAutoPlay: true, isAudio: true };
    mount({ autoplay: true });
    expect(mockPlayer.play).not.toHaveBeenCalled();
  });
});

describe("the page following the audio", () => {
  it("jumps at once to each bani as its audio starts", () => {
    mockState = { ...mockState, isAudio: true };
    const { postMessage, rerender } = mount();
    mockPlayer = { ...mockPlayer, currentEntryIndex: 2 };
    rerender();
    expect(jumps(postMessage)).toEqual([{ bookmark: "pothi-bani-2", behavior: "instant" }]);
  });

  it("opened with Play, goes to the bani playing once the page has loaded", () => {
    mockState = { ...mockState, isAudio: true };
    mockPlayer.currentEntryIndex = 0;
    const { postMessage, rerender } = mount({ autoplay: true });
    postMessage.mockClear();
    rerender({ pageLoadTick: 1 });
    expect(jumps(postMessage)).toEqual([{ bookmark: "pothi-bani-0", behavior: "instant" }]);
    // A later reload (a font change) keeps the reader's place.
    postMessage.mockClear();
    rerender({ pageLoadTick: 2 });
    expect(jumps(postMessage)).toEqual([]);
  });

  it("takes the reader to a bani without audio as its ting sounds", () => {
    mockState = { ...mockState, isAudio: true };
    const { postMessage, rerender } = mount();
    mockPlayer = { ...mockPlayer, isActive: true, currentEntryIndex: 1, noAudioAt: 1 };
    rerender();
    expect(jumps(postMessage)).toEqual([{ bookmark: "pothi-bani-1", behavior: "instant" }]);
  });
});

describe("the player's actions", () => {
  it("asks for a recording of the bani without audio whose ting is playing", () => {
    mockState = { ...mockState, isAudio: true, baniLength: "LONG" };
    mockPlayer.noAudioAt = 1;
    const { screen } = mount();
    act(() => screen.getByTestId("pothi-player").props.onRequestAudio());
    expect(requestBaniAudio).toHaveBeenCalledWith({
      title: "ਬਾਣੀ 9",
      baniID: 9,
      baniLength: "LONG",
    });
  });

  it("downloads the pothi's audio while it plays, and gives the player all of it", () => {
    mockState = { ...mockState, isAudio: true };
    mockPlayer.isActive = true;
    const { screen } = mount();
    expect(usePothiDownloads).toHaveBeenLastCalledWith(
      expect.objectContaining({ streaming: true })
    );
    const { entries } = usePothiDownloads.mock.calls.at(-1)[0];
    expect(entries.map((entry) => entry.baniId)).toEqual([2, 9, 4]);
    const playerProps = screen.getByTestId("pothi-player").props;
    expect(playerProps.downloads).toBe(mockDownloads);
    expect(playerProps.title).toBe("My pothi");
  });

  it("closing empties the player and puts it away", () => {
    mockState = { ...mockState, isAudio: true };
    const { screen } = mount();
    act(() => screen.getByTestId("pothi-player").props.onClose());
    expect(mockPlayer.close).toHaveBeenCalled();
    expect(mockDispatch).toHaveBeenCalledWith({ type: "TOGGLE_AUDIO", value: false });
  });
});

describe("where the audio was", () => {
  const savedAt = (position, trackId = "2:t2") => ({
    type: "SET_AUDIO_PROGRESS",
    payload: { baniId: "pothi-p1", trackId, position },
  });

  it("goes on being saved under the pothi as it plays, wherever the app is", () => {
    mockPlayer = { ...mockPlayer, isActive: true, isPlaying: true, currentEntryIndex: 0 };
    const { screen } = mount();
    screen.unmount();
    // nowPlayingProgress saves the player's place under this key.
    const track = { id: "2:t2", pothiId: "p1", album: "My pothi" };
    expect(nowPlayingFor(track).progressKeyFor(track)).toBe("pothi-p1");
  });

  it("is forgotten once the run has played out, but kept when the player is closed", () => {
    mockState = { ...mockState, isAudio: true };
    mockPlayer = { ...mockPlayer, isActive: true, currentEntryIndex: 0 };
    const finished = mount();
    mockPlayer = { ...mockPlayer, isActive: false, currentEntryIndex: null };
    finished.rerender();
    expect(mockDispatch).toHaveBeenCalledWith({
      type: "CLEAR_AUDIO_PROGRESS",
      payload: { baniId: "pothi-p1" },
    });

    mockDispatch.mockClear();
    mockPlayer = { ...mockPlayer, isActive: true, currentEntryIndex: 0 };
    const closed = mount();
    act(() => closed.screen.getByTestId("pothi-player").props.onClose());
    mockPlayer = { ...mockPlayer, isActive: false, currentEntryIndex: null };
    closed.rerender();
    expect(mockDispatch).toHaveBeenCalledWith(savedAt(0));
    expect(mockDispatch).not.toHaveBeenCalledWith(
      expect.objectContaining({ type: "CLEAR_AUDIO_PROGRESS" })
    );
  });

  it("lets the notification open this pothi while its audio is queued, until closed", () => {
    mockState = { ...mockState, isAudio: true };
    mockPlayer = { ...mockPlayer, isActive: true, currentEntryIndex: 0 };
    const { screen } = mount();
    const owner = nowPlayingFor({ id: "4:t4", pothiId: "p1", album: "My pothi" });
    expect(owner.screen).toEqual({ kind: "pothi", pothi });
    // A bani added to the pothi since is still the pothi's; another pothi's
    // track, even of the same name and bani, is not.
    expect(nowPlayingFor({ id: "77:t", pothiId: "p1" })).not.toBeNull();
    expect(nowPlayingFor({ id: "4:t4", pothiId: "p2", album: "My pothi" })).toBeNull();
    act(() => screen.getByTestId("pothi-player").props.onClose());
    expect(nowPlayingFor({ id: "4:t4", pothiId: "p1", album: "My pothi" })).toBeNull();
  });
});

describe("who keeps the queue in step with the pothi", () => {
  beforeEach(() => clearQueuedPothi("p1"));

  it("this screen while it is open, the app-wide keeper once it closes on the audio", () => {
    mockPlayer = { ...mockPlayer, isActive: true, currentEntryIndex: 0 };
    const { screen } = mount();
    expect(queuedPothiSnapshot()).toEqual({
      pothiId: "p1",
      title: "My pothi",
      readerOpen: true,
    });
    screen.unmount();
    expect(queuedPothiSnapshot()).toEqual({
      pothiId: "p1",
      title: "My pothi",
      readerOpen: false,
    });
  });

  it("no one once the audio has gone, but not before this screen took it up", () => {
    // Left playing by an earlier visit: still the pothi's while this one opens.
    setQueuedPothi("p1", "My pothi");
    mockPlayer = { ...mockPlayer, isActive: false, currentEntryIndex: null };
    const opened = mount();
    expect(queuedPothiSnapshot().pothiId).toBe("p1");
    mockPlayer = { ...mockPlayer, isActive: true, currentEntryIndex: 0 };
    opened.rerender();
    expect(queuedPothiSnapshot().pothiId).toBe("p1");
    mockPlayer = { ...mockPlayer, isActive: false, currentEntryIndex: null };
    opened.rerender();
    expect(queuedPothiSnapshot().pothiId).toBeNull();
  });
});
