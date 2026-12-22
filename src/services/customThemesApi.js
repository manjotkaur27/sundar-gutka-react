import RNFS from "react-native-fs";
import { getAccessToken } from "@common/sso/appTokens";
import { reportTokenRejected } from "@common/sso/sessionRejection";
import { constant, logMessage } from "@common";
import { authedRequest } from "./khalisRequest";

// The Khalis custom-themes API — khalis-users-api, src/custom-themes.
//
//   GET    /custom-themes                 live themes + watermark
//   PUT    /custom-themes/:id             one theme; 409 when baseUpdatedAt is stale
//   DELETE /custom-themes/:id             tombstone; idempotent
//   POST   /custom-themes/sync            bulk two-way merge
//   POST   /custom-themes/images          upload a background photo (multipart)
//   GET    /custom-themes/images/:id      that photo, to the account that owns it
//
// A 409 is not an error to this app: it is the server saying another device
// changed the same theme first, and the answer is a bulk sync.

const BASE = `${constant.DASHBOARD_API_BASE_URL}/custom-themes`;

// A photo upload can take a while on a slow connection.
const UPLOAD_TIMEOUT_MS = 60000;

export const putCustomTheme = (id, body) =>
  authedRequest(`${BASE}/${encodeURIComponent(id)}`, { method: "PUT", body });

export const deleteCustomTheme = (id) =>
  authedRequest(`${BASE}/${encodeURIComponent(id)}`, { method: "DELETE" });

export const syncCustomThemes = (body) => authedRequest(`${BASE}/sync`, { method: "POST", body });

/**
 * Uploads a photo file from this phone. Always labelled JPEG: the picker hands
 * back re-encoded JPEG bytes under whatever name and type it likes (HEIC on
 * Android, "image/jpg" on iOS), and the server reads the bytes, not the label.
 */
export const uploadThemeImage = (path) => {
  const formData = new FormData();
  formData.append("image", {
    uri: path.startsWith("file://") ? path : `file://${path}`,
    name: "background.jpg",
    type: "image/jpeg",
  });
  return authedRequest(`${BASE}/images`, {
    method: "POST",
    formData,
    timeoutMs: UPLOAD_TIMEOUT_MS,
  });
};

/**
 * Downloads one of the account's photos straight to `toFile`. Resolves to the
 * HTTP status: 0 when there was no connection, 401 when there is no session.
 */
export const downloadThemeImage = async (imageId, toFile) => {
  const token = await getAccessToken();
  if (!token) return 401;
  try {
    const { statusCode } = await RNFS.downloadFile({
      fromUrl: `${BASE}/images/${encodeURIComponent(imageId)}`,
      toFile,
      headers: { Authorization: `Bearer ${token}` },
      readTimeout: UPLOAD_TIMEOUT_MS,
    }).promise;
    if (statusCode === 401) reportTokenRejected(token);
    return statusCode;
  } catch (error) {
    logMessage(`customThemesApi: photo download failed (${error?.message ?? error})`);
    return 0;
  }
};

export default {
  putCustomTheme,
  deleteCustomTheme,
  syncCustomThemes,
  uploadThemeImage,
  downloadThemeImage,
};
