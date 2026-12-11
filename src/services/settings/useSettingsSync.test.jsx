/* eslint-env jest */
import React from "react";
import { Provider } from "react-redux";

import { configureStore } from "@reduxjs/toolkit";
import { act, render } from "@testing-library/react-native";

import * as actionTypes from "@common/actions/actionTypes";
import rootReducer from "@common/reducer";
import { clearingAccountData } from "@common/sync/accountBoundary";

import useSettingsSync, { ENQUEUE_DEBOUNCE_MS, FEATURE } from "./useSettingsSync";

// What the settings sync records as the user's own choice. The store is REAL
// (the app's reducer); only the network and the sync registry are mocked.
jest.mock("react-redux", () => require("@common/test-utils/mocks/storeRedux").mock);
jest.mock("../settingsApi", () => ({
  putSetting: jest.fn(),
  syncSettings: jest.fn(),
}));
jest.mock("../sync/syncRegistry", () => ({
  OUTCOME_DONE: "done",
  OUTCOME_RETRY: "retry",
  OUTCOME_CONFLICT: "conflict",
  OUTCOME_FATAL: "fatal",
  registerSyncFeature: jest.fn(() => () => {}),
}));
jest.mock("@common", () => ({ logMessage: jest.fn() }));
jest.mock("@common/actions", () => {
  const types = jest.requireActual("@common/actions/actionTypes");
  return {
    clearSyncFeature: (feature) => ({ type: types.CLEAR_SYNC_FEATURE, payload: { feature } }),
    enqueueSyncOp: (op) => ({ type: types.ENQUEUE_SYNC_OP, payload: op }),
    mergeSettingsSyncMeta: (patch) => ({ type: types.MERGE_SETTINGS_SYNC_META, payload: patch }),
  };
});

const rose = { id: "custom_1", name: "Rose", backgroundType: "solid", backgroundColor: "#202830" };

// A signed-in phone wearing one of the account's custom themes.
const wearingCustomTheme = () => {
  const store = configureStore({
    reducer: rootReducer,
    middleware: (gdm) => gdm({ serializableCheck: false, immutableCheck: false }),
  });
  store.dispatch({ type: actionTypes.SAVE_CUSTOM_THEME, value: rose });
  store.dispatch({ type: actionTypes.SET_CUSTOM_THEME, value: rose });
  store.dispatch({ type: actionTypes.SET_THEME, value: "custom" });
  return store;
};

const Host = () => {
  useSettingsSync();
  return null;
};

const mount = (store) =>
  render(
    <Provider store={store}>
      <Host />
    </Provider>
  );

// Past the debounce that turns settled edits into clocks and queued ops.
const settle = () =>
  act(() => {
    jest.advanceTimersByTime(ENQUEUE_DEBOUNCE_MS + 1);
  });

const recorded = (store) => ({
  clocks: Object.keys(store.getState().settingsSync.clocks).sort(),
  ops: Object.values(store.getState().syncOutbox.ops)
    .filter((o) => o.feature === FEATURE)
    .map((o) => o.key)
    .sort(),
});

describe("useSettingsSync — what it records", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("records a theme the user picks", () => {
    const store = wearingCustomTheme();
    mount(store);
    act(() => {
      store.dispatch({ type: actionTypes.SET_THEME, value: "Dark" });
    });
    settle();
    expect(recorded(store)).toEqual({ clocks: ["theme"], ops: ["theme"] });
  });

  it("does not record the app leaving the account's custom theme at sign-out", () => {
    const store = wearingCustomTheme();
    mount(store);
    act(() => {
      clearingAccountData(() => {
        store.dispatch({ type: actionTypes.SET_THEME, value: "Default" });
        store.dispatch({ type: actionTypes.CLEAR_USER_DATA });
      });
    });
    settle();
    expect(store.getState().theme).toBe("Default");
    expect(store.getState().customThemeConfig).toBeNull();
    // Not the user's choice, so not sent to the account the next sign-in.
    expect(recorded(store)).toEqual({ clocks: [], ops: [] });
  });

  it("records the user's next choice after the sign-out, and only that", () => {
    const store = wearingCustomTheme();
    mount(store);
    act(() => {
      clearingAccountData(() => {
        store.dispatch({ type: actionTypes.SET_THEME, value: "Default" });
        store.dispatch({ type: actionTypes.CLEAR_USER_DATA });
      });
    });
    act(() => {
      store.dispatch({ type: actionTypes.SET_THEME, value: "Dark" });
    });
    settle();
    expect(recorded(store)).toEqual({ clocks: ["theme"], ops: ["theme"] });
  });
});
