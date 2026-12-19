import { useState, useEffect, useCallback } from "react";
import { useSelector } from "react-redux";
import { logError, logMessage } from "@common";
import { getShabadFromID } from "@database";
import { getEnglishOverride } from "../../services/banidbV2/englishCache";

const useFetchShabad = (shabadID) => {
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

  const fetchShabad = useCallback(async () => {
    try {
      setLoading(true);
      if (shabadID) {
        const englishOverride = await getEnglishOverride(translationSource, shabadID);
        const shabadData = await getShabadFromID(
          shabadID,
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
        if (shabadData) {
          setShabad(shabadData);
        } else {
          logMessage("useFetchShabad: Shabad Not Found");
        }
      }
    } catch (error) {
      logError(error);
      logMessage("useFetchShabad: Fetching shabad data error");
    } finally {
      setLoading(false);
    }
  }, [
    shabadID,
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
    fetchShabad();
  }, [fetchShabad]);

  return { shabad, isLoading, fetchShabad };
};

export default useFetchShabad;
