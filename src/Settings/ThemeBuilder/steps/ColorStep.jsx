import React from "react";
import PropTypes from "prop-types";
import { STRINGS } from "@common";
import ColorChoiceGrid from "../components/ColorChoiceGrid";
import { choiceIdFor } from "../flow";

// One colour — the translation, the transliteration, or the accent.
//
// "Recommended" is the colour worked out from the background (the field left
// automatic); then the user's own colour, picked from the full picker; then
// named colours made readable on this background.
const ColorStep = ({ label, value = null, automatic, choices, onChange, onCustom, testID }) => {
  const matched = value === null ? null : choiceIdFor(value, choices);
  const grid = [
    { id: "auto", label, color: automatic, ourPick: true, selected: value === null },
    ...choices.map((choice) => ({
      id: choice.id,
      label: STRINGS[choice.nameKey],
      color: choice.color,
      selected: value !== null && choice.id === matched,
    })),
  ];

  return (
    <ColorChoiceGrid
      choices={grid}
      label={label}
      onSelect={(id) => {
        if (id === "auto") onChange(null);
        else onChange(choices.find((choice) => choice.id === id).color);
      }}
      custom={{
        onPress: onCustom,
        choice: value !== null && matched === null ? { color: value } : null,
      }}
      testID={testID}
    />
  );
};

ColorStep.propTypes = {
  /** The colour's name, for screen readers. */
  label: PropTypes.string.isRequired,
  /** The colour picked, or null for automatic. */
  value: PropTypes.string,
  /** The colour the field takes when left automatic. */
  automatic: PropTypes.string.isRequired,
  /** flow.colorChoices for this field. */
  choices: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      nameKey: PropTypes.string.isRequired,
      color: PropTypes.string.isRequired,
    })
  ).isRequired,
  /** `(hex | null)`: null hands the colour back to automatic. */
  onChange: PropTypes.func.isRequired,
  /** Opens the full colour picker. */
  onCustom: PropTypes.func.isRequired,
  testID: PropTypes.string.isRequired,
};

export default ColorStep;
