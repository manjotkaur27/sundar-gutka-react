import { useEffect } from "react";
import RNFS from "react-native-fs";
import { useSelector, useStore } from "react-redux";
import { themeImageDir, themeImageExists, themeImagePath } from "@theme/reader/customThemeImage";
import { planPresetFiles, presetsInUse } from "@theme/reader/themePresets";
import * as actionTypes from "@common/actions/actionTypes";
import { logMessage } from "@common";
import { downloadPresetImage, fetchThemePresets } from "../themePresetsApi";

// Keeps this phone's copy of the curated background pictures in step with the
// server's catalog — the presets counterpart of the downloaded-audio
// reconcile:
//
//   • a preset in use that the catalog no longer lists was withdrawn: its file
//     is deleted and the themes using it show their colour (they keep the
//     preset's id, so it comes back if the preset is turned on again);
//   • a preset whose version moved had its picture replaced: the new file is
//     fetched under a new name and the old one deleted;
//   • a preset just chosen (or arriving on a synced theme or setting) that this
//     phone has no file for is fetched.
//
// Only a catalog fetched successfully can withdraw anything: offline, a
// timeout or a server error mean "nothing is known", never "nothing exists".

/** The catalog is re-read at most this often in the background... */
export const BACKGROUND_REFRESH_MS = 24 * 60 * 60 * 1000;
/** ...and at most this often when a picker opens and asks for it, or a
 *  preset arrives that the stored catalog does not list. */
export const PICKER_REFRESH_MS = 5 * 60 * 1000;

let refreshing = null;
let reconciling = null;
// Presets being tried in the builder, not yet on any theme: kept until it
// closes (releaseTriedPresets), so no reconcile deletes a preview's file.
const tried = new Set();

export const releaseTriedPresets = () => tried.clear();

const inUseKey = (state) => presetsInUse(state).join(",");

/**
 * Brings the files of the presets in use in line with the stored catalog.
 * `also`: presets wanted though not yet in use — one being tried in the
 * builder. `withdraw` only after a fetch that just succeeded.
 */
export const reconcilePresetFiles = (store, { withdraw = false, also = [] } = {}) => {
  if (reconciling) return reconciling.then(() => reconcilePresetFiles(store, { withdraw, also }));
  also.forEach((id) => tried.add(id));
  reconciling = (async () => {
    const state = store.getState();
    const inUse = [...new Set([...presetsInUse(state), ...tried])];
    const files = { ...(state.presetFiles || {}) };
    // A file the phone lost (cleared storage) is fetched again.
    await Promise.all(
      inUse.map(async (id) => {
        if (files[id] && !(await themeImageExists(files[id]))) delete files[id];
      })
    );
    const plan = planPresetFiles({ inUse, catalog: state.themePresets?.list, files });

    // eslint-disable-next-line no-restricted-syntax
    for (const { id, file } of plan.download) {
      // eslint-disable-next-line no-await-in-loop
      await RNFS.mkdir(themeImageDir());
      // eslint-disable-next-line no-await-in-loop
      const status = await downloadPresetImage(id, themeImagePath(file));
      if (status === 200) {
        const old = store.getState().presetFiles?.[id];
        store.dispatch({ type: actionTypes.SET_PRESET_FILE, payload: { id, file } });
        // eslint-disable-next-line no-await-in-loop
        if (old && old !== file) await RNFS.unlink(themeImagePath(old)).catch(() => {});
      } else {
        // eslint-disable-next-line no-await-in-loop
        await RNFS.unlink(themeImagePath(file)).catch(() => {});
        logMessage(`themePresets: ${id} not fetched (${status})`);
        if (status === 0 || status >= 500) break;
      }
    }
    if (withdraw) {
      plan.withdraw.forEach((id) => {
        const old = store.getState().presetFiles?.[id];
        store.dispatch({ type: actionTypes.SET_PRESET_FILE, payload: { id, file: null } });
        if (old) RNFS.unlink(themeImagePath(old)).catch(() => {});
      });
    }
    // A preset nothing uses any more (a theme moved to another picture, a
    // try in the builder that was not kept): its file goes.
    const stillUsed = new Set(inUse);
    Object.entries(store.getState().presetFiles || {}).forEach(([id, old]) => {
      if (stillUsed.has(id)) return;
      store.dispatch({ type: actionTypes.SET_PRESET_FILE, payload: { id, file: null } });
      RNFS.unlink(themeImagePath(old)).catch(() => {});
    });
    // A theme that arrived after its preset's file did (a sync, say) is given
    // the file.
    const after = store.getState();
    const themes = [...(after.savedCustomThemes || []), after.customThemeConfig];
    inUse.forEach((id) => {
      const file = after.presetFiles?.[id];
      const lacking = themes.some(
        (t) => t?.backgroundPresetId === id && t.backgroundImage !== (file ?? null)
      );
      if (file && lacking) {
        store.dispatch({ type: actionTypes.SET_PRESET_FILE, payload: { id, file } });
      }
    });
  })().finally(() => {
    reconciling = null;
  });
  return reconciling;
};

/**
 * Fetches the catalog when it is older than `minIntervalMs`, then reconciles.
 * One at a time across the whole app.
 */
export const refreshThemePresets = (store, { minIntervalMs = BACKGROUND_REFRESH_MS } = {}) => {
  const fetchedAt = store.getState().themePresets?.fetchedAt ?? 0;
  if (Date.now() - fetchedAt < minIntervalMs) return reconcilePresetFiles(store);
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const res = await fetchThemePresets();
    if (!res.ok || !Array.isArray(res.data?.presets)) {
      logMessage(`themePresets: catalog not fetched (${res.error ?? res.status})`);
      await reconcilePresetFiles(store);
      return false;
    }
    store.dispatch({
      type: actionTypes.SET_THEME_PRESETS,
      value: { list: res.data.presets, fetchedAt: Date.now() },
    });
    await reconcilePresetFiles(store, { withdraw: true });
    return true;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
};

/** Test seam. */
export const resetThemePresetsState = () => {
  refreshing = null;
  reconciling = null;
  tried.clear();
};

/**
 * App-lifetime: refreshes the catalog in the background (daily), and fetches
 * the file for any preset that comes into use — chosen here, or arriving on a
 * synced theme or setting.
 */
const useThemePresets = () => {
  const store = useStore();
  const inUse = useSelector(inUseKey);

  useEffect(() => {
    refreshThemePresets(store);
  }, [store]);

  useEffect(() => {
    if (!inUse) return;
    // A preset added to the catalog since this phone last read it, arriving
    // on a synced theme or setting, has no version here to fetch a file by:
    // the catalog is read again first.
    const listed = new Set((store.getState().themePresets?.list || []).map((p) => p.id));
    if (inUse.split(",").some((id) => !listed.has(id))) {
      refreshThemePresets(store, { minIntervalMs: PICKER_REFRESH_MS });
    } else {
      reconcilePresetFiles(store);
    }
  }, [store, inUse]);
};

/** For a picker: the catalog as fresh as a deliberate look deserves. */
export const usePresetPickerRefresh = () => {
  const store = useStore();
  useEffect(() => {
    refreshThemePresets(store, { minIntervalMs: PICKER_REFRESH_MS });
  }, [store]);
};

export default useThemePresets;
