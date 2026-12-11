import React, { useEffect, useState } from "react";
import { Pressable, TextInput, View } from "react-native";
import { colorPickerPalette } from "@theme/palette";
import PropTypes from "prop-types";
import useTextScale from "@common/hooks/useTextScale";
import useTokens from "@common/hooks/useTokens";
import { osScaleCap } from "@common/textScale";
import { STRINGS } from "@common";
import { Button, Text } from "../../../common/components/ui";
import { hexToHsl, hslToHex, normalizeHex, parseHexInput } from "../colorPickerUtils";
import ThemeDialog from "./ThemeDialog";
import ThemeSlider from "./ThemeSlider";

const SWATCH = 56;
const DOT = 32;
const LIGHTNESS = { min: 5, max: 95 };
// The hue track, built from the same conversion the slider uses, so a position
// on the track is exactly the colour that position gives.
const HUE_TRACK = [0, 60, 120, 180, 240, 300, 360].map((h) => hslToHex(h, 100, 50));
const FALLBACK = colorPickerPalette[0];

const clampLightness = (l) => Math.min(LIGHTNESS.max, Math.max(LIGHTNESS.min, l));

// Picks one colour.
//
// The HEX is the colour; HSL only positions the sliders. Opening and pressing
// Done hands back exactly the colour that came in — it is never rebuilt from
// rounded slider values. A slider or a swatch replaces the hex; typing does
// too, but only once the code is complete, so a six-digit code can be typed
// straight through and the field never rewrites itself mid-entry.
//
// Whether the colour reads on the background is told on the theme's review,
// not here, so picking a colour is never interrupted by a warning.
//
// A colour that can be automatic passes `onAutomatic`, which adds the button
// that hands it back. While it IS automatic, Done with the colour untouched
// leaves it automatic: looking at a colour is not choosing it.
const ColorPickerModal = ({
  visible,
  title,
  initialColor = undefined,
  automatic = false,
  onAutomatic = null,
  onSelect,
  onClose,
}) => {
  const { c, space, layout, radii } = useTokens();
  const { app: multiplier, max } = useTextScale();
  const [hex, setHex] = useState(FALLBACK);
  const [hsl, setHsl] = useState(() => hexToHsl(FALLBACK));
  const [text, setText] = useState("");

  const show = (next, nextHsl = hexToHsl(next)) => {
    setHex(next);
    setHsl(nextHsl);
    setText(next.slice(1));
  };

  useEffect(() => {
    if (visible) show(normalizeHex(initialColor) || FALLBACK);
  }, [visible, initialColor]);

  const moveSlider = (patch) => {
    const next = { ...hsl, ...patch };
    show(hslToHex(next.h, next.s, next.l), next);
  };

  const onChangeText = (input) => {
    const clean = input
      .replace(/[^0-9A-Fa-f]/g, "")
      .slice(0, 6)
      .toUpperCase();
    setText(clean);
    const complete = parseHexInput(clean);
    if (complete) {
      setHex(complete);
      setHsl(hexToHsl(complete));
    }
  };

  // Leaving the field settles it: a three-digit shorthand is expanded, and an
  // unfinished code goes back to the colour currently shown.
  const settleText = () => {
    const committed = parseHexInput(text, { allowShort: true });
    if (committed) show(committed);
    else setText(hex.slice(1));
    return committed || hex;
  };

  const confirm = () => {
    const picked = settleText();
    if (!automatic || picked !== normalizeHex(initialColor)) onSelect(picked);
    onClose();
  };

  const useAutomatic = () => {
    onAutomatic();
    onClose();
  };

  const lightness = clampLightness(hsl.l);
  const grow = { flexGrow: 1, flexBasis: "auto" };

  return (
    <ThemeDialog
      visible={visible}
      title={title}
      onClose={onClose}
      footer={
        // A wrapping row, like the save dialog: side by side when they fit, one
        // per line when a translation makes them too wide.
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
          {onAutomatic ? (
            <Button
              title={STRINGS.use_automatic}
              variant="secondary"
              onPress={useAutomatic}
              style={grow}
              testID="color-automatic"
            />
          ) : null}
          <Button
            title={STRINGS.DONE}
            variant="primary"
            onPress={confirm}
            style={grow}
            testID="color-done"
          />
        </View>
      }
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
        <View
          style={{
            width: SWATCH,
            height: SWATCH,
            borderRadius: radii.md,
            backgroundColor: hex,
            borderWidth: layout.borderWidth.hairline,
            borderColor: c.borderStrong,
          }}
        />
        <View style={{ flex: 1, gap: space.xs }}>
          <Text variant="bodySmall" color="textSecondary">
            {STRINGS.current_selection}
          </Text>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              minHeight: layout.touchTarget,
              paddingHorizontal: space.md,
              borderRadius: radii.sm,
              borderWidth: layout.borderWidth.hairline,
              borderColor: c.borderStrong,
              backgroundColor: c.surface,
            }}
          >
            <Text variant="label" color="textSecondary">
              #
            </Text>
            <TextInput
              value={text}
              onChangeText={onChangeText}
              onBlur={settleText}
              onSubmitEditing={settleText}
              placeholder="RRGGBB"
              placeholderTextColor={c.textDisabled}
              autoCapitalize="characters"
              autoCorrect={false}
              // Seven, not six: a pasted "#D35400" must arrive whole — the
              // handler strips the "#" and keeps six digits.
              maxLength={7}
              returnKeyType="done"
              accessibilityLabel={STRINGS.hex_code}
              allowFontScaling
              maxFontSizeMultiplier={osScaleCap(multiplier, max)}
              testID="hex-input"
              style={{
                flex: 1,
                paddingVertical: space.sm,
                paddingStart: space.xs,
                fontSize: 16 * multiplier,
                color: c.textPrimary,
              }}
            />
          </View>
        </View>
      </View>

      <ThemeSlider
        label={STRINGS.hue}
        value={hsl.h}
        min={0}
        max={360}
        step={1}
        accessibilityStep={10}
        valueText={`${Math.round(hsl.h)}°`}
        onChange={(h) => moveSlider({ h })}
        trackColors={HUE_TRACK}
        thumbColor={hslToHex(hsl.h, 100, 50)}
      />

      {/* Without it a grey — white, black, or any colour a hex code made
          grey — could never take on a hue: moving the hue of a colour with no
          saturation changes nothing. */}
      <ThemeSlider
        label={STRINGS.saturation}
        value={hsl.s}
        min={0}
        max={100}
        step={1}
        accessibilityStep={5}
        valueText={`${Math.round(hsl.s)}%`}
        onChange={(s) => moveSlider({ s })}
        trackColors={[hslToHex(hsl.h, 0, lightness), hslToHex(hsl.h, 100, lightness)]}
        thumbColor={hex}
      />

      <ThemeSlider
        label={STRINGS.brightness}
        value={lightness}
        min={LIGHTNESS.min}
        max={LIGHTNESS.max}
        step={1}
        accessibilityStep={5}
        valueText={`${Math.round(lightness)}%`}
        onChange={(l) => moveSlider({ l })}
        trackColors={[
          hslToHex(hsl.h, hsl.s, LIGHTNESS.min),
          hslToHex(hsl.h, hsl.s, 50),
          hslToHex(hsl.h, hsl.s, LIGHTNESS.max),
        ]}
        thumbColor={hex}
      />

      <View style={{ gap: space.xs }}>
        <Text variant="caption" color="textSecondary">
          {STRINGS.quick_presets}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap" }} accessibilityRole="radiogroup">
          {colorPickerPalette.map((swatch) => {
            const value = normalizeHex(swatch);
            const isSelected = value === hex;
            return (
              <Pressable
                key={value}
                onPress={() => show(value)}
                accessibilityRole="radio"
                accessibilityState={{ checked: isSelected }}
                accessibilityLabel={STRINGS.color_swatch.replace("{hex}", value)}
                style={{
                  width: layout.touchTarget,
                  height: layout.touchTarget,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <View
                  style={{
                    width: DOT,
                    height: DOT,
                    borderRadius: DOT / 2,
                    backgroundColor: value,
                    borderWidth: isSelected ? 3 : layout.borderWidth.hairline,
                    borderColor: isSelected ? c.accent : c.borderStrong,
                  }}
                />
              </Pressable>
            );
          })}
        </View>
      </View>
    </ThemeDialog>
  );
};

ColorPickerModal.propTypes = {
  visible: PropTypes.bool.isRequired,
  /** Localised: which colour is being picked. */
  title: PropTypes.string.isRequired,
  initialColor: PropTypes.string,
  /** The colour is automatic now, and `initialColor` is the one worked out. */
  automatic: PropTypes.bool,
  /** Hands the colour back to automatic; omit for a colour that cannot be. */
  onAutomatic: PropTypes.func,
  onSelect: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

export default ColorPickerModal;
