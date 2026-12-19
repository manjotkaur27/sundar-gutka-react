import { useCallback, useEffect, useRef } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";
import {
  clearSyncFeature,
  enqueueSyncOp,
  mergeTukBookmarksSyncMeta,
  setTukBookmarks,
} from "@common/actions";
import { applySyncResult, buildSyncPayload, diffTuks } from "@common/tukBookmarks/syncModel";
import { logMessage } from "@common";
import { isTransientStatus } from "../khalisRequest";
import {
  OUTCOME_CONFLICT,
  OUTCOME_DONE,
  OUTCOME_FATAL,
  OUTCOME_RETRY,
  registerSyncFeature,
} from "../sync/syncRegistry";
import { deleteTukBookmark, putTukBookmark, syncTukBookmarks } from "../tukBookmarksApi";

export const FEATURE = "tukBookmarks";

const KIND_UPSERT = "upsert";
const KIND_DELETE = "delete";

const outcomeFor = (res) => {
  if (res.ok) return OUTCOME_DONE;
  if (res.status === 409 || res.status === 404) return OUTCOME_CONFLICT;
  if (res.status === 401 || isTransientStatus(res.status)) return OUTCOME_RETRY;
  return OUTCOME_FATAL;
};

/**
 * Keeps this device's saved Tuks in step with the account, and with every
 * other device signed into it — the same model as reminders.
 *
 * ── How a change leaves the phone ─────────────────────────────────────────
 * The Reader and the Bookmarks screen save and remove Tuks without knowing
 * about sync. So this watches the store: every change to the map is diffed
 * against the previous value and becomes outbox operations — `upsert` and
 * `delete` per verse, each stamped with the moment it was made. The outbox
 * sends them in order and retries them; a 409 means another device changed
 * the same Tuk first, and the answer is a bulk sync.
 *
 * ── How the account's changes arrive ──────────────────────────────────────
 * A bulk sync (`POST /tuk-bookmarks/sync`), run at the dashboard's sync
 * moments (see syncRegistry) and after any conflict. The device sends what
 * the account does not have yet; the server merges per verse and returns the
 * live set, the verses removed since the last sync, and a watermark. The
 * answer is folded into the map as it stands when it arrives, so a Tuk saved
 * or removed while the request was out keeps that change and stays queued.
 *
 * Applying a server answer dispatches into the slice this hook watches, so
 * the watcher is switched off for the duration — the account's own copy must
 * not be mistaken for the user saving.
 */
const useTukBookmarksSync = () => {
  const store = useStore();
  const dispatch = useDispatch();
  const signedIn = useSelector((state) => state.auth?.status === "signedIn");

  const applyingRef = useRef(false);
  const signedInRef = useRef(signedIn);
  signedInRef.current = signedIn;
  const reconcilingRef = useRef(null);

  const enqueue = useCallback(
    ({ verseId, kind, wire, at }) =>
      dispatch(enqueueSyncOp({ feature: FEATURE, kind, key: verseId, payload: { wire, at } })),
    [dispatch]
  );

  // ── Bulk sync ─────────────────────────────────────────────────────────
  const reconcile = useCallback(async () => {
    if (!signedInRef.current) return false;
    if (reconcilingRef.current) return reconcilingRef.current;
    reconcilingRef.current = (async () => {
      const sentState = store.getState();
      const body = buildSyncPayload({
        byBani: sentState.tukBookmarks,
        meta: sentState.tukBookmarksSync,
      });
      const res = await syncTukBookmarks(body);
      if (!res.ok) {
        logMessage(`tukBookmarksSync: bulk sync failed (${res.error ?? res.status})`);
        return false;
      }
      const state = store.getState();
      const applied = applySyncResult(res.data, {
        byBani: state.tukBookmarks,
        meta: state.tukBookmarksSync,
        sent: body.tukBookmarks,
      });
      applyingRef.current = true;
      try {
        // Everything queued is either carried by the bulk payload or still
        // pending below, where it is queued again.
        dispatch(clearSyncFeature(FEATURE));
        if (applied.changed) dispatch(setTukBookmarks(applied.byBani));
        dispatch(mergeTukBookmarksSyncMeta({ replace: applied.meta }));
        applied.pending.forEach(enqueue);
      } finally {
        applyingRef.current = false;
      }
      return true;
    })().finally(() => {
      reconcilingRef.current = null;
    });
    return reconcilingRef.current;
  }, [store, dispatch, enqueue]);

  // ── One outbox op ─────────────────────────────────────────────────────
  const drain = useCallback(
    async (op) => {
      const verseId = op.key;
      const { wire, at } = op.payload || {};
      if (!wire) return OUTCOME_FATAL;
      // The base clock is read NOW, not when the op was queued: an op sent
      // just before this one may have moved the server's clock.
      const meta = store.getState().tukBookmarksSync;
      if (op.kind === KIND_UPSERT) {
        const res = await putTukBookmark(verseId, { ...wire, baseUpdatedAt: meta.base[verseId] });
        if (res.ok && res.data?.updatedAt) {
          // A change made while this one was out keeps its own, newer clock.
          const unchanged = store.getState().tukBookmarksSync.clocks[verseId] === at;
          dispatch(
            mergeTukBookmarksSyncMeta({
              base: { [verseId]: res.data.updatedAt },
              ...(unchanged ? { clocks: { [verseId]: res.data.updatedAt } } : {}),
            })
          );
        }
        return outcomeFor(res);
      }
      if (op.kind === KIND_DELETE) {
        const res = await deleteTukBookmark(verseId);
        if (res.ok || res.status === 404) {
          const current = store.getState().tukBookmarksSync;
          if (current.tombstones[verseId]?.deletedAt === at) {
            dispatch(
              mergeTukBookmarksSyncMeta({
                removeTombstones: [verseId],
                removeClocks: [verseId],
              })
            );
          }
          return OUTCOME_DONE;
        }
        return outcomeFor(res);
      }
      return OUTCOME_FATAL;
    },
    [store, dispatch]
  );

  useEffect(() => registerSyncFeature(FEATURE, { drain, reconcile }), [drain, reconcile]);

  // ── This device → the outbox ──────────────────────────────────────────
  useEffect(() => {
    let previous = store.getState().tukBookmarks;
    let previousRecord = store.getState().tukBookmarksSync;
    return store.subscribe(() => {
      const { tukBookmarks: next, tukBookmarksSync: record } = store.getState();
      const recordReplaced = record !== previousRecord;
      previousRecord = record;
      if (next === previous) return;
      const before = previous;
      previous = next;
      // The map and its sync record changing in ONE dispatch is the person's
      // data being reset at an account switch (CLEAR_USER_DATA): the Tuks that
      // left belong to the outgoing account, and must not reach the incoming
      // one as removals. A save or a removal never touches the record.
      if (applyingRef.current || recordReplaced) return;

      const { upserts, deletes } = diffTuks(before, next);
      if (!upserts.length && !deletes.length) return;
      const now = Date.now();
      const clocks = {};
      const tombstones = {};
      upserts.forEach(({ verseId }) => {
        clocks[verseId] = now;
      });
      deletes.forEach(({ verseId, wire }) => {
        clocks[verseId] = now;
        tombstones[verseId] = { deletedAt: now, wire };
      });
      dispatch(
        mergeTukBookmarksSyncMeta({
          clocks,
          tombstones,
          // Saving a verse again ends its removal.
          removeTombstones: upserts.map(({ verseId }) => verseId),
        })
      );
      upserts.forEach(({ verseId, wire }) =>
        enqueue({ verseId, kind: KIND_UPSERT, wire, at: now })
      );
      deletes.forEach(({ verseId, wire }) =>
        enqueue({ verseId, kind: KIND_DELETE, wire, at: now })
      );
    });
  }, [store, dispatch, enqueue]);
};

export default useTukBookmarksSync;
