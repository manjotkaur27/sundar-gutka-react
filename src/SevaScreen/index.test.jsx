/* eslint-disable react/jsx-props-no-spreading */
/* eslint-env jest */
import React from "react";

import { act, render, waitFor, fireEvent } from "@testing-library/react-native";

import { buildQgivUrl, getSevaConfig, markSevaSeen } from "../services/sevaConfig";

import SevaScreen from ".";

// The Seva page is server HTML in a WebView; these tests drive it from the
// page's side of the bridge — the messages a document sends, the links it
// follows — and assert what the app does with them. The document's own
// behaviour (the widget script) is covered by web/bridgeScript.test.js.

// -------------------- MOCKS --------------------

let mockState;
jest.mock("react-redux", () => ({
  useDispatch: () => jest.fn(),
  useSelector: (selectorFn) => selectorFn(mockState),
}));

// Focus effects run on mount and can be re-run / cleaned up to simulate tab
// visits — Seva stays mounted in the tab navigator.
const mockFocusListeners = [];
const mockFocusCleanups = [];
const mockNavigation = { navigate: jest.fn() };
jest.mock("@react-navigation/native", () => {
  const ReactModule = require("react");
  return {
    useNavigation: () => mockNavigation,
    useFocusEffect: (cb) => {
      ReactModule.useEffect(() => {
        const cleanup = cb();
        mockFocusListeners.push(cb);
        const entry = typeof cleanup === "function" ? { run: cleanup } : null;
        if (entry) mockFocusCleanups.push(entry);
        return () => {
          const i = mockFocusListeners.indexOf(cb);
          if (i >= 0) mockFocusListeners.splice(i, 1);
          const j = entry ? mockFocusCleanups.indexOf(entry) : -1;
          if (j >= 0) {
            mockFocusCleanups.splice(j, 1);
            entry.run();
          }
        };
      }, [cb]);
    },
  };
});

// The WebView, reduced to what the screen hands it. The latest props are kept
// so a test can act as the page.
let mockWebView;
const mockInject = jest.fn();
jest.mock("react-native-webview", () => {
  const ReactModule = require("react");
  const { View } = require("react-native");
  const WebView = ReactModule.forwardRef((props, ref) => {
    mockWebView = props;
    ReactModule.useImperativeHandle(ref, () => ({
      injectJavaScript: mockInject,
      reload: jest.fn(),
    }));
    return <View testID="webview" />;
  });
  return { WebView };
});

jest.mock("react-native-device-info", () => ({ getVersion: () => "7.1.0" }));

const mockOpenInAppBrowser = jest.fn(() => Promise.resolve());
const mockTrackSevaEvent = jest.fn();
const mockLogError = jest.fn();

jest.mock("@common", () => {
  const { View, Text } = require("react-native");
  const buildTheme = () => ({
    mode: "light",
    c: require("@theme/semanticColors").light,
    layout: require("@theme/layout").default,
    typography: {
      fonts: { balooPaaji: "BalooPaaji2-Regular", balooPaajiSemiBold: "BalooPaaji2-SemiBold" },
    },
  });
  return {
    SafeArea: (props) => <View {...props} />,
    StatusBarComponent: () => null,
    GradientDivider: () => null,
    CustomText: (props) => <Text {...props} />,
    useTheme: () => ({ theme: buildTheme() }),
    useThemedStyles: (createStyles) => createStyles(buildTheme()),
    STRINGS: {
      SEVA: "Seva",
      CLOSE: "Close",
      SEVA_LOAD_ERROR: "Could not load Seva.",
      SEVA_DONATE_DIRECTLY: "Donate directly",
    },
    openInAppBrowser: (...args) => mockOpenInAppBrowser(...args),
    trackSevaEvent: (...args) => mockTrackSevaEvent(...args),
    logError: (...args) => mockLogError(...args),
  };
});

jest.mock("@common/components/ui", () => {
  const { View, Text } = require("react-native");
  return {
    Spinner: () => <View testID="spinner" />,
    ScreenHeader: ({ title, actions }) => (
      <View>
        <Text>{title}</Text>
        {actions}
      </View>
    ),
  };
});

jest.mock("../common/icons", () => {
  const { Text } = require("react-native");
  return { CloseIcon: (props) => <Text testID="close-icon" {...props} /> };
});

jest.mock("../services/sevaMeans", () => ({
  prewarmSevaMeans: jest.fn(() => Promise.resolve()),
  SEVA_MEANS_PAGE_KEYS: ["social", "coding", "qa", "other"],
  SEVA_MEANS_PATHS: {
    social: "seva-by-social-media",
    coding: "seva-by-coding",
    qa: "seva-by-qa",
    other: "seva-by-other",
  },
}));

jest.mock("../services/sevaConfig", () => ({
  getSevaConfig: jest.fn(),
  buildQgivUrl: jest.fn(() => "https://secure.qgiv.com/for/khalisfoundation/amount/other/50.00"),
  markSevaSeen: jest.fn(() => Promise.resolve()),
}));

jest.mock("../services/exchangeRates", () => ({
  initExchangeRates: jest.fn(() => Promise.resolve()),
  getLiveRate: () => null,
}));

// -------------------- HELPERS --------------------

const SERVER_HTML = {
  light: "<!DOCTYPE html><html><head></head><body>SERVER LIGHT</body></html>",
  dark: "<!DOCTYPE html><html><head></head><body>SERVER DARK</body></html>",
};

const configWith = (overrides = {}) => ({
  source: "network",
  country: "US",
  countryCode: "US",
  amounts: [10, 50, 100],
  amountPresets: {},
  html: SERVER_HTML,
  content: { taxMessage: "US tax message", nonUsTaxMessage: "Non-US tax message" },
  ...overrides,
});

const blurScreen = () => mockFocusCleanups.splice(0).forEach((entry) => entry.run());
const focusScreen = () =>
  mockFocusListeners.forEach((cb) => {
    const cleanup = cb();
    if (typeof cleanup === "function") mockFocusCleanups.push({ run: cleanup });
  });

const sevaEvents = (name) => mockTrackSevaEvent.mock.calls.filter(([event]) => event === name);

/** The page sending one SevaApp message. */
const send = async (action, payload, id) => {
  await act(async () => {
    await mockWebView.onMessage({ nativeEvent: { data: JSON.stringify({ id, action, payload }) } });
  });
};

const renderReady = async (config = configWith()) => {
  getSevaConfig.mockResolvedValue(config);
  const utils = render(<SevaScreen />);
  await waitFor(() => expect(utils.getByTestId("webview")).toBeTruthy());
  await send("ready");
  return utils;
};

const lastResolve = () => {
  const calls = mockInject.mock.calls.map(([s]) => s).filter((s) => s.includes("__resolve"));
  const last = calls[calls.length - 1];
  return last ? JSON.parse(last.match(/__resolve\(\d+, (.*)\); true;/)[1]) : null;
};

describe("SevaScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockState = { language: "en" };
    mockFocusListeners.length = 0;
    mockFocusCleanups.length = 0;
    mockWebView = null;
    mockOpenInAppBrowser.mockImplementation(() => Promise.resolve());
  });

  describe("rendering", () => {
    it("shows the spinner first, then the server document for the active theme", async () => {
      getSevaConfig.mockResolvedValue(configWith());
      const { getByTestId } = render(<SevaScreen />);
      expect(getByTestId("spinner")).toBeTruthy();
      await waitFor(() => expect(getByTestId("webview")).toBeTruthy());
      expect(mockWebView.source.html).toContain("SERVER LIGHT");
      // First in <head>: the bridge (so SevaApp exists before any page script —
      // Android injects its copy too late), then a viewport (this document has
      // none) and the app's fonts.
      expect(mockWebView.source.html).toMatch(
        /<head><script>[\s\S]*window\.SevaApp = app;[\s\S]*?<\/script><meta name="viewport"[^>]*><style>[\s\S]*BalooPaaji/
      );
      // Seeded with the screen's context, not the page stub's defaults.
      expect(mockWebView.source.html).toContain('"code":"USD"');
    });

    it("renders the bundled document (today's UI) when there is no server HTML", async () => {
      await renderReady(configWith({ html: null, source: "fallback" }));
      expect(mockWebView.source.html).toContain('id="donate"');
      expect(mockWebView.source.html).toContain("SevaApp");
    });

    it("falls back to the bundled document when the server one fails to load", async () => {
      getSevaConfig.mockResolvedValue(configWith());
      const { getByTestId } = render(<SevaScreen />);
      await waitFor(() => expect(getByTestId("webview")).toBeTruthy());
      act(() => mockWebView.onError({ nativeEvent: { description: "boom" } }));
      await waitFor(() => expect(mockWebView.source.html).toContain('id="donate"'));
      expect(mockLogError).toHaveBeenCalled();
    });

    it("shows the regular header with a 'Seva' title and a cross that goes Home", async () => {
      const { getByText, getByLabelText } = await renderReady();
      expect(getByText("Seva")).toBeTruthy();
      fireEvent.press(getByLabelText("Close"));
      expect(mockNavigation.navigate).toHaveBeenCalledWith("Home");
    });
  });

  describe("context the page receives", () => {
    it("carries the donor's currency, local presets and minimum", async () => {
      await renderReady(
        configWith({
          country: "OTHER",
          countryCode: "IN",
          amountPresets: { INR: [100, 1000, 5000] },
        })
      );
      expect(mockWebView.injectedJavaScriptBeforeContentLoaded).toContain('"code":"INR"');
      expect(mockWebView.injectedJavaScriptBeforeContentLoaded).toContain(
        '"presets":[100,1000,5000]'
      );
    });

    it("hides the tax note when the config is the offline fallback", async () => {
      await renderReady(configWith({ source: "fallback" }));
      expect(mockWebView.injectedJavaScriptBeforeContentLoaded).toContain('"show":false');
    });
  });

  describe("version dot", () => {
    it("acknowledges the version on open and re-syncs on every re-focus", async () => {
      await renderReady();
      expect(markSevaSeen).toHaveBeenCalledTimes(1);
      blurScreen();
      await act(async () => focusScreen());
      await waitFor(() => expect(getSevaConfig).toHaveBeenCalledTimes(2));
      await waitFor(() => expect(markSevaSeen).toHaveBeenCalledTimes(2));
    });
  });

  describe("donating through the bridge", () => {
    it("hands off to Qgiv once, with the intent events, and answers the page", async () => {
      await renderReady();
      await send("donate", { amount: 50, frequency: "Monthly", isCustom: false }, 1);

      expect(buildQgivUrl).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 50, donationType: "recurring", frequency: "Monthly" })
      );
      expect(mockOpenInAppBrowser).toHaveBeenCalledTimes(1);
      expect(sevaEvents("payment_started")).toEqual([
        [
          "payment_started",
          {
            provider: "qgiv",
            is_custom: false,
            amount_bucket: "50_99",
            donation_type: "recurring",
          },
        ],
      ]);
      expect(sevaEvents("payment_success")).toHaveLength(1);
      expect(lastResolve()).toEqual({ ok: true });
    });

    it("refuses an amount under the currency's minimum, with no events", async () => {
      await renderReady(configWith({ country: "OTHER", countryCode: "IN" }));
      await send("donate", { amount: 10, frequency: "One Time", isCustom: true }, 2);
      expect(lastResolve()).toEqual({ ok: false, reason: "below_minimum" });
      expect(mockOpenInAppBrowser).not.toHaveBeenCalled();
      expect(sevaEvents("payment_started")).toHaveLength(0);
    });

    it("refuses an empty amount rather than substituting one", async () => {
      await renderReady();
      await send("donate", { amount: 0, frequency: "Monthly" }, 3);
      expect(lastResolve()).toEqual({ ok: false, reason: "no_amount" });
      expect(mockOpenInAppBrowser).not.toHaveBeenCalled();
    });

    it("books no second conversion when Donate is tapped again while the browser is open", async () => {
      mockOpenInAppBrowser.mockImplementation(() => new Promise(() => {}));
      await renderReady();
      await send("donate", { amount: 50, frequency: "Monthly" }, 4);
      await send("donate", { amount: 50, frequency: "Monthly" }, 5);
      expect(lastResolve()).toEqual({ ok: false, reason: "busy" });
      expect(sevaEvents("payment_success")).toHaveLength(1);
    });
  });

  describe("analytics funnel", () => {
    it("reports a visit every time the tab is opened", async () => {
      await renderReady();
      await waitFor(() => expect(sevaEvents("opened")).toHaveLength(1));
      blurScreen();
      await act(async () => focusScreen());
      await waitFor(() => expect(sevaEvents("opened")).toHaveLength(2));
    });

    it("reports abandonment on leaving, with the furthest step the page reached", async () => {
      await renderReady();
      await send("track", { event: "amount_selected", params: { is_custom: false, amount: 10 } });
      blurScreen();
      expect(sevaEvents("checkout_abandoned")).toEqual([
        [
          "checkout_abandoned",
          { last_step_reached: "amount_selected", interacted: true, donation_type: "recurring" },
        ],
      ]);
    });

    it("does not report abandonment after a hand-off, and starts each visit clean", async () => {
      await renderReady();
      await send("donate", { amount: 50, frequency: "Monthly" }, 6);
      blurScreen();
      expect(sevaEvents("checkout_abandoned")).toHaveLength(0);
      await act(async () => focusScreen());
      blurScreen();
      expect(sevaEvents("checkout_abandoned")).toEqual([
        [
          "checkout_abandoned",
          { last_step_reached: "landing_view", interacted: false, donation_type: "recurring" },
        ],
      ]);
    });

    it("does not report a frequency change when the selected option is tapped again", async () => {
      await renderReady();
      await send("track", { event: "frequency_changed", params: { frequency: "Monthly" } });
      expect(sevaEvents("frequency_changed")).toHaveLength(0);
      await send("track", { event: "frequency_changed", params: { frequency: "One Time" } });
      expect(sevaEvents("frequency_changed")).toEqual([
        ["frequency_changed", { frequency: "One Time", donation_type: "one_time" }],
      ]);
    });

    it("ignores events and actions that are not on the allowlist", async () => {
      await renderReady();
      await send("track", { event: "payment_success", params: {} });
      await send("eval", { code: "x" }, 7);
      expect(sevaEvents("payment_success")).toHaveLength(0);
      expect(lastResolve()).toEqual({ ok: false, reason: "unknown_action" });
    });
  });

  describe("links in the page", () => {
    const go = (url) => mockWebView.onShouldStartLoadWithRequest({ url, isTopFrame: true });

    it("lets only the document's own load run inside the WebView", async () => {
      await renderReady();
      expect(go("about:blank")).toBe(true);
      expect(go("https://khalisfoundation.org/")).toBe(false);
    });

    it("opens a seva-means link as a native sub-page", async () => {
      await renderReady();
      go("seva-means:coding");
      expect(mockNavigation.navigate).toHaveBeenCalledWith("SevaMeans", { page: "coding" });
    });

    it("opens a seva-means link with ?open= in the browser instead", async () => {
      await renderReady();
      go(`seva-means:qa?open=${encodeURIComponent("https://forms.gle/abc")}`);
      expect(mockOpenInAppBrowser).toHaveBeenCalledWith(
        "https://forms.gle/abc",
        expect.any(Object)
      );
      expect(mockNavigation.navigate).not.toHaveBeenCalledWith("SevaMeans", expect.anything());
    });

    it("opens web links in the in-app browser", async () => {
      await renderReady();
      go("https://www.sikhitothemax.org/");
      expect(mockOpenInAppBrowser).toHaveBeenCalledWith(
        "https://www.sikhitothemax.org/",
        expect.any(Object)
      );
    });
  });
});
