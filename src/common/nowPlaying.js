// Which screen the audio in the player belongs to — a bani, or a pothi played
// whole — so a tap on the player's notification can open that screen again,
// and the place in the audio is kept for it after the screen has closed.
//
// Each screen whose audio has been in the player this run is kept, by key, and
// the one whose audio the player holds NOW is the answer: a bani opened while
// a pothi plays on in the background must not take the pothi's place.
//
// Held in memory, not the store: it only means anything while the player has
// that audio loaded, and the player does not outlive the app.

// More than anyone opens in one run; the oldest goes first.
const MAX_OWNERS = 20;

const owners = new Map();

/**
 * @param {string} key one per screen, e.g. `pothi-<id>` or `bani-<id>`.
 * @param {object} owner
 * @param {(track: object) => boolean} owner.matches whether a track in the
 *   player is this screen's audio.
 * @param {{ kind: "bani", id: number|string, title: string, titleUni?: string } |
 *   { kind: "pothi", pothi: object }} owner.screen the Reader to open.
 * @param {(track: object) => (string|number|null)} owner.progressKeyFor where
 *   the place in `track` is kept in `audioProgress`, or null when it is not
 *   kept (a Sevadar's preview, say).
 * @param {(track: object) => ({ baniId: number|string, baniTitle: string|null,
 *   audioId: string|number|null, artistId: string|number|null,
 *   artistName: string|null, preview?: boolean } | null)} [owner.listenFor] the
 *   bani that playing `track` is listening to, for listeningRecorder; null
 *   when it is not listening (a pothi's ting). `preview` marks a clip of the
 *   recording rather than the recording, which never hears the bani through.
 */
export const setNowPlaying = (key, owner) => {
  owners.delete(key);
  owners.set(key, owner);
  if (owners.size > MAX_OWNERS) owners.delete(owners.keys().next().value);
};

export const clearNowPlaying = (key) => {
  owners.delete(key);
};

/** The screen `track` belongs to, newest first; null when none is known. */
export const nowPlayingFor = (track) => {
  if (!track) return null;
  const newestFirst = [...owners.values()].reverse();
  return (
    newestFirst.find((owner) => {
      try {
        return owner.matches(track);
      } catch (_) {
        return false;
      }
    }) ?? null
  );
};
