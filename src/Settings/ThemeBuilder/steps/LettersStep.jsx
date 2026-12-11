import React from "react";
import { StyleSheet, Text as RNText, View } from "react-native";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import OptionCard from "../components/OptionCard";
import { PREVIEW_MAX_SCALE, previewTextSize, sampleGurbaniFor } from "../constants";

const styles = StyleSheet.create({ sample: { textAlign: "center" } });

const sampleIn = (fontFace) => Object.values(sampleGurbaniFor(fontFace)).join("");

// The letters the Gurbani is written in. Each choice is the same line of
// Gurbani in that font, at a preview's size (see PREVIEW_MAX_SCALE), so the
// user picks by reading rather than by a font's name.
const LettersStep = ({ fontFamily, fontFaces, onChange }) => {
  const { c, space } = useTokens();
  const size = previewTextSize(false);
  return (
    <View accessibilityRole="radiogroup" style={{ gap: space.sm }}>
      {fontFaces.map((face) => (
        <OptionCard
          key={face.key}
          title={face.title}
          selected={face.key === fontFamily}
          onPress={() => onChange(face.key)}
          stacked
          testID={`font-${face.key}`}
          visual={
            <RNText
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              maxFontSizeMultiplier={PREVIEW_MAX_SCALE}
              style={[
                styles.sample,
                {
                  fontFamily: face.key,
                  fontSize: size,
                  lineHeight: Math.round(size * 1.4),
                  color: c.textPrimary,
                },
              ]}
            >
              {sampleIn(face.key)}
            </RNText>
          }
        />
      ))}
    </View>
  );
};

LettersStep.propTypes = {
  fontFamily: PropTypes.string.isRequired,
  /** `{ key, title }` each: the font, and its name in the app's language. */
  fontFaces: PropTypes.arrayOf(
    PropTypes.shape({ key: PropTypes.string.isRequired, title: PropTypes.string.isRequired })
  ).isRequired,
  onChange: PropTypes.func.isRequired,
};

export default LettersStep;
