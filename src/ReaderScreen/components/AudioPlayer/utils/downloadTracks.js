import NetInfo from "@react-native-community/netinfo";
import { enqueueDownload, toggleDownloadWifiOnly } from "@common/actions";
import { STRINGS, showConfirm } from "@common";
import { getLocalTrackPath } from "./audioDownloader";

// The download side of one or more recordings, shared by the player's download
// button and the pothi's download-on-stream. A download is keyed by the file's
// place on the phone (`artist/file`), the key the download queue and the
// registry of finished downloads both use.

/**
 * The recordings to download, each with its download key, a recording only once
 * (a pothi can hold the same bani twice). `items` are
 * `{ track, baniTitle, baniNameUni, baniId }`.
 */
export const keyedDownloads = (items) => {
  const seen = new Set();
  return (items ?? []).reduce((list, item) => {
    if (!item?.track?.audioUrl) return list;
    const trackKey = getLocalTrackPath(item.track.audioUrl);
    if (seen.has(trackKey)) return list;
    seen.add(trackKey);
    list.push({ ...item, trackKey });
    return list;
  }, []);
};

/** Where one recording's download is: the queue's status, else done or not started. */
export const downloadStatusOf = (trackKey, downloadQueue, downloadRegistry) =>
  downloadQueue?.[trackKey]?.status ?? (downloadRegistry?.[trackKey] ? "completed" : "idle");

// What one button shows for several downloads: anything under way first, then
// anything that needs the user, then anything not downloaded. Done only when
// every one is. For a single download it is that download's own status.
const SHOWN_FIRST = [
  "downloading",
  "queued",
  "paused_retry",
  "paused_wifi_only",
  "paused_no_network",
  "failed",
  "idle",
];

export const combinedDownloadStatus = (statuses) =>
  SHOWN_FIRST.find((status) => statuses.includes(status)) ?? "completed";

/**
 * Puts the recordings in the download queue. With Wi-Fi only on and the phone
 * on mobile data, it asks first, once for all of them; saying yes turns Wi-Fi
 * only off, so later downloads do not ask again. `isCancelled` drops the
 * request when the screen that made it has gone while the network was checked.
 */
export const enqueueDownloads = async ({
  dispatch,
  items,
  downloadWifiOnly,
  onQueued = null,
  isCancelled = () => false,
}) => {
  if (!items?.length) return;
  const enqueue = () => {
    if (isCancelled()) return;
    items.forEach(({ trackKey, track, baniTitle, baniNameUni, baniId }) =>
      dispatch(
        enqueueDownload({
          trackKey,
          audioUrl: track.remoteUrl || track.audioUrl,
          displayName: track.displayName,
          baniTitle,
          baniNameUni: baniNameUni || baniTitle,
          baniId,
          sizeMB: track.trackSizeMB,
        })
      )
    );
    onQueued?.();
  };

  if (downloadWifiOnly) {
    const net = await NetInfo.fetch();
    if (isCancelled()) return;
    // A positive `=== "cellular"` test: VPN, ethernet and unknown are not
    // mobile data, which a `!== "wifi"` test would wrongly treat them as.
    if (net.type === "cellular") {
      showConfirm({
        title: STRINGS.WIFI_ONLY_ALERT_TITLE,
        message: STRINGS.WIFI_ONLY_ALERT_BODY,
        cancelText: STRINGS.cancel,
        confirmText: STRINGS.WIFI_ONLY_USE_MOBILE_DATA,
        onConfirm: () => {
          dispatch(toggleDownloadWifiOnly(false));
          enqueue();
        },
      });
      return;
    }
  }
  enqueue();
};
