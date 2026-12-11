import React from "react";
import { StyleSheet, Text as RNText, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import radii from "@theme/radii";
import { readerThemeShape } from "@theme/reader";
import space from "@theme/space";
import PropTypes from "prop-types";
import { constant } from "@common";
import { fontSizeForReader } from "../../../ReaderScreen/utils";
import ThemePicture from "../../Themes/ThemePicture";
import {
  PREVIEW_MAX_SCALE,
  previewTextSize,
  sampleGurbaniFor,
  SAMPLE_TRANSLATION,
  SAMPLE_TRANSLITERATION,
} from "../constants";

// How faint the lines a step is NOT about are drawn, so the one it is about
// stands out — and still shows how it sits beside the rest.
const DIMMED = 0.4;
const OUTLINE = 2;

const styles = StyleSheet.create({
  outlined: {
    borderWidth: OUTLINE,
    borderStyle: "dashed",
    borderRadius: radii.sm,
    padding: space.xs,
  },
});

// A few lines of Bani drawn the way the Reader will draw them in a custom
// theme: on its ground (solid, gradient, or image over a colour), in its ink,
// with its translation, transliteration and Vishram colours. Every preview in
// the builder is this.
//
// Every colour comes from the built theme record, so the Gurbani ink shown is
// the one the Reader will use, not a second guess at it. The sizes come from
// the Reader's own sizing for the app's Font Size setting; the phone's text
// size is applied on top by the platform, as it is to the Reader's page.
//
// The lines are one verse with its transliteration and translation, so they
// line up as the Reader lines up a verse: on the left, or as the theme says.
// (Manglacharan stays centred in the Reader whatever the theme, which is why
// the sample is a verse.)
// Justify falls back to the left on Android 7, which has no justified text;
// the Reader's page, a WebView, justifies there too.
//
// `focus` names the part a step of the builder is choosing; that part is
// outlined and the others drawn faintly. `children` are drawn above the lines
// and count as the "accent" part.
const ThemeSample = ({
  theme,
  fontSize = undefined,
  focus = null,
  compact = false,
  children = null,
  style = undefined,
}) => {
  const { text, vishraam, background, customGradient, typography } = theme;
  const gurbaniSize = compact
    ? previewTextSize(false, typography.fontScale)
    : fontSizeForReader(fontSize, 0, false, typography.fontScale);
  const metaSize = compact
    ? previewTextSize(true, typography.fontScale)
    : fontSizeForReader(fontSize, 0, true, typography.fontScale);
  const maxScale = compact ? PREVIEW_MAX_SCALE : undefined;
  const fontFace = typography.preferredFontFace || constant.GURBANI_AKHAR_TRUE;
  const line = sampleGurbaniFor(fontFace);
  const textAlign = typography.verseAlign || "left";

  // A part is outlined when it is the focus, faint when another part is.
  const part = (names, node) => {
    if (!focus) return node;
    if (!names.includes(focus)) return <View style={{ opacity: DIMMED }}>{node}</View>;
    return <View style={[styles.outlined, { borderColor: text.gurbani.color }]}>{node}</View>;
  };

  const body = (
    <>
      {children ? part(["accent"], children) : null}
      {part(
        ["gurbani", "vishraam"],
        <RNText
          maxFontSizeMultiplier={maxScale}
          style={{
            textAlign,
            fontFamily: fontFace,
            fontSize: gurbaniSize,
            lineHeight: Math.round(gurbaniSize * 1.4),
            color: text.gurbani.color,
          }}
        >
          {line.before}
          <RNText style={{ color: vishraam.main }}>{line.long}</RNText>
          {line.between}
          <RNText style={{ color: vishraam.yamki }}>{line.short}</RNText>
          {line.after}
        </RNText>
      )}
      {part(
        ["transliteration"],
        <RNText
          maxFontSizeMultiplier={maxScale}
          style={{
            textAlign,
            fontSize: metaSize,
            lineHeight: Math.round(metaSize * 1.3),
            color: text.transliteration.color,
          }}
        >
          {SAMPLE_TRANSLITERATION}
        </RNText>
      )}
      {part(
        ["translation"],
        <RNText
          maxFontSizeMultiplier={maxScale}
          style={{
            textAlign,
            fontSize: metaSize,
            lineHeight: Math.round(metaSize * 1.3),
            color: text.translation.color,
          }}
        >
          {SAMPLE_TRANSLATION}
        </RNText>
      )}
    </>
  );

  if (customGradient) {
    return (
      <LinearGradient
        colors={customGradient.stops}
        start={customGradient.start}
        end={customGradient.end}
        style={style}
      >
        {body}
      </LinearGradient>
    );
  }

  return (
    <View style={[style, { backgroundColor: background.color }]}>
      {background.image ? (
        <ThemePicture
          source={{ uri: background.image }}
          opacity={background.imageOpacity}
          layout={background.imagePlacement}
        />
      ) : null}
      {body}
    </View>
  );
};

ThemeSample.propTypes = {
  /** The built custom theme record (buildCustomReaderTheme). */
  theme: readerThemeShape.isRequired,
  /** The app's Font Size setting: EXTRA_SMALL … EXTRA_LARGE. Not used when compact. */
  fontSize: PropTypes.string,
  /** The part a builder step is choosing, outlined; the rest drawn faintly. */
  focus: PropTypes.oneOf(["gurbani", "vishraam", "transliteration", "translation", "accent"]),
  /** A preview card's size rather than the Reader's (see PREVIEW_MAX_SCALE). */
  compact: PropTypes.bool,
  /** Drawn above the sample, on the same ground. */
  children: PropTypes.node,
  style: PropTypes.oneOfType([PropTypes.object, PropTypes.array]),
};

export default ThemeSample;
