import React, { useState } from "react";
import { useSelector } from "react-redux";
import { setTranslationSource } from "@common/actions";
import { STRINGS } from "@common";
import { BottomSheetComponent, ListItemComponent } from "./comon";
import { getTranslationSource } from "./comon/strings";

// Where the English translation comes from. Choosing v2 only changes the
// setting: useBaniDbV2Sync, mounted at the app root, fetches the text, and the
// Reader falls back to the legacy English for any line it does not have yet.
// It shows only while at least one translation is on, as the Vishraam options
// show only while Vishraams are on.
const TranslationSourceComponent = () => {
  const [isVisible, setIsVisible] = useState(false);
  const translationSource = useSelector((state) => state.translationSource);
  const isAnyTranslation = useSelector(
    (state) =>
      state.isEnglishTranslation ||
      state.isPunjabiTranslation ||
      state.isSpanishTranslation ||
      state.isHindiTranslation
  );
  const sources = getTranslationSource(STRINGS);

  if (!isAnyTranslation) return null;

  return (
    <>
      <ListItemComponent
        icon="translate"
        isAvatar={false}
        title={STRINGS.translations_source}
        value={translationSource}
        actionConstant={sources}
        onPressAction={() => setIsVisible(true)}
      />

      <BottomSheetComponent
        isVisible={isVisible}
        actionConstant={sources}
        value={translationSource}
        toggleVisible={setIsVisible}
        title={STRINGS.translations_source}
        action={setTranslationSource}
      />
    </>
  );
};

export default TranslationSourceComponent;
