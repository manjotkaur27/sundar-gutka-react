import { useEffect } from "react";
import { Linking } from "react-native";
import { logError } from "../firebase/crashlytics";
import { NOW_PLAYING_TAP_URL, openNowPlaying } from "../rootNavigation";

const isNowPlayingTap = (url) => typeof url === "string" && url.startsWith(NOW_PLAYING_TAP_URL);

/**
 * A tap on the audio player's notification opens the bani or pothi that is
 * playing. On Android react-native-track-player launches the app with
 * NOW_PLAYING_TAP_URL as the intent's data: through getInitialURL when the tap
 * started the app's screen, as a `url` event when it was already up. iOS gives
 * no URL for the tap, so there it just brings the app forward.
 */
const useNowPlayingTap = () => {
  useEffect(() => {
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
