import { getNanakshahiDate } from "./nanakshahiDate";

jest.mock("@common", () => {
  const { isNetworkFailure } = require("@common/networkFailure");
  const logError = jest.fn();
  const logMessage = jest.fn();
  return {
    isNetworkFailure,
    logError,
    logMessage,
    logNetworkError: (message, error) =>
      isNetworkFailure(error) ? logMessage(message) : logError(message),
    constant: {
      NANAKSHAHI_DATE_API_URL: "https://example.invalid/nanakshahi-date",
      NANAKSHAHI_YEAR_API_URL: "https://example.invalid/nanakshahi-year",
    },
  };
});

const mockReadFreshCache = jest.fn();
const mockWriteCache = jest.fn();
jest.mock("./dailyCache", () => ({
  readFreshCache: (...a) => mockReadFreshCache(...a),
  writeCache: (...a) => mockWriteCache(...a),
  localDateStr: jest.requireActual("./dailyCache").localDateStr,
}));

const at = (iso) => new Date(`${iso}T12:00:00`);

describe("the date from the SGPC years the app holds", () => {
  // SGPC's NS 558 month starts, as the backend serves them. Offline has to
  // agree with online, or the date changes when the signal drops.
  it.each([
    ["2026-03-14", "1 Chet"],
    ["2026-04-14", "1 Vaisakh"],
    ["2026-05-15", "1 Jeth"],
    ["2026-06-15", "1 Harh"],
    ["2026-07-16", "1 Sawan"],
    ["2026-08-17", "1 Bhadon"],
    ["2026-09-17", "1 Assu"],
    ["2026-10-17", "1 Katik"],
    ["2026-11-16", "1 Maghar"],
    ["2026-12-16", "1 Poh"],
    ["2027-01-14", "1 Magh"],
    ["2027-02-13", "1 Phagun"],
  ])("starts the month on %s -> %s", (iso, expected) => {
    expect(getNanakshahiDate(at(iso)).label).toContain(expected);
  });

  it("agrees with the API on today, so nothing flips when the network returns", () => {
    expect(getNanakshahiDate(at("2026-08-18")).label).toBe("2 Bhadon (ਭਾਦੋਂ)");
  });

  it("counts days within a month rather than restarting", () => {
    expect(getNanakshahiDate(at("2026-11-24")).label).toBe("9 Maghar (ਮੱਘਰ)");
  });

  it("carries a January date back into the previous year's Poh", () => {
    expect(getNanakshahiDate(at("2027-01-05")).monthName).toBe("Poh");
  });

  it("ends the year on the last day SGPC gives it", () => {
    expect(getNanakshahiDate(at("2027-03-13")).label).toBe("29 Phagun (ਫੱਗਣ)");
  });

  // Rather than a date repeated from another year, which could be a day off.
  it("gives no date outside every year SGPC has published", () => {
    expect(getNanakshahiDate(at("2027-03-14"))).toBeNull();
    expect(getNanakshahiDate(at("2026-03-13"))).toBeNull();
  });

  it("is tagged local, so a caller can tell it from the served value", () => {
    expect(getNanakshahiDate(at("2026-08-18"))).toMatchObject({ _source: "local" });
  });
});

describe("fetchNanakshahiDate", () => {
  // A fresh module per test: the SGPC year store remembers what it has asked.
  let fetchDate;
  beforeEach(() => {
    jest.clearAllMocks();
    mockReadFreshCache.mockResolvedValue(null);
    jest.resetModules();
    fetchDate = require("./nanakshahiDate").fetchNanakshahiDate;
  });

  // The backend's date route, and its SGPC year route; `years` maps a year to
  // the response for it (404 when absent).
  const serve = (date, years = {}) => {
    global.fetch = jest.fn(async (url) => {
      const year = String(url).match(/nanakshahi-year\/(\d+)$/);
      if (!year) return { ok: true, status: 200, json: async () => date };
      const body = years[year[1]];
      return body
        ? { ok: true, status: 200, json: async () => body }
        : { ok: false, status: 404, json: async () => ({}) };
    });
  };
  // A made-up SGPC 559, a year after 558, for a Samat that gets published.
  const ns559 = () => {
    const { BUNDLED_YEARS, addDays } = require("./nanakshahiYears");
    const [ns558] = BUNDLED_YEARS;
    return {
      ...ns558,
      year: 559,
      yearLabel: "NS 559",
      start: addDays(ns558.start, 365),
      end: addDays(ns558.end, 365),
      months: ns558.months.map((m) => ({ ...m, start: addDays(m.start, 365) })),
    };
  };

  afterEach(() => {
    delete global.fetch;
  });

  it("returns the served value and caches it for the day", async () => {
    serve({ label: "2 Bhadon (ਭਾਦੋਂ)", day: 2, year: 558 });

    await expect(fetchDate()).resolves.toMatchObject({
      label: "2 Bhadon (ਭਾਦੋਂ)",
      _source: "api",
    });
    expect(mockWriteCache).toHaveBeenCalled();
  });

  it("serves today's cache without going to the network", async () => {
    mockReadFreshCache.mockResolvedValue({ label: "cached", _source: "api" });
    global.fetch = jest.fn();

    await expect(fetchDate()).resolves.toMatchObject({ label: "cached" });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  // The header keeps its bundled label on a null, so every failure below has to
  // resolve rather than throw — an unhandled rejection here would surface as a
  // section error over a date that was already correct on screen.
  it("resolves null when the request fails, rather than throwing", async () => {
    global.fetch = jest.fn().mockRejectedValue(new TypeError("Network request failed"));

    await expect(fetchDate()).resolves.toBeNull();
  });

  it("resolves null on a non-OK response", async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({}) });

    await expect(fetchDate()).resolves.toBeNull();
  });

  // The route answers for any year its source does, published or not, as
  // shipped app versions expect; only a year SGPC has published is shown.
  it("resolves null, quietly, for a date in a Samat SGPC has not published", async () => {
    const { logError, logMessage } = require("@common");
    serve({ label: "1 Chet (ਚੇਤ)", day: 1, year: 559 });

    await expect(fetchDate()).resolves.toBeNull();
    expect(mockWriteCache).not.toHaveBeenCalled();
    expect(logError).not.toHaveBeenCalled();
    expect(logMessage).not.toHaveBeenCalled();
  });

  it("shows a date in a newly published Samat once SGPC's table for it loads", async () => {
    serve({ label: "1 Chet (ਚੇਤ)", day: 1, year: 559 }, { 559: ns559() });

    await expect(fetchDate()).resolves.toMatchObject({ label: "1 Chet (ਚੇਤ)" });
    expect(mockWriteCache).toHaveBeenCalled();
  });

  it.each([
    ["no year", {}],
    ["year 0", { year: 0 }],
    ["a fractional year", { year: 558.5 }],
    ["a year as text", { year: "558" }],
  ])("resolves null on a date with %s, without asking for a year", async (_l, over) => {
    serve({ label: "2 Bhadon (ਭਾਦੋਂ)", day: 2, ...over });

    await expect(fetchDate()).resolves.toBeNull();
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(mockWriteCache).not.toHaveBeenCalled();
  });

  it("resolves null on a 200 carrying no label, and caches nothing", async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({}) });

    await expect(fetchDate()).resolves.toBeNull();
    expect(mockWriteCache).not.toHaveBeenCalled();
  });
});
