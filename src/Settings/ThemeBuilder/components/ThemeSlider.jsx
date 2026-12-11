import React from "react";
import { View } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import { Slider } from "@miblanchard/react-native-slider";
import { pickInk } from "@theme/reader/customTheme";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { Text } from "../../../common/components/ui";

const TRACK_HEIGHT = 12;
const THUMB_SIZE = 28;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// A labelled slider the Theme Builder's three ranges share (hue, brightness,
// image opacity).
//
// The slider library draws a plain View with no accessibility of its own, so
// a screen reader saw nothing there. Its extra props land on its container, so
// the container becomes one adjustable control: it announces its label and
// value, and the platform's adjust gesture (swipe up or down on iOS, and on
// Android with TalkBack 9.1 and later) moves it one `accessibilityStep`.
//
// `trackColors` paints the track as a gradient — the hue rainbow, or the
// dark-to-light ramp of the current hue — so the track itself shows what each
// position gives.
const ThemeSlider = ({
  label,
  value,
  min,
  max,
  step,
  onChange,
  valueText,
  accessibilityStep = undefined,
  trackColors = null,
  thumbColor = undefined,
}) => {
  const { c, space, layout } = useTokens();
  const nudge = accessibilityStep ?? step;

  const onAccessibilityAction = ({ nativeEvent }) => {
    if (nativeEvent.actionName === "increment") onChange(clamp(value + nudge, min, max));
    if (nativeEvent.actionName === "decrement") onChange(clamp(value - nudge, min, max));
  };

  return (
    <View style={{ gap: space.xs }}>
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          justifyContent: "space-between",
          columnGap: space.sm,
        }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Text variant="caption" color="textSecondary">
          {label}
        </Text>
        <Text variant="bodySmall">{valueText}</Text>
      </View>
      <View style={{ minHeight: layout.touchTarget, justifyContent: "center" }}>
        {trackColors ? (
          <LinearGradient
            colors={trackColors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: "50%",
              marginTop: -TRACK_HEIGHT / 2,
              height: TRACK_HEIGHT,
              borderRadius: TRACK_HEIGHT / 2,
              borderWidth: layout.borderWidth.hairline,
              borderColor: c.border,
            }}
          />
        ) : null}
        <Slider
          value={value}
          minimumValue={min}
          maximumValue={max}
          step={step}
          onValueChange={([next]) => onChange(next)}
          containerStyle={{ minHeight: layout.touchTarget }}
          trackStyle={{
            height: TRACK_HEIGHT,
            borderRadius: TRACK_HEIGHT / 2,
            backgroundColor: trackColors ? "transparent" : c.controlTrackOff,
          }}
          minimumTrackTintColor={trackColors ? "transparent" : c.controlAccent}
          thumbStyle={{
            width: THUMB_SIZE,
            height: THUMB_SIZE,
            borderRadius: THUMB_SIZE / 2,
            borderWidth: 2,
            // A thumb painted the colour being picked gets a ring that
            // contrasts with that colour, so a white or black thumb never
            // disappears into the end of its own ramp.
            borderColor: thumbColor ? pickInk([thumbColor]).ink : c.surface,
            backgroundColor: thumbColor ?? c.controlAccent,
          }}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={label}
          accessibilityValue={{ text: valueText }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={onAccessibilityAction}
        />
      </View>
    </View>
  );
};

ThemeSlider.propTypes = {
  /** Localised name of what the slider sets. */
  label: PropTypes.string.isRequired,
  value: PropTypes.number.isRequired,
  min: PropTypes.number.isRequired,
  max: PropTypes.number.isRequired,
  step: PropTypes.number.isRequired,
  onChange: PropTypes.func.isRequired,
  /** The value as shown and as read out, e.g. "40%". */
  valueText: PropTypes.string.isRequired,
  /** How far one screen-reader adjust gesture moves it; `step` by default. */
  accessibilityStep: PropTypes.number,
  trackColors: PropTypes.arrayOf(PropTypes.string),
  thumbColor: PropTypes.string,
};

export default ThemeSlider;
