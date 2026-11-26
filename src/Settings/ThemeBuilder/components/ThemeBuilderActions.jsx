import React from "react";
import { StyleSheet, View } from "react-native";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { STRINGS } from "@common";
import { Button } from "../../../common/components/ui";

const styles = StyleSheet.create({
  bar: {
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 10,
    paddingTop: 12,
    paddingBottom: 16,
  },
  topRow: {
    flexDirection: "row",
    gap: 10,
  },
  flexOne: {
    flex: 1,
  },
});

const ThemeBuilderActions = ({ onPreview, onSave, onApply }) => {
  const { c, layout } = useTokens();

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: c.backgroundAlt,
          borderTopColor: c.border,
          paddingHorizontal: layout.screenPaddingHorizontal || 16,
        },
      ]}
    >
      <View style={styles.topRow}>
        <View style={styles.flexOne}>
          <Button
            title={STRINGS.preview || "Full Preview"}
            variant="secondary"
            onPress={onPreview}
            fullWidth
          />
        </View>
        <View style={styles.flexOne}>
          <Button
            title={STRINGS.save_theme || "Save Theme"}
            variant="secondary"
            onPress={onSave}
            fullWidth
          />
        </View>
      </View>
      <Button
        title={STRINGS.apply || "Apply Theme"}
        variant="primary"
        onPress={onApply}
        fullWidth
      />
    </View>
  );
};

ThemeBuilderActions.propTypes = {
  onPreview: PropTypes.func.isRequired,
  onSave: PropTypes.func.isRequired,
  onApply: PropTypes.func.isRequired,
};

export default ThemeBuilderActions;
