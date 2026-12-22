/* eslint-env jest */
import { InAppBrowser } from "react-native-inappbrowser-reborn";
import {
  buildLoginUrl,
  consumeLoginRedirect,
  resetConsumedRedirect,
  startLogin,
  startLogout,
} from "./khalisSso";

// InAppBrowser keeps ONE redirect handler and asserts it is unset before
// opening a session, so a second overlapping call throws "openAuth is in a bad
// state" and the login falls back to the system browser. The Redux `busy` flag
// in useSsoActions cannot prevent that on its own: it is set by a dispatch that
// a second tap can beat. These tests pin the guard that can.

const mockLogError = jest.fn();
const mockLogMessage = jest.fn();
const mockOpenURL = jest.fn();
const mockExchange = jest.fn();
const mockRevoke = jest.fn();
const mockCreatePkce = jest.fn();
const mockStore = {
  saveTokens: jest.fn().mockResolvedValue(true),
  clearToken: jest.fn().mockResolvedValue(true),
  readRefreshToken: jest.fn().mockResolvedValue("R1"),
  savePendingVerifier: jest.fn().mockResolvedValue(true),
  readPendingVerifier: jest.fn().mockResolvedValue("the-verifier"),
  clearPendingVerifier: jest.fn().mockResolvedValue(undefined),
};

jest.mock("react-native-inappbrowser-reborn", () => ({
  InAppBrowser: { openAuth: jest.fn(), closeAuth: jest.fn() },
}));

jest.mock("react-native", () => ({
  Linking: { openURL: (...a) => mockOpenURL(...a) },
  Platform: { OS: "android", select: (o) => o.android },
}));

jest.mock("../firebase/crashlytics", () => ({
  logError: (...a) => mockLogError(...a),
  logMessage: (...a) => mockLogMessage(...a),
  logNetworkError: jest.fn(),
}));

jest.mock("./jwt", () => ({
  // Validity is decided elsewhere and has its own tests; what matters here is
  // that logout gets far enough to open a browser.
  isTokenValid: () => true,
  decodeJwtPayload: () => ({ exp: Math.floor(Date.now() / 1000) + 3600, sub: "u1" }),
  toSessionUser: () => ({ id: "u1" }),
}));

jest.mock("./tokenStore", () => ({
  saveTokens: (...a) => mockStore.saveTokens(...a),
  clearToken: (...a) => mockStore.clearToken(...a),
  readRefreshToken: (...a) => mockStore.readRefreshToken(...a),
  savePendingVerifier: (...a) => mockStore.savePendingVerifier(...a),
  readPendingVerifier: (...a) => mockStore.readPendingVerifier(...a),
  clearPendingVerifier: (...a) => mockStore.clearPendingVerifier(...a),
}));

jest.mock("./appTokens", () => ({
  exchangeSignInCode: (...a) => mockExchange(...a),
  revokeRefreshToken: (...a) => mockRevoke(...a),
}));

jest.mock("./pkce", () => ({ createPkce: () => mockCreatePkce() }));

jest.mock("../constant", () => ({
  SSO_SERVICE_URL: "https://sso.test",
  SSO_LOGIN_REDIRECT: "sundargutka://login",
  SSO_LOGOUT_REDIRECT: "sundargutka://logout",
}));

jest.mock("@theme/palette", () => ({
  brandMarks: { inAppBrowser: { chrome: "#000000", onChrome: "#ffffff" } },
}));

beforeEach(() => {
  jest.clearAllMocks();
  resetConsumedRedirect();
  mockOpenURL.mockResolvedValue(true);
  mockCreatePkce.mockReturnValue({ verifier: "the-verifier", challenge: "the-challenge" });
  mockStore.savePendingVerifier.mockResolvedValue(true);
  mockStore.readPendingVerifier.mockResolvedValue("the-verifier");
  mockExchange.mockResolvedValue({
    status: "ok",
    tokens: { accessToken: "access.jwt.x", refreshToken: "R1" },
  });
});

describe("startLogin concurrency", () => {
  it("opens one browser session when tapped twice", async () => {
    let release;
    InAppBrowser.openAuth.mockReturnValue(
      new Promise((resolve) => {
        release = () => resolve({ type: "cancel" });
      })
    );

    const first = startLogin();
    const second = startLogin();
    release();
    const [a, b] = await Promise.all([first, second]);

    // One session, and the loser is handed the winner's outcome rather than a
    // second openAuth that would trip the invariant.
    expect(InAppBrowser.openAuth).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
  });

  it("allows a fresh attempt once the first has settled", async () => {
    InAppBrowser.openAuth.mockResolvedValue({ type: "cancel" });

    await startLogin();
    await startLogin();

    expect(InAppBrowser.openAuth).toHaveBeenCalledTimes(2);
  });

  it("releases the guard even when the session throws", async () => {
    InAppBrowser.openAuth.mockRejectedValueOnce(new Error("in a bad state"));
    await startLogin();

    InAppBrowser.openAuth.mockResolvedValue({ type: "cancel" });
    const again = await startLogin();

    expect(again).toEqual({ status: "cancelled" });
  });
});

describe("what reaches Crashlytics", () => {
  it("records a breadcrumb, not an error, when the system browser takes over", async () => {
    InAppBrowser.openAuth.mockRejectedValue(new Error("in a bad state"));

    const result = await startLogin();

    // The user is still signing in, so this is context for a later report.
    expect(result).toEqual({ status: "pending" });
    expect(mockLogMessage).toHaveBeenCalledTimes(1);
    expect(mockLogError).not.toHaveBeenCalled();
  });

  it("records an error only when neither browser would open", async () => {
    InAppBrowser.openAuth.mockRejectedValue(new Error("in a bad state"));
    mockOpenURL.mockRejectedValue(new Error("no browser"));

    const result = await startLogin();

    expect(result).toEqual({ status: "error" });
    expect(mockLogError).toHaveBeenCalledTimes(2);
  });
});

describe("startLogout concurrency", () => {
  it("opens one browser session when tapped twice", async () => {
    let release;
    InAppBrowser.openAuth.mockReturnValue(
      new Promise((resolve) => {
        release = () => resolve({ type: "success" });
      })
    );
    const first = startLogout("valid.token.here");
    const second = startLogout("valid.token.here");
    release();
    const [a, b] = await Promise.all([first, second]);

    expect(InAppBrowser.openAuth).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
  });
});

describe("signing in with a refresh token (PKCE)", () => {
  it("sends an S256 challenge, its verifier saved before the browser opens", async () => {
    InAppBrowser.openAuth.mockResolvedValue({ type: "cancel" });

    await startLogin();

    expect(mockStore.savePendingVerifier).toHaveBeenCalledWith("the-verifier");
    const saveOrder = mockStore.savePendingVerifier.mock.invocationCallOrder[0];
    expect(saveOrder).toBeLessThan(InAppBrowser.openAuth.mock.invocationCallOrder[0]);
    expect(InAppBrowser.openAuth.mock.calls[0][0]).toBe(
      "https://sso.test/login/sso?redirect_url=sundargutka%3A%2F%2Flogin" +
        "&code_challenge=the-challenge&code_challenge_method=S256"
    );
  });

  it("still signs in the old way when there is no secure random source", async () => {
    mockCreatePkce.mockImplementation(() => {
      throw new Error("Native module not found");
    });
    InAppBrowser.openAuth.mockResolvedValue({ type: "cancel" });

    await startLogin();

    expect(InAppBrowser.openAuth.mock.calls[0][0]).toBe(buildLoginUrl());
    expect(mockLogError).toHaveBeenCalledTimes(1);
  });

  it("still signs in the old way when the verifier cannot be saved", async () => {
    mockStore.savePendingVerifier.mockResolvedValue(false);
    InAppBrowser.openAuth.mockResolvedValue({ type: "cancel" });
    await startLogin();
    expect(InAppBrowser.openAuth.mock.calls[0][0]).toBe(buildLoginUrl());
  });

  it("swaps the returned code with the saved verifier, and the session can renew", async () => {
    InAppBrowser.openAuth.mockResolvedValue({
      type: "success",
      url: "sundargutka://login?code=C0de",
    });

    const result = await startLogin();

    expect(mockExchange).toHaveBeenCalledWith("C0de", "the-verifier");
    expect(mockStore.clearPendingVerifier).toHaveBeenCalled();
    expect(result.status).toBe("success");
  });

  it("redeems a code once when Android delivers the redirect twice", async () => {
    let release;
    mockExchange.mockReturnValue(
      new Promise((resolve) => {
        release = () =>
          resolve({ status: "ok", tokens: { accessToken: "access.jwt.x", refreshToken: "R1" } });
      })
    );

    const viaBrowser = consumeLoginRedirect("sundargutka://login?code=C0de");
    const viaLinking = consumeLoginRedirect("sundargutka://login?code=C0de");
    release();
    const [a, b] = await Promise.all([viaBrowser, viaLinking]);

    // A second presentation would make the SSO end the sign-in it just gave.
    expect(mockExchange).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
    expect(a.refreshable).toBe(true);
  });

  it("fails the sign-in, keeping the verifier, when the code is refused", async () => {
    mockExchange.mockResolvedValue({ status: "rejected" });

    expect(await consumeLoginRedirect("sundargutka://login?code=Planted")).toBeNull();

    // A code pushed at the app by something else must not spoil the real
    // sign-in still going on in the browser.
    expect(mockStore.clearPendingVerifier).not.toHaveBeenCalled();
  });

  it("refuses a code when no sign-in was started on this install", async () => {
    mockStore.readPendingVerifier.mockResolvedValue(null);
    expect(await consumeLoginRedirect("sundargutka://login?code=C0de")).toBeNull();
    expect(mockExchange).not.toHaveBeenCalled();
  });

  it("accepts a token from an SSO without refresh tokens, as before", async () => {
    const result = await consumeLoginRedirect("sundargutka://login?token=a.b.c");

    expect(mockStore.saveTokens).toHaveBeenCalledWith({ accessToken: "a.b.c" });
    expect(mockExchange).not.toHaveBeenCalled();
    expect(result.refreshable).toBe(false);
  });

  it("ignores redirects for anything but sign-in", async () => {
    expect(await consumeLoginRedirect("sundargutka://logout?code=C0de")).toBeNull();
    expect(await consumeLoginRedirect("sundargutka://login")).toBeNull();
    expect(mockExchange).not.toHaveBeenCalled();
  });
});

describe("signing out with a refresh token", () => {
  it("leaves it to /logout/all, which ends every sign-in, when that page completes", async () => {
    InAppBrowser.openAuth.mockResolvedValue({ type: "success" });
    expect(await startLogout("valid.token.here")).toEqual({ remote: true });
    expect(mockStore.clearToken).toHaveBeenCalled();
    expect(mockRevoke).not.toHaveBeenCalled();
  });

  it("retires this device's refresh token when the sign-out page is closed early", async () => {
    InAppBrowser.openAuth.mockResolvedValue({ type: "cancel" });
    expect(await startLogout("valid.token.here")).toEqual({ remote: false });
    expect(mockRevoke).toHaveBeenCalledWith("R1");
  });

  it("retires it when there is no token to end the browser's sign-in with", async () => {
    expect(await startLogout(null)).toEqual({ remote: false });
    expect(InAppBrowser.openAuth).not.toHaveBeenCalled();
    expect(mockRevoke).toHaveBeenCalledWith("R1");
  });

  it("retires it when no browser will open", async () => {
    InAppBrowser.openAuth.mockRejectedValue(new Error("bad state"));
    mockOpenURL.mockRejectedValue(new Error("no browser"));
    expect(await startLogout("valid.token.here")).toEqual({ remote: false });
    expect(mockRevoke).toHaveBeenCalledWith("R1");
  });
});
