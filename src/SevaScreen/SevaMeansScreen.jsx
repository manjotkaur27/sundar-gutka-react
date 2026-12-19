import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { View, useWindowDimensions } from "react-native";
import { useSelector } from "react-redux";
import { themeForScreen } from "@theme/screenPalettes";
import PropTypes from "prop-types";
import { ScreenHeader, Spinner } from "@common/components/ui";
import {
  SafeArea,
  StatusBarComponent,
  GradientDivider,
  useTheme,
  useThemedStyles,
  STRINGS,
  openInAppBrowser,
} from "@common";
import { getSevaMeansPage } from "../services/sevaMeans";
import createStyles from "./sevaMeansStyles";
import { pickThemeHtml } from "./web/resolveSevaHtml";
import { createSevaActionHandler } from "./web/sevaBridge";
import { buildSevaContext } from "./web/sevaContext";
import { newFunnel } from "./web/sevaFunnel";
import SevaWebView from "./web/SevaWebView";
import { buildBundledMeansDocument } from "./web/template";

/**
 * A "Seva by other means" page — server-driven HTML/CSS
 * (`/v2/seva-means/:page` → `html`, one document per theme) rendered as-is in
 * the same WebView shell as the Seva page. Content is cached / falls back
 * offline by services/sevaMeans.js, and the bundled document stands in when
 * there is no server HTML. Only the header and its back button are native.
 * Links open in the in-app browser, `seva-means:` links open another sub-page.
 */

// Route page key → the header title shown before content (and its language) load.
const TITLE_KEYS = {
  social: "SEVA_SPREAD_WORD",
  coding: "SEVA_FOR_CODERS",
  qa: "SEVA_BY_TESTING",
  other: "SEVA_OTHER_OPPORTUNITIES",
};

const SevaMeansScreen = ({ route, navigation }) => {
  const { theme } = useTheme();
  const { c } = themeForScreen(theme, "seva");
  const styles = useThemedStyles(createStyles);
  const { fontScale } = useWindowDimensions();
  const language = useSelector((state) => state.language);

  const page = route?.params?.page;
  // Same bar as the Seva landing page; ScreenHeader colours its own title and
  // back arrow from `headerFg`, so only the ground is supplied here.
  const headerBg = c.backgroundAlt;

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const isBrowserOpenRef = useRef(false);

  const fetchPage = useCallback(
    async (isActive) => {
      setLoading(true);
      // Never rejects: network → cache → bundled (html: null).
      const res = await getSevaMeansPage({ page, lang: language });
      if (isActive && !isActive()) return;
      setData(res);
      setLoading(false);
    },
    [page, language]
  );

  useEffect(() => {
    let active = true;
    fetchPage(() => active);
    return () => {
      active = false;
    };
  }, [fetchPage]);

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

  // `push`, not `navigate`: a sub-page linking to another sub-page stacks on
  // top of it, so back returns to where the user was.
  const openMeans = useCallback(
    (next) => (next === page ? null : navigation.push("SevaMeans", { page: next })),
    [navigation, page]
  );

  // Sub-pages carry no donate widget: donate/track are refused.
  const funnelRef = useRef(newFunnel());
  const onAction = useMemo(
    () =>
      createSevaActionHandler({
        getConfig: () => null,
        getFunnel: () => funnelRef.current,
        openBrowser: openBrowserForUrl,
        isBrowserOpen: () => isBrowserOpenRef.current,
        navigateToMeans: openMeans,
        track: () => {},
        allowDonate: false,
      }),
    [openBrowserForUrl, openMeans]
  );

  const context = useMemo(
    () => buildSevaContext({ config: null, theme, lang: language, fontScale }),
    [theme, language, fontScale]
  );

  const bundled = useMemo(
    () => buildBundledMeansDocument({ page, lang: language, theme }),
    [page, language, theme]
  );
  const serverHtml = useMemo(() => pickThemeHtml(data?.html, theme), [data?.html, theme]);

  const title = data?.title || bundled.title || STRINGS[TITLE_KEYS[page]] || STRINGS.SEVA;

  return (
    <SafeArea backgroundColor={headerBg} edges={["bottom"]}>
      <StatusBarComponent backgroundColor={headerBg} />
      <ScreenHeader
        title={title}
        surface={headerBg}
        onBack={() => navigation.goBack()}
        backAccessibilityLabel={STRINGS.GO_BACK}
        showBorder={false}
      />
      <GradientDivider />
      <View style={styles.container}>
        {loading ? (
          <View style={styles.centered}>
            <Spinner size="large" color={c.accent} />
          </View>
        ) : (
          <SevaWebView
            html={serverHtml}
            fallbackHtml={bundled.html}
            context={context}
            onAction={onAction}
            onOpenUrl={openBrowserForUrl}
            onOpenMeans={openMeans}
            backgroundColor={headerBg}
          />
        )}
      </View>
    </SafeArea>
  );
};

SevaMeansScreen.propTypes = {
  route: PropTypes.shape({
    params: PropTypes.shape({ page: PropTypes.string }),
  }).isRequired,
  navigation: PropTypes.shape({
    goBack: PropTypes.func,
    push: PropTypes.func,
  }).isRequired,
};

export default SevaMeansScreen;
