import React from "react";
import { StyleSheet, View } from "react-native";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { FONT_SIZE_MULTIPLIERS, scaleForFontSize } from "@common/textScale";
import DecorativeIcon from "../components/DecorativeIcon";
import OptionCard from "../components/OptionCard";

const LARGEST = Math.max(...Object.values(FONT_SIZE_MULTIPLIERS));

const styles = StyleSheet.create({ mark: { alignItems: "center", justifyContent: "center" } });

// The app's Font Size setting, asked again for the theme: choosing the theme
// sets the app to the size chosen here. The preview above draws the lines at
// it; each choice's mark grows as the setting does, in a box the size of the
// largest so the names line up.
const SizeStep = ({ value, sizes, onChange }) => {
  const { c, space, layout } = useTokens();
  const box = Math.ceil(layout.icon.md * LARGEST);
  return (
    <View accessibilityRole="radiogroup" style={{ gap: space.sm }}>
      {sizes.map((size) => (
        <OptionCard
          key={size.key}
          title={size.title}
          selected={size.key === value}
          onPress={() => onChange(size.key)}
          testID={`size-${size.key}`}
          visual={
            <View style={[styles.mark, { width: box, height: box }]}>
              <DecorativeIcon
                name="format-size"
                size={Math.round(layout.icon.md * scaleForFontSize(size.key))}
                color={c.textPrimary}
              />
            </View>
          }
        />
      ))}
    </View>
  );
};

SizeStep.propTypes = {
  /** The chosen size: EXTRA_SMALL … EXTRA_LARGE. */
  value: PropTypes.string.isRequired,
  /** `{ key, title }` each, as the Font Size setting lists them. */
  sizes: PropTypes.arrayOf(
    PropTypes.shape({ key: PropTypes.string.isRequired, title: PropTypes.string.isRequired })
  ).isRequired,
  onChange: PropTypes.func.isRequired,
};

export default SizeStep;
