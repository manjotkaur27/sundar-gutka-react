import {
  AUDIO_DIRECTORY_PATH,
  getLocalTrackPath,
} from "../../ReaderScreen/components/AudioPlayer/utils/audioDownloader";
import mapManifestItems from "../../ReaderScreen/components/AudioPlayer/utils/manifestTracks";
import { selectTracksForBani } from "../../services/audioApi";

// The audio side of a pothi, worked out from what the app already stores. No
// network: the persisted audio catalogue says which recordings each bani has at
// the chosen length (the same `selectTracksForBani` the single-bani player and
// the bani list's audio mark use), `defaultAudio` says which reciter the user
// chose for that bani, and `audioManifest` says which files are on the phone.
//
// Pure functions, so the rules (which recording, where playback stops) can be
// tested without a player or a device.

/**
 * Every recording of one bani at the current length, each with `localPath` set
 * when its file is downloaded. A download only counts when it is the same file
 * the catalogue names: the length variants of Chaupai, Rehras and Sohila share
 * a track id, so the id alone would play the wrong length.
 */
export const tracksForBani = ({ catalog, audioManifest, baniId, baniLength }) => {
  const downloaded = audioManifest?.[baniId] ?? [];
  return mapManifestItems(selectTracksForBani(catalog?.[baniId]?.groups, baniId, baniLength)).map(
    (track) => {
      const file = downloaded.find(
        (d) =>
          String(d.id) === String(track.id) &&
          (!d.remoteUrl || getLocalTrackPath(d.remoteUrl) === getLocalTrackPath(track.audioUrl))
      );
      return file
        ? {
            ...track,
            localPath: `${AUDIO_DIRECTORY_PATH}/${file.audioUrl}`,
            isLocallyDownloaded: true,
          }
        : { ...track, localPath: null };
    }
  );
};

/** The reciter the user chose for this bani, else the first one listed. */
export const chooseTrack = (tracks, preferredArtistId) => {
  if (!tracks || tracks.length === 0) return null;
  if (preferredArtistId != null) {
    const chosen = tracks.find((t) => String(t.artistID) === String(preferredArtistId));
    if (chosen) return chosen;
  }
  return tracks[0];
};

/**
 * One entry per bani, in the pothi's order: `{ baniId, tracks, track }`, where
 * `track` is null for a bani with no recording at this length.
 */
export const buildPothiPlaylist = ({ baniIds, catalog, audioManifest, defaultAudio, baniLength }) =>
  (baniIds ?? []).map((baniId) => {
    const tracks = tracksForBani({ catalog, audioManifest, baniId, baniLength });
    return {
      baniId,
      tracks,
      track: chooseTrack(tracks, defaultAudio?.[baniId]?.artistID),
    };
  });

/**
 * The entries one press of Play goes through: the first bani from `startIndex`
 * on that has audio, and every bani straight after it that also has audio.
 * Playback stops at a bani without a recording, so the reader reads that one
 * themselves rather than having the audio jump past it.
 */
export const audioRunFrom = (entries, startIndex = 0) => {
  let i = Math.max(0, startIndex);
  while (i < entries.length && !entries[i].track) i += 1;
  const run = [];
  while (i < entries.length && entries[i].track) {
    run.push(i);
    i += 1;
  }
  return run;
};

/** The bani without audio that a run stops at, or null when it ends the pothi. */
export const missingAfterRun = (entries, run) => {
  if (!run || run.length === 0) return null;
  const next = run[run.length - 1] + 1;
  return next < entries.length && !entries[next].track ? next : null;
};

const lengthOf = (entry) => {
  const n = Number(entry?.track?.trackLengthSec);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** Seconds of audio across every bani that has a recording. */
export const pothiAudioSeconds = (entries) =>
  (entries ?? []).reduce((sum, entry) => sum + lengthOf(entry), 0);

/** Whole minutes for a label, never "0 min" for a recording that exists. */
export const roundedMinutes = (seconds) =>
  seconds > 0 ? Math.max(1, Math.round(seconds / 60)) : 0;

/**
 * Where each bani of a run sits on one combined clock: `parts` holds, per queue
 * position, the entry index, where it starts and how long it is. It drives the
 * elapsed / total line, the boundary marks on the progress bar and seeking
 * across banis. `playing` gives the playing bani's decoded length, which can
 * differ from the catalogue's by a second or two, so the dot reaches the mark
 * exactly as that bani ends.
 */
export const runTimeline = (entries, run, playing = null) => {
  let start = 0;
  const parts = (run ?? []).map((index) => {
    const length =
      playing?.index === index && playing.length > 0 ? playing.length : lengthOf(entries[index]);
    const part = { index, start, length };
    start += length;
    return part;
  });
  return { parts, total: start };
};

/**
 * The queue position a point on a timeline's clock falls in, and how far into
 * that bani it is. The point is clamped to the timeline; null for an empty one.
 */
export const locateOnTimeline = ({ parts, total }, seconds) => {
  if (!parts?.length) return null;
  const at = Math.min(Math.max(0, Number(seconds) || 0), total);
  let queueIndex = parts.length - 1;
  while (queueIndex > 0 && at < parts[queueIndex].start) queueIndex -= 1;
  return { queueIndex, offset: at - parts[queueIndex].start };
};
