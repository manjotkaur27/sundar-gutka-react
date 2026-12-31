import React, { useEffect } from "react";
import { AppState, Platform } from "react-native";
import ErrorBoundary from "react-native-error-boundary";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import SplashScreen from "react-native-splash-screen";
import Toast from "react-native-toast-message";
import { Provider } from "react-redux";
import notifee, { EventType } from "@notifee/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  getInitialNotification,
  getMessaging,
  onNotificationOpenedApp,
} from "@react-native-firebase/messaging";
import { PersistGate } from "redux-persist/integration/react";
import {
  createStore,
  STRINGS,
  logError,
  initializeCrashlytics,
  setCustomKey,
  FallBack,
  resetBadgeCount,
  navigateTo,
  initializePerformanceMonitoring,
  ConfirmDialogHost,
  OnboardingCarousel,
} from "@common";
import NetworkProvider from "./src/common/context/NetworkProvider";
import { TextScaleProvider } from "./src/common/context/TextScaleContext";
import ThemeProvider from "./src/common/context/ThemeProvider";
import useLanguageCheck from "./src/common/hooks/useLanguageCheck";
import useLocalAudioSwap from "./src/common/hooks/useLocalAudioSwap";
import useNowPlayingTap from "./src/common/hooks/useNowPlayingTap";
import useOfflinePlaybackGuard from "./src/common/hooks/useOfflinePlaybackGuard";
import useOfflineSyncToast from "./src/common/hooks/useOfflineSyncToast";
import useOnboardingTrigger from "./src/common/hooks/useOnboardingTrigger";
import usePothiSync from "./src/common/hooks/usePothiSync";
import useReminderRearm from "./src/common/hooks/useReminderRearm";
import useSsoSession from "./src/common/hooks/useSsoSession";
import useStorageMigration from "./src/common/hooks/useStorageMigration";
import startListeningRecorder from "./src/common/listeningRecorder";
import startNowPlayingProgress from "./src/common/nowPlayingProgress";
import useGlobalDownloadManager from "./src/common/services/globalDownloadManager";
import useAudioCatalogSync from "./src/common/services/useAudioCatalogSync";
import toastConfig from "./src/common/toastConfig";
import { TrackPlayerSetup } from "./src/common/TrackPlayerUtils";
import Navigation from "./src/navigation";
import usePothiQueueKeeper from "./src/Pothi/audio/usePothiQueueKeeper";
import useInAppUpdate from "./src/services/appUpdate/useInAppUpdate";
import useBaniDbV2Sync from "./src/services/banidbV2/useBaniDbV2Sync";
import useCustomThemesSync from "./src/services/customThemes/useCustomThemesSync";
import useDashboardSync from "./src/services/dashboard/useDashboardSync";
import { reportRecentExits } from "./src/services/diagnostics/exitReasons";
import usePushRegistration from "./src/services/push/usePushRegistration";
import useRemindersSync from "./src/services/reminders/useRemindersSync";
import useSettingsSync from "./src/services/settings/useSettingsSync";
import useSyncOutbox from "./src/services/sync/useSyncOutbox";
import useThemePresets from "./src/services/themePresets/useThemePresets";
import useRemoteThemesSync from "./src/services/themes/useRemoteThemesSync";
import useTukBookmarksSync from "./src/services/tukBookmarks/useTukBookmarksSync";

const { store, persistor } = createStore();
// Where the audio is goes on being saved for as long as it plays, whatever
// screen it came from — for the app's whole life, so not from a component.
startNowPlayingProgress(store);
// And so is the time it plays, for the listening history and the day's total;
// the store gives the speed it plays at.
startListeningRecorder(store);

/**
 * After redux-persist rehydrates the store, sync the localization library
 * with the persisted language. Without this, STRINGS stays on the default
 * locale (English) because redux-persist's REHYDRATE action does not
 * trigger the setLanguage action creator where STRINGS.setLanguage() lives.
 */
const handleBeforeLift = () => {
  const { language } = store.getState();
  if (language) {
    STRINGS.setLanguage(language);
  }
};

// Mounts Redux-dependent background services inside the Provider tree.
const GlobalServices = () => {
  useGlobalDownloadManager();
  useStorageMigration();
  useOfflinePlaybackGuard();
  useLocalAudioSwap();
  // A pothi playing on with its Reader closed follows the pothi as it changes.
  usePothiQueueKeeper();
  useOnboardingTrigger();
  useLanguageCheck();
  useOfflineSyncToast();
  useReminderRearm();
  // Push: registers this device's FCM token with the account, keeps its
  // topics current, and shows foreground messages. Mounted here so it runs
  // on every screen and before the user has opened anything.
  usePushRegistration();
  // Offers a newer version of the app: Play's in-app update on Android, the
  // App Store page on iOS. See services/appUpdate.
  useInAppUpdate();
  // Reading themes from the backend, merged over the bundled set on every
  // screen that resolves a theme.
  useRemoteThemesSync();
  useSsoSession();
  // A tap on the audio player's notification opens what is playing.
  useNowPlayingTap();
  // Offline audio parity: warms the manifest + lyrics caches for every audio
  // bani, so audio a user never opened online still plays offline. It went
  // missing from this list in a July commit that never mentioned it, and with
  // it every fresh install lost the eager cache entirely. It starts only after
  // the launch window (see AUDIO_CATALOG_SYNC_DELAY_MS), so it cannot compete
  // with the fresh-install DB seed it used to be blamed for.
  useAudioCatalogSync();
  // The "BaniDB v2" English, kept on disk while that translation source is on.
  useBaniDbV2Sync();
  // Account dashboard sync. Mounted HERE and not in DashboardScreen: on that
  // screen both the push and the restore only existed while it was mounted, so
  // signing in anywhere else never got the account's data up or down.
  useDashboardSync();
  // Account data that syncs per row — pothis, reminders and saved Tuks —
  // through the persisted outbox. Mounted here for the same reason as the
  // dashboard: a change made on any screen goes up whether or not that screen
  // stays open. The features register with the sync registry; the outbox
  // drains them.
  usePothiSync();
  useRemindersSync();
  useTukBookmarksSync();
  // Theme Builder themes and their photos, per theme. Registered before the
  // settings so a sync brings a theme in before the setting that applies it.
  useCustomThemesSync();
  // The curated background pictures: the server's catalog, and this phone's
  // files for the ones on its themes and behind Light and Dark.
  useThemePresets();
  // The person's preferences, per key, through the same outbox and the same
  // sync moments as reminders.
  useSettingsSync();
  useSyncOutbox();
  return null;
};

const App = () => {
  useEffect(() => {
    // Code to run on component mount
    SplashScreen.hide(); // Hide the splash screen once everything is loaded
  }, []); // The empty array causes this effect to only run on mount

  useEffect(() => {
    const setUserProperties = async () => {
      try {
        let userId = await AsyncStorage.getItem("analytics_user_id");
        if (!userId) {
          userId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
          await AsyncStorage.setItem("analytics_user_id", userId);
        }
        const { language } = store.getState();
        setCustomKey({
          user_id: userId,
          app_language: language || "en-US",
          platform: Platform.OS,
          device_type: Platform.isPad === true ? "tablet" : "phone",
        });
      } catch (err) {
        logError(err);
      }
    };
    setUserProperties();
  }, []);

  useEffect(() => {
    const runSetup = async () => {
      await initializeCrashlytics();
      // Straight after Crashlytics is up, and before anything heavy: asks the
      // system why the LAST process died. A Low Memory Killer reclaim leaves no
      // crash report at all, so without this a phone that keeps losing the app
      // is indistinguishable from one that never opened it.
      await reportRecentExits();
      await initializePerformanceMonitoring();
      await TrackPlayerSetup();
    };

    // Guard against OS-initiated background cold starts (service revival, FCM,
    // Bluetooth events). startForeground() is blocked in background-restricted
    // states on Android 12+, so we must not call setupPlayer() until the app is
    // actually in the foreground. On a normal launcher tap AppState is already
    // 'active' and we run immediately with no overhead.
    if (AppState.currentState !== "active") {
      const sub = AppState.addEventListener("change", (state) => {
        if (state === "active") {
          sub.remove();
          runSetup().catch(logError);
        }
      });
      return () => sub.remove();
    }

    runSetup().catch(logError);
    return undefined;
  }, []);

  useEffect(() => {
    // A reminder tapped while the app was fully closed is what launched it.
    // On Android notifee hands that tap over here; on iOS it arrives as a PRESS
    // on the foreground handler below, which is why notifee deprecates this
    // call there. navigateTo holds the destination until the navigator is ready.
    if (Platform.OS === "android") {
      notifee
        .getInitialNotification()
        .then((initial) => {
          if (!initial) return undefined;
          resetBadgeCount();
          return navigateTo(initial);
        })
        .catch(logError);
    }

    const unsubscribe = notifee.onForegroundEvent(async ({ type, detail }) => {
      resetBadgeCount();
      if (type === EventType.PRESS) {
        try {
          await navigateTo(detail);
        } catch (error) {
          logError(error);
        }
      }
    });

    return unsubscribe;
  }, []);

  // Taps on a notification the SYSTEM drew, rather than the app.
  //
  // notifee only reports presses on notifications it posted itself. A campaign
  // that carries a `notification` block is drawn by FCM while the app is away,
  // so notifee never sees it and its route was simply lost — the app opened
  // wherever it had been left. These two are the only handlers that hear about
  // it: `getInitialNotification` for a tap that launched the app from cold, and
  // `onNotificationOpenedApp` for one that brought it back from the background.
  //
  // The payload is reshaped into the notifee detail that navigateTo reads, so
  // one router serves every source: reminders, app-drawn campaigns and these.
  // The messageId goes along as the id: on iOS the tap that launched the app
  // reaches both handlers below, and navigateTo acts on it once.
  useEffect(() => {
    const messaging = getMessaging();
    const open = (remoteMessage) => {
      if (remoteMessage) {
        resetBadgeCount();
        navigateTo({
          notification: { id: remoteMessage.messageId, data: remoteMessage.data },
        }).catch(logError);
      }
    };
    const readInitial = () => getInitialNotification(messaging).then(open).catch(logError);

    // On Android, React Native Firebase reads the launching tap from the
    // current Activity, and on a cold start the JS can ask before React Native
    // has one: it logs "The current activity is not ready", answers null, and
    // the tap's route is lost. React Native records the Activity in the same
    // step that makes the app active (ReactContext.onHostResume), so asking
    // once AppState is active always finds it.
    let waitForActive = null;
    if (Platform.OS === "android" && AppState.currentState !== "active") {
      waitForActive = AppState.addEventListener("change", (state) => {
        if (state !== "active") return;
        waitForActive.remove();
        waitForActive = null;
        readInitial();
      });
    } else {
      readInitial();
    }
    const unsubscribe = onNotificationOpenedApp(messaging, open);
    return () => {
      waitForActive?.remove();
      unsubscribe();
    };
  }, []);

  return (
    // The gesture root the library asks for, at the top of the tree exactly once.
    //
    // It was missing, so every gesture outside a screen that mounted its OWN
    // root was dead — and a nested root is its own isolated tree, which is why
    // a swipe on Home could never reach a list that carried one. One root here
    // lets a gesture declared on a screen compose with the scrolling inside it.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Provider store={store}>
        <PersistGate loading={null} persistor={persistor} onBeforeLift={handleBeforeLift}>
          <NetworkProvider>
            <GlobalServices />
            <ThemeProvider>
              <TextScaleProvider>
                <ErrorBoundary onError={logError} FallbackComponent={FallBack}>
                  <SafeAreaProvider>
                    <Navigation />
                    <Toast config={toastConfig} />
                    <ConfirmDialogHost />
                    {/* Mounted last so the full-screen onboarding carousel stacks
                        above every screen when shown (first run + Revisit Tutorial). */}
                    <OnboardingCarousel />
                  </SafeAreaProvider>
                </ErrorBoundary>
              </TextScaleProvider>
            </ThemeProvider>
          </NetworkProvider>
        </PersistGate>
      </Provider>
    </GestureHandlerRootView>
  );
};

export default App;
