// When the app offers an update of itself — the pure half, so every rule is
// unit-tested and the platform code only has to act on the answer.
//
// The offer is a suggestion, never a gate: a user who says "not now" is left
// alone for DECLINE_COOLDOWN_DAYS for that same version, and a newer version
// than the one they declined is offered again straight away.

export const DECLINE_COOLDOWN_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

const parts = (version) =>
  String(version ?? "")
    .trim()
    .split(".")
    .map((p) => parseInt(p, 10));

/**
 * Whether `candidate` is a later dotted version than `current` ("7.1.0" over
 * "7.0.1", "7.0.10" over "7.0.9"). Missing parts count as 0, so "7.1" equals
 * "7.1.0". Anything unparseable is never newer: a malformed store answer must
 * not produce a prompt.
 */
export const isNewerVersion = (candidate, current) => {
  const a = parts(candidate);
  const b = parts(current);
  if (a.some(Number.isNaN) || b.some(Number.isNaN)) return false;
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x !== y) return x > y;
  }
  return false;
};

/**
 * iOS only: how long after an App Store release before it is offered. Apple's
 * lookup reports a new version before the binary reaches the store's CDNs,
 * which usually takes 6–24 hours, so an earlier prompt can open a store page
 * with nothing new on it. Siren, the reference iOS implementation, waits the
 * same one day by default.
 *   https://github.com/ArtSabintsev/Siren/blob/master/Sources/Managers/RulesManager.swift
 */
export const RELEASE_SETTLE_DAYS = 1;

/**
 * Whether a store release is old enough to offer. An unknown release date
 * does not hold the offer back: the field is optional, and a missing one must
 * not switch the prompt off for good.
 */
export const isReleaseSettled = (releasedAt, now = Date.now()) => {
  if (releasedAt == null || !Number.isFinite(Number(releasedAt))) return true;
  return now - Number(releasedAt) >= RELEASE_SETTLE_DAYS * DAY_MS;
};

/**
 * Whether this device's OS can install the store build. Offering an update
 * the device cannot take sends the user to a store page that refuses it. An
 * unknown minimum is not a reason to stay quiet.
 */
export const canInstallOn = (minimumOsVersion, osVersion) =>
  !minimumOsVersion || !isNewerVersion(minimumOsVersion, osVersion);

/**
 * Whether the user declined THIS version recently enough to be left alone.
 * `declined` is what was stored at the decline: `{ version, at }`.
 */
export const isDeclineActive = (declined, version, now = Date.now()) => {
  if (!declined || String(declined.version) !== String(version)) return false;
  const at = Number(declined.at);
  if (!Number.isFinite(at)) return false;
  return now - at < DECLINE_COOLDOWN_DAYS * DAY_MS;
};
