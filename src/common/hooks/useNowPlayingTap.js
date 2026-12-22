import { useEffect } from "react";
import { AppState, Linking, Platform } from "react-native";
import TrackPlayer, { State } from "react-native-track-player";
import { logError } from "../firebase/crashlytics";
import { NOW_PLAYING_TAP_URL, notificationTapCount, openNowPlaying } from "../rootNavigation";

const isNowPlayingTap = (url) => typeof url === "string" && url.startsWith(NOW_PLAYING_TAP_URL);

// How long after the app comes back a notification tap or a link that brought
// it back has to be reported, before the return is taken as one for the audio.
export const RETURN_SETTLE_MS = 400;

/**
 * iOS reports nothing for a tap on its Now Playing card: the app just comes
 * forward. So coming back from the background while the audio plays stands in
 * for the tap. The app's icon, the app switcher and unlocking the phone look
 * the same and open it too.
 *
 * Not when a notification or a link brought the app back, which open screens of
 * their own, and not from "inactive" alone, which is Control Center or a call
 * banner over the app.
 *
 * @returns {Function} stops it.
 */
const openOnReturn = () => {
  let links = 0;
  let timer = null;
  // Taps and links counted as the app went away; null while it has not been.
  let countWhenLeft = null;
  const count = () => links + notificationTapCount();

  const linkSub = Linking.addEventListener("url", () => {
    links += 1;
  });
  const appStateSub = AppState.addEventListener("change", (state) => {
    if (state === "background") {
      clearTimeout(timer);
      countWhenLeft = count();
      return;
    }
    if (state !== "active" || countWhenLeft === null) return;
    const before = countWhenLeft;
    countWhenLeft = null;
    // Something else opened the app, or it has been left again.
    const unless = () => count() !== before || countWhenLeft !== null;
    timer = setTimeout(async () => {
      try {
        if (unless()) return;
        const playback = await TrackPlayer.getPlaybackState().catch(() => null);
        if (playback?.state !== State.Playing && playback?.state !== State.Buffering) return;
        await openNowPlaying({ leaveIfInFront: true, unless });
      } catch (error) {
        logError(error);
      }
    }, RETURN_SETTLE_MS);
  });

  return () => {
    clearTimeout(timer);
    linkSub.remove();
    appStateSub.remove();
  };
};

/**
 * A tap on the audio player's notification opens the bani or pothi that is
 * playing. On Android react-native-track-player launches the app with
 * NOW_PLAYING_TAP_URL as the intent's data: through getInitialURL when the tap
 * started the app's screen, as a `url` event when it was already up. iOS gives
 * no URL for the tap, so there it goes by the app coming back (openOnReturn).
 */
const useNowPlayingTap = () => {
  useEffect(() => {
    if (Platform.OS === "ios") return openOnReturn();
    let cancelled = false;
    Linking.getInitialURL()
      .then((url) => {
        if (!cancelled && isNowPlayingTap(url)) return openNowPlaying();
        return undefined;
      })
      .catch(logError);
    const sub = Linking.addEventListener("url", ({ url }) => {
      if (isNowPlayingTap(url)) openNowPlaying().catch(logError);
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, []);
};

export default useNowPlayingTap;
