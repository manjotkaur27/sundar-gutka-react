import React, { useState } from "react";
import { Image, Pressable, View } from "react-native";
import { launchImageLibrary } from "react-native-image-picker";
import { useDispatch, useSelector, useStore } from "react-redux";
import { GRADIENT_DIRECTIONS, IMAGE_OPACITY } from "@theme/reader/customTheme";
import { checkThemePhoto, importThemeImage, themeImageUri } from "@theme/reader/customThemeImage";
import { DEFAULT_PICTURE_LAYOUT } from "@theme/reader/pictureLayout";
import { pictureLayoutShape } from "@theme/reader/propTypes";
import PropTypes from "prop-types";
import * as actionTypes from "@common/actions/actionTypes";
import useTokens from "@common/hooks/useTokens";
import { logError, showConfirm, showErrorToast, STRINGS } from "@common";
import { Button, Text } from "../../../common/components/ui";
import { reconcilePresetFiles } from "../../../services/themePresets/useThemePresets";
import AdjustPictureButton from "../components/AdjustPictureButton";
import ChoiceChips from "../components/ChoiceChips";
import ColorChoiceGrid from "../components/ColorChoiceGrid";
import ColorField from "../components/ColorField";
import ColorPickerModal from "../components/ColorPickerModal";
import DecorativeIcon from "../components/DecorativeIcon";
import OptionCard from "../components/OptionCard";
import PresetPicker from "../components/PresetPicker";
import ThemeSlider from "../components/ThemeSlider";
import { blendChoices, blendIdFor, choiceIdFor, groundChoices } from "../flow";

const THUMB = 64;
const KIND_MARK = 52;

// Re-encoded on the way in, so a 12-megapixel photo is stored at screen size
// and carries no location or other metadata: both platforms write a fresh JPEG
// when quality is below 1. A square bound, so a landscape photo keeps enough
// pixels to fill a portrait screen. `includeExtra` stays off — on iOS it would
// make the picker ask for access to the whole photo library.
const PICKER_OPTIONS = {
  mediaType: "photo",
  selectionLimit: 1,
  quality: 0.7,
  maxWidth: 1920,
  maxHeight: 1920,
  includeExtra: false,
};

// What sits behind the Gurbani: one colour, a gradient of two, or a picture
// (one of ours, or a photo of the user's own) drawn over a colour at a chosen
// strength. The kind first, as three big cards; then the choices for that
// kind, each shown in the preview above as soon as it is tapped.
//
// Each kind card is marked with a bare icon, not the colour in use or a
// tinted disc: either can be the card's own colour (the app's ground on an
// unchosen card, the chosen card's tint), and then the mark would vanish.
const BackgroundStep = ({
  backgroundType,
  backgroundColor,
  ownGround,
  gradientStops,
  gradientDirectionKey,
  backgroundImage = null,
  backgroundPresetId = null,
  imageOnDevice = false,
  backgroundImageOpacity,
  backgroundImageLayout = DEFAULT_PICTURE_LAYOUT,
  onChange,
}) => {
  const { c, space, layout, radii } = useTokens();
  // null | "solid" | 0 | 1 — the colour being picked.
  const [pickerTarget, setPickerTarget] = useState(null);
  const blends = blendChoices();
  const blendId = blendIdFor(gradientStops, blends);
  // The user's own two colours are shown as soon as asked for, and whenever
  // the blend is already one of their own.
  const [ownBlend, setOwnBlend] = useState(false);
  const showOwnBlend = ownBlend || blendId === null;
  const showImage = Boolean(backgroundImage) && imageOnDevice;
  const dispatch = useDispatch();
  const store = useStore();
  const noticeSeen = useSelector((state) => state.themePhotoNoticeSeen);
  const presets = useSelector((state) => state.themePresets?.list) || [];
  const presetFiles = useSelector((state) => state.presetFiles) || {};
  const language = useSelector((state) => state.language);

  // A curated picture instead of the user's own: drawn at the strength it was
  // chosen for, which the slider can still change. Its file is fetched if this
  // phone has not got it; the builder takes it as it arrives.
  const pickPreset = (id) => {
    const preset = presets.find((p) => p.id === id);
    if (!preset) return;
    onChange({
      backgroundPresetId: id,
      backgroundImage: presetFiles[id] ?? null,
      backgroundImageId: null,
      backgroundImageOpacity: preset.opacity,
      backgroundImageLayout: DEFAULT_PICTURE_LAYOUT,
    });
    if (!presetFiles[id]) reconcilePresetFiles(store, { also: [id] });
  };

  // Any failure — the picker reporting an error, or the copy failing — is
  // logged and told to the user rather than left as a tap that did nothing.
  // A new photo has no copy on the account yet: its id is cleared, and the
  // sync uploads it.
  const launchPicker = async () => {
    try {
      const response = await launchImageLibrary(PICKER_OPTIONS);
      if (response?.didCancel) return;
      const asset = response?.assets?.[0];
      if (response?.errorCode || !asset?.uri) {
        throw new Error(`Theme image pick failed: ${response?.errorCode ?? "no asset"}`);
      }
      const problem = await checkThemePhoto(asset.uri);
      if (problem) {
        showErrorToast(
          problem === "too_large" ? STRINGS.theme_photo_too_large : STRINGS.image_import_failed
        );
        return;
      }
      const name = await importThemeImage(asset);
      // A new picture starts uncropped: a crop chosen for another one means
      // nothing here.
      onChange({
        backgroundImage: name,
        backgroundImageId: null,
        backgroundPresetId: null,
        backgroundImageLayout: DEFAULT_PICTURE_LAYOUT,
      });
    } catch (error) {
      logError(error);
      showErrorToast(STRINGS.image_import_failed);
    }
  };

  // The first time, say where the photo goes before any is chosen.
  const pickImage = () => {
    if (noticeSeen) {
      launchPicker();
      return;
    }
    showConfirm({
      title: STRINGS.theme_photo_notice_title,
      message: STRINGS.theme_photo_notice_message,
      cancelText: STRINGS.cancel,
      confirmText: STRINGS.theme_photo_notice_confirm,
      onConfirm: () => {
        dispatch({ type: actionTypes.SEE_THEME_PHOTO_NOTICE });
        launchPicker();
      },
    });
  };

  const isStop = pickerTarget === 0 || pickerTarget === 1;
  const stopTitles = [STRINGS.start_color, STRINGS.end_color];
  const picking = isStop
    ? { title: stopTitles[pickerTarget], color: gradientStops[pickerTarget] }
    : { title: STRINGS.background_color, color: backgroundColor };

  const onPicked = (hex) => {
    if (isStop) {
      onChange({ gradientStops: gradientStops.map((s, i) => (i === pickerTarget ? hex : s)) });
    } else {
      onChange({ backgroundColor: hex });
    }
  };

  const kindMark = (icon) => (
    <View
      style={{
        width: KIND_MARK,
        height: KIND_MARK,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <DecorativeIcon name={icon} size={layout.icon.lg} color={c.controlAccent} />
    </View>
  );
  const kinds = [
    {
      key: "solid",
      title: STRINGS.background_plain,
      description: STRINGS.background_plain_desc,
      visual: kindMark("format-color-fill"),
    },
    {
      key: "gradient",
      title: STRINGS.background_blend,
      description: STRINGS.background_blend_desc,
      visual: kindMark("gradient"),
    },
    {
      key: "image",
      title: STRINGS.background_picture,
      description: STRINGS.background_picture_desc,
      visual: kindMark("image"),
    },
  ];

  // Single colours: the app's own ground first, then the user's own colour,
  // then the named ones.
  const grounds = groundChoices(ownGround);
  const groundId = choiceIdFor(backgroundColor, grounds);
  const groundGrid = grounds.map((g) => ({
    id: g.id,
    label: g.nameKey ? STRINGS[g.nameKey] : STRINGS.recommended,
    color: g.color,
    ourPick: g.ourPick,
    selected: g.id === groundId,
  }));

  const blendGrid = blends.map((b) => ({
    id: b.id,
    label: STRINGS[b.nameKey],
    stops: b.stops,
    direction: gradientDirectionKey,
    ourPick: b.ourPick,
    selected: b.id === blendId,
  }));

  const directions = GRADIENT_DIRECTIONS.map((d) => ({
    key: d.key,
    label: STRINGS[d.labelKey],
    glyph: d.arrow,
  }));

  const backgroundField = (
    <ColorField
      label={STRINGS.background_color}
      color={backgroundColor}
      onPress={() => setPickerTarget("solid")}
      testID="color-field-background"
    />
  );

  const subheading = (text) => (
    <Text variant="body" color="textSecondary" accessibilityRole="header">
      {text}
    </Text>
  );

  return (
    <>
      <View accessibilityRole="radiogroup" style={{ gap: space.sm }}>
        {kinds.map((kind) => (
          <OptionCard
            key={kind.key}
            title={kind.title}
            description={kind.description}
            visual={kind.visual}
            selected={backgroundType === kind.key}
            onPress={() => onChange({ backgroundType: kind.key })}
            testID={`background-kind-${kind.key}`}
          />
        ))}
      </View>

      {backgroundType === "solid" ? (
        <View style={{ gap: space.md }}>
          {subheading(STRINGS.pick_a_color)}
          <ColorChoiceGrid
            choices={groundGrid}
            label={STRINGS.background_color}
            onSelect={(id) => {
              const chosen = groundGrid.find((g) => g.id === id);
              if (chosen) onChange({ backgroundColor: chosen.color });
            }}
            custom={{
              onPress: () => setPickerTarget("solid"),
              choice: groundId === null ? { color: backgroundColor } : null,
            }}
            testID="ground"
          />
        </View>
      ) : null}

      {backgroundType === "gradient" ? (
        <View style={{ gap: space.md }}>
          {subheading(STRINGS.pick_a_color)}
          <ColorChoiceGrid
            choices={blendGrid}
            label={STRINGS.background_blend}
            onSelect={(id) => {
              const chosen = blends.find((b) => b.id === id);
              if (chosen) onChange({ gradientStops: chosen.stops });
            }}
            custom={{
              onPress: () => setOwnBlend(true),
              choice:
                blendId === null ? { stops: gradientStops, direction: gradientDirectionKey } : null,
            }}
            testID="blend"
          />
          {showOwnBlend ? (
            <>
              <ColorField
                label={STRINGS.start_color}
                color={gradientStops[0]}
                onPress={() => setPickerTarget(0)}
                testID="color-field-start"
              />
              <ColorField
                label={STRINGS.end_color}
                color={gradientStops[1]}
                onPress={() => setPickerTarget(1)}
                testID="color-field-end"
              />
              <Text variant="body" color="textSecondary">
                {STRINGS.gradient_direction}
              </Text>
              <ChoiceChips
                label={STRINGS.gradient_direction}
                options={directions}
                value={gradientDirectionKey}
                onChange={(key) => onChange({ gradientDirectionKey: key })}
              />
            </>
          ) : null}
        </View>
      ) : null}

      {backgroundType === "image" ? (
        <View style={{ gap: space.md }}>
          {presets.length ? (
            <>
              {subheading(STRINGS.background_pictures)}
              <PresetPicker
                presets={presets}
                selectedId={backgroundPresetId}
                onSelect={pickPreset}
                language={language}
                label={STRINGS.background_pictures}
                testID="builder-preset"
              />
              {subheading(STRINGS.your_own_photo)}
            </>
          ) : null}
          {showImage && !backgroundPresetId ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: space.md,
                padding: space.md,
                borderRadius: radii.md,
                borderWidth: layout.borderWidth.hairline,
                borderColor: c.borderStrong,
                backgroundColor: c.surface,
              }}
            >
              <Image
                source={{ uri: themeImageUri(backgroundImage) }}
                style={{ width: THUMB, height: THUMB, borderRadius: radii.sm }}
                resizeMode="cover"
                accessibilityIgnoresInvertColors
              />
              <View style={{ flex: 1, gap: space.xs }}>
                <Button
                  title={STRINGS.change_image}
                  variant="ghost"
                  onPress={pickImage}
                  fullWidth
                />
                <Button
                  title={STRINGS.remove_image}
                  variant="ghost"
                  onPress={() =>
                    onChange({
                      backgroundImage: null,
                      backgroundImageId: null,
                      backgroundPresetId: null,
                    })
                  }
                  fullWidth
                  testID="remove-image"
                />
              </View>
            </View>
          ) : (
            <Pressable
              onPress={pickImage}
              accessibilityRole="button"
              accessibilityLabel={STRINGS.select_image}
              testID="pick-image"
              style={({ pressed }) => ({
                alignItems: "center",
                justifyContent: "center",
                gap: space.sm,
                minHeight: layout.touchTarget,
                padding: space.lg,
                borderRadius: radii.md,
                borderWidth: 1.5,
                borderStyle: "dashed",
                borderColor: c.borderStrong,
                backgroundColor: pressed ? c.surfaceSelected : c.surface,
              })}
            >
              <DecorativeIcon name="add-photo-alternate" size={32} color={c.controlAccent} />
              <Text variant="body" align="center">
                {STRINGS.select_image}
              </Text>
              {backgroundImage && !imageOnDevice ? (
                <Text variant="caption" color="textSecondary" align="center">
                  {STRINGS.image_not_on_device}
                </Text>
              ) : null}
            </Pressable>
          )}
          {showImage ? (
            <AdjustPictureButton
              image={themeImageUri(backgroundImage)}
              ground={backgroundColor}
              layout={backgroundImageLayout}
              onChange={(crop) => onChange({ backgroundImageLayout: crop })}
            />
          ) : null}
          {backgroundField}
          <ThemeSlider
            label={STRINGS.image_opacity}
            value={backgroundImageOpacity}
            min={IMAGE_OPACITY.min}
            max={IMAGE_OPACITY.max}
            step={IMAGE_OPACITY.step}
            valueText={`${Math.round(backgroundImageOpacity * 100)}%`}
            onChange={(value) =>
              onChange({ backgroundImageOpacity: Math.round(value * 100) / 100 })
            }
          />
        </View>
      ) : null}

      <ColorPickerModal
        visible={pickerTarget !== null}
        title={picking.title}
        initialColor={picking.color}
        onSelect={onPicked}
        onClose={() => setPickerTarget(null)}
      />
    </>
  );
};

BackgroundStep.propTypes = {
  backgroundType: PropTypes.oneOf(["solid", "gradient", "image"]).isRequired,
  backgroundColor: PropTypes.string.isRequired,
  /** The app's own ground in the mode it is in: "Recommended" among the single colours. */
  ownGround: PropTypes.string.isRequired,
  gradientStops: PropTypes.arrayOf(PropTypes.string).isRequired,
  gradientDirectionKey: PropTypes.string.isRequired,
  /** The stored image name, or null. */
  backgroundImage: PropTypes.string,
  backgroundPresetId: PropTypes.string,
  /**
   * Whether that image is on this device. A theme synced from another phone
   * names an image this one never had; the step then offers to pick one.
   */
  imageOnDevice: PropTypes.bool,
  backgroundImageOpacity: PropTypes.number.isRequired,
  /** How the picture is cropped in each orientation. */
  backgroundImageLayout: pictureLayoutShape,
  /** Called with the fields that changed, e.g. `{ backgroundColor }`. */
  onChange: PropTypes.func.isRequired,
};

export default BackgroundStep;
