/* eslint-env jest */
/* eslint-disable react/jsx-props-no-spreading */
import React from "react";

import { act, render } from "@testing-library/react-native";

import { pauseTrack } from "@common/TrackPlayerUtils";

import requestBaniAudio from "../../ReaderScreen/components/AudioPlayer/utils/requestBaniAudio";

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
  actions: { toggleAudio: (value) => ({ type: "TOGGLE_AUDIO", value }) },
}));
jest.mock("@common/TrackPlayerUtils", () => ({ pauseTrack: jest.fn(() => Promise.resolve()) }));
jest.mock("@common/reminders/title", () => ({ baniName: (bani) => bani?.gurmukhiUni ?? "" }));
jest.mock("../../ReaderScreen/components/AudioPlayer/hooks", () => ({
  useAudioSyncScroll: jest.fn(),
}));
jest.mock("../../ReaderScreen/components/AudioPlayer/utils/requestBaniAudio", () => jest.fn());
jest.mock("../audio/pothiPlaylist", () => ({
  buildPothiPlaylist: ({ baniIds }) =>
    baniIds.map((baniId) => ({ baniId, track: baniId === 9 ? null : { lyricsUrl: "l" } })),
}));
jest.mock(
  "../hooks/usePothiBanis",
  () => (ids) => ids.map((id) => ({ id, gurmukhiUni: `ਬਾਣੀ ${id}` }))
);
// The player hook is covered by its own suite; the test drives its state.
let mockPlayer;
jest.mock("../audio/usePothiPlayer", () => () => mockPlayer);
jest.mock("./PothiPlayer", () => {
  const { View } = require("react-native");
  return (props) => <View testID="pothi-player" {...props} />;
});

const pothi = { title: "My pothi", banis: [{ id: 2 }, { id: 9 }, { id: 4 }] };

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
    stoppedAt: null,
    isActive: false,
    isPlaying: false,
    progress: { position: 0 },
    startAt: jest.fn(),
    adoptQueue: jest.fn(),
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

  it("opened with Play: brings the player up and plays from the first bani", () => {
    mount({ autoplay: true });
    expect(mockDispatch).toHaveBeenCalledWith({ type: "TOGGLE_AUDIO", value: true });
    expect(mockPlayer.startAt).toHaveBeenCalledWith(0);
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
});

describe("the bani player's audio rules", () => {
  it("pauses when the screen is left, and when it goes away", () => {
    const { navigation, screen } = mount();
    act(() => navigation.fire("blur"));
    expect(pauseTrack).toHaveBeenCalledTimes(1);
    screen.unmount();
    expect(pauseTrack).toHaveBeenCalledTimes(2);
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

  it("takes the reader to the bani without audio the run stopped at", () => {
    const { postMessage, rerender } = mount();
    mockPlayer = { ...mockPlayer, stoppedAt: 1 };
    rerender();
    expect(jumps(postMessage)).toEqual([{ bookmark: "pothi-bani-1", behavior: "instant" }]);
  });
});

describe("the player's actions", () => {
  it("asks for a recording of the bani the run stopped at", () => {
    mockState = { ...mockState, isAudio: true, baniLength: "LONG" };
    mockPlayer.stoppedAt = 1;
    const { screen } = mount();
    act(() => screen.getByTestId("pothi-player").props.onRequestAudio());
    expect(requestBaniAudio).toHaveBeenCalledWith({
      title: "ਬਾਣੀ 9",
      baniID: 9,
      baniLength: "LONG",
    });
  });

  it("closing empties the player and puts it away", () => {
    mockState = { ...mockState, isAudio: true };
    const { screen } = mount();
    act(() => screen.getByTestId("pothi-player").props.onClose());
    expect(mockPlayer.close).toHaveBeenCalled();
    expect(mockDispatch).toHaveBeenCalledWith({ type: "TOGGLE_AUDIO", value: false });
  });
});
