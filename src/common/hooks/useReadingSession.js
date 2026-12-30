import { useEffect, useRef, useCallback } from "react";
import { AppState } from "react-native";
import { logError, trackBaniCompleted } from "@common";
import {
  currentAccountKey,
  insertReadSession,
  updateReadSession,
  upsertDailyActivity,
  incrementBaniReadCount,
} from "../../database/analytics";
import { requestPush } from "../../services/dashboard/syncSignal";
import { secondsPerDay, splitSpanByLocalDay } from "../../services/streakDays";

// Completion is based on how far the user scrolled through the bani, not time
// spent — a bani is "read" once the scroll bar crosses this percentage.
const COMPLETION_SCROLL_PERCENT = 95;

// How much reading may go unsaved while the Reader stays open. The exit
// signals below record the sitting when it ends; this is the failsafe for the
// ends that send no signal — the app ended by the system, a crash, or closed
// from the app switcher — which otherwise lose the whole sitting, and with it
// a day that counted.
export const READ_SAVE_EVERY_MS = 30000;

// The seconds of `totals` ([{ date, seconds }]) not yet saved for this sitting,
// marked as saved.
const takeUnsaved = (session, totals) =>
  totals
    .map(({ date, seconds }) => ({ date, seconds: seconds - (session.savedByDay[date] ?? 0) }))
    .filter((slice) => slice.seconds > 0)
    .map((slice) => {
      // eslint-disable-next-line no-param-reassign
      session.savedByDay[slice.date] = (session.savedByDay[slice.date] ?? 0) + slice.seconds;
      return slice;
    });

const useReadingSession = ({ baniId, baniTitle, navigation, scrollPercentRef }) => {
  // The sitting in progress: { start, rowId, account, savedByDay, counted,
  // writes }, or null.
  const sessionRef = useRef(null);

  // Synchronous — captures timestamps and queues DB work; returns instantly.
  // `last` ends the sitting; without it the sitting is saved so far and goes on.
  //
  // A sitting is one history row, written on its first save and brought up to
  // date on each one after, and its time is added to the day's reading as it
  // goes — so the saves of one sitting add up to exactly what one save at its
  // end would have written.
  const record = useCallback(
    ({ last }) => {
      const session = sessionRef.current;
      // No bani, no session: a pothi read whole has none until its page has
      // loaded and the Reader knows which bani the reader is in.
      if (!session || baniId == null) return;
      if (last) sessionRef.current = null;

      const endTime = Date.now();
      const durationSeconds = Math.round((endTime - session.start) / 1000);
      if (durationSeconds <= 0) return;

      // Read at call time (not captured at hook-init), so it reflects wherever
      // the user actually scrolled to during this specific session.
      const completed = (scrollPercentRef?.current ?? 0) >= COMPLETION_SCROLL_PERCENT;

      // Credited to the local day(s) the reading actually happened on, not the
      // one it was flushed on: a sitting that runs past midnight is split at the
      // boundary. Local rather than UTC so the day — and the year boundary the
      // "In Nitnem this year" total resets on — is the user's own, matching how
      // the dashboard reads dates back. A save along the way counts whole
      // seconds only and carries the rest; the last one rounds the sitting.
      const msByDay = splitSpanByLocalDay(session.start, endTime);
      const totals = last
        ? secondsPerDay(msByDay)
        : Object.keys(msByDay)
            .sort()
            .map((date) => ({ date, seconds: Math.floor(msByDay[date] / 1000) }));
      const daySlices = takeUnsaved(session, totals);
      if (!last && daySlices.length === 0) return;

      const countRead = !session.counted;
      session.counted = true;

      const row = { end_time: endTime, duration_seconds: durationSeconds, completed };
      const writeRow = async () => {
        const account = currentAccountKey();
        // A sign-in or sign-out mid-sitting moves to another account's history.
        if (session.rowId != null && session.account === account) {
          await updateReadSession(session.rowId, row);
          return;
        }
        const result = await insertReadSession({
          bani_id: baniId,
          bani_title: baniTitle ?? null,
          start_time: session.start,
          ...row,
        });
        session.rowId = result?.insertId ?? null;
        session.account = account;
      };

      // Each save waits for the one before, so the row exists before it grows.
      session.writes = session.writes.then(async () => {
        try {
          await Promise.all([
            writeRow(),
            ...daySlices.map((slice) =>
              upsertDailyActivity({
                date: slice.date,
                reading_seconds_delta: slice.seconds,
                listening_seconds_delta: 0,
              })
            ),
            ...(countRead ? [incrementBaniReadCount(baniId, baniTitle ?? null)] : []),
          ]);
          if (!last) return;
          trackBaniCompleted(baniId, baniTitle, durationSeconds).catch(() => {});
          // Local totals just moved, so the cloud copy is stale. Fire-and-forget:
          // the sync hook debounces, so a sitting of several banis is one push.
          requestPush("reading-session");
        } catch (err) {
          logError(new Error(`useReadingSession save failed: ${err?.message || err}`));
        }
      });
    },
    [baniId, baniTitle, scrollPercentRef]
  );

  const saveSession = useCallback(() => record({ last: true }), [record]);
  const checkpoint = useCallback(() => record({ last: false }), [record]);

  const startSession = useCallback(() => {
    if (sessionRef.current || baniId == null) return;
    sessionRef.current = {
      start: Date.now(),
      rowId: null,
      account: null,
      savedByDay: {},
      counted: false,
      writes: Promise.resolve(),
    };
  }, [baniId]);

  // A session is flushed on FOUR distinct signals because no single one fires
  // reliably across every way the user can leave the Reader. saveSession is
  // idempotent (it clears the session on the first call), so overlapping
  // triggers still record at most one session — never a double count.
  //
  //  • focus         → start the timer when the screen becomes active.
  //  • beforeRemove  → the canonical "this screen is being popped off the
  //                    stack" event, dispatched synchronously by the navigation
  //                    action itself BEFORE the native screen is frozen/detached.
  //                    This is what fixes the footer "All Banis" button: it
  //                    leaves via navigation.popToTop(), and with the native
  //                    stack + react-native-screens that can detach the outgoing
  //                    Reader abruptly, so the plain "blur"/unmount saves below
  //                    were racing the teardown and getting dropped intermittently
  //                    (— the read "sometimes" didn't count). beforeRemove fires
  //                    reliably for back button, back arrow, swipe-back AND
  //                    popToTop, so every exit path now flushes.
  //  • blur          → still needed for the push-ON-TOP case (Reader → Settings/
  //                    Bookmarks), where the Reader is NOT removed from the stack
  //                    so beforeRemove does not fire, but reading has paused.
  //  • unmount       → final belt-and-suspenders fallback.
  useEffect(() => {
    const unsubFocus = navigation.addListener("focus", startSession);
    const unsubBeforeRemove = navigation.addListener("beforeRemove", saveSession);
    const unsubBlur = navigation.addListener("blur", saveSession);
    return () => {
      unsubFocus();
      unsubBeforeRemove();
      unsubBlur();
    };
  }, [navigation, startSession, saveSession]);

  // App background → save, foreground → restart. iOS passes through
  // "inactive" on the way out, and stays there while the app switcher is open
  // — where the app can be closed without ever reaching "background" — so the
  // sitting is saved so far there too. Android never reports "inactive".
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        saveSession();
      } else if (state === "inactive") {
        checkpoint();
      } else if (state === "active") {
        startSession();
      }
    });
    return () => subscription.remove();
  }, [saveSession, checkpoint, startSession]);

  // The failsafe save while the Reader is open. It does nothing while no
  // sitting is in progress; timers do not run in the background on Android,
  // which the background save above already covers.
  useEffect(() => {
    const timer = setInterval(checkpoint, READ_SAVE_EVERY_MS);
    return () => clearInterval(timer);
  }, [checkpoint]);

  // Unmount cleanup (e.g. hardware back). This also runs when the Reader swaps
  // to another bani in place — a pothi's Previous / Next, a navigate that only
  // changes its params, or scrolling from one bani into the next on a pothi read
  // whole — where no focus or blur fires: the bani being left is recorded, and
  // the one now on screen starts its own session.
  useEffect(() => {
    if (navigation.isFocused?.()) startSession();
    return () => {
      saveSession();
    };
  }, [navigation, saveSession, startSession]);
};

export default useReadingSession;
