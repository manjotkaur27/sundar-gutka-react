// The Reader's sittings, open and lately closed, so a listen heard through can
// tell whether it was the same paath as a sitting on the bani's own page — the
// audio playing while the text scrolls along with it — and count once with it,
// not once for each.
//
// Held in memory: a listen and the sitting it shares a paath with are in the
// same run of the app.

// More than one listen can overlap; the oldest goes first.
const MAX_KEPT = 20;

const sittings = [];

/**
 * @param {number|string} baniId
 * @param {object} hooks
 * @param {number} hooks.now when the sitting opened.
 * @param {() => boolean} hooks.isComplete whether the sitting has been read
 *   through by now.
 * @param {() => void} hooks.credit records the sitting as completed by a
 *   listen heard through during it.
 * @returns {object} the sitting, for markSittingComplete and closeSitting.
 */
export const openSitting = (baniId, { now, isComplete, credit }) => {
  const sitting = { baniId: String(baniId), openedAt: now, closedAt: null, completedAt: null };
  sitting.isComplete = isComplete;
  sitting.credit = credit;
  sittings.push(sitting);
  if (sittings.length > MAX_KEPT) sittings.shift();
  return sitting;
};

/** Notes when `sitting` was first completed. */
export const markSittingComplete = (sitting, now) => {
  if (sitting && sitting.completedAt == null) {
    // eslint-disable-next-line no-param-reassign
    sitting.completedAt = now;
  }
};

export const closeSitting = (sitting, now) => {
  if (sitting && sitting.closedAt == null) {
    // eslint-disable-next-line no-param-reassign
    sitting.closedAt = now;
  }
};

/**
 * Counts a listen of `baniId`, begun at `startedAt` and heard through `now`,
 * with the sitting it was the same paath as, if any:
 * - a sitting of that bani that was open during the listen and completed
 *   during it has already counted the paath: "counted";
 * - else one still open, and not completed before the listen began, is
 *   completed by it: "credited";
 * - else the listen is a paath of its own: "own".
 * A sitting completed before the listen began — the bani read in the morning,
 * the Reader left open, and listened to in the evening — is a paath already
 * counted, and the listen is another one.
 */
export const countListenWithSitting = (baniId, startedAt, now) => {
  const during = sittings.filter(
    (sitting) =>
      sitting.baniId === String(baniId) &&
      sitting.openedAt <= now &&
      (sitting.closedAt == null || sitting.closedAt >= startedAt)
  );
  during.forEach((sitting) => {
    if (sitting.closedAt == null && sitting.isComplete()) markSittingComplete(sitting, now);
  });
  const sameRun = during.filter(
    (sitting) => sitting.completedAt == null || sitting.completedAt >= startedAt
  );
  if (sameRun.some((sitting) => sitting.completedAt != null)) return "counted";
  const open = sameRun.find((sitting) => sitting.closedAt == null);
  if (open) {
    markSittingComplete(open, now);
    open.credit();
    return "credited";
  }
  return "own";
};

// For tests.
export const resetSittings = () => {
  sittings.length = 0;
};
