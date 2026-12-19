import AsyncStorage from "@react-native-async-storage/async-storage";
import { constant, logNetworkError } from "@common";

// SGPC's Nanakshahi calendar, one Samat (year) at a time.
//
// SGPC publishes a Jantri each year, and its month starts (the Sangrands) move
// by a day between years, so no year can be worked out from another. Every date
// shown comes from SGPC's own data for that Samat: NS 558 is built in, so the
// calendar works offline from the first launch, and every other Samat comes
// from our backend (/dashboard/nanakshahi-year/:year), which serves only
// SGPC-published years. A Samat that has not been published yet is simply not
// known here, and nothing is shown for it rather than a guess.
//
// Caching:
//   - memory: every known year, readable synchronously for the first frame;
//   - storage: every year fetched, kept across launches, so offline use keeps
//     working after the bundled year runs out;
//   - a known year is re-checked in the background at most once a day, so a
//     correction (SGPC's, or one entered by hand on the backend) reaches the
//     phone within a day; until then no request is made;
//   - "not published yet" is remembered for six hours, and a failed request
//     for a minute, so browsing the calendar does not ask on every swipe;
//   - concurrent requests for one year share a single fetch.

const STORAGE_KEY = "@nanakshahi_years_v1";
const REVALIDATE_MS = 24 * 60 * 60 * 1000;
const MISSING_TTL_MS = 6 * 60 * 60 * 1000;
// After a request that failed (offline, server error, bad data), how long
// before the same year is asked for again.
const RETRY_MS = 60 * 1000;
const REQUEST_TIMEOUT_MS = 6000;
const DAY_MS = 24 * 60 * 60 * 1000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MIN_MONTH_DAYS = 29;
const MAX_MONTH_DAYS = 32;

/** UTC midnight of a `YYYY-MM-DD`, so day arithmetic ignores DST. */
const utcDay = (dateStr) => {
  const [y, m, d] = dateStr.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};

/** `dateStr` moved by `days`, as a `YYYY-MM-DD`. */
export const addDays = (dateStr, days) =>
  new Date(utcDay(dateStr) + days * DAY_MS).toISOString().slice(0, 10);

/** Whole days from `from` to `to`. */
export const daysBetween = (from, to) => Math.round((utcDay(to) - utcDay(from)) / DAY_MS);

// SGPC's Jantri for NS 558, exactly as the backend serves it.
const NS_558 = {
  year: 558,
  yearLabel: "NS 558",
  start: "2026-03-14",
  end: "2027-03-13",
  months: [
    { month: 1, name: { en: "Chet", pa: "ਚੇਤ" }, start: "2026-03-14", days: 31 },
    { month: 2, name: { en: "Vaisakh", pa: "ਵੈਸਾਖ" }, start: "2026-04-14", days: 31 },
    { month: 3, name: { en: "Jeth", pa: "ਜੇਠ" }, start: "2026-05-15", days: 31 },
    { month: 4, name: { en: "Harh", pa: "ਹਾੜ" }, start: "2026-06-15", days: 31 },
    { month: 5, name: { en: "Sawan", pa: "ਸਾਵਣ" }, start: "2026-07-16", days: 32 },
    { month: 6, name: { en: "Bhadon", pa: "ਭਾਦੋਂ" }, start: "2026-08-17", days: 31 },
    { month: 7, name: { en: "Assu", pa: "ਅੱਸੂ" }, start: "2026-09-17", days: 30 },
    { month: 8, name: { en: "Katik", pa: "ਕੱਤਕ" }, start: "2026-10-17", days: 30 },
    { month: 9, name: { en: "Maghar", pa: "ਮੱਘਰ" }, start: "2026-11-16", days: 30 },
    { month: 10, name: { en: "Poh", pa: "ਪੋਹ" }, start: "2026-12-16", days: 29 },
    { month: 11, name: { en: "Magh", pa: "ਮਾਘ" }, start: "2027-01-14", days: 30 },
    { month: 12, name: { en: "Phagun", pa: "ਫੱਗਣ" }, start: "2027-02-13", days: 29 },
  ],
};

export const BUNDLED_YEARS = [NS_558];

const isName = (s) => typeof s === "string" && s.trim().length > 0;

/**
 * True only for a complete, self-consistent Samat: twelve months in order,
 * each 29–32 days, each starting the day after the last one ends. A payload
 * that fails any of this is refused whole rather than shown in part.
 */
export const isValidYear = (data, year) => {
  if (!data || data.year !== year || !Array.isArray(data.months)) return false;
  if (data.months.length !== 12) return false;
  const ok = data.months.every(
    (m, i) =>
      m &&
      m.month === i + 1 &&
      isName(m.name?.en) &&
      isName(m.name?.pa) &&
      typeof m.start === "string" &&
      ISO_DATE.test(m.start) &&
      Number.isInteger(m.days) &&
      m.days >= MIN_MONTH_DAYS &&
      m.days <= MAX_MONTH_DAYS &&
      (i === 0 || m.start === addDays(data.months[i - 1].start, data.months[i - 1].days))
  );
  if (!ok) return false;
  const last = data.months[11];
  return data.start === data.months[0].start && data.end === addDays(last.start, last.days - 1);
};

// year -> { data, checkedAt }. checkedAt 0 = never confirmed with the backend.
const years = new Map();
// year -> when the backend last said it is not published.
const missing = new Map();
const inflight = new Map();
// year -> when it was last asked for.
const attempts = new Map();
const listeners = new Set();
let version = 0;
let hydrated = null;

BUNDLED_YEARS.forEach((data) => years.set(data.year, { data, checkedAt: 0 }));

const notify = () => {
  version += 1;
  listeners.forEach((listener) => listener());
};

/** Changes whenever a year is added or corrected (for useSyncExternalStore). */
export const nanakshahiYearsVersion = () => version;

/** Called whenever a year is added or corrected. Returns an unsubscribe. */
export const subscribeNanakshahiYears = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** A known Samat, or null. Synchronous: memory only. */
export const getNanakshahiYear = (year) => years.get(year)?.data ?? null;

/** The known Samat a `YYYY-MM-DD` falls in, or null. */
export const nanakshahiYearOfDate = (dateStr) => {
  let found = null;
  years.forEach(({ data }) => {
    if (dateStr >= data.start && dateStr <= data.end) found = data;
  });
  return found;
};

/** Every known Samat, earliest first. */
export const knownNanakshahiYears = () =>
  Array.from(years.values(), (e) => e.data).sort((a, b) => a.year - b.year);

const persist = async () => {
  const stored = { years: {}, missing: {} };
  years.forEach((entry, year) => {
    if (entry.checkedAt) stored.years[year] = entry;
  });
  missing.forEach((checkedAt, year) => {
    stored.missing[year] = checkedAt;
  });
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
  } catch (_) {
    // Best effort: memory still holds the year for this session.
  }
};

/** Loads what earlier launches fetched. Runs once; later calls share it. */
export const hydrateNanakshahiYears = () => {
  if (!hydrated) {
    hydrated = (async () => {
      let stored = null;
      try {
        stored = JSON.parse((await AsyncStorage.getItem(STORAGE_KEY)) || "null");
      } catch (_) {
        stored = null;
      }
      let changed = false;
      Object.entries(stored?.years || {}).forEach(([key, entry]) => {
        const year = Number(key);
        if (!isValidYear(entry?.data, year) || !(entry.checkedAt > 0)) return;
        const current = years.get(year);
        if (current && current.checkedAt >= entry.checkedAt) return;
        if (!current || JSON.stringify(current.data) !== JSON.stringify(entry.data)) {
          changed = true;
        }
        years.set(year, { data: entry.data, checkedAt: entry.checkedAt });
      });
      Object.entries(stored?.missing || {}).forEach(([key, checkedAt]) => {
        const year = Number(key);
        if (!years.has(year) && checkedAt > 0) missing.set(year, checkedAt);
      });
      if (changed) notify();
    })();
  }
  return hydrated;
};

const fetchYear = async (year) => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(`${constant.NANAKSHAHI_YEAR_API_URL}/${year}`, {
      signal: controller.signal,
    });
    if (res.status === 404) {
      // Not published yet. What is already known stays: a published Samat is
      // never withdrawn because the backend could not confirm it.
      missing.set(year, Date.now());
      await persist();
      return getNanakshahiYear(year);
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!isValidYear(data, year)) throw new Error(`invalid calendar for NS ${year}`);
    const current = years.get(year);
    const changed = !current || JSON.stringify(current.data) !== JSON.stringify(data);
    years.set(year, { data, checkedAt: Date.now() });
    missing.delete(year);
    await persist();
    if (changed) notify();
    return data;
  } catch (err) {
    logNetworkError(`Nanakshahi year ${year} not refreshed: ${err?.message || err}`, err);
    return getNanakshahiYear(year);
  } finally {
    clearTimeout(timeoutId);
  }
};

const refresh = (year) => {
  if (!inflight.has(year)) {
    attempts.set(year, Date.now());
    inflight.set(
      year,
      fetchYear(year).finally(() => inflight.delete(year))
    );
  }
  return inflight.get(year);
};

const recently = (map, year, ms) => {
  const at = map.get(year);
  return Boolean(at) && Date.now() - at < ms;
};

/**
 * A Samat's months, fetching it if needed. Resolves null when SGPC has not
 * published it (or it cannot be reached and was never fetched); never throws.
 * A known year resolves at once and is re-checked in the background when due.
 */
export const loadNanakshahiYear = async (year) => {
  await hydrateNanakshahiYears();
  if (inflight.has(year)) return inflight.get(year);
  const entry = years.get(year);
  const wait = recently(missing, year, MISSING_TTL_MS) || recently(attempts, year, RETRY_MS);
  if (entry) {
    if (!wait && Date.now() - entry.checkedAt >= REVALIDATE_MS) refresh(year);
    return entry.data;
  }
  return wait ? null : refresh(year);
};

/** The Nanakshahi month and day of a known date, or null. */
export const nanakshahiDayOf = (dateStr) => {
  const data = nanakshahiYearOfDate(dateStr);
  if (!data) return null;
  for (let i = 11; i >= 0; i -= 1) {
    const m = data.months[i];
    if (dateStr >= m.start) {
      return {
        year: data.year,
        month: m.month,
        day: daysBetween(m.start, dateStr) + 1,
        name: m.name,
      };
    }
  }
  return null;
};
