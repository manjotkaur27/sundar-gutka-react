/* eslint-env jest */
import React from "react";
import { StyleSheet } from "react-native";

import { act, fireEvent, render, waitFor } from "@testing-library/react-native";

import MonthCalendar from "./MonthCalendar";

const mockDispatch = jest.fn();
let mockState;

jest.mock("react-redux", () => ({
  useDispatch: () => mockDispatch,
  useSelector: (selector) => selector(mockState),
}));

jest.mock("react-native-svg", () => {
  const { View } = require("react-native");
  return { __esModule: true, default: View, Circle: View };
});

jest.mock("../../database/analytics", () => ({
  getDailyActivity: jest.fn(() => Promise.resolve([])),
}));

jest.mock("./dashboardTheme", () => () => {
  const c = require("@theme/semanticColors").light;
  return {
    accentBlue: c.accent,
    mutedText: c.textSecondary,
    c,
    layout: { header: { actionSize: 48 } },
    palette: { brandText: c.textPrimary, todayFill: c.surface },
    theme: { typography: { fonts: { balooPaajiSemiBold: "BalooPaaji2-SemiBold" } } },
  };
});

jest.mock("./DayDetailModal", () => () => null);
jest.mock("./MonthYearPickerModal", () => () => null);
jest.mock("./SectionError", () => () => null);
jest.mock("./SkeletonBlock", () => () => null);

jest.mock("@common/dateLocale", () => ({
  weekdayNarrowRow: () => ["S", "M", "T", "W", "T", "F", "S"],
  formatMonthYear: (d) => `month-${d.getFullYear()}-${d.getMonth() + 1}`,
}));

jest.mock("@common/icons", () => {
  const { View } = require("react-native");
  return { ChevronLeftIcon: () => <View />, ChevronRight: () => <View /> };
});

jest.mock("@common/components/ui", () => {
  const { Text } = require("react-native");
  return { Text: ({ children }) => <Text>{children}</Text> };
});

jest.mock("@common", () => {
  const { Pressable, Text } = require("react-native");
  return {
    CustomText: ({ children }) => <Text>{children}</Text>,
    STRINGS: {
      NANAKSHAHI_CALENDAR: "NANAKSHAHI_CALENDAR",
      LESS: "LESS",
      MORE: "MORE",
      DAY_THIS_MONTH: "DAY_THIS_MONTH",
      DAYS_THIS_MONTH: "DAYS_THIS_MONTH",
      PREVIOUS_MONTH: "PREVIOUS_MONTH",
      NEXT_MONTH: "NEXT_MONTH",
      formatString: (template, values) => `${template}:${values.count}`,
    },
    // The app's own switch; its rendering has its own tests.
    ThemedSwitch: ({ value, onValueChange, accessibilityLabel, onTrackColor }) => (
      <Pressable
        testID="ns-switch"
        onTrackColor={onTrackColor}
        accessibilityRole="switch"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ checked: value }}
        onPress={() => onValueChange(!value)}
      />
    ),
    actions: {
      toggleNanakshahiCalendar: (value) => ({ type: "TOGGLE_NANAKSHAHI_CALENDAR", value }),
    },
    constant: require("../../common/constant").default,
    logMessage: jest.fn(),
    logNetworkError: jest.fn(),
    showInfoToast: jest.fn(),
    trackDashboardEvent: jest.fn(),
  };
});

const renderCalendar = async () => {
  const utils = render(<MonthCalendar />);
  // Let the month's activity load settle.
  await act(async () => {});
  return utils;
};

describe("MonthCalendar: the Nanakshahi switch", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers({ now: new Date(2026, 11, 10, 12) });
    mockState = { isNanakshahiCalendar: false };
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("is the app's switch, labelled for a screen reader in the app's language", async () => {
    const { getByTestId } = await renderCalendar();
    expect(getByTestId("ns-switch").props.accessibilityLabel).toBe("NANAKSHAHI_CALENDAR");
  });

  it("labels the month arrows for a screen reader in the app's language", async () => {
    const { getByTestId } = await renderCalendar();
    ["month-back", "month-forward"].forEach((id) => {
      expect(getByTestId(id).props.accessibilityRole).toBe("button");
    });
    expect(getByTestId("month-back").props.accessibilityLabel).toBe("PREVIOUS_MONTH");
    expect(getByTestId("month-forward").props.accessibilityLabel).toBe("NEXT_MONTH");
  });

  // The box itself, not hitSlop: RN never extends a touch area past the parent,
  // and the arrows' row is shorter than the target.
  it("makes each month arrow a full-size touch target", async () => {
    const { getByTestId } = await renderCalendar();
    ["month-back", "month-forward"].forEach((id) => {
      const { width, height } = StyleSheet.flatten(getByTestId(id).props.style);
      expect({ width, height }).toEqual({ width: 48, height: 48 });
      expect(getByTestId(id).props.hitSlop).toBeUndefined();
    });
  });

  // The Dashboard blue, which clears AA on the Dashboard ground in both themes
  // (see contrast.test.js); the streak orange did not in light.
  it("fills its track with the Dashboard blue", async () => {
    const { getByTestId } = await renderCalendar();
    expect(getByTestId("ns-switch").props.onTrackColor).toBe(
      require("@theme/semanticColors").light.accent
    );
  });

  it("turns the setting on", async () => {
    const { getByTestId } = await renderCalendar();
    fireEvent.press(getByTestId("ns-switch"));
    expect(mockDispatch).toHaveBeenCalledWith({ type: "TOGGLE_NANAKSHAHI_CALENDAR", value: true });
  });

  // Whether any Pressable sits above a rendered node.
  const insidePressable = (node, pressables) => {
    let at = node.parent;
    while (at) {
      if (pressables.has(at)) return true;
      at = at.parent;
    }
    return false;
  };

  it("shows the Gregorian month as a control (it opens the picker)", async () => {
    const view = await renderCalendar();
    const { Pressable } = require("react-native");
    const pressables = new Set(view.UNSAFE_getAllByType(Pressable));
    expect(insidePressable(view.getByText("month-2026-12"), pressables)).toBe(true);
  });

  // The picker lists Nanakshahi months in that view, so the label opens it too.
  it("shows the Nanakshahi month as a control (it opens the picker)", async () => {
    mockState.isNanakshahiCalendar = true;
    const view = await renderCalendar();
    const { Pressable } = require("react-native");
    const pressables = new Set(view.UNSAFE_getAllByType(Pressable));
    expect(insidePressable(view.getByText("ਮੱਘਰ ੫੫੮"), pressables)).toBe(true);
  });

  it("draws the Nanakshahi month's days in Gurmukhi numerals", async () => {
    mockState.isNanakshahiCalendar = true;
    const { getByText } = await renderCalendar();
    await waitFor(() => expect(getByText("੨੫")).toBeTruthy());
    expect(getByText("੩੦")).toBeTruthy();
  });
});

describe("MonthCalendar: Nanakshahi months follow SGPC", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const addDays = (iso, n) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d) + n * DAY).toISOString().slice(0, 10);
  };

  // A fresh app on a given day: its own copy of the calendar and of the SGPC
  // years it holds, so a year learnt in one test is not known in the next.
  const freshApp = (today) => {
    jest.resetModules();
    // "pure": the auto-cleanup hooks cannot be registered inside a test.
    const rtl = require("@testing-library/react-native/pure");
    // After the require: loading the library afresh restores the real clock.
    jest.useFakeTimers({ now: today });
    return {
      rtl,
      Calendar: require("./MonthCalendar").default,
      years: require("../../services/dashboard/nanakshahiYears"),
    };
  };

  // A made-up 559 with its own month starts.
  const build559 = (years) => {
    const lengths = [31, 31, 31, 31, 32, 31, 30, 30, 30, 30, 30, 29];
    let at = "2027-03-14";
    const months = years.getNanakshahiYear(558).months.map((m, i) => {
      const month = { month: i + 1, name: m.name, start: at, days: lengths[i] };
      at = addDays(at, lengths[i]);
      return month;
    });
    return { year: 559, yearLabel: "NS 559", start: "2027-03-14", end: addDays(at, -1), months };
  };

  /** A backend holding the given years; anything else is "not published". */
  const serve = (byYear) => {
    global.fetch = jest.fn((url) => {
      const data = byYear[Number(url.split("/").pop())];
      return Promise.resolve({
        ok: Boolean(data),
        status: data ? 200 : 404,
        json: async () => data || {},
      });
    });
  };

  let mounted;
  const show = async ({ rtl, Calendar }) => {
    const view = rtl.render(<Calendar />);
    mounted = view;
    await rtl.act(async () => {});
    return view;
  };

  /** Presses `testID` `times` times, letting each press settle first. */
  const press = ({ rtl }, view, testID, times = 1) =>
    Array.from({ length: times }).reduce(
      (done) =>
        done.then(async () => {
          rtl.fireEvent.press(view.getByTestId(testID));
          await rtl.act(async () => {});
        }),
      Promise.resolve()
    );

  beforeEach(() => {
    jest.clearAllMocks();
    mockState = { isNanakshahiCalendar: true };
  });

  afterEach(() => {
    mounted?.unmount();
    mounted = null;
    jest.useRealTimers();
    delete global.fetch;
  });

  it("goes back only as far as the first month of reading history", async () => {
    serve({});
    const app = freshApp(new Date(2026, 11, 10, 12));
    const view = await show(app);
    expect(view.getByText("ਮੱਘਰ ੫੫੮")).toBeTruthy();

    // History starts 1 July 2026, inside Harh (15 June to 15 July).
    await press(app, view, "month-back", 5);

    expect(view.getByText("ਹਾੜ ੫੫੮")).toBeTruthy();
    expect(view.queryByTestId("month-back")).toBeNull();
    // The arrow's footprint stays, so the month label does not shift.
    expect(view.getByTestId("month-nav-placeholder").props.style).toEqual({
      width: 48,
      height: 48,
    });
  });

  it("goes forward only as far as the last month SGPC has published", async () => {
    serve({});
    const app = freshApp(new Date(2026, 11, 10, 12));
    const view = await show(app);

    await press(app, view, "month-forward", 3);

    expect(view.getByText("ਫੱਗਣ ੫੫੮")).toBeTruthy();
    expect(view.queryByTestId("month-forward")).toBeNull();
    expect(view.getByTestId("month-nav-placeholder").props.style).toEqual({
      width: 48,
      height: 48,
    });
  });

  it("carries on into a newly published year, on that year's own dates", async () => {
    const app = freshApp(new Date(2026, 11, 10, 12));
    serve({ 559: build559(app.years) });
    const view = await show(app);

    await press(app, view, "month-forward", 4);

    expect(view.getByText("ਚੇਤ ੫੫੯")).toBeTruthy();
    expect(global.fetch.mock.calls.map(([url]) => url.split("/").pop())).toContain("559");
  });

  it("shows the last published month, not a guess, before today's year is published", async () => {
    serve({});
    const app = freshApp(new Date(2027, 2, 20, 12));
    const view = await show(app);

    expect(view.getByText("ਫੱਗਣ ੫੫੮")).toBeTruthy();
    expect(view.queryByTestId("month-forward")).toBeNull();
  });

  it("moves to today's month as soon as today's year arrives", async () => {
    const app = freshApp(new Date(2027, 2, 20, 12));
    serve({ 559: build559(app.years) });
    const view = await show(app);
    await app.rtl.act(async () => {});

    expect(view.getByText("ਚੇਤ ੫੫੯")).toBeTruthy();
  });

  it("asks for each year once, however often the month changes", async () => {
    serve({});
    const app = freshApp(new Date(2026, 11, 10, 12));
    const view = await show(app);

    await press(app, view, "month-forward", 3);
    await press(app, view, "month-back", 3);
    await press(app, view, "month-forward", 3);

    const asked = global.fetch.mock.calls.map(([url]) => url.split("/").pop());
    expect(asked.filter((y) => y === "559")).toHaveLength(1);
    expect(asked.filter((y) => y === "558")).toHaveLength(1);
  });
});

describe("MonthCalendar source", () => {
  const source = require("fs").readFileSync(
    require("path").join(__dirname, "MonthCalendar.jsx"),
    "utf8"
  );

  it("wraps the legend, so a long day count drops to its own row", () => {
    const legend = source.slice(source.indexOf("  legend: {"), source.indexOf("  legendLeft:"));
    expect(legend).toMatch(/flexWrap: "wrap"/);
    expect(source).toMatch(/legendCount: \{ flexShrink: 1/);
  });

  it("draws both calendars' days through one renderer", () => {
    expect(source.match(/<DayMarker/g)).toHaveLength(1);
  });
});
