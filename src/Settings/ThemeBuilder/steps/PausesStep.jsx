import React, { useState } from "react";
import { StyleSheet, Text as RNText, View } from "react-native";
import { readerThemeShape } from "@theme/reader";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { constant, STRINGS } from "@common";
import ColorField from "../components/ColorField";
import OptionCard from "../components/OptionCard";
import { PREVIEW_MAX_SCALE, previewTextSize, sampleGurbaniFor } from "../constants";
import { pauseIdFor } from "../flow";

const styles = StyleSheet.create({ sample: { textAlign: "center" } });

const pairShape = PropTypes.shape({
  long: PropTypes.string.isRequired,
  short: PropTypes.string.isRequired,
});

// The two Vishraam colours: the long Vishraam and the short one. Chosen as
// a PAIR, each shown on the theme's own ground in its letters, so the user sees
// whether the two can be told apart — "Recommended" (both worked out from the
// background), pairs made readable on it, or two colours of their own.
const PausesStep = ({ theme, value, automatic, choices, fields, onChange }) => {
  const { space, radii } = useTokens();
  const matched =
    value.long === null && value.short === null
      ? "auto"
      : pauseIdFor(value.long, value.short, choices);
  // The user's own two colours are shown as soon as asked for, and whenever
  // the pair in use is already their own.
  const [ownPair, setOwnPair] = useState(false);
  const showOwn = ownPair || matched === null;
  const size = previewTextSize(false, theme.typography.fontScale);
  const fontFace = theme.typography.preferredFontFace || constant.GURBANI_AKHAR_TRUE;
  const line = sampleGurbaniFor(fontFace);

  const sample = (pair) => (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        paddingVertical: space.sm,
        paddingHorizontal: space.md,
        borderRadius: radii.md,
        backgroundColor: theme.background.color,
      }}
    >
      <RNText
        maxFontSizeMultiplier={PREVIEW_MAX_SCALE}
        style={[
          styles.sample,
          {
            fontFamily: fontFace,
            fontSize: size,
            lineHeight: Math.round(size * 1.4),
            color: theme.text.gurbani.color,
          },
        ]}
      >
        {line.before}
        <RNText style={{ color: pair.long }}>{line.long}</RNText>
        {line.between}
        <RNText style={{ color: pair.short }}>{line.short}</RNText>
        {line.after}
      </RNText>
    </View>
  );

  const pairName = (choice) =>
    STRINGS.pause_pair
      .replace("{long}", STRINGS[choice.longKey])
      .replace("{short}", STRINGS[choice.shortKey]);

  return (
    <>
      <View accessibilityRole="radiogroup" style={{ gap: space.sm }}>
        <OptionCard
          title={STRINGS.recommended}
          selected={matched === "auto" && !ownPair}
          onPress={() => {
            setOwnPair(false);
            onChange({ long: null, short: null });
          }}
          stacked
          visual={sample(automatic)}
          testID="pause-auto"
        />
        {choices.map((choice) => (
          <OptionCard
            key={choice.id}
            title={pairName(choice)}
            selected={matched === choice.id && !ownPair}
            onPress={() => {
              setOwnPair(false);
              onChange({ long: choice.long, short: choice.short });
            }}
            stacked
            visual={sample(choice)}
            testID={`pause-${choice.id}`}
          />
        ))}
        <OptionCard
          title={STRINGS.custom_colors}
          selected={showOwn}
          onPress={() => setOwnPair(true)}
          testID="pause-own"
        />
      </View>
      {showOwn ? (
        <View style={{ gap: space.sm }}>
          {fields.map((field) => (
            <ColorField
              key={field.key}
              label={field.label}
              color={field.color}
              automatic={field.automatic}
              onPress={field.onPress}
              testID={`color-field-${field.key}`}
            />
          ))}
        </View>
      ) : null}
    </>
  );
};

PausesStep.propTypes = {
  /** The draft built as the Reader builds it: its ground, ink and letters. */
  theme: readerThemeShape.isRequired,
  /** The colours picked; null for an automatic one. */
  value: PropTypes.shape({ long: PropTypes.string, short: PropTypes.string }).isRequired,
  /** The pair the theme takes when both are left automatic. */
  automatic: pairShape.isRequired,
  /** flow.pauseChoices. */
  choices: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      long: PropTypes.string.isRequired,
      short: PropTypes.string.isRequired,
      longKey: PropTypes.string.isRequired,
      shortKey: PropTypes.string.isRequired,
    })
  ).isRequired,
  /** The long and short colour fields (ColorField's props), for a pair of one's own. */
  fields: PropTypes.arrayOf(
    PropTypes.shape({
      key: PropTypes.string.isRequired,
      label: PropTypes.string.isRequired,
      color: PropTypes.string.isRequired,
      automatic: PropTypes.bool,
      onPress: PropTypes.func.isRequired,
    })
  ).isRequired,
  /** `({ long, short })`, each a colour or null for automatic. */
  onChange: PropTypes.func.isRequired,
};

export default PausesStep;
