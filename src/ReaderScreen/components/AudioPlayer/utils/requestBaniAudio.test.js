/* eslint-env jest */
import { Linking } from "react-native";
import { openInAppBrowser, trackAudioEvent, trackAudioLinkRequest } from "@common";
import requestBaniAudio, { AUDIO_REQUEST_FORM_URL } from "./requestBaniAudio";

jest.mock("@common", () => ({
  openInAppBrowser: jest.fn(() => Promise.resolve()),
  trackAudioEvent: jest.fn(() => Promise.resolve()),
  trackAudioLinkRequest: jest.fn(() => Promise.resolve()),
}));

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Linking, "openURL").mockResolvedValue();
});

it("counts the request both ways, then opens the form in the app", async () => {
  await requestBaniAudio({ title: "ਜਪੁ", baniID: 2, baniLength: "LONG" });

  expect(trackAudioEvent).toHaveBeenCalledWith("requestAudioLink", "ਜਪੁ");
  expect(trackAudioLinkRequest).toHaveBeenCalledWith("ਜਪੁ", 2, "LONG");
  expect(openInAppBrowser).toHaveBeenCalledWith(AUDIO_REQUEST_FORM_URL);
  expect(Linking.openURL).not.toHaveBeenCalled();
});

it("opens the form in the system browser when the in-app one cannot", async () => {
  openInAppBrowser.mockRejectedValueOnce(new Error("no browser"));
  await requestBaniAudio({ title: "ਜਪੁ", baniID: 2, baniLength: "LONG" });

  expect(Linking.openURL).toHaveBeenCalledWith(AUDIO_REQUEST_FORM_URL);
});

it("names an untitled bani 'unknown' in the event", async () => {
  await requestBaniAudio({ title: "", baniID: 2, baniLength: "LONG" });
  expect(trackAudioEvent).toHaveBeenCalledWith("requestAudioLink", "unknown");
});
