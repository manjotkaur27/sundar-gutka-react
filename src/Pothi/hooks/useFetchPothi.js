import { useCallback, useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import { convertToUnicode, logError, logMessage } from "@common";
import { getShabadFromID } from "@database";
import { getEnglishOverride } from "../../services/banidbV2/englishCache";

// Every bani in a pothi, fetched and concatenated into ONE row array, for Read
// Pothi in the Reader.
//
// This is what makes a pothi a continuous read rather than a stack of readers:
// `loadHTML` already turns a row array into the reader's page, so a pothi is
// just a longer array. Nothing about the rendering pipeline, the theme,
// vishraam, larivaar or the translation toggles has to know a pothi exists.
//
// Each bani's first row is tagged `pothiBaniStart`, with the bani's id, its
// place in the pothi and its Unicode name, so the page opens a headed section
// for it. Without that the banis run together with no seam, and neither the
// reader nor the page can tell where one ends. The section is also what audio
// sync searches within: every bani numbers its lines from 1, so the bani is
// what tells two line 12s apart.
//
// Fetches run in parallel and are then reassembled in the pothi's own order —
// a serial loop over a ten-bani pothi is ten round trips to SQLite before the
// first line of text appears.
//
// `banis` is the pothi's banis in order: `{ id, title, titleUni }`.
const useFetchPothi = (banis) => {
  const [shabad, setShabad] = useState([]);
  const [isLoading, setLoading] = useState(false);
  const baniLength = useSelector((state) => state.baniLength);
  const transliterationLanguage = useSelector((state) => state.transliterationLanguage);
  const vishraamSource = useSelector((state) => state.vishraamSource);
  const vishraamOption = useSelector((state) => state.vishraamOption);
  const isLarivaar = useSelector((state) => state.isLarivaar);
  const isLarivaarAssist = useSelector((state) => state.isLarivaarAssist);
  const isParagraphMode = useSelector((state) => state.isParagraphMode);
  const isVishraam = useSelector((state) => state.isVishraam);
  const padched = useSelector((state) => state.padched);
  const translationSource = useSelector((state) => state.translationSource);

  // The array identity changes on every render of the caller; the ids are what
  // actually matter to the fetch. The names ride along in a ref, since a bani's
  // name never changes while its id stays the same.
  const key = (banis ?? []).map((bani) => bani.id).join(",");
  const banisRef = useRef(banis);
  banisRef.current = banis;

  const fetchPothi = useCallback(async () => {
    if (!key) {
      setShabad([]);
      return;
    }
    try {
      setLoading(true);
      const ids = key.split(",").map(Number);
      const parts = await Promise.all(
        ids.map(async (id) => {
          try {
            const englishOverride = await getEnglishOverride(translationSource, id);
            const rows = await getShabadFromID(
              id,
              baniLength,
              transliterationLanguage,
              vishraamSource,
              vishraamOption,
              isLarivaar,
              isLarivaarAssist,
              isParagraphMode,
              isVishraam,
              padched,
              englishOverride
            );
            return rows ?? [];
          } catch (error) {
            // One bani failing must not blank the whole pothi — the rest still
            // reads, and the gap is logged rather than thrown.
            logError(error);
            logMessage(`useFetchPothi: could not load bani ${id}`);
            return [];
          }
        })
      );
      const titles = new Map(
        (banisRef.current ?? []).map((bani) => [
          Number(bani.id),
          bani.titleUni || convertToUnicode(bani.title || ""),
        ])
      );
      setShabad(
        parts.flatMap((rows, index) =>
          rows.map((row, rowIndex) =>
            rowIndex === 0
              ? {
                  ...row,
                  pothiBaniStart: true,
                  pothiBaniId: ids[index],
                  pothiIndex: index,
                  pothiBaniTitle: titles.get(ids[index]) ?? "",
                }
              : row
          )
        )
      );
    } catch (error) {
      logError(error);
      logMessage("useFetchPothi: fetching pothi data error");
    } finally {
      setLoading(false);
    }
  }, [
    key,
    baniLength,
    transliterationLanguage,
    vishraamSource,
    vishraamOption,
    isLarivaar,
    isLarivaarAssist,
    isParagraphMode,
    isVishraam,
    padched,
    translationSource,
  ]);

  useEffect(() => {
    fetchPothi();
  }, [fetchPothi]);

  return { shabad, isLoading, fetchPothi };
};

export default useFetchPothi;
