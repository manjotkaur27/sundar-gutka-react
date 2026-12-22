/* eslint-env jest */
import {
  RENEW_AHEAD_MS,
  exchangeSignInCode,
  getAccessToken,
  isDueForRenewal,
  onSessionEnded,
  refreshSession,
  revokeRefreshToken,
} from "./appTokens";

// The SSO's /token: what each answer does to the stored session. The rules
// that matter most — only invalid_grant ever signs anyone out, one refresh at a
// time, and a sign-out during a refresh is never undone by it finishing.

const mockStore = { session: null, generation: 0 };
const mockLogError = jest.fn();

jest.mock("../constant", () => ({
  SSO_SERVICE_URL: "https://sso.test",
  SSO_LOGIN_REDIRECT: "sundargutka://login",
}));

jest.mock("../firebase/crashlytics", () => ({
  logError: (...a) => mockLogError(...a),
  logMessage: jest.fn(),
}));

jest.mock("./tokenStore", () => ({
  tokenGeneration: () => mockStore.generation,
  readToken: jest.fn(async () => mockStore.session?.accessToken ?? null),
  readRefreshToken: jest.fn(async () => mockStore.session?.refreshToken ?? null),
  saveTokens: jest.fn(async (tokens) => {
    mockStore.generation += 1;
    mockStore.session = { refreshToken: null, ...tokens };
    return true;
  }),
  clearToken: jest.fn(async () => {
    mockStore.generation += 1;
    mockStore.session = null;
    return true;
  }),
}));

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (secondsLeft) =>
  `${b64({ alg: "HS256" })}.${b64({
    email: "a@b.c",
    nameID: "a@b.c",
    nameIDFormat: "email",
    exp: Math.floor(Date.now() / 1000) + secondsLeft,
  })}.sig`;
const DAY = 24 * 60 * 60;

const answer = (status, json) => Promise.resolve({ status, json: () => Promise.resolve(json) });
const pair = (secondsLeft = 7 * DAY, refresh = "R2+/=") => ({
  access_token: jwt(secondsLeft),
  token_type: "Bearer",
  expires_in: secondsLeft,
  refresh_token: refresh,
});
const formOf = (call) => Object.fromEntries(new URLSearchParams(call[1].body));

beforeEach(() => {
  jest.clearAllMocks();
  mockStore.session = null;
  mockStore.generation = 0;
  global.fetch = jest.fn();
});

describe("exchangeSignInCode", () => {
  it("sends the code, verifier and return address, and stores the pair it gets", async () => {
    const tokens = pair();
    global.fetch.mockReturnValue(answer(200, tokens));

    const result = await exchangeSignInCode("C0de", "verifier");

    expect(result.status).toBe("ok");
    const [url, init] = global.fetch.mock.calls[0];
    expect(url).toBe("https://sso.test/token");
    expect(init.method).toBe("POST");
    expect(init.headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
    expect(formOf(global.fetch.mock.calls[0])).toEqual({
      grant_type: "authorization_code",
      code: "C0de",
      code_verifier: "verifier",
      redirect_url: "sundargutka://login",
    });
    expect(mockStore.session).toEqual({
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
    });
  });

  it("stores nothing for a refused code", async () => {
    global.fetch.mockReturnValue(answer(400, { error: "invalid_grant" }));
    expect(await exchangeSignInCode("C0de", "v")).toEqual({ status: "rejected" });
    expect(mockStore.session).toBeNull();
  });

  it("treats a 200 without a usable pair as a fault, not a sign-in", async () => {
    global.fetch.mockReturnValue(answer(200, { access_token: "nope", refresh_token: "r" }));
    expect(await exchangeSignInCode("C0de", "v")).toEqual({ status: "unavailable" });
    expect(mockStore.session).toBeNull();
    expect(mockLogError).toHaveBeenCalledTimes(1);
  });
});

describe("refreshSession", () => {
  beforeEach(() => {
    mockStore.session = { accessToken: jwt(60), refreshToken: "R1" };
  });

  it("replaces the stored pair with the new one", async () => {
    const tokens = pair();
    global.fetch.mockReturnValue(answer(200, tokens));

    const result = await refreshSession();

    expect(result).toEqual({ status: "refreshed", accessToken: tokens.access_token });
    expect(formOf(global.fetch.mock.calls[0])).toEqual({
      grant_type: "refresh_token",
      refresh_token: "R1",
    });
    expect(mockStore.session.refreshToken).toBe("R2+/=");
  });

  it("form-encodes a refresh token's + and / so the SSO reads it back intact", async () => {
    mockStore.session.refreshToken = "a+b/c=";
    global.fetch.mockReturnValue(answer(200, pair()));
    await refreshSession();
    expect(global.fetch.mock.calls[0][1].body).toContain("refresh_token=a%2Bb%2Fc%3D");
  });

  it("presents the refresh token once however many callers ask at the same time", async () => {
    let release;
    global.fetch.mockReturnValue(
      new Promise((resolve) => {
        release = () => resolve({ status: 200, json: () => Promise.resolve(pair()) });
      })
    );

    const all = Promise.all([refreshSession(), refreshSession(), getAccessToken()]);
    release();
    const [a, b, token] = await all;

    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(a).toEqual(b);
    expect(token).toBe(a.accessToken);
  });

  it("allows a fresh refresh once the first has settled", async () => {
    global.fetch.mockReturnValue(answer(200, pair()));
    await refreshSession();
    await refreshSession();
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it("ends the session once when the SSO refuses the refresh token", async () => {
    const ended = jest.fn();
    const off = onSessionEnded(ended);
    global.fetch.mockReturnValue(answer(400, { error: "invalid_grant" }));

    expect(await refreshSession()).toEqual({ status: "ended" });

    expect(mockStore.session).toBeNull();
    expect(ended).toHaveBeenCalledTimes(1);
    off();
  });

  it.each([
    ["offline", () => Promise.reject(new TypeError("Network request failed"))],
    [
      "a timeout",
      () => Promise.reject(Object.assign(new Error("Aborted"), { name: "AbortError" })),
    ],
    ["a 500", () => answer(500, null)],
    [
      "a 503 page that is not JSON",
      () => Promise.resolve({ status: 503, json: () => Promise.reject(new Error("html")) }),
    ],
    ["rate limiting", () => answer(429, null)],
    ["an SSO without /token", () => answer(404, null)],
    ["another 400", () => answer(400, { error: "invalid_request" })],
  ])("keeps the session on %s", async (_, reply) => {
    const ended = jest.fn();
    const off = onSessionEnded(ended);
    const before = { ...mockStore.session };
    global.fetch.mockImplementation(reply);

    expect(await refreshSession()).toEqual({ status: "unavailable" });

    expect(mockStore.session).toEqual(before);
    expect(ended).not.toHaveBeenCalled();
    off();
  });

  it("drops its answer when the person signed out while it was in flight", async () => {
    let release;
    global.fetch.mockReturnValue(
      new Promise((resolve) => {
        release = () => resolve({ status: 200, json: () => Promise.resolve(pair()) });
      })
    );

    const pending = refreshSession();
    // Let the refresh read its token and send the request before signing out.
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
    mockStore.generation += 1;
    mockStore.session = null;
    release();

    expect(await pending).toEqual({ status: "superseded" });
    expect(mockStore.session).toBeNull();
  });

  it("does nothing for a session from before refresh tokens", async () => {
    mockStore.session = { accessToken: jwt(60), refreshToken: null };
    expect(await refreshSession()).toEqual({ status: "none" });
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe("getAccessToken", () => {
  it("is null when signed out", async () => {
    expect(await getAccessToken()).toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("hands back a token that is not yet due, without asking the SSO", async () => {
    const token = jwt(3 * DAY);
    mockStore.session = { accessToken: token, refreshToken: "R1" };
    expect(await getAccessToken()).toBe(token);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("renews a token in its last day first", async () => {
    mockStore.session = { accessToken: jwt(DAY / 2), refreshToken: "R1" };
    const tokens = pair();
    global.fetch.mockReturnValue(answer(200, tokens));
    expect(await getAccessToken()).toBe(tokens.access_token);
  });

  it("renews an expired token", async () => {
    mockStore.session = { accessToken: jwt(-3 * DAY), refreshToken: "R1" };
    const tokens = pair();
    global.fetch.mockReturnValue(answer(200, tokens));
    expect(await getAccessToken()).toBe(tokens.access_token);
  });

  it("hands back the stored token when renewal cannot happen right now", async () => {
    const token = jwt(DAY / 2);
    mockStore.session = { accessToken: token, refreshToken: "R1" };
    global.fetch.mockRejectedValue(new TypeError("Network request failed"));
    expect(await getAccessToken()).toBe(token);
  });

  it("is null once the SSO has ended the session", async () => {
    mockStore.session = { accessToken: jwt(-60), refreshToken: "R1" };
    global.fetch.mockReturnValue(answer(400, { error: "invalid_grant" }));
    expect(await getAccessToken()).toBeNull();
  });

  it("leaves a session from before refresh tokens exactly as it was", async () => {
    const token = jwt(-60);
    mockStore.session = { accessToken: token, refreshToken: null };
    expect(await getAccessToken()).toBe(token);
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe("isDueForRenewal", () => {
  it("is due inside the last day, and not before", () => {
    expect(isDueForRenewal(jwt(RENEW_AHEAD_MS / 1000 - 60))).toBe(true);
    expect(isDueForRenewal(jwt(RENEW_AHEAD_MS / 1000 + 60))).toBe(false);
  });

  it("never judges a token it cannot read", () => {
    expect(isDueForRenewal("not-a-jwt")).toBe(false);
  });
});

describe("revokeRefreshToken", () => {
  it("retires the token at /token/revoke", async () => {
    global.fetch.mockReturnValue(answer(200, {}));
    await revokeRefreshToken("R1");
    expect(global.fetch.mock.calls[0][0]).toBe("https://sso.test/token/revoke");
    expect(formOf(global.fetch.mock.calls[0])).toEqual({ token: "R1" });
  });

  it("does nothing without a token, and never throws when offline", async () => {
    await revokeRefreshToken(null);
    expect(global.fetch).not.toHaveBeenCalled();
    global.fetch.mockRejectedValue(new TypeError("Network request failed"));
    await expect(revokeRefreshToken("R1")).resolves.toBeUndefined();
  });
});
