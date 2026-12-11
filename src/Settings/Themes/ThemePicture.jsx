import React, { useState } from "react";
import { Image, StyleSheet, useWindowDimensions, View } from "react-native";
import { DEFAULT_PICTURE_LAYOUT, orientationOf, pictureFrame } from "@theme/reader/pictureLayout";
import { pictureLayoutShape } from "@theme/reader/propTypes";
import PropTypes from "prop-types";

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFillObject, overflow: "hidden" },
});

// A theme's picture behind a preview, cropped the way the Reader crops it.
//
// React Native's own resizeMode always centres and cannot zoom, so the
// picture is placed by hand: once the layer's size and the picture's size are
// both known, pictureFrame works out where it goes — the same arithmetic as
// the Reader's CSS. Until then it is drawn covering and centred, so nothing
// pops in empty.
//
// A preview stands for the page as it would look right now, so the crop is the
// one for the orientation the phone is in; `orientation` overrides that for a
// view drawn as a particular screen shape.
const ThemePicture = ({
  source,
  opacity = 1,
  layout = DEFAULT_PICTURE_LAYOUT,
  orientation = null,
}) => {
  const window = useWindowDimensions();
  const [box, setBox] = useState(null);
  const [natural, setNatural] = useState(null);
  const key = typeof source === "number" ? source : source?.uri;
  // A size measured for an earlier picture would distort this one.
  const size = natural?.key === key ? natural : null;
  const placement = layout[orientation || orientationOf(window)];
  const frame = pictureFrame(box, size, placement);

  return (
    <View
      style={styles.layer}
      pointerEvents="none"
      onLayout={({ nativeEvent }) => {
        const { width, height } = nativeEvent.layout;
        setBox((b) => (b?.width === width && b?.height === height ? b : { width, height }));
      }}
    >
      <Image
        source={source}
        onLoad={({ nativeEvent }) => {
          const { width, height } = nativeEvent?.source || {};
          if (width > 0 && height > 0) setNatural({ key, width, height });
        }}
        resizeMode={frame ? "stretch" : "cover"}
        style={
          frame
            ? { position: "absolute", ...frame, opacity }
            : [StyleSheet.absoluteFill, { opacity }]
        }
        accessibilityIgnoresInvertColors
        testID="theme-picture"
      />
    </View>
  );
};

ThemePicture.propTypes = {
  /** `{ uri }`, or a require()d asset. */
  source: PropTypes.oneOfType([PropTypes.shape({ uri: PropTypes.string }), PropTypes.number])
    .isRequired,
  opacity: PropTypes.number,
  layout: pictureLayoutShape,
  orientation: PropTypes.oneOf(["portrait", "landscape"]),
};

export default ThemePicture;
