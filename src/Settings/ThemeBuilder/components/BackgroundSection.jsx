import React, { useState } from "react";
import { Image, StyleSheet, TouchableOpacity, View } from "react-native";
import { launchImageLibrary } from "react-native-image-picker";
import { Slider } from "@miblanchard/react-native-slider";
import { Icon } from "@rneui/themed";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { STRINGS } from "@common";
import { Text } from "../../../common/components/ui";
import { GRADIENT_DIRECTIONS } from "../constants";
import ColorPickerModal from "./ColorPickerModal";

const styles = StyleSheet.create({
  section: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  sectionTitle: {
    marginBottom: 12,
  },
  tabRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 14,
  },
  tabButton: {
    flex: 1,
    flexDirection: "row",
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  colorSwatch: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    marginRight: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  subLabel: {
    marginTop: 14,
    marginBottom: 8,
  },
  customRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  customCard: {
    flex: 1,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  directionRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 6,
  },
  directionChip: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
  imagePickerCard: {
    padding: 20,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
  },
  selectedImageCard: {
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  imageThumbnail: {
    width: 64,
    height: 64,
    borderRadius: 10,
    borderWidth: 1,
  },
  imageActions: {
    flex: 1,
    gap: 6,
  },
  imageActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 4,
  },
  sliderContainer: {
    marginTop: 14,
    gap: 6,
  },
  sliderHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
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
});

const BackgroundSection = ({
  backgroundType,
  backgroundColor,
  gradientStops,
  gradientDirectionKey = "vertical",
  backgroundImage = null,
  backgroundImageOpacity = 0.25,
  onTypeChange,
  onColorChange,
  onGradientChange,
  onDirectionChange,
  onImageChange,
  onImageOpacityChange,
}) => {
  const { c } = useTokens();

  // Color picker state: null | "solid" | "gradStart" | "gradEnd"
  const [pickerTarget, setPickerTarget] = useState(null);

  const activePickerColor = (() => {
    if (pickerTarget === "solid") return backgroundColor;
    if (pickerTarget === "gradStart") return gradientStops[0];
    if (pickerTarget === "gradEnd") return gradientStops[1];
    return backgroundColor;
  })();

  const activePickerTitle = (() => {
    if (pickerTarget === "solid") return "Pick Background Color";
    if (pickerTarget === "gradStart") return "Pick Start Color";
    if (pickerTarget === "gradEnd") return "Pick End Color";
    return "Pick Color";
  })();

  const handlePickerSelect = (hex) => {
    if (pickerTarget === "solid") {
      onColorChange(hex);
    } else if (pickerTarget === "gradStart") {
      onGradientChange([hex, gradientStops[1]]);
    } else if (pickerTarget === "gradEnd") {
      onGradientChange([gradientStops[0], hex]);
    }
  };

  const handlePickImage = () => {
    launchImageLibrary(
      {
        mediaType: "photo",
        includeBase64: true,
        quality: 0.7,
        maxWidth: 1080,
        maxHeight: 1920,
      },
      (response) => {
        if (response.didCancel || response.errorCode) return;
        const asset = response.assets?.[0];
        if (!asset) return;
        const uri = asset.base64
          ? `data:${asset.type || "image/jpeg"};base64,${asset.base64}`
          : asset.uri;
        if (uri) {
          onImageChange(uri);
        }
      }
    );
  };

  return (
    <View style={styles.section}>
      <Text variant="subheading" style={[styles.sectionTitle, { color: c.textPrimary }]}>
        {STRINGS.background || "Background"}
      </Text>

      {/* Mode Switcher Tabs */}
      <View style={styles.tabRow}>
        <TouchableOpacity
          onPress={() => onTypeChange("solid")}
          style={[
            styles.tabButton,
            {
              backgroundColor: c.surface,
              borderColor: backgroundType === "solid" ? c.controlAccent || c.accent : c.border,
            },
          ]}
        >
          {backgroundType === "solid" && (
            <Icon
              name="check"
              type="material"
              size={18}
              color={c.controlAccent || c.accent}
              style={{ marginRight: 6 }}
            />
          )}
          <Text
            variant="label"
            style={{
              color: c.textPrimary,
            }}
          >
            {STRINGS.solid_color || "Solid Color"}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => onTypeChange("gradient")}
          style={[
            styles.tabButton,
            {
              backgroundColor: c.surface,
              borderColor: backgroundType === "gradient" ? c.controlAccent || c.accent : c.border,
            },
          ]}
        >
          {backgroundType === "gradient" && (
            <Icon
              name="check"
              type="material"
              size={18}
              color={c.controlAccent || c.accent}
              style={{ marginRight: 6 }}
            />
          )}
          <Text
            variant="label"
            style={{
              color: c.textPrimary,
            }}
          >
            {STRINGS.gradient || "Gradient"}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => onTypeChange("image")}
          style={[
            styles.tabButton,
            {
              backgroundColor: c.surface,
              borderColor: backgroundType === "image" ? c.controlAccent || c.accent : c.border,
            },
          ]}
        >
          {backgroundType === "image" && (
            <Icon
              name="check"
              type="material"
              size={18}
              color={c.controlAccent || c.accent}
              style={{ marginRight: 6 }}
            />
          )}
          <Text
            variant="label"
            style={{
              color: c.textPrimary,
            }}
          >
            {STRINGS.image || "Image"}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Solid Color Input Box */}
      {backgroundType === "solid" && (
        <View style={styles.customRow}>
          <TouchableOpacity
            onPress={() => setPickerTarget("solid")}
            style={[
              styles.customCard,
              {
                backgroundColor: c.surface,
                borderColor: c.border,
              },
            ]}
          >
            <View style={[styles.colorSwatch, { backgroundColor, borderColor: c.border }]} />
            <View style={{ flex: 1 }}>
              <Text variant="caption" style={{ color: c.textSecondary }}>
                {STRINGS.solid_color || "Solid Color"}
              </Text>
              <Text variant="label" style={{ color: c.textPrimary }}>
                {backgroundColor.toUpperCase()}
              </Text>
            </View>
            <Icon name="palette" type="material" size={20} color={c.textSecondary} />
          </TouchableOpacity>
        </View>
      )}

      {/* Gradient Colors & Direction */}
      {backgroundType === "gradient" && (
        <>
          <View style={styles.customRow}>
            {/* Start Color Tile */}
            <TouchableOpacity
              onPress={() => setPickerTarget("gradStart")}
              style={[
                styles.customCard,
                {
                  backgroundColor: c.surface,
                  borderColor: c.border,
                },
              ]}
            >
              <View
                style={[
                  styles.colorSwatch,
                  { backgroundColor: gradientStops[0], borderColor: c.border },
                ]}
              />
              <View style={{ flex: 1 }}>
                <Text variant="caption" style={{ color: c.textSecondary }}>
                  {STRINGS.start_color || "Start Color"}
                </Text>
                <Text variant="label" style={{ color: c.textPrimary }}>
                  {gradientStops[0].toUpperCase()}
                </Text>
              </View>
              <Icon name="palette" type="material" size={18} color={c.textSecondary} />
            </TouchableOpacity>

            {/* End Color Tile */}
            <TouchableOpacity
              onPress={() => setPickerTarget("gradEnd")}
              style={[
                styles.customCard,
                {
                  backgroundColor: c.surface,
                  borderColor: c.border,
                },
              ]}
            >
              <View
                style={[
                  styles.colorSwatch,
                  { backgroundColor: gradientStops[1], borderColor: c.border },
                ]}
              />
              <View style={{ flex: 1 }}>
                <Text variant="caption" style={{ color: c.textSecondary }}>
                  {STRINGS.end_color || "End Color"}
                </Text>
                <Text variant="label" style={{ color: c.textPrimary }}>
                  {gradientStops[1].toUpperCase()}
                </Text>
              </View>
              <Icon name="palette" type="material" size={18} color={c.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Direction Selector */}
          <Text variant="label" style={[styles.subLabel, { color: c.textPrimary }]}>
            {STRINGS.gradient_direction || "Gradient Direction"}
          </Text>
          <View style={styles.directionRow}>
            {GRADIENT_DIRECTIONS.map((dir) => {
              const isSelected = gradientDirectionKey === dir.key;
              return (
                <TouchableOpacity
                  key={dir.key}
                  onPress={() => onDirectionChange(dir.key)}
                  style={[
                    styles.directionChip,
                    {
                      backgroundColor: isSelected ? c.surfaceSelected : c.surface,
                      borderColor: isSelected ? c.controlAccent || c.accent : c.border,
                    },
                  ]}
                >
                  <Text
                    variant="caption"
                    style={{
                      color: isSelected ? c.controlAccent || c.accent : c.textPrimary,
                    }}
                  >
                    {dir.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      )}

      {/* Device Background Image Options */}
      {backgroundType === "image" &&
        (!backgroundImage ? (
          <TouchableOpacity
            onPress={handlePickImage}
            style={[styles.imagePickerCard, { backgroundColor: c.surface, borderColor: c.border }]}
          >
            <Icon
              name="add-photo-alternate"
              type="material"
              size={32}
              color={c.controlAccent || c.accent}
            />
            <Text variant="label" style={{ color: c.textPrimary, marginTop: 8 }}>
              {STRINGS.select_image || "Select from Device"}
            </Text>
          </TouchableOpacity>
        ) : (
          <View>
            <View
              style={[
                styles.selectedImageCard,
                { backgroundColor: c.surface, borderColor: c.border },
              ]}
            >
              <Image
                source={{ uri: backgroundImage }}
                style={[styles.imageThumbnail, { borderColor: c.border }]}
                resizeMode="cover"
              />
              <View style={styles.imageActions}>
                <TouchableOpacity onPress={handlePickImage} style={styles.imageActionBtn}>
                  <Icon name="edit" type="material" size={16} color={c.controlAccent || c.accent} />
                  <Text variant="label" style={{ color: c.controlAccent || c.accent }}>
                    {STRINGS.change_image || "Change Image"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => onImageChange(null)} style={styles.imageActionBtn}>
                  <Icon
                    name="delete-outline"
                    type="material"
                    size={17}
                    color={c.error || c.textSecondary}
                  />
                  <Text variant="label" style={{ color: c.error || c.textSecondary }}>
                    {STRINGS.remove_image || "Remove Image"}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Base background color behind image */}
            <View style={styles.customRow}>
              <TouchableOpacity
                onPress={() => setPickerTarget("solid")}
                style={[
                  styles.customCard,
                  {
                    backgroundColor: c.surface,
                    borderColor: c.border,
                  },
                ]}
              >
                <View style={[styles.colorSwatch, { backgroundColor, borderColor: c.border }]} />
                <View style={{ flex: 1 }}>
                  <Text variant="caption" style={{ color: c.textSecondary }}>
                    {STRINGS.background || "Background Color"}
                  </Text>
                  <Text variant="label" style={{ color: c.textPrimary }}>
                    {backgroundColor.toUpperCase()}
                  </Text>
                </View>
                <Icon name="palette" type="material" size={20} color={c.textSecondary} />
              </TouchableOpacity>
            </View>

            {/* Image Opacity Slider */}
            <View style={styles.sliderContainer}>
              <View style={styles.sliderHeader}>
                <Text variant="caption" style={{ color: c.textSecondary }}>
                  {STRINGS.image_opacity || "Image Opacity"}
                </Text>
                <Text variant="label" style={{ color: c.textPrimary }}>
                  {`${Math.round(backgroundImageOpacity * 100)}%`}
                </Text>
              </View>
              <Slider
                value={backgroundImageOpacity}
                minimumValue={0.05}
                maximumValue={0.7}
                step={0.05}
                onValueChange={([val]) => onImageOpacityChange(Number(val.toFixed(2)))}
                containerStyle={styles.slider}
                trackStyle={{ height: 6, borderRadius: 3, backgroundColor: c.border }}
                thumbStyle={[
                  styles.thumb,
                  {
                    backgroundColor: c.controlAccent || c.accent,
                    borderColor: c.surface,
                  },
                ]}
              />
            </View>
          </View>
        ))}

      {/* Visual Color Picker Modal */}
      <ColorPickerModal
        visible={pickerTarget !== null}
        initialColor={activePickerColor}
        title={activePickerTitle}
        onSelect={handlePickerSelect}
        onClose={() => setPickerTarget(null)}
      />
    </View>
  );
};

BackgroundSection.propTypes = {
  backgroundType: PropTypes.oneOf(["solid", "gradient", "image"]).isRequired,
  backgroundColor: PropTypes.string.isRequired,
  gradientStops: PropTypes.arrayOf(PropTypes.string).isRequired,
  gradientDirectionKey: PropTypes.string,
  backgroundImage: PropTypes.string,
  backgroundImageOpacity: PropTypes.number,
  onTypeChange: PropTypes.func.isRequired,
  onColorChange: PropTypes.func.isRequired,
  onGradientChange: PropTypes.func.isRequired,
  onDirectionChange: PropTypes.func.isRequired,
  onImageChange: PropTypes.func.isRequired,
  onImageOpacityChange: PropTypes.func.isRequired,
};

export default BackgroundSection;
