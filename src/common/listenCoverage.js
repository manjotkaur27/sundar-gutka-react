import AsyncStorage from "@react-native-async-storage/async-storage";

// Whether a listen heard a bani through, judged by the parts of the recording
// that actually played rather than by the time the listen took: the time is
// shorter at a faster speed and longer with pauses, and a seek or a jump
// forward plays nothing it passes over.

// A listen counts once this share of the recording has played…
export const HEARD_SHARE = 0.8;
// …and the place in it has passed this share of its length, so a listen that
// stops during a long closing still counts.
export const REACHED_SHARE = 0.9;
// Allowance on a step for the player's position and our clock not being read
// at the same instant.
export const STEP_SLACK_SECONDS = 1.5;
// A part heard is kept this long after it was last added to, so a listen the
// system ended, or one left and picked up again, still adds up.
export const KEEP_HEARD_MS = 24 * 60 * 60 * 1000;
// More recordings than anyone leaves half heard in a day; the oldest goes first.
const MAX_KEPT = 20;
const STORAGE_KEY = "listenCoverage:v1";

/**
 * `ranges` with [from, to] (seconds into the recording) added, as sorted,
 * non-overlapping ranges, so a part played twice counts once.
 */
export const addHeard = (ranges, from, to) => {
  if (!(to > from)) return ranges;
  const merged = [];
  let next = [from, to];
  [...ranges]
    .sort((a, b) => a[0] - b[0])
    .forEach((range) => {
      if (range[1] < next[0] || range[0] > next[1]) {
        merged.push(range);
      } else {
        next = [Math.min(range[0], next[0]), Math.max(range[1], next[1])];
      }
    });
  merged.push(next);
  return merged.sort((a, b) => a[0] - b[0]);
};

export const heardSeconds = (ranges) => ranges.reduce((sum, [from, to]) => sum + (to - from), 0);

/**
 * Whether the place moving from `from` to `to` in `elapsedMs` is the audio
 * playing — no further than that time covers at `rate`, the step's allowance
 * aside — rather than a seek. Judged against the time between the two reports,
 * not a fixed size, so reports the system delays while the app is in the
 * background still count.
 */
export const isPlayedStep = ({ from, to, elapsedMs, rate }) =>
  to > from && to - from <= (Math.max(elapsedMs, 0) / 1000) * rate + STEP_SLACK_SECONDS;

/** Whether `ranges` heard, at `position` of a recording `duration` long, is the bani heard through. */
export const isHeardThrough = (ranges, position, duration) =>
  duration > 0 &&
  position >= duration * REACHED_SHARE &&
  heardSeconds(ranges) >= duration * HEARD_SHARE;

// What has been heard of each recording not yet heard through, kept on the
// device: { [key]: { ranges, savedAt } }. Read once, then kept in memory, and
// written whole on each change, one write after another.
let kept = null;
let writes = Promise.resolve();

const readKept = () => {
  if (!kept) {
    kept = AsyncStorage.getItem(STORAGE_KEY)
      .then((raw) => {
        const parsed = raw ? JSON.parse(raw) : {};
        return parsed && typeof parsed === "object" ? parsed : {};
      })
      .catch(() => ({}));
  }
  return kept;
};

const writeKept = (change) => {
  writes = writes
    .then(async () => {
      const all = await readKept();
      change(all);
      const newestFirst = Object.keys(all).sort((a, b) => all[b].savedAt - all[a].savedAt);
      newestFirst.slice(MAX_KEPT).forEach((key) => delete all[key]);
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(all));
    })
    .catch(() => {});
  return writes;
};

/** The parts of recording `key` heard in the last day and not yet heard through; [] if none. */
export const keptHeard = async (key, now) => {
  const entry = (await readKept())[key];
  if (!entry || !Array.isArray(entry.ranges) || now - entry.savedAt > KEEP_HEARD_MS) return [];
  return entry.ranges;
};

export const keepHeard = (key, ranges, now) =>
  writeKept((all) => {
    // eslint-disable-next-line no-param-reassign
    all[key] = { ranges, savedAt: now };
  });

export const forgetHeard = (key) =>
  writeKept((all) => {
    // eslint-disable-next-line no-param-reassign
    delete all[key];
  });

// For tests: forget what was read from storage.
export const resetKeptHeard = () => {
  kept = null;
  writes = Promise.resolve();
};
