/* eslint-env jest */
/**
 * A theme's background photo is downloaded with RNFS rather than fetch, so it
 * reports a refused token itself. The resolved value is still the HTTP status
 * the sync hook branches on.
 */
import RNFS from "react-native-fs";
import { onTokenRejected } from "@common/sso/sessionRejection";
import { downloadThemeImage } from "./customThemesApi";

const mockReadToken = jest.fn();
jest.mock("@common/sso/tokenStore", () => ({ readToken: (...a) => mockReadToken(...a) }));
const mockLogMessage = jest.fn();
jest.mock("@common", () => ({
  constant: { DASHBOARD_API_BASE_URL: "http://api.test" },
  isNetworkFailure: () => false,
  logError: jest.fn(),
  logMessage: (...a) => mockLogMessage(...a),
}));

/** RNFS.downloadFile answers `{ jobId, promise }`. */
const downloadAnswers = (statusCode) =>
  RNFS.downloadFile.mockReturnValueOnce({ jobId: 1, promise: Promise.resolve({ statusCode }) });

let rejected;
let unsubscribe;

beforeEach(() => {
  jest.clearAllMocks();
  mockReadToken.mockResolvedValue("tok-a");
  rejected = jest.fn();
  unsubscribe = onTokenRejected(rejected);
});

afterEach(() => unsubscribe());

describe("downloadThemeImage", () => {
  it("reports the token it sent when the API answers 401, and resolves to 401", async () => {
    downloadAnswers(401);

    expect(await downloadThemeImage("img 1", "/tmp/bg.jpg")).toBe(401);
    expect(rejected).toHaveBeenCalledTimes(1);
    expect(rejected).toHaveBeenCalledWith("tok-a");
    expect(RNFS.downloadFile).toHaveBeenCalledWith(
      expect.objectContaining({
        fromUrl: "http://api.test/custom-themes/images/img%201",
        toFile: "/tmp/bg.jpg",
        headers: { Authorization: "Bearer tok-a" },
      })
    );
  });

  it.each([200, 403, 404, 500, 503])("reports nothing for a %i", async (status) => {
    downloadAnswers(status);

    expect(await downloadThemeImage("img", "/tmp/bg.jpg")).toBe(status);
    expect(rejected).not.toHaveBeenCalled();
  });

  it("resolves 401 without a download or a report when signed out", async () => {
    // The same number as a refusal, but there was no token to refuse.
    mockReadToken.mockResolvedValue(null);

    expect(await downloadThemeImage("img", "/tmp/bg.jpg")).toBe(401);
    expect(RNFS.downloadFile).not.toHaveBeenCalled();
    expect(rejected).not.toHaveBeenCalled();
  });

  it("resolves 0 and reports nothing when the download fails outright", async () => {
    RNFS.downloadFile.mockReturnValueOnce({
      jobId: 1,
      promise: Promise.reject(new Error("socket closed")),
    });

    expect(await downloadThemeImage("img", "/tmp/bg.jpg")).toBe(0);
    expect(rejected).not.toHaveBeenCalled();
    expect(mockLogMessage).toHaveBeenCalledWith(expect.stringContaining("socket closed"));
  });
});
