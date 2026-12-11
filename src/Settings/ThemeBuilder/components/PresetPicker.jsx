import React from "react";
import { Image, Pressable, ScrollView, View } from "react-native";
import { presetName } from "@theme/reader/themePresets";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { STRINGS } from "@common";
import { Text } from "../../../common/components/ui";
import { presetThumbUrl } from "../../../services/themePresetsApi";
import DecorativeIcon from "./DecorativeIcon";

// Width of one choice. Fixed so the row reads as a strip of pictures; the
// name under each wraps onto as many lines as it needs, so no translation is
// cut short and the row grows to fit the longest.
const TILE = 96;

// The curated background pictures, one tile each, scrolling sideways — with a
// "None" tile first where taking the picture away is a choice. One radiogroup:
// a screen reader announces the strip as a single choice, each tile by name.
// The pictures are the server's small thumbnails, cached by the image loader;
// a phone offline shows each tile's name over a plain surface.
const PresetPicker = ({
  presets,
  selectedId = null,
  onSelect,
  language,
  label,
  includeNone = false,
  testID = "preset",
}) => {
  const { c, space, layout, radii } = useTokens();

  const tile = (key, name, selected, onPress, picture) => (
    <Pressable
      key={key}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={name}
      testID={`${testID}-${key}`}
      style={({ pressed }) => ({
        width: TILE,
        minHeight: layout.touchTarget,
        gap: space.xs,
        padding: space.xs,
        borderRadius: radii.md,
        borderWidth: selected ? 2 : layout.borderWidth.hairline,
        borderColor: selected ? c.controlAccent : c.borderStrong,
        backgroundColor: pressed || selected ? c.surfaceSelected : c.surface,
      })}
    >
      <View
        style={{
          width: "100%",
          aspectRatio: 1,
          borderRadius: radii.sm,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: c.backgroundAlt,
        }}
      >
        {picture}
        {selected ? (
          <View
            style={{
              position: "absolute",
              top: space.xs,
              right: space.xs,
              borderRadius: radii.pill,
              backgroundColor: c.controlAccent,
            }}
          >
            <DecorativeIcon name="check" size={16} color={c.onControlAccent} />
          </View>
        ) : null}
      </View>
      <Text variant="caption" align="center">
        {name}
      </Text>
    </Pressable>
  );

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      contentContainerStyle={{ gap: space.sm, paddingVertical: space.xs }}
      testID={testID}
    >
      {includeNone
        ? tile(
            "none",
            STRINGS.no_background_picture,
            !selectedId,
            () => onSelect(null),
            <DecorativeIcon name="hide-image" size={28} color={c.textSecondary} />
          )
        : null}
      {presets.map((preset) =>
        tile(
          preset.id,
          presetName(preset, language),
          selectedId === preset.id,
          () => onSelect(preset.id),
          <Image
            source={{ uri: presetThumbUrl(preset.id, preset.version) }}
            style={{ width: "100%", height: "100%" }}
            resizeMode="cover"
            accessibilityIgnoresInvertColors
          />
        )
      )}
    </ScrollView>
  );
};

PresetPicker.propTypes = {
  presets: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      version: PropTypes.string.isRequired,
      names: PropTypes.objectOf(PropTypes.string).isRequired,
    })
  ).isRequired,
  selectedId: PropTypes.string,
  onSelect: PropTypes.func.isRequired,
  language: PropTypes.string.isRequired,
  label: PropTypes.string.isRequired,
  includeNone: PropTypes.bool,
  testID: PropTypes.string,
};

export default PresetPicker;
