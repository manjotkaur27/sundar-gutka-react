import { useEffect, useMemo, useSyncExternalStore } from "react";
import TrackPlayer from "react-native-track-player";
import { useSelector } from "react-redux";
import { baniItems } from "@common/pothi/model";
import { resolveBanis } from "@common/pothi/selectors";
import { baniName } from "@common/reminders/title";
import { getTrackPlayerState, handlePlayerError } from "@common/TrackPlayerUtils";
import { buildPothiPlaylist } from "./pothiPlaylist";
import {
  applyPothiChanges,
  readPothiQueue,
  runQueueOp,
  sameSlots,
  toPlayerTrack,
} from "./pothiQueue";
import { clearQueuedPothi, queuedPothiSnapshot, subscribeQueuedPothi } from "./queuedPothi";

/**
 * Brings the player's queue in line with the pothi's entries, around the bani
 * playing, when the queue is still the pothi's. Stops the audio when the bani
 * playing has been taken out of the pothi, as the Reader's player does.
 */
export const keepQueueInStep = async ({ pothiId, albumTitle, list, titleFor }) => {
  try {
    if (!getTrackPlayerState().isInitialized) return;
    const queued = await readPothiQueue(pothiId);
    if (!queued) {
      // The player has other audio now, or none.
      clearQueuedPothi(pothiId);
      return;
    }
    if (sameSlots(list, queued.slots)) return;
    const result = await applyPothiChanges({
      old: queued.slots,
      active: queued.active,
      list,
      trackFor: (entry) => toPlayerTrack(entry, { pothiId, albumTitle, titleFor }),
    });
    if (!result) {
      await TrackPlayer.reset();
      clearQueuedPothi(pothiId);
    }
  } catch (error) {
    handlePlayerError("updating pothi playback", error);
  }
};

/**
 * Keeps a pothi's audio in step with the pothi while it plays on with no
 * Reader open on it: a bani added or taken out on the pothi's own screen, a
 * Sevadar chosen, a download finished — each reaches the player's queue at
 * once, and the bani playing plays on. With a Reader open on the pothi, its
 * player does this instead.
 *
 * Mounted once globally (see GlobalServices in app.js).
 */
const usePothiQueueKeeper = () => {
  const { pothiId, title, readerOpen } = useSyncExternalStore(
    subscribeQueuedPothi,
    queuedPothiSnapshot
  );
  const folder = useSelector((state) =>
    pothiId != null && !readerOpen
      ? (state.pothis?.folders ?? []).find((candidate) => candidate.id === pothiId) ?? null
      : null
  );
  const baniList = useSelector((state) => state.baniList);
  const catalog = useSelector((state) => state.audioCatalog);
  const audioManifest = useSelector((state) => state.audioManifest);
  const downloadRegistry = useSelector((state) => state.downloadRegistry);
  const defaultAudio = useSelector((state) => state.defaultAudio);
  const baniLength = useSelector((state) => state.baniLength);

  // The pothi's banis as the Reader reads them (see ReaderScreen).
  const rows = useMemo(
    () =>
      folder && baniList?.length
        ? resolveBanis(
            baniItems(folder).map((item) => item.baaniId),
            baniList
          )
        : null,
    [folder, baniList]
  );
  const entries = useMemo(
    () =>
      rows
        ? buildPothiPlaylist({
            baniIds: rows.map((row) => Number(row.id)),
            catalog,
            audioManifest,
            downloadRegistry,
            defaultAudio,
            baniLength,
          })
        : null,
    [rows, catalog, audioManifest, downloadRegistry, defaultAudio, baniLength]
  );

  useEffect(() => {
    if (!entries) return;
    const titleFor = (baniId) => baniName(rows.find((row) => Number(row.id) === baniId)) || title;
    runQueueOp(() => keepQueueInStep({ pothiId, albumTitle: title, list: entries, titleFor }));
  }, [entries, rows, pothiId, title]);
};

export default usePothiQueueKeeper;
