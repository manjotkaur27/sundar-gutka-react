import React from "react";
import { View } from "react-native";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { STRINGS } from "@common";
import DecorativeIcon from "../components/DecorativeIcon";
import OptionCard from "../components/OptionCard";
import { ALIGN_CHOICES, alignChoiceFor } from "../flow";

// How the theme lines up each verse. Left, the Reader's own, is the
// recommended one. The preview above shows the choice on a verse with its
// transliteration and translation, which follow it; Manglacharan is not
// affected.
const AlignStep = ({ value = null, onChange }) => {
  const { c, space, layout } = useTokens();
  const chosen = alignChoiceFor(value).id;
  return (
    <View accessibilityRole="radiogroup" style={{ gap: space.sm }}>
      {ALIGN_CHOICES.map((choice) => (
        <OptionCard
          key={choice.id}
          title={STRINGS[choice.titleKey]}
          description={choice.descriptionKey ? STRINGS[choice.descriptionKey] : null}
          selected={choice.id === chosen}
          onPress={() => onChange(choice.value)}
          testID={`align-${choice.id}`}
          visual={<DecorativeIcon name={choice.icon} size={layout.icon.lg} color={c.textPrimary} />}
        />
      ))}
    </View>
  );
};

AlignStep.propTypes = {
  /** One of VERSE_ALIGNMENTS, or null for the Reader's own. */
  value: PropTypes.string,
  onChange: PropTypes.func.isRequired,
};

export default AlignStep;
