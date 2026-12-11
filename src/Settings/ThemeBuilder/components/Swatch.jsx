import React from "react";
import { Image, StyleSheet, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";

// A theme's ground in miniature: its colour, a gradient over it, or a picture
// drawn over it at the strength the theme draws it. Round, `size` across.
// Ringed in the secondary text colour, which reads on every screen ground, so
// a swatch the colour of the screen (navy on a navy page) still shows.
const Swatch = ({ ground, gradient = null, image = null, imageOpacity = 1, size = 22 }) => {
  const { c } = useTokens();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        overflow: "hidden",
        borderWidth: 1,
        borderColor: c.textSecondary,
        backgroundColor: ground,
      }}
    >
      {gradient ? (
        <LinearGradient
          colors={gradient.stops}
          start={gradient.start}
          end={gradient.end}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {image ? (
        <Image
          source={{ uri: image }}
          style={[StyleSheet.absoluteFill, { opacity: imageOpacity }]}
          accessibilityIgnoresInvertColors
        />
      ) : null}
    </View>
  );
};

Swatch.propTypes = {
  ground: PropTypes.string.isRequired,
  gradient: PropTypes.shape({
    stops: PropTypes.arrayOf(PropTypes.string).isRequired,
    start: PropTypes.shape({ x: PropTypes.number, y: PropTypes.number }).isRequired,
    end: PropTypes.shape({ x: PropTypes.number, y: PropTypes.number }).isRequired,
  }),
  /** A URI the native Image can load. */
  image: PropTypes.string,
  imageOpacity: PropTypes.number,
  size: PropTypes.number,
};

export default Swatch;
