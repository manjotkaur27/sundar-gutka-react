import React from "react";
import { StyleSheet, View } from "react-native";
import { Icon } from "@rneui/themed";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { STRINGS } from "@common";
import { Text } from "../../../common/components/ui";

const styles = StyleSheet.create({
  container: {
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 4,
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 4,
    paddingLeft: 24,
  },
  bullet: {
    fontSize: 12,
    marginRight: 6,
  },
});

const ContrastWarningBanner = ({ warnings }) => {
  const { c } = useTokens();

  if (!warnings || warnings.length === 0) return null;

  const warningColor = c.gold;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: c.surface,
          borderColor: warningColor,
        },
      ]}
      accessibilityRole="alert"
    >
      <View style={styles.headerRow}>
        <Icon name="warning" type="material" size={18} color={warningColor} />
        <Text variant="label" style={{ color: warningColor, fontWeight: "600" }}>
          {STRINGS.contrast_warning_title || "Low Contrast Warning"}
        </Text>
      </View>

      <Text variant="caption" style={{ color: c.textSecondary, paddingLeft: 26, marginBottom: 4 }}>
        {STRINGS.contrast_warning_desc || "Some colors may be hard to read against the background."}
      </Text>

      {warnings.map((w) => {
        const localizedLabel = STRINGS[w.labelKey] || w.labelKey;
        return (
          <View key={w.id} style={styles.itemRow}>
            <Text style={[styles.bullet, { color: warningColor }]}>•</Text>
            <Text variant="caption" style={{ color: c.textPrimary, flex: 1 }}>
              {localizedLabel} ({w.ratio}:1, min {w.minRequired}:1)
            </Text>
          </View>
        );
      })}
    </View>
  );
};

ContrastWarningBanner.propTypes = {
  warnings: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      labelKey: PropTypes.string.isRequired,
      ratio: PropTypes.number.isRequired,
      minRequired: PropTypes.number.isRequired,
    })
  ).isRequired,
};

export default ContrastWarningBanner;
