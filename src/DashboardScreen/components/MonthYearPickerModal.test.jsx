/* eslint-env jest */
import React from "react";

import { act, fireEvent, render } from "@testing-library/react-native";

import MonthYearPickerModal from "./MonthYearPickerModal";

jest.mock("@common/components/ui/Overlay", () => {
  const { View } = require("react-native");
  return ({ children }) => <View>{children}</View>;
});

jest.mock("@common/components/ui/sheetDrag", () => {
  const { View } = require("react-native");
  return {
    SheetGestureRoot: ({ children }) => <View>{children}</View>,
    SheetHandle: () => null,
    useSheetMotion: () => ({ mounted: true, onShow: () => {}, gesture: {} }),
  };
});

jest.mock("react-native-gesture-handler", () => ({
  GestureDetector: ({ children }) => children,
}));

jest.mock("react-native-reanimated", () => {
  const { View } = require("react-native");
  return { __esModule: true, default: { View } };
});

jest.mock("@common/dateLocale", () => ({ monthShort: (i) => `m${i + 1}` }));

jest.mock("@common/icons", () => {
  const { View } = require("react-native");
  return {
    ChevronLeftIcon: () => <View />,
    ChevronRight: () => <View />,
    CloseIcon: () => <View />,
  };
});

jest.mock("@common", () => {
  const { Text } = require("react-native");
  return {
    CustomText: ({ children }) => <Text>{children}</Text>,
    constant: { DASHBOARD_HISTORY_FLOOR: { year: 2026, month: 7 } },
  };
});

jest.mock("./dashboardTheme", () => () => ({
  cardBg: "#fff",
  accentBlue: "#00f",
  primaryText: "#000",
  mutedText: "#888",
  c: { scrim: "#0008", surfaceSelected: "#eee", onAccent: "#fff" },
  layout: { header: { closeIconSize: 22 } },
}));

// SGPC's 558 as bundled, and a 559 that is "published" only when a test says.
let mockPublished559 = false;
jest.mock("../../services/dashboard/nanakshahiYears", () => {
  const real = jest.requireActual("../../services/dashboard/nanakshahiYears");
  const ns558 = real.BUNDLED_YEARS[0];
  const ns559 = {
    ...ns558,
    year: 559,
    start: "2027-03-14",
    end: "2028-03-13",
    months: ns558.months.map((m) => ({ ...m, start: real.addDays(m.start, 365) })),
  };
  return {
    ...real,
    getNanakshahiYear: (y) => (y === 558 ? ns558 : y === 559 && mockPublished559 ? ns559 : null),
    loadNanakshahiYear: jest.fn(() => Promise.resolve(null)),
  };
});

const pressableOf = (node) => {
  let at = node;
  while (at && !at.props.accessibilityState) at = at.parent;
  return at;
};

describe("MonthYearPickerModal in the Nanakshahi calendar", () => {
  beforeEach(() => {
    mockPublished559 = false;
    // Poh 558.
    jest.useFakeTimers({ now: new Date(2026, 11, 28) });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  const show = (props = {}) =>
    render(
      <MonthYearPickerModal
        visible
        nanakshahi
        year={558}
        month={10}
        onSelect={jest.fn()}
        onClose={jest.fn()}
        // eslint-disable-next-line react/jsx-props-no-spreading
        {...props}
      />
    );

  it("lists the Samat's twelve months by their Gurmukhi names", () => {
    const { getByText } = show();
    expect(getByText("੫੫੮")).toBeTruthy();
    ["ਚੇਤ", "ਵੈਸਾਖ", "ਪੋਹ", "ਮਾਘ", "ਫੱਗਣ"].forEach((name) => expect(getByText(name)).toBeTruthy());
  });

  it("moves the calendar to the Nanakshahi month picked", () => {
    const onSelect = jest.fn();
    const { getByText } = show({ onSelect });
    fireEvent.press(getByText("ਮਾਘ"));
    expect(onSelect).toHaveBeenCalledWith(558, 11);
  });

  it("marks the month on show as selected", () => {
    const { getByText } = show();
    expect(pressableOf(getByText("ਪੋਹ")).props.accessibilityState.selected).toBe(true);
  });

  it("offers no month that ends before there is any history", () => {
    const { getByText } = show();
    // Jeth 558 ends 2026-06-14, before the July 2026 floor; Harh runs past it.
    expect(pressableOf(getByText("ਜੇਠ")).props.accessibilityState.disabled).toBe(true);
    expect(pressableOf(getByText("ਹਾੜ")).props.accessibilityState.disabled).toBe(false);
  });

  it("steps only to a Samat SGPC has published", async () => {
    const view = show();
    // 557 lies wholly before the floor and 559 is not published yet.
    expect(view.queryByTestId("picker-year-back")).toBeNull();
    expect(view.queryByTestId("picker-year-forward")).toBeNull();

    mockPublished559 = true;
    view.rerender(
      <MonthYearPickerModal
        visible
        nanakshahi
        year={558}
        month={10}
        onSelect={jest.fn()}
        onClose={jest.fn()}
      />
    );
    fireEvent.press(view.getByTestId("picker-year-forward"));
    await act(async () => {});
    expect(view.getByText("੫੫੯")).toBeTruthy();
    expect(view.getByTestId("picker-year-back")).toBeTruthy();
  });

  it("keeps the Gregorian picker as it was", () => {
    const onSelect = jest.fn();
    const { getByText } = render(
      <MonthYearPickerModal
        visible
        year={2026}
        month={12}
        onSelect={onSelect}
        onClose={jest.fn()}
      />
    );
    expect(getByText("2026")).toBeTruthy();
    fireEvent.press(getByText("m11"));
    expect(onSelect).toHaveBeenCalledWith(2026, 11);
  });
});
