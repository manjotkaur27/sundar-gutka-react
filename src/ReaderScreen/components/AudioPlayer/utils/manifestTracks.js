// Turns the audio API's intermediate items (services/audioApi `mapArtistEntry`)
// into the player's track shape. Shared by the single-bani manifest hook and the
// Pothi playlist, so both read one recording the same way — the same id, the
// same artist name, and the same lyrics URL for sync-scroll.
//
// A lyrics URL the backend sends is used as is, even when it is null (that bani
// has no timings). Without the field at all, the timings are expected beside the
// audio file under the same name.
const lyricsUrlFor = (item) => {
  if (Object.prototype.hasOwnProperty.call(item, "lyrics_url")) return item.lyrics_url;
  return item.track_url ? item.track_url.replace(/\.m4a$/i, ".json") : null;
};

const mapManifestItems = (items) => {
  if (!Array.isArray(items) || items.length === 0) return [];
  return items
    .filter((item) => item != null && item.track_url)
    .map((item) => ({
      id: item.track_id,
      track_id: item.track_id,
      artistID: item.artist_id,
      audioUrl: item.track_url,
      remoteUrl: item.track_url,
      displayName: item.artist_name,
      trackLengthSec: item.track_length_seconds,
      trackSizeMB: item.track_size_mb,
      lyricsUrl: lyricsUrlFor(item),
      isLocallyDownloaded: false,
    }));
};

export default mapManifestItems;
