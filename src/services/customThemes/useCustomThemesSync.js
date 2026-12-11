import { useCallback, useEffect, useRef } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";
import { CUSTOM_THEME_ID } from "@theme/reader/customTheme";
import {
  discardThemeImage,
  reserveThemeImage,
  themeImageExists,
  themeImagePath,
} from "@theme/reader/customThemeImage";
import {
  applyTheme,
  clearSyncFeature,
  enqueueSyncOp,
  mergeCustomThemesSyncMeta,
  setCustomTheme,
} from "@common/actions";
import * as actionTypes from "@common/actions/actionTypes";
import {
  adoptSignedOutThemes,
  applySyncResult,
  buildSyncPayload,
  diffThemes,
  fromWire,
  imagesToDownload,
  needsImageUpload,
  pastServerClock,
  sentMarks,
  themesToResend,
  toWire,
} from "@common/customThemes/syncModel";
import { sameValue } from "@common/settings/syncModel";
import { accountDataGeneration, isClearingAccountData } from "@common/sync/accountBoundary";
import { constant, logMessage, showErrorToast, STRINGS } from "@common";
import {
  deleteCustomTheme,
  downloadThemeImage,
  putCustomTheme,
  syncCustomThemes,
  uploadThemeImage,
} from "../customThemesApi";
import { isTransientStatus } from "../khalisRequest";
import {
  OUTCOME_CONFLICT,
  OUTCOME_DONE,
  OUTCOME_FATAL,
  OUTCOME_RETRY,
  registerSyncFeature,
} from "../sync/syncRegistry";

export const FEATURE = "customThemes";
const KIND_UPSERT = "upsert";
const KIND_DELETE = "delete";

// What the account said about a photo, as far as this phone is concerned.
const PHOTO_UPLOADED = "uploaded";
const PHOTO_REFUSED = "refused";
const PHOTO_LATER = "later";

const REFUSED_CODES = new Set(["image_refused", "image_invalid"]);

// The photo ids a theme on this device names but has no file for — the ones
// worth fetching. A string, so the selector result compares by value.
const missingPhotosKey = (state) =>
  [...(state.savedCustomThemes || []), state.customThemeConfig]
    .filter((t) => t?.backgroundImageId && !t.backgroundPresetId && !t.backgroundImage)
    .map((t) => t.backgroundImageId)
    .sort()
    .join(",");

/**
 * Keeps this device's Theme Builder themes — and their background photos — in
 * step with the account, and with every other device signed into it.
 *
 * ── How a change leaves the phone ─────────────────────────────────────────
 * The saved themes are written by the Theme Builder, which knows nothing
 * about sync. So this watches the store: every change to the list is diffed
 * and becomes outbox operations — `upsert` or `delete` per theme — carrying
 * the server clock this device last saw. The outbox sends them in order and
 * retries them; a 409 means another device changed the same theme first, and
 * the answer is a bulk sync.
 *
 * A theme with a photo the account has not got yet uploads it first. The
 * account answers with the photo's id, which goes into the theme, so the
 * other devices can fetch it. A photo moderation refuses comes off the theme
 * everywhere, and the user is told. A photo that cannot go up right now
 * (offline, the account's photo limits, the service not set up) stays on
 * this phone and is tried again at the next sync; the theme itself syncs
 * without it meanwhile.
 *
 * ── How the account's changes arrive ──────────────────────────────────────
 * A bulk sync (`POST /custom-themes/sync`), run with the dashboard's own sync
 * at its moments (sign-in, foreground, connectivity returning, pull to
 * refresh) and after any conflict. Applying the answer dispatches into the
 * slice this hook watches, so the watcher is off for the duration. Photos the
 * answer names that this phone does not have are then downloaded.
 *
 * ── Signing out, and signing in ───────────────────────────────────────────
 * The themes leave the phone with the account, clocks, queue and photos too
 * (USER_DATA_SLICES, accountScope.purgeLocalUserData), so nothing of one
 * account is ever shown to, or sent into, the next. The wipe itself is not an
 * edit (accountBoundary).
 *
 * Themes made while signed out go up to the account signed into next. The
 * first sync with an account reads it before sending anything, so they can
 * be fitted in beside its own first: one identical to an account theme gives
 * way to it, and one that only shares a name is renamed "Rose (2)"
 * (adoptSignedOutThemes). Until that first sync, a queued change waits for it.
 */
const useCustomThemesSync = () => {
  const store = useStore();
  const dispatch = useDispatch();
  const signedIn = useSelector((state) => state.auth?.status === "signedIn");
  const missingPhotos = useSelector(missingPhotosKey);

  const applyingRef = useRef(false);
  const signedInRef = useRef(signedIn);
  signedInRef.current = signedIn;
  const reconcilingRef = useRef(null);
  const downloadingRef = useRef(null);
  // Photo ids the account said it does not hold, this session: not retried.
  const unavailablePhotosRef = useRef(new Set());
  // Each kind of "not now" is said once a session, not on every sync.
  const toldRef = useRef(new Set());

  const tellOnce = useCallback((key, message) => {
    if (toldRef.current.has(key)) return;
    toldRef.current.add(key);
    showErrorToast(message);
  }, []);

  // ── Photos: this phone → the account ──────────────────────────────────
  const uploadPhoto = useCallback(
    async (file) => {
      const res = await uploadThemeImage(themeImagePath(file));
      if (res.ok && res.data?.id) {
        dispatch({
          type: actionTypes.THEME_IMAGE_UPLOADED,
          payload: { backgroundImage: file, backgroundImageId: res.data.id },
        });
        return PHOTO_UPLOADED;
      }
      const code = res.data?.code;
      if (REFUSED_CODES.has(code) || res.status === 413) {
        dispatch({ type: actionTypes.THEME_IMAGE_REFUSED, payload: { backgroundImage: file } });
        showErrorToast(
          code === "image_refused" ? STRINGS.theme_photo_refused : STRINGS.image_import_failed
        );
        return PHOTO_REFUSED;
      }
      if (code === "image_quota") tellOnce(code, STRINGS.theme_photo_limit);
      logMessage(`customThemesSync: photo upload deferred (${code ?? res.status})`);
      return PHOTO_LATER;
    },
    [dispatch, tellOnce]
  );

  // Every photo on a theme that the account has not got, one at a time.
  const uploadPendingPhotos = useCallback(async () => {
    const { savedCustomThemes, refusedThemeImages } = store.getState();
    const refused = new Set(refusedThemeImages || []);
    const files = new Set(
      (savedCustomThemes || [])
        .filter(needsImageUpload)
        .map((t) => t.backgroundImage)
        .filter((file) => !refused.has(file))
    );
    // eslint-disable-next-line no-restricted-syntax
    for (const file of files) {
      // eslint-disable-next-line no-await-in-loop
      if ((await uploadPhoto(file)) === PHOTO_LATER) break;
    }
  }, [store, uploadPhoto]);

  // ── Photos: the account → this phone ──────────────────────────────────
  const downloadMissingPhotos = useCallback(() => {
    if (downloadingRef.current) return downloadingRef.current;
    downloadingRef.current = (async () => {
      const generation = accountDataGeneration();
      const state = store.getState();
      const themes = [...(state.savedCustomThemes || []), state.customThemeConfig].filter(Boolean);
      const present = new Set();
      await Promise.all(
        themes.map(async (t) => {
          if (t.backgroundImage && (await themeImageExists(t.backgroundImage))) {
            present.add(t.backgroundImage);
          }
        })
      );
      const ids = imagesToDownload(themes, (name) => present.has(name)).filter(
        (id) => !unavailablePhotosRef.current.has(id)
      );
      // eslint-disable-next-line no-restricted-syntax
      for (const id of ids) {
        // eslint-disable-next-line no-await-in-loop
        const { name, path } = await reserveThemeImage();
        // eslint-disable-next-line no-await-in-loop
        const status = await downloadThemeImage(id, path);
        if (accountDataGeneration() !== generation) {
          // The account signed out while the photo was on its way: its
          // themes have gone, and so does the file.
          // eslint-disable-next-line no-await-in-loop
          await discardThemeImage(name);
          break;
        }
        if (status === 200) {
          dispatch({
            type: actionTypes.THEME_IMAGE_DOWNLOADED,
            payload: { backgroundImageId: id, backgroundImage: name },
          });
        } else {
          // eslint-disable-next-line no-await-in-loop
          await discardThemeImage(name);
          // Gone from the account (its theme still names it), or never this
          // account's: the theme shows its colour, and this is not retried.
          if (status === 404 || status === 403) unavailablePhotosRef.current.add(id);
          if (status === 0 || isTransientStatus(status)) break;
        }
      }
    })().finally(() => {
      downloadingRef.current = null;
    });
    return downloadingRef.current;
  }, [store, dispatch]);

  // ── The account → this device ─────────────────────────────────────────
  const applyResult = useCallback(
    (result, sent) => {
      const state = store.getState();
      const applied = applySyncResult(result, {
        themes: state.savedCustomThemes || [],
        meta: state.customThemesSync,
        sent,
      });
      const wasWearing =
        state.theme === CUSTOM_THEME_ID ? state.customThemeConfig?.id ?? null : null;
      applyingRef.current = true;
      try {
        if (!sameValue(applied.themes, state.savedCustomThemes || [])) {
          dispatch({
            type: actionTypes.REPLACE_SAVED_CUSTOM_THEMES,
            payload: { themes: applied.themes, removedIds: applied.removedIds },
          });
        }
        dispatch(mergeCustomThemesSyncMeta({ replace: applied.meta }));
      } finally {
        applyingRef.current = false;
      }
      // Another device deleted the theme this one is wearing: back to the
      // default theme, as a delete made here does (deleteCustomTheme).
      if (wasWearing && applied.removedIds.includes(wasWearing)) {
        dispatch(applyTheme(constant.Default));
      }
      // Changes made while the request was out are still waiting: queue them,
      // so they do not wait for the next sync moment.
      Object.keys(applied.meta.clocks).forEach((id) => {
        dispatch(enqueueSyncOp({ feature: FEATURE, kind: KIND_UPSERT, key: id }));
      });
      Object.keys(applied.meta.tombstones).forEach((id) => {
        dispatch(enqueueSyncOp({ feature: FEATURE, kind: KIND_DELETE, key: id }));
      });
    },
    [store, dispatch]
  );

  // ── Themes made signed out, meeting the account ───────────────────────
  // The account's themes, read with nothing sent, so the ones made on this
  // phone while signed out are fitted in beside them before any goes up.
  const joinAccount = useCallback(async () => {
    const generation = accountDataGeneration();
    const res = await syncCustomThemes({ themes: [], lastSyncedAt: 0 });
    if (!res.ok) {
      logMessage(`customThemesSync: reading the account failed (${res.error ?? res.status})`);
      return false;
    }
    if (accountDataGeneration() !== generation) return false;
    const state = store.getState();
    const adopted = adoptSignedOutThemes({
      themes: state.savedCustomThemes || [],
      meta: state.customThemesSync,
      accountThemes: (res.data?.themes || []).map(fromWire),
    });
    const wearing = state.theme === CUSTOM_THEME_ID ? state.customThemeConfig?.id : null;
    applyingRef.current = true;
    try {
      // The theme the app is wearing gave way to the account's copy of it:
      // the app wears that copy — a change of the applied theme, which the
      // settings sync sends as one.
      if (wearing && adopted.wear[wearing]) dispatch(setCustomTheme(adopted.wear[wearing]));
      dispatch({
        type: actionTypes.REPLACE_SAVED_CUSTOM_THEMES,
        payload: { themes: adopted.themes, removedIds: Object.keys(adopted.wear) },
      });
      dispatch(mergeCustomThemesSyncMeta({ replace: adopted.meta }));
    } finally {
      applyingRef.current = false;
    }
    return true;
  }, [store, dispatch]);

  // ── Bulk sync ─────────────────────────────────────────────────────────
  const reconcile = useCallback(async () => {
    if (!signedInRef.current) return false;
    if (reconcilingRef.current) return reconcilingRef.current;
    reconcilingRef.current = (async () => {
      const generation = accountDataGeneration();
      await uploadPendingPhotos();
      // Never synced with this account on this device (a sign-out resets
      // the watermark): read it before sending anything.
      if (!store.getState().customThemesSync.lastSyncedAt && !(await joinAccount())) {
        return false;
      }
      const state = store.getState();
      const body = buildSyncPayload({
        themes: state.savedCustomThemes || [],
        meta: state.customThemesSync,
      });
      const res = await syncCustomThemes(body);
      if (!res.ok) {
        logMessage(`customThemesSync: bulk sync failed (${res.error ?? res.status})`);
        return false;
      }
      // Signed out while the answer was on its way: it is the account's,
      // and the account's themes have left the phone.
      if (accountDataGeneration() !== generation) return false;
      // Everything queued is carried by the bulk payload, or re-queued below.
      dispatch(clearSyncFeature(FEATURE));
      applyResult(res.data, sentMarks(body));
      downloadMissingPhotos();
      return true;
    })().finally(() => {
      reconcilingRef.current = null;
    });
    return reconcilingRef.current;
  }, [store, dispatch, applyResult, uploadPendingPhotos, downloadMissingPhotos, joinAccount]);

  // ── One outbox op ─────────────────────────────────────────────────────
  const drain = useCallback(
    async (op) => {
      const outcomeFor = (res) => {
        if (res.ok) return OUTCOME_DONE;
        if (res.status === 409 || res.status === 404) return OUTCOME_CONFLICT;
        if (res.status === 401 || isTransientStatus(res.status)) return OUTCOME_RETRY;
        return OUTCOME_FATAL;
      };
      // Not synced with this account yet: the change goes up with the first
      // bulk sync, after the themes made signed out have met the account's.
      if (!store.getState().customThemesSync.lastSyncedAt) return OUTCOME_CONFLICT;
      // An answer landing after a sign-out is for an outbox that is gone.
      const generation = accountDataGeneration();
      const signedOutSince = () => accountDataGeneration() !== generation;
      if (op.kind === KIND_DELETE) {
        const res = await deleteCustomTheme(op.key);
        if (signedOutSince()) return OUTCOME_DONE;
        if (res.ok || res.status === 404) {
          dispatch(
            mergeCustomThemesSyncMeta({ removeTombstones: [op.key], removeClocks: [op.key] })
          );
          return OUTCOME_DONE;
        }
        return outcomeFor(res);
      }
      if (op.kind !== KIND_UPSERT) return OUTCOME_FATAL;

      const find = () => (store.getState().savedCustomThemes || []).find((t) => t.id === op.key);
      if (!find()) return OUTCOME_DONE; // deleted since; its delete op follows
      if (needsImageUpload(find())) await uploadPhoto(find().backgroundImage);
      const theme = find();
      if (!theme) return OUTCOME_DONE;
      // Read at SEND time: the freshest theme, and the base clock as it is now.
      const { base, clocks } = store.getState().customThemesSync;
      const clock = clocks[op.key];
      const res = await putCustomTheme(op.key, {
        ...toWire(theme),
        baseUpdatedAt: base[op.key] || undefined,
      });
      if (signedOutSince()) return OUTCOME_DONE;
      if (res.ok) {
        const now = store.getState().customThemesSync;
        const stillSame = now.clocks[op.key] === clock;
        const serverClock = res.data?.updatedAt;
        // A change made while this was on the wire keeps its clock, moved
        // past the account's — it was made on top of what was just sent.
        const later = (marks) =>
          !stillSame && marks[op.key]
            ? { [op.key]: pastServerClock(marks[op.key], serverClock) }
            : {};
        dispatch(
          mergeCustomThemesSyncMeta({
            base: serverClock ? { [op.key]: serverClock } : {},
            clocks: later(now.clocks),
            tombstones: later(now.tombstones),
            removeClocks: stillSame ? [op.key] : [],
          })
        );
      }
      return outcomeFor(res);
    },
    [store, dispatch, uploadPhoto]
  );

  useEffect(() => registerSyncFeature(FEATURE, { drain, reconcile }), [drain, reconcile]);

  // ── This device → the outbox ──────────────────────────────────────────
  useEffect(() => {
    let previous = store.getState().savedCustomThemes || [];
    return store.subscribe(() => {
      const next = store.getState().savedCustomThemes || [];
      if (next === previous) return;
      const before = previous;
      previous = next;
      // Neither the account's own copy arriving nor this device dropping an
      // account's data on sign-out is the user editing.
      if (applyingRef.current || isClearingAccountData()) return;
      const { upserts, deletes } = diffThemes(before, next);
      if (!upserts.length && !deletes.length) return;
      // Strictly after the theme's last clock, even within one millisecond:
      // a clock is how a sync answer tells an edit it carried from one made
      // while it was on the wire. And after the account's clock for the
      // version this edit was made on, even when the phone's clock runs slow.
      const meta = store.getState().customThemesSync;
      const { clocks: previousClocks, base } = meta;
      const stamp = (id) =>
        pastServerClock(Math.max(Date.now(), (previousClocks[id] || 0) + 1), base[id]);
      // A deletion makes room: themes the account turned away for want of it
      // go up again, behind the deletion, as many as now fit.
      const resend = deletes.length ? themesToResend({ themes: next, meta }) : [];
      const clocks = {};
      const tombstones = {};
      [...upserts.map((t) => t.id), ...resend].forEach((id) => {
        clocks[id] = stamp(id);
      });
      deletes.forEach((id) => {
        clocks[id] = stamp(id);
        tombstones[id] = clocks[id];
      });
      dispatch(
        mergeCustomThemesSyncMeta({
          clocks,
          tombstones,
          removeTombstones: upserts.map((t) => t.id),
          ...(resend.length && {
            rejected: (meta.rejected || []).filter((id) => !resend.includes(id)),
          }),
        })
      );
      upserts.forEach((t) => {
        dispatch(enqueueSyncOp({ feature: FEATURE, kind: KIND_UPSERT, key: t.id }));
      });
      deletes.forEach((id) => {
        dispatch(enqueueSyncOp({ feature: FEATURE, kind: KIND_DELETE, key: id }));
      });
      resend.forEach((id) => {
        dispatch(enqueueSyncOp({ feature: FEATURE, kind: KIND_UPSERT, key: id }));
      });
    });
  }, [store, dispatch]);

  // A theme naming a photo this phone has not got — arrived with the applied
  // theme from settings sync, or in a theme sync — is fetched at once.
  useEffect(() => {
    if (signedIn && missingPhotos) downloadMissingPhotos();
  }, [signedIn, missingPhotos, downloadMissingPhotos]);
};

export default useCustomThemesSync;
