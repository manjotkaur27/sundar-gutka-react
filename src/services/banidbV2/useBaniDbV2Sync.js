import { useEffect } from "react";
import { AppState, InteractionManager } from "react-native";
import { useSelector } from "react-redux";
import constant from "../../common/constant";
import { useNetwork } from "../../common/context";
import { syncBaniDbV2English } from "./englishCache";

/**
 * Keeps the "BaniDB v2" English on disk current while that source is chosen:
 * once after launch has settled, again whenever the app returns to the
 * foreground or the device comes back online, and every
 * BANIDB_V2_CHECK_INTERVAL_MS while the app stays open. Each check is one small
 * manifest request (a bodiless 304 when nothing changed), and the cache skips
 * any check within BANIDB_V2_MIN_CHECK_GAP_MS of the last one. With the legacy
 * source chosen it does nothing, and the cached text is kept for a switch back.
 */
const useBaniDbV2Sync = () => {
  // eslint-disable-next-line no-underscore-dangle -- _persist is redux-persist's own key
  const rehydrated = useSelector((state) => Boolean(state._persist?.rehydrated));
  const isV2 = useSelector((state) => state.translationSource === constant.TRANSLATION_SOURCE_V2);
  const { isOnline } = useNetwork();
  const active = rehydrated && isV2 && isOnline;

  useEffect(() => {
    if (!active) return undefined;
    const task = InteractionManager.runAfterInteractions(() => {
      syncBaniDbV2English();
    });
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") syncBaniDbV2English();
    });
    const interval = setInterval(syncBaniDbV2English, constant.BANIDB_V2_CHECK_INTERVAL_MS);
    return () => {
      task.cancel();
      subscription.remove();
      clearInterval(interval);
    };
  }, [active]);
};

export default useBaniDbV2Sync;
