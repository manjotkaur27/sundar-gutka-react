import { useEffect, useRef, useCallback } from "react";
import { AppState } from "react-native";
import { logError, trackBaniCompleted } from "@common";
import {
  insertReadSession,
  upsertDailyActivity,
  incrementBaniReadCount,
  enqueueAnalyticsWrite,
} from "../../database/analytics";
import { requestPush } from "../../services/dashboard/syncSignal";
import { secondsPerDay, splitSpanByLocalDay } from "../../services/streakDays";
import { closeSitting, markSittingComplete, openSitting } from "../readingSittings";

const useReadingSession = ({ baniId, baniTitle, navigation }) => {
  // The sitting in progress: { baniId, start, completed, sitting }, or null.
  const sessionRef = useRef(null);

  // Synchronous — captures timestamps and queues DB work; returns instantly.
  const saveSession = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    sessionRef.current = null;

    const endTime = Date.now();
    closeSitting(session.sitting, endTime);
    const { start, completed } = session;
    const durationSeconds = Math.round((endTime - start) / 1000);
    if (durationSeconds <= 0) return;

    // Credited to the local day(s) the reading actually happened on, not the
    // one it was flushed on: a sitting that runs past midnight is split at the
    // boundary. Local rather than UTC so the day — and the year boundary the
    // "In Nitnem this year" total resets on — is the user's own, matching how
    // the dashboard reads dates back.
    const daySlices = secondsPerDay(splitSpanByLocalDay(start, endTime));
    enqueueAnalyticsWrite(async () => {
      try {
        await Promise.all([
          insertReadSession({
            bani_id: baniId,
            bani_title: baniTitle ?? null,
            start_time: start,
            end_time: endTime,
            duration_seconds: durationSeconds,
            completed,
          }),
          ...daySlices.map((slice) =>
            upsertDailyActivity({
              date: slice.date,
              reading_seconds_delta: slice.seconds,
              listening_seconds_delta: 0,
            })
          ),
          incrementBaniReadCount(baniId, baniTitle ?? null),
        ]);
        trackBaniCompleted(baniId, baniTitle, durationSeconds).catch(() => {});
        // Local totals just moved, so the cloud copy is stale. Fire-and-forget:
        // the sync hook debounces, so a sitting of several banis is one push.
        requestPush("reading-session");
      } catch (err) {
        logError(new Error(`useReadingSession save failed: ${err?.message || err}`));
      }
    });
  }, [baniId, baniTitle]);

  // The Reader reports the moment `readBaniId` is read through (readThrough).
  // The sitting counts as read from then on, wherever the reader scrolls
  // after. A report for any bani but the sitting's own — one that arrives as
  // the Reader moves from one bani to the next — is not this sitting's.
  const markRead = useCallback((readBaniId) => {
    const session = sessionRef.current;
    if (!session || session.completed || String(readBaniId) !== session.baniId) return;
    session.completed = true;
    markSittingComplete(session.sitting, Date.now());
  }, []);

  // No bani, no session: a pothi read whole has none until its page has loaded
  // and the Reader knows which bani the reader is in.
  const startSession = useCallback(() => {
    if (sessionRef.current || baniId == null) return;
    const start = Date.now();
    const session = { baniId: String(baniId), start, completed: false };
    // A listen to this bani heard through while the sitting is open, and not
    // already read through when the listen began, is the same paath: it
    // completes this sitting rather than counting again (readingSittings).
    session.sitting = openSitting(baniId, {
      now: start,
      isComplete: () => session.completed,
      credit: () => {
        session.completed = true;
      },
    });
    sessionRef.current = session;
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

  // App background → save, foreground → restart
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") {
        saveSession();
      } else if (state === "active") {
        startSession();
      }
    });
    return () => subscription.remove();
  }, [saveSession, startSession]);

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

  return { markRead };
};

export default useReadingSession;
