/* eslint-env jest */

jest.mock("@common", () => ({
  constant: { NANAKSHAHI_YEAR_API_URL: "https://example.invalid/nanakshahi-year" },
  logNetworkError: jest.fn(),
}));

const STORAGE_KEY = "@nanakshahi_years_v1";
const DAY = 24 * 60 * 60 * 1000;

// SGPC's NS 558 month starts, as api.gurpurab.com publishes them.
const SGPC_558_STARTS = [
  "2026-03-14",
  "2026-04-14",
  "2026-05-15",
  "2026-06-15",
  "2026-07-16",
  "2026-08-17",
  "2026-09-17",
  "2026-10-17",
  "2026-11-16",
  "2026-12-16",
  "2027-01-14",
  "2027-02-13",
];
const NAMES = [
  ["Chet", "ਚੇਤ"],
  ["Vaisakh", "ਵੈਸਾਖ"],
  ["Jeth", "ਜੇਠ"],
  ["Harh", "ਹਾੜ"],
  ["Sawan", "ਸਾਵਣ"],
  ["Bhadon", "ਭਾਦੋਂ"],
  ["Assu", "ਅੱਸੂ"],
  ["Katik", "ਕੱਤਕ"],
  ["Maghar", "ਮੱਘਰ"],
  ["Poh", "ਪੋਹ"],
  ["Magh", "ਮਾਘ"],
  ["Phagun", "ਫੱਗਣ"],
];

const addDays = (iso, n) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) + n * DAY).toISOString().slice(0, 10);
};

/** A self-consistent year from its first day and month lengths. */
const buildYear = (year, start, lengths) => {
  let at = start;
  const months = lengths.map((days, i) => {
    const m = { month: i + 1, name: { en: NAMES[i][0], pa: NAMES[i][1] }, start: at, days };
    at = addDays(at, days);
    return m;
  });
  return { year, yearLabel: `NS ${year}`, start, end: addDays(at, -1), months };
};

// A made-up 559 whose Magh starts a day later than 558's would carry over.
const YEAR_559 = buildYear(559, "2027-03-14", [31, 31, 31, 31, 32, 31, 30, 30, 30, 30, 30, 29]);

let years;
let AsyncStorage;
let now;

/** A fresh copy of the module, as on a new app launch. Storage is kept. */
const launch = async () => {
  const saved = AsyncStorage ? await AsyncStorage.getItem(STORAGE_KEY) : null;
  jest.resetModules();
  AsyncStorage = require("@react-native-async-storage/async-storage");
  if (saved) await AsyncStorage.setItem(STORAGE_KEY, saved);
  years = require("./nanakshahiYears");
};

const respond = (status, body) =>
  Promise.resolve({ ok: status === 200, status, json: async () => body });

/** A backend holding the given years; anything else is 404. */
const serve = (byYear) =>
  jest.fn((url) => {
    const year = Number(url.split("/").pop());
    return byYear[year] ? respond(200, byYear[year]) : respond(404, {});
  });

const fetchedYears = () => global.fetch.mock.calls.map(([url]) => Number(url.split("/").pop()));

// Lets background refreshes (fire-and-forget) finish.
const settle = () =>
  new Promise((resolve) => {
    setImmediate(resolve);
  });

beforeEach(async () => {
  AsyncStorage = null;
  await launch();
  await AsyncStorage.clear();
  now = Date.UTC(2026, 11, 12, 12);
  jest.spyOn(Date, "now").mockImplementation(() => now);
});

afterEach(() => {
  jest.restoreAllMocks();
  delete global.fetch;
});

describe("the bundled NS 558", () => {
  it("is SGPC's Jantri: the same twelve month starts gurpurab.com publishes", () => {
    const y = years.getNanakshahiYear(558);
    expect(y.months.map((m) => m.start)).toEqual(SGPC_558_STARTS);
    expect(y.start).toBe("2026-03-14");
    expect(y.end).toBe("2027-03-13");
  });

  it("passes its own validation and covers 365 days", () => {
    const y = years.getNanakshahiYear(558);
    expect(years.isValidYear(y, 558)).toBe(true);
    expect(y.months.reduce((sum, m) => sum + m.days, 0)).toBe(365);
  });
});

describe("isValidYear", () => {
  const valid = () => JSON.parse(JSON.stringify(YEAR_559));
  const broken = (change) => {
    const y = valid();
    change(y);
    return y;
  };

  it("accepts a complete, consistent year", () => {
    expect(years.isValidYear(valid(), 559)).toBe(true);
  });

  it.each([
    ["for another year", (y) => Object.assign(y, { year: 560 })],
    ["with eleven months", (y) => y.months.pop()],
    [
      "with a gap between months",
      (y) => Object.assign(y.months[4], { start: addDays(y.months[4].start, 1) }),
    ],
    [
      "with months overlapping",
      (y) => Object.assign(y.months[4], { start: addDays(y.months[4].start, -1) }),
    ],
    ["with a 28-day month", (y) => Object.assign(y.months[11], { days: 28 })],
    ["with a 33-day month", (y) => Object.assign(y.months[11], { days: 33 })],
    ["with a month out of order", (y) => Object.assign(y.months[3], { month: 5 })],
    ["with a missing Gurmukhi name", (y) => Object.assign(y.months[2].name, { pa: "" })],
    ["with a malformed date", (y) => Object.assign(y.months[0], { start: "14/03/2027" })],
    ["with the wrong last day", (y) => Object.assign(y, { end: addDays(y.end, 1) })],
    ["with the wrong first day", (y) => Object.assign(y, { start: addDays(y.start, 1) })],
  ])("refuses a year %s", (_label, change) => {
    expect(years.isValidYear(broken(change), 559)).toBe(false);
  });

  it("refuses nothing at all", () => {
    expect(years.isValidYear(null, 559)).toBe(false);
  });
});

describe("nanakshahiDayOf", () => {
  it.each([
    ["2026-03-14", 1, 1],
    ["2026-08-16", 5, 32],
    ["2026-08-17", 6, 1],
    ["2026-12-10", 9, 25],
    ["2026-12-16", 10, 1],
    ["2027-01-05", 10, 21],
    ["2027-03-13", 12, 29],
  ])("puts %s on month %i, day %i", (iso, month, day) => {
    expect(years.nanakshahiDayOf(iso)).toMatchObject({ year: 558, month, day });
  });

  it("knows nothing outside the years SGPC has published", () => {
    expect(years.nanakshahiDayOf("2026-03-13")).toBeNull();
    expect(years.nanakshahiDayOf("2027-03-14")).toBeNull();
  });

  it("places every day of 558 exactly once, in order", () => {
    const seen = [];
    for (let i = 0; i < 365; i += 1) {
      const { month, day } = years.nanakshahiDayOf(addDays("2026-03-14", i));
      seen.push(`${month}-${day}`);
    }
    expect(new Set(seen).size).toBe(365);
    expect(seen[0]).toBe("1-1");
    expect(seen[364]).toBe("12-29");
  });
});

describe("loadNanakshahiYear", () => {
  it("fetches a year it does not have, and then knows it", async () => {
    global.fetch = serve({ 559: YEAR_559 });

    await expect(years.loadNanakshahiYear(559)).resolves.toEqual(YEAR_559);
    expect(years.getNanakshahiYear(559)).toEqual(YEAR_559);
    expect(years.nanakshahiDayOf("2027-03-14")).toMatchObject({ year: 559, month: 1, day: 1 });
  });

  it("asks the backend for the year by number", async () => {
    global.fetch = serve({ 559: YEAR_559 });

    await years.loadNanakshahiYear(559);

    expect(global.fetch.mock.calls[0][0]).toBe("https://example.invalid/nanakshahi-year/559");
  });

  it("does not ask again within a day", async () => {
    global.fetch = serve({ 559: YEAR_559 });
    await years.loadNanakshahiYear(559);

    now += DAY - 1;
    await years.loadNanakshahiYear(559);
    await settle();

    expect(fetchedYears()).toEqual([559]);
  });

  it("re-checks a day-old year in the background, answering at once", async () => {
    global.fetch = serve({ 559: YEAR_559 });
    await years.loadNanakshahiYear(559);

    now += DAY;
    await expect(years.loadNanakshahiYear(559)).resolves.toEqual(YEAR_559);
    await settle();

    expect(fetchedYears()).toEqual([559, 559]);
  });

  it("confirms the bundled year once, then leaves it for a day", async () => {
    global.fetch = serve({ 558: years.getNanakshahiYear(558) });

    await years.loadNanakshahiYear(558);
    await settle();
    await years.loadNanakshahiYear(558);
    await settle();

    expect(fetchedYears()).toEqual([558]);
  });

  it("takes a correction to a known year and tells subscribers", async () => {
    const corrected = buildYear(
      558,
      "2026-03-14",
      [31, 31, 31, 31, 32, 31, 30, 30, 30, 30, 29, 29]
    );
    global.fetch = serve({ 558: corrected });
    const listener = jest.fn();
    years.subscribeNanakshahiYears(listener);
    const before = years.nanakshahiYearsVersion();

    await years.loadNanakshahiYear(558);
    await settle();

    expect(years.getNanakshahiYear(558)).toEqual(corrected);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(years.nanakshahiYearsVersion()).toBe(before + 1);
  });

  it("does not tell subscribers when nothing changed", async () => {
    global.fetch = serve({ 558: years.getNanakshahiYear(558) });
    const listener = jest.fn();
    years.subscribeNanakshahiYears(listener);

    await years.loadNanakshahiYear(558);
    await settle();

    expect(listener).not.toHaveBeenCalled();
  });

  it("stops telling a subscriber that unsubscribed", async () => {
    global.fetch = serve({ 559: YEAR_559 });
    const listener = jest.fn();
    const unsubscribe = years.subscribeNanakshahiYears(listener);
    unsubscribe();

    await years.loadNanakshahiYear(559);

    expect(listener).not.toHaveBeenCalled();
  });

  describe("a year SGPC has not published", () => {
    it("resolves null and guesses nothing", async () => {
      global.fetch = serve({});

      await expect(years.loadNanakshahiYear(559)).resolves.toBeNull();
      expect(years.nanakshahiDayOf("2027-03-14")).toBeNull();
    });

    it("is remembered for six hours, then asked about again", async () => {
      global.fetch = serve({});
      await years.loadNanakshahiYear(559);

      now += 6 * 60 * 60 * 1000 - 1;
      await years.loadNanakshahiYear(559);
      expect(fetchedYears()).toEqual([559]);

      now += 2;
      await years.loadNanakshahiYear(559);
      expect(fetchedYears()).toEqual([559, 559]);
    });

    it("is picked up as soon as it is published", async () => {
      global.fetch = serve({});
      await years.loadNanakshahiYear(559);

      global.fetch = serve({ 559: YEAR_559 });
      now += 6 * 60 * 60 * 1000;
      await expect(years.loadNanakshahiYear(559)).resolves.toEqual(YEAR_559);
    });

    it("does not withdraw a year already known, nor ask again for six hours", async () => {
      global.fetch = serve({});

      await years.loadNanakshahiYear(558);
      await settle();
      now += 60 * 60 * 1000;
      await years.loadNanakshahiYear(558);
      await settle();

      expect(years.getNanakshahiYear(558)).not.toBeNull();
      expect(fetchedYears()).toEqual([558]);
    });
  });

  it("shares one request between callers asking at once", async () => {
    global.fetch = serve({ 559: YEAR_559 });

    await Promise.all([
      years.loadNanakshahiYear(559),
      years.loadNanakshahiYear(559),
      years.loadNanakshahiYear(559),
    ]);

    expect(fetchedYears()).toEqual([559]);
  });

  describe("refuses rather than shows a bad answer", () => {
    it("ignores a year that fails validation, and asks again next time", async () => {
      global.fetch = serve({ 559: { ...YEAR_559, months: YEAR_559.months.slice(1) } });

      await expect(years.loadNanakshahiYear(559)).resolves.toBeNull();
      now += 60 * 1000;
      await years.loadNanakshahiYear(559);

      expect(years.getNanakshahiYear(559)).toBeNull();
      expect(fetchedYears()).toEqual([559, 559]);
    });

    it("ignores a year sent for the wrong number", async () => {
      global.fetch = jest.fn(() => respond(200, YEAR_559));

      await expect(years.loadNanakshahiYear(560)).resolves.toBeNull();
    });

    it("resolves null when offline, and tries again after a minute", async () => {
      global.fetch = jest.fn(() => Promise.reject(new TypeError("Network request failed")));

      await expect(years.loadNanakshahiYear(559)).resolves.toBeNull();
      now += 60 * 1000 - 1;
      await years.loadNanakshahiYear(559);
      expect(global.fetch).toHaveBeenCalledTimes(1);

      now += 1;
      await years.loadNanakshahiYear(559);
      expect(global.fetch).toHaveBeenCalledTimes(2);
    });

    it("does not re-ask on every call while it cannot confirm a known year", async () => {
      global.fetch = jest.fn(() => Promise.reject(new TypeError("Network request failed")));

      await [1, 2, 3, 4, 5].reduce(
        (done) => done.then(() => years.loadNanakshahiYear(558)).then(settle),
        Promise.resolve()
      );

      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(years.getNanakshahiYear(558)).not.toBeNull();
    });

    it("resolves null on a server error", async () => {
      global.fetch = jest.fn(() => respond(503, {}));

      await expect(years.loadNanakshahiYear(559)).resolves.toBeNull();
    });
  });

  describe("across app launches", () => {
    it("keeps a fetched year, so it works offline next time", async () => {
      global.fetch = serve({ 559: YEAR_559 });
      await years.loadNanakshahiYear(559);

      await launch();
      global.fetch = jest.fn(() => Promise.reject(new TypeError("offline")));
      await years.hydrateNanakshahiYears();

      expect(years.getNanakshahiYear(559)).toEqual(YEAR_559);
      expect(years.nanakshahiDayOf("2027-03-14")).toMatchObject({ year: 559, day: 1 });
    });

    it("does not re-fetch a saved year that is still fresh", async () => {
      global.fetch = serve({ 559: YEAR_559 });
      await years.loadNanakshahiYear(559);

      await launch();
      global.fetch = serve({ 559: YEAR_559 });
      await years.loadNanakshahiYear(559);
      await settle();

      expect(global.fetch).not.toHaveBeenCalled();
    });

    it("keeps a saved correction over the bundled year", async () => {
      const corrected = buildYear(
        558,
        "2026-03-14",
        [31, 31, 31, 31, 32, 31, 30, 30, 30, 30, 29, 29]
      );
      global.fetch = serve({ 558: corrected });
      await years.loadNanakshahiYear(558);
      await settle();

      await launch();
      await years.hydrateNanakshahiYears();

      expect(years.getNanakshahiYear(558)).toEqual(corrected);
    });

    it("remembers 'not published' across a launch, for the rest of the six hours", async () => {
      global.fetch = serve({});
      await years.loadNanakshahiYear(559);

      await launch();
      global.fetch = serve({});
      await years.loadNanakshahiYear(559);

      expect(global.fetch).not.toHaveBeenCalled();
    });

    it("ignores saved data that is corrupt or fails validation", async () => {
      await AsyncStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ years: { 559: { data: { year: 559 }, checkedAt: now } } })
      );
      await launch();
      await years.hydrateNanakshahiYears();
      expect(years.getNanakshahiYear(559)).toBeNull();

      await AsyncStorage.setItem(STORAGE_KEY, "{not json");
      await launch();
      await expect(years.hydrateNanakshahiYears()).resolves.toBeUndefined();
      expect(years.getNanakshahiYear(558)).not.toBeNull();
    });
  });
});

describe("knownNanakshahiYears", () => {
  it("lists the known years earliest first", async () => {
    global.fetch = serve({ 559: YEAR_559 });
    await years.loadNanakshahiYear(559);

    expect(years.knownNanakshahiYears().map((y) => y.year)).toEqual([558, 559]);
  });
});
