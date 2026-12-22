// The one place the Khalis SSO session tokens are read from / written to disk.
//
// SECURITY: never log a token. `logError` reports to Crashlytics, so a token
// in a log line becomes a token in a crash report. Log the *failure*, never the
// value. The raw tokens also never enter Redux — redux-persist writes plain,
// unencrypted AsyncStorage. Only the decoded claims go into state.
//
// The session is ONE Keychain item holding both tokens, so a refresh replaces
// the pair in a single write: there is never a moment where the access token
// on disk belongs to one refresh and the refresh token to another.

import * as Keychain from "react-native-keychain";
import AsyncStorage from "@react-native-async-storage/async-storage";
import constant from "../constant";
import { logError } from "../firebase/crashlytics";

const SERVICE = constant.SSO_KEYCHAIN_SERVICE;
// The PKCE verifier of a sign-in in progress. On disk, not in memory: Android
// can kill the app while the sign-in browser is up, and the sign-in then
// finishes in a fresh process.
const VERIFIER_SERVICE = `${SERVICE}_pkce`;
// Keychain entries are key/value pairs; the username half is unused here but
// required by the API, so it carries a fixed label.
const ACCOUNT = "khalis-sso-session";
const VERIFIER_ACCOUNT = "khalis-sso-pkce";

// iOS keeps Keychain items when an app is deleted, so a delete-and-reinstall
// would silently restore the previous user's session — a privacy surprise, and
// it desyncs against the app's own fresh-install handling. AsyncStorage *is*
// cleared on uninstall, so its emptiness is a reliable "this is a fresh
// install" signal.
const INSTALL_MARKER_KEY = "@sso_install_marker_v1";

// A new object for every call: the Keychain library writes defaults into the
// options it is given, and React Native freezes what it passes to native code,
// so a shared object would make every write after the first one throw.
const optionsFor = (service) => ({
  service,
  // No biometric ACCESS_CONTROL: the session is restored silently on every
  // launch, and a fingerprint prompt on cold start would be hostile.
  // AFTER_FIRST_UNLOCK still keeps the item unreadable while the device has
  // not been unlocked since boot. THIS_DEVICE_ONLY keeps it out of backups: a
  // refresh token restored onto another phone, or onto this one from an old
  // backup, is a copy the SSO has since replaced, and presenting it would read
  // as a stolen token and end the sign-in. (iOS only; Android Keystore keys
  // never leave the device.)
  accessible: Keychain.ACCESSIBLE.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
});

// Bumped on every write and clear. A refresh notes it before asking the SSO
// and saves its answer only if nothing changed meanwhile, so a sign-out (or a
// new sign-in) during a refresh is never undone by the refresh finishing.
let generation = 0;
export const tokenGeneration = () => generation;

// Builds that predate refresh tokens stored the bare access token; it still
// reads as a session, one without a refresh token.
const parseStored = (value) => {
  if (typeof value !== "string" || !value) return null;
  if (!value.startsWith("{")) return { accessToken: value, refreshToken: null };
  try {
    const stored = JSON.parse(value);
    if (typeof stored?.access !== "string" || !stored.access) return null;
    const refresh = typeof stored.refresh === "string" && stored.refresh ? stored.refresh : null;
    return { accessToken: stored.access, refreshToken: refresh };
  } catch (_) {
    return null;
  }
};

const readSession = async () => {
  try {
    const result = await Keychain.getGenericPassword({ service: SERVICE });
    // Resolves to `false` (not a rejection) when no entry exists.
    if (!result || !result.password) return null;
    return parseStored(result.password);
  } catch (err) {
    // A genuine Keychain failure (device locked, keystore invalidated by an OS
    // upgrade) must read as "signed out" rather than crash the launch path.
    logError(new Error(`SSO tokenStore.readSession failed: ${err?.message || err}`));
    return null;
  }
};

/** Store a session: its access token and, from an SSO that issues one, its refresh token. */
export const saveTokens = async ({ accessToken, refreshToken = null }) => {
  generation += 1;
  try {
    const value = JSON.stringify({ v: 1, access: accessToken, refresh: refreshToken || null });
    await Keychain.setGenericPassword(ACCOUNT, value, optionsFor(SERVICE));
    return true;
  } catch (err) {
    logError(new Error(`SSO tokenStore.saveTokens failed: ${err?.message || err}`));
    return false;
  }
};

export const readToken = async () => (await readSession())?.accessToken ?? null;

export const readRefreshToken = async () => (await readSession())?.refreshToken ?? null;

export const clearToken = async () => {
  generation += 1;
  try {
    await Keychain.resetGenericPassword({ service: SERVICE });
    return true;
  } catch (err) {
    logError(new Error(`SSO tokenStore.clearToken failed: ${err?.message || err}`));
    return false;
  }
};

export const savePendingVerifier = async (verifier) => {
  try {
    await Keychain.setGenericPassword(VERIFIER_ACCOUNT, verifier, optionsFor(VERIFIER_SERVICE));
    return true;
  } catch (err) {
    logError(new Error(`SSO tokenStore.savePendingVerifier failed: ${err?.message || err}`));
    return false;
  }
};

export const readPendingVerifier = async () => {
  try {
    const result = await Keychain.getGenericPassword({ service: VERIFIER_SERVICE });
    return result && result.password ? result.password : null;
  } catch (err) {
    logError(new Error(`SSO tokenStore.readPendingVerifier failed: ${err?.message || err}`));
    return null;
  }
};

export const clearPendingVerifier = async () => {
  try {
    await Keychain.resetGenericPassword({ service: VERIFIER_SERVICE });
  } catch (err) {
    logError(new Error(`SSO tokenStore.clearPendingVerifier failed: ${err?.message || err}`));
  }
};

/**
 * Drop any token that outlived an uninstall. Must run before the first
 * readToken() of the session.
 */
export const ensureInstallScopedToken = async () => {
  try {
    const marker = await AsyncStorage.getItem(INSTALL_MARKER_KEY);
    if (marker) return;
    await clearToken();
    await clearPendingVerifier();
    await AsyncStorage.setItem(INSTALL_MARKER_KEY, String(Date.now()));
  } catch (err) {
    logError(new Error(`SSO tokenStore.ensureInstallScopedToken failed: ${err?.message || err}`));
  }
};
