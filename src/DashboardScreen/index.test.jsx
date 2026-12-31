/* eslint-env jest */
import React from "react";
import { AppState, InteractionManager } from "react-native";

import { act, render } from "@testing-library/react-native";

import { requestPush } from "../services/dashboard/syncSignal";

import DashboardScreen from "./index";

// The Dashboard's sections refetch whenever `refreshKey` moves. It used to move
// only on arriving at the Dashboard, so a bani heard through with the
// Dashboard already in front (its audio playing on to the end, on screen or
// with the app in the background) stayed unticked in Today's Nitnem until the
// user left and came back.

const mockKeys = [];
const mockComputeStreaks = jest.fn(() => Promise.resolve());
const mockJourneyView = jest.fn(() => Promise.resolve());

jest.mock("react-redux", () => ({
  useSelector: (fn) => fn({ language: "en-US", dashboardLayout: { order: ["probe"], hidden: [] } }),
}));
jest.mock("@react-navigation/native", () => {
  const { useEffect } = require("react");
  return {
    useNavigation: () => ({ navigate: jest.fn() }),
    // On screen for the whole test: the effect runs once, as on arriving.
    useFocusEffect: (effect) => useEffect(effect, [effect]),
  };
});
jest.mock("@theme/screenPalettes", () => ({
  themeForScreen: () => ({ c: { backgroundAlt: "#fff" } }),
}));
jest.mock("@common/hooks/useSsoActions", () => () => ({ status: "signedOut", signIn: jest.fn() }));
jest.mock("@common", () => ({
  SafeArea: ({ children }) => children,
  StatusBarComponent: () => null,
  useTheme: () => ({ theme: {} }),
  logError: jest.fn(),
  trackDashboardEvent: jest.fn(),
  trackJourneyView: (...args) => mockJourneyView(...args),
}));
jest.mock("../common/components/ui", () => ({ PullToRefresh: ({ children }) => children }));
jest.mock("../database/analytics", () => ({
  getOrCreateSummary: () => Promise.resolve({ current_streak: 1, total_days_active: 1 }),
}));
jest.mock("../services/dashboard/restoreSignal", () => ({ useRestoreTick: () => 0 }));
jest.mock("../services/streakEngine", () => ({
  computeStreaks: (...args) => mockComputeStreaks(...args),
}));
jest.mock("./components/DashboardHeader", () => () => null);
jest.mock("./components/SectionsModal", () => () => null);
jest.mock("./components/sectionRegistry", () => {
  const Probe = ({ refreshKey }) => {
    mockKeys.push(refreshKey);
    return null;
  };
  return { SECTION_REGISTRY: { probe: { Component: Probe } } };
});

let appStateListener;
let spies;

const lastKey = () => mockKeys[mockKeys.length - 1];
const settle = () =>
  act(
    () =>
      new Promise((resolve) => {
        setImmediate(resolve);
      })
  );

beforeEach(() => {
  mockKeys.length = 0;
  jest.clearAllMocks();
  spies = [
    jest.spyOn(InteractionManager, "runAfterInteractions").mockImplementation((task) => {
      task();
      return { cancel: jest.fn() };
    }),
    jest.spyOn(AppState, "addEventListener").mockImplementation((event, listener) => {
      appStateListener = listener;
      return { remove: jest.fn() };
    }),
  ];
});

afterEach(() => spies.forEach((spy) => spy.mockRestore()));

describe("the Dashboard refetches", () => {
  it("on arriving, reporting the journey view once", async () => {
    render(<DashboardScreen />);
    await settle();
    expect(lastKey()).toBe(1);
    expect(mockJourneyView).toHaveBeenCalledTimes(1);
  });

  it("when a listen or a sitting is saved while it is in front", async () => {
    render(<DashboardScreen />);
    await settle();
    requestPush("listening-session");
    await settle();
    expect(lastKey()).toBe(2);
    requestPush("reading-session");
    await settle();
    expect(lastKey()).toBe(3);
    // Streaks are worked out again first, as the sections read them.
    expect(mockComputeStreaks).toHaveBeenCalledTimes(3);
    expect(mockJourneyView).toHaveBeenCalledTimes(1);
  });

  it("not for a change that is not reading or listening", async () => {
    render(<DashboardScreen />);
    await settle();
    requestPush("dashboard-layout");
    await settle();
    expect(lastKey()).toBe(1);
  });

  it("on coming back to the app", async () => {
    render(<DashboardScreen />);
    await settle();
    appStateListener("background");
    await settle();
    expect(lastKey()).toBe(1);
    appStateListener("active");
    await settle();
    expect(lastKey()).toBe(2);
  });

  it("no longer once it has gone", async () => {
    const { unmount } = render(<DashboardScreen />);
    await settle();
    unmount();
    const rendered = mockKeys.length;
    requestPush("listening-session");
    await settle();
    expect(mockKeys.length).toBe(rendered);
    expect(mockComputeStreaks).toHaveBeenCalledTimes(1);
  });
});
