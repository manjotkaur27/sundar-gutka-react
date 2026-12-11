import React from "react";
import { Pressable, View } from "react-native";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { STRINGS } from "@common";
import { Text } from "../../../common/components/ui";
import DecorativeIcon from "./DecorativeIcon";

const SWATCH = 28;

// One colour the user can change: swatch, name and hex code. Every colour
// the builder lists one by one — background, gradient ends and the two
// Vishraam colours — is one of these.
//
// A colour can be AUTOMATIC: nothing picked, so the theme works it out from
// the background. It then says so beside the code of the colour in use, so
// the field never shows a colour other than the one on screen.
//
// Full width, one per line, with the name and code on lines of their own:
// that is what lets a long translated name, the largest text size and a
// narrow screen all fit without a word breaking in the middle.
const ColorField = ({ label, color, onPress, automatic = false, testID = undefined }) => {
  const { c, space, layout, radii } = useTokens();
  const hex = color.toUpperCase();
  const value = automatic ? `${STRINGS.automatic} · ${hex}` : hex;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}, ${value}`}
      accessibilityHint={STRINGS.change_color}
      testID={testID}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        minHeight: layout.touchTarget,
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        borderRadius: radii.md,
        borderWidth: layout.borderWidth.hairline,
        borderColor: c.borderStrong,
        backgroundColor: pressed ? c.surfaceSelected : c.surface,
      })}
    >
      <View
        style={{
          width: SWATCH,
          height: SWATCH,
          borderRadius: SWATCH / 2,
          backgroundColor: color,
          borderWidth: layout.borderWidth.hairline,
          borderColor: c.borderStrong,
        }}
      />
      <View style={{ flex: 1 }}>
        <Text variant="caption" color="textSecondary">
          {label}
        </Text>
        <Text variant="body">{value}</Text>
      </View>
      <DecorativeIcon name="palette" size={20} color={c.textSecondary} />
    </Pressable>
  );
};

ColorField.propTypes = {
  /** Localised name of the colour. */
  label: PropTypes.string.isRequired,
  /** `#RRGGBB`: the colour in use, picked or automatic. */
  color: PropTypes.string.isRequired,
  onPress: PropTypes.func.isRequired,
  /** True when nothing is picked and `color` is the one worked out. */
  automatic: PropTypes.bool,
  testID: PropTypes.string,
};

export default ColorField;
