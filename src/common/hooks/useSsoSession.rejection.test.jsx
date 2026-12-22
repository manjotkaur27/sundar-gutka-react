/* eslint-env jest */
import React from "react";
import { AppState, Linking } from "react-native";

import { act, render } from "@testing-library/react-native";

import { reportTokenRejected } from "../sso/sessionRejection";

import useSsoSession from "./useSsoSession";

// When the users API refuses the token of a session that cannot renew (no
// refresh token), the session ends the way an expiry ends it: token cleared, database detached, signed out, and the
// SESSION_EXPIRED toast. It must NOT purge preferences (an API refusal is not
// the user's decision), must ignore a refusal of a token a newer sign-in has
// already replaced, and must end the session once however many requests were
// refused together.
//
// A session that can renew renews instead, and ends only when the SSO refuses
// the renewal or the API refuses the renewed token too.
//
// The real sessionRejection module carries the reports, so this is the same
// path a 401 from khalisRequest or dashboardSync takes.

const mockDispatch = jest.fn();
const mockTrack = jest.fn();
const mockLogError = jest.fn();
const mockToast = jest.fn();
const mockApplyScope = jest.fn();
const mockSwitchAnalytics = jest.fn();
const mockPurge = jest.fn();
const mockWriteLastAccount = jest.fn();
const mockReadToken = jest.fn();
const mockReadRefreshToken = jest.fn();
const mockClearToken = jest.fn();
const mockRefresh = jest.fn();
const mockIsTokenValid = jest.fn();
const mockEvents = [];

jest.mock("react-redux", () => ({ useDispatch: () => mockDispatch }));
jest.mock("@react-native-community/netinfo", () => ({ addEventListener: () => () => {} }));
jest.mock("../actions", () => ({
  setAuthSession: (value) => ({ type: "SET_AUTH_SESSION", value }),
  clearAuthSession: () => ({ type: "CLEAR_AUTH_SESSION" }),
}));
jest.mock("../firebase/analytics", () => ({ trackSsoEvent: (...a) => mockTrack(...a) }));
jest.mock("../firebase/crashlytics", () => ({ logError: (...a) => mockLogError(...a) }));
jest.mock("../localization", () => ({ SESSION_EXPIRED: "Session expired" }));
jest.mock("../sso/accountScope", () => ({
  applyAccountScope: (...a) => mockApplyScope(...a),
  switchAnalyticsAccount: (...a) => mockSwitchAnalytics(...a),
  purgeLocalUserData: (...a) => mockPurge(...a),
  writeLastAccount: (...a) => mockWriteLastAccount(...a),
}));
jest.mock("../sso/appTokens", () => ({
  RENEW_AHEAD_MS: 24 * 60 * 60 * 1000,
  isDueForRenewal: () => false,
  refreshSession: (...a) => mockRefresh(...a),
  onSessionEnded: () => () => {},
}));
jest.mock("../sso/jwt", () => ({
  decodeJwtPayload: () => ({ email: "a@b.c", exp: 4102444800 }),
  isTokenValid: (...a) => mockIsTokenValid(...a),
  toSessionUser: (payload) => ({ email: payload.email }),
}));
jest.mock("../sso/khalisSso", () => ({ consumeLoginRedirect: jest.fn(async () => null) }));
jest.mock("../sso/tokenStore", () => ({
  readToken: (...a) => mockReadToken(...a),
  readRefreshToken: (...a) => mockReadRefreshToken(...a),
  clearToken: (...a) => mockClearToken(...a),
  ensureInstallScopedToken: jest.fn(async () => {}),
}));
jest.mock("../toast", () => ({ showInfoToast: (...a) => mockToast(...a) }));

/** What the Keychain holds; clearToken empties it. */
let storedToken;

const Probe = () => {
  useSsoSession();
  return null;
};

/** Runs every pending promise continuation. */
const flush = () =>
  act(async () => {
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
  });

const mount = async () => {
  const view = render(<Probe />);
  await flush();
  return view;
};

const reject = async (...tokens) => {
  tokens.forEach((token) => reportTokenRejected(token));
  await flush();
};

const clearAuthCalls = () =>
  mockDispatch.mock.calls.filter(([action]) => action.type === "CLEAR_AUTH_SESSION");

let appStateListener;

beforeEach(() => {
  jest.clearAllMocks();
  mockEvents.length = 0;
  storedToken = "tok-a";
  mockReadToken.mockImplementation(async () => storedToken);
  // A sign-in from before refresh tokens, unless a test gives it one.
  mockReadRefreshToken.mockResolvedValue(null);
  mockClearToken.mockImplementation(async () => {
    mockEvents.push("clearToken");
    storedToken = null;
  });
  mockSwitchAnalytics.mockImplementation(async () => mockEvents.push("switchAnalytics"));
  mockDispatch.mockImplementation((action) => mockEvents.push(action.type));
  mockTrack.mockImplementation((name) => mockEvents.push(`track:${name}`));
  mockToast.mockImplementation(() => mockEvents.push("toast"));
  mockIsTokenValid.mockReturnValue(true);
  jest.spyOn(Linking, "getInitialURL").mockResolvedValue(null);
  jest.spyOn(Linking, "addEventListener").mockReturnValue({ remove: jest.fn() });
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
    appStateListener = listener;
    return { remove: jest.fn() };
  });
});

/** Mounts signed in as `tok-a`, then forgets the launch's own calls. */
const mountSignedIn = async () => {
  const view = await mount();
  expect(mockDispatch).toHaveBeenCalledWith(expect.objectContaining({ type: "SET_AUTH_SESSION" }));
  jest.clearAllMocks();
  mockEvents.length = 0;
  return view;
};

describe("a refusal of the token this session holds", () => {
  it("ends the session with the expiry toast", async () => {
    await mountSignedIn();

    await reject("tok-a");

    expect(mockClearToken).toHaveBeenCalledTimes(1);
    expect(mockSwitchAnalytics).toHaveBeenCalledWith(null);
    expect(clearAuthCalls()).toHaveLength(1);
    expect(mockToast).toHaveBeenCalledTimes(1);
    expect(mockToast).toHaveBeenCalledWith("Session expired");
  });

  it("records it as a rejection, not an expiry", async () => {
    await mountSignedIn();

    await reject("tok-a");

    expect(mockTrack).toHaveBeenCalledTimes(1);
    expect(mockTrack).toHaveBeenCalledWith("session_expired", { reason: "rejected" });
  });

  it("detaches the database before announcing the signed-out session", async () => {
    // Otherwise a frame renders a signed-out dashboard over the account's numbers.
    await mountSignedIn();

    await reject("tok-a");

    expect(mockEvents).toEqual([
      "clearToken",
      "switchAnalytics",
      "CLEAR_AUTH_SESSION",
      "track:session_expired",
      "toast",
    ]);
  });

  it("keeps the preferences and the device's account", async () => {
    // A refusal is not the user's decision: reminders and layout stay, and the
    // device still belongs to that account for the next sign-in.
    await mountSignedIn();

    await reject("tok-a");

    expect(mockPurge).not.toHaveBeenCalled();
    expect(mockWriteLastAccount).not.toHaveBeenCalled();
  });

  it("ends the session once for a burst of refusals", async () => {
    // Every sync in flight is refused together.
    await mountSignedIn();

    await reject("tok-a", "tok-a", "tok-a", "tok-a");

    expect(mockClearToken).toHaveBeenCalledTimes(1);
    expect(clearAuthCalls()).toHaveLength(1);
    expect(mockTrack).toHaveBeenCalledTimes(1);
    expect(mockToast).toHaveBeenCalledTimes(1);
  });

  it("ignores a refusal arriving after the session already ended", async () => {
    await mountSignedIn();
    await reject("tok-a");
    jest.clearAllMocks();

    await reject("tok-a");

    expect(mockClearToken).not.toHaveBeenCalled();
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("does not even read the Keychain for the token it already ended", async () => {
    await mountSignedIn();
    await reject("tok-a");
    jest.clearAllMocks();

    await reject("tok-a");

    expect(mockReadToken).not.toHaveBeenCalled();
  });

  it("ends once when a slow read returns the old token after the first end finished", async () => {
    // The second request's Keychain read was issued before the clear and
    // answers only once the first refusal has fully ended the session.
    await mountSignedIn();
    let resolveSecondRead;
    mockReadToken
      .mockImplementationOnce(async () => "tok-a")
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecondRead = resolve;
          })
      );

    reportTokenRejected("tok-a");
    reportTokenRejected("tok-a");
    await flush();
    expect(mockToast).toHaveBeenCalledTimes(1);

    resolveSecondRead("tok-a");
    await flush();

    expect(mockClearToken).toHaveBeenCalledTimes(1);
    expect(clearAuthCalls()).toHaveLength(1);
    expect(mockTrack).toHaveBeenCalledTimes(1);
    expect(mockToast).toHaveBeenCalledTimes(1);
  });

  it("still ends the NEXT session when its own token is refused", async () => {
    // Remembering the ended token must not block a later sign-in's token.
    await mountSignedIn();
    await reject("tok-a");
    jest.clearAllMocks();
    storedToken = "tok-b";

    await reject("tok-b");

    expect(mockClearToken).toHaveBeenCalledTimes(1);
    expect(mockTrack).toHaveBeenCalledWith("session_expired", { reason: "rejected" });
    expect(mockToast).toHaveBeenCalledTimes(1);
  });
});

describe("refusals that end nothing", () => {
  it("ignores a refusal of a token a newer sign-in has replaced", async () => {
    await mountSignedIn();
    storedToken = "tok-b";

    await reject("tok-a");

    expect(mockClearToken).not.toHaveBeenCalled();
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(mockTrack).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("ignores a refusal while signed out — no toast", async () => {
    await mountSignedIn();
    storedToken = null;

    await reject("tok-a");

    expect(mockClearToken).not.toHaveBeenCalled();
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("ignores a refusal on a launch that had no session at all", async () => {
    storedToken = null;
    await mount();
    // The launch itself clears quietly: no toast, no event.
    expect(mockToast).not.toHaveBeenCalled();
    expect(mockTrack).not.toHaveBeenCalled();
    jest.clearAllMocks();

    await reject("tok-a");

    expect(mockClearToken).not.toHaveBeenCalled();
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("ends the session once when the stale token's refusal is mixed into a burst", async () => {
    await mountSignedIn();

    await reject("tok-old", "tok-a", "tok-old", "tok-a");

    expect(mockClearToken).toHaveBeenCalledTimes(1);
    expect(mockToast).toHaveBeenCalledTimes(1);
  });
});

describe("the subscription's lifetime", () => {
  it("stops listening on unmount", async () => {
    const view = await mountSignedIn();
    view.unmount();

    await reject("tok-a");

    expect(mockClearToken).not.toHaveBeenCalled();
    expect(mockDispatch).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("ends nothing when it unmounts while the token is still being read", async () => {
    const view = await mountSignedIn();
    let resolveRead;
    mockReadToken.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRead = resolve;
        })
    );

    reportTokenRejected("tok-a");
    view.unmount();
    resolveRead("tok-a");
    await flush();

    expect(mockClearToken).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("listens once after a remount, not twice", async () => {
    const first = await mountSignedIn();
    first.unmount();
    await mountSignedIn();

    await reject("tok-a");

    expect(mockClearToken).toHaveBeenCalledTimes(1);
    expect(mockToast).toHaveBeenCalledTimes(1);
  });
});

describe("when ending the session fails", () => {
  it("logs it and lets the NEXT refusal of the same token end the session", async () => {
    await mountSignedIn();
    mockClearToken.mockImplementationOnce(async () => {
      throw new Error("keychain locked");
    });

    await reject("tok-a");

    expect(mockLogError).toHaveBeenCalledTimes(1);
    expect(mockLogError.mock.calls[0][0].message).toContain("keychain locked");
    expect(mockToast).not.toHaveBeenCalled();

    // The token is still stored, so the next refusal is still this session's.
    await reject("tok-a");

    expect(mockClearToken).toHaveBeenCalledTimes(2);
    expect(clearAuthCalls()).toHaveLength(1);
    expect(mockToast).toHaveBeenCalledTimes(1);
  });
});

describe("a refusal of a session that can renew", () => {
  beforeEach(() => {
    mockReadRefreshToken.mockResolvedValue("refresh-a");
  });

  const sessionUpdates = () =>
    mockDispatch.mock.calls.filter(([action]) => action.type === "SET_AUTH_SESSION");

  it("renews instead of signing out, and carries on with the new token", async () => {
    await mountSignedIn();
    mockRefresh.mockImplementation(async () => {
      storedToken = "tok-b";
      return { status: "refreshed", accessToken: "tok-b" };
    });

    await reject("tok-a");

    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(mockClearToken).not.toHaveBeenCalled();
    expect(clearAuthCalls()).toHaveLength(0);
    expect(mockToast).not.toHaveBeenCalled();
    expect(sessionUpdates()).toHaveLength(1);
  });

  it("renews once for a burst of refusals", async () => {
    await mountSignedIn();
    mockRefresh.mockImplementation(async () => {
      storedToken = "tok-b";
      return { status: "refreshed", accessToken: "tok-b" };
    });

    await reject("tok-a", "tok-a", "tok-a");

    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it("ends the session when the renewed token is refused as well", async () => {
    // Renewing again would only go round: the API will not take this SSO's tokens.
    await mountSignedIn();
    mockRefresh.mockImplementation(async () => {
      storedToken = "tok-b";
      return { status: "refreshed", accessToken: "tok-b" };
    });
    await reject("tok-a");

    await reject("tok-b");

    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(mockClearToken).toHaveBeenCalledTimes(1);
    expect(mockTrack).toHaveBeenCalledWith("session_expired", { reason: "rejected" });
    expect(mockToast).toHaveBeenCalledTimes(1);
  });

  it("leaves the ending to the SSO's refusal of the renewal", async () => {
    // refreshSession has cleared the tokens and told onSessionEnded already.
    await mountSignedIn();
    mockRefresh.mockResolvedValue({ status: "ended" });

    await reject("tok-a");

    expect(mockClearToken).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("keeps the session when the SSO cannot be reached, and asks again on the next refusal", async () => {
    await mountSignedIn();
    mockRefresh.mockResolvedValue({ status: "unavailable" });

    await reject("tok-a");

    expect(mockClearToken).not.toHaveBeenCalled();
    expect(mockToast).not.toHaveBeenCalled();

    await reject("tok-a");

    expect(mockRefresh).toHaveBeenCalledTimes(2);
    expect(mockClearToken).not.toHaveBeenCalled();
  });

  it("ends the session when the refresh token went meanwhile", async () => {
    await mountSignedIn();
    mockRefresh.mockResolvedValue({ status: "none" });

    await reject("tok-a");

    expect(mockClearToken).toHaveBeenCalledTimes(1);
    expect(mockToast).toHaveBeenCalledTimes(1);
  });
});

describe("a token expiry, alongside", () => {
  it("still ends the session with the reason recorded as expired", async () => {
    await mountSignedIn();
    mockIsTokenValid.mockReturnValue(false);

    await act(async () => {
      await appStateListener("active");
    });

    expect(mockTrack).toHaveBeenCalledWith("session_expired", { reason: "expired" });
    expect(mockToast).toHaveBeenCalledWith("Session expired");
  });
});
