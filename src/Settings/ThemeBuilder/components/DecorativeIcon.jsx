import React from "react";
import { Icon } from "@rneui/themed";
import PropTypes from "prop-types";

// A Material icon that only decorates a control or a message already labelled
// in words. Hidden from screen readers: the icon library gives every icon a
// "button" role and exposes its font glyph as text, so TalkBack otherwise
// stops on it and reads out a private-use character.
const DecorativeIcon = ({ name, size, color }) => (
  <Icon
    name={name}
    type="material"
    size={size}
    color={color}
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
  />
);

DecorativeIcon.propTypes = {
  name: PropTypes.string.isRequired,
  size: PropTypes.number.isRequired,
  color: PropTypes.string.isRequired,
};

export default DecorativeIcon;
