/* eslint-env jest */
import { getSevaMeansPage, prewarmSevaMeans, langToApi } from "./sevaMeans";

// In-memory AsyncStorage so cache reads/writes are observable and isolated.
const mockStore = new Map();
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn((k) => Promise.resolve(mockStore.has(k) ? mockStore.get(k) : null)),
  setItem: jest.fn((k, v) => {
    mockStore.set(k, v);
    return Promise.resolve();
  }),
}));

const mockLogError = jest.fn();
const mockLogMessage = jest.fn();
jest.mock("@common", () => {
  const { isNetworkFailure } = require("@common/networkFailure");
  return {
    constant: { SEVA_WEB_MEANS_API_BASE: "https://api.test/v2/seva-means" },
    isNetworkFailure,
    logError: (...args) => mockLogError(...args),
    logMessage: (...args) => mockLogMessage(...args),
    logNetworkError: (message, error) =>
      isNetworkFailure(error) ? mockLogMessage(message) : mockLogError(message),
  };
});

const okJson = (body) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) });

beforeEach(() => {
  mockStore.clear();
  mockLogError.mockClear();
  global.fetch = jest.fn();
});

describe("langToApi", () => {
  it("normalises app language codes to supported API langs", () => {
    expect(langToApi("DEFAULT")).toBe("en");
    expect(langToApi("en-US")).toBe("en");
    expect(langToApi("pa")).toBe("pa");
    expect(langToApi("hi")).toBe("hi");
    expect(langToApi("zz")).toBe("en");
    expect(langToApi(undefined)).toBe("en");
  });
});

describe("getSevaMeansPage", () => {
  const HTML = { light: "<!DOCTYPE html><p>Love to code?</p>", dark: "<!DOCTYPE html><p>dark</p>" };

  it("fetches the v2 page and caches its documents on success", async () => {
    global.fetch.mockReturnValue(
      okJson({
        schema: 2,
        page: "seva-by-coding",
        lang: "en",
        title: "Seva for Coders",
        version: 1,
        html: HTML,
      })
    );

    const res = await getSevaMeansPage({ page: "coding", lang: "en-US" });

    expect(global.fetch).toHaveBeenCalledWith(
      "https://api.test/v2/seva-means/seva-by-coding?lang=en",
      expect.any(Object)
    );
    expect(res.source).toBe("network");
    expect(res.title).toBe("Seva for Coders");
    expect(res.html).toEqual(HTML);
    // Cached for offline use.
    expect(mockStore.get("@seva_means_v1:seva-by-coding:en")).toContain("Love to code?");
  });

  it("falls back to the cached documents when the network fails", async () => {
    mockStore.set(
      "@seva_means_v1:seva-by-qa:pa",
      JSON.stringify({ html: { light: "<p>ਕੈਸ਼</p>" }, title: "QA", version: 2, at: Date.now() })
    );
    global.fetch.mockRejectedValue(new Error("offline"));

    const res = await getSevaMeansPage({ page: "qa", lang: "pa" });
    expect(res.source).toBe("cache");
    expect(res.title).toBe("QA");
    expect(res.html.light).toBe("<p>ਕੈਸ਼</p>");
  });

  it("ignores a cache entry written by an older (v1) build", async () => {
    mockStore.set(
      "@seva_means_v1:seva-by-qa:en",
      JSON.stringify({ content: "<p>old</p>", title: "QA", version: 2, at: Date.now() })
    );
    global.fetch.mockRejectedValue(new Error("offline"));
    const res = await getSevaMeansPage({ page: "qa", lang: "en" });
    expect(res.source).toBe("fallback");
    expect(res.html).toBeNull();
  });

  it("falls back to bundled content (no html) when offline with nothing cached", async () => {
    global.fetch.mockRejectedValue(new Error("offline"));
    const res = await getSevaMeansPage({ page: "social", lang: "en" });
    expect(res.source).toBe("fallback");
    expect(res.html).toBeNull();
    // Bundled default is a real, non-empty page (never blank).
    expect(res.title).toBeTruthy();
    expect(res.segments.length).toBeGreaterThan(0);
    expect(mockLogError).toHaveBeenCalled();
  });

  it("treats a response without documents as a failure (not a blank page)", async () => {
    global.fetch.mockReturnValue(okJson({ html: {} }));
    const res = await getSevaMeansPage({ page: "other", lang: "en" });
    expect(res.source).toBe("fallback");
    expect(res.html).toBeNull();
  });
});

describe("prewarmSevaMeans", () => {
  it("fetches all four pages for the language", async () => {
    global.fetch.mockImplementation((url) =>
      okJson({ html: { light: `<p>${url}</p>` }, title: "t", version: 1 })
    );
    await prewarmSevaMeans({ lang: "hi" });
    expect(global.fetch).toHaveBeenCalledTimes(4);
    const urls = global.fetch.mock.calls.map((c) => c[0]);
    expect(urls).toEqual(
      expect.arrayContaining([
        "https://api.test/v2/seva-means/seva-by-social-media?lang=hi",
        "https://api.test/v2/seva-means/seva-by-coding?lang=hi",
        "https://api.test/v2/seva-means/seva-by-qa?lang=hi",
        "https://api.test/v2/seva-means/seva-by-other?lang=hi",
      ])
    );
  });

  it("never throws even if every fetch rejects", async () => {
    global.fetch.mockRejectedValue(new Error("offline"));
    await expect(prewarmSevaMeans({ lang: "en" })).resolves.toBeUndefined();
  });
});
