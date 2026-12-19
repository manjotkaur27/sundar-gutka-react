/* eslint-env jest */
import fetchStoreVersion from "./storeVersion";

jest.mock("@common/constant", () => ({
  __esModule: true,
  default: { APP_IOS_APP_ID: "431446112" },
}));
jest.mock("@common/firebase/crashlytics", () => ({ logMessage: jest.fn() }));

// The iOS update offer is only as good as this answer: a stale one hides a
// release, a malformed one must never produce a prompt.

const respond = (body, ok = true) => {
  global.fetch = jest.fn(() => Promise.resolve({ ok, json: () => Promise.resolve(body) }));
};

afterEach(() => {
  delete global.fetch;
});

describe("fetchStoreVersion", () => {
  it("reads the version, release date and minimum iOS from the listing", async () => {
    respond({
      resultCount: 1,
      results: [
        {
          version: "7.0.0",
          currentVersionReleaseDate: "2026-10-20T07:00:00Z",
          minimumOsVersion: "15.1",
        },
      ],
    });
    await expect(fetchStoreVersion()).resolves.toEqual({
      version: "7.0.0",
      releasedAt: Date.UTC(2026, 9, 20, 7),
      minimumOsVersion: "15.1",
    });
  });

  it("asks with a fresh URL each time, so no cache can answer for Apple", async () => {
    respond({ results: [{ version: "7.0.0" }] });
    await fetchStoreVersion();
    await new Promise((r) => {
      setTimeout(r, 2);
    });
    await fetchStoreVersion();

    const [first, second] = global.fetch.mock.calls.map(([url]) => url);
    expect(first).toMatch(/^https:\/\/itunes\.apple\.com\/lookup\?id=431446112&t=\d+$/);
    expect(second).not.toBe(first);
  });

  it("leaves out the fields the store leaves out", async () => {
    respond({ results: [{ version: "7.0.0" }] });
    await expect(fetchStoreVersion()).resolves.toEqual({
      version: "7.0.0",
      releasedAt: null,
      minimumOsVersion: null,
    });
  });

  it("gives null for no listing, an error status, or a failed request", async () => {
    respond({ resultCount: 0, results: [] });
    await expect(fetchStoreVersion()).resolves.toBeNull();

    respond({}, false);
    await expect(fetchStoreVersion()).resolves.toBeNull();

    global.fetch = jest.fn(() => Promise.reject(new Error("offline")));
    await expect(fetchStoreVersion()).resolves.toBeNull();
  });
});
