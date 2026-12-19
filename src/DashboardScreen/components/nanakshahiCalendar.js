import {
  addDays,
  getNanakshahiYear,
  knownNanakshahiYears,
  nanakshahiDayOf,
} from "../../services/dashboard/nanakshahiYears";

// The Dashboard calendar in Nanakshahi months. Every month is read from SGPC's
// published dates for its own Samat (see nanakshahiYears); nothing is carried
// over from one year to another, and a Samat SGPC has not published has no
// months here at all.

export const NANAKSHAHI_WEEKDAYS = ["ਐਤ", "ਸੋਮ", "ਮੰਗਲ", "ਬੁੱਧ", "ਵੀਰ", "ਸ਼ੁੱਕਰ", "ਸ਼ਨੀ"];

const GURMUKHI_DIGITS = ["੦", "੧", "੨", "੩", "੪", "੫", "੬", "੭", "੮", "੯"];

export const toGurmukhiDigits = (num) =>
  String(num).replace(/\d/g, (digit) => GURMUKHI_DIGITS[Number(digit)]);

/** The Nanakshahi year and month (1 = Chet) of a `YYYY-MM-DD`, or null. */
export const nanakshahiMonthOfDate = (dateStr) => {
  const found = nanakshahiDayOf(dateStr);
  return found ? { nsYear: found.year, nsMonth: found.month } : null;
};

/**
 * The latest known month that has begun by `dateStr`, for when the date itself
 * is in a Samat not published yet. The earliest known month if none has.
 */
export const latestNanakshahiMonthBy = (dateStr) => {
  const known = knownNanakshahiYears();
  if (known.length === 0) return null;
  let latest = { nsYear: known[0].year, nsMonth: 1 };
  known.forEach((data) => {
    data.months.forEach((m) => {
      if (m.start <= dateStr) latest = { nsYear: data.year, nsMonth: m.month };
    });
  });
  return latest;
};

/** The month `delta` months from `{ nsYear, nsMonth }`. */
export const stepNanakshahiMonth = ({ nsYear, nsMonth }, delta) => {
  const index = nsYear * 12 + (nsMonth - 1) + delta;
  return { nsYear: Math.floor(index / 12), nsMonth: (index % 12) + 1 };
};

/** First and last `YYYY-MM-DD` of a month, or null if its Samat is not known. */
export const nanakshahiMonthRange = (nsYear, nsMonth) => {
  const m = getNanakshahiYear(nsYear)?.months[nsMonth - 1];
  return m ? { start: m.start, end: addDays(m.start, m.days - 1) } : null;
};

/**
 * One Nanakshahi month: its Gurmukhi name and year, and each day mapped back
 * to its local Gregorian `YYYY-MM-DD`, so reading activity and day-tap modals
 * line up with the SQLite activity table. Null if its Samat is not known.
 */
export const getNanakshahiMonthInfo = (nsYear, nsMonth) => {
  const month = getNanakshahiYear(nsYear)?.months[nsMonth - 1];
  if (!month) return null;

  const days = [];
  const gregorianMonths = new Map();
  for (let offset = 0; offset < month.days; offset += 1) {
    const dateStr = addDays(month.start, offset);
    const [y, m, d] = dateStr.split("-").map(Number);
    const ymKey = `${y}-${m}`;
    if (!gregorianMonths.has(ymKey)) gregorianMonths.set(ymKey, { year: y, month: m });
    const date = new Date(y, m - 1, d);
    days.push({
      nsDay: offset + 1,
      gurmukhiDay: toGurmukhiDigits(offset + 1),
      date,
      dateStr,
      dow: date.getDay(), // 0=Sun..6=Sat
    });
  }

  return {
    nsYear,
    nsMonth,
    monthGurmukhi: month.name.pa,
    yearGurmukhi: toGurmukhiDigits(nsYear),
    days,
    gregorianMonths: Array.from(gregorianMonths.values()),
  };
};

/**
 * Arranges Nanakshahi month days into Sunday-first 7-column week rows.
 */
export const buildNanakshahiWeekRows = (days) => {
  if (!days || days.length === 0) return [];
  const firstDow = days[0].dow;
  const cells = [];
  for (let i = 0; i < firstDow; i += 1) cells.push(null);
  days.forEach((d) => cells.push(d));
  while (cells.length % 7 !== 0) cells.push(null);
  const rows = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
};
