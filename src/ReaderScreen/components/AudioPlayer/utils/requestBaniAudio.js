import { Linking } from "react-native";
import { openInAppBrowser, trackAudioEvent, trackAudioLinkRequest } from "@common";

// The form a listener fills in to ask for a bani to be recorded.
export const AUDIO_REQUEST_FORM_URL = "https://forms.gle/N4YBdzfYGLAFsDMW7";

/**
 * Ask for a recording of a bani: both analytics events the team reads requests
 * from, then the form in the in-app browser, or the system browser when that
 * cannot open. The one flow for the single-bani player and the pothi, so a
 * request is counted the same way wherever it is made.
 */
const requestBaniAudio = async ({ title, baniID, baniLength }) => {
  await trackAudioEvent("requestAudioLink", title || "unknown");
  try {
    await trackAudioLinkRequest(title, baniID, baniLength);
    await openInAppBrowser(AUDIO_REQUEST_FORM_URL);
  } catch (_) {
    Linking.openURL(AUDIO_REQUEST_FORM_URL).catch(() => {});
  }
};

export default requestBaniAudio;
