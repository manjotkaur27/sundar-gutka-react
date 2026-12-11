// The users API refusing a token: the line between the requests made all over
// the app and the one hook that owns the session (useSsoSession).
//
// A 401 from khalis-users-api always means the sign-in service said no to the
// token: its password was changed on another device, its account is being
// deleted, or it lapsed. When the API cannot reach the sign-in service it
// answers 503, not 401 (JwtAuthGuard), so an outage never looks like this.
//
// Each client reports the token it was refused; the session decides whether
// that is still the token it holds. A refusal of a token a fresh sign-in has
// already replaced ends nothing.

import { logError } from "../firebase/crashlytics";

const listeners = new Set();

/**
 * Reports that the API refused `token`. Nothing is reported without one. A
 * listener that fails is logged and passed over: it runs inside the request
 * that was refused, and must not change what that request answers.
 */
export const reportTokenRejected = (token) => {
  if (!token) return;
  listeners.forEach((listener) => {
    try {
      listener(token);
    } catch (err) {
      logError(new Error(`sessionRejection: a listener failed: ${err?.message || err}`));
    }
  });
};

/** Calls `listener(token)` for every refused token. Returns the unsubscribe. */
export const onTokenRejected = (listener) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
