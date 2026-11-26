import React from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Icon } from "@rneui/themed";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { STRINGS } from "@common";
import { Text } from "../../../common/components/ui";

const styles = StyleSheet.create({
  section: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  sectionTitle: {
    marginBottom: 12,
  },
  customRow: {
    flexDirection: "row",
    gap: 10,
  },
  customCard: {
    flex: 1,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  colorSwatch: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    marginRight: 8,
    alignItems: "center",
    justifyContent: "center",
  },
});

const TextColorsSection = ({
  translationColor,
  transliterationColor,
  translationWarning = false,
  transliterationWarning = false,
  onPickTranslation,
  onPickTransliteration,
}) => {
  const { c } = useTokens();
  const warningColor = c.gold;

  return (
    <View style={styles.section}>
      <Text variant="subheading" style={[styles.sectionTitle, { color: c.textPrimary }]}>
        {STRINGS.text_colors || "Text Colors"}
      </Text>

      <View style={styles.customRow}>
        {/* Translation Color Card */}
        <TouchableOpacity
          onPress={onPickTranslation}
          style={[
            styles.customCard,
            {
              backgroundColor: c.surface,
              borderColor: translationWarning ? warningColor : c.border,
            },
          ]}
        >
          <View
            style={[
              styles.colorSwatch,
              { backgroundColor: translationColor, borderColor: c.border },
            ]}
          />
          <View style={{ flex: 1 }}>
            <Text variant="caption" style={{ color: c.textSecondary }}>
              {STRINGS.translations || "Translation"}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Text variant="label" style={{ color: c.textPrimary }}>
                {translationColor.toUpperCase()}
              </Text>
              {translationWarning && (
                <Icon name="warning" type="material" size={14} color={warningColor} />
              )}
            </View>
          </View>
          <Icon name="palette" type="material" size={18} color={c.textSecondary} />
        </TouchableOpacity>

        {/* Transliteration Color Card */}
        <TouchableOpacity
          onPress={onPickTransliteration}
          style={[
            styles.customCard,
            {
              backgroundColor: c.surface,
              borderColor: transliterationWarning ? warningColor : c.border,
            },
          ]}
        >
          <View
            style={[
              styles.colorSwatch,
              { backgroundColor: transliterationColor, borderColor: c.border },
            ]}
          />
          <View style={{ flex: 1 }}>
            <Text variant="caption" style={{ color: c.textSecondary }}>
              {STRINGS.transliteration || "Transliteration"}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Text variant="label" style={{ color: c.textPrimary }}>
                {transliterationColor.toUpperCase()}
              </Text>
              {transliterationWarning && (
                <Icon name="warning" type="material" size={14} color={warningColor} />
              )}
            </View>
          </View>
          <Icon name="palette" type="material" size={18} color={c.textSecondary} />
        </TouchableOpacity>
      </View>
    </View>
  );
};

TextColorsSection.propTypes = {
  translationColor: PropTypes.string.isRequired,
  transliterationColor: PropTypes.string.isRequired,
  translationWarning: PropTypes.bool,
  transliterationWarning: PropTypes.bool,
  onPickTranslation: PropTypes.func.isRequired,
  onPickTransliteration: PropTypes.func.isRequired,
};

export default TextColorsSection;
