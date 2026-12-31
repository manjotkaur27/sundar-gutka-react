import React, { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo } from "react";
import {
  AppState,
  Platform,
  View,
  Animated,
  NativeModules,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import { useDispatch, useSelector, useStore } from "react-redux";
import { bottomNavInset } from "@theme/components";
import { useReaderTheme, useWebViewReaderTheme } from "@theme/reader";
import PropTypes from "prop-types";
import { Spinner } from "@common/components/ui";
import WebViewUnavailable from "@common/components/WebViewUnavailable";
import { foldableTopSpace, useFoldableInsetTop } from "@common/deviceForm";
import useReadingSession from "@common/hooks/useReadingSession";
import { setNowPlaying } from "@common/nowPlaying";
import { baniItems, pothiReadKey } from "@common/pothi/model";
import { readerBanis, resolveBanis } from "@common/pothi/selectors";
import { createPothiReadThrough, scrolledIntoEnd } from "@common/readThrough";
import { flushPersistedState } from "@common/store";
import { useNavBarSurface } from "@common/systemBars";
import { useWebViewAvailable } from "@common/webViewAvailability";
import {
  constant,
  convertToUnicode,
  actions,
  logError,
  SafeArea,
  BottomNavigation,
  useTheme,
  useThemedStyles,
  StatusBarComponent,
  useBackHandler,
  showInfoToast,
  STRINGS,
  trackScrollProgress,
  trackNavBar,
} from "@common";
import AddToPothiSheet from "../Pothi/components/AddToPothiSheet";
import PothiBaniPicker from "../Pothi/components/PothiBaniPicker";
import PothiReaderAudio from "../Pothi/components/PothiReaderAudio";
import useFetchPothi from "../Pothi/hooks/useFetchPothi";
import {
  Header,
  AutoScrollComponent,
  AudioPlayer,
  PothiNavPill,
  ReaderScrollbar,
} from "./components";
import { isPreviewClip } from "./components/AudioPlayer/utils/audioDownloader";
import { useBookmarks, useFetchShabad } from "./hooks";
import createStyles from "./styles";
import { loadHTML } from "./utils";
import { barMotion } from "./utils/barMotion";
import { readerTopLayout } from "./utils/topLayout";

// How long the bars linger with no interaction before auto-hiding during
// auto-scroll or audio playback.
const BARS_IDLE_HIDE_MS = 4000;

// Window after a bookmark jump during which the iOS focus-restore below stands
// down, so it cannot scroll the reader back to where it was before Bookmarks
// was opened.
const BOOKMARK_JUMP_GRACE_MS = 1500;

// How long after a touch on the audio player the page report of that same
// touch is not allowed to move the chrome.
//
// The WebView is a full-screen native view UNDER the player, running its own
// touch detection that knows nothing about React Native, so a press on the
// player is seen TWICE: once by the player, and once by the page, which cannot
// tell the finger landed on something else and reports it as a tap on the bani.
//
// That echo is why pressing play revealed the header and pausing did not: pause
// also calls onHideBars(), which lands after the echo and wins, while play has
// nothing to push back with. Pause was never in control, it just had a
// counterweight — which is why it only worked when it happened to land last.
//
// onPlayerTouch fires only for touches that land on the player, so a report
// inside this window belongs to the same finger. It is the length of a press.
const PLAYER_TOUCH_ECHO_MS = 500;

// How long the page has to stay still before the line on screen is saved as
// the reading position.
const POSITION_SAVE_SETTLE_MS = 1000;

// A bani with no saved Tuks. One shared empty list, so the selector's answer
// does not change identity on every render.
const NO_TUKS = Object.freeze([]);

// React Native's own global. Read once here, so the dangling-underscore rule —
// which exists to stop US inventing such names — is waived in one place rather
// than at the JSX attribute, where a comment cannot go.
// eslint-disable-next-line no-underscore-dangle
const isDevBuild = Boolean(global.__DEV__);

const Reader = ({ navigation, route }) => {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  // How far the floating header covers the page.
  //
  // The header is absolutely positioned so it can slide away, which means the
  // top of the WebView viewport sits BEHIND it. A restore that scrolls an
  // element to "top of viewport" therefore parks that line under the header,
  // and the only way to read it is to scroll back up — which is what made a
  // freshly opened bani look like it had opened part-scrolled. Restores offset
  // by this instead.
  //
  // Built from the same two tokens as the header itself, so they cannot drift.
  //
  // A foldable's header gives back whatever of the fixed clearance its cutout
  // does not need (the inset is null everywhere else) — see deviceForm.js.
  const foldableInsetTop = useFoldableInsetTop();
  const headerTopClearance =
    foldableInsetTop === null
      ? theme.layout.header.topClearance
      : foldableTopSpace(foldableInsetTop, theme.layout.header.topClearance);
  const headerOverlayHeight = headerTopClearance + theme.layout.header.minHeight;
  // Read through a ref by the position restores; set below, once a pothi's
  // header has reported its height.
  const headerOverlayHeightRef = useRef(headerOverlayHeight);
  // The reading theme styles the Bani surface. `theme` above stays the app
  // appearance and still drives everything outside this screen.
  //
  // Its light/dark records take this ground from `c.backgroundAlt` — the same
  // role the Reader header and the rest of the app sit on — so following the app
  // keeps the Reader matching every other screen, exactly as before. `readerBg`
  // is the one value that feeds SafeArea, the status bar and the WebView, which
  // is why threading the theme through here reaches all three.
  const { theme: readerTheme } = useReaderTheme();
  // The same theme with a custom background image inline, for the WebView.
  const pageTheme = useWebViewReaderTheme(readerTheme);
  const isReaderDark = readerTheme.base === "dark";
  const readerBgColor = readerTheme.background.color;
  const bookmarkPosition = useSelector((state) => state.bookmarkPosition);
  const isAutoScroll = useSelector((state) => state.isAutoScroll);
  const isAudio = useSelector((state) => state.isAudio);
  const isAudioFeatureEnabled = useSelector((state) => state.isAudioFeatureEnabled);
  const isAudioFeatureOn = isAudioFeatureEnabled ?? true;
  const isTransliteration = useSelector((state) => state.isTransliteration);
  const fontSize = useSelector((state) => state.fontSize);
  const baniFontFace = useSelector((state) => state.baniFontFace);
  const isLarivaar = useSelector((state) => state.isLarivaar);
  const isLarivaarAssist = useSelector((state) => state.isLarivaarAssist);
  const isEnglishTranslation = useSelector((state) => state.isEnglishTranslation);
  const isPunjabiTranslation = useSelector((state) => state.isPunjabiTranslation);
  const isSpanishTranslation = useSelector((state) => state.isSpanishTranslation);
  const isHindiTranslation = useSelector((state) => state.isHindiTranslation);
  const isParagraphMode = useSelector((state) => state.isParagraphMode);
  const isVishraam = useSelector((state) => state.isVishraam);
  const vishraamOption = useSelector((state) => state.vishraamOption);
  // The saved reading position is read from the store, not subscribed to: only
  // this screen writes it, while reading, so a subscription would re-render the
  // whole Reader on every save for a value it already holds in its refs.
  const store = useStore();
  const isAudioSyncScroll = useSelector((state) => state.isAudioSyncScroll);
  const isPlayerDragging = useSelector((state) => state.isPlayerDragging);
  const { fontScale } = useWindowDimensions();

  const webViewRef = useRef(null);
  const { webView } = styles;
  const {
    title,
    id,
    titleUni,
    pothiBanis = null,
    pothi = null,
    autoplay = false,
    resumeAudio = null,
    startBani = null,
  } = route.params.params || {};
  // Read Pothi: every bani of a pothi on one page. `pothi` is
  // `{ id, title, banis }`, each bani `{ id, title, titleUni }`. Null when one
  // bani is being read. `autoplay` opens it with its audio playing.
  // `startBani` opens it in that bani: at the pothi's own place when that is
  // in the bani, else at the bani's first line.
  //
  // A user pothi's banis are read live from the store, as its own screen reads
  // them. The params are a snapshot from when the Reader was opened — reopened
  // from the player's notification, from when its audio started — so a bani
  // added or removed since would be missing, or still there, page and audio both.
  const storedPothi = useSelector((state) =>
    pothi ? (state.pothis?.folders ?? []).find((folder) => folder.id === pothi.id) : null
  );
  const baniList = useSelector((state) => state.baniList);
  const liveBanis = useMemo(
    () =>
      storedPothi && baniList?.length
        ? readerBanis(
            resolveBanis(
              baniItems(storedPothi).map((item) => item.baaniId),
              baniList
            )
          )
        : null,
    [storedPothi, baniList]
  );
  // Rebuilt only when the banis or their names change, so a store update that
  // leaves them as they were (a sync touching the pothi) does not reload the page.
  const liveBaniKey = liveBanis?.map((bani) => `${bani.id}:${bani.titleUni}`).join("|") ?? "";
  const currentPothi = useMemo(
    () => (pothi && liveBanis?.length ? { ...pothi, banis: liveBanis } : pothi),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the banis, not the array
    [pothi, liveBaniKey]
  );
  const readingPothi =
    currentPothi && Array.isArray(currentPothi.banis) && currentPothi.banis.length > 0
      ? currentPothi
      : null;
  const pothiBaniByKey = useMemo(
    () => new Map((readingPothi?.banis ?? []).map((bani) => [String(bani.id), bani])),
    [readingPothi]
  );
  const pothiOrder = useMemo(
    () => new Map((readingPothi?.banis ?? []).map((bani, index) => [String(bani.id), index])),
    [readingPothi]
  );
  // The bani of a pothi the reader is in: the page reports it as the line at
  // the top crosses from one bani into the next. Null until the pothi has
  // loaded, so no reading is credited to any bani before then.
  const [pothiBaniKey, setPothiBaniKey] = useState(null);
  const pothiBaniKeyRef = useRef(null);
  // The bani reading is credited to, and reported as the one last visited.
  const sessionBani = useMemo(() => {
    if (!readingPothi) return { id, title, titleUni };
    return pothiBaniKey === null ? null : pothiBaniByKey.get(pothiBaniKey) ?? null;
  }, [readingPothi, pothiBaniKey, pothiBaniByKey, id, title, titleUni]);
  // The bani of a pothi the reader is in, by name, for the header. None until
  // the page has said which.
  const pothiBaniTitle = useMemo(() => {
    const bani = readingPothi && pothiBaniKey !== null ? pothiBaniByKey.get(pothiBaniKey) : null;
    return bani ? bani.titleUni || convertToUnicode(bani.title || "") : null;
  }, [readingPothi, pothiBaniKey, pothiBaniByKey]);
  // Where the reading position is kept: under the bani, or for a pothi read
  // whole, under the pothi — one place on one long page.
  const positionKey = readingPothi ? pothiReadKey(readingPothi.id) : id;
  // The line saved as the bani's reading position (a one-item list). A pothi
  // read as one page has its own, kept on the pothi, so it shows only that.
  const savedTuks = useSelector((state) =>
    readingPothi ? NO_TUKS : state.tukBookmarks?.[String(id)] ?? NO_TUKS
  );
  const pothiSavedPosition = (readingPothi && storedPothi?.savedPosition) || null;
  // The player is up: the bani's, or for a pothi read whole, the pothi's.
  const isAudioActive = isAudioFeatureOn && isAudio;
  const pothiIndex = Array.isArray(pothiBanis)
    ? pothiBanis.findIndex((b) => String(b.id) === String(id))
    : -1;
  const prevPothiBani = pothiIndex > 0 ? pothiBanis[pothiIndex - 1] : null;
  const nextPothiBani =
    pothiIndex >= 0 && pothiIndex < pothiBanis.length - 1 ? pothiBanis[pothiIndex + 1] : null;
  // Previous / Next Bani sit above the nav while reading; auto-scroll and the
  // audio player take that place, so the buttons stand down for them.
  const showPothiNav = Boolean(prevPothiBani || nextPothiBani) && !isAutoScroll && !isAudioActive;
  // Their measured height, so the end of the page can scroll clear of them.
  const [pothiNavHeight, setPothiNavHeight] = useState(0);
  const onPothiNavLayout = useCallback((e) => {
    setPothiNavHeight(Math.ceil(e.nativeEvent.layout.height));
  }, []);
  // A bani OPENS with the header and the bottom navigation in place.
  //
  // A bani is reached from the home list, the Dashboard, a pothi, a search
  // result and a notification, and arriving with the chrome already gone left
  // no visible way back from any of them — the way out had to be discovered by
  // tapping the page. It is still a reading screen: a scroll down puts the bars
  // away, a scroll up or a tap brings them back, and auto-scroll and audio
  // still hide them once the screen has been left alone.
  //
  // The transform values below sit at their SHOWN positions on mount to match,
  // so this is where the screen settles rather than somewhere it animates to —
  // the bars do not slide in for a frame after the page has drawn.
  const [isHeader, toggleHeader] = useState(true);
  // Chrome up, the bar sits on the app's navy nav; chrome away, it sits on the
  // bani page, whose lightness is the reading theme's, not the app's. The Reader
  // slides the cluster off rather than unmounting it, so `isHeader` is what says
  // which of the two is actually down there.
  useNavBarSurface(isHeader ? false : !isReaderDark);
  const [viewLoaded, toggleViewLoaded] = useState(false);
  const [shouldNavigateBack, setShouldNavigateBack] = useState(false);
  const [dateKey, setDateKey] = useState(Date.now().toString());
  // Counter that increments on every WebView load — passed to AutoScrollComponent
  // so it can re-send the scroll command after a WKWebView remount (iOS drops
  // postMessages sent to a stale WebView instance).
  const [webViewLoadTick, setWebViewLoadTick] = useState(0);
  const [titleText, setTitleText] = useState(null);
  // Whether the add-to-pothi sheet is up. Signed out it never opens — see
  // handleAddToPothiPress.
  const [filing, setFiling] = useState(false);
  // Whether a pothi's "Go to a Bani" sheet is up.
  const [pickingBani, setPickingBani] = useState(false);
  const pothiBaniIds = useMemo(
    () => (readingPothi ? readingPothi.banis.map((bani) => Number(bani.id)) : []),
    [readingPothi]
  );
  const readSavedPosition = (entry) => {
    if (!entry) return { elementId: null, sequence: null };
    if (typeof entry === "string") return { elementId: entry, sequence: null };
    if (typeof entry === "object") {
      return { elementId: entry.elementId || null, sequence: entry.sequence || null };
    }
    return { elementId: null, sequence: null };
  };
  // Where a bani, or a pothi read as one page, opens: the line the reader saved
  // there with a long press, else where they last scrolled to. Both go to the
  // page with a saved line, and the page opens at whichever is further down
  // (see scrollToPosition in gutkaScript). Read to the end, the reader left
  // off at the end (`atEnd`); with no saved line that page starts again from
  // the top.
  //
  // A saved line is found by its verse id alone — ids hold across Bani Length
  // and paragraph mode, while a line's place number does not, and could land
  // on the wrong line. If the page does not have that line, the last scroll
  // position (`fallback`) takes over. A pothi's saved line also names its
  // bani, so the pothi opens in that bani. A saved line opens in the middle of
  // the screen (`center`), clear of the header and the bottom bar.
  const readOpeningPosition = (state, key) => {
    const stored = state.savePosition?.[key];
    const lastScrolled = readSavedPosition(stored);
    let saved = null;
    if (readingPothi) {
      const folder = (state.pothis?.folders ?? []).find((f) => f.id === readingPothi.id);
      if (folder?.savedPosition) {
        saved = { elementId: folder.savedPosition.verseId, baniId: folder.savedPosition.baniId };
      }
    } else {
      const savedLine = state.tukBookmarks?.[String(key)]?.[0];
      if (savedLine) saved = { elementId: savedLine.elementId, baniId: null };
    }
    if (!saved) return { ...lastScrolled, baniId: null, fallback: null, center: false };
    // Reaching the end stores a position with no line in it (saveScrollPosition).
    let fallback = null;
    if (lastScrolled.elementId || lastScrolled.sequence) fallback = lastScrolled;
    else if (stored && typeof stored === "object") fallback = { atEnd: true };
    return {
      elementId: String(saved.elementId),
      sequence: null,
      baniId: saved.baniId,
      fallback,
      center: true,
    };
  };
  const initialSaved = readOpeningPosition(store.getState(), positionKey);
  const currentElementIdRef = useRef(initialSaved.elementId);
  const currentSequenceRef = useRef(initialSaved.sequence);
  // While the page is still at its saved line: the pothi bani that line is in,
  // and where to go instead if the page does not have it. Cleared once the
  // reader moves.
  const openingBaniRef = useRef(initialSaved.baniId);
  const restoreFallbackRef = useRef(initialSaved.fallback);
  const centerSavedLineRef = useRef(initialSaved.center);

  const dispatch = useDispatch();
  // Opened from the audio player's notification (rootNavigation's
  // openNowPlaying): the player comes up, on the audio it already has. A pothi
  // does this in PothiReaderAudio. Changes on every tap.
  useEffect(() => {
    if (resumeAudio && !readingPothi) dispatch(actions.toggleAudio(true));
  }, [resumeAudio, readingPothi, dispatch]);
  // A tap on the audio player's notification brings this bani back while its
  // audio is in the player — the track is named as AudioPlayer names it below.
  // Its place is kept under the bani only for the Sevadar chosen for it: a
  // preview of another plays under the same name.
  const notificationTitle = titleUni || titleText;
  useEffect(() => {
    if (readingPothi || !isAudioActive || !notificationTitle) return;
    setNowPlaying(`bani-${id}`, {
      matches: (track) => !track.album && track.title === notificationTitle,
      screen: { kind: "bani", id, title, titleUni, pothiBanis },
      progressKeyFor: (track) =>
        String(store.getState().defaultAudio?.[id]?.id) === String(track.id) ? id : null,
      // Any of its Sevadars, a preview too, is listening to this bani. A
      // preview clip is the first 15 seconds of a recording under the
      // recording's own id, so it is marked: it never hears the bani through.
      listenFor: (track) => {
        const chosen = store.getState().defaultAudio?.[id];
        return {
          baniId: id,
          baniTitle: notificationTitle,
          audioId: track.id ?? null,
          artistId: String(chosen?.id) === String(track.id) ? chosen.artistID ?? null : null,
          artistName: track.artist ?? null,
          preview: isPreviewClip(track.url) || isPreviewClip(track.remoteUrl),
        };
      },
    });
  }, [readingPothi, isAudioActive, notificationTitle, id, title, titleUni, pothiBanis, store]);
  // Both are called, as hooks must be; each fetches nothing when it is not the
  // one reading.
  const singleBani = useFetchShabad(readingPothi ? null : id);
  const wholePothi = useFetchPothi(readingPothi ? readingPothi.banis : null);
  const { shabad, isLoading } = readingPothi ? wholePothi : singleBani;
  const { bottom: insetBottom } = useSafeAreaInsets();
  // Where the page starts and how far its first line sits below that. Fixed on
  // every phone that does not fold; a foldable gives back what its cutout does
  // not need. See topLayout.js.
  const { webViewTop, pageTopMargin } = readerTopLayout({
    foldableInsetTop,
    headerTopClearance: theme.layout.header.topClearance,
  });
  // The header can be taller than the fixed margins above allow for. The Font
  // Size setting scales the header with the text (title and row height, up to
  // 1.5x at Extra Large), so at a large size every bani's header outgrows them;
  // a long bani name can wrap to two lines; and a pothi read whole adds the
  // bani's name under its own. The header reports its height; whatever of it
  // the margins do not clear is added to the page's margin, so the first line
  // is not under the header. Where the header fits, nothing changes.
  const [headerHeight, setHeaderHeight] = useState(0);
  const headerExtra = Math.max(0, Math.ceil(headerHeight - (webViewTop + pageTopMargin)));
  const shownPageTopMargin = pageTopMargin + headerExtra;
  headerOverlayHeightRef.current = Math.max(headerOverlayHeight, Math.ceil(headerHeight));
  // The margin the HTML is built with, read through a ref so that a change to
  // it alone does not rebuild the page — see the setTopMargin effect below.
  const pageTopMarginRef = useRef(shownPageTopMargin);
  pageTopMarginRef.current = shownPageTopMargin;

  // Bottom-nav overlay footprint (nav height + the 5px progress track on top,
  // plus the bottom safe-area inset). The audio player is lifted by exactly
  // this much when the bars show so it clears the nav.
  //
  // The inset is part of the footprint because `BottomNavigation` pads it, so
  // the bar on screen is that much taller than its own height token whenever the
  // system navigation bar is drawn. Reading the token alone was correct only
  // while the app hid that bar and the inset was always zero; with the bar left
  // visible it under-measured the nav by the inset, which put the audio player
  // over the top of it and left the last line of bani behind it.
  //
  // `bottomNavInset` rather than the raw inset: on iOS the bar pads only up to
  // its cap, so adding all 34pt here would lift this chrome off the bar's top
  // edge by the 14 the cap trimmed. On Android the helper returns the inset
  // unchanged, so this is the same arithmetic it has always done.
  const navChromeHeight =
    theme.components.bottomNavigation.height + 5 + bottomNavInset(insetBottom);

  // Native-driver transforms (NOT a JS height animation) so toggling the bars
  // never resizes the flex WebView underneath — the reflow was the low-end-
  // Android jank source. navSlideAnim slides the nav overlay off-screen;
  // audioLiftAnim rides the audio player above the nav; progressLiftAnim lifts
  // the progress bar to sit on top of the nav when the bars are shown.
  //
  // Note what "down" means for the two lifted layers. Both are pinned at
  // `bottom: 0`, which is the bottom of the WINDOW, and the window is laid out
  // edge-to-edge — so 0 puts them UNDER the system navigation bar. That was
  // invisible while the app hid that bar, and it is why the progress track and
  // the audio player disappeared behind the three buttons the moment the app's
  // own bars auto-hid. They rest above it instead; the shown position stacks the
  // app's nav on top of that, which is what `navChromeHeight` already includes.
  const navSlideAnim = useRef(new Animated.Value(0)).current; // starts shown
  const navClusterHeightRef = useRef(0);
  // How far the two rest above the window bottom once the app's own bars are
  // hidden — the same clearance the bottom nav pads, and deliberately so: with
  // the bars up the track sits on the nav bar, and dropping to the line where
  // that bar's own bottom padding ends is what makes the two states look like
  // one bar moving rather than two positions.
  //
  // Android is unchanged: the whole navigation-bar inset, so neither layer lands
  // under the system buttons. iOS is capped, because there the inset is the home
  // indicator — an overlay, not an obstruction — and resting the full 34pt up
  // left a band of blank page below the progress track.
  const chromeRestLift = bottomNavInset(insetBottom);
  // Seeded where the bars being UP puts them, since that is how a bani opens:
  // the audio player clearing the nav, and the progress track sitting on it.
  // Seeding them at the resting lift instead would drop both to the page bottom
  // for a frame and then jump.
  const audioLiftAnim = useRef(new Animated.Value(-navChromeHeight)).current;
  const audioLift = useMemo(
    () => ({ transform: [{ translateY: audioLiftAnim }] }),
    [audioLiftAnim]
  );
  const progressLiftAnim = useRef(new Animated.Value(-(navChromeHeight - 5))).current;
  // The pothi buttons fade with the bars as they slide, rather than vanishing
  // the instant the bars start to go.
  const pothiNavOpacity = useRef(new Animated.Value(1)).current;

  // A layout effect, so the animation is handed to the native driver in the
  // same commit that flips `isHeader`. A plain effect runs after React lets the
  // frame paint, which held every show and hide back by that much.
  useLayoutEffect(() => {
    const distance = navClusterHeightRef.current || 300;
    const motion = barMotion(isHeader);
    const anim = Animated.parallel([
      Animated.timing(navSlideAnim, {
        toValue: isHeader ? 0 : distance,
        ...motion,
        useNativeDriver: true,
      }),
      Animated.timing(audioLiftAnim, {
        toValue: isHeader ? -navChromeHeight : -chromeRestLift,
        ...motion,
        useNativeDriver: true,
      }),
      Animated.timing(progressLiftAnim, {
        // Lift the progress bar onto the nav (nav height = navChromeHeight − 5px
        // track) when shown; drop it back to the bottom when they hide.
        toValue: isHeader ? -(navChromeHeight - 5) : -chromeRestLift,
        ...motion,
        useNativeDriver: true,
      }),
      Animated.timing(pothiNavOpacity, {
        toValue: isHeader ? 1 : 0,
        ...motion,
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    // Stop the native-driven animation when the screen unmounts (or isHeader
    // toggles) mid-flight. Left running, the native driver keeps updating props
    // on nodes whose backing Animated.Values may be dropped during teardown,
    // which crashes in PropsAnimatedNode.updateView with "Mapped property node
    // does not exist" (RN #12893 / #37267). Stopping first also prevents the old
    // and new animations overlapping on the same values across isHeader toggles.
    return () => anim.stop();
  }, [
    isHeader,
    navSlideAnim,
    audioLiftAnim,
    progressLiftAnim,
    pothiNavOpacity,
    navChromeHeight,
    chromeRestLift,
  ]);

  // ── Bar-visibility funnel + idle auto-hide ──────────────────────────────
  // Live state mirrored into refs so the stable (empty-dep) scheduler never
  // reads stale closures.
  const isHeaderRef = useRef(isHeader);
  const isAutoScrollRef = useRef(isAutoScroll);
  const isAudioActiveRef = useRef(isAudioActive);
  const barsIdleTimerRef = useRef(null);
  // True while the page rests at the very top or end of the bani, where the
  // bars stay up (see the "edge" message) and the idle auto-hide stands down.
  const atEdgeRef = useRef(false);

  useEffect(() => {
    isAutoScrollRef.current = isAutoScroll;
  }, [isAutoScroll]);
  useEffect(() => {
    isAudioActiveRef.current = isAudioActive;
  }, [isAudioActive]);

  // When the audio player last took a touch. See PLAYER_TOUCH_ECHO_MS.
  const playerTouchAtRef = useRef(0);
  const notePlayerTouch = useCallback(() => {
    playerTouchAtRef.current = Date.now();
  }, []);
  /** Whether a page message arriving now echoes a touch on the player. */
  const isPlayerEcho = useCallback(
    () => Date.now() - playerTouchAtRef.current < PLAYER_TOUCH_ECHO_MS,
    []
  );

  // Single mutation path for bar visibility — dedupes and fires analytics.
  const setBarsVisible = useCallback((visible, trigger) => {
    if (isHeaderRef.current === visible) return;
    isHeaderRef.current = visible;
    toggleHeader(visible);
    let mode = "reading";
    if (isAutoScrollRef.current) mode = "autoscroll";
    else if (isAudioActiveRef.current) mode = "audio";
    trackNavBar(visible, trigger, mode);
  }, []);

  const clearBarsIdleTimer = useCallback(() => {
    if (barsIdleTimerRef.current) {
      clearTimeout(barsIdleTimerRef.current);
      barsIdleTimerRef.current = null;
    }
  }, []);

  // While auto-scroll or audio is active and the bars are showing, hide them
  // after a period of no interaction. Any activity (touch/scroll/control tap)
  // restarts the countdown.
  const scheduleBarsIdleHide = useCallback(() => {
    clearBarsIdleTimer();
    if (
      (isAutoScrollRef.current || isAudioActiveRef.current) &&
      isHeaderRef.current &&
      !atEdgeRef.current
    ) {
      barsIdleTimerRef.current = setTimeout(() => {
        setBarsVisible(false, "auto_hide_idle");
      }, BARS_IDLE_HIDE_MS);
    }
  }, [clearBarsIdleTimer, setBarsVisible]);

  useEffect(() => {
    scheduleBarsIdleHide();
    return clearBarsIdleTimer;
  }, [isHeader, isAutoScroll, isAudioActive, scheduleBarsIdleHide, clearBarsIdleTimer]);

  // Animated progress value — driven by ref to avoid re-renders on every scroll tick
  const scrollProgressAnim = useRef(new Animated.Value(0)).current;
  // Measured width of the progress bar, so the fill animates a NUMERIC pixel
  // width (0 → barWidth) instead of a percentage string. Animated percentage
  // widths can fail to apply on first paint and render full-width — this avoids
  // that entirely (the fill is 0px until measured).
  const [progressBarWidth, setProgressBarWidth] = useState(0);
  // Fraction of the bani visible on screen (0-1], reported by the WebView on
  // layout and resize. Sizes the themed scroll indicator's thumb proportionally,
  // and hides it entirely when the whole bani already fits.
  const [visibleFraction, setVisibleFraction] = useState(1);
  // Latest scroll % (0-100) for analytics — updated on every WebView scroll message
  const scrollPercentRef = useRef(0);
  // Where the page was last reported, a position restore included, so the end
  // counts as reached only when the reader scrolls down into it — not when the
  // Reader opens at a saved position there, or the reader scrolls up from it.
  const lastPercentRef = useRef(0);

  // iPad scroll guard: blocks spurious WebView scroll events during and shortly
  // after screen transitions (Bookmarks → Reader). WKWebView can fire scroll-to-0
  // events both while backgrounded AND during the return transition animation.
  const iPadScrollGuardRef = useRef(false);

  // When the last bookmark jump was posted to the WebView. Tapping a bookmark
  // dispatches the position and pops back in one go, so the focus listener
  // below fires on the same commit as the jump — without this it restores the
  // pre-Bookmarks position and undoes it. iOS only, which is why bookmarks
  // looked broken there while working on Android: the whole listener is
  // skipped on Android.
  const bookmarkJumpAtRef = useRef(0);

  // Android cannot always create a WebView (provider disabled, uninstalled or
  // mid-update); mounting one then kills the process before any boundary sees
  // it. So the page is mounted only once the probe has said yes, and the notice
  // takes its place when the answer is no.
  const { available: webViewAvailable, recheck: recheckWebView } = useWebViewAvailable();
  // The audio player is laid out BELOW the page and lifted over it, so until
  // the page (or the notice in its place) is there to fill the screen, the
  // player sits at the top of it — a flash before it drops into place when the
  // Reader opens with the player up. It waits for the page instead.
  const pageReady = shabad.length > 0 && webViewAvailable !== null;

  const reachedEndRef = useRef(false);
  const saveDebounceRef = useRef(null);

  // Save element ID when leaving screen or app goes to background
  const saveScrollPosition = useCallback(() => {
    if (saveDebounceRef.current) {
      clearTimeout(saveDebounceRef.current);
      saveDebounceRef.current = null;
    }
    const elementIdToSave = currentElementIdRef.current;
    const sequenceToSave = currentSequenceRef.current;
    // Nothing to write when the store already holds this exact position: each
    // write persists the whole store, and a pause on the same line repeats it.
    const stored = store.getState().savePosition?.[positionKey];
    if (
      stored &&
      typeof stored === "object" &&
      (stored.elementId ?? null) === (elementIdToSave ?? null) &&
      (stored.sequence ?? null) === (sequenceToSave ?? null)
    ) {
      return;
    }
    if (elementIdToSave) {
      dispatch(actions.setPosition(elementIdToSave, positionKey, sequenceToSave));
    } else if (reachedEndRef.current) {
      dispatch(actions.setPosition(null, positionKey, null));
    }
  }, [dispatch, positionKey, store]);

  useEffect(() => {
    if (!sessionBani) return;
    dispatch(
      actions.setCurrentBani({
        id: sessionBani.id,
        title: sessionBani.title,
        titleUni: sessionBani.titleUni,
      })
    );
  }, [sessionBani]);

  // Every open is recorded, so Today's Nitnem can carry on the way the Nitnem
  // was last read: bani by bani, or as its pothi read whole (continueWay).
  useEffect(() => {
    dispatch(actions.setReaderOpened(positionKey));
  }, [dispatch, positionKey]);

  // A fresh bani starts at 0% progress. The Reader screen is REUSED across
  // banis (navigating to "Reader" swaps route.params without remounting), so
  // without this reset scrollPercentRef keeps the PREVIOUS bani's value, and
  // the next bani's scroll-depth event would report it. Reset the analytics ref
  // and the progress bar on id change.
  useEffect(() => {
    scrollPercentRef.current = 0;
    lastPercentRef.current = 0;
    atEdgeRef.current = false;
    scrollProgressAnim.setValue(0);
    // Back to "everything fits" until the new bani reports its own ratio, so the
    // previous bani's thumb size never briefly shows on this one.
    setVisibleFraction(1);
  }, [positionKey, scrollProgressAnim]);

  // Bottom inset for the WebView content. Whenever the bars are visible they
  // overlay the bottom navChromeHeight strip of the viewport, hiding the last
  // few lines — in reading mode the nav bar sits there, and in audio mode the
  // player lifts up by exactly navChromeHeight over it (see audioLiftAnim). The
  // amount covered is navChromeHeight in both modes, so reserve that much
  // scrollable space at the end of the content so the last line can scroll clear.
  // Re-applied on webViewLoadTick so it survives a WebView reload. Driven by
  // message (not baked into the HTML) so it never reflows/reloads the page.
  //
  // A pothi bani's Previous / Next buttons stand above the nav, so while they
  // show, their height and the gap under them are reserved too.
  const pothiNavReserve = showPothiNav && pothiNavHeight > 0 ? pothiNavHeight + theme.space.sm : 0;
  // Also sent with each position restore, which runs before webViewLoadTick:
  // without it the page is short by the inset then, and a line near the end
  // cannot scroll as far up as it should.
  const bottomInsetRef = useRef(0);
  bottomInsetRef.current = navChromeHeight + pothiNavReserve;
  useEffect(() => {
    if (!webViewRef.current) return;
    webViewRef.current.postMessage(
      JSON.stringify({ action: "setBottomInset", value: navChromeHeight + pothiNavReserve })
    );
  }, [navChromeHeight, pothiNavReserve, webViewLoadTick]);

  // A foldable's page margin follows its top inset, which changes when it is
  // folded or unfolded, and every page's follows its header (above). Sent by
  // message rather than rebuilt into the HTML: a rebuild reloads the page, and
  // the reload lost the reader's line. A one-line header on a phone that does
  // not fold keeps the fixed margin, so nothing is sent there; once the margin
  // has moved it is always sent, so a header that shrinks back is followed too.
  const topMarginMovedRef = useRef(false);
  if (foldableInsetTop !== null || shownPageTopMargin !== pageTopMargin) {
    topMarginMovedRef.current = true;
  }
  useEffect(() => {
    if (!topMarginMovedRef.current || !webViewRef.current) return;
    webViewRef.current.postMessage(
      JSON.stringify({ action: "setTopMargin", value: shownPageTopMargin })
    );
  }, [foldableInsetTop, shownPageTopMargin, webViewLoadTick]);

  // The header title, resolved the SAME way the bani list resolves its rows.
  //
  // It used to show the ASCII-mapped `gurmukhi` name whenever the bani font was
  // anything but Baloo, and for many banis that name is an abbreviation — the
  // list said "ਜਪੁਜੀ ਸਾਹਿਬ" while the Reader header said "ਜਪੁਜੀ". The Unicode
  // name is the full one, so it is preferred outright and the ASCII name is
  // converted when no Unicode name exists.
  //
  // This is header CHROME, not bani content: it renders in the header face like
  // every other screen's title rather than in the user's chosen bani font, which
  // is what made the ASCII form necessary in the first place.
  // Resolved the SAME way the bani list resolves its rows, and rendered in the
  // header face rather than the user's bani font.
  //
  // Not font-dependent. The old form fell back to the ASCII name whenever the
  // bani font was not Baloo, and the ASCII name is the abbreviated one for many
  // banis — so the header read "ਜਪੁਜੀ" where the list read "ਜਪੁਜੀ ਸਾਹਿਬ".
  //
  // The other half of this lives at the CALLERS: every screen that opens the
  // Reader must hand over a proper name. The dashboard's Continue and Explore
  // tiles used to pass the server's abbreviated `bani_title`, and because those
  // tiles only appear ONCE A BANI HAS BEEN READ, the header looked correct for
  // the first opening or two and then truncated — the later opens were coming
  // from a different screen.
  useEffect(() => {
    // A pothi's name is the one its list shows, already in the app's language.
    setTitleText(readingPothi ? readingPothi.title : titleUni || convertToUnicode(title));
  }, [readingPothi, titleUni, title]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      // Save position when component unmounts
      saveScrollPosition();
    };
  }, [saveScrollPosition]);

  useEffect(() => {
    const unsubscribeBlur = navigation.addListener("blur", () => {
      saveScrollPosition();
      // The scroll-depth event describes one bani; a pothi's page spans several.
      if (!readingPothi) {
        trackScrollProgress(id, titleUni || title, scrollPercentRef.current, isAudioSyncScroll);
      }
      // iPad: Activate scroll guard when leaving the screen. WKWebView can
      // trigger a layout recalculation that resets scrollY to 0 while the
      // Reader is backgrounded, then again during the return transition.
      if (Platform.OS === "ios") {
        iPadScrollGuardRef.current = true;
      }
    });

    return unsubscribeBlur;
  }, [navigation, saveScrollPosition, readingPothi, id, titleUni, title, isAudioSyncScroll]);

  // iPad: Restore WebView scroll position when returning from Bookmarks.
  // The scroll guard stays active for a grace period after focus so that
  // spurious scroll events fired during the transition animation are also
  // blocked. The guard is cleared after the WebView has had time to
  // process the scrollToPosition message.
  useEffect(() => {
    if (Platform.OS !== "ios") return undefined;

    const unsubscribeFocus = navigation.addListener("focus", () => {
      if (!iPadScrollGuardRef.current) return;

      // A bookmark jump is in flight — it is the position the user just asked
      // for, so leave it alone.
      const isBookmarkJump = Date.now() - bookmarkJumpAtRef.current < BOOKMARK_JUMP_GRACE_MS;

      // Restore position — the WebView may have scrolled to 0 while backgrounded
      if (webViewRef.current && currentElementIdRef.current && !isBookmarkJump) {
        const scrollMessage = {
          action: "scrollToPosition",
          topInset: headerOverlayHeightRef.current,
          elementId: currentElementIdRef.current,
          sequence: currentSequenceRef.current,
          fallback: restoreFallbackRef.current,
          center: centerSavedLineRef.current,
          bottomInset: bottomInsetRef.current,
        };
        webViewRef.current.postMessage(JSON.stringify(scrollMessage));
      }

      // Keep the guard active for 800ms to block scroll events that fire
      // during the navigation transition animation
      setTimeout(() => {
        iPadScrollGuardRef.current = false;
      }, 800);
    });

    return unsubscribeFocus;
  }, [navigation]);

  // Memoize WebView key to prevent unnecessary remounts
  const webViewKey = useMemo(() => {
    return `${positionKey}-${isParagraphMode}-${isLarivaar}-${isLarivaarAssist}-${isVishraam}-${vishraamOption}-${dateKey}`;
  }, [
    positionKey,
    isParagraphMode,
    isLarivaar,
    isLarivaarAssist,
    isVishraam,
    vishraamOption,
    dateKey,
  ]);

  // Memoize WebView source to prevent unnecessary remounts
  const webViewSource = useMemo(() => {
    return {
      html: loadHTML(
        shabad,
        isTransliteration,
        fontSize,
        baniFontFace,
        isEnglishTranslation,
        isPunjabiTranslation,
        isSpanishTranslation,
        isHindiTranslation,
        pageTheme,
        isLarivaar,
        pageTopMarginRef.current,
        fontScale
      ),
      baseUrl: Platform.OS === "ios" ? "./" : "",
    };
    // `readerTheme` is the dependency here, not the app theme — which is what
    // makes switching a reading theme repaint the Bani immediately, with no
    // restart and no WebView remount.
  }, [
    shabad,
    isTransliteration,
    fontSize,
    baniFontFace,
    isEnglishTranslation,
    isPunjabiTranslation,
    isSpanishTranslation,
    isHindiTranslation,
    pageTheme,
    isLarivaar,
    fontScale,
  ]);

  // Called by useBookmarks immediately before the jump is posted to the WebView.
  //
  // iOS ONLY, and deliberately so. Everything below exists to stop the focus
  // listener above — which does not run on Android — from undoing the jump, so
  // on Android there is nothing to protect against and nothing to change. The
  // position it records would be written moments later anyway, by the WebView's
  // own `scroll-elementId-` report; leaving Android on that path keeps this fix
  // to the platform that has the bug.
  const handleBookmarkJump = useCallback(
    (shabadID) => {
      if (Platform.OS !== "ios") return;

      const elementId = String(shabadID);
      // Paragraph mode merges several shabads into one row, so not every
      // bookmark id has an element of its own. If the WebView cannot land on it
      // there is no jump to protect and no new position to record.
      if (!shabad.some((item) => String(item.id) === elementId)) return;

      bookmarkJumpAtRef.current = Date.now();
      // The bookmark IS the new read position. Element ids in the rendered HTML
      // are these same item ids (see utils/index.js), so keep the saved
      // position in step — otherwise the next restore (backgrounding, a WebView
      // reload, the next focus) pulls the reader back to the paragraph they
      // were on before opening Bookmarks.
      currentElementIdRef.current = elementId;
      currentSequenceRef.current = null;
      openingBaniRef.current = null;
      restoreFallbackRef.current = null;
      centerSavedLineRef.current = false;
      dispatch(actions.setPosition(elementId, positionKey, null));
    },
    [dispatch, positionKey, shabad]
  );

  useBookmarks(webViewRef, shabad, bookmarkPosition, handleBookmarkJump);

  // Reading a pothi whole credits each of its banis as a single read of it
  // would: one reading session per bani, from when the reader enters it to
  // when they leave it. A bani counts as read once the reader scrolls down to
  // its last line, or on past it into a later one — the same "reached the end"
  // a single bani is held to (readThrough). Both are reported by the page
  // (pothi-bani-, pothi-end-), and neither by a position restore.
  const pothiReadThrough = useMemo(() => createPothiReadThrough(), []);
  const { markRead } = useReadingSession({
    baniId: sessionBani ? sessionBani.id : null,
    baniTitle: sessionBani ? sessionBani.titleUni || sessionBani.title : null,
    navigation,
  });

  const enterPothiBani = useCallback(
    (baniKey) => {
      if (!pothiOrder.has(baniKey)) return;
      const previous = pothiBaniKeyRef.current;
      if (previous === baniKey) return;
      // Marked before the switch, while the session open is still the one for
      // the bani being passed. Coming back into a bani starts a new sitting of
      // it, unread until it reaches the end again.
      const forward = previous !== null && pothiOrder.get(baniKey) > pothiOrder.get(previous);
      if (pothiReadThrough.enter(baniKey, previous, forward)) markRead(previous);
      pothiBaniKeyRef.current = baniKey;
      setPothiBaniKey(baniKey);
    },
    [pothiOrder, pothiReadThrough, markRead]
  );

  // Once the pothi has loaded, reading starts in the bani the page opens in:
  // the bani holding the saved position, or holding where the reader last
  // scrolled to, or the first bani. After that the page reports each move.
  useEffect(() => {
    if (!readingPothi || shabad.length === 0 || pothiBaniKeyRef.current !== null) return;
    // The bani a row of the pothi's page belongs to, or null if it has no such row.
    const baniOfRow = (rowId) => {
      const rowIndex =
        rowId == null ? -1 : shabad.findIndex((row) => String(row.id) === String(rowId));
      for (let index = rowIndex; index >= 0; index -= 1) {
        if (shabad[index].pothiBaniStart) return String(shabad[index].pothiBaniId);
      }
      return null;
    };
    // The bani the page opens in at its own place.
    const openingBaniKey = () => {
      const openingBani = openingBaniRef.current;
      if (openingBani !== null && pothiBaniByKey.has(String(openingBani))) {
        // The page opens where the reader left off instead of the saved line
        // when that is further down, so a later bani they left off in is where
        // reading starts. Entering the saved line's bani first would credit it
        // as read on the way past.
        const leftOff = restoreFallbackRef.current;
        const leftOffRow = leftOff?.atEnd ? shabad[shabad.length - 1].id : leftOff?.elementId;
        const leftOffBani = baniOfRow(leftOffRow);
        const leftOffLater =
          leftOffBani !== null && pothiOrder.get(leftOffBani) > pothiOrder.get(String(openingBani));
        return leftOffLater ? leftOffBani : String(openingBani);
      }
      return baniOfRow(currentElementIdRef.current) ?? String(readingPothi.banis[0].id);
    };
    const opening = openingBaniKey();
    // Asked to open in another bani: the page opens at that bani's first line
    // instead. The page has not loaded yet, so the restore it is sent once it
    // has (handleLoadEnd) goes there.
    const start = startBani === null ? null : String(startBani);
    const startRow =
      start !== null && start !== opening && pothiBaniByKey.has(start)
        ? shabad.find((row) => row.pothiBaniStart && String(row.pothiBaniId) === start)
        : null;
    if (startRow) {
      currentElementIdRef.current = String(startRow.id);
      currentSequenceRef.current = null;
      openingBaniRef.current = null;
      restoreFallbackRef.current = null;
      centerSavedLineRef.current = false;
      enterPothiBani(start);
      return;
    }
    enterPothiBani(opening);
  }, [readingPothi, shabad, enterPothiBani, pothiBaniByKey, pothiOrder, startBani]);

  // Handle app state changes
  useEffect(() => {
    let isMounted = true;
    const subscription = AppState.addEventListener("change", (state) => {
      if (!isMounted) return;

      if (state === "active") {
        // App came to foreground
      } else if (state === "background" || state === "inactive") {
        // App went to background or inactive (iOS app-switcher/force-quit) - save scroll position
        saveScrollPosition();
        flushPersistedState();
      }
    });

    return () => {
      isMounted = false;
      subscription.remove();
    };
  }, [saveScrollPosition]);

  // Load the opening position of the bani on screen, whenever that bani
  // changes (a pothi's Previous / Next swaps it in place). A bani never read,
  // or read to the end, with no saved line, starts from the top.
  useEffect(() => {
    reachedEndRef.current = false;
    const opening = readOpeningPosition(store.getState(), positionKey);
    currentElementIdRef.current = opening.elementId;
    currentSequenceRef.current = opening.sequence;
    openingBaniRef.current = opening.baniId;
    restoreFallbackRef.current = opening.fallback;
    centerSavedLineRef.current = opening.center;
  }, [positionKey, store]);

  const handleBackPress = useCallback(() => {
    saveScrollPosition();
    navigation.goBack();
    return true;
  }, [saveScrollPosition, navigation]);

  // Swaps the next or previous pothi bani into this Reader. No blur fires for
  // an in-place swap, so the bani being left records its position and progress
  // here, as leaving the screen would.
  const navigatePothiBani = useCallback(
    (target) => {
      if (!target) return;
      saveScrollPosition();
      trackScrollProgress(id, titleUni || title, scrollPercentRef.current, isAudioSyncScroll);
      navigation.setParams({
        params: {
          id: target.id,
          title: target.title,
          titleUni: target.titleUni,
          pothiBanis,
        },
      });
    },
    [saveScrollPosition, navigation, pothiBanis, id, titleUni, title, isAudioSyncScroll]
  );

  useBackHandler(handleBackPress);

  const handleBookmarkPress = useCallback(() => {
    navigation.navigate(constant.BOOKMARKS, { id });
  }, [navigation, id]);

  // Open signed out: the pothi the shabad is filed into lives on the device
  // until there is an account to carry it. See usePothiSync.
  const handleAddToPothiPress = useCallback(() => setFiling(true), []);

  const openBaniPicker = useCallback(() => setPickingBani(true), []);
  const closeBaniPicker = useCallback(() => setPickingBani(false), []);
  // A pothi's banis each keep their own bookmarks and saved Tuks; the one
  // picked opens on Bookmarks, and a line chosen there comes back to this page.
  const openPothiBaniBookmarks = useCallback(
    (bani) => navigation.navigate(constant.BOOKMARKS, { id: bani.id }),
    [navigation]
  );

  // The bani being read, in the shape the pothi model stores. `id` is coerced
  // because a route param can arrive as a string and every stored `baaniId` is
  // a number — a string would never match one and the sheet would show a bani
  // it already holds as unticked.
  const filingBani = useMemo(
    () => ({ id: Number(id), gurmukhi: title, gurmukhiUni: titleUni }),
    [id, title, titleUni]
  );

  // A long press on a line (gutkaScript) saves it as the reading position,
  // replacing the line saved before; a long press on the saved line removes
  // it. A single bani keeps one; a pothi read as one page keeps its own, on the
  // pothi, apart from its banis' — and it is always a line of one of its banis.
  const handleTukLongPress = useCallback(
    ({ elementId, baniId, sequence, tukText, translationText }) => {
      if (readingPothi) {
        const pothiBani = pothiBaniByKey.get(String(baniId));
        if (!pothiBani) return;
        const position = {
          baniId: Number(pothiBani.id),
          verseId: Number(elementId),
          sequence: Number(sequence) || null,
          savedAt: Date.now(),
        };
        const isSaved =
          pothiSavedPosition?.baniId === position.baniId &&
          pothiSavedPosition?.verseId === position.verseId;
        dispatch(actions.setPothiSavedPosition(readingPothi.id, isSaved ? null : position));
        showInfoToast(isSaved ? STRINGS.READING_POSITION_REMOVED : STRINGS.READING_POSITION_SAVED);
        return;
      }
      const tukBaniTitle = titleText || titleUni || title;
      const isSaved = savedTuks.some((b) => String(b.elementId) === String(elementId));
      const rawGurbani = tukText || "";
      const gurbani =
        baniFontFace !== constant.BALOO_PAAJI ? convertToUnicode(rawGurbani) : rawGurbani;
      const subText = translationText ? translationText.trim() : "";
      const preview = subText ? `${gurbani}\n${subText}` : gurbani;
      if (isSaved) {
        dispatch(actions.removeTukBookmark(id, elementId));
        showInfoToast(STRINGS.READING_POSITION_REMOVED);
        return;
      }
      dispatch(
        actions.addTukBookmark({
          baniId: id,
          baniTitle: tukBaniTitle,
          elementId,
          sequence: sequence || null,
          tukText: preview,
          savedAt: Date.now(),
        })
      );
      showInfoToast(STRINGS.READING_POSITION_SAVED);
    },
    [
      readingPothi,
      pothiBaniByKey,
      pothiSavedPosition,
      savedTuks,
      baniFontFace,
      dispatch,
      id,
      titleText,
      titleUni,
      title,
    ]
  );

  const handleMessage = useCallback(
    (message) => {
      const { data } = message.nativeEvent;
      // Top or end of the bani: the bars come back, whatever else is going on,
      // and stay there while the page rests at that edge. Checked first, so no
      // guard below can swallow it.
      //
      // The page decides what the end is — where it can scroll no further, with
      // the blank bottom inset in view — not the progress percentage. That
      // reaches 100% while the last lines are still where the returning nav bar
      // lands, so bringing the bars back on it covered them.
      if (data === "edge") {
        atEdgeRef.current = true;
        clearBarsIdleTimer();
        setBarsVisible(true, "scroll_edge");
        return;
      }
      if (isPlayerDragging) {
        return;
      }

      // GUARD: On iOS, navigating away (e.g. to Bookmarks) can trigger a WKWebView
      // layout recalculation that resets scrollY to 0. This fires spurious scroll
      // events both while backgrounded AND during the return transition animation.
      // The ref-based guard (set on blur, cleared 800ms after focus) blocks all
      // scroll-derived messages during this window.
      if (iPadScrollGuardRef.current) {
        if (
          data === "show" ||
          data === "hide" ||
          data.includes("scroll-elementId-") ||
          // The bani a pothi's page is in follows the same scroll, so a
          // spurious jump to the top must not move the reader to the first bani.
          data.startsWith("pothi-") ||
          // Let the position-restore progress fill through — it reflects an
          // intentional scrollIntoView after load, not a spurious transition
          // scroll-to-0, so the bar must still track the restored position.
          (data.startsWith("scroll-progress-") && !data.startsWith("scroll-progress-restore-"))
        ) {
          return;
        }
      }

      // The page's only structured message: a long press on a line.
      if (data.startsWith("{")) {
        let parsed = null;
        try {
          parsed = JSON.parse(data);
        } catch (_) {
          return;
        }
        if (parsed?.type === "tukLongPress" && parsed.elementId) handleTukLongPress(parsed);
        return;
      }

      // Handle UI messages. gutkaScript posts: "toggle" on a genuine tap,
      // "show"/"hide" on scroll up/down, and "activity" on any touch (to restart
      // the idle auto-hide countdown during auto-scroll/audio). setBarsVisible is
      // the single mutation path (dedupes + fires analytics).
      // A press on the audio player reaches BOTH the player and the page, and
      // the page reports it as a tap on the bani. Only the CHROME half of that
      // report is dropped: the floating player still grows on it, so the
      // transitions between the three player forms are exactly as they were.
      // Playing or pausing simply stops revealing the header and bottom bar.
      if (data === "toggle") {
        if (!isPlayerEcho()) {
          setBarsVisible(!isHeaderRef.current, "tap");
          scheduleBarsIdleHide();
        }
        dispatch(actions.bumpReaderTap());
      } else if (data === "activity") {
        scheduleBarsIdleHide();
      } else if (data === "show") {
        // Same rule for a scroll the player caused: starting playback with sync
        // scroll on scrolls the page, and an upward jump reads as a scroll up.
        if (isPlayerEcho()) return;
        setBarsVisible(true, "scroll_up");
        scheduleBarsIdleHide();
      } else if (data === "hide") {
        setBarsVisible(false, "scroll_down");
        // A scroll down also shrinks the floating audio player to its circle.
        // Its own counter rather than the player watching the bars go down: a
        // TAP hides those too, and a tap is supposed to GROW the player, so bar
        // visibility cannot tell the two gestures apart. See MinimizePlayer.
        dispatch(actions.bumpReaderScrollDown());
      } else if (data.includes("scroll-elementId-")) {
        // Capture element ID (and optional sequence) from WebView scroll events.
        // Only update refs here — do NOT dispatch to Redux on every scroll tick.
        // saveScrollPosition() reads these refs and dispatches on blur/unmount/background/debounce.
        const payload = data.split("scroll-elementId-")[1];
        const [rawElementId, seqPart] = payload.split("|seq-");
        openingBaniRef.current = null;
        restoreFallbackRef.current = null;
        centerSavedLineRef.current = false;
        if (!rawElementId || rawElementId === "null") {
          currentElementIdRef.current = null;
          currentSequenceRef.current = null;
          reachedEndRef.current = true;
        } else {
          currentElementIdRef.current = rawElementId;
          currentSequenceRef.current = seqPart || null;
          reachedEndRef.current = false;
        }
        if (saveDebounceRef.current) {
          clearTimeout(saveDebounceRef.current);
        }
        saveDebounceRef.current = setTimeout(() => {
          saveScrollPosition();
        }, POSITION_SAVE_SETTLE_MS);
        if (shouldNavigateBack) {
          navigation.goBack();
          setShouldNavigateBack(false);
        }
      } else if (data.startsWith("pothi-bani-")) {
        enterPothiBani(data.slice("pothi-bani-".length));
      } else if (data.startsWith("pothi-end-")) {
        // "pothi-end-<bani>-<0|1>": whether that bani's last line is on screen.
        const [baniKey, visible] = data.slice("pothi-end-".length).split("-");
        if (baniKey && pothiReadThrough.endShown(baniKey, visible === "1")) markRead(baniKey);
      } else if (data.includes("sequenceString-")) {
        const sequenceStringData = data.split("-")[1];
        dispatch(actions.setBookmarkSequenceString(sequenceStringData));
      } else if (data.startsWith("scroll-progress-restore-")) {
        // Visual-only: fill the bar to the restored scroll position WITHOUT
        // touching scrollPercentRef. Restoring a prior position must never count
        // as reading toward completion — scrollPercentRef resets to 0 on open and
        // catches up once the user actually scrolls. (Must be checked before the
        // generic scroll-progress- branch below, whose prefix this also matches.)
        const pct = parseFloat(data.split("scroll-progress-restore-")[1]);
        if (Number.isFinite(pct)) {
          lastPercentRef.current = Math.round(pct * 100);
          Animated.timing(scrollProgressAnim, {
            toValue: pct,
            duration: 0,
            useNativeDriver: false,
          }).start();
        }
      } else if (data.startsWith("scroll-progress-")) {
        const pct = parseFloat(data.split("scroll-progress-")[1]);
        if (Number.isFinite(pct)) {
          // width isn't transform-drivable, so this can't use the native driver —
          // fine here since it's an instant (duration: 0) set, not a tween.
          Animated.timing(scrollProgressAnim, {
            toValue: pct,
            duration: 0,
            useNativeDriver: false,
          }).start();
          const percent = Math.round(pct * 100);
          const previous = lastPercentRef.current;
          lastPercentRef.current = percent;
          scrollPercentRef.current = percent;
          // Scrolling down into the end reads the bani, for the rest of the
          // sitting. A pothi read whole scrolls as one page, so its banis go by
          // pothi-end- instead.
          if (!readingPothi && scrolledIntoEnd(previous, percent)) markRead(id);
          // Leaving the edge hands the bars back to the idle auto-hide.
          if (pct > 0 && pct < 1) atEdgeRef.current = false;
        }
      } else if (data.startsWith("scroll-ratio-")) {
        // What fraction of the bani fits on screen. Sizes the themed scroll
        // indicator's thumb and nothing else. Sent on layout and resize only,
        // never per scroll.
        const visible = parseFloat(data.split("scroll-ratio-")[1]);
        if (Number.isFinite(visible) && visible > 0) setVisibleFraction(visible);
      }
    },
    [
      dispatch,
      id,
      navigation,
      shouldNavigateBack,
      isPlayerDragging,
      setBarsVisible,
      scheduleBarsIdleHide,
      clearBarsIdleTimer,
      isPlayerEcho,
      saveScrollPosition,
      handleTukLongPress,
      enterPothiBani,
      readingPothi,
      markRead,
      pothiReadThrough,
    ]
  );

  const handleLoadStart = useCallback(() => {
    setTimeout(() => {
      toggleViewLoaded(true);
    }, 100);
  }, []);

  const syncBookmarkedTuksToWebView = useCallback(() => {
    if (!webViewRef.current?.postMessage) return;
    const savedIds = pothiSavedPosition
      ? [String(pothiSavedPosition.verseId)]
      : savedTuks.map((b) => String(b.elementId));
    webViewRef.current.postMessage(JSON.stringify({ bookmarkedTuks: savedIds }));
  }, [savedTuks, pothiSavedPosition]);

  useEffect(() => {
    if (viewLoaded) {
      syncBookmarkedTuksToWebView();
    }
  }, [viewLoaded, syncBookmarkedTuksToWebView]);

  const handleLoadEnd = useCallback(() => {
    syncBookmarkedTuksToWebView();
    // Scroll to saved element ID after WebView is fully loaded
    if (webViewRef.current && currentElementIdRef.current) {
      const scrollMessage = {
        action: "scrollToPosition",
        topInset: headerOverlayHeightRef.current,
        elementId: currentElementIdRef.current,
        sequence: currentSequenceRef.current,
        fallback: restoreFallbackRef.current,
        center: centerSavedLineRef.current,
        bottomInset: bottomInsetRef.current,
      };
      webViewRef.current.postMessage(JSON.stringify(scrollMessage));
    }

    // iPad fix: Disable the native iOS "tap status bar to scroll to top"
    // gesture on this WebView. On iPad, the touch target extends into the
    // app header, causing scroll resets when tapping back/title/bookmark.
    // Uses the custom WebViewScrollFixer native module (ios/WebViewScrollFixer.m)
    // so we don't need to patch react-native-webview.
    if (Platform.OS === "ios" && NativeModules.WebViewScrollFixer) {
      NativeModules.WebViewScrollFixer.disableScrollsToTop();
    }

    // Signal AutoScrollComponent that a fresh WebView is ready AFTER a short
    // delay so the scrollToPosition message above has time to execute in the
    // WebView. Without this, auto-scroll resumes from the top of the page.
    setTimeout(() => {
      setWebViewLoadTick((prev) => prev + 1);
    }, 500);
  }, [syncBookmarkedTuksToWebView]);

  const handleError = useCallback((syntheticEvent) => {
    const { nativeEvent } = syntheticEvent;
    logError(`Reader web View Error ${nativeEvent}`);
  }, []);

  const handleHttpError = useCallback((syntheticEvent) => {
    const { nativeEvent } = syntheticEvent;
    logError("HTTP error status code:", nativeEvent.statusCode);
  }, []);

  const reloadWebView = useCallback(() => {
    if (webViewRef.current) {
      // FEAT-06: Notify user and regenerate key — scroll restore happens in handleLoadEnd
      if (STRINGS.RELOADING_BANI) {
        showInfoToast(STRINGS.RELOADING_BANI);
      }
      setDateKey(Date.now().toString());
    }
  }, []);

  return (
    <SafeArea backgroundColor={readerBgColor} edges={["left", "right"]}>
      <StatusBarComponent backgroundColor={readerBgColor} />
      <Header
        title={titleText}
        subtitle={pothiBaniTitle}
        onHeightChange={setHeaderHeight}
        handleBackPress={handleBackPress}
        // Bookmarks and filing act on one bani — its sections and saved Tuks,
        // or filing it into a pothi. A pothi read whole asks which of its banis
        // to open Bookmarks for, and offers no filing.
        handleBookmarkPress={readingPothi ? openBaniPicker : handleBookmarkPress}
        handleAddToPothiPress={readingPothi ? null : handleAddToPothiPress}
        isHeader={isHeader}
      />
      {/* The same sheet the Folders tab opens, so filing a bani from the reader
          and filing one from a list are the one flow — including the "New
          Pothi" row that creates a pothi and drops this bani straight into it,
          without leaving the bani being read. */}
      <AddToPothiSheet visible={filing} onClose={() => setFiling(false)} bani={filingBani} />
      {readingPothi && (
        <PothiBaniPicker
          visible={pickingBani}
          baniIds={pothiBaniIds}
          onClose={closeBaniPicker}
          onPick={openPothiBaniBookmarks}
        />
      )}
      {isLoading && <Spinner size="small" color={theme.c.primary} />}
      {/* Don't mount the WebView until the shabad has loaded. Mounting on the
          initial empty shabad ([]) renders a placeholder page whose height equals
          the viewport, which the "not scrollable" check misreads as a completed
          read (false 100%) before the real content replaces it. Waiting also
          removes the wasteful empty→full WebView reload on every bani open. */}
      {webViewAvailable === false && <WebViewUnavailable onRetry={recheckWebView} />}
      {shabad.length > 0 && webViewAvailable && (
        <WebView
          key={webViewKey}
          webviewDebuggingEnabled={isDevBuild}
          javaScriptEnabled
          originWhitelist={["*"]}
          textZoom={100}
          onLoadStart={handleLoadStart}
          onLoadEnd={handleLoadEnd}
          ref={webViewRef}
          onError={handleError}
          onHttpError={handleHttpError}
          decelerationRate={0.998}
          scrollEnabled={!isPlayerDragging}
          bounces={false}
          overScrollMode="never"
          nestedScrollEnabled
          // Neither platform can give a THEMED scrollbar here:
          //   • Android draws the root scroller's bar itself, from a static app
          //     resource (colors.xml -> scrollbar_thumb), and never consults
          //     ::-webkit-scrollbar (crbug 40226034).
          //   • iOS offers only default/black/white on the UIScrollView
          //     indicator, and dropped custom CSS scrollbars in iOS 14.
          // So the native indicator is off on both and <ReaderScrollbar/> draws a
          // themed one over the top. An earlier attempt turned the native bar off
          // on Android expecting the CSS to take over — it does not, which left
          // no scrollbar at all.
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          onContentProcessDidTerminate={reloadWebView}
          // Android equivalent of onContentProcessDidTerminate above: when the
          // Chromium renderer process dies out-of-process, react-native-webview
          // returns true so Android doesn't kill our app — but the WebView is
          // dead and would otherwise sit blank. Reload it the same way an iOS
          // content-process death is already handled. (Cannot catch the
          // in-process/low-memory SIGBUS case — that tears down the whole
          // process before any JS handler can run.)
          onRenderProcessGone={reloadWebView}
          source={webViewSource}
          backgroundColor={readerBgColor}
          style={[
            webView,
            // Gated on the READING theme's base, not the app's: a dark reading
            // theme needs the same first-paint fade even in a light app.
            isReaderDark && { opacity: viewLoaded ? 1 : 0.1 },
            { backgroundColor: readerBgColor, marginTop: webViewTop },
          ]}
          onMessage={handleMessage}
        />
      )}
      {/* Themed scroll indicator. Drawn here rather than styled in CSS because
          neither platform lets a reading theme tint the real scrollbar — see the
          component for the detail. Rides scrollProgressAnim, the same signal the
          bottom progress bar already uses. */}
      {shabad.length > 0 && (
        <ReaderScrollbar
          progress={scrollProgressAnim}
          color={readerTheme.scrollbar.thumb}
          width={readerTheme.scrollbar.width}
          visibleFraction={visibleFraction}
          topInset={webViewTop}
          bottomInset={insetBottom + 10}
        />
      )}
      {showPothiNav && (
        <Animated.View
          testID="pothi-nav"
          pointerEvents={isHeader ? "box-none" : "none"}
          onLayout={onPothiNavLayout}
          style={[
            styles.pothiNavRow,
            {
              bottom: navChromeHeight + theme.space.sm,
              opacity: pothiNavOpacity,
              transform: [{ translateY: navSlideAnim }],
            },
          ]}
        >
          {prevPothiBani ? (
            <PothiNavPill bani={prevPothiBani} direction="previous" onPress={navigatePothiBani} />
          ) : (
            <View />
          )}
          {nextPothiBani ? (
            <PothiNavPill bani={nextPothiBani} direction="next" onPress={navigatePothiBani} />
          ) : null}
        </Animated.View>
      )}
      {readingPothi && (
        <PothiReaderAudio
          pothi={readingPothi}
          autoplay={autoplay}
          resumeAudio={resumeAudio}
          webViewRef={webViewRef}
          navigation={navigation}
          pageLoadTick={webViewLoadTick}
          pageReady={pageReady}
          liftStyle={audioLift}
          onActivity={scheduleBarsIdleHide}
        />
      )}
      {isAudioActive && !readingPothi && pageReady && (
        <Animated.View
          style={audioLift}
          // Touching the audio controls counts as activity — restart the idle
          // countdown so the bars (and the lifted player) don't drop mid-interaction.
          onTouchStart={scheduleBarsIdleHide}
          onTouchMove={scheduleBarsIdleHide}
        >
          <AudioPlayer
            baniID={id}
            title={titleText}
            notificationTitle={notificationTitle}
            webViewRef={webViewRef}
            isNavBarVisible={isHeader}
            // How far this whole wrapper DROPS when the bars hide: the lift
            // goes from -navChromeHeight to -chromeRestLift. The floating pill
            // rides inside it, so its drag floor has to reserve this or a pill
            // parked at the bottom while the bars are up leaves the screen with
            // them. See MinimizePlayer's release clamp.
            barsDrop={navChromeHeight - chromeRestLift}
            // Opening the full player from the circle must not bring the bars
            // back with it — the user asked for the controls, not the chrome.
            onHideBars={() => setBarsVisible(false, "player_expanded")}
            // Closing it gives them back: the player was what hid them.
            onShowBars={() => setBarsVisible(true, "player_closed")}
            // Any touch anywhere in the player, in any of its forms.
            onPlayerTouch={notePlayerTouch}
          />
        </Animated.View>
      )}
      {isAutoScroll && (
        <View
          testID="auto-scroll-bar-wrapper"
          // Hidden by opacity, NOT display:none. The speed slider measures its
          // track width from its own layout, and display:none lays it out at
          // zero width — which the slider stores as the track length. On the
          // next show it drew the thumb at the far left, read as 0%, and snapped
          // to the real speed a layout pass later, on every tap that brought
          // the chrome back. Keeping the box laid out keeps its width.
          //
          // Invisible has to mean untouchable and unannounced as well, so the
          // touch and accessibility props go with it.
          pointerEvents={isHeader ? "auto" : "none"}
          accessibilityElementsHidden={!isHeader}
          importantForAccessibility={isHeader ? "auto" : "no-hide-descendants"}
          style={[
            styles.autoScrollFixedView,
            {
              // Sits on top of the nav, so it clears exactly what the nav pads
              // — capped on iOS, the whole inset on Android.
              bottom: styles.autoScrollFixedView.bottom + bottomNavInset(insetBottom),
              opacity: isHeader ? 1 : 0,
            },
          ]}
        >
          <AutoScrollComponent
            shabadID={readingPothi ? Number(readingPothi.banis[0].id) : id}
            webViewRef={webViewRef}
            webViewLoadTick={webViewLoadTick}
            onActivity={scheduleBarsIdleHide}
          />
        </View>
      )}

      {/* Bottom nav overlay — pinned to the bottom, slid out via a single
          native-driver transform, so showing/hiding never resizes the WebView. */}
      <Animated.View
        onLayout={(e) => {
          const h = e.nativeEvent.layout.height;
          if (h > 0) {
            navClusterHeightRef.current = h;
            // Snap to the exact off-screen distance on first measure so the
            // initial hidden state lands precisely with no visible flash.
            if (!isHeader) navSlideAnim.setValue(h);
          }
        }}
        style={[styles.bottomChrome, { transform: [{ translateY: navSlideAnim }] }]}
      >
        <BottomNavigation activeKey={isAudioActive ? "Music" : "Read"} context="reader" visible />
      </Animated.View>

      {/* Reading-progress bar — a separate bottom-pinned layer that never hides.
          pointerEvents none so the thin bar never intercepts taps meant for the
          nav/mini-player beneath it. */}
      <Animated.View
        pointerEvents="none"
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          if (w > 0 && w !== progressBarWidth) setProgressBarWidth(w);
        }}
        style={[
          styles.scrollProgressBar,
          // Sits on the bottom edge of the Bani surface, so it takes the reading
          // theme's tint rather than the app's. Following the app resolves both
          // steps back to withAlpha(c.accent, …) — what the stylesheet sets.
          { backgroundColor: readerTheme.chrome.progressTrack },
          { transform: [{ translateY: progressLiftAnim }] },
        ]}
      >
        <Animated.View
          style={[
            styles.scrollProgressFill,
            { backgroundColor: readerTheme.chrome.progressFill },
            {
              width: scrollProgressAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [0, progressBarWidth],
                extrapolate: "clamp",
              }),
            },
          ]}
        />
      </Animated.View>
      {/* Ground behind the system navigation bar.
          
          Every other screen paints this by putting "bottom" in its root
          SafeArea's edges, which pads the inset and fills it with the screen's
          own background. The Reader cannot: its chrome — the nav overlay, the
          progress track, the audio player — is absolutely positioned against
          `bottom: 0`, which resolves to the SafeArea's PADDING box, so the pad
          would shift all three down a second time on top of the lifts they
          already carry.
          
          A plain strip does the same job without touching the layout. It takes
          the reading theme's ground, so the bar reads as the bottom of the page
          rather than a gap in it, and it sits under the chrome (zIndex 10) so
          the app's own nav still covers it when the bars are shown.

          It is `chromeRestLift` tall, not `insetBottom`: the strip is OPAQUE and
          covers the bottom of the WebView, so every point of it above where the
          progress track rests is a band of flat ground hiding the last line of
          bani. On Android the two are the same number and this is the strip it
          has always drawn. On iOS the track now rests at the capped lift, and
          the full-inset strip left 24pt of blank page above it — the gap between
          the text and the bar. Ending at the track keeps the page running right
          up to it, with ground below it exactly as before. */}
      {chromeRestLift > 0 && (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: chromeRestLift,
            backgroundColor: readerBgColor,
            zIndex: 5,
          }}
        />
      )}
    </SafeArea>
  );
};

Reader.propTypes = {
  navigation: PropTypes.shape().isRequired,
  route: PropTypes.shape().isRequired,
};

export default React.memo(Reader);
