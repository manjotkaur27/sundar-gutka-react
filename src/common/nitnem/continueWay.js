import { pothiReadKey } from "../pothi/model";

/**
 * How Today's Nitnem's Continue opens the first bani not done today.
 *
 * The Nitnem is read either bani by bani or as the Morning Nitnem pothi read
 * whole, on one page. Continue carries on the way it was last read, which is
 * whichever the Reader opened last: the pothi, or one of its banis on its own.
 *
 *   "pothi" — open the pothi at that bani. The Reader keeps the pothi's own
 *             place when it is in that bani, and otherwise opens at the
 *             bani's first line.
 *   "bani"  — open the bani on its own, at its own place.
 *
 * @param {{ pothiId: ?string, baniIds: number[], openedAt: ?Object<string, number> }} args
 * @returns {"pothi" | "bani"}
 */
const continueWay = ({ pothiId, baniIds, openedAt }) => {
  const pothiAt = pothiId != null ? openedAt?.[pothiReadKey(pothiId)] : undefined;
  if (!pothiAt) return "bani";
  const baniAt = Math.max(0, ...baniIds.map((id) => openedAt?.[String(id)] ?? 0));
  return pothiAt > baniAt ? "pothi" : "bani";
};

export default continueWay;
