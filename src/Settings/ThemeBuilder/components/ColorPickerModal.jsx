import React, { useEffect, useMemo, useState } from "react";
import { StyleSheet, TextInput, TouchableOpacity, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import { Slider } from "@miblanchard/react-native-slider";
import { Icon } from "@rneui/themed";
import { colorPickerPalette, hueRainbowStops } from "@theme/palette";
import { contrastRatio } from "@theme/reader/contrast";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { CloseIcon } from "@common/icons";
import { STRINGS, constant } from "@common";
import { Button, Text } from "../../../common/components/ui";
import Overlay from "../../../common/components/ui/Overlay";
import { hexToHsl, hslToHex } from "../colorPickerUtils";

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalContainer: {
    width: "100%",
    maxWidth: 400,
    borderRadius: 20,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  body: {
    padding: 20,
    gap: 16,
  },
  previewRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  swatchPreview: {
    width: 56,
    height: 56,
    borderRadius: 14,
    borderWidth: 2,
  },
  hexInputWrapper: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 38,
  },
  hexInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
    fontFamily: constant.BALOO_PAAJI_SEMI_BOLD,
  },
  sliderContainer: {
    gap: 6,
  },
  sliderTrackGradient: {
    height: 12,
    borderRadius: 6,
    width: "100%",
    position: "absolute",
    top: 14,
  },
  slider: {
    height: 40,
  },
  thumb: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
  },
  quickPaletteGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 6,
  },
  paletteDot: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
  },
  footer: {
    marginTop: 10,
  },
});

const ColorPickerModal = ({
  visible,
  initialColor = "",
  title = "Pick Color",
  contrastAgainstColor = null,
  minRequiredContrast = 4.5,
  onSelect,
  onClose,
}) => {
  const { c } = useTokens();

  const [hue, setHue] = useState(210);
  const [saturation, setSaturation] = useState(70);
  const [lightness, setLightness] = useState(30);
  const [hexInput, setHexInput] = useState("");

  useEffect(() => {
    if (visible && initialColor) {
      const hsl = hexToHsl(initialColor);
      setHue(hsl.h);
      setSaturation(hsl.s);
      setLightness(hsl.l);
    }
  }, [visible, initialColor]);

  const currentColor = useMemo(
    () => hslToHex(hue, saturation, lightness),
    [hue, saturation, lightness]
  );

  const contrast = useMemo(() => {
    if (!contrastAgainstColor) return null;
    const ratio = contrastRatio(currentColor, contrastAgainstColor);
    if (ratio === null) return null;
    return Number(ratio.toFixed(1));
  }, [currentColor, contrastAgainstColor]);

  const isGoodContrast = contrast !== null && contrast >= minRequiredContrast;

  useEffect(() => {
    setHexInput(currentColor.replace(/^#/, "").toUpperCase());
  }, [currentColor]);

  const handleHexInputChange = (text) => {
    const cleaned = text
      .replace(/[^0-9A-Fa-f]/g, "")
      .slice(0, 6)
      .toUpperCase();
    setHexInput(cleaned);
    if (cleaned.length === 3 || cleaned.length === 6) {
      const hsl = hexToHsl(`#${cleaned}`);
      setHue(hsl.h);
      setSaturation(hsl.s);
      setLightness(hsl.l);
    }
  };

  const pureHueColor = useMemo(() => hslToHex(hue, 100, 50), [hue]);

  const lightnessRamp = useMemo(
    () => [c.scrim, pureHueColor, c.surface],
    [c.scrim, pureHueColor, c.surface]
  );

  const handleSelectQuickColor = (hex) => {
    const hsl = hexToHsl(hex);
    setHue(hsl.h);
    setSaturation(hsl.s);
    setLightness(hsl.l);
  };

  const handleConfirm = () => {
    onSelect(currentColor);
    onClose();
  };

  return (
    <Overlay visible={visible} animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: c.scrim }]}>
        <View style={[styles.modalContainer, { backgroundColor: c.surfaceElevated }]}>
          {/* Header */}
          <View style={[styles.header, { borderBottomColor: c.border }]}>
            <Text variant="subheading" style={{ color: c.textPrimary }}>
              {title || "Pick Color"}
            </Text>
            <TouchableOpacity
              onPress={onClose}
              accessibilityLabel={STRINGS.CLOSE || "Close"}
              accessibilityRole="button"
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <CloseIcon size={20} color={c.textPrimary} />
            </TouchableOpacity>
          </View>

          {/* Body */}
          <View style={styles.body}>
            {/* Live Color Swatch & Hex Input */}
            <View style={styles.previewRow}>
              <View
                style={[
                  styles.swatchPreview,
                  { backgroundColor: currentColor, borderColor: c.border },
                ]}
              />
              <View style={{ flex: 1, gap: 4 }}>
                <Text variant="label" style={{ color: c.textPrimary }}>
                  Current Selection
                </Text>
                <View
                  style={[
                    styles.hexInputWrapper,
                    { backgroundColor: c.surface, borderColor: c.border },
                  ]}
                >
                  <Text variant="label" style={{ color: c.textSecondary, marginRight: 4 }}>
                    #
                  </Text>
                  <TextInput
                    value={hexInput}
                    onChangeText={handleHexInputChange}
                    placeholder="RRGGBB"
                    placeholderTextColor={c.textDisabled}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    maxLength={6}
                    style={[styles.hexInput, { color: c.textPrimary }]}
                  />
                </View>
                {contrast !== null && (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                      marginTop: 2,
                    }}
                  >
                    <Icon
                      name={isGoodContrast ? "check-circle" : "warning"}
                      type="material"
                      size={14}
                      color={isGoodContrast ? c.success : c.gold}
                    />
                    <Text
                      variant="caption"
                      style={{
                        color: isGoodContrast ? c.success : c.gold,
                        fontWeight: "500",
                      }}
                    >
                      {STRINGS.contrast_ratio || "Contrast"}: {contrast}:1 (
                      {isGoodContrast
                        ? STRINGS.contrast_good || "Good"
                        : STRINGS.contrast_poor || "Poor"}
                      )
                    </Text>
                  </View>
                )}
              </View>
            </View>

            {/* 1. Hue Spectrum Slider */}
            <View style={styles.sliderContainer}>
              <Text variant="caption" style={{ color: c.textSecondary }}>
                Color (Hue)
              </Text>
              <View style={{ position: "relative" }}>
                <LinearGradient
                  colors={hueRainbowStops}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.sliderTrackGradient}
                />
                <Slider
                  value={hue}
                  minimumValue={0}
                  maximumValue={360}
                  step={1}
                  onValueChange={([val]) => setHue(Math.round(val))}
                  containerStyle={styles.slider}
                  trackStyle={{ height: 12, borderRadius: 6, backgroundColor: "transparent" }}
                  thumbStyle={[
                    styles.thumb,
                    {
                      backgroundColor: hslToHex(hue, 100, 50),
                      borderColor: c.surface,
                    },
                  ]}
                />
              </View>
            </View>

            {/* 2. Lightness Slider (Ramp) */}
            <View style={styles.sliderContainer}>
              <Text variant="caption" style={{ color: c.textSecondary }}>
                Brightness
              </Text>
              <View style={{ position: "relative" }}>
                <LinearGradient
                  colors={lightnessRamp}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.sliderTrackGradient}
                />
                <Slider
                  value={lightness}
                  minimumValue={5}
                  maximumValue={95}
                  step={1}
                  onValueChange={([val]) => setLightness(Math.round(val))}
                  containerStyle={styles.slider}
                  trackStyle={{ height: 12, borderRadius: 6, backgroundColor: "transparent" }}
                  thumbStyle={[
                    styles.thumb,
                    {
                      backgroundColor: currentColor,
                      borderColor: c.surface,
                    },
                  ]}
                />
              </View>
            </View>

            {/* 3. Quick Color Presets */}
            <View style={styles.sliderContainer}>
              <Text variant="caption" style={{ color: c.textSecondary }}>
                Quick Presets
              </Text>
              <View style={styles.quickPaletteGrid}>
                {colorPickerPalette.map((hex) => (
                  <TouchableOpacity
                    key={hex}
                    onPress={() => handleSelectQuickColor(hex)}
                    style={[
                      styles.paletteDot,
                      {
                        backgroundColor: hex,
                        borderColor:
                          hex.toLowerCase() === currentColor.toLowerCase()
                            ? c.accent || c.primary
                            : c.border,
                      },
                    ]}
                  />
                ))}
              </View>
            </View>

            {/* Confirm Button */}
            <View style={styles.footer}>
              <Button
                title={STRINGS.DONE || "Select Color"}
                variant="primary"
                onPress={handleConfirm}
                fullWidth
              />
            </View>
          </View>
        </View>
      </View>
    </Overlay>
  );
};

ColorPickerModal.propTypes = {
  visible: PropTypes.bool.isRequired,
  initialColor: PropTypes.string,
  title: PropTypes.string,
  contrastAgainstColor: PropTypes.string,
  minRequiredContrast: PropTypes.number,
  onSelect: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

export default ColorPickerModal;
