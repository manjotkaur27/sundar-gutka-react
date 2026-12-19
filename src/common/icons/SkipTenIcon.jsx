import React from "react";
import Svg, { Path, Polyline, Rect } from "react-native-svg";
import PropTypes from "prop-types";

// A circular arrow round a "10": back ten seconds or forward ten seconds. The
// two are mirror images of the arrow only — the numerals read the same way in
// both.
const ARROWS = {
  back: {
    head: "9.57 15.41 12.17 24.05 20.81 21.44",
    arc: "M12.14 23.94a21.91 21.91 0 1 1-.91 13.25",
  },
  forward: {
    head: "54.43 15.41 51.83 24.05 43.19 21.44",
    arc: "M51.86 23.94a21.91 21.91 0 1 0 .91 13.25",
  },
};

const SkipTenIcon = ({ direction, size = 24, color }) => {
  const arrow = ARROWS[direction];
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <Polyline
        points={arrow.head}
        stroke={color}
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path d={arrow.arc} stroke={color} strokeWidth="4" strokeLinecap="round" />
      {/* "1" */}
      <Path
        d="M25.5 38.8V25.5a.09.09 0 0 0-.16-.07s-1.9 2.7-3.3 3.8"
        stroke={color}
        strokeWidth="4"
        strokeLinecap="round"
      />
      {/* "0" */}
      <Rect x="31" y="24.5" width="9" height="15" rx="4.5" stroke={color} strokeWidth="4" />
    </Svg>
  );
};

SkipTenIcon.propTypes = {
  direction: PropTypes.oneOf(["back", "forward"]).isRequired,
  size: PropTypes.number,
  color: PropTypes.string.isRequired,
};

export default SkipTenIcon;
