import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { STRINGS } from "@common";
import { Text } from "../../../common/components/ui";
import SelectSheet from "../../components/comon/SelectSheet";
import SettingsRow from "../../components/comon/SettingsRow";

const styles = StyleSheet.create({
  section: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  sectionTitle: {
    marginBottom: 12,
  },
  settingsCard: {
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: 1,
  },
});

const TypographySection = ({
  fontSize,
  fontFamily,
  fontSizes,
  fontFaces,
  onFontSizeChange,
  onFontFamilyChange,
}) => {
  const { c } = useTokens();
  const [isFontSizeSheetOpen, setIsFontSizeSheetOpen] = useState(false);
  const [isFontFamilySheetOpen, setIsFontFamilySheetOpen] = useState(false);

  const selectedFontSizeTitle = fontSizes.find((item) => item.key === fontSize)?.title || fontSize;

  const selectedFontFamilyTitle =
    fontFaces.find((item) => item.key === fontFamily)?.title || fontFamily;

  return (
    <>
      <View style={styles.section}>
        <Text variant="subheading" style={[styles.sectionTitle, { color: c.textPrimary }]}>
          {STRINGS.typography || "Typography"}
        </Text>

        <View style={[styles.settingsCard, { backgroundColor: c.surface, borderColor: c.border }]}>
          <SettingsRow
            title={STRINGS.font_size || "Font Size"}
            value={selectedFontSizeTitle}
            onPress={() => setIsFontSizeSheetOpen(true)}
          />
          <SettingsRow
            title={STRINGS.bani_font_face || "Font Family"}
            value={selectedFontFamilyTitle}
            onPress={() => setIsFontFamilySheetOpen(true)}
          />
        </View>
      </View>

      <SelectSheet
        visible={isFontSizeSheetOpen}
        title={STRINGS.font_size || "Font Size"}
        options={fontSizes}
        value={fontSize}
        onSelect={(key) => {
          onFontSizeChange(key);
          setIsFontSizeSheetOpen(false);
        }}
        onClose={() => setIsFontSizeSheetOpen(false)}
        closeLabel={STRINGS.cancel}
      />

      <SelectSheet
        visible={isFontFamilySheetOpen}
        title={STRINGS.bani_font_face || "Font Family"}
        options={fontFaces}
        value={fontFamily}
        onSelect={(key) => {
          onFontFamilyChange(key);
          setIsFontFamilySheetOpen(false);
        }}
        onClose={() => setIsFontFamilySheetOpen(false)}
        closeLabel={STRINGS.cancel}
      />
    </>
  );
};

TypographySection.propTypes = {
  fontSize: PropTypes.string.isRequired,
  fontFamily: PropTypes.string.isRequired,
  fontSizes: PropTypes.arrayOf(
    PropTypes.shape({ key: PropTypes.string.isRequired, title: PropTypes.string.isRequired })
  ).isRequired,
  fontFaces: PropTypes.arrayOf(
    PropTypes.shape({ key: PropTypes.string.isRequired, title: PropTypes.string.isRequired })
  ).isRequired,
  onFontSizeChange: PropTypes.func.isRequired,
  onFontFamilyChange: PropTypes.func.isRequired,
};

export default TypographySection;
