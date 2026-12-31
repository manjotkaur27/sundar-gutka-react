/* eslint-env jest */
// A listen heard through completes its bani, as a sitting read through does:
// the queries that save it, count it, and give it to the day.
import {
  getCompletedBanisCount,
  getDayDetail,
  insertAudioSession,
  markAudioSessionCompleted,
} from "./queries";

jest.mock("@common", () => ({ logError: jest.fn(), logMessage: jest.fn() }));
jest.mock("./queue", () => ({ runSerialized: (fn) => fn() }));

const asResult = (rows) => ({ rows: { length: rows.length, item: (i) => rows[i] } });
let mockAnswer = () => [];
const mockExecuteSql = jest.fn(async (sql, params) => [asResult(mockAnswer(sql, params))]);
jest.mock("./connect", () => ({
  getAnalyticsDB: async () => ({ executeSql: (...a) => mockExecuteSql(...a) }),
}));

const ROW = {
  audio_id: "a1",
  bani_id: 2,
  bani_title: "Japji",
  artist_id: null,
  artist_name: null,
  duration_played: 10,
  completed: false,
};

beforeEach(() => {
  mockExecuteSql.mockClear();
  mockAnswer = () => [];
});

describe("insertAudioSession", () => {
  it("dates the row from when the listen began", async () => {
    await insertAudioSession({ ...ROW, created_at: 1800000000 });
    const [sql, params] = mockExecuteSql.mock.calls[0];
    expect(sql).toContain("COALESCE(?, strftime('%s','now'))");
    expect(params.at(-1)).toBe(1800000000);
  });

  it("dates it now when no start is given", async () => {
    await insertAudioSession(ROW);
    expect(mockExecuteSql.mock.calls[0][1].at(-1)).toBeNull();
  });
});

describe("markAudioSessionCompleted", () => {
  it("marks that one listen completed", async () => {
    await markAudioSessionCompleted(7);
    expect(mockExecuteSql).toHaveBeenCalledWith(
      "UPDATE audio_history SET completed = 1 WHERE id = ?",
      [7]
    );
  });
});

describe("getCompletedBanisCount", () => {
  it("counts sittings read through and listens heard through", async () => {
    mockAnswer = () => [{ cnt: 5 }];
    expect(await getCompletedBanisCount()).toBe(5);
    const [sql] = mockExecuteSql.mock.calls[0];
    expect(sql).toContain("FROM bani_read_history WHERE completed = 1");
    expect(sql).toContain("FROM audio_history WHERE completed = 1");
  });
});

describe("getDayDetail", () => {
  it("gives the day's listens with whether, and when, each bani was heard through", async () => {
    const listen = { bani_id: 2, duration: 600, completed: 1, completed_at: 1800000000000 };
    mockAnswer = (sql) => (sql.includes("FROM audio_history") ? [listen] : []);
    const day = await getDayDetail("2026-12-30");
    expect(day.listens).toEqual([listen]);
    const listenSql = mockExecuteSql.mock.calls.find(([sql]) =>
      sql.includes("FROM audio_history")
    )[0];
    expect(listenSql).toContain("MAX(completed) as completed");
    expect(listenSql).toContain("created_at * 1000");
  });
});
