import { useEffect, useRef } from "react";
import { AppState, NativeEventEmitter, NativeModules, Platform } from "react-native";
import { getVersion } from "react-native-device-info";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { showConfirm } from "@common/components/ConfirmDialog";
import { logError } from "@common/firebase/crashlytics";
import STRINGS from "@common/localization";
import { openOwnStoreListing } from "@common/rootNavigation";
import fetchStoreVersion from "./storeVersion";
import { canInstallOn, isDeclineActive, isNewerVersion, isReleaseSettled } from "./updatePolicy";

// Offers the user a newer version of the app, at most once per app session.
//
// ANDROID — Google Play's flexible in-app update (InAppUpdateModule). Play
// draws the "update available" dialog and downloads in the background; the
// app only has to ask for the restart that installs it, and per Google's
// guidance asks again on every return to the foreground until it is done,
// because a downloaded update otherwise just sits taking up storage.
//   https://developer.android.com/guide/playcore/in-app-updates/kotlin-java
//
// iOS — no such API exists. The App Store's own version is compared with this
// build's, and a newer one is offered with a dialog that opens the store page.
//
// A "not now" on either is remembered per version (see updatePolicy).

const DECLINED_KEY = "@app_update_declined_v1";
// Let the first screen settle before a dialog can appear over it.
const FIRST_CHECK_DELAY_MS = 4000;
const DOWNLOAD_IN_FLIGHT = ["pending", "downloading", "installing"];

// Read when used rather than at import, so it is the module the bridge has now.
const native = () => NativeModules.InAppUpdate;

const readDeclined = async () => {
  try {
    return JSON.parse(await AsyncStorage.getItem(DECLINED_KEY));
  } catch (_) {
    return null;
  }
};

const recordDecline = (version) =>
  AsyncStorage.setItem(DECLINED_KEY, JSON.stringify({ version, at: Date.now() })).catch(logError);

const askToRestart = () =>
  showConfirm({
    title: STRINGS.UPDATE_READY_TITLE,
    message: STRINGS.UPDATE_READY_BODY,
    confirmText: STRINGS.UPDATE_RESTART,
    cancelText: STRINGS.UPDATE_LATER,
    onConfirm: () => native().completeUpdate().catch(logError),
  });

const checkAndroid = async (offered) => {
  const info = await native().check();
  if (!info) return;
  if (info.installStatus === "downloaded") {
    askToRestart();
    return;
  }
  if (offered.current || info.availability !== "available" || !info.flexibleAllowed) return;
  // An update the user already accepted may still be downloading when the app
  // is reopened; its DOWNLOADED event will ask for the restart, so don't offer
  // it a second time.
  if (DOWNLOAD_IN_FLIGHT.includes(info.installStatus)) return;
  const version = info.availableVersionCode;
  if (isDeclineActive(await readDeclined(), version)) return;
  // Set before the dialog opens: Play's dialog is its own activity, so closing
  // it brings the app back to the foreground and runs this check again.
  // eslint-disable-next-line no-param-reassign
  offered.current = true;
  const result = await native().startFlexibleUpdate();
  if (result === "declined") await recordDecline(version);
};

const checkIOS = async (offered) => {
  if (offered.current) return;
  const store = await fetchStoreVersion();
  // A failed lookup is retried on the next foreground; an answer, whatever it
  // is, settles this session — one network call per session, not per resume.
  if (!store) return;
  // eslint-disable-next-line no-param-reassign
  offered.current = true;
  const { version: storeVersion, releasedAt, minimumOsVersion } = store;
  if (!isNewerVersion(storeVersion, getVersion())) return;
  if (!isReleaseSettled(releasedAt)) return;
  if (!canInstallOn(minimumOsVersion, String(Platform.Version))) return;
  if (isDeclineActive(await readDeclined(), storeVersion)) return;
  showConfirm({
    title: STRINGS.UPDATE_AVAILABLE_TITLE,
    message: STRINGS.UPDATE_AVAILABLE_BODY,
    confirmText: STRINGS.UPDATE_NOW,
    cancelText: STRINGS.UPDATE_LATER,
    onConfirm: () => openOwnStoreListing().catch(logError),
    onCancel: () => recordDecline(storeVersion),
  });
};

const useInAppUpdate = () => {
  const offered = useRef(false);

  useEffect(() => {
    const isAndroid = Platform.OS === "android";
    if (isAndroid && !native()) return undefined;
    const check = () => (isAndroid ? checkAndroid(offered) : checkIOS(offered)).catch(logError);

    const timer = setTimeout(check, FIRST_CHECK_DELAY_MS);
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") check();
    });
    // A download that finishes while the app is open asks for the restart then.
    const statusSub = isAndroid
      ? new NativeEventEmitter(native()).addListener("InAppUpdateStatus", ({ status }) => {
          if (status === "downloaded") askToRestart();
        })
      : null;

    return () => {
      clearTimeout(timer);
      appState.remove();
      statusSub?.remove();
    };
  }, []);
};

export default useInAppUpdate;
