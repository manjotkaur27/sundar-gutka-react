import { Image } from "react-native";
import { exists } from "react-native-fs";
import TrackPlayer from "react-native-track-player";
import { replaceActiveTrack } from "@common/localAudioSwap";
import { STRINGS } from "@common";
import {
  formatUrlForTrackPlayer,
  isLocalFile,
} from "../../ReaderScreen/components/AudioPlayer/utils/urlHelper";
import { isNoAudioId, queueIdFor } from "./pothiPlaylist";

// A pothi's audio is one queue in the player: every bani in the pothi's order,
// a bani without a recording as its ting. This reads that queue and changes it
// when the pothi changes — for the Reader's player, and for the keeper that
// does it while the Reader is closed.

// A bani without a recording sounds a short ting, then waits a few seconds
// before the next bani: a listener not looking at the screen knows the audio
// reached one on purpose, and one who is can read along, or tap Play to go on
// at once. Both are one bundled clip, queued in the bani's place, so the player
// moves on by itself natively — which keeps working with the screen locked,
// where JavaScript timers are stopped.
export const NO_AUDIO_CLIP_SEC = 6.5;

// Changes to the queue run one at a time and in order, from whichever side
// makes them, so two never interleave their steps.
let queueOps = Promise.resolve();

/**
 * Runs `op` once every queue change before it has finished.
 *
 * @param {() => Promise<T>} op
 * @returns {Promise<T>}
 * @template T
 */
export const runQueueOp = (op) => {
  const result = queueOps.then(op);
  queueOps = result.catch(() => {});
  return result;
};

// What a queue slot holds, to tell what has changed since it was queued: its
// bani, that bani's recording (null for the ting of a bani without one), and
// whether it plays from a file on the phone.
export const slotOf = (entry) => ({
  baniId: String(entry?.baniId),
  trackId: entry?.track ? String(entry.track.id) : null,
  local: Boolean(entry?.track?.localPath),
});

// The same, read back from a track in the player's queue.
export const slotOfQueued = (item) => {
  const [baniId, ...rest] = String(item?.id ?? "").split(":");
  return {
    baniId,
    trackId: isNoAudioId(item?.id) ? null : rest.join(":"),
    local: isLocalFile(item?.url),
  };
};

const sameSlot = (a, b) =>
  Boolean(a && b) && a.baniId === b.baniId && a.trackId === b.trackId && a.local === b.local;

export const sameSlots = (entries, slots) =>
  entries.length === slots.length && entries.every((entry, n) => sameSlot(slotOf(entry), slots[n]));

const sameBanis = (entries, slots) =>
  entries.length === slots.length &&
  entries.every((entry, n) => String(entry.baniId) === slots[n].baniId);

const indexesBelow = (count) => Array.from({ length: count }, (_, i) => i);

// A file bundled with the app, as the player's native side takes it. `require`
// gives a number, which TrackPlayer.add turns into this but TrackPlayer.load
// passes on as it is — and iOS crashes on a number.
const bundled = (asset) => Image.resolveAssetSource(asset);

/**
 * The player track for a pothi entry: its recording — from the file on the
 * phone when there is one — or, for a bani without one, its ting.
 *
 * @param {object} entry `buildPothiPlaylist` output.
 * @param {object} p
 * @param {string} p.pothiId the pothi, carried on every track: the player gives
 *   a track back as it was given, on both platforms, so the queue says whose
 *   it is.
 * @param {string} p.albumTitle the pothi's name, for the lock screen.
 * @param {(baniId: number) => string} p.titleFor the bani's name, likewise.
 */
export const toPlayerTrack = async (entry, { pothiId, albumTitle, titleFor }) => {
  const { baniId, track } = entry;
  const shared = {
    id: queueIdFor(entry),
    pothiId,
    title: titleFor(baniId),
    album: albumTitle,
    artwork: bundled(require("../../../images/sundar_gutka_icon.png")),
  };
  if (!track) {
    return {
      ...shared,
      url: bundled(require("../../../assets/sounds/pothi_no_audio_ting.mp3")),
      artist: STRINGS.POTHI_NO_AUDIO_AVAILABLE,
      duration: NO_AUDIO_CLIP_SEC,
    };
  }
  // A downloaded file plays offline and seeks instantly; one that has gone
  // missing from disk falls back to the stream.
  const hasLocal = track.localPath ? await exists(track.localPath).catch(() => false) : false;
  const url = hasLocal ? track.localPath : track.audioUrl;
  return {
    ...shared,
    url: formatUrlForTrackPlayer(url),
    artist: track.displayName,
    // For the listening history (listenFor in PothiReaderAudio).
    artistId: track.artistID ?? null,
    // RNTP reads `duration`, so the slider has a length before the file has.
    duration: track.trackLengthSec,
    ...(/\.m4a(\?|$)/i.test(url) ? { contentType: "audio/mp4" } : {}),
  };
};

/**
 * The player's queue as slots, with the position playing, when it is this
 * pothi's; null when it is someone else's, or nothing is queued.
 *
 * @param {string} pothiId
 * @returns {Promise<{ slots: Array, active: number }|null>}
 */
export const readPothiQueue = async (pothiId) => {
  const [queue, active] = await Promise.all([
    TrackPlayer.getQueue(),
    TrackPlayer.getActiveTrackIndex(),
  ]);
  if (!queue?.length || !Number.isInteger(active) || queue[0].pothiId !== pothiId) return null;
  return { slots: queue.map(slotOfQueued), active };
};

// The bani playing given the queue's new item for it: the same recording
// from where it now plays from (a file or the stream) at the point it has
// reached, and anything else — another Sevadar, a recording for a bani that
// had none, or none now — from its top.
const swapPlaying = async (track, now, was) => {
  if (now.trackId != null && now.trackId === was.trackId) {
    await replaceActiveTrack(track, { id: track.id });
  } else {
    await TrackPlayer.load(track);
  }
};

/**
 * Brings the player's queue in line with a pothi that changed under it: a
 * Sevadar chosen, the bani length changed, a bani's file finished downloading,
 * or banis added, taken out or moved. The bani playing plays on throughout.
 *
 * With the same banis in the same order, only what changed is swapped, in
 * place. Otherwise every bani around the one playing is queued again.
 *
 * @param {object} p
 * @param {Array} p.old the queue's slots as they stand.
 * @param {number} p.active the queue position playing.
 * @param {Array} p.list the pothi's entries now.
 * @param {(entry: object) => Promise<object>} p.trackFor an entry's player track.
 * @returns {Promise<{ next: Array, at: number }|null>} the queue's slots now,
 *   and where the bani playing is among them; null when that bani has been
 *   taken out of the pothi, the queue left for the caller to stop.
 */
export const applyPothiChanges = async ({ old, active, list, trackFor }) => {
  const playing = old[active];
  const at = list.findIndex((entry) => String(entry.baniId) === playing.baniId);
  if (at < 0) return null;
  const next = list.map(slotOf);
  /* eslint-disable no-await-in-loop -- each swap shifts the queue; they run in order */
  if (sameBanis(list, old)) {
    for (let n = 0; n < list.length; n += 1) {
      if (!sameSlot(next[n], old[n])) {
        const track = await trackFor(list[n]);
        if (n === active) {
          await swapPlaying(track, next[n], old[n]);
        } else {
          // In before the old item, then the old item out: neither touches
          // the bani playing, on either platform, and both indexes stay in
          // range when the bani is the last.
          await TrackPlayer.add(track, n);
          await TrackPlayer.remove(n + 1);
        }
      }
    }
  } else {
    const before = await Promise.all(list.slice(0, at).map(trackFor));
    const after = await Promise.all(list.slice(at + 1).map(trackFor));
    await TrackPlayer.removeUpcomingTracks();
    if (active > 0) await TrackPlayer.remove(indexesBelow(active));
    if (before.length > 0) await TrackPlayer.add(before, 0);
    if (after.length > 0) await TrackPlayer.add(after);
    if (!sameSlot(next[at], playing)) {
      await swapPlaying(await trackFor(list[at]), next[at], playing);
    }
  }
  /* eslint-enable no-await-in-loop */
  return { next, at };
};
