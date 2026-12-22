/* eslint-env jest */
import { isLocalFile } from "./urlHelper";

describe("isLocalFile", () => {
  it("knows a file by either platform's path", () => {
    expect(isLocalFile("file:///var/mobile/Documents/audio/japji.m4a")).toBe(true);
    expect(isLocalFile("/data/user/0/app/files/audio/japji.m4a")).toBe(true);
  });

  it("does not take a stream for a file", () => {
    expect(isLocalFile("https://cdn/a/japji.m4a")).toBe(false);
  });

  it("is false for no url, or a clip bundled with the app (an asset object)", () => {
    expect(isLocalFile(undefined)).toBe(false);
    expect(isLocalFile("")).toBe(false);
    expect(isLocalFile({ uri: "assets_sounds_pothi_no_audio_ting" })).toBe(false);
    expect(isLocalFile(42)).toBe(false);
  });
});
