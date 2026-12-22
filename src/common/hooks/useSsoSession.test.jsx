/* eslint-env jest */
import React from "react";
import { AppState, Linking } from "react-native";

import { render, act } from "@testing-library/react-native";

import useSsoSession from "./useSsoSession";

// What a person sees of their sign-in across launches, returns to the app and
// network changes: a session that can renew stays signed in, offline included,
// until the SSO itself ends it; one from before refresh tokens ends with its
// token, as it always has.

const mockDispatch = jest.fn();
const mockInfoToast = jest.fn();
const mockRefresh = jest.fn();
const mockStore = { access: null, refresh: null };
let mockNetListener = null;
let mockEndedListener = null;

jest.mock("react-redux", () => ({ useDispatch: () => mockDispatch }));
jest.mock("@react-native-community/netinfo", () => ({
  addEventListener: (listener) => {
    mockNetListener = listener;
    return () => {
      mockNetListener = null;
    };
  },
}));
jest.mock("../actions", () => ({
  setAuthSession: (value) => ({ type: "SET_AUTH_SESSION", value }),
  clearAuthSession: () => ({ type: "CLEAR_AUTH_SESSION" }),
}));
jest.mock("../firebase/analytics", () => ({ trackSsoEvent: jest.fn() }));
jest.mock("../localization", () => ({ SESSION_EXPIRED: "Session expired" }));
jest.mock("../sso/accountScope", () => ({
  applyAccountScope: jest.fn(() => Promise.resolve()),
  switchAnalyticsAccount: jest.fn(() => Promise.resolve()),
}));
jest.mock("../sso/appTokens", () => {
  const actual = jest.requireActual("../sso/appTokens");
  return {
    RENEW_AHEAD_MS: actual.RENEW_AHEAD_MS,
    isDueForRenewal: actual.isDueForRenewal,
    refreshSession: (...a) => mockRefresh(...a),
    onSessionEnded: (listener) => {
      mockEndedListener = listener;
      return () => {
        mockEndedListener = null;
      };
    },
  };
});
jest.mock("../sso/khalisSso", () => ({ consumeLoginRedirect: jest.fn(() => null) }));
jest.mock("../sso/tokenStore", () => ({
  readToken: jest.fn(async () => mockStore.access),
  readRefreshToken: jest.fn(async () => mockStore.refresh),
  clearToken: jest.fn(async () => {
    mockStore.access = null;
    mockStore.refresh = null;
  }),
  ensureInstallScopedToken: jest.fn(() => Promise.resolve()),
}));
jest.mock("../toast", () => ({ showInfoToast: (...a) => mockInfoToast(...a) }));

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (secondsLeft) =>
  `${b64({ alg: "HS256" })}.${b64({
    email: "a@b.c",
    nameID: "a@b.c",
    nameIDFormat: "email",
    firstname: "A",
    exp: Math.floor(Date.now() / 1000) + secondsLeft,
  })}.sig`;
const DAY = 24 * 60 * 60;

let appStateListener = null;
const Probe = () => {
  useSsoSession();
  return null;
};

const flush = async () => {
  for (let i = 0; i < 10; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await act(async () => {});
  }
};
const launch = async () => {
  const view = render(<Probe />);
  await flush();
  return view;
};
const types = () => mockDispatch.mock.calls.map(([a]) => a.type);
const lastSession = () =>
  mockDispatch.mock.calls
    .map(([a]) => a)
    .filter((a) => a.type === "SET_AUTH_SESSION")
    .pop();

beforeEach(() => {
  jest.clearAllMocks();
  mockStore.access = null;
  mockStore.refresh = null;
  mockNetListener = null;
  mockEndedListener = null;
  jest.spyOn(Linking, "getInitialURL").mockResolvedValue(null);
  jest.spyOn(Linking, "addEventListener").mockReturnValue({ remove: jest.fn() });
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
    appStateListener = listener;
    return { remove: jest.fn() };
  });
});

describe("a session that can renew", () => {
  it("is restored on launch without asking the SSO while its token is fresh", async () => {
    mockStore.access = jwt(5 * DAY);
    mockStore.refresh = "R1";

    await launch();

    expect(mockRefresh).not.toHaveBeenCalled();
    expect(lastSession().value.user.email).toBe("a@b.c");
  });

  it("is renewed on launch in its last day, and shown with the new expiry", async () => {
    mockStore.access = jwt(DAY / 2);
    mockStore.refresh = "R1";
    const renewed = jwt(7 * DAY);
    mockRefresh.mockResolvedValue({ status: "refreshed", accessToken: renewed });

    await launch();

    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(lastSession().value.expiresAt).toBeGreaterThan(Date.now() + 6 * DAY * 1000);
    expect(types()).not.toContain("CLEAR_AUTH_SESSION");
  });

  it("stays signed in when opened offline after its token expired", async () => {
    mockStore.access = jwt(-3 * DAY);
    mockStore.refresh = "R1";
    mockRefresh.mockResolvedValue({ status: "unavailable" });

    await launch();

    expect(lastSession().value.user.email).toBe("a@b.c");
    expect(types()).not.toContain("CLEAR_AUTH_SESSION");
    expect(mockInfoToast).not.toHaveBeenCalled();
  });

  it("is renewed as soon as the network comes back", async () => {
    mockStore.access = jwt(-3 * DAY);
    mockStore.refresh = "R1";
    mockRefresh.mockResolvedValue({ status: "unavailable" });
    await launch();
    act(() => mockNetListener({ isConnected: false, isInternetReachable: false }));
    await flush();
    expect(mockRefresh).toHaveBeenCalledTimes(1);

    mockRefresh.mockResolvedValue({ status: "refreshed", accessToken: jwt(7 * DAY) });
    act(() => mockNetListener({ isConnected: true, isInternetReachable: true }));
    await flush();

    expect(mockRefresh).toHaveBeenCalledTimes(2);
    expect(lastSession().value.expiresAt).toBeGreaterThan(Date.now());
  });

  it("does not ask the SSO when the network merely reports it is still online", async () => {
    mockStore.access = jwt(5 * DAY);
    mockStore.refresh = "R1";
    await launch();
    act(() => mockNetListener({ isConnected: true, isInternetReachable: true }));
    await flush();
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it("is renewed on returning to the app once due", async () => {
    mockStore.access = jwt(5 * DAY);
    mockStore.refresh = "R1";
    await launch();
    mockStore.access = jwt(DAY / 2);
    mockRefresh.mockResolvedValue({ status: "refreshed", accessToken: jwt(7 * DAY) });

    act(() => appStateListener("active"));
    await flush();

    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it("ends, with a message, when the SSO refuses its refresh token", async () => {
    mockStore.access = jwt(5 * DAY);
    mockStore.refresh = "R1";
    await launch();

    // Whichever request found out, the session ends here.
    await act(async () => mockEndedListener());
    await flush();

    expect(types()).toContain("CLEAR_AUTH_SESSION");
    expect(mockInfoToast).toHaveBeenCalledWith("Session expired");
  });

  it("is left alone on launch when the SSO ended it during the renewal", async () => {
    mockStore.access = jwt(-60);
    mockStore.refresh = "R1";
    mockRefresh.mockImplementation(async () => {
      mockEndedListener();
      return { status: "ended" };
    });

    await launch();

    // Signed out once, by the listener, and never shown as signed in.
    expect(types().filter((t) => t === "CLEAR_AUTH_SESSION")).toHaveLength(1);
    expect(types()).not.toContain("SET_AUTH_SESSION");
  });
});

describe("a session from before refresh tokens", () => {
  it("is restored on launch while its token is valid", async () => {
    mockStore.access = jwt(3 * DAY);
    await launch();
    expect(lastSession().value.user.email).toBe("a@b.c");
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it("ends quietly on launch once its token has expired", async () => {
    mockStore.access = jwt(-60);
    await launch();
    expect(types()).toContain("CLEAR_AUTH_SESSION");
    expect(types()).not.toContain("SET_AUTH_SESSION");
    expect(mockInfoToast).not.toHaveBeenCalled();
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it("ends with a message when it expires while the app is in the background", async () => {
    mockStore.access = jwt(3 * DAY);
    await launch();
    mockStore.access = jwt(-60);

    act(() => appStateListener("active"));
    await flush();

    expect(types()).toContain("CLEAR_AUTH_SESSION");
    expect(mockInfoToast).toHaveBeenCalledWith("Session expired");
  });
});

describe("signed out", () => {
  it("shows signed out on launch and stays silent on returning to the app", async () => {
    await launch();
    expect(types()).toEqual(["CLEAR_AUTH_SESSION"]);

    act(() => appStateListener("active"));
    await flush();

    expect(types()).toEqual(["CLEAR_AUTH_SESSION"]);
    expect(mockInfoToast).not.toHaveBeenCalled();
  });
});
