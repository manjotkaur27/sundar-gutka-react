import { constant, logNetworkError } from "@common";
import { localDateStr, readFreshCache, writeCache } from "./dailyCache";
import { loadNanakshahiYear, nanakshahiDayOf } from "./nanakshahiYears";

// The Nanakshahi date shown under the Fateh on the Dashboard.
//
// It comes from our backend, which proxies the SGPC-sourced calendar at
// api.gurpurab.com — the same authority the gurpurab list follows. That matters
// because the app used to compute this locally with the `nanakshahi` package,
// which implements the ORIGINAL 2003 calendar: it begins Bhadon on 16 August
// where SGPC begins it on the 17th, so the header read one day ahead of the
// gurpurab dates sitting directly beneath it. One source now answers both, and
// a correction upstream reaches users without an app release.
//
// Resolution is: today's cache -> our backend -> the SGPC years the app holds
// (see nanakshahiYears). Outside every year SGPC has published there is no
// date at all, rather than a guessed one.

const CACHE_KEY = "@nanakshahi_date_cache_v1";

/**
 * The date from the SGPC years the app already holds. SYNCHRONOUS on purpose:
 * the header needs something to print on its very first frame, and a date line
 * that fills in a moment later reads as a bug. The remote value replaces it
 * when it arrives. Null when the date is in no year the app holds.
 */
export const getNanakshahiDate = (date = new Date()) => {
  const found = nanakshahiDayOf(localDateStr(date));
  if (!found) return null;
  return {
    day: found.day,
    monthName: found.name.en,
    monthGurmukhi: found.name.pa,
    label: `${found.day} ${found.name.en} (${found.name.pa})`,
    _source: "local",
  };
};

/**
 * The real value, from our backend. Resolves to null rather than throwing when
 * there is nothing better than the app's own SGPC years to show — the header
 * treats a null as "keep what you have", so an outage costs nothing visible.
 */
export const fetchNanakshahiDate = async () => {
  const cached = await readFreshCache(CACHE_KEY);
  if (cached) return cached;

  const url = constant.NANAKSHAHI_DATE_API_URL;
  if (!url) return null;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    // A 200 is not the same as an answer — see the backend's mapDate for why
    // this source has to be checked rather than trusted. It also answers for
    // Samats SGPC has not published, with dates of its own, so the year has to
    // be one SGPC has.
    const { year } = data ?? {};
    if (!data?.label || !Number.isInteger(year) || year < 1) return null;
    if (!(await loadNanakshahiYear(year))) return null;
    const value = { ...data, _source: "api" };
    writeCache(CACHE_KEY, value);
    return value;
  } catch (err) {
    logNetworkError(`fetchNanakshahiDate failed, keeping bundled: ${err?.message || err}`, err);
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
};

export default getNanakshahiDate;
