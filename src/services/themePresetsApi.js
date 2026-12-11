import RNFS from "react-native-fs";
import { constant, logMessage } from "@common";
import { request } from "./khalisRequest";

// The curated theme background pictures — khalis-users-api,
// src/custom-themes/presets. Public: no session is needed, so a signed-out
// phone can offer them behind the themes we provide too.
//
//   GET /custom-themes/presets                   the catalog
//   GET /custom-themes/presets/:id/image[?size=thumb]   one picture

const BASE = `${constant.DASHBOARD_API_BASE_URL}/custom-themes/presets`;
const DOWNLOAD_TIMEOUT_MS = 60000;

export const fetchThemePresets = () => request(BASE);

/** Where the picker shows a preset from (RN's image cache holds it). */
export const presetThumbUrl = (id, version) =>
  `${BASE}/${encodeURIComponent(id)}/image?size=thumb&v=${encodeURIComponent(version)}`;

/** Downloads one preset's full picture to `toFile`; resolves to the HTTP status. */
export const downloadPresetImage = async (id, toFile) => {
  try {
    const { statusCode } = await RNFS.downloadFile({
      fromUrl: `${BASE}/${encodeURIComponent(id)}/image`,
      toFile,
      readTimeout: DOWNLOAD_TIMEOUT_MS,
    }).promise;
    return statusCode;
  } catch (error) {
    logMessage(`themePresetsApi: download failed (${error?.message ?? error})`);
    return 0;
  }
};

export default { fetchThemePresets, presetThumbUrl, downloadPresetImage };
