/* eslint-env jest */
import {
  getBaniEnglish,
  getEnglishOverride,
  readCachedManifest,
  resetEnglishCacheForTests,
  syncBaniDbV2English,
} from "./englishCache";

// An in-memory file system, so the cache's real read/write/delete paths run.
const mockFiles = new Map();
jest.mock("react-native-fs", () => ({
  DocumentDirectoryPath: "/docs",
  exists: jest.fn(async (path) => mockFiles.has(path) || path === "/docs/banidb_v2_en"),
  mkdir: jest.fn(async () => {}),
  readDir: jest.fn(async (dir) =>
    [...mockFiles.keys()]
      .filter((path) => path.startsWith(`${dir}/`))
      .map((path) => ({ name: path.slice(dir.length + 1), path }))
  ),
  readFile: jest.fn(async (path) => {
    if (!mockFiles.has(path)) throw new Error("ENOENT");
    return mockFiles.get(path);
  }),
  writeFile: jest.fn(async (path, data) => {
    mockFiles.set(path, data);
  }),
  unlink: jest.fn(async (path) => {
    if (!mockFiles.delete(path)) throw new Error("ENOENT");
  }),
}));

jest.mock("../../common/constant", () => ({
  BANIDB_V2_ENGLISH_API_URL: "https://api.test/banidb-v2/english",
  BANIDB_V2_MIN_CHECK_GAP_MS: 5 * 60 * 1000,
  TRANSLATION_SOURCE_LEGACY: "banidb",
  TRANSLATION_SOURCE_V2: "banidbV2",
}));

const API = "https://api.test/banidb-v2/english";
const DIR = "/docs/banidb_v2_en";

const JAPJI = { 1: "There is One Divine.", 2: "True in the beginning." };
const CHAUPAI = { 1627: "O Divine One, protect me." };

// The server, as the app sees it: a manifest and per-bani bodies, each with an
// ETag, answering 304 to a matching If-None-Match.
let server;
const respond = (status, body, etag) => ({
  status,
  ok: status >= 200 && status < 300,
  headers: { get: (name) => (name.toLowerCase() === "etag" ? etag ?? null : null) },
  json: async () => body,
});
const serve = (url, options = {}) => {
  const sent = options.headers?.["If-None-Match"];
  if (url === API) {
    if (server.manifestStatus) return respond(server.manifestStatus);
    const etag = `"m-${Object.values(server.banis).join("")}"`;
    if (sent === etag) return respond(304, null, etag);
    return respond(200, { banis: server.banis }, etag);
  }
  const baniId = url.slice(API.length + 1);
  if (server.failing.has(baniId)) throw new TypeError("Network request failed");
  const hash = server.banis[baniId];
  if (!hash) return respond(404, { message: "Not Found" });
  const etag = `"${hash}"`;
  if (sent === etag) return respond(304, null, etag);
  return respond(200, { baniId: Number(baniId), hash, lines: server.lines[baniId] }, etag);
};

const baniRequests = () => global.fetch.mock.calls.map(([url]) => url).filter((url) => url !== API);
const manifestRequests = () => global.fetch.mock.calls.filter(([url]) => url === API);

beforeEach(() => {
  mockFiles.clear();
  resetEnglishCacheForTests();
  server = {
    banis: { 2: "aaaa", 9: "bbbb" },
    lines: { 2: JAPJI, 9: CHAUPAI },
    failing: new Set(),
    manifestStatus: null,
  };
  global.fetch = jest.fn(async (url, options) => serve(url, options));
});

describe("getEnglishOverride", () => {
  it("keeps the bundled English, with no request, while the legacy source is chosen", async () => {
    await expect(getEnglishOverride("banidb", 2)).resolves.toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("gives the bani's v2 lines while v2 is chosen", async () => {
    await expect(getEnglishOverride("banidbV2", 2)).resolves.toEqual(JAPJI);
  });
});

describe("getBaniEnglish", () => {
  it("fetches a bani the sync has not reached, then serves it from disk", async () => {
    await expect(getBaniEnglish(2)).resolves.toEqual(JAPJI);
    expect(mockFiles.has(`${DIR}/2.json`)).toBe(true);
    resetEnglishCacheForTests();
    await expect(getBaniEnglish(2)).resolves.toEqual(JAPJI);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("does not ask for a bani the cached manifest says has no v2 text", async () => {
    await syncBaniDbV2English();
    global.fetch.mockClear();
    await expect(getBaniEnglish(31)).resolves.toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("falls back when the server has no v2 text for the bani", async () => {
    await expect(getBaniEnglish(31)).resolves.toBeNull();
    expect(mockFiles.has(`${DIR}/31.json`)).toBe(false);
  });

  it("falls back when offline and nothing is cached", async () => {
    server.failing.add("2");
    await expect(getBaniEnglish(2)).resolves.toBeNull();
  });

  it("drops an unreadable file and falls back", async () => {
    await getBaniEnglish(2);
    mockFiles.set(`${DIR}/2.json`, "{not json");
    resetEnglishCacheForTests();
    await expect(getBaniEnglish(2)).resolves.toBeNull();
    expect(mockFiles.has(`${DIR}/2.json`)).toBe(false);
  });

  it("refuses a body that is not a row-id → text map, without writing it", async () => {
    server.lines[2] = { abc: 5 };
    await expect(getBaniEnglish(2)).resolves.toBeNull();
    expect(mockFiles.has(`${DIR}/2.json`)).toBe(false);
  });

  it("ignores ids that are not bani ids", async () => {
    await expect(getBaniEnglish(undefined)).resolves.toBeNull();
    await expect(getBaniEnglish(0)).resolves.toBeNull();
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe("syncBaniDbV2English", () => {
  it("downloads every listed bani and stores the manifest", async () => {
    await expect(syncBaniDbV2English()).resolves.toBe(true);
    expect(baniRequests().sort()).toEqual([`${API}/2`, `${API}/9`]);
    await expect(readCachedManifest()).resolves.toEqual(server.banis);
    global.fetch.mockClear();
    await expect(getBaniEnglish(9)).resolves.toEqual(CHAUPAI);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("skips a check within the minimum gap of the last one unless forced", async () => {
    await syncBaniDbV2English();
    global.fetch.mockClear();
    await expect(syncBaniDbV2English()).resolves.toBe(false);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("downloads nothing when a forced check finds the manifest unchanged", async () => {
    await syncBaniDbV2English();
    global.fetch.mockClear();
    await expect(syncBaniDbV2English({ force: true })).resolves.toBe(true);
    expect(manifestRequests()).toHaveLength(1);
    expect(manifestRequests()[0][1].headers["If-None-Match"]).toBeTruthy();
    expect(baniRequests()).toEqual([]);
  });

  it("re-downloads only the bani whose text changed", async () => {
    await syncBaniDbV2English();
    global.fetch.mockClear();
    server.banis = { ...server.banis, 2: "cccc" };
    server.lines[2] = { ...JAPJI, 2: "Revised line." };
    await syncBaniDbV2English({ force: true });
    expect(baniRequests()).toEqual([`${API}/2`]);
    await expect(getBaniEnglish(2)).resolves.toEqual({ ...JAPJI, 2: "Revised line." });
  });

  it("deletes a bani the server stops listing", async () => {
    await syncBaniDbV2English();
    server.banis = { 2: "aaaa" };
    await syncBaniDbV2English({ force: true });
    expect(mockFiles.has(`${DIR}/9.json`)).toBe(false);
    expect(mockFiles.has(`${DIR}/9.json.meta`)).toBe(false);
    await expect(getBaniEnglish(9)).resolves.toBeNull();
  });

  it("stays due after a partial sync, and finishes on the next run", async () => {
    server.failing.add("9");
    await expect(syncBaniDbV2English()).resolves.toBe(false);
    server.failing.clear();
    global.fetch.mockClear();
    await expect(syncBaniDbV2English()).resolves.toBe(true);
    expect(baniRequests()).toEqual([`${API}/9`]);
  });

  it("keeps the cache when the server is unreachable or erroring", async () => {
    await syncBaniDbV2English();
    server.manifestStatus = 503;
    await expect(syncBaniDbV2English({ force: true })).resolves.toBe(false);
    global.fetch = jest.fn(async () => {
      throw new TypeError("Network request failed");
    });
    await expect(syncBaniDbV2English({ force: true })).resolves.toBe(false);
    await expect(getBaniEnglish(2)).resolves.toEqual(JAPJI);
  });

  it("asks for the full manifest when its file is gone but the ETag survived", async () => {
    await syncBaniDbV2English();
    mockFiles.delete(`${DIR}/manifest.json`);
    global.fetch.mockClear();
    await expect(syncBaniDbV2English({ force: true })).resolves.toBe(true);
    expect(manifestRequests()[0][1].headers["If-None-Match"]).toBeUndefined();
    await expect(readCachedManifest()).resolves.toEqual(server.banis);
  });

  it("shares one run between concurrent callers", async () => {
    await Promise.all([syncBaniDbV2English(), syncBaniDbV2English()]);
    expect(manifestRequests()).toHaveLength(1);
  });
});

describe("offline and server updates", () => {
  const goOffline = () => {
    global.fetch = jest.fn(async () => {
      throw new TypeError("Network request failed");
    });
  };
  const goOnline = () => {
    global.fetch = jest.fn(async (url, options) => serve(url, options));
  };
  const cachedFiles = () => [...mockFiles.keys()].sort();

  it("keeps every cached bani and the manifest while offline, and reads them", async () => {
    await syncBaniDbV2English();
    const before = cachedFiles();
    goOffline();
    await expect(syncBaniDbV2English({ force: true })).resolves.toBe(false);
    expect(cachedFiles()).toEqual(before);
    global.fetch.mockClear();
    resetEnglishCacheForTests();
    await expect(getBaniEnglish(2)).resolves.toEqual(JAPJI);
    await expect(getBaniEnglish(9)).resolves.toEqual(CHAUPAI);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("keeps a cached bani when a request for it answers 404", async () => {
    await syncBaniDbV2English();
    server.lines[2] = { ...JAPJI, 1: "changed" };
    server.banis = { ...server.banis, 2: "zzzz" };
    const real = global.fetch;
    global.fetch = jest.fn(async (url, options) =>
      url === `${API}/2` ? respond(404, { message: "Not Found" }) : real(url, options)
    );
    await expect(syncBaniDbV2English({ force: true })).resolves.toBe(false);
    await expect(getBaniEnglish(2)).resolves.toEqual(JAPJI);

    // It stays due, so the next run (no force) asks for that bani again.
    global.fetch = real;
    await expect(syncBaniDbV2English()).resolves.toBe(true);
    await expect(getBaniEnglish(2)).resolves.toEqual({ ...JAPJI, 1: "changed" });
  });

  it("refuses an empty manifest instead of deleting the cache", async () => {
    await syncBaniDbV2English();
    const before = cachedFiles();
    server.banis = {};
    await expect(syncBaniDbV2English({ force: true })).resolves.toBe(false);
    expect(cachedFiles()).toEqual(before);
    await expect(getBaniEnglish(9)).resolves.toEqual(CHAUPAI);
  });

  it("picks up edits and newly added banis after coming back online", async () => {
    await syncBaniDbV2English();
    goOffline();
    await syncBaniDbV2English({ force: true });

    // Meanwhile the CSV is re-imported: a line of bani 2 changes and bani 31 is added.
    server.banis = { ...server.banis, 2: "cccc", 31: "dddd" };
    server.lines[2] = { ...JAPJI, 2: "Revised line." };
    server.lines[31] = { 5000: "New bani line." };
    goOnline();
    await expect(syncBaniDbV2English({ force: true })).resolves.toBe(true);
    expect(baniRequests().sort()).toEqual([`${API}/2`, `${API}/31`]);
    await expect(getBaniEnglish(2)).resolves.toEqual({ ...JAPJI, 2: "Revised line." });
    await expect(getBaniEnglish(31)).resolves.toEqual({ 5000: "New bani line." });
  });

  it("checks again on the next open once the minimum gap has passed", async () => {
    const now = jest.spyOn(Date, "now").mockReturnValue(1_000_000);
    await syncBaniDbV2English();
    server.banis = { ...server.banis, 9: "eeee" };
    server.lines[9] = { 1627: "Updated." };
    now.mockReturnValue(1_000_000 + 5 * 60 * 1000 + 1);
    await expect(syncBaniDbV2English()).resolves.toBe(true);
    await expect(getBaniEnglish(9)).resolves.toEqual({ 1627: "Updated." });
    now.mockRestore();
  });
});
