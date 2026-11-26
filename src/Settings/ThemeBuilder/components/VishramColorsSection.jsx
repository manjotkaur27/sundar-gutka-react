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

const VishramColorsSection = ({
  vishraamLongColor,
  vishraamShortColor,
  vishraamLongWarning = false,
  vishraamShortWarning = false,
  onPickLong,
  onPickShort,
}) => {
  const { c } = useTokens();
  const warningColor = c.gold;

  return (
    <View style={styles.section}>
      <Text variant="subheading" style={[styles.sectionTitle, { color: c.textPrimary }]}>
        {STRINGS.vishraam_colors || "Vishram Pause Colors"}
      </Text>

      <View style={styles.customRow}>
        {/* Long Vishram (Heavy Pause) */}
        <TouchableOpacity
          onPress={onPickLong}
          style={[
            styles.customCard,
            {
              backgroundColor: c.surface,
              borderColor: vishraamLongWarning ? warningColor : c.border,
            },
          ]}
        >
          <View
            style={[
              styles.colorSwatch,
              { backgroundColor: vishraamLongColor, borderColor: c.border },
            ]}
          />
          <View style={{ flex: 1 }}>
            <Text variant="caption" style={{ color: c.textSecondary }}>
              {STRINGS.long_pause || "Long Pause"}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Text variant="label" style={{ color: c.textPrimary }}>
                {vishraamLongColor.toUpperCase()}
              </Text>
              {vishraamLongWarning && (
                <Icon name="warning" type="material" size={14} color={warningColor} />
              )}
            </View>
          </View>
          <Icon name="palette" type="material" size={18} color={c.textSecondary} />
        </TouchableOpacity>

        {/* Short Vishram (Light Pause) */}
        <TouchableOpacity
          onPress={onPickShort}
          style={[
            styles.customCard,
            {
              backgroundColor: c.surface,
              borderColor: vishraamShortWarning ? warningColor : c.border,
            },
          ]}
        >
          <View
            style={[
              styles.colorSwatch,
              { backgroundColor: vishraamShortColor, borderColor: c.border },
            ]}
          />
          <View style={{ flex: 1 }}>
            <Text variant="caption" style={{ color: c.textSecondary }}>
              {STRINGS.short_pause || "Short Pause"}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Text variant="label" style={{ color: c.textPrimary }}>
                {vishraamShortColor.toUpperCase()}
              </Text>
              {vishraamShortWarning && (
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

VishramColorsSection.propTypes = {
  vishraamLongColor: PropTypes.string.isRequired,
  vishraamShortColor: PropTypes.string.isRequired,
  vishraamLongWarning: PropTypes.bool,
  vishraamShortWarning: PropTypes.bool,
  onPickLong: PropTypes.func.isRequired,
  onPickShort: PropTypes.func.isRequired,
};

export default VishramColorsSection;
