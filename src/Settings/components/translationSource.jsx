import React, { useState } from "react";
import { useSelector } from "react-redux";
import { setTranslationSource } from "@common/actions";
import { STRINGS } from "@common";
import { BottomSheetComponent, ListItemComponent } from "./comon";
import { getTranslationSource } from "./comon/strings";

// Where the English translation comes from. Choosing v2 only changes the
// setting: useBaniDbV2Sync, mounted at the app root, fetches the text, and the
// Reader falls back to the legacy English for any line it does not have yet.
const TranslationSourceComponent = () => {
  const [isVisible, setIsVisible] = useState(false);
  const translationSource = useSelector((state) => state.translationSource);
  const sources = getTranslationSource(STRINGS);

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
