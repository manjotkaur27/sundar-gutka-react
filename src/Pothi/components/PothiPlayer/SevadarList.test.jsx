/* eslint-env jest */
/* eslint-disable react/jsx-props-no-spreading, react/prop-types */
import React from "react";

import { fireEvent, render } from "@testing-library/react-native";

import SevadarList from "./SevadarList";

let mockRegistry = {};
jest.mock("react-redux", () => ({
  useSelector: (select) => select({ downloadRegistry: mockRegistry }),
}));
jest.mock("react-native-svg", () => {
  const { View } = require("react-native");
  return { Svg: View, Line: View };
});
jest.mock("@theme/reader", () => ({
  useReaderTheme: () => ({ theme: { scrollbar: { thumb: "thumb" } } }),
}));
jest.mock("@common/components/ScrollIndicator", () => ({
  useCustomScrollbar: () => ({ scrollViewProps: {}, Indicator: null }),
}));
jest.mock("@common/hooks/useBaniTitle", () => () => ({
  titleFor: (bani) => bani.gurmukhiUni,
  titleFontFamily: null,
}));
jest.mock("@common/reminders/title", () => ({ baniName: (bani) => `uni:${bani.gurmukhiUni}` }));
jest.mock("@common/icons", () => {
  const { Text } = require("react-native");
  return {
    ChevronDownIcon: () => <Text>open-chevron</Text>,
    ChevronRight: () => <Text>closed-chevron</Text>,
  };
});
jest.mock("@common", () => {
  const { Text } = require("react-native");
  return {
    CustomText: Text,
    STRINGS: {
      POTHI_SEVADAR_EACH_BANI: "Choose a Sevadar for each Bani",
      POTHI_NO_AUDIO_AVAILABLE: "No audios available",
    },
  };
});
jest.mock("../../../ReaderScreen/components/AudioPlayer/style", () => ({
  audioTrackDialogStyles: () => ({ trackItemDisabled: { opacity: 0.4 } }),
}));
jest.mock("../../../ReaderScreen/components/AudioPlayer/useAudioTheme", () => ({
  useAudioTheme: () => ({ theme: { c: { textBrand: "brand", border: "border" } } }),
  useAudioThemedStyles: (create) =>
    create({
      c: {
        textBrand: "brand",
        border: "border",
        surface: "surface",
        accentSubtle: "subtle",
        textPrimary: "ink",
        textSecondary: "muted",
      },
      typography: { fonts: {}, sizes: {}, weights: {} },
      spacing: {},
      layout: { touchTarget: 48 },
      borderRadius: {},
    }),
}));
// The download control has its own suite; here it only has to be handed the
// right recording and bani.
jest.mock("../../../ReaderScreen/components/AudioPlayer/components/DownloadButton", () => {
  const { View } = require("react-native");
  return ({ track, ...rest }) => <View testID={`download-${track.id}`} track={track} {...rest} />;
});
// A recording counts as downloaded when the registry names its id.
jest.mock("../../../ReaderScreen/components/AudioPlayer/components/ScrollViewComponent", () => {
  const isOfflineAvailable = (track, registry) => Boolean(registry?.[track.id]);
  return {
    isOfflineAvailable,
    splitByDownloaded: (tracks, registry) => ({
      downloadedTracks: tracks.filter((t) => isOfflineAvailable(t, registry)),
      nonDownloadedTracks: tracks.filter((t) => !isOfflineAvailable(t, registry)),
    }),
  };
});

const reciter = (id, name) => ({ id, displayName: name });
const ENTRIES = [
  {
    baniId: 21,
    tracks: [reciter("a", "Bhai A"), reciter("b", "Giani B")],
    track: reciter("a", "Bhai A"),
  },
  { baniId: 9, tracks: [], track: null },
  { baniId: 23, tracks: [reciter("c", "Bibi C")], track: reciter("c", "Bibi C") },
];
const BANIS = [
  { id: 21, gurmukhiUni: "ਰਹਰਾਸਿ ਸਾਹਿਬ" },
  { id: 9, gurmukhiUni: "ਸ਼ਬਦ ਹਜ਼ਾਰੇ" },
  { id: 23, gurmukhiUni: "ਸੋਹਿਲਾ ਸਾਹਿਬ" },
];

const mount = (props = {}) =>
  render(<SevadarList entries={ENTRIES} banis={BANIS} onSelect={jest.fn()} {...props} />);

beforeEach(() => {
  mockRegistry = {};
});

describe("SevadarList", () => {
  it("lists every bani with the Sevadar chosen for it, none open by default", () => {
    const screen = mount();
    expect(screen.getByText("Choose a Sevadar for each Bani")).toBeTruthy();
    expect(screen.getByLabelText("ਰਹਰਾਸਿ ਸਾਹਿਬ, Bhai A")).toBeTruthy();
    expect(screen.getByLabelText("ਸੋਹਿਲਾ ਸਾਹਿਬ, Bibi C")).toBeTruthy();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
  });

  it("opens the given bani to its reciters, the chosen one checked", () => {
    const screen = mount({ initialOpenIndex: 0 });
    const radios = screen.getAllByRole("radio");
    expect(radios.map((r) => r.props.accessibilityLabel)).toEqual(["Bhai A", "Giani B"]);
    expect(radios.map((r) => r.props.accessibilityState.checked)).toEqual([true, false]);
    expect(screen.getByLabelText("ਰਹਰਾਸਿ ਸਾਹਿਬ, Bhai A").props.accessibilityState.expanded).toBe(
      true
    );
    expect(screen.getByText("open-chevron")).toBeTruthy();
  });

  it("lists downloaded reciters first", () => {
    mockRegistry = { b: true };
    const screen = mount({ initialOpenIndex: 0 });
    expect(screen.getAllByRole("radio").map((r) => r.props.accessibilityLabel)).toEqual([
      "Giani B",
      "Bhai A",
    ]);
  });

  it("gives each reciter the player's download control for that bani", () => {
    const screen = mount({ initialOpenIndex: 0 });
    expect(screen.getByTestId("download-b").props).toMatchObject({
      track: reciter("b", "Giani B"),
      baniTitle: "ਰਹਰਾਸਿ ਸਾਹਿਬ",
      baniNameUni: "uni:ਰਹਰਾਸਿ ਸਾਹਿਬ",
      baniId: "21",
    });
  });

  it("opens one bani at a time, and closes the open one when tapped again", () => {
    const screen = mount({ initialOpenIndex: 0 });
    fireEvent.press(screen.getByLabelText("ਸੋਹਿਲਾ ਸਾਹਿਬ, Bibi C"));
    expect(screen.getAllByRole("radio").map((r) => r.props.accessibilityLabel)).toEqual(["Bibi C"]);
    fireEvent.press(screen.getByLabelText("ਸੋਹਿਲਾ ਸਾਹਿਬ, Bibi C"));
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
  });

  it("hands up the bani and the reciter picked", () => {
    const onSelect = jest.fn();
    const screen = mount({ initialOpenIndex: 0, onSelect });
    fireEvent.press(screen.getByLabelText("Giani B"));
    expect(onSelect).toHaveBeenCalledWith(0, reciter("b", "Giani B"));
  });

  it("offline, a reciter not on the phone cannot be chosen", () => {
    mockRegistry = { a: true };
    const onSelect = jest.fn();
    const screen = mount({ initialOpenIndex: 0, isOffline: true, onSelect });
    const missing = screen.getByLabelText("Giani B");
    expect(missing.props.accessibilityState.disabled).toBe(true);
    fireEvent.press(missing);
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Bhai A").props.accessibilityState.disabled).toBe(false);
  });

  it("says a bani without a recording has none, and does not open it", () => {
    const screen = mount();
    const row = screen.getByLabelText("ਸ਼ਬਦ ਹਜ਼ਾਰੇ, No audios available");
    expect(row.props.accessibilityState.disabled).toBe(true);
    fireEvent.press(row);
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
  });

  it("skips a bani the database cannot name", () => {
    const screen = mount({ banis: [BANIS[0], BANIS[1], null] });
    expect(screen.queryByLabelText("ਸੋਹਿਲਾ ਸਾਹਿਬ, Bibi C")).toBeNull();
  });
});
