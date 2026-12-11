import React from "react";
import { Pressable, View } from "react-native";
import { readerThemeShape } from "@theme/reader";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { Text } from "../../../common/components/ui";
import ContrastWarningBanner from "../components/ContrastWarningBanner";
import DecorativeIcon from "../components/DecorativeIcon";
import LivePreviewCard from "../components/LivePreviewCard";

// The theme as a whole before it is kept: how the paath will look, anything
// hard to read, and every setting listed with what it is now — tapping one goes
// back to that setting alone, and Done there comes straight back here. The
// preview is drawn at the Reader's text size, as the paath will read.
const ReviewView = ({ previewTheme, fontSize, warnings, hasImage = false, rows }) => {
  const { c, space, layout, radii } = useTokens();
  return (
    <>
      <View style={{ marginHorizontal: -layout.screenGutter }}>
        <LivePreviewCard theme={previewTheme} fontSize={fontSize} />
        <ContrastWarningBanner warnings={warnings} hasImage={hasImage} />
      </View>
      <View style={{ gap: space.sm }}>
        {rows.map((row) => (
          <Pressable
            key={row.key}
            onPress={row.onPress}
            accessibilityRole="button"
            accessibilityLabel={`${row.label}, ${row.value}`}
            testID={`change-${row.key}`}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: space.md,
              minHeight: layout.touchTarget + space.md,
              paddingHorizontal: space.md,
              paddingVertical: space.sm,
              borderRadius: radii.md,
              borderWidth: layout.borderWidth.hairline,
              borderColor: c.borderStrong,
              backgroundColor: pressed ? c.surfaceSelected : c.surface,
            })}
          >
            {row.visual}
            <View style={{ flex: 1, gap: space.xxs }}>
              <Text variant="bodySmall" color="textSecondary">
                {row.label}
              </Text>
              <Text variant="body">{row.value}</Text>
            </View>
            <DecorativeIcon name="chevron-right" size={24} color={c.textSecondary} />
          </Pressable>
        ))}
      </View>
    </>
  );
};

ReviewView.propTypes = {
  /** The theme as built from the draft. */
  previewTheme: readerThemeShape.isRequired,
  /** The theme's Font Size, or the app's when it has none: EXTRA_SMALL … EXTRA_LARGE. */
  fontSize: PropTypes.string.isRequired,
  /** checkThemeContrast's warnings. */
  warnings: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      labelKey: PropTypes.string.isRequired,
    })
  ).isRequired,
  /** The background is a picture, so the hint about its strength applies. */
  hasImage: PropTypes.bool,
  /** One per setting: `{ key, label, value, visual, onPress }`. */
  rows: PropTypes.arrayOf(
    PropTypes.shape({
      key: PropTypes.string.isRequired,
      label: PropTypes.string.isRequired,
      value: PropTypes.string.isRequired,
      visual: PropTypes.node,
      onPress: PropTypes.func.isRequired,
    })
  ).isRequired,
};

export default ReviewView;
