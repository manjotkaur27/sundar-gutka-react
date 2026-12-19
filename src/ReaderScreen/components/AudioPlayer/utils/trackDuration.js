// A native duration past this is corrupt metadata, not a recording.
const MAX_REASONABLE_DURATION_SECONDS = 12 * 60 * 60;

// How far the native length may run past the catalogue's and still be believed.
const NATIVE_OVERRUN = 1.1;

/** A duration as finite, positive seconds, capped against bogus spikes; 0 otherwise. */
export const sanitizeDuration = (value) => {
  const numericValue = Number(value);
  if (!Number.isFinite(numericValue) || numericValue <= 0) return 0;
  return Math.min(numericValue, MAX_REASONABLE_DURATION_SECONDS);
};

/**
 * The length to show for a track: the native player's, unless it runs well past
 * the catalogue's, in which case the catalogue's. A stream-copied or trimmed M4A
 * can keep an edit list that still names the original file's full length, which
 * would otherwise stretch the slider. 0 while the native player has no length.
 */
export const shownDuration = (nativeSeconds, manifestSeconds) => {
  const native = sanitizeDuration(nativeSeconds);
  const manifest = Number(manifestSeconds) || 0;
  return manifest > 0 && native > manifest * NATIVE_OVERRUN ? manifest : native;
};
