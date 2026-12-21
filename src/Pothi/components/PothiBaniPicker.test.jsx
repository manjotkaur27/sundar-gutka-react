/* eslint-env jest */
import React from "react";

import { act, fireEvent, render } from "@testing-library/react-native";

import PothiBaniPicker from "./PothiBaniPicker";

// The Sheet's onDismiss, as the picker last passed it.
let mockOnDismiss;
jest.mock("@common", () => ({ STRINGS: { bookmarks: "Bookmarks" } }));
jest.mock("@common/hooks/useBaniTitle", () => () => ({
  titleFor: (bani) => bani.gurmukhiUni,
  titleFontFamily: null,
}));
jest.mock("../../common/components/ui", () => {
  const ReactModule = require("react");
  const { Pressable, Text, View } = require("react-native");
  return {
    Sheet: ({ visible, title, children, onDismiss }) => {
      mockOnDismiss = onDismiss;
      return visible
        ? ReactModule.createElement(View, { testID: "sheet", accessibilityLabel: title }, children)
        : null;
    },
    Row: ({ title, onPress }) =>
      ReactModule.createElement(
        Pressable,
        { onPress, accessibilityLabel: title },
        ReactModule.createElement(Text, null, title)
      ),
  };
});
jest.mock(
  "../hooks/usePothiBanis",
  () => (ids) => ids.map((id) => (id === 999 ? null : { id, gurmukhiUni: `ਬਾਣੀ ${id}` }))
);

const mount = (props = {}) => {
  const onClose = jest.fn();
  const onPick = jest.fn();
  const screen = render(
    <PothiBaniPicker
      visible
      baniIds={[2, 999, 4]}
      onClose={onClose}
      onPick={onPick}
      // eslint-disable-next-line react/jsx-props-no-spreading
      {...props}
    />
  );
  return { screen, onClose, onPick };
};

it("lists the pothi's banis in its order under Bookmarks", () => {
  const { screen } = mount();
  expect(screen.getByLabelText("Bookmarks")).toBeTruthy();
  expect(screen.getAllByText(/ਬਾਣੀ/).map((t) => t.props.children)).toEqual(["ਬਾਣੀ 2", "ਬਾਣੀ 4"]);
});

it("closes, and hands back the bani picked only once the sheet has gone", () => {
  const { screen, onClose, onPick } = mount();
  fireEvent.press(screen.getByLabelText("ਬਾਣੀ 4"));
  expect(onClose).toHaveBeenCalled();
  expect(onPick).not.toHaveBeenCalled();
  act(() => mockOnDismiss());
  expect(onPick).toHaveBeenCalledWith({ id: 4, gurmukhiUni: "ਬਾਣੀ 4" });
  // A later close without a pick opens nothing.
  act(() => mockOnDismiss());
  expect(onPick).toHaveBeenCalledTimes(1);
});

it("shows nothing while closed", () => {
  const { screen } = mount({ visible: false });
  expect(screen.queryByTestId("sheet")).toBeNull();
});
