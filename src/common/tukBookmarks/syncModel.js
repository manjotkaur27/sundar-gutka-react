// Saved Tuks across devices — the pure half.
//
// The Reader and the Bookmarks screen write `tukBookmarks` ({ [baniId]: [tuk] })
// and know nothing about sync. This module turns "the map changed" into the
// operations the server understands, builds the bulk-sync payload, and folds a
// server answer back into the map — without React, Redux or the network, so
// every rule has a unit test.
//
// A Tuk's identity on the account is its verse: the bani database row ID,
// which is the Reader's element id for the line in line mode and the data-id
// of its span in paragraph mode. One verse belongs to one bani, so the id
// alone names it.
//
// Clocks live beside the map in the `tukBookmarksSync` slice:
//   clocks      { [verseId]: ms }  when this device last changed the Tuk
//   tombstones  { [verseId]: { deletedAt, wire } }
//                                  Tuks this device removed, not yet confirmed
//                                  by a sync — the wire copy goes with it, as
//                                  the server keeps a removal as a row
//   base        { [verseId]: ms }  the server clock last seen per Tuk — sent as
//                                  `baseUpdatedAt` so a write over a version
//                                  this device has not seen is refused
//   lastSyncedAt  the server watermark from the last sync

/** The server's cap on one bulk payload (MAX_SYNC_TUK_BOOKMARKS). */
export const MAX_SYNC_TUKS = 1000;

export const emptyTukBookmarksSync = () => ({
  clocks: {},
  tombstones: {},
  base: {},
  lastSyncedAt: 0,
});

const toCount = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 0 ? n : null;
};

/** The verse a saved Tuk names, or null for one that names no verse. */
export const verseIdOf = (tuk) => {
  const n = toCount(tuk?.elementId);
  return n && n > 0 ? n : null;
};

/** Every saved Tuk by verse. */
export const flattenTuks = (byBani) => {
  const flat = new Map();
  Object.values(byBani || {}).forEach((list) => {
    (Array.isArray(list) ? list : []).forEach((tuk) => {
      const verseId = verseIdOf(tuk);
      if (verseId !== null) flat.set(verseId, tuk);
    });
  });
  return flat;
};

/** The part of a Tuk the account stores. */
export const toWire = (tuk) => ({
  baniId: Number(tuk.baniId),
  baniTitle: String(tuk.baniTitle ?? "").trim(),
  sequence: toCount(tuk.sequence),
  text: String(tuk.tukText ?? "").trim(),
  savedAt: toCount(tuk.savedAt) ?? 0,
});

/**
 * Whether the server would accept this Tuk. One it would refuse stays on this
 * phone rather than being sent, refused, and sent again on every sync.
 */
export const isSyncable = (wire) =>
  Number.isSafeInteger(wire.baniId) && wire.baniId > 0 && !!wire.baniTitle && !!wire.text;

const sameWire = (a, b) =>
  a.baniId === b.baniId &&
  a.baniTitle === b.baniTitle &&
  a.sequence === b.sequence &&
  a.text === b.text &&
  a.savedAt === b.savedAt;

/**
 * What changed between two maps, as server operations.
 * @returns {{ upserts: {verseId, wire}[], deletes: {verseId, wire}[] }}
 */
export const diffTuks = (prevByBani, nextByBani) => {
  const prev = flattenTuks(prevByBani);
  const next = flattenTuks(nextByBani);
  const upserts = [];
  const deletes = [];
  next.forEach((tuk, verseId) => {
    const wire = toWire(tuk);
    if (!isSyncable(wire)) return;
    const before = prev.get(verseId);
    if (!before || !sameWire(toWire(before), wire)) upserts.push({ verseId, wire });
  });
  prev.forEach((tuk, verseId) => {
    if (next.has(verseId)) return;
    const wire = toWire(tuk);
    if (isSyncable(wire)) deletes.push({ verseId, wire });
  });
  return { upserts, deletes };
};

/** When this device last changed the Tuk: a removal, an edit, or the save. */
const localClockOf = (verseId, tuk, meta) => {
  const tombstone = meta.tombstones[verseId];
  if (tombstone) return tombstone.deletedAt;
  return meta.clocks[verseId] ?? toWire(tuk).savedAt;
};

/**
 * The bulk-sync body: every Tuk the account does not have at this device's
 * clock — new, changed, or removed — newest first, up to the server's cap.
 * A Tuk the account already holds at the same clock is not resent; the answer
 * carries the account's whole live set either way, and anything past the cap
 * goes in the next sync.
 */
export const buildSyncPayload = ({ byBani, meta }) => {
  const entries = [];
  flattenTuks(byBani).forEach((tuk, verseId) => {
    if (meta.tombstones[verseId]) return;
    const wire = toWire(tuk);
    if (!isSyncable(wire)) return;
    const updatedAt = localClockOf(verseId, tuk, meta);
    if (meta.base[verseId] === updatedAt) return;
    entries.push({ verseId, ...wire, updatedAt });
  });
  Object.entries(meta.tombstones).forEach(([verseId, { deletedAt, wire }]) => {
    entries.push({ verseId: Number(verseId), ...wire, updatedAt: deletedAt, deletedAt });
  });
  entries.sort((a, b) => b.updatedAt - a.updatedAt);
  return {
    tukBookmarks: entries.slice(0, MAX_SYNC_TUKS),
    lastSyncedAt: meta.lastSyncedAt || 0,
  };
};

/** A server row as the Tuk the app stores. */
export const tukFromRow = (row) => ({
  baniId: row.baniId,
  baniTitle: row.baniTitle,
  elementId: String(row.verseId),
  sequence: row.sequence === null || row.sequence === undefined ? null : String(row.sequence),
  tukText: row.text,
  savedAt: row.savedAt,
});

/** Group by bani, newest save first — the order the Reader's own saves keep. */
const groupByBani = (flat) => {
  const byBani = {};
  flat.forEach((tuk) => {
    const key = String(tuk.baniId);
    (byBani[key] = byBani[key] || []).push(tuk);
  });
  Object.values(byBani).forEach((list) => list.sort((a, b) => b.savedAt - a.savedAt));
  return byBani;
};

/**
 * Fold a sync answer into the map as it stands NOW — which may have moved on
 * since the payload was built. A Tuk this device changed after (or without)
 * sending keeps its local state and stays pending; every other Tuk takes the
 * account's copy, and one the account no longer has is gone.
 *
 * @param result  the server answer: { tukBookmarks, deletedVerseIds, syncedAt }
 * @param sent    the `tukBookmarks` array of the payload that was sent
 * @returns {{ byBani, changed, meta, pending: {verseId, kind, wire, at}[] }}
 */
export const applySyncResult = (result, { byBani, meta, sent }) => {
  const sentClock = new Map((sent ?? []).map((it) => [it.verseId, it.updatedAt]));
  const local = flattenTuks(byBani);
  const live = new Map((result.tukBookmarks ?? []).map((row) => [row.verseId, row]));

  const isPending = (verseId) => {
    const tuk = local.get(verseId);
    if (!tuk && !meta.tombstones[verseId]) return false;
    const clock = localClockOf(verseId, tuk, meta);
    return sentClock.has(verseId) ? clock > sentClock.get(verseId) : meta.base[verseId] !== clock;
  };

  const nextFlat = new Map();
  const base = {};
  const clocks = {};
  const tombstones = {};
  const pending = [];
  let changed = false;

  live.forEach((row, verseId) => {
    base[verseId] = row.updatedAt;
    if (isPending(verseId)) return;
    clocks[verseId] = row.updatedAt;
    const mine = local.get(verseId);
    const theirs = tukFromRow(row);
    if (mine && sameWire(toWire(mine), toWire(theirs))) {
      nextFlat.set(verseId, mine);
    } else {
      nextFlat.set(verseId, theirs);
      changed = true;
    }
  });

  local.forEach((tuk, verseId) => {
    if (nextFlat.has(verseId)) return;
    if (!isPending(verseId)) {
      changed = true;
      return;
    }
    nextFlat.set(verseId, tuk);
    const at = localClockOf(verseId, tuk, meta);
    clocks[verseId] = at;
    const wire = toWire(tuk);
    if (isSyncable(wire)) pending.push({ verseId, kind: "upsert", wire, at });
  });

  Object.entries(meta.tombstones).forEach(([key, tombstone]) => {
    const verseId = Number(key);
    if (!isPending(verseId)) return;
    tombstones[verseId] = tombstone;
    clocks[verseId] = tombstone.deletedAt;
    pending.push({ verseId, kind: "delete", wire: tombstone.wire, at: tombstone.deletedAt });
  });

  return {
    byBani: changed ? groupByBani(nextFlat) : byBani,
    changed,
    meta: {
      clocks,
      tombstones,
      base,
      lastSyncedAt: result.syncedAt ?? meta.lastSyncedAt ?? 0,
    },
    pending,
  };
};
