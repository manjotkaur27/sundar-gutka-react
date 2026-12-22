import { exists, stat } from "react-native-fs";
import TrackPlayer from "react-native-track-player";
import {
  getFullLocalTrackPath,
  getFullPrefetchTrackPath,
  touchPrefetchTrack,
} from "../ReaderScreen/components/AudioPlayer/utils/audioDownloader";
import {
  formatUrlForTrackPlayer,
  isLocalFile,
} from "../ReaderScreen/components/AudioPlayer/utils/urlHelper";
import { getTrackPlayerState } from "./TrackPlayerUtils";

// A copy at least this share of the track's listed size is whole. The listed
// size is rounded, so an exact match would turn whole files away.
const WHOLE_SHARE = 0.9;

const isWhole = async (path, expectedBytes) => {
  if (!(await exists(path))) return false;
  if (expectedBytes <= 0) return true;
  const { size } = await stat(path);
  return Number(size) >= expectedBytes * WHOLE_SHARE;
};

/**
 * The file a streaming track can play from instead of the network: its
 * download, or failing that the copy fetched for seeking, each only once whole.
 *
 * @param {{ url?: string, trackSizeMB?: number }} track a player track.
 * @returns {Promise<string|null>} the path, or null when the track already
 *   plays from a file, is a clip bundled with the app (its url an asset
 *   object), or has no whole copy on disk.
 */
export const localCopyFor = async (track) => {
  const url = track?.url;
  if (!url || typeof url !== "string" || isLocalFile(url)) return null;
  const expectedBytes = (Number(track.trackSizeMB) || 0) * 1024 * 1024;
  try {
    const downloaded = getFullLocalTrackPath(url);
    if (await isWhole(downloaded, expectedBytes)) return downloaded;
    const prefetched = getFullPrefetchTrackPath(url);
    if (await isWhole(prefetched, expectedBytes)) {
      await touchPrefetchTrack(url).catch(() => {});
      return prefetched;
    }
  } catch (_) {
    // A file that cannot be read is no copy; the stream plays on.
  }
  return null;
};

const listeners = new Set();

/**
 * Hears every swap as it is made, with the track going in and the point it
 * plays from — before the player has it, so a highlight can hold its line
 * through the reload.
 *
 * @param {(swap: { track: object, position: number }) => void} listener
 * @returns {Function} stops listening.
 */
export const onLocalSwap = (listener) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

// Swaps run one at a time, so two callers that see the same stream cannot both
// reload it, and each one reads the player as the one before left it.
let queue = Promise.resolve();

/**
 * Runs `op` once every swap before it has finished.
 *
 * @param {() => Promise<T>} op
 * @returns {Promise<T>}
 * @template T
 */
export const runExclusive = (op) => {
  const result = queue.then(op);
  queue = result.catch(() => {});
  return result;
};

// The caller holds the turn. `load` replaces the playing item in place on both
// platforms and keeps the rest of the queue, but starts the item from its top,
// so the point is put back after it.
const replaceNow = async (next, expected) => {
  const active = await TrackPlayer.getActiveTrack();
  if (!active || active.url === next.url) return false;
  if (expected != null && String(active.id) !== String(expected)) return false;
  const [{ position }, playWhenReady] = await Promise.all([
    TrackPlayer.getProgress(),
    TrackPlayer.getPlayWhenReady(),
  ]);
  listeners.forEach((listener) => listener({ track: next, position }));
  await TrackPlayer.load(next);
  await TrackPlayer.seekTo(position);
  // A seek can leave Android paused; audio that was meant to play plays on.
  if (playWhenReady) await TrackPlayer.play();
  return true;
};

/**
 * Plays `next` in place of the track playing, from the point it had reached,
 * and keeps it playing or paused as it was.
 *
 * @param {object} next the player track to play instead.
 * @param {{ id?: string|number }} [options] `id`: only when this track is
 *   still the one playing.
 * @returns {Promise<boolean>} false when nothing plays, or it already plays
 *   that file.
 */
export const replaceActiveTrack = (next, { id = null } = {}) =>
  runExclusive(() => replaceNow(next, id));

/**
 * Moves the track playing off the network and onto its file, when a whole copy
 * is on disk — so it plays on offline. Either player's track, from any screen.
 *
 * @returns {Promise<boolean>} whether it moved.
 */
export const switchToLocalCopy = () =>
  runExclusive(async () => {
    if (!getTrackPlayerState().isInitialized) return false;
    const active = await TrackPlayer.getActiveTrack();
    const path = await localCopyFor(active);
    if (!path) return false;
    return replaceNow({ ...active, url: formatUrlForTrackPlayer(path) }, active.id);
  });
