import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linking, StyleSheet, View, useWindowDimensions } from "react-native";
import { WebView } from "react-native-webview";
import PropTypes from "prop-types";
import { Spinner } from "@common/components/ui";
import { logError } from "@common";
import { buildBridgeScript, emitScript, resolveScript } from "./bridgeScript";
import { prepareSevaHtml, SEVA_BASE_URL } from "./resolveSevaHtml";
import { routeSevaLink } from "./sevaBridge";

/** How long a server document gets to call SevaApp.ready() before the bundled one replaces it. */
export const READY_TIMEOUT_MS = 4000;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: { alignItems: "center", justifyContent: "center" },
});

/**
 * Renders a Seva page — complete server-driven HTML/CSS — in a WebView, exactly
 * as written, and connects it to the app.
 *
 * - The WebView fills the space it is given and is its own scroller: nothing
 *   is nested in a ScrollView, so there is no height to measure and mirror.
 * - Responsive: the page lays itself out at device width (a viewport is
 *   supplied if the page has none), and rotation, split screen and the
 *   system text size reach it as a resize event and `--font-scale`. The
 *   WebView's own text zoom is pinned at 100% so the two never stack.
 * - The page never navigates away from itself: every link is routed natively
 *   (sub-page, in-app browser, OS) by `routeSevaLink`.
 * - Fallback: when the server document cannot load or never says it is ready,
 *   the bundled document (today's UI) is shown instead, so the page is never
 *   blank and Donate always works.
 */
const SevaWebView = ({
  html = null,
  fallbackHtml,
  context,
  onAction,
  onOpenUrl,
  onOpenMeans,
  backgroundColor = undefined,
  testID = "seva-webview",
}) => {
  const webRef = useRef(null);
  const { width, height, fontScale } = useWindowDimensions();
  // Server document first; the bundled one once it has failed.
  const [useFallback, setUseFallback] = useState(!html);
  const [isReady, setIsReady] = useState(false);
  const readyRef = useRef(false);

  const doc = useFallback || !html ? fallbackHtml : html;

  // A new document (theme switch, language change, fresh fetch) starts over.
  useEffect(() => {
    setUseFallback(!html);
  }, [html]);
  useEffect(() => {
    readyRef.current = false;
    setIsReady(false);
  }, [doc]);

  // The bridge carries the context the page sees on first run. Deliberately NOT
  // keyed on `context`: a new script would remount the page; later contexts are
  // pushed in by the effect below instead.
  const contextRef = useRef(context);
  contextRef.current = context;
  const bridge = useMemo(() => buildBridgeScript(contextRef.current), [doc]); // eslint-disable-line react-hooks/exhaustive-deps

  // The bridge is written into the document itself, ahead of the page's own
  // scripts — the only ordering Android guarantees (see prepareSevaHtml).
  const source = useMemo(
    () => ({ html: prepareSevaHtml(doc || "", bridge), baseUrl: SEVA_BASE_URL }),
    [doc, bridge]
  );

  const inject = useCallback((script) => webRef.current?.injectJavaScript(script), []);

  // Every context change (currency resolved, rates landed, text size) reaches
  // the running page as a `context` event.
  useEffect(() => {
    if (isReady) inject(emitScript("context", context));
  }, [context, isReady, inject]);

  // Rotation / split screen / text size. The CSS reflows by itself; this is
  // for a page script that wants to know.
  useEffect(() => {
    if (isReady) inject(emitScript("resize", { width, height, fontScale }));
  }, [width, height, fontScale, isReady, inject]);

  // A server document that never calls SevaApp.ready() is treated as broken.
  useEffect(() => {
    if (useFallback || !html) return undefined;
    const timer = setTimeout(() => {
      if (!readyRef.current) {
        logError(new Error("Seva web: server document did not call SevaApp.ready()"));
        setUseFallback(true);
      }
    }, READY_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [doc, html, useFallback]);

  const fail = useCallback(
    (reason) => {
      logError(new Error(`Seva web: ${reason}`));
      if (!useFallback && fallbackHtml) setUseFallback(true);
    },
    [useFallback, fallbackHtml]
  );

  const onMessage = useCallback(
    async (event) => {
      let msg;
      try {
        msg = JSON.parse(event.nativeEvent.data);
      } catch (_) {
        return;
      }
      if (!msg || typeof msg.action !== "string") return;
      if (msg.action === "ready") {
        readyRef.current = true;
        setIsReady(true);
        return;
      }
      let result;
      try {
        result = await onAction({ action: msg.action, payload: msg.payload });
      } catch (_) {
        result = { ok: false, reason: "error" };
      }
      if (msg.id) inject(resolveScript(msg.id, result ?? { ok: true }));
    },
    [onAction, inject]
  );

  // Only the document's own first load runs inside the WebView. Everything a
  // tap or a script asks for is routed natively; iframes (an embedded video,
  // say) are the page's own business and load normally.
  const onShouldStartLoadWithRequest = useCallback(
    (req) => {
      const { url = "", isTopFrame = true } = req;
      if (!isTopFrame) return true;
      if (/^(about:|data:|file:)/i.test(url) || url === SEVA_BASE_URL) return true;
      return routeSevaLink(url, {
        openBrowser: onOpenUrl,
        navigateToMeans: onOpenMeans,
        openExternal: (u) => Linking.openURL(u).catch(() => {}),
      });
    },
    [onOpenUrl, onOpenMeans]
  );

  // `target="_blank"` / window.open on iOS.
  const onOpenWindow = useCallback(
    (e) => {
      routeSevaLink(e.nativeEvent.targetUrl, {
        openBrowser: onOpenUrl,
        navigateToMeans: onOpenMeans,
        openExternal: (u) => Linking.openURL(u).catch(() => {}),
      });
    },
    [onOpenUrl, onOpenMeans]
  );

  return (
    <View style={[styles.fill, { backgroundColor }]} testID={testID}>
      <WebView
        key={useFallback ? "bundled" : "server"}
        ref={webRef}
        source={source}
        originWhitelist={["*"]}
        javaScriptEnabled
        injectedJavaScriptBeforeContentLoaded={bridge}
        onMessage={onMessage}
        onShouldStartLoadWithRequest={onShouldStartLoadWithRequest}
        onOpenWindow={onOpenWindow}
        setSupportMultipleWindows={false}
        allowsBackForwardNavigationGestures={false}
        allowsLinkPreview={false}
        textZoom={100}
        automaticallyAdjustContentInsets={false}
        contentInsetAdjustmentBehavior="never"
        keyboardDisplayRequiresUserAction={false}
        hideKeyboardAccessoryView
        overScrollMode="never"
        bounces={false}
        showsHorizontalScrollIndicator={false}
        // Opaque from the first frame in the page's colour, so there is no
        // white flash before the document paints.
        style={[styles.fill, { backgroundColor, opacity: isReady ? 1 : 0 }]}
        containerStyle={{ backgroundColor }}
        onError={(e) => fail(`load error ${e.nativeEvent?.description || ""}`)}
        onHttpError={(e) => fail(`http ${e.nativeEvent?.statusCode}`)}
        onRenderProcessGone={() => fail("render process gone")}
        onContentProcessDidTerminate={() => webRef.current?.reload()}
        // A bundled document that never says ready is still shown, rather than
        // hiding the page behind the spinner for good.
        onLoadEnd={() => {
          if (useFallback || !html) {
            setTimeout(() => {
              if (!readyRef.current) setIsReady(true);
            }, 1500);
          }
        }}
      />
      {!isReady && (
        <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
          <Spinner size="large" />
        </View>
      )}
    </View>
  );
};

SevaWebView.propTypes = {
  /** The server document for the active theme; null renders the bundled one. */
  html: PropTypes.string,
  /** The bundled document (today's UI), always available. */
  fallbackHtml: PropTypes.string.isRequired,
  /** What the page sees as SevaApp.context. */
  context: PropTypes.shape({}).isRequired,
  /** Handles one SevaApp request; may return a promise. */
  onAction: PropTypes.func.isRequired,
  onOpenUrl: PropTypes.func.isRequired,
  onOpenMeans: PropTypes.func.isRequired,
  backgroundColor: PropTypes.string,
  testID: PropTypes.string,
};

export default SevaWebView;
