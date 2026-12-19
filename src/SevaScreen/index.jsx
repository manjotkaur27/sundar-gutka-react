import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { View, Pressable, Linking, useWindowDimensions } from "react-native";
import { useSelector } from "react-redux";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useNavigation, useFocusEffect } from "@react-navigation/native";
import { themeForScreen } from "@theme/screenPalettes";
import { ScreenHeader, Spinner } from "@common/components/ui";
import {
  SafeArea,
  StatusBarComponent,
  CustomText,
  GradientDivider,
  useTheme,
  useThemedStyles,
  STRINGS,
  openInAppBrowser,
  trackSevaEvent,
} from "@common";
import { CloseIcon } from "../common/icons";
import { initExchangeRates } from "../services/exchangeRates";
import { getSevaConfig, markSevaSeen } from "../services/sevaConfig";
import { prewarmSevaMeans } from "../services/sevaMeans";
import createStyles from "./styles";
import { pickThemeHtml } from "./web/resolveSevaHtml";
import { createSevaActionHandler } from "./web/sevaBridge";
import { buildSevaContext } from "./web/sevaContext";
import { donationTypeOf, newFunnel, stepNameOf } from "./web/sevaFunnel";
import SevaWebView from "./web/SevaWebView";
import { buildBundledSevaDocument } from "./web/template";

/**
 * The Seva tab.
 *
 * The page itself is server-driven HTML/CSS (`/v2/seva/config` → `html`, one
 * document per theme) rendered as-is in a WebView — see web/SevaWebView and
 * docs/seva-web-contract.md. Without server HTML (offline before the first
 * fetch, or a document that fails), the bundled document — today's UI — is
 * shown instead.
 *
 * This screen keeps everything that must stay native: the header, loading the
 * config (exchange rates → config → markSevaSeen, unchanged), the per-visit
 * analytics funnel, and — through web/sevaBridge — the payment hand-off,
 * navigation and in-page analytics.
 */
const SevaScreen = () => {
  const { theme } = useTheme();
  // Seva's own colours, through the same role names — see theme/screenPalettes.
  const { c } = themeForScreen(theme, "seva");
  const styles = useThemedStyles(createStyles);
  const navigation = useNavigation();
  const { fontScale } = useWindowDimensions();
  const language = useSelector((state) => state.language);

  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState(null);
  const [error, setError] = useState(false);

  // Prevents concurrent open() calls (guards iOS where open() may not resolve on background)
  const isBrowserOpenRef = useRef(false);

  // ─── Analytics funnel (intent only) ────────────────────────────────────────
  // One object per VISIT, replaced on every focus (see below). The page's
  // in-page steps update it through the bridge; `opened` and
  // `checkout_abandoned` stay native, on focus and blur. Payment truth lives on
  // Qgiv — "payment_success" is intent, not a confirmed donation.
  const funnelRef = useRef(newFunnel());

  // Prewarm all four "Seva by other means" pages for the current language so a
  // single online visit to Seva caches every sub-page for later offline use.
  useEffect(() => {
    prewarmSevaMeans({ lang: language }).catch(() => {});
  }, [language]);

  // Sync the Seva config on EVERY open (screen focus) and on language change:
  //   • Online → re-fetches the latest Seva page from the server every time.
  //   • Offline, returning user → the LAST cached page.
  //   • Offline, brand-new user → the bundled document.
  // getSevaConfig implements that network → cache → bundled chain and never
  // throws. The spinner shows ONLY on the very first load; every re-open
  // refreshes SILENTLY. markSevaSeen() runs on every focus so the tab's version
  // dot clears the moment the page is opened.
  const hasLoadedRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      const isFirstLoad = !hasLoadedRef.current;
      (async () => {
        try {
          if (isFirstLoad) {
            setLoading(true);
            setError(false);
          }
          // Warm FX rates (from cache — fast) before resolving the config, so
          // the first context the page sees already has real local figures.
          await initExchangeRates();
          const cfg = await getSevaConfig(language);
          if (!active) return;
          setConfig(cfg);
          hasLoadedRef.current = true;
          markSevaSeen();
        } catch (err) {
          if (active && isFirstLoad) setError(true);
        } finally {
          if (active && isFirstLoad) setLoading(false);
        }
      })();
      return () => {
        active = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [language])
  );

  // Exposure on arrival; abandonment on leaving if the user never tapped
  // donate. Keyed on FOCUS, not mount: Seva is a tab and is not unmounted when
  // left, so a mount-scoped funnel recorded only the first visit.
  useFocusEffect(
    useCallback(() => {
      // A visit is the unit of the funnel: a fresh one each time, keeping only
      // the donation type the donor last chose.
      funnelRef.current = newFunnel(funnelRef.current.frequency);

      let onScreen = true;
      const STORAGE_KEY = "@seva_screen_opened";
      (async () => {
        let isFirstOpen = false;
        try {
          const stored = await AsyncStorage.getItem(STORAGE_KEY);
          if (stored === null) {
            isFirstOpen = true;
            await AsyncStorage.setItem(STORAGE_KEY, "1");
          }
        } catch (_) {
          // Non-critical — analytics fires without the flag if storage fails.
        }
        // The read is async, so a user who left again first would otherwise
        // have the visit reported after they had already gone.
        if (!onScreen) return;
        trackSevaEvent("opened", {
          is_first_open: isFirstOpen,
          donation_type: donationTypeOf(funnelRef.current.frequency),
        });
      })();

      return () => {
        onScreen = false;
        const funnel = funnelRef.current;
        // Abandoned only if the user left before the Qgiv handoff.
        if (!funnel.donated) {
          trackSevaEvent("checkout_abandoned", {
            last_step_reached: stepNameOf(funnel.maxStep),
            interacted: funnel.interacted,
            donation_type: donationTypeOf(funnel.frequency),
          });
        }
      };
    }, [])
  );

  // ─── Shared browser helper ─────────────────────────────────────────────────
  // There used to be an AppState listener that re-opened the browser on every
  // return to the foreground; it restarted a half-filled Qgiv form and is gone
  // (see common/inAppBrowser `showInRecents`).
  const openBrowserForUrl = useCallback(
    async (url) => {
      if (!url || isBrowserOpenRef.current) return;
      isBrowserOpenRef.current = true;
      try {
        await openInAppBrowser(url, { barColor: c.surface, controlColor: c.textPrimary });
      } finally {
        isBrowserOpenRef.current = false;
      }
    },
    [c.surface, c.textPrimary]
  );

  const openMeans = useCallback((page) => navigation.navigate("SevaMeans", { page }), [navigation]);

  const configRef = useRef(config);
  configRef.current = config;
  const onAction = useMemo(
    () =>
      createSevaActionHandler({
        getConfig: () => configRef.current,
        getFunnel: () => funnelRef.current,
        openBrowser: openBrowserForUrl,
        isBrowserOpen: () => isBrowserOpenRef.current,
        navigateToMeans: openMeans,
        track: trackSevaEvent,
      }),
    [openBrowserForUrl, openMeans]
  );

  const context = useMemo(
    () => buildSevaContext({ config, theme, lang: language, fontScale }),
    [config, theme, language, fontScale]
  );

  const serverHtml = useMemo(() => pickThemeHtml(config?.html, theme), [config?.html, theme]);
  const bundledHtml = useMemo(
    () => buildBundledSevaDocument({ lang: language, theme, title: STRINGS.SEVA }),
    [language, theme]
  );

  // Regular app bar: plain title + a close (✕) button that returns to Home.
  // The bar matches the page ground so there is no contrasting strip above
  // the divider.
  const headerBg = c.backgroundAlt;
  const { headerFg } = c;
  const renderHeader = () => (
    <ScreenHeader
      title={STRINGS.SEVA}
      surface={headerBg}
      titleVariant="title"
      showBorder={false}
      actions={
        <Pressable
          onPress={() => navigation.navigate("Home")}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel={STRINGS.CLOSE}
        >
          <CloseIcon size={theme.layout.header.closeIconSize} color={headerFg} />
        </Pressable>
      }
    />
  );

  // ─── Loading ───────────────────────────────────────────────────────────────
  if (loading) {
    return (
      <SafeArea backgroundColor={headerBg}>
        <StatusBarComponent backgroundColor={headerBg} />
        {renderHeader()}
        <GradientDivider />
        <View style={styles.centered}>
          <Spinner size="large" color={theme.c.accent} />
        </View>
      </SafeArea>
    );
  }

  // ─── Error / offline ──────────────────────────────────────────────────────
  if (error) {
    return (
      <SafeArea backgroundColor={headerBg}>
        <StatusBarComponent backgroundColor={headerBg} />
        {renderHeader()}
        <GradientDivider />
        <View style={styles.centered}>
          <CustomText style={styles.description}>{STRINGS.SEVA_LOAD_ERROR}</CustomText>
          <Pressable onPress={() => Linking.openURL("https://khalisfoundation.org/donate")}>
            <CustomText style={[styles.description, { color: theme.c.textBrand }]}>
              {STRINGS.SEVA_DONATE_DIRECTLY}
            </CustomText>
          </Pressable>
        </View>
      </SafeArea>
    );
  }

  // ─── Main screen ──────────────────────────────────────────────────────────
  return (
    <SafeArea backgroundColor={headerBg}>
      <StatusBarComponent backgroundColor={headerBg} />
      {renderHeader()}
      <GradientDivider />
      <SevaWebView
        html={serverHtml}
        fallbackHtml={bundledHtml}
        context={context}
        onAction={onAction}
        onOpenUrl={openBrowserForUrl}
        onOpenMeans={openMeans}
        backgroundColor={headerBg}
      />
    </SafeArea>
  );
};

export default SevaScreen;
