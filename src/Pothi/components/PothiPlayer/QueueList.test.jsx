/* eslint-env jest */
import React from "react";
import { Text } from "react-native";

import { fireEvent, render } from "@testing-library/react-native";

import QueueList from "./QueueList";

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
jest.mock("@common/icons", () => {
  const { Text: RNText } = require("react-native");
  return {
    MusicNoteIcon: () => <RNText>playing-icon</RNText>,
    PlayIcon: () => <RNText>play-icon</RNText>,
    ReadIcon: () => <RNText>read-icon</RNText>,
  };
});
jest.mock("@common", () => {
  const { Text: RNText } = require("react-native");
  return {
    CustomText: RNText,
    STRINGS: { POTHI_NO_AUDIO_READ_YOURSELF: "No audio · read yourself" },
  };
});
jest.mock("../../../ReaderScreen/components/AudioPlayer/style", () => ({
  audioControlBarStyles: () => ({}),
  audioTrackDialogStyles: () => ({}),
}));
jest.mock("../../../ReaderScreen/components/AudioPlayer/useAudioTheme", () => ({
  useAudioTheme: () => ({
    theme: { c: { onPrimary: "on", textPrimary: "ink", textBrand: "brand", accentSubtle: "sub" } },
  }),
  useAudioThemedStyles: () => ({}),
}));

const ENTRIES = [
  { baniId: 2, track: { displayName: "Bhai A", trackLengthSec: 1200 } },
  { baniId: 9, track: null },
  { baniId: 4, track: { displayName: "Bhai C", trackLengthSec: 3725 } },
  { baniId: 77, track: { displayName: "Bhai D", trackLengthSec: 60 } },
];
const BANIS = [
  { id: 2, gurmukhiUni: "ਜਪੁਜੀ ਸਾਹਿਬ" },
  { id: 9, gurmukhiUni: "ਸ਼ਬਦ ਹਜ਼ਾਰੇ" },
  { id: 4, gurmukhiUni: "ਜਾਪੁ ਸਾਹਿਬ" },
  // 77 is a bani the database cannot name.
  null,
];

const mount = (props = {}) =>
  render(
    <QueueList
      entries={ENTRIES}
      banis={BANIS}
      onPlay={jest.fn()}
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...props}
    />
  );

it("lists each named bani with its Sevadar and length, or that it has no audio", () => {
  const screen = mount();
  expect(screen.getByLabelText("ਜਪੁਜੀ ਸਾਹਿਬ, Bhai A · 20:00")).toBeTruthy();
  expect(screen.getByLabelText("ਸ਼ਬਦ ਹਜ਼ਾਰੇ, No audio · read yourself")).toBeTruthy();
  expect(screen.getByLabelText("ਜਾਪੁ ਸਾਹਿਬ, Bhai C · 1:02:05")).toBeTruthy();
  expect(screen.getAllByRole("button")).toHaveLength(3);
});

it("plays the bani at the row's place in the pothi", () => {
  const onPlay = jest.fn();
  const screen = mount({ onPlay });
  fireEvent.press(screen.getByLabelText("ਜਾਪੁ ਸਾਹਿਬ, Bhai C · 1:02:05"));
  expect(onPlay).toHaveBeenCalledWith(2);
});

it("cannot play a bani with no recording", () => {
  const onPlay = jest.fn();
  const screen = mount({ onPlay });
  const row = screen.getByLabelText("ਸ਼ਬਦ ਹਜ਼ਾਰੇ, No audio · read yourself");
  expect(row.props.accessibilityState).toEqual({ selected: false, disabled: true });
  fireEvent.press(row);
  expect(onPlay).not.toHaveBeenCalled();
});

it("marks the bani playing", () => {
  const screen = mount({ currentIndex: 0 });
  expect(screen.getByLabelText("ਜਪੁਜੀ ਸਾਹਿਬ, Bhai A · 20:00").props.accessibilityState).toEqual({
    selected: true,
    disabled: false,
  });
  expect(screen.getByText("playing-icon")).toBeTruthy();
});

it("draws a header above the rows", () => {
  const screen = mount({ header: <Text>Pick a bani</Text> });
  expect(screen.getByText("Pick a bani")).toBeTruthy();
});
