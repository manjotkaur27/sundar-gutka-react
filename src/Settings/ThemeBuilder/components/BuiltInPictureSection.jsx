import React from "react";
import { View } from "react-native";
import { useSelector, useStore } from "react-redux";
import { themeImageUri } from "@theme/reader/customThemeImage";
import { pictureLayoutShape } from "@theme/reader/propTypes";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { STRINGS } from "@common";
import { Text } from "../../../common/components/ui";
import { reconcilePresetFiles } from "../../../services/themePresets/useThemePresets";
import AdjustPictureButton from "./AdjustPictureButton";
import PresetPicker from "./PresetPicker";

// What a built-in theme lets change: one of our curated pictures behind it, or
// none, and how that picture is cropped. The user's own photo belongs to their
// own themes, where the account keeps it; a built-in theme takes only the
// pictures the backend lists.
const BuiltInPictureSection = ({ presetId = null, layout, ground, onChange, onLayoutChange }) => {
  const store = useStore();
  const { space } = useTokens();
  const presets = useSelector((state) => state.themePresets?.list) || [];
  const presetFiles = useSelector((state) => state.presetFiles) || {};
  const language = useSelector((state) => state.language);
  const file = presetId ? presetFiles[presetId] : null;

  // A picture this phone has no file for yet is fetched while it is tried, as
  // in the builder's own picture picker.
  const pick = (id) => {
    onChange(id);
    if (id && !presetFiles[id]) reconcilePresetFiles(store, { also: [id] });
  };

  return (
    <View style={{ gap: space.md }}>
      <Text variant="body" color="textSecondary" accessibilityRole="header">
        {STRINGS.background_pictures}
      </Text>
      <PresetPicker
        presets={presets}
        selectedId={presetId}
        onSelect={pick}
        language={language}
        label={STRINGS.background_pictures}
        includeNone
        testID="built-in-preset"
      />
      {/* Cropped once its file is on the phone: there is nothing to frame before. */}
      {file ? (
        <AdjustPictureButton
          image={themeImageUri(file)}
          ground={ground}
          layout={layout}
          onChange={onLayoutChange}
        />
      ) : null}
    </View>
  );
};

BuiltInPictureSection.propTypes = {
  /** The preset chosen in the builder, or null for none. */
  presetId: PropTypes.string,
  /** How that picture is cropped in each orientation. */
  layout: pictureLayoutShape.isRequired,
  /** The theme's own colour, which shows around a whole picture. */
  ground: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
  onLayoutChange: PropTypes.func.isRequired,
};

export default BuiltInPictureSection;
