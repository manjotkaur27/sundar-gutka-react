import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { getLanguages } from "../../Settings/components/comon/strings";
import { setLanguage } from "../actions";
import STRINGS from "../localization";

// A language the app does not list goes back to "DEFAULT", English. Older
// versions saved "en-US" for a second English entry: this covers it as stored
// on this device, and as it arrives by sync from a device on such a version.
// App-wide, so no screen has to be opened first for it to apply.
const useLanguageCheck = () => {
  const dispatch = useDispatch();
  const language = useSelector((state) => state.language);

  useEffect(() => {
    const isListed = getLanguages(STRINGS).some((lang) => lang.key === language);
    if (!isListed) dispatch(setLanguage("DEFAULT"));
  }, [language, dispatch]);
};

export default useLanguageCheck;
