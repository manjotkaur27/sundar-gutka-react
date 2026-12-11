import {
  needsImageUpload,
  sameThemeDefinition,
  sanitizeCustomTheme,
  THEME_NAME_MAX_LENGTH,
} from "../../theme/reader/customTheme";
import { sameValue } from "../settings/syncModel";

// Theme Builder themes across devices — the pure half.
//
// The saved themes (`savedCustomThemes`) are written by the Theme Builder and
// know nothing about sync. This module turns "the list changed" into the
// operations the server understands, builds the bulk-sync payload, and folds a
// server answer back into a list — without React, Redux or the network, so
// every rule has a unit test.
//
// The same model as the settings, per theme: the phone keeps its themes and
// the account keeps its copy. A theme carries a clock only once THIS device
// has changed it, and only clocked themes and this device's deletions go up,
// so a phone that merely holds a theme never overwrites another device's edit
// of it, and themes left on the phone by an account that signed out are never
// sent into the next one (their clocks leave with that account).
//
// Clocks live in the `customThemesSync` slice:
//   clocks      { [id]: ms }  when this device last changed the theme
//   tombstones  { [id]: ms }  themes this device deleted, not yet confirmed
//   base        { [id]: ms }  the server clock last seen per theme — sent as
//                             `baseUpdatedAt` so a write over a version this
//                             device has not seen is refused
//   lastSyncedAt  the server watermark from the last sync
//   rejected    [id]           themes the account had no room for — sent
//                             again when this device deletes one and makes room
//
// A theme's picture is two fields that travel differently: the account's
// copy (`backgroundImageId`) syncs inside the definition; the file on this
// phone (`backgroundImage`) never leaves it.

export const emptyCustomThemesSync = () => ({
  clocks: {},
  tombstones: {},
  base: {},
  lastSyncedAt: 0,
  rejected: [],
});

/** The most themes an account holds (khalis-users-api, MAX_CUSTOM_THEMES). */
export const ACCOUNT_THEME_LIMIT = 100;

/** The part of a theme the account stores: its name, and how it looks. */
export const toWire = (theme) => {
  const { id, name, backgroundImage, ...definition } = theme;
  return { name, definition };
};

/** A server row as a theme on this device — no local picture file yet. */
export const fromWire = (row) =>
  sanitizeCustomTheme({ ...(row?.definition || {}), id: row?.id, name: row?.name });

const sameWire = (a, b) => sameValue(toWire(a), toWire(b));

/**
 * What changed between two lists, as server operations. A theme whose only
 * change is its local picture file (a download landing) is not a change.
 * @returns {{ upserts: object[], deletes: string[] }}
 */
export const diffThemes = (prevList, nextList) => {
  const prev = new Map((prevList || []).map((t) => [t.id, t]));
  const next = new Map((nextList || []).map((t) => [t.id, t]));
  const upserts = [];
  const deletes = [];
  next.forEach((theme, id) => {
    const before = prev.get(id);
    if (!before || !sameWire(before, theme)) upserts.push(theme);
  });
  prev.forEach((_, id) => {
    if (!next.has(id)) deletes.push(id);
  });
  return { upserts, deletes };
};

/**
 * The bulk-sync body: every theme THIS device has changed, with the clock it
 * changed it at, and every deletion not yet confirmed. A theme the device has
 * not touched is left out, so it can never overwrite another device's edit.
 */
export const buildSyncPayload = ({ themes, meta }) => {
  const byId = new Map((themes || []).map((t) => [t.id, t]));
  const out = [];
  // Deletions first: the server takes the body in order, so the room a
  // deletion makes is there for a new theme later in the same body.
  Object.entries(meta.tombstones || {}).forEach(([id, deletedAt]) => {
    // The name and look of a deleted theme do not matter; the server keeps
    // its own copy under the tombstone.
    out.push({
      id,
      name: "-",
      definition: {},
      updatedAt: meta.clocks?.[id] ?? deletedAt,
      deletedAt,
    });
  });
  Object.entries(meta.clocks || {}).forEach(([id, clock]) => {
    const theme = byId.get(id);
    if (theme && !meta.tombstones?.[id]) out.push({ id, ...toWire(theme), updatedAt: clock });
  });
  return { themes: out, lastSyncedAt: meta.lastSyncedAt || 0 };
};

/**
 * Themes the account had no room for that fit now this device has made room:
 * as many as the account can take, counting the themes this device knows are
 * on it. The server still decides — one it turns away again is remembered
 * again.
 */
export const themesToResend = ({ themes, meta }) => {
  const rejected = meta?.rejected || [];
  if (!rejected.length) return [];
  const list = themes || [];
  const onDevice = new Set(list.map((t) => t.id));
  const onAccount = list.filter((t) => meta.base?.[t.id]).length;
  const room = Math.max(0, ACCOUNT_THEME_LIMIT - onAccount);
  return rejected.filter((id) => onDevice.has(id)).slice(0, room);
};

/**
 * A change this device has not sent yet, when the account answers with its
 * own clock for the theme: that change was made on top of the version the
 * account holds, so it must order after the account's clock. The device's
 * clock can be behind it — the change was made while an earlier one was on
 * the wire, or the phone's clock runs slow — and the server, keeping the
 * later clock, would then throw the change away.
 */
export const pastServerClock = (clock, serverClock) =>
  typeof serverClock === "number" ? Math.max(clock, serverClock + 1) : clock;

/** Two names a person would read as the same: spacing and letter case aside. */
const nameKey = (name) =>
  String(name ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/** A photo the user picked, as opposed to a curated preset. */
const hasOwnPhoto = (theme) =>
  Boolean(theme?.backgroundImageId || (theme?.backgroundImage && !theme.backgroundPresetId));

/**
 * Two themes that are the same theme in every way a person can tell: one name,
 * one look, and no photo of the user's own — two photos can differ however
 * alike the rest is. The local file name of a preset is this phone's business.
 */
const sameTheme = (a, b) =>
  nameKey(a.name) === nameKey(b.name) &&
  !hasOwnPhoto(a) &&
  !hasOwnPhoto(b) &&
  sameThemeDefinition({ ...a, backgroundImage: null }, { ...b, backgroundImage: null });

/**
 * `name` with the first free number after it — "Rose (2)", then "Rose (3)" —
 * shortened to fit the name limit. `taken` holds the names in use (nameKey).
 * Shortened a whole character at a time, so an emoji is never cut in half.
 */
export const uniqueThemeName = (name, taken) => {
  for (let n = 2; ; n += 1) {
    const suffix = ` (${n})`;
    const chars = Array.from(name);
    while (chars.length && chars.join("").length + suffix.length > THEME_NAME_MAX_LENGTH) {
      chars.pop();
    }
    const candidate = `${chars.join("").trimEnd()}${suffix}`;
    if (!taken.has(nameKey(candidate))) return candidate;
  }
};

/**
 * The themes made on this phone while signed out, ready to join the account
 * being signed into — run once, before they first go up to it, with the
 * account's own themes (`accountThemes`) in hand.
 *
 * A theme made signed out is one this device holds a clock for: a sign-out
 * takes every account theme off the phone along with the clocks, so whatever
 * is clocked when an account is first synced was made, or edited, since.
 *
 *  • the same theme as one the account holds (sameTheme) is dropped, and the
 *    account's copy takes its place — two identical themes would be clutter;
 *  • one named like an account theme but different is kept under the next
 *    free name, "Rose (2)", so both can be told apart and neither is lost;
 *  • a deletion made signed out is of a theme the account never had, and is
 *    not sent.
 *
 * A theme whose id the account already holds is that same theme, not a
 * stranger with its name — an install upgraded from before theme sync, whose
 * applied theme reached the account through another device. It is left to
 * the usual per-theme merge, which its upgrade clock always loses.
 *
 * Returns the new list and meta, and `wear`: for a dropped theme, the
 * account's copy that took its place (by the dropped id), so the app can keep
 * wearing what it was wearing.
 */
export const adoptSignedOutThemes = ({ themes, meta, accountThemes }) => {
  const account = (accountThemes || []).filter((t) => t?.id && t.name);
  const accountIds = new Set(account.map((t) => t.id));
  const local = themes || [];
  const taken = new Set([...account, ...local].map((t) => nameKey(t.name)));
  const clocks = {};
  const wear = {};
  const next = [];
  const keep = (theme) => {
    if (!next.some((t) => t.id === theme.id)) next.push(theme);
  };
  local.forEach((theme) => {
    const clock = meta.clocks?.[theme.id];
    if (!clock || accountIds.has(theme.id)) {
      if (clock) clocks[theme.id] = clock;
      keep(theme);
      return;
    }
    const twin = account.find((a) => sameTheme(a, theme));
    if (twin) {
      // This phone's file for the preset both show, until the account's copy
      // is joined with it on the way in.
      const standIn =
        twin.backgroundPresetId && twin.backgroundPresetId === theme.backgroundPresetId
          ? { ...twin, backgroundImage: theme.backgroundImage }
          : twin;
      wear[theme.id] = standIn;
      keep(standIn);
      return;
    }
    const renamed = account.some((a) => nameKey(a.name) === nameKey(theme.name))
      ? { ...theme, name: uniqueThemeName(theme.name, taken) }
      : theme;
    taken.add(nameKey(renamed.name));
    clocks[theme.id] = clock;
    keep(renamed);
  });
  return {
    themes: next,
    meta: { ...meta, clocks, tombstones: {}, rejected: [] },
    wear,
  };
};

/**
 * The themes whose latest change on this device has not reached the account:
 * a change still waiting to go up, a theme the account had no room for, a
 * photo it has not got yet, or a deletion not yet confirmed. What a sign-out
 * now would lose for good — the themes leave the phone, and the account
 * still holds the older version, or the deleted theme. Before the first sync
 * with the account a deletion is of a theme it never had, and loses nothing.
 */
export const unsentThemeIds = ({ themes, meta }) => {
  const rejected = new Set(meta?.rejected || []);
  const changed = (themes || [])
    .filter((t) => meta?.clocks?.[t.id] || rejected.has(t.id) || needsImageUpload(t))
    .map((t) => t.id);
  const deleted = meta?.lastSyncedAt ? Object.keys(meta.tombstones || {}) : [];
  return [...new Set([...changed, ...deleted])];
};

/** What a bulk-sync body carried, per theme: the clock or deletion sent. */
export const sentMarks = (payload) => {
  const marks = {};
  (payload?.themes || []).forEach((t) => {
    marks[t.id] = { updatedAt: t.updatedAt, deletedAt: t.deletedAt ?? null };
  });
  return marks;
};

/**
 * Fold a sync answer into this device's list. `sent` is what the request
 * carried (sentMarks): a change made while it was on the wire is not in the
 * answer, so it keeps its local copy and its clock and goes up next time.
 *
 *  • a theme the account holds replaces this device's copy (the server has
 *    already merged this device's changes into it), keeping its place in the
 *    list; one this device has not got is added at the end;
 *  • a theme the account deleted is removed;
 *  • a theme only on this device stays: made here before signing in and not
 *    yet sent, or one the account had no room for (`rejectedThemeIds`) —
 *    which also stops being sent;
 *  • a theme this device had seen on the account (it has a base) that the
 *    account no longer mentions at all is gone — its tombstone outlived the
 *    server's retention window.
 *
 * Returns the new list, the ids removed, and the new sync meta. Every clock
 * the request carried is spent: the account's copy now IS this device's copy.
 */
export const applySyncResult = (result, { themes, meta, sent = {} }) => {
  const local = themes || [];
  const updatedAt = new Map((result?.themes || []).map((row) => [row.id, row.updatedAt]));
  const clocks = {};
  Object.entries(meta.clocks || {}).forEach(([id, clock]) => {
    if (sent[id]?.updatedAt !== clock) clocks[id] = pastServerClock(clock, updatedAt.get(id));
  });
  const serverThemes = (result?.themes || []).map(fromWire).filter((t) => t?.id && t.name);
  const serverById = new Map(serverThemes.map((t) => [t.id, t]));
  const deleted = new Set(result?.deletedThemeIds || []);
  const rejected = new Set(result?.rejectedThemeIds || []);

  const next = [];
  const removedIds = [];
  local.forEach((theme) => {
    const fromServer = serverById.get(theme.id);
    serverById.delete(theme.id);
    if (clocks[theme.id]) {
      // Edited after the request left: this device's copy is the newer one.
      next.push(theme);
    } else if (fromServer) {
      next.push(fromServer);
    } else if (deleted.has(theme.id) || (meta.base?.[theme.id] && !rejected.has(theme.id))) {
      removedIds.push(theme.id);
    } else {
      next.push(theme);
    }
  });
  serverById.forEach((theme, id) => {
    // Not brought back when this device deleted it after the request left.
    if (!meta.tombstones?.[id] || sent[id]?.deletedAt === meta.tombstones[id]) next.push(theme);
  });

  const base = {};
  updatedAt.forEach((clock, id) => {
    if (typeof clock === "number") base[id] = clock;
  });
  // A deletion the request carried is answered either way: the server took
  // it, or kept the theme because another device edited it afterwards.
  const tombstones = {};
  Object.entries(meta.tombstones || {}).forEach(([id, deletedAt]) => {
    if (sent[id]?.deletedAt !== deletedAt) {
      tombstones[id] = pastServerClock(deletedAt, updatedAt.get(id));
    }
  });
  // Turned away for want of room, this time or before, and still only on
  // this device: remembered, to go up when this device makes room.
  const kept = new Set(next.map((t) => t.id));
  const stillRejected = [...new Set([...(meta.rejected || []), ...rejected])].filter(
    (id) => kept.has(id) && !updatedAt.has(id)
  );

  return {
    themes: next,
    removedIds,
    meta: {
      clocks,
      tombstones,
      base,
      rejected: stillRejected,
      lastSyncedAt: Math.max(meta.lastSyncedAt || 0, Number(result?.syncedAt) || 0),
    },
  };
};

export { needsImageUpload };

/** The account pictures that themes on this device name but this phone lacks. */
export const imagesToDownload = (themes, hasFile) => {
  const ids = new Set();
  (themes || []).forEach((theme) => {
    if (theme?.backgroundImageId && !theme.backgroundPresetId && !hasFile(theme.backgroundImage)) {
      ids.add(theme.backgroundImageId);
    }
  });
  return [...ids];
};
