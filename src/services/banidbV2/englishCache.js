import {
  DocumentDirectoryPath,
  exists,
  mkdir,
  readDir,
  readFile,
  unlink,
  writeFile,
} from "react-native-fs";
import constant from "../../common/constant";
import runWithConcurrency from "../../common/runWithConcurrency";
import {
  NO_CACHE_HEADERS,
  headerValue,
  readValidatorMeta,
  removeValidatorMeta,
  writeValidatorMeta,
} from "../../ReaderScreen/components/AudioPlayer/utils/validatorMeta";

// ─────────────────────────────────────────────────────────────────────────────
// "BaniDB v2" English on disk.
//
// The server publishes a manifest (bani id → a hash of that bani's text) and
// each bani's lines keyed by the app's row id. Both are kept here, under
// DocumentDirectoryPath, each with an ETag sidecar (validatorMeta), so:
//   • the Reader reads a bani's text from disk, offline, with no network call;
//   • a sync asks for the manifest with If-None-Match and, when it changed,
//     downloads only the banis whose hash differs from the copy on disk;
//   • a bani the server stops listing is deleted, and its lines go back to the
//     bundled English.
// Nothing here ever writes into gutka_v01.db.
// ─────────────────────────────────────────────────────────────────────────────

const CACHE_DIR = `${DocumentDirectoryPath}/banidb_v2_en`;
const MANIFEST_PATH = `${CACHE_DIR}/manifest.json`;
const BANI_FILE = /^(\d+)\.json$/;
const REQUEST_TIMEOUT_MS = 15000;
// The Reader waits this long, at most, for a bani the sync has not reached yet,
// before showing the bundled English instead.
const COLD_FETCH_TIMEOUT_MS = 4000;
const SYNC_CONCURRENCY = 3;
// Parsed banis kept in memory, so toggling a setting that reloads the Reader
// does not re-read and re-parse the file (Sukhmani's is ~160 KB).
const MEMORY_SLOTS = 4;

const baniPath = (baniId) => `${CACHE_DIR}/${baniId}.json`;
const etagFor = (hash) => `"${hash}"`;

const isStringMap = (value, keyPattern) =>
  Boolean(value) &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  Object.entries(value).every(([key, text]) => keyPattern.test(key) && typeof text === "string");

const DIGITS = /^\d+$/;
const isLines = (lines) => isStringMap(lines, DIGITS);
// An empty manifest is refused rather than obeyed: obeying it would delete
// every cached bani, and the server never publishes one on purpose (it answers
// 503 when its database is unreachable).
const isManifest = (banis) => isStringMap(banis, DIGITS) && Object.keys(banis).length > 0;

const memory = new Map();
const inFlight = new Map();

const remember = (baniId, etag, lines) => {
  memory.delete(baniId);
  memory.set(baniId, { etag, lines });
  if (memory.size > MEMORY_SLOTS) memory.delete(memory.keys().next().value);
};

const ensureDir = async () => {
  if (!(await exists(CACHE_DIR))) {
    await mkdir(CACHE_DIR, { NSURLIsExcludedFromBackupKey: true });
  }
};

const fetchWithTimeout = async (url, headers, timeoutMs) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { headers, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
};

const removeBani = async (baniId) => {
  memory.delete(baniId);
  const path = baniPath(baniId);
  await unlink(path).catch(() => {});
  await removeValidatorMeta(path);
};

/** The manifest as last fetched, or null when there is none on disk. */
export const readCachedManifest = async () => {
  try {
    if (!(await exists(MANIFEST_PATH))) return null;
    const banis = JSON.parse(await readFile(MANIFEST_PATH, "utf8"));
    return isManifest(banis) ? banis : null;
  } catch (_) {
    return null;
  }
};

/**
 * Brings one bani's file up to date. Skips the request when the copy on disk
 * already has `expectedEtag`; otherwise asks with If-None-Match. Resolves true
 * only when the disk copy is known current afterwards, so a sync that could not
 * check a bani stays due and retries it. Never throws, and a failed request
 * never touches the copy on disk: it keeps being read until a newer one lands.
 */
const downloadBani = (baniId, { expectedEtag = null, timeoutMs = REQUEST_TIMEOUT_MS } = {}) => {
  if (inFlight.has(baniId)) return inFlight.get(baniId);
  const task = (async () => {
    const path = baniPath(baniId);
    const stored = (await exists(path)) ? await readValidatorMeta(path) : null;
    if (expectedEtag && stored?.etag === expectedEtag) return true;
    const headers = { ...NO_CACHE_HEADERS };
    if (stored?.etag) headers["If-None-Match"] = stored.etag;
    try {
      const response = await fetchWithTimeout(
        `${constant.BANIDB_V2_ENGLISH_API_URL}/${baniId}`,
        headers,
        timeoutMs
      );
      if (stored && response.status === 304) return true;
      // Any other failure, a 404 included (a captive portal or a proxy can
      // answer one), leaves the copy on disk. Only a valid manifest that no
      // longer lists the bani removes it; see runSync.
      if (!response.ok) return false;
      const body = await response.json();
      if (!isLines(body?.lines)) return false;
      const etag = headerValue(response, "etag") || etagFor(body.hash);
      await ensureDir();
      await writeFile(path, JSON.stringify(body.lines), "utf8");
      await writeValidatorMeta(path, { etag, revalidatedAt: Date.now() });
      remember(baniId, etag, body.lines);
      return true;
    } catch (_) {
      return false;
    }
  })();
  inFlight.set(baniId, task);
  task.finally(() => inFlight.delete(baniId));
  return task;
};

/**
 * A bani's v2 English as { [rowId]: text }, or null to show the bundled
 * English. Reads from disk; only a bani the sync has not reached yet is asked
 * for, briefly, and only when the cached manifest does not already say it has
 * no v2 text. Never throws.
 */
export const getBaniEnglish = async (baniId) => {
  const id = Number(baniId);
  if (!Number.isInteger(id) || id <= 0) return null;
  try {
    // A write in progress for this bani finishes before the file is read.
    if (inFlight.has(id)) await inFlight.get(id);
    const path = baniPath(id);
    if (!(await exists(path))) {
      const manifest = await readCachedManifest();
      if (manifest && !manifest[String(id)]) return null;
      if (!(await downloadBani(id, { timeoutMs: COLD_FETCH_TIMEOUT_MS }))) return null;
    }
    const meta = await readValidatorMeta(path);
    const cached = memory.get(id);
    if (cached && meta?.etag && cached.etag === meta.etag) return cached.lines;
    const lines = JSON.parse(await readFile(path, "utf8"));
    if (!isLines(lines)) throw new Error("not a lines map");
    remember(id, meta?.etag ?? null, lines);
    return lines;
  } catch (_) {
    // Unreadable: drop it so the next sync downloads a clean copy.
    await removeBani(id);
    return null;
  }
};

/**
 * The English to lay over a bani for the chosen Translations Source: the v2
 * lines when v2 is chosen, otherwise null, which keeps the bundled English.
 */
export const getEnglishOverride = (translationSource, baniId) =>
  translationSource === constant.TRANSLATION_SOURCE_V2
    ? getBaniEnglish(baniId)
    : Promise.resolve(null);

const isManifestFresh = async () => {
  const meta = await readValidatorMeta(MANIFEST_PATH);
  const at = Number(meta?.revalidatedAt) || 0;
  return at > 0 && Date.now() - at < constant.BANIDB_V2_MIN_CHECK_GAP_MS;
};

/** The server's manifest: fetched, or the disk copy on a 304. Null on failure. */
const fetchManifest = async () => {
  const stored = await readValidatorMeta(MANIFEST_PATH);
  // Revalidate only a manifest that can still be read: a 304 answered for one
  // that is gone or corrupt would leave nothing to sync against, every time.
  const cached = stored?.etag ? await readCachedManifest() : null;
  const headers = { ...NO_CACHE_HEADERS };
  if (cached) headers["If-None-Match"] = stored.etag;
  const response = await fetchWithTimeout(
    constant.BANIDB_V2_ENGLISH_API_URL,
    headers,
    REQUEST_TIMEOUT_MS
  );
  if (cached && response.status === 304) {
    return { banis: cached, etag: stored.etag };
  }
  if (!response.ok) return null;
  const body = await response.json();
  if (!isManifest(body?.banis)) return null;
  await ensureDir();
  await writeFile(MANIFEST_PATH, JSON.stringify(body.banis), "utf8");
  return { banis: body.banis, etag: headerValue(response, "etag") };
};

const runSync = async (force) => {
  try {
    if (!force && (await isManifestFresh())) return false;
    const manifest = await fetchManifest();
    if (!manifest) return false;
    const { banis } = manifest;

    let allCurrent = true;
    await runWithConcurrency(Object.keys(banis), SYNC_CONCURRENCY, async (key) => {
      const ok = await downloadBani(Number(key), { expectedEtag: etagFor(banis[key]) });
      if (!ok) allCurrent = false;
    });

    const files = await readDir(CACHE_DIR).catch(() => []);
    await Promise.all(
      files
        .map((file) => BANI_FILE.exec(file.name)?.[1])
        .filter((key) => key && !banis[key])
        .map((key) => removeBani(Number(key)))
    );

    // Marked fresh only when every bani is current, so a sync cut short by a
    // dropped connection runs again on the next launch or return to the app.
    await writeValidatorMeta(MANIFEST_PATH, {
      etag: manifest.etag,
      revalidatedAt: allCurrent ? Date.now() : 0,
    });
    return allCurrent;
  } catch (_) {
    return false;
  }
};

let syncing = null;

/**
 * Brings the disk cache in line with the server, at most once per
 * BANIDB_V2_MIN_CHECK_GAP_MS unless `force`. Concurrent calls share one run. Resolves
 * true when every bani is current; never throws.
 */
export const syncBaniDbV2English = ({ force = false } = {}) => {
  if (!syncing) {
    syncing = runSync(force).finally(() => {
      syncing = null;
    });
  }
  return syncing;
};

/** Test seam: forgets the in-memory state between tests. */
export const resetEnglishCacheForTests = () => {
  memory.clear();
  inFlight.clear();
  syncing = null;
};
