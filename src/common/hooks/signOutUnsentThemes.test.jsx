/* eslint-env jest */
import React from "react";

import { act, render } from "@testing-library/react-native";

import useSsoActions from "./useSsoActions";

// Signing out takes the account's Theme Builder themes off the phone. A theme
// change that has not reached the account would be lost with them, so it is
// pushed first, and only what still cannot go up is warned about — in the one
// sign-out dialog, worded for it. Never a second dialog after the first.

const mockShowConfirm = jest.fn();
const mockDispatch = jest.fn();
const mockSyncAll = jest.fn();
const mockStartLogout = jest.fn();
const mockReadToken = jest.fn();
const mockPurge = jest.fn();
const mockSwitchAnalytics = jest.fn();
const mockWriteLastAccount = jest.fn();
let mockState;

jest.mock("react-redux", () => ({
  useDispatch: () => mockDispatch,
  useSelector: (fn) => fn({ auth: { status: "signedIn", user: { email: "a@b.c" }, busy: false } }),
  useStore: () => ({ getState: () => mockState }),
}));

jest.mock("../../services/sync/syncRegistry", () => ({
  syncAll: (...a) => mockSyncAll(...a),
}));

// No timer under test; a failed push is "no answer", as withDeadline makes it.
jest.mock("../withDeadline", () => ({
  __esModule: true,
  default: (promise, _ms, fallback) => Promise.resolve(promise).catch(() => fallback),
}));

jest.mock("../actions", () => ({
  setAuthSession: (p) => ({ type: "SET_AUTH_SESSION", p }),
  clearAuthSession: () => ({ type: "CLEAR_AUTH_SESSION" }),
  setAuthBusy: (v) => ({ type: "SET_AUTH_BUSY", v }),
}));

jest.mock("../components/ConfirmDialog", () => ({
  showConfirm: (...a) => mockShowConfirm(...a),
}));

jest.mock("../firebase/analytics", () => ({ trackSsoEvent: jest.fn() }));

jest.mock("../localization", () => ({
  CANCEL: "Cancel",
  SIGN_OUT: "Sign Out",
  SIGN_OUT_CONFIRM_TITLE: "Sign out?",
  SIGN_OUT_CONFIRM_MESSAGE: "You can sign back in any time.",
  SIGN_OUT_LOCAL_ONLY: "Signed out on this device only.",
  SIGN_OUT_UNSAVED_THEMES_TITLE: "Unsaved theme changes",
  SIGN_OUT_UNSAVED_THEMES_MESSAGE: "If you sign out now, they'll be lost.",
}));

jest.mock("../sso/accountScope", () => ({
  destroyLocalAccountData: jest.fn(),
  purgeLocalUserData: (...a) => mockPurge(...a),
  switchAnalyticsAccount: (...a) => mockSwitchAnalytics(...a),
  writeLastAccount: (...a) => mockWriteLastAccount(...a),
}));

jest.mock("../sso/deleteAccount", () => ({ requestAccountDeletion: jest.fn() }));
jest.mock("../sso/khalisSso", () => ({
  startLogin: jest.fn(),
  startLogout: (...a) => mockStartLogout(...a),
}));
jest.mock("../sso/tokenStore", () => ({
  clearToken: jest.fn(),
  readToken: (...a) => mockReadToken(...a),
}));
jest.mock("../toast", () => ({ showErrorToast: jest.fn(), showInfoToast: jest.fn() }));

const theme = (id, over = {}) => ({
  id,
  name: id,
  backgroundType: "solid",
  backgroundColor: "#202830",
  backgroundImage: null,
  backgroundImageId: null,
  backgroundPresetId: null,
  ...over,
});
const syncMeta = (over = {}) => ({
  clocks: {},
  tombstones: {},
  base: {},
  lastSyncedAt: 5,
  rejected: [],
  ...over,
});
// A phone whose one theme is on the account, with `over` on top.
const phone = (over = {}) => ({
  savedCustomThemes: [theme("a")],
  customThemesSync: syncMeta({ base: { a: 1 } }),
  ...over,
});

const NORMAL = { title: "Sign out?", message: "You can sign back in any time." };
const UNSAVED = {
  title: "Unsaved theme changes",
  message: "If you sign out now, they'll be lost.",
};

let actions;
const Probe = () => {
  actions = useSsoActions();
  return null;
};

/** Press Sign Out; resolves with the one dialog it raised. */
const pressSignOut = async () => {
  render(<Probe />);
  await act(async () => {
    await actions.signOut();
  });
  expect(mockShowConfirm).toHaveBeenCalledTimes(1);
  return mockShowConfirm.mock.calls[0][0];
};

const answerSignOut = (dialog) =>
  act(async () => {
    await dialog.onConfirm();
  });

const signedOut = () => {
  expect(mockStartLogout).toHaveBeenCalledTimes(1);
  expect(mockDispatch).toHaveBeenCalledWith({ type: "CLEAR_AUTH_SESSION" });
  expect(mockSwitchAnalytics).toHaveBeenCalledWith(null);
  expect(mockPurge).toHaveBeenCalledWith(mockDispatch);
  expect(mockWriteLastAccount).toHaveBeenCalledWith(null);
};
const nothingCleared = () => {
  expect(mockReadToken).not.toHaveBeenCalled();
  expect(mockStartLogout).not.toHaveBeenCalled();
  expect(mockDispatch).not.toHaveBeenCalledWith({ type: "CLEAR_AUTH_SESSION" });
  expect(mockSwitchAnalytics).not.toHaveBeenCalled();
  expect(mockPurge).not.toHaveBeenCalled();
  expect(mockWriteLastAccount).not.toHaveBeenCalled();
};

beforeEach(() => {
  jest.clearAllMocks();
  mockSyncAll.mockResolvedValue(true);
  mockReadToken.mockResolvedValue("token");
  mockStartLogout.mockResolvedValue({ remote: true });
  mockState = phone();
});

describe("every theme on the account", () => {
  it("asks the usual question straight away, with no push before it", async () => {
    const dialog = await pressSignOut();
    expect(dialog).toMatchObject({
      ...NORMAL,
      cancelText: "Cancel",
      confirmText: "Sign Out",
      destructive: true,
    });
    expect(mockSyncAll).not.toHaveBeenCalled();
    expect(mockDispatch).not.toHaveBeenCalled();
  });

  it("asks the usual question with no themes at all", async () => {
    mockState = { savedCustomThemes: [], customThemesSync: syncMeta() };
    expect(await pressSignOut()).toMatchObject(NORMAL);
  });

  it("asks the usual question about a deletion made before the first sync", async () => {
    // A theme the account never had: nothing is lost.
    mockState = phone({
      savedCustomThemes: [],
      customThemesSync: syncMeta({ lastSyncedAt: 0, tombstones: { a: 9 }, clocks: { a: 9 } }),
    });
    expect(await pressSignOut()).toMatchObject(NORMAL);
    expect(mockSyncAll).not.toHaveBeenCalled();
  });

  it("signs out on confirm, pushing first", async () => {
    await answerSignOut(await pressSignOut());
    expect(mockSyncAll).toHaveBeenCalledTimes(1);
    expect(mockSyncAll.mock.invocationCallOrder[0]).toBeLessThan(
      mockStartLogout.mock.invocationCallOrder[0]
    );
    signedOut();
    expect(mockShowConfirm).toHaveBeenCalledTimes(1);
  });
});

describe("a theme change the account has not got", () => {
  it.each([
    ["a change still waiting to go up", { customThemesSync: syncMeta({ clocks: { a: 9 } }) }],
    ["a theme the full account turned away", { customThemesSync: syncMeta({ rejected: ["a"] }) }],
    [
      "a photo not uploaded yet",
      {
        savedCustomThemes: [theme("a", { backgroundType: "image", backgroundImage: "bg-1.jpg" })],
      },
    ],
    [
      "a deletion not yet confirmed",
      { savedCustomThemes: [], customThemesSync: syncMeta({ tombstones: { a: 9 } }) },
    ],
  ])("is pushed first, then warned about in the one dialog (%s)", async (_label, over) => {
    mockState = phone(over);
    const dialog = await pressSignOut();
    expect(dialog).toMatchObject({
      ...UNSAVED,
      cancelText: "Cancel",
      confirmText: "Sign Out",
      destructive: true,
    });
    expect(mockSyncAll).toHaveBeenCalledTimes(1);
    // The spinner shows for the push and is down again before the dialog.
    expect(mockDispatch.mock.calls).toEqual([
      [{ type: "SET_AUTH_BUSY", v: true }],
      [{ type: "SET_AUTH_BUSY", v: false }],
    ]);
    expect(mockSyncAll.mock.invocationCallOrder[0]).toBeLessThan(
      mockShowConfirm.mock.invocationCallOrder[0]
    );
    nothingCleared();
  });

  it("asks the usual question once the push has delivered it", async () => {
    mockState = phone({ customThemesSync: syncMeta({ clocks: { a: 9 } }) });
    mockSyncAll.mockImplementation(async () => {
      mockState = phone({ customThemesSync: syncMeta({ base: { a: 9 } }) });
      return true;
    });
    expect(await pressSignOut()).toMatchObject(NORMAL);
    expect(mockSyncAll).toHaveBeenCalledTimes(1);
  });

  it("still warns when the push could not run at all", async () => {
    mockState = phone({ customThemesSync: syncMeta({ clocks: { a: 9 } }) });
    mockSyncAll.mockRejectedValue(new Error("offline"));
    expect(await pressSignOut()).toMatchObject(UNSAVED);
    expect(mockDispatch).toHaveBeenLastCalledWith({ type: "SET_AUTH_BUSY", v: false });
  });

  it("stays signed in with nothing cleared when the user backs out", async () => {
    mockState = phone({ customThemesSync: syncMeta({ clocks: { a: 9 } }) });
    const dialog = await pressSignOut();
    // Backing out is the dialog closing; the sign-out has nothing to undo.
    await act(async () => {
      dialog.onCancel?.();
    });
    nothingCleared();
    expect(mockDispatch).toHaveBeenLastCalledWith({ type: "SET_AUTH_BUSY", v: false });
  });

  it("signs out fully when the user confirms, with no further question", async () => {
    mockState = phone({ customThemesSync: syncMeta({ rejected: ["a"] }) });
    await answerSignOut(await pressSignOut());
    signedOut();
    // The push before the dialog, and the usual one on the way out.
    expect(mockSyncAll).toHaveBeenCalledTimes(2);
    expect(mockShowConfirm).toHaveBeenCalledTimes(1);
    expect(mockDispatch).toHaveBeenLastCalledWith({ type: "SET_AUTH_BUSY", v: false });
  });
});
