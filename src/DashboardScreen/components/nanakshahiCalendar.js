import { NANAKSHAHI_MONTHS } from "../../services/dashboard/nanakshahiDate";

export const NANAKSHAHI_WEEKDAYS = ["ਐਤ", "ਸੋਮ", "ਮੰਗਲ", "ਬੁੱਧ", "ਵੀਰ", "ਸ਼ੁੱਕਰ", "ਸ਼ਨੀ"];

const GURMUKHI_DIGITS = ["੦", "੧", "੨", "੩", "੪", "੫", "੬", "੭", "੮", "੯"];

const NANAKSHAHI_EPOCH_OFFSET = 1468;

export const toGurmukhiDigits = (num) =>
  String(num).replace(/\d/g, (digit) => GURMUKHI_DIGITS[Number(digit)]);

const formatYMD = (date) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const monthStartGregorianDate = (nsYear, monthDef) => {
  // Chet (Mar) through Poh (Dec) fall in nsYear + 1468; Magh (Jan) and Phagun (Feb)
  // fall in the following Gregorian year (nsYear + 1469).
  const gregYear =
    monthDef.startMonth >= 3
      ? nsYear + NANAKSHAHI_EPOCH_OFFSET
      : nsYear + NANAKSHAHI_EPOCH_OFFSET + 1;
  return new Date(gregYear, monthDef.startMonth - 1, monthDef.startDay);
};

/**
 * Returns the current Nanakshahi year & month (1..12) for today's local date,
 * using the same SGPC month starts as the Dashboard header.
 */
export const getCurrentNanakshahiYM = (today = new Date()) => {
  const localToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const year = localToday.getFullYear();

  let currentIdx = 0;
  let currentStart = null;

  NANAKSHAHI_MONTHS.forEach((m, idx) => {
    [year - 1, year].forEach((y) => {
      const start = new Date(y, m.startMonth - 1, m.startDay);
      if (start <= localToday && (!currentStart || start > currentStart)) {
        currentIdx = idx;
        currentStart = start;
      }
    });
  });

  if (!currentStart) {
    currentIdx = 0;
    currentStart = new Date(
      year,
      NANAKSHAHI_MONTHS[0].startMonth - 1,
      NANAKSHAHI_MONTHS[0].startDay
    );
  }

  const monthDef = NANAKSHAHI_MONTHS[currentIdx];
  const gregStartYear = currentStart.getFullYear();
  const nsYear =
    monthDef.startMonth >= 3
      ? gregStartYear - NANAKSHAHI_EPOCH_OFFSET
      : gregStartYear - NANAKSHAHI_EPOCH_OFFSET - 1;

  return {
    nsYear,
    nsMonth: currentIdx + 1,
  };
};

/**
 * Builds the full Nanakshahi month metadata + day entries aligned with the
 * SGPC-sourced calendar used in the Dashboard header. Each day maps back to
 * its local Gregorian Date (`YYYY-MM-DD`) so reading activity and day-tap
 * modals line up with the SQLite activity table.
 */
export const getNanakshahiMonthInfo = (nsYear, nsMonth) => {
  const monthIdx = nsMonth - 1;
  const monthDef = NANAKSHAHI_MONTHS[monthIdx];
  if (!monthDef) {
    return {
      nsYear,
      nsMonth,
      monthGurmukhi: "",
      yearGurmukhi: toGurmukhiDigits(nsYear),
      days: [],
      gregorianMonths: [],
    };
  }

  const startDate = monthStartGregorianDate(nsYear, monthDef);
  const nextIdx = (monthIdx + 1) % NANAKSHAHI_MONTHS.length;
  const nextNsYear = monthIdx === NANAKSHAHI_MONTHS.length - 1 ? nsYear + 1 : nsYear;
  const endExclusive = monthStartGregorianDate(nextNsYear, NANAKSHAHI_MONTHS[nextIdx]);

  const days = [];
  const gregorianMonthSet = new Map();

  for (let offset = 0; offset < 32; offset += 1) {
    const localDate = new Date(
      startDate.getFullYear(),
      startDate.getMonth(),
      startDate.getDate() + offset
    );
    if (localDate >= endExclusive) break;

    const nsDay = offset + 1;
    const dateStr = formatYMD(localDate);
    const ymKey = `${localDate.getFullYear()}-${localDate.getMonth() + 1}`;
    if (!gregorianMonthSet.has(ymKey)) {
      gregorianMonthSet.set(ymKey, {
        year: localDate.getFullYear(),
        month: localDate.getMonth() + 1,
      });
    }

    days.push({
      nsDay,
      gurmukhiDay: toGurmukhiDigits(nsDay),
      date: localDate,
      dateStr,
      dow: localDate.getDay(), // 0=Sun..6=Sat
    });
  }

  return {
    nsYear,
    nsMonth,
    monthGurmukhi: monthDef.gurmukhi,
    yearGurmukhi: toGurmukhiDigits(nsYear),
    days,
    gregorianMonths: Array.from(gregorianMonthSet.values()),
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
