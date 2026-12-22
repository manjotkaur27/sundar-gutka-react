// Which pothi's audio the player's queue holds, and whether a Reader is open on
// that pothi — whose player then keeps the queue in step with it. With none
// open, the app-wide keeper does (usePothiQueueKeeper).
//
// Held in memory, not the store: the player does not outlive the app.

let queued = null;
const openReaders = new Map();
const listeners = new Set();
let snapshot = { pothiId: null, title: null, readerOpen: false };

const publish = () => {
  snapshot = {
    pothiId: queued?.pothiId ?? null,
    title: queued?.title ?? null,
    readerOpen: queued != null && (openReaders.get(queued.pothiId) ?? 0) > 0,
  };
  listeners.forEach((listener) => listener());
};

/** The player's queue is now this pothi's audio. */
export const setQueuedPothi = (pothiId, title) => {
  if (queued?.pothiId === pothiId && queued?.title === title) return;
  queued = { pothiId, title };
  publish();
};

/** This pothi's audio has left the player: it ended, or was closed or replaced. */
export const clearQueuedPothi = (pothiId) => {
  if (queued?.pothiId !== pothiId) return;
  queued = null;
  publish();
};

/**
 * A Reader has opened on this pothi.
 *
 * @returns {Function} call when it closes.
 */
export const openPothiReader = (pothiId) => {
  openReaders.set(pothiId, (openReaders.get(pothiId) ?? 0) + 1);
  publish();
  let open = true;
  return () => {
    if (!open) return;
    open = false;
    const left = (openReaders.get(pothiId) ?? 1) - 1;
    if (left > 0) openReaders.set(pothiId, left);
    else openReaders.delete(pothiId);
    publish();
  };
};

/** For useSyncExternalStore. */
export const subscribeQueuedPothi = (listener) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** `{ pothiId, title, readerOpen }`, the same object until something changes. */
export const queuedPothiSnapshot = () => snapshot;
