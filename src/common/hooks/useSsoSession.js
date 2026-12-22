import { useCallback, useEffect, useRef } from "react";
import { AppState, Linking } from "react-native";
import { useDispatch } from "react-redux";
import NetInfo from "@react-native-community/netinfo";
import { setAuthSession, clearAuthSession } from "../actions";
import { trackSsoEvent } from "../firebase/analytics";
import { logError } from "../firebase/crashlytics";
import STRINGS from "../localization";
import { applyAccountScope, switchAnalyticsAccount } from "../sso/accountScope";
import { RENEW_AHEAD_MS, isDueForRenewal, onSessionEnded, refreshSession } from "../sso/appTokens";
import { decodeJwtPayload, isTokenValid, toSessionUser } from "../sso/jwt";
import { consumeLoginRedirect } from "../sso/khalisSso";
import { onTokenRejected } from "../sso/sessionRejection";
import {
  readToken,
  readRefreshToken,
  clearToken,
  ensureInstallScopedToken,
} from "../sso/tokenStore";
import { showInfoToast } from "../toast";

// A 7-day token is far beyond setTimeout's useful range, and JS timers do not
// survive backgrounding anyway. Only arm a timer when the session falls due
// close enough to land inside a plausible single session; the AppState and
// network checks are the real backstop for everything longer.
const EXPIRY_TIMER_CEILING_MS = 24 * 60 * 60 * 1000;

// The claims of a stored token whether or not it has expired; null when the
// token is unreadable. A session that can renew stays signed in on an expired
// token while it cannot reach the SSO, so its claims are still what it shows.
const claimsOf = (token) => {
  const payload = decodeJwtPayload(token);
  return payload && payload.email && typeof payload.exp === "number" ? payload : null;
};

/**
 * Owns the Khalis SSO session for the whole app:
 *   - restores it from the Keychain on launch (no network — works offline),
 *   - catches the sundargutka://login redirect however it arrives,
 *   - renews it before its token expires, when it has a refresh token, and
 *     keeps it while offline until the renewal can happen,
 *   - renews it when the API refuses its token, if it can,
 *   - drops it when the SSO ends it, when the API refuses a token that cannot
 *     be renewed, or when a token without a refresh token (a sign-in from
 *     before refresh tokens) expires.
 *
 * Mounted once from GlobalServices in app.js, inside Provider + PersistGate.
 */
const useSsoSession = () => {
  const dispatch = useDispatch();
  const expiryTimer = useRef(null);
  // The latest session check, for the timer armed by beginSession to call.
  const checkSessionRef = useRef(null);
  // The refused token already dealt with. The other requests refused
  // alongside it report the same token, some only after it was dealt with
  // (their Keychain read was already under way), and must not renew or end
  // the session a second time.
  const refusedTokenRef = useRef(null);
  // The token that renewing after a refusal gave. The API refusing that one
  // too would only go round again, so it ends the session.
  const renewedTokenRef = useRef(null);

  const clearExpiryTimer = useCallback(() => {
    if (expiryTimer.current) {
      clearTimeout(expiryTimer.current);
      expiryTimer.current = null;
    }
  }, []);

  /**
   * Ends the session however it ended — an expiry, a token the API refused, a
   * token that will not decode, or a launch with nothing in the Keychain.
   *
   * The DATABASE detaches here; the PREFERENCES deliberately do not.
   *
   * Detaching is what makes "signed out" mean the same thing whichever way the
   * session ended. Without it an expiry left the previous account's SQLite file
   * open under signed-out chrome: the dashboard kept showing that account's
   * streak and calendar next to a "Sign in" button — a stranger's history on a
   * shared phone — and, worse, `switchAnalyticsAccount` reads whatever store is
   * open as unclaimed activity to hand the next person who signs in. From that
   * state a re-login doubled the account's own history and a different account
   * inherited all of it. Detaching restores the precondition that function is
   * written against; the guard inside it is the second line, not the first.
   *
   * Nothing is deleted. The account's file stays on disk and comes straight
   * back on the next sign-in, including anything not yet pushed.
   *
   * What is NOT done here, and why:
   *   purgeLocalUserData — resets the layout and cancels every reminder. An
   *     expiry is not a decision the user made, and losing your nitnem
   *     reminders because a token lapsed is a real cost for no benefit. The
   *     sync clocks and the outbox stay too, so whatever was waiting to be
   *     sent goes up when the same account signs back in.
   *   writeLastAccount   — the device still belongs to that account. Clearing
   *     it would make a LATER sign-in by someone else look like a first
   *     sign-in, which skips the preference purge and hands them the previous
   *     user's layout and reminders.
   */
  const endSession = useCallback(
    async ({ notify, reason = "expired" } = {}) => {
      clearExpiryTimer();
      await clearToken();
      // Before the session is announced, so no frame renders a signed-out
      // dashboard over the previous account's numbers.
      await switchAnalyticsAccount(null);
      dispatch(clearAuthSession());
      // `notify` is exactly the case of a session that ended under the user —
      // expired, or refused by the API — the silent way accounts are lost. A
      // clear on launch with no session to begin with is neither.
      if (notify) {
        trackSsoEvent("session_expired", { reason });
        showInfoToast(STRINGS.SESSION_EXPIRED);
      }
    },
    [dispatch, clearExpiryTimer]
  );

  const beginSession = useCallback(
    async (user, expiresAt, refreshable = false) => {
      clearExpiryTimer();

      // BEFORE the session is announced, not after. If this is a different
      // account from the one the on-device data belongs to, that data is wiped
      // first, so no frame ever renders the new user's name over the previous
      // user's streaks. Same account — including signing back in after an
      // expiry — is not a change and purges nothing.
      await applyAccountScope(user?.email, dispatch);

      dispatch(setAuthSession({ user, expiresAt }));

      if (!expiresAt) return;
      // A session that renews falls due a day before expiry; one that cannot
      // renew falls due at expiry, and the check then ends it.
      const remaining = (refreshable ? expiresAt - RENEW_AHEAD_MS : expiresAt) - Date.now();
      if (remaining > 0 && remaining <= EXPIRY_TIMER_CEILING_MS) {
        expiryTimer.current = setTimeout(() => {
          checkSessionRef.current?.();
        }, remaining);
      }
    },
    [dispatch, clearExpiryTimer]
  );

  // Restore on launch, then wire up the redirect, renewal and expiry listeners.
  useEffect(() => {
    let active = true;

    const beginFrom = (token, refreshable) => {
      const payload = claimsOf(token);
      return beginSession(toSessionUser(payload), payload.exp * 1000, refreshable);
    };

    /**
     * Bring the session up to date: on launch, on every return to the
     * foreground, when the network comes back, and when the timer says it is
     * due. Only the launch announces a session that is merely still fine.
     */
    const checkSession = async ({ atLaunch = false } = {}) => {
      const token = await readToken();
      if (!active) return;

      if (!token || !claimsOf(token)) {
        // "No session" and "corrupt entry" alike: clear and present as signed
        // out. No toast for a launch — the user did not just do anything, so an
        // unprompted message would confuse — and a signed-out user returning to
        // the app has nothing to end.
        if (atLaunch) await endSession();
        else if (token) await endSession({ notify: true });
        return;
      }

      const refreshable = Boolean(await readRefreshToken());
      if (!active) return;
      if (refreshable && isDueForRenewal(token)) {
        const result = await refreshSession();
        if (!active) return;
        if (result.status === "refreshed") {
          await beginFrom(result.accessToken, true);
          if (atLaunch) trackSsoEvent("session_restored");
          return;
        }
        // "ended": onSessionEnded below has already signed out. "superseded":
        // a sign-in or sign-out ran meanwhile and set the session itself.
        if (result.status === "ended" || result.status === "superseded") return;
        // "unavailable" (offline, or the SSO is unreachable): carry on below
        // with the token in hand. Renewal is tried again when the network
        // returns, on the next return to the foreground, and on the next launch.
      }

      // A session from before refresh tokens ends when its token does, as it
      // always has; one that can renew stays until the SSO itself ends it.
      if (!refreshable && !isTokenValid(token)) {
        if (atLaunch) await endSession();
        else await endSession({ notify: true });
        return;
      }
      if (!atLaunch) return;
      await beginFrom(token, refreshable);
      // A session picked up from the Keychain is NOT a sign-in and must not
      // inflate that funnel — it is how most launches by a signed-in user look.
      trackSsoEvent("session_restored");
    };
    checkSessionRef.current = checkSession;

    const handleUrl = async (url) => {
      const accepted = await consumeLoginRedirect(url);
      if (!active || !accepted) return;
      await beginSession(accepted.user, accepted.expiresAt, accepted.refreshable);
    };

    const run = async () => {
      // Must precede the first read: on iOS the Keychain survives an uninstall,
      // so a reinstall would otherwise resurrect the previous user's session.
      await ensureInstallScopedToken();
      if (!active) return;
      await checkSession({ atLaunch: true });

      // The redirect can arrive without openAuth's promise ever resolving —
      // Android may kill the app while the browser tab is foregrounded, in
      // which case the return URL cold-starts it and lands here instead.
      const initialUrl = await Linking.getInitialURL();
      if (initialUrl) await handleUrl(initialUrl);
    };

    run();

    const linkSub = Linking.addEventListener("url", ({ url }) => handleUrl(url));

    // Catches the common case a timer cannot: the app sat in the background
    // for days and the token fell due or quietly expired.
    const appStateSub = AppState.addEventListener("change", (state) => {
      if (state === "active") checkSession();
    });

    // A renewal that could not happen offline happens as soon as the network
    // is back. Only a change from offline to online counts, and the first
    // report (the state at subscription) is taken as the starting point.
    let online = true;
    const unsubscribeNetInfo = NetInfo.addEventListener((state) => {
      const nowOnline = state?.isConnected !== false && state?.isInternetReachable !== false;
      if (nowOnline && !online) checkSession();
      online = nowOnline;
    });

    // The SSO refused this device's refresh token — signed out everywhere, the
    // password changed, the account deleted, or 100 days unused. Whichever
    // request found out, the session ends here, once.
    const offSessionEnded = onSessionEnded(() => {
      if (active) endSession({ notify: true });
    });

    // The API refusing the token this session holds. The token's own expiry
    // is up to 7 days out, and until it came the app stayed signed in on
    // screen while every sync was refused — after a password change on
    // another device, say. A session with a refresh token renews: the SSO
    // either hands over a new token, or refuses the refresh token too and the
    // session ends (onSessionEnded above). One without ends here, as an
    // expiry does. A refusal of a token a newer sign-in or renewal has
    // already replaced is old news and does nothing.
    const unsubscribeRejection = onTokenRejected(async (rejected) => {
      if (rejected === refusedTokenRef.current) return;
      const token = await readToken();
      if (!active || !token || token !== rejected || rejected === refusedTokenRef.current) return;
      refusedTokenRef.current = rejected;
      try {
        if (rejected !== renewedTokenRef.current && (await readRefreshToken())) {
          const result = await refreshSession();
          if (!active) return;
          if (result.status === "refreshed") {
            renewedTokenRef.current = result.accessToken;
            await beginFrom(result.accessToken, true);
            return;
          }
          // "ended": onSessionEnded has signed out. "superseded": a sign-in or
          // sign-out ran meanwhile and set the session itself.
          if (result.status === "ended" || result.status === "superseded") return;
          if (result.status === "unavailable") {
            // The SSO could not be asked (offline, or down): no reason to sign
            // anyone out. The next refusal of this token asks again.
            refusedTokenRef.current = null;
            return;
          }
          // "none": the refresh token went meanwhile, so this cannot renew.
        }
        await endSession({ notify: true, reason: "rejected" });
      } catch (err) {
        // Not dealt with after all: the next refusal of this token tries again.
        refusedTokenRef.current = null;
        logError(new Error(`SSO session: handling a refused token failed: ${err?.message || err}`));
      }
    });

    return () => {
      active = false;
      checkSessionRef.current = null;
      linkSub.remove();
      appStateSub.remove();
      unsubscribeNetInfo();
      offSessionEnded();
      unsubscribeRejection();
      clearExpiryTimer();
    };
  }, [beginSession, endSession, clearExpiryTimer]);
};

export default useSsoSession;
