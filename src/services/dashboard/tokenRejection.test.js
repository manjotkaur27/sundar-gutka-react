/* eslint-env jest */
/**
 * The dashboard endpoints call fetch directly rather than through
 * khalisRequest, so each of the four needs its own report of a refused token —
 * and each must still hand its caller the same answer it always did, because
 * the restore and push logic branch on those exact shapes.
 *
 * The real sessionRejection module is used, so what is asserted is what the
 * session hook would actually receive.
 */
import { onTokenRejected } from "../../common/sso/sessionRejection";
import {
  getDashboardLatest,
  getDashboardSnapshot,
  getDashboardState,
  pushDailyActivity,
  pushDashboardCache,
} from "./dashboardSync";

const mockReadToken = jest.fn();
jest.mock("../../common/sso/tokenStore", () => ({
  readToken: (...a) => mockReadToken(...a),
}));

jest.mock("@common", () => ({
  constant: {
    DASHBOARD_API_BASE_URL: "http://api.test",
    DASHBOARD_LATEST_API_URL: "http://api.test/dashboard/latest",
    DASHBOARD_SYNC_API_URL: "http://api.test/dashboard/cache",
    DASHBOARD_ACTIVITY_API_URL: "http://api.test/dashboard/activity",
  },
  logError: jest.fn(),
  STRINGS: { time_for: "Time for" },
  updateReminders: jest.fn(),
  actions: {},
}));

jest.mock("@database", () => ({ getBaniList: jest.fn(async () => []) }));
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
}));
jest.mock("../../database/analytics", () => ({}));

const TOKEN = "test.jwt.token";
const activityBody = { deviceId: "phone", days: [{ date: "2026-11-30", readingSeconds: 60 }] };

/** A fetch Response with just what these calls read. */
const response = (status, body = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
  text: async () => JSON.stringify(body),
});

let rejected;
let unsubscribe;

beforeEach(() => {
  jest.clearAllMocks();
  mockReadToken.mockResolvedValue(TOKEN);
  global.fetch = jest.fn();
  rejected = jest.fn();
  unsubscribe = onTokenRejected(rejected);
});

afterEach(() => unsubscribe());

// [name, call, what the caller has always been given for a 401]
const sites = [
  ["getDashboardLatest", () => getDashboardLatest(), null],
  ["getDashboardSnapshot", () => getDashboardSnapshot(), { status: "unauthorized" }],
  ["getDashboardState", () => getDashboardState("2026-11"), { status: "unauthorized" }],
  [
    "pushDailyActivity",
    () => pushDailyActivity(activityBody),
    { ok: false, unauthorized: true, status: 401 },
  ],
  [
    "pushDashboardCache",
    () => pushDashboardCache({ deviceId: "phone" }),
    { ok: false, unauthorized: true, status: 401 },
  ],
];

describe.each(sites)("%s", (_name, call, unauthorizedResult) => {
  it("reports the token it sent when the API answers 401, once", async () => {
    global.fetch.mockResolvedValueOnce(response(401));

    await call();

    expect(rejected).toHaveBeenCalledTimes(1);
    expect(rejected).toHaveBeenCalledWith(TOKEN);
    const [, init] = global.fetch.mock.calls[0];
    expect(init.headers.Authorization).toBe(`Bearer ${TOKEN}`);
  });

  it("still returns its usual unauthorized answer", async () => {
    global.fetch.mockResolvedValueOnce(response(401));

    expect(await call()).toEqual(unauthorizedResult);
  });

  it("asks nothing and reports nothing without a token", async () => {
    mockReadToken.mockResolvedValue(null);

    await call();

    expect(global.fetch).not.toHaveBeenCalled();
    expect(rejected).not.toHaveBeenCalled();
  });

  it.each([200, 403, 404, 409, 500, 503])("reports nothing for a %i", async (status) => {
    global.fetch.mockResolvedValueOnce(response(status));

    // getDashboardLatest throws on a 5xx/403/409; the report is what matters.
    await call().catch(() => {});

    expect(rejected).not.toHaveBeenCalled();
  });

  it("reports nothing when there was no connection", async () => {
    global.fetch.mockRejectedValueOnce(new TypeError("Network request failed"));

    await call().catch(() => {});

    expect(rejected).not.toHaveBeenCalled();
  });
});

describe("the other answers are unchanged", () => {
  it("getDashboardSnapshot: a 404 is empty, not unauthorized", async () => {
    global.fetch.mockResolvedValueOnce(response(404));
    expect(await getDashboardSnapshot()).toEqual({ status: "empty" });
  });

  it("getDashboardState: a 500 is failed with its status", async () => {
    global.fetch.mockResolvedValueOnce(response(500));
    expect(await getDashboardState()).toEqual({ status: "failed", httpStatus: 500 });
  });

  it("pushDailyActivity: an empty body is skipped without a request", async () => {
    expect(await pushDailyActivity({ days: [] })).toEqual({ ok: true, skipped: true });
    expect(global.fetch).not.toHaveBeenCalled();
    expect(rejected).not.toHaveBeenCalled();
  });

  it("pushDashboardCache: a 400 keeps the server's message", async () => {
    global.fetch.mockResolvedValueOnce(response(400, { message: "bad field" }));
    expect(await pushDashboardCache({})).toEqual({
      ok: false,
      status: 400,
      message: '{"message":"bad field"}',
    });
  });

  it("pushDashboardCache: signed out answers unauthorized without a status", async () => {
    mockReadToken.mockResolvedValue(null);
    expect(await pushDashboardCache({})).toEqual({ ok: false, unauthorized: true });
  });
});
