import React from "react";
import { Pressable, View } from "react-native";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { Text } from "../../../common/components/ui";
import DecorativeIcon from "./DecorativeIcon";

// A single choice from a few, as a row of chips — the background type and the
// gradient direction.
//
// The row wraps and each chip grows to fill it, with no fixed width or height:
// side by side when the labels fit, onto further lines when a translation, the
// text size or a narrow screen makes them too wide. The chosen chip carries a
// tick and a heavier border, so the choice never rests on colour alone.
const ChoiceChips = ({ options, value, onChange, label }) => {
  const { c, space, layout, radii } = useTokens();

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}
    >
      {options.map((option) => {
        const selected = option.key === value;
        return (
          <Pressable
            key={option.key}
            onPress={() => onChange(option.key)}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={option.label}
            testID={`choice-${option.key}`}
            style={({ pressed }) => ({
              flexGrow: 1,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: space.xs,
              minHeight: layout.touchTarget,
              paddingHorizontal: space.md,
              paddingVertical: space.sm,
              borderRadius: radii.md,
              borderWidth: selected ? 2 : layout.borderWidth.hairline,
              borderColor: selected ? c.controlAccent : c.borderStrong,
              backgroundColor: pressed || selected ? c.surfaceSelected : c.surface,
            })}
          >
            {selected ? <DecorativeIcon name="check" size={18} color={c.controlAccent} /> : null}
            <Text variant="body" align="center" style={{ flexShrink: 1 }}>
              {option.label}
            </Text>
            {option.glyph ? (
              <Text
                variant="body"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                {option.glyph}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
};

ChoiceChips.propTypes = {
  options: PropTypes.arrayOf(
    PropTypes.shape({
      key: PropTypes.string.isRequired,
      /** Localised. */
      label: PropTypes.string.isRequired,
      /** A decorative symbol after the label, hidden from screen readers. */
      glyph: PropTypes.string,
    })
  ).isRequired,
  value: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
  /** Localised name of the choice, for screen readers. */
  label: PropTypes.string.isRequired,
};

export default ChoiceChips;
