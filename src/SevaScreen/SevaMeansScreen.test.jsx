/* eslint-disable react/jsx-props-no-spreading */
/* eslint-env jest */
import React from "react";

import { act, render, waitFor } from "@testing-library/react-native";

import { getSevaMeansPage } from "../services/sevaMeans";

import SevaMeansScreen from "./SevaMeansScreen";

let mockState;
jest.mock("react-redux", () => ({
  useSelector: (selectorFn) => selectorFn(mockState),
}));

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

jest.mock("@common", () => {
  const { View } = require("react-native");
  const theme = {
    mode: "light",
    c: require("@theme/semanticColors").light,
    typography: { fonts: { balooPaaji: "F", balooPaajiSemiBold: "FSB" } },
  };
  return {
    SafeArea: (props) => <View {...props} />,
    StatusBarComponent: () => null,
    GradientDivider: () => null,
    useTheme: () => ({ theme }),
    useThemedStyles: (createStyles) => createStyles(theme),
    STRINGS: { SEVA: "Seva", SEVA_FOR_CODERS: "Seva for coders" },
    openInAppBrowser: (...args) => mockOpenInAppBrowser(...args),
    logError: jest.fn(),
  };
});

jest.mock("@common/components/ui", () => {
  const { Text, View } = require("react-native");
  return {
    ScreenHeader: ({ title }) => <Text>{title}</Text>,
    Spinner: () => <View testID="spinner" />,
    Text,
  };
});

jest.mock("../services/sevaMeans", () => ({
  getSevaMeansPage: jest.fn(),
  SEVA_MEANS_PAGE_KEYS: ["social", "coding", "qa", "other"],
  SEVA_MEANS_PATHS: {
    social: "seva-by-social-media",
    coding: "seva-by-coding",
    qa: "seva-by-qa",
    other: "seva-by-other",
  },
}));

const navigation = { goBack: jest.fn(), push: jest.fn() };
const routeFor = (page) => ({ params: { page } });

const send = async (action, payload, id) => {
  await act(async () => {
    await mockWebView.onMessage({ nativeEvent: { data: JSON.stringify({ id, action, payload }) } });
  });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockState = { language: "en" };
  mockWebView = null;
});

describe("SevaMeansScreen", () => {
  it("renders the server document for the active theme, titled from the response", async () => {
    getSevaMeansPage.mockResolvedValue({
      title: "Code with us",
      html: { light: "<html><body>CODING LIGHT</body></html>", dark: "<html>dark</html>" },
      source: "network",
    });
    const { getByText, getByTestId } = render(
      <SevaMeansScreen route={routeFor("coding")} navigation={navigation} />
    );
    await waitFor(() => expect(getByTestId("webview")).toBeTruthy());
    expect(getByText("Code with us")).toBeTruthy();
    expect(mockWebView.source.html).toContain("CODING LIGHT");
    expect(getSevaMeansPage).toHaveBeenCalledWith({ page: "coding", lang: "en" });
  });

  it("renders the bundled document when there is no server HTML (offline, first run)", async () => {
    getSevaMeansPage.mockResolvedValue({ title: "", html: null, source: "fallback" });
    const { getByTestId } = render(
      <SevaMeansScreen route={routeFor("social")} navigation={navigation} />
    );
    await waitFor(() => expect(getByTestId("webview")).toBeTruthy());
    expect(mockWebView.source.html).toContain("<!DOCTYPE html>");
    expect(mockWebView.source.html).toContain('class="row"');
  });

  it("opens links in the in-app browser and stacks another sub-page for seva-means links", async () => {
    getSevaMeansPage.mockResolvedValue({ title: "t", html: { light: "<html></html>" } });
    const { getByTestId } = render(
      <SevaMeansScreen route={routeFor("coding")} navigation={navigation} />
    );
    await waitFor(() => expect(getByTestId("webview")).toBeTruthy());
    const go = (url) => mockWebView.onShouldStartLoadWithRequest({ url, isTopFrame: true });

    expect(go("https://github.com/KhalisFoundation")).toBe(false);
    expect(mockOpenInAppBrowser).toHaveBeenCalledWith(
      "https://github.com/KhalisFoundation",
      expect.any(Object)
    );
    go("seva-means:qa");
    expect(navigation.push).toHaveBeenCalledWith("SevaMeans", { page: "qa" });
  });

  it("refuses donate requests — sub-pages have no donate widget", async () => {
    getSevaMeansPage.mockResolvedValue({ title: "t", html: { light: "<html></html>" } });
    const { getByTestId } = render(
      <SevaMeansScreen route={routeFor("coding")} navigation={navigation} />
    );
    await waitFor(() => expect(getByTestId("webview")).toBeTruthy());
    await send("donate", { amount: 50 }, 1);
    expect(mockInject).toHaveBeenCalledWith(expect.stringContaining('"reason":"unsupported"'));
    expect(mockOpenInAppBrowser).not.toHaveBeenCalled();
  });
});
