/**
 * The banis a day's detail (getDayDetail) shows completed on their own, for
 * markNitnemAutoDone: each sitting read through and each listen heard through,
 * with WHEN it was. The reducer needs the time to tell the same completion
 * re-reported on every refocus (it must not undo an un-tick) from a new one
 * after an un-tick (it must count) — see MARK_NITNEM_AUTO_DONE.
 *
 * A listen that was the same paath as a sitting completed the sitting, not its
 * own row (readingSittings), so one paath comes back once.
 */
const nitnemAutoCompletions = ({ reads = [], listens = [] } = {}) =>
  [...reads, ...listens]
    .filter((row) => row.completed)
    .map((row) => ({ id: row.bani_id, at: row.completed_at ?? null }));

export default nitnemAutoCompletions;
