/* eslint-env jest */

jest.mock("@common", () => ({
  constant: { NANAKSHAHI_YEAR_API_URL: "https://example.invalid/nanakshahi-year" },
  logNetworkError: jest.fn(),
}));

const DAY = 24 * 60 * 60 * 1000;
const addDays = (iso, n) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d) + n * DAY).toISOString().slice(0, 10);
};

let cal;
let years;

beforeEach(() => {
  jest.resetModules();
  cal = require("./nanakshahiCalendar");
  years = require("../../services/dashboard/nanakshahiYears");
});

afterEach(() => {
  delete global.fetch;
});

/** Makes `data` a known year, the way the app learns one from the backend. */
const learn = async (data) => {
  global.fetch = jest.fn(() => Promise.resolve({ ok: true, status: 200, json: async () => data }));
  await years.loadNanakshahiYear(data.year);
};

// A made-up 559 whose months do not repeat 558's dates.
const LENGTHS_559 = [31, 31, 31, 31, 32, 31, 30, 30, 30, 30, 30, 29];

const build559 = () => {
  const names = years.getNanakshahiYear(558).months;
  let at = "2027-03-14";
  const months = LENGTHS_559.map((days, i) => {
    const m = { month: i + 1, name: names[i].name, start: at, days };
    at = addDays(at, days);
    return m;
  });
  return { year: 559, yearLabel: "NS 559", start: "2027-03-14", end: addDays(at, -1), months };
};

describe("nanakshahiCalendar", () => {
  it("converts numbers to Gurmukhi digits", () => {
    expect(cal.toGurmukhiDigits(1)).toBe("੧");
    expect(cal.toGurmukhiDigits(30)).toBe("੩੦");
    expect(cal.toGurmukhiDigits(558)).toBe("੫੫੮");
  });

  it("builds Maghar 558 from SGPC's dates: 30 days from 16 November", () => {
    const info = cal.getNanakshahiMonthInfo(558, 9);
    expect(info.monthGurmukhi).toBe("ਮੱਘਰ");
    expect(info.yearGurmukhi).toBe("੫੫੮");
    expect(info.days).toHaveLength(30);
    expect(info.days[0]).toMatchObject({ dateStr: "2026-11-16", gurmukhiDay: "੧" });
    expect(info.days[29]).toMatchObject({ dateStr: "2026-12-15", gurmukhiDay: "੩੦" });
    expect(info.gregorianMonths).toEqual([
      { year: 2026, month: 11 },
      { year: 2026, month: 12 },
    ]);
  });

  it("gives each day its real weekday", () => {
    // 16 November 2026 is a Monday.
    expect(cal.getNanakshahiMonthInfo(558, 9).days[0].dow).toBe(1);
  });

  it("arranges days into 7-column Sunday-first rows", () => {
    const rows = cal.buildNanakshahiWeekRows(cal.getNanakshahiMonthInfo(558, 9).days);
    expect(rows[0][0]).toBeNull();
    expect(rows[0][1].dateStr).toBe("2026-11-16");
    rows.forEach((row) => expect(row).toHaveLength(7));
  });

  it("has no month for a year SGPC has not published", () => {
    expect(cal.getNanakshahiMonthInfo(559, 1)).toBeNull();
    expect(cal.getNanakshahiMonthInfo(557, 12)).toBeNull();
    expect(cal.nanakshahiMonthRange(559, 1)).toBeNull();
  });

  it("uses each year's own dates, not the previous year's", async () => {
    await learn(build559());

    // 558's Magh began 14 January; this 559's begins 15 January.
    expect(cal.getNanakshahiMonthInfo(558, 11).days[0].dateStr).toBe("2027-01-14");
    expect(cal.getNanakshahiMonthInfo(559, 11).days[0].dateStr).toBe("2028-01-15");
  });

  // Walked day by day across the whole year, so a month boundary or the
  // Poh/Magh turn of the Gregorian year cannot put the calendar a day off.
  it("puts every day of 558 in the month and day SGPC gives it", () => {
    const wrong = [];
    for (let i = 0; i < 365; i += 1) {
      const iso = addDays("2026-03-14", i);
      const { nsYear, nsMonth } = cal.nanakshahiMonthOfDate(iso);
      const entry = cal.getNanakshahiMonthInfo(nsYear, nsMonth).days.find((d) => d.dateStr === iso);
      const sgpc = years.nanakshahiDayOf(iso);
      if (!entry || nsYear !== 558 || nsMonth !== sgpc.month || entry.nsDay !== sgpc.day) {
        wrong.push(iso);
      }
    }
    expect(wrong).toEqual([]);
  });
});

describe("nanakshahiMonthOfDate", () => {
  it.each([
    ["2026-12-10", 558, 9],
    ["2027-01-05", 558, 10],
    ["2027-03-13", 558, 12],
  ])("puts %s in %i month %i", (iso, nsYear, nsMonth) => {
    expect(cal.nanakshahiMonthOfDate(iso)).toEqual({ nsYear, nsMonth });
  });

  it("knows no month outside a published year", () => {
    expect(cal.nanakshahiMonthOfDate("2027-03-14")).toBeNull();
  });
});

describe("latestNanakshahiMonthBy", () => {
  it("is the last published month when today is past every published year", () => {
    expect(cal.latestNanakshahiMonthBy("2027-04-01")).toEqual({ nsYear: 558, nsMonth: 12 });
  });

  it("is the month that has begun by the date", () => {
    expect(cal.latestNanakshahiMonthBy("2026-12-10")).toEqual({ nsYear: 558, nsMonth: 9 });
  });

  it("is the earliest month when nothing has begun yet", () => {
    expect(cal.latestNanakshahiMonthBy("2020-01-01")).toEqual({ nsYear: 558, nsMonth: 1 });
  });
});

describe("stepNanakshahiMonth", () => {
  it.each([
    [{ nsYear: 558, nsMonth: 9 }, 1, { nsYear: 558, nsMonth: 10 }],
    [{ nsYear: 558, nsMonth: 12 }, 1, { nsYear: 559, nsMonth: 1 }],
    [{ nsYear: 558, nsMonth: 1 }, -1, { nsYear: 557, nsMonth: 12 }],
    [{ nsYear: 558, nsMonth: 4 }, -1, { nsYear: 558, nsMonth: 3 }],
  ])("moves %o by %i to %o", (from, delta, to) => {
    expect(cal.stepNanakshahiMonth(from, delta)).toEqual(to);
  });
});

describe("nanakshahiMonthRange", () => {
  it("gives a month's first and last day", () => {
    expect(cal.nanakshahiMonthRange(558, 5)).toEqual({ start: "2026-07-16", end: "2026-08-16" });
    expect(cal.nanakshahiMonthRange(558, 12)).toEqual({ start: "2027-02-13", end: "2027-03-13" });
  });
});
