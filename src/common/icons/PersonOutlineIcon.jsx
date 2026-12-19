import React from "react";
import Svg, { Path } from "react-native-svg";
import PropTypes from "prop-types";

// A person in outline, matching the stroke icons beside it (PersonIcon is the
// filled avatar glyph).
const PersonOutlineIcon = ({ size = 24, color }) => (
  <Svg
    width={size}
    height={size}
    fill="none"
    stroke={color}
    strokeWidth="1.5"
    viewBox="0 0 24 24"
    strokeLinecap="round"
    strokeLinejoin="round"
    xmlns="http://www.w3.org/2000/svg"
  >
    <Path d="M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8" />
    <Path d="M4.5 20.5c0-3.59 3.36-6.5 7.5-6.5s7.5 2.91 7.5 6.5" />
  </Svg>
);

PersonOutlineIcon.propTypes = {
  size: PropTypes.number,
  color: PropTypes.string.isRequired,
};

export default PersonOutlineIcon;
