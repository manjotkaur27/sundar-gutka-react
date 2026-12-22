/* eslint-env jest */
import React from "react";
import { AppState, Linking } from "react-native";

import { act, render } from "@testing-library/react-native";

import { authedRequest } from "../../services/khalisRequest";
import useSsoSession from "../hooks/useSsoSession";

// The whole path of a token the users API refuses, through the real modules:
// khalisRequest reports the 401, sessionRejection carries it, useSsoSession
// asks appTokens to renew, and appTokens talks to the SSO's /token. Only the
// Keychain (an in-memory pair) and the network (fetch) stand in.

const API = "https://api.test/folders";
const mockDispatch = jest.fn();
const mockToast = jest.fn();
const mockKeychain = { session: null, generation: 0 };

jest.mock("react-redux", () => ({ useDispatch: () => mockDispatch }));
jest.mock("@react-native-community/netinfo", () => ({ addEventListener: () => () => {} }));
jest.mock("@common", () => ({
  isNetworkFailure: (error) => error?.message === "Network request failed",
  logError: jest.fn(),
  logMessage: jest.fn(),
}));
jest.mock("../constant", () => ({
  SSO_SERVICE_URL: "https://sso.test",
  SSO_LOGIN_REDIRECT: "sundargutka://login",
}));
jest.mock("../actions", () => ({
  setAuthSession: (value) => ({ type: "SET_AUTH_SESSION", value }),
  clearAuthSession: () => ({ type: "CLEAR_AUTH_SESSION" }),
}));
jest.mock("../firebase/analytics", () => ({ trackSsoEvent: jest.fn() }));
jest.mock("../firebase/crashlytics", () => ({ logError: jest.fn(), logMessage: jest.fn() }));
jest.mock("../localization", () => ({ SESSION_EXPIRED: "Session expired" }));
jest.mock("./accountScope", () => ({
  applyAccountScope: jest.fn(async () => {}),
  switchAnalyticsAccount: jest.fn(async () => {}),
}));
jest.mock("./khalisSso", () => ({ consumeLoginRedirect: jest.fn(async () => null) }));
jest.mock("./tokenStore", () => ({
  tokenGeneration: () => mockKeychain.generation,
  readToken: async () => mockKeychain.session?.accessToken ?? null,
  readRefreshToken: async () => mockKeychain.session?.refreshToken ?? null,
  saveTokens: async ({ accessToken, refreshToken = null }) => {
    mockKeychain.session = { accessToken, refreshToken };
    mockKeychain.generation += 1;
    return true;
  },
  clearToken: async () => {
    mockKeychain.session = null;
    mockKeychain.generation += 1;
  },
  ensureInstallScopedToken: async () => {},
}));
jest.mock("../toast", () => ({ showInfoToast: (...a) => mockToast(...a) }));

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
/** A JWT with `days` of life left, told apart by `jti`. */
const jwt = (jti, days = 6) =>
  `${b64({ alg: "HS256" })}.${b64({
    jti,
    email: "a@b.c",
    nameID: "a@b.c",
    nameIDFormat: "email",
    firstname: "A",
    exp: Math.floor(Date.now() / 1000) + days * 24 * 60 * 60,
  })}.sig`;

const OLD = jwt("old");
const NEW = jwt("new");

const json = (status, body) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => body,
  text: async () => JSON.stringify(body),
});

/** How the SSO answers a refresh; set per test. */
let ssoAnswer;
/** The tokens the users API still takes. */
let apiTakes;

const tokenCalls = () =>
  global.fetch.mock.calls.filter(([url]) => url === "https://sso.test/token");
const actionsOf = (type) => mockDispatch.mock.calls.filter(([action]) => action.type === type);

const Probe = () => {
  useSsoSession();
  return null;
};

const flush = () =>
  act(async () => {
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockKeychain.session = { accessToken: OLD, refreshToken: "refresh-1" };
  mockKeychain.generation = 0;
  apiTakes = new Set([NEW]);
  ssoAnswer = () =>
    json(200, { access_token: NEW, refresh_token: "refresh-2", token_type: "Bearer" });
  global.fetch = jest.fn(async (url, init) => {
    if (url === "https://sso.test/token") return ssoAnswer();
    const token = init.headers.Authorization?.replace("Bearer ", "");
    return apiTakes.has(token)
      ? json(200, { folders: [] })
      : json(401, { message: "Unauthorized" });
  });
  jest.spyOn(Linking, "getInitialURL").mockResolvedValue(null);
  jest.spyOn(Linking, "addEventListener").mockReturnValue({ remove: jest.fn() });
  jest.spyOn(AppState, "addEventListener").mockReturnValue({ remove: jest.fn() });
});

/** Launches signed in with OLD, then forgets the launch's own calls. */
const launch = async () => {
  render(<Probe />);
  await flush();
  expect(actionsOf("SET_AUTH_SESSION")).toHaveLength(1);
  jest.clearAllMocks();
};

describe("a token the users API refuses", () => {
  it("is renewed with the SSO, and the next request goes out with the new token", async () => {
    await launch();

    const refused = await authedRequest(API);
    await flush();

    expect(refused.status).toBe(401);
    expect(tokenCalls()).toHaveLength(1);
    expect(tokenCalls()[0][1].body).toBe("grant_type=refresh_token&refresh_token=refresh-1");
    expect(mockKeychain.session).toEqual({ accessToken: NEW, refreshToken: "refresh-2" });
    expect(actionsOf("SET_AUTH_SESSION")).toHaveLength(1);
    expect(actionsOf("CLEAR_AUTH_SESSION")).toHaveLength(0);
    expect(mockToast).not.toHaveBeenCalled();

    const next = await authedRequest(API);

    expect(next).toEqual({ ok: true, status: 200, data: { folders: [] } });
  });

  it("presents the refresh token once when several requests are refused together", async () => {
    // Presenting a rotated refresh token twice reads as theft and ends the sign-in.
    await launch();

    await Promise.all([authedRequest(API), authedRequest(API), authedRequest(API)]);
    await flush();

    expect(tokenCalls()).toHaveLength(1);
    expect(mockKeychain.session.accessToken).toBe(NEW);
    expect(actionsOf("CLEAR_AUTH_SESSION")).toHaveLength(0);
  });

  it("signs out once when the SSO refuses the refresh token too", async () => {
    // Password changed on another device, or signed out everywhere.
    ssoAnswer = () => json(400, { error: "invalid_grant" });
    await launch();

    await Promise.all([authedRequest(API), authedRequest(API)]);
    await flush();

    expect(tokenCalls()).toHaveLength(1);
    expect(mockKeychain.session).toBeNull();
    expect(actionsOf("CLEAR_AUTH_SESSION")).toHaveLength(1);
    expect(mockToast).toHaveBeenCalledTimes(1);
    expect(mockToast).toHaveBeenCalledWith("Session expired");
  });

  it("stays signed in when the SSO cannot be reached", async () => {
    ssoAnswer = () => {
      throw new TypeError("Network request failed");
    };
    await launch();

    await authedRequest(API);
    await flush();

    expect(mockKeychain.session.accessToken).toBe(OLD);
    expect(actionsOf("CLEAR_AUTH_SESSION")).toHaveLength(0);
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("signs out when the API refuses the renewed token as well", async () => {
    // The API will not take this SSO's tokens: renewing again would only loop.
    apiTakes = new Set();
    await launch();

    await authedRequest(API);
    await flush();
    await authedRequest(API);
    await flush();

    expect(tokenCalls()).toHaveLength(1);
    expect(mockKeychain.session).toBeNull();
    expect(actionsOf("CLEAR_AUTH_SESSION")).toHaveLength(1);
    expect(mockToast).toHaveBeenCalledTimes(1);
  });
});
