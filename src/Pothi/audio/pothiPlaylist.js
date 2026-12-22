import {
  AUDIO_DIRECTORY_PATH,
  getLocalTrackPath,
} from "../../ReaderScreen/components/AudioPlayer/utils/audioDownloader";
import mapManifestItems from "../../ReaderScreen/components/AudioPlayer/utils/manifestTracks";
import { selectTracksForBani } from "../../services/audioApi";

// A bani without a recording is queued as a ting, then a few seconds'
// silence before the next bani: its queue id ends in this.
const NO_AUDIO_ID = "ting";

// The audio side of a pothi, worked out from what the app already stores. No
// network: the persisted audio catalogue says which recordings each bani has at
// the chosen length (the same `selectTracksForBani` the single-bani player and
// the bani list's audio mark use), `defaultAudio` says which reciter the user
// chose for that bani, and `audioManifest` and `downloadRegistry` say which
// files are on the phone.
//
// Pure functions, so the rules (which recording, where playback stops) can be
// tested without a player or a device.

/**
 * Every recording of one bani at the current length, each with `localPath` set
 * when its file is downloaded. A download only counts when it is the same file
 * the catalogue names: the length variants of Chaupai, Rehras and Sohila share
 * a track id, so the id alone would play the wrong length. The registry of
 * finished downloads is keyed by that file, so it never mixes them up; the
 * bani's manifest records the downloads made in its own player.
 */
export const tracksForBani = ({
  catalog,
  audioManifest,
  downloadRegistry = null,
  baniId,
  baniLength,
}) => {
  const downloaded = audioManifest?.[baniId] ?? [];
  return mapManifestItems(selectTracksForBani(catalog?.[baniId]?.groups, baniId, baniLength)).map(
    (track) => {
      const key = getLocalTrackPath(track.audioUrl);
      const file = downloaded.find(
        (d) =>
          String(d.id) === String(track.id) &&
          (!d.remoteUrl || getLocalTrackPath(d.remoteUrl) === key)
      );
      const localFile = file?.audioUrl ?? (downloadRegistry?.[key] ? key : null);
      return localFile
        ? {
            ...track,
            localPath: `${AUDIO_DIRECTORY_PATH}/${localFile}`,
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
export const buildPothiPlaylist = ({
  baniIds,
  catalog,
  audioManifest,
  downloadRegistry = null,
  defaultAudio,
  baniLength,
}) =>
  (baniIds ?? []).map((baniId) => {
    const tracks = tracksForBani({ catalog, audioManifest, downloadRegistry, baniId, baniLength });
    return {
      baniId,
      tracks,
      track: chooseTrack(tracks, defaultAudio?.[baniId]?.artistID),
    };
  });

/**
 * The id a bani has in the player's queue: its bani and recording, or for a
 * bani without one, its bani and the ting that sounds for it. Either way the
 * bani's id comes first, so a tap on the notification finds the pothi.
 */
export const queueIdFor = (entry) =>
  `${entry.baniId}:${entry.track ? entry.track.id : NO_AUDIO_ID}`;

/** Whether a queue id is the ting of a bani without audio. */
export const isNoAudioId = (id) => String(id ?? "").endsWith(`:${NO_AUDIO_ID}`);

/**
 * Where to take up a pothi's audio from what was saved when it was left
 * (`{ trackId: queue id, position }`): that bani, that far in. A bani whose
 * Sevadar has changed since starts from its top — a second into one Sevadar is
 * not the same line in another; a bani left during its ting starts with the
 * ting. Null when the bani is no longer in the pothi, or a recording was left
 * for one that has none now.
 */
export const resumePointFor = (entries, saved) => {
  if (!saved?.trackId || !entries?.length) return null;
  const savedId = String(saved.trackId);
  if (isNoAudioId(savedId)) {
    const baniId = savedId.split(":")[0];
    const atEntry = entries.findIndex((entry) => String(entry.baniId) === baniId);
    return atEntry < 0 ? null : { atEntry, position: 0 };
  }
  let atEntry = entries.findIndex((entry) => entry.track && queueIdFor(entry) === savedId);
  let position = Math.max(0, Number(saved.position) || 0);
  if (atEntry < 0) {
    const baniId = savedId.split(":")[0];
    atEntry = entries.findIndex((entry) => entry.track && String(entry.baniId) === baniId);
    position = 0;
  }
  if (atEntry < 0) return null;
  return { atEntry, position };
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

// The share of the pothi's audio a bani without any takes on the progress bar,
// so it is wide enough to see and to drop the thumb on.
export const NO_AUDIO_SHARE = 0.025;

/**
 * The whole pothi on its progress bar: `parts` holds every bani in the pothi's
 * order — its entry index, where it starts on the bar and how long it is there,
 * whether it has audio, and how much audio comes before it. A bani with audio
 * takes its length; one without takes a slice of `NO_AUDIO_SHARE`, which the
 * clock does not count: `audioTotal` is the audio alone, `total` the bar.
 * `playing` gives the playing bani's decoded length, which can differ from the
 * catalogue's by a second or two, so the dot reaches the mark exactly as that
 * bani ends.
 */
export const pothiTimeline = (entries, playing = null) => {
  const list = entries ?? [];
  const audio = list.map((entry, index) => {
    if (!entry.track) return null;
    return playing?.index === index && playing.length > 0 ? playing.length : lengthOf(entry);
  });
  const audioTotal = audio.reduce((sum, length) => sum + (length ?? 0), 0);
  const slice = audioTotal * NO_AUDIO_SHARE;
  let start = 0;
  let clockStart = 0;
  const parts = audio.map((length, index) => {
    const part = { index, start, length: length ?? slice, hasAudio: length != null, clockStart };
    start += part.length;
    clockStart += length ?? 0;
    return part;
  });
  return { parts, total: start, audioTotal };
};

/**
 * The bani a point on the bar falls in, by entry index, and how far into its
 * stretch the point is. The point is clamped to the bar; null for an empty one.
 */
export const locateOnTimeline = ({ parts, total }, point) => {
  if (!parts?.length) return null;
  const at = Math.min(Math.max(0, Number(point) || 0), total);
  let n = parts.length - 1;
  while (n > 0 && at < parts[n].start) n -= 1;
  return { index: parts[n].index, offset: at - parts[n].start };
};

/**
 * Seconds of audio before a point on the bar, for the clock: a bani without
 * audio adds none, wherever in its slice the point is.
 */
export const clockAt = (timeline, point) => {
  const at = locateOnTimeline(timeline, point);
  if (!at) return 0;
  const part = timeline.parts[at.index];
  return part.clockStart + (part.hasAudio ? at.offset : 0);
};
