/* eslint-env jest */
/* eslint-disable react/jsx-props-no-spreading, react/prop-types */
import React from "react";

import { act, fireEvent, render } from "@testing-library/react-native";

import PothiPlayer from "./index";

const mockDispatch = jest.fn();
jest.mock("react-redux", () => ({ useDispatch: () => mockDispatch }));
jest.mock("@miblanchard/react-native-slider", () => {
  const { View } = require("react-native");
  return { Slider: (props) => <View testID="slider" {...props} /> };
});
jest.mock("@react-native-community/blur", () => ({ BlurView: () => null }));
jest.mock("@common/actions", () => ({
  setDefaultAudio: (track, baniId) => ({ type: "SET_DEFAULT_AUDIO", track, baniId }),
}));
jest.mock("@common/context", () => ({ useNetwork: () => ({ isOffline: false }) }));
jest.mock("@common/hooks/useBaniTitle", () => () => ({
  titleFor: (bani) => bani?.gurmukhiUni ?? "",
  titleFontFamily: null,
}));
jest.mock("@common/reminders/title", () => ({ baniName: (bani) => bani?.gurmukhiUni ?? "" }));
jest.mock("@common/icons", () => {
  const { Text } = require("react-native");
  const icon =
    (name) =>
    ({ direction }) =>
      <Text testID={`${name}${direction ?? ""}`} />;
  return {
    ChevronDownIcon: icon("chevron"),
    CloseIcon: icon("close"),
    ExpandCollapseIcon: icon("minimise"),
    MusicNoteIcon: icon("music"),
    PauseIcon: icon("pause"),
    PersonOutlineIcon: icon("person"),
    PlayIcon: icon("play"),
    SettingsIcon: icon("settings"),
    SkipTenIcon: icon("skip-"),
  };
});
jest.mock("@common", () => {
  const { Text } = require("react-native");
  return {
    CustomText: Text,
    STRINGS: {
      MUSIC: "Audios",
      OPTIONS: "Options",
      CLOSE: "Close",
      PLAY: "Play",
      PAUSE: "Pause",
      SKIP_BACK_10: "Back 10 seconds",
      SKIP_FORWARD_10: "Forward 10 seconds",
      POTHI_SEVADARS: "Sevadars",
      POTHI_MINIMISE_PLAYER: "Minimise player",
      POTHI_NO_AUDIO_READ_YOURSELF: "No audio · read yourself",
      POTHI_BANI_OF: "Bani {current} of {total}",
      REQUEST_AUDIO_FOR_THIS_PAATH: "Request audio",
      please_choose_a_track: "Choose a reciter for",
      formatString: (text, values) =>
        Object.entries(values).reduce((out, [key, value]) => out.replace(`{${key}}`, value), text),
    },
  };
});
jest.mock("@common/components/ui", () => ({ Spinner: () => null }));
// The playlist module's audio-API import needs constants this suite does not
// load; the player only uses its pure run rule.
jest.mock("../../../services/audioApi", () => ({ selectTracksForBani: () => [] }));
jest.mock("../../../ReaderScreen/components/AudioPlayer/utils/audioDownloader", () => ({}));

jest.mock("../../../ReaderScreen/components/AudioPlayer/useAudioTheme", () => ({
  useAudioTheme: () => ({
    theme: {
      c: {
        textBrand: "brand",
        border: "border",
        link: "link",
        surface: "s",
        surfaceSelected: "sel",
      },
      chrome: {},
    },
  }),
  useAudioThemedStyles: () =>
    new Proxy(
      { topControlBar: { height: 56, padding: 8 }, sliderThumb: { width: 10, height: 10 } },
      {
        get: (target, key) => target[key] ?? {},
      }
    ),
}));
jest.mock("../../../ReaderScreen/components/AudioPlayer/style", () => ({
  audioControlBarStyles: () => ({}),
}));
jest.mock(
  "../../../ReaderScreen/components/AudioPlayer/components/ErrorFallback/styles",
  () => () => ({})
);
jest.mock("../../../ReaderScreen/components/AudioPlayer/hooks/useAnimation", () => () => ({
  modalHeight: 200,
  modalOpacity: 1,
}));
jest.mock("../../../ReaderScreen/components/AudioPlayer/components/ActionComponent", () => {
  const { Pressable, Text } = require("react-native");
  return ({ toggle, text }) => (
    <Pressable accessibilityLabel={`pill-${text}`} onPress={() => toggle((open) => !open)}>
      <Text>{text}</Text>
    </Pressable>
  );
});
jest.mock("../../../ReaderScreen/components/AudioPlayer/components/AudioSettingsModal", () => {
  const { View } = require("react-native");
  return () => <View testID="settings-panel" />;
});
jest.mock("../../../ReaderScreen/components/AudioPlayer/components/DownloadButton", () => {
  const { View } = require("react-native");
  return (props) => <View testID="download-button" {...props} />;
});
jest.mock("../../../ReaderScreen/components/AudioPlayer/components/MinimizePlayer", () => {
  const { View } = require("react-native");
  return (props) => <View testID="mini-player" {...props} />;
});
jest.mock("./SevadarList", () => {
  const { Pressable, View } = require("react-native");
  return ({ entries, initialOpenIndex, onSelect }) => (
    <View testID="sevadar-list" initialOpenIndex={initialOpenIndex}>
      {entries.flatMap((entry, index) =>
        (entry.tracks ?? []).map((t) => (
          <Pressable
            key={`${entry.baniId}-${t.id}`}
            accessibilityLabel={`sevadar-${index}-${t.id}`}
            onPress={() => onSelect(index, t)}
          />
        ))
      )}
    </View>
  );
});
jest.mock("./QueueList", () => {
  const { Pressable, View } = require("react-native");
  return ({ onPlay }) => (
    <View testID="queue">
      <Pressable accessibilityLabel="queue-row-2" onPress={() => onPlay(2)} />
    </View>
  );
});

const reciter = (id, name, seconds) => ({
  id,
  artistID: id,
  displayName: name,
  trackLengthSec: seconds,
});
const ENTRIES = [
  {
    baniId: 2,
    tracks: [reciter("a", "Bhai A", 1200), reciter("b", "Bibi B", 900)],
    track: reciter("a", "Bhai A", 1200),
  },
  { baniId: 9, tracks: [], track: null },
  { baniId: 4, tracks: [reciter("c", "Bhai C", 600)], track: reciter("c", "Bhai C", 600) },
];
const BANIS = [
  { id: 2, gurmukhiUni: "ਜਪੁਜੀ ਸਾਹਿਬ" },
  { id: 9, gurmukhiUni: "ਸ਼ਬਦ ਹਜ਼ਾਰੇ" },
  { id: 4, gurmukhiUni: "ਜਾਪੁ ਸਾਹਿਬ" },
];
const DOWNLOADS = [{ trackKey: "a/japji.m4a" }, { trackKey: "a/jaap.m4a" }];

const makePlayer = (over = {}) => ({
  currentEntryIndex: null,
  isActive: false,
  isPlaying: false,
  isBuffering: false,
  timeline: { parts: [], total: 0 },
  position: 0,
  toggle: jest.fn(),
  playEntry: jest.fn(),
  seekTo: jest.fn(),
  seekBy: jest.fn(),
  ...over,
});

const mount = (props = {}) =>
  render(
    <PothiPlayer
      entries={ENTRIES}
      banis={BANIS}
      downloads={DOWNLOADS}
      title="My pothi"
      player={makePlayer()}
      onRequestAudio={jest.fn()}
      onClose={jest.fn()}
      setRate={jest.fn()}
      {...props}
    />
  );

beforeEach(() => jest.clearAllMocks());

describe("the track row", () => {
  it("names the bani Play would start, its Sevadar and its place, before anything plays", () => {
    const screen = mount();
    expect(screen.getByText("ਜਪੁਜੀ ਸਾਹਿਬ")).toBeTruthy();
    expect(screen.getByText("Bhai A · Bani 1 of 3")).toBeTruthy();
    expect(screen.getByText("0:00 / 20:00")).toBeTruthy();
  });

  it("has one download button for the audio of the whole pothi", () => {
    const button = mount().getByTestId("download-button");
    expect(button.props.items).toBe(DOWNLOADS);
    expect(button.props.title).toBe("My pothi");
    expect(button.props.track).toBeUndefined();
  });

  it("follows the bani playing, with the player's clock", () => {
    const player = makePlayer({
      currentEntryIndex: 2,
      isActive: true,
      isPlaying: true,
      timeline: { parts: [{ index: 2, start: 0, length: 610 }], total: 610 },
      position: 75,
    });
    const screen = mount({ player });
    expect(screen.getByText("ਜਾਪੁ ਸਾਹਿਬ")).toBeTruthy();
    expect(screen.getByText("Bhai C · Bani 3 of 3")).toBeTruthy();
    expect(screen.getByText("1:15 / 10:10")).toBeTruthy();
    expect(screen.getByLabelText("Pause")).toBeTruthy();
  });

  it("stopped at a bani without audio: names it, says to read it, and offers to request it", () => {
    const onRequestAudio = jest.fn();
    const screen = mount({ stoppedAt: 1, onRequestAudio });
    expect(screen.getByText("ਸ਼ਬਦ ਹਜ਼ਾਰੇ")).toBeTruthy();
    expect(screen.getByText("No audio · read yourself")).toBeTruthy();
    expect(screen.queryByText(/ \/ /)).toBeNull();
    fireEvent.press(screen.getByRole("link"));
    expect(onRequestAudio).toHaveBeenCalled();
  });
});

describe("transport", () => {
  it("skips ten seconds each way while a bani is playing", () => {
    const player = makePlayer({ currentEntryIndex: 0, isActive: true });
    const screen = mount({ player });
    fireEvent.press(screen.getByLabelText("Back 10 seconds"));
    fireEvent.press(screen.getByLabelText("Forward 10 seconds"));
    expect(player.seekBy.mock.calls).toEqual([[-10], [10]]);
  });

  it("offers no skip or seek with nothing playing", () => {
    const screen = mount();
    expect(screen.getByLabelText("Back 10 seconds").props.accessibilityState.disabled).toBe(true);
    expect(screen.getByLabelText("Forward 10 seconds").props.accessibilityState.disabled).toBe(
      true
    );
    expect(screen.getByTestId("slider").props.disabled).toBe(true);
  });

  it("plays and pauses from the play button", () => {
    const player = makePlayer();
    const screen = mount({ player });
    fireEvent.press(screen.getByLabelText("Play"));
    expect(player.toggle).toHaveBeenCalled();
  });

  it("seeks to where the slider is let go", () => {
    const player = makePlayer({
      currentEntryIndex: 0,
      isActive: true,
      timeline: { parts: [{ index: 0, start: 0, length: 1200 }], total: 1200 },
    });
    const screen = mount({ player });
    act(() => screen.getByTestId("slider").props.onSlidingComplete([42]));
    expect(player.seekTo).toHaveBeenCalledWith(42);
  });
});

describe("the run's progress bar", () => {
  // Two banis with audio back to back: one run of 20 + 10 minutes.
  const RUN_ENTRIES = [ENTRIES[0], ENTRIES[2]];
  const RUN_BANIS = [BANIS[0], BANIS[2]];
  const RUN_TIMELINE = {
    parts: [
      { index: 0, start: 0, length: 1200 },
      { index: 1, start: 1200, length: 600 },
    ],
    total: 1800,
  };

  it("covers the whole run Play would start, marked where each bani begins", () => {
    const screen = mount({ entries: RUN_ENTRIES, banis: RUN_BANIS });
    expect(screen.getByText("0:00 / 30:00")).toBeTruthy();
    const slider = screen.getByTestId("slider");
    expect(slider.props.maximumValue).toBe(1800);
    expect(slider.props.trackMarks).toEqual([1200]);
    expect(slider.props.renderTrackMarkComponent).toEqual(expect.any(Function));
  });

  it("shows the playing position on the run's clock", () => {
    const player = makePlayer({
      currentEntryIndex: 1,
      isActive: true,
      timeline: RUN_TIMELINE,
      position: 1300,
    });
    const screen = mount({ entries: RUN_ENTRIES, banis: RUN_BANIS, player });
    expect(screen.getByText("21:40 / 30:00")).toBeTruthy();
    expect(screen.getByText("Bhai C · Bani 2 of 2")).toBeTruthy();
    expect(screen.getByTestId("slider").props.value).toBe(1300);
  });

  it("draws the mark as a surface-coloured gap the size of the thumb", () => {
    const screen = mount({ entries: RUN_ENTRIES, banis: RUN_BANIS });
    const mark = render(screen.getByTestId("slider").props.renderTrackMarkComponent(0));
    const box = mark.toJSON();
    expect(box.props.style).toMatchObject({ width: 10, height: 10 });
    expect(box.children[0].props.style).toMatchObject({ width: 2, backgroundColor: "s" });
  });

  it("draws no mark for a run of one bani", () => {
    const screen = mount();
    expect(screen.getByTestId("slider").props.renderTrackMarkComponent).toBeUndefined();
  });
});

describe("panels", () => {
  it("Audios lists the pothi's banis and plays the one picked", () => {
    const player = makePlayer();
    const screen = mount({ player });
    fireEvent.press(screen.getByLabelText("pill-Audios"));
    fireEvent.press(screen.getByLabelText("queue-row-2"));
    expect(player.playEntry).toHaveBeenCalledWith(2);
    expect(screen.queryByTestId("queue")).toBeNull();
  });

  it("Sevadars sets the reciter for any bani, without this phone's file path, and stays open", () => {
    const screen = mount();
    fireEvent.press(screen.getByLabelText("pill-Sevadars"));
    expect(screen.getByTestId("sevadar-list").props.initialOpenIndex).toBe(0);
    fireEvent.press(screen.getByLabelText("sevadar-0-b"));
    expect(mockDispatch).toHaveBeenLastCalledWith({
      type: "SET_DEFAULT_AUDIO",
      track: reciter("b", "Bibi B", 900),
      baniId: 2,
    });
    fireEvent.press(screen.getByLabelText("sevadar-2-c"));
    expect(mockDispatch).toHaveBeenLastCalledWith({
      type: "SET_DEFAULT_AUDIO",
      track: reciter("c", "Bhai C", 600),
      baniId: 4,
    });
    expect(screen.getByTestId("sevadar-list")).toBeTruthy();
  });

  it("Options opens the audio settings, and the chevron closes the panel", () => {
    const screen = mount();
    fireEvent.press(screen.getByLabelText("pill-Options"));
    expect(screen.getByTestId("settings-panel")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("Close"));
    expect(screen.queryByTestId("settings-panel")).toBeNull();
  });
});

describe("minimise and close", () => {
  it("minimises to the floating pill, which carries the clock and play button", () => {
    const player = makePlayer({ currentEntryIndex: 0, isActive: true, position: 61 });
    const screen = mount({ player });
    fireEvent.press(screen.getByLabelText("Minimise player"));
    const mini = screen.getByTestId("mini-player");
    expect(mini.props.progress).toBe("1:01");
    expect(mini.props.displayName).toBe("Bhai A");
    mini.props.handlePlayPause();
    expect(player.toggle).toHaveBeenCalled();
  });

  it("closes the player", () => {
    const onClose = jest.fn();
    const screen = mount({ onClose });
    fireEvent.press(screen.getByLabelText("Close"));
    expect(onClose).toHaveBeenCalled();
  });
});
