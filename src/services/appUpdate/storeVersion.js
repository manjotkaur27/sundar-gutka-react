import constant from "@common/constant";
import { logMessage } from "@common/firebase/crashlytics";

// The version the App Store is currently offering, for the iOS update prompt.
//
// iOS has no counterpart to Google Play's in-app update API, so the app asks
// Apple's public lookup endpoint for its own listing and compares versions
// itself. The lookup is keyed by the numeric App Store id the store link
// already uses, so no bundle-id lookup or extra native module is needed. The
// answer's `results[0].version` is the live store version ("7.0.0").
//   https://developer.apple.com/library/archive/documentation/AudioVideo/Conceptual/iTuneSearchAPI/LookupExamples.html
//
// The answer is cached on the device, on Apple's servers and on the CDN between
// them (it is sent with `max-age=86400`), so a phone could go a day without
// seeing a release. Apple's advice is a fresh timestamp on every request, which
// makes each one a new URL to every cache on the way.
//   https://developer.apple.com/forums/thread/836345
const LOOKUP_URL = `https://itunes.apple.com/lookup?id=${constant.APP_IOS_APP_ID}`;
const TIMEOUT_MS = 8000;

/**
 * Resolves `{ version, releasedAt, minimumOsVersion }` for the live store
 * build, or null when it cannot be read. `releasedAt` (epoch ms) and
 * `minimumOsVersion` are null when the store leaves them out.
 */
const fetchStoreVersion = async () => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${LOOKUP_URL}&t=${Date.now()}`, { signal: controller.signal });
    if (!res.ok) return null;
    const body = await res.json();
    const result = body?.results?.[0];
    const version = result?.version;
    if (typeof version !== "string" || !version) return null;
    const releasedAt = Date.parse(result.currentVersionReleaseDate);
    return {
      version,
      releasedAt: Number.isFinite(releasedAt) ? releasedAt : null,
      minimumOsVersion:
        typeof result.minimumOsVersion === "string" ? result.minimumOsVersion : null,
    };
  } catch (_) {
    // Offline, slow or blocked: no prompt this time, which is the right answer.
    logMessage("appUpdate: App Store lookup failed");
    return null;
  } finally {
    clearTimeout(timer);
  }
};

export default fetchStoreVersion;
