import { useEffect, useMemo } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";
import useBaniTitle from "@common/hooks/useBaniTitle";
import { baniName } from "@common/reminders/title";
import {
  downloadStatusOf,
  enqueueDownloads,
  keyedDownloads,
} from "../../ReaderScreen/components/AudioPlayer/utils/downloadTracks";

/**
 * A pothi's recordings as downloads: the chosen Sevadar of every bani that has
 * audio, named as the bani's own player names its download (so Manage
 * Downloads lists them the same way).
 *
 * With "auto-download on stream" on, every one not yet on the phone is queued
 * once the pothi's audio is playing, as a bani's own player does with its one
 * recording. That happens once per set of recordings: a download the user
 * stopped is not started again while the same audio plays on, and a newly
 * chosen Sevadar is downloaded.
 *
 * @param {object} p
 * @param {Array} p.entries `buildPothiPlaylist` output.
 * @param {Array} p.banis The bani records, in the same order (null until loaded).
 * @param {boolean} p.streaming Whether the pothi's audio is in the player.
 */
const usePothiDownloads = ({ entries, banis, streaming }) => {
  const dispatch = useDispatch();
  const store = useStore();
  const { titleFor } = useBaniTitle();
  const autoDownloadOnStream = useSelector((state) => state.autoDownloadOnStream);
  const downloadWifiOnly = useSelector((state) => state.downloadWifiOnly);

  // A bani is left out until its record has loaded, so its download is never
  // saved without a name.
  const downloads = useMemo(
    () =>
      keyedDownloads(
        entries.map((entry, index) =>
          entry.track && banis[index]
            ? {
                track: entry.track,
                baniTitle: titleFor(banis[index]),
                baniNameUni: baniName(banis[index]),
                baniId: String(entry.baniId),
              }
            : null
        )
      ),
    [entries, banis, titleFor]
  );

  const downloadKeys = downloads.map(({ trackKey }) => trackKey).join("|");
  useEffect(() => {
    if (!streaming || !autoDownloadOnStream || !downloadKeys) return undefined;
    const { downloadQueue, downloadRegistry } = store.getState();
    const notDownloaded = downloads.filter(
      ({ trackKey }) => downloadStatusOf(trackKey, downloadQueue, downloadRegistry) === "idle"
    );
    let cancelled = false;
    enqueueDownloads({
      dispatch,
      items: notDownloaded,
      downloadWifiOnly,
      isCancelled: () => cancelled,
    });
    return () => {
      cancelled = true;
    };
    // Runs for a new set of recordings, not each time the downloads list is
    // rebuilt (it is, as each download finishes).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streaming, autoDownloadOnStream, downloadWifiOnly, downloadKeys, dispatch, store]);

  return downloads;
};

export default usePothiDownloads;
