import { constant } from "@common";
import { authedRequest } from "./khalisRequest";

// The Khalis saved-Tuk API — khalis-users-api, src/tuk-bookmarks.
//
//   GET    /tuk-bookmarks              live Tuks + watermark
//   PUT    /tuk-bookmarks/:verseId     one Tuk; 409 when baseUpdatedAt is stale
//   DELETE /tuk-bookmarks/:verseId     tombstone; idempotent
//   POST   /tuk-bookmarks/sync         bulk two-way merge
//
// A 409 is not an error to this app: it is the server saying another device
// changed the same Tuk first, and the answer is a bulk sync.

const BASE = `${constant.DASHBOARD_API_BASE_URL}/tuk-bookmarks`;

export const putTukBookmark = (verseId, body) =>
  authedRequest(`${BASE}/${encodeURIComponent(verseId)}`, { method: "PUT", body });

export const deleteTukBookmark = (verseId) =>
  authedRequest(`${BASE}/${encodeURIComponent(verseId)}`, { method: "DELETE" });

export const syncTukBookmarks = (body) => authedRequest(`${BASE}/sync`, { method: "POST", body });

export default { putTukBookmark, deleteTukBookmark, syncTukBookmarks };
