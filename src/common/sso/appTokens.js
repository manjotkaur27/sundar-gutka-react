// Refresh tokens from the Khalis SSO (POST /token): the sign-in code swapped
// for tokens, and the 7-day access token renewed before it lapses, so a person
// stays signed in for as long as they keep using the app. The SSO ends a
// sign-in left unused for 100 days, or when it is signed out everywhere, its
// password changes or the account is deleted.
//
// Every renewal returns a NEW refresh token and the old one stops working once
// the new one has been used, so presenting an old one again reads as theft and
// ends the sign-in. Hence one refresh at a time (single flight), and the new
// pair is stored in one write. A lost answer is safe: the old refresh token
// keeps working until its replacement is used.
//
// SECURITY: never log a token, a code or a verifier (see tokenStore.js).

import constant from "../constant";
import { logError, logMessage } from "../firebase/crashlytics";
import { getTokenExpiryMs, isTokenValid } from "./jwt";
import { clearToken, readRefreshToken, readToken, saveTokens, tokenGeneration } from "./tokenStore";

const TIMEOUT_MS = 15000;
// Renew a day before expiry, so the requests of a day's use never meet an
// expired token, and someone offline on the last day still has hours in hand.
export const RENEW_AHEAD_MS = 24 * 60 * 60 * 1000;

const formBody = (params) =>
  Object.entries(params)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");

const post = async (path, params) => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${constant.SSO_SERVICE_URL}${path}`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: formBody(params),
    });
    let json = null;
    try {
      json = await res.json();
    } catch (_) {
      // Not JSON (a proxy's error page): judged by the status alone.
    }
    return { status: res.status, json };
  } catch (_) {
    // Offline, or this app's own timeout. Common and not a fault.
    return { status: 0, json: null };
  } finally {
    clearTimeout(timer);
  }
};

/**
 * What an answer from /token means:
 *   ok          — a usable token pair
 *   rejected    — invalid_grant: the code or refresh token is dead for good
 *                 (used, expired, revoked, or the sign-in was ended)
 *   unavailable — anything else: offline, a timeout, a 5xx, an SSO without
 *                 /token. Try again later; never a reason to sign anyone out.
 */
const readGrant = ({ status, json }, what) => {
  if (status === 200) {
    const accessToken = json?.access_token;
    const refreshToken = json?.refresh_token;
    if (isTokenValid(accessToken, 0) && typeof refreshToken === "string" && refreshToken) {
      return { status: "ok", tokens: { accessToken, refreshToken } };
    }
    logError(new Error(`SSO ${what}: /token answered 200 without a usable token pair`));
    return { status: "unavailable" };
  }
  if (status === 400 && json?.error === "invalid_grant") return { status: "rejected" };
  if (status !== 0 && status !== 429 && status < 500) {
    logError(new Error(`SSO ${what}: /token answered ${status} ${json?.error || ""}`.trim()));
  } else if (status !== 0) {
    logMessage(`SSO ${what}: /token answered ${status}`);
  }
  return { status: "unavailable" };
};

/** Swap a sign-in code for tokens, and store them. */
export const exchangeSignInCode = async (code, verifier) => {
  const answer = await post("/token", {
    grant_type: "authorization_code",
    code,
    code_verifier: verifier,
    redirect_url: constant.SSO_LOGIN_REDIRECT,
  });
  const result = readGrant(answer, "sign-in");
  if (result.status !== "ok") return result;
  if (!(await saveTokens(result.tokens))) return { status: "unavailable" };
  return result;
};

const endedListeners = new Set();

/**
 * Called when the SSO refuses this device's refresh token: the sign-in is over
 * and the stored tokens are already gone. Returns an unsubscribe function.
 */
export const onSessionEnded = (listener) => {
  endedListeners.add(listener);
  return () => endedListeners.delete(listener);
};

const runRefresh = async () => {
  const generation = tokenGeneration();
  const refreshToken = await readRefreshToken();
  if (!refreshToken) return { status: "none" };

  const result = readGrant(
    await post("/token", { grant_type: "refresh_token", refresh_token: refreshToken }),
    "refresh"
  );
  // Signed out, or signed in afresh, while this was in flight: what is stored
  // now is newer than this answer, so the answer is dropped.
  if (generation !== tokenGeneration()) return { status: "superseded" };

  if (result.status === "rejected") {
    // Cleared here, once, before anyone is told — so a second caller cannot
    // present the dead token again and the session ends exactly once.
    await clearToken();
    endedListeners.forEach((listener) => listener());
    return { status: "ended" };
  }
  if (result.status !== "ok") return result;
  if (!(await saveTokens(result.tokens))) return { status: "unavailable" };
  return { status: "refreshed", accessToken: result.tokens.accessToken };
};

let refreshInFlight = null;

/**
 * Renew the session's tokens. Every caller during one renewal shares it, so
 * the refresh token is presented once. Resolves with a status:
 *   refreshed  { accessToken }
 *   ended      the SSO refused it; the session is over and cleared
 *   unavailable try again later (offline, timeout, server trouble)
 *   none       this session has no refresh token (an older sign-in)
 *   superseded the session changed while this ran
 */
export const refreshSession = () => {
  if (!refreshInFlight) {
    refreshInFlight = runRefresh().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
};

/** True when a token should be renewed now: within RENEW_AHEAD_MS of expiry. */
export const isDueForRenewal = (accessToken) => {
  const expiresAt = getTokenExpiryMs(accessToken);
  return expiresAt !== null && expiresAt - RENEW_AHEAD_MS <= Date.now();
};

/**
 * The access token for a request, renewed first when it is due. Null when
 * signed out. When renewal cannot happen right now (offline), the stored token
 * is returned as it is: the request fails or succeeds on its own, and the
 * session is renewed once the network is back.
 */
export const getAccessToken = async () => {
  const accessToken = await readToken();
  if (!accessToken || !isDueForRenewal(accessToken)) return accessToken;
  const result = await refreshSession();
  if (result.status === "refreshed") return result.accessToken;
  if (result.status === "ended") return null;
  if (result.status === "superseded") return readToken();
  return accessToken;
};

/**
 * Tell the SSO this device's refresh token is finished with. Best effort: a
 * sign-out never waits on it, and a failure only leaves a token that nobody
 * holds any more to expire on its own.
 */
export const revokeRefreshToken = async (refreshToken) => {
  if (!refreshToken) return;
  const { status } = await post("/token/revoke", { token: refreshToken });
  if (status !== 200) logMessage(`SSO revoke: /token/revoke answered ${status}`);
};
