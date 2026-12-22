/* eslint-env jest */
/**
 * A 401 from the users API to a request that CARRIED the sign-in token means
 * the token was refused, and the session has to hear of it. Everything else —
 * any other status, a dropped connection, a timeout, or a 401 to a request
 * that sent no token — must report nothing, or a flaky network would sign the
 * user out.
 *
 * The real sessionRejection module is used, so what is asserted is what the
 * session hook would actually receive.
 */
import { onTokenRejected } from "@common/sso/sessionRejection";
import { authedRequest, request } from "./khalisRequest";
import { registerPushDevice } from "./push/pushApi";
import { fetchReminders, syncReminders } from "./remindersApi";
import { fetchSettings } from "./settingsApi";

const mockReadToken = jest.fn();
jest.mock("@common/sso/tokenStore", () => ({ readToken: (...a) => mockReadToken(...a) }));
const mockCrashlyticsLogError = jest.fn();
jest.mock("@common/firebase/crashlytics", () => ({
  logError: (...a) => mockCrashlyticsLogError(...a),
}));
jest.mock("@common", () => ({
  constant: {
    DASHBOARD_API_BASE_URL: "http://api.test",
    PUSH_DEVICES_API_URL: "http://api.test/push/devices",
  },
  isNetworkFailure: require("@common/networkFailure").isNetworkFailure,
  logError: jest.fn(),
  logMessage: jest.fn(),
}));

/** A fetch Response with just what `request` reads. */
const response = (status, body = "") => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => body,
});

let rejected;
let unsubscribe;

beforeEach(() => {
  jest.clearAllMocks();
  global.fetch = jest.fn();
  rejected = jest.fn();
  unsubscribe = onTokenRejected(rejected);
});

afterEach(() => {
  unsubscribe();
  jest.useRealTimers();
});

describe("request", () => {
  it("reports exactly the token it sent when the API answers 401", async () => {
    global.fetch.mockResolvedValueOnce(response(401, '{"message":"Unauthorized"}'));

    await request("u", { token: "tok-a" });

    expect(rejected).toHaveBeenCalledTimes(1);
    expect(rejected).toHaveBeenCalledWith("tok-a");
  });

  it("still returns its usual failure shape for the 401", async () => {
    global.fetch.mockResolvedValueOnce(response(401, '{"message":"Unauthorized"}'));

    expect(await request("u", { token: "tok-a" })).toEqual({
      ok: false,
      status: 401,
      data: { message: "Unauthorized" },
      error: "Unauthorized",
    });
  });

  it("returns request-failed for a 401 with an empty or non-JSON body", async () => {
    global.fetch.mockResolvedValueOnce(response(401, ""));
    expect(await request("u", { token: "tok-a" })).toEqual({
      ok: false,
      status: 401,
      data: null,
      error: "request-failed",
    });
    global.fetch.mockResolvedValueOnce(response(401, "<html>nope</html>"));
    expect(await request("u", { token: "tok-a" })).toEqual({
      ok: false,
      status: 401,
      data: null,
      error: "request-failed",
    });
    expect(rejected).toHaveBeenCalledTimes(2);
  });

  it("reports nothing for a 401 to a request that sent no token", async () => {
    // An anonymous call (push registration while signed out) was refused for
    // some other reason: there is no session token to blame.
    global.fetch.mockResolvedValueOnce(response(401));

    const result = await request("u");

    expect(result.status).toBe(401);
    expect(rejected).not.toHaveBeenCalled();
  });

  it.each([200, 201, 400, 403, 404, 409, 429, 500, 502, 503])(
    "reports nothing for a %i, even with a token",
    async (status) => {
      global.fetch.mockResolvedValueOnce(response(status, "{}"));

      const result = await request("u", { token: "tok-a" });

      expect(result.status).toBe(status);
      expect(rejected).not.toHaveBeenCalled();
    }
  );

  it("reports nothing for a 204", async () => {
    global.fetch.mockResolvedValueOnce({ ok: true, status: 204 });

    expect(await request("u", { method: "DELETE", token: "tok-a" })).toEqual({
      ok: true,
      status: 204,
      data: null,
    });
    expect(rejected).not.toHaveBeenCalled();
  });

  it("reports nothing when there was no connection", async () => {
    global.fetch.mockRejectedValueOnce(new TypeError("Network request failed"));

    expect(await request("u", { token: "tok-a" })).toEqual({
      ok: false,
      status: 0,
      error: "network",
    });
    expect(rejected).not.toHaveBeenCalled();
  });

  it("reports nothing on an unexpected throw", async () => {
    global.fetch.mockRejectedValueOnce(new Error("boom"));

    expect(await request("u", { token: "tok-a" })).toEqual({
      ok: false,
      status: 0,
      error: "network",
    });
    expect(rejected).not.toHaveBeenCalled();
  });

  it("reports nothing when the request times out", async () => {
    jest.useFakeTimers();
    global.fetch.mockImplementationOnce(
      (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => {
            const abort = new Error("aborted");
            abort.name = "AbortError";
            reject(abort);
          });
        })
    );

    const pending = request("u", { token: "tok-a" });
    // The request's own 15 s timeout.
    jest.advanceTimersByTime(15000);

    expect(await pending).toEqual({ ok: false, status: 0, error: "timeout" });
    expect(rejected).not.toHaveBeenCalled();
  });
});

describe("a session listener that throws", () => {
  let unsubscribeBroken;

  beforeEach(() => {
    unsubscribeBroken = onTokenRejected(() => {
      throw new Error("listener broke");
    });
  });

  afterEach(() => unsubscribeBroken());

  it("does not change what the refused request answers", async () => {
    global.fetch.mockResolvedValueOnce(response(401, '{"message":"Unauthorized"}'));

    expect(await request("u", { token: "tok-a" })).toEqual({
      ok: false,
      status: 401,
      data: { message: "Unauthorized" },
      error: "Unauthorized",
    });
  });

  it("is logged, and the other listeners still hear the refusal", async () => {
    global.fetch.mockResolvedValueOnce(response(401));

    await request("u", { token: "tok-a" });

    expect(rejected).toHaveBeenCalledWith("tok-a");
    expect(mockCrashlyticsLogError).toHaveBeenCalledTimes(1);
    expect(mockCrashlyticsLogError.mock.calls[0][0].message).toContain("listener broke");
  });
});

describe("authedRequest", () => {
  it("reports the stored token when the API refuses it", async () => {
    mockReadToken.mockResolvedValueOnce("tok-stored");
    global.fetch.mockResolvedValueOnce(response(401));

    const result = await authedRequest("u");

    expect(result).toEqual(expect.objectContaining({ ok: false, status: 401 }));
    expect(rejected).toHaveBeenCalledWith("tok-stored");
  });

  it("answers signed-out WITHOUT a network call or a report when there is no token", async () => {
    // The same 401 shape as a refusal, but nothing was refused: there was no
    // session. Reporting this would toast a user who is simply signed out.
    mockReadToken.mockResolvedValueOnce(null);

    expect(await authedRequest("u")).toEqual({ ok: false, status: 401, error: "signed-out" });
    expect(global.fetch).not.toHaveBeenCalled();
    expect(rejected).not.toHaveBeenCalled();
  });

  it("reports nothing when the token is accepted", async () => {
    mockReadToken.mockResolvedValueOnce("tok-stored");
    global.fetch.mockResolvedValueOnce(response(200, "{}"));

    await authedRequest("u");

    expect(rejected).not.toHaveBeenCalled();
  });
});

describe("the account-data clients", () => {
  it.each([
    ["fetchReminders", () => fetchReminders()],
    ["syncReminders", () => syncReminders({ reminders: [] })],
    ["fetchSettings", () => fetchSettings()],
  ])("%s reports a refused token through the shared request", async (_label, call) => {
    mockReadToken.mockResolvedValueOnce("tok-stored");
    global.fetch.mockResolvedValueOnce(response(401));

    const result = await call();

    expect(result.status).toBe(401);
    expect(rejected).toHaveBeenCalledWith("tok-stored");
  });
});

describe("push registration", () => {
  it("reports the token it attached when the API refuses it", async () => {
    mockReadToken.mockResolvedValueOnce("tok-stored");
    global.fetch.mockResolvedValueOnce(response(401));

    await registerPushDevice({ fcmToken: "fcm" });

    expect(global.fetch).toHaveBeenCalledWith(
      "http://api.test/push/devices",
      expect.objectContaining({
        method: "PUT",
        headers: expect.objectContaining({ Authorization: "Bearer tok-stored" }),
      })
    );
    expect(rejected).toHaveBeenCalledWith("tok-stored");
  });

  it("registers anonymously when signed out, and a 401 then reports nothing", async () => {
    mockReadToken.mockResolvedValueOnce(null);
    global.fetch.mockResolvedValueOnce(response(401));

    await registerPushDevice({ fcmToken: "fcm" });

    const [, init] = global.fetch.mock.calls[0];
    expect(init.headers.Authorization).toBeUndefined();
    expect(rejected).not.toHaveBeenCalled();
  });
});
