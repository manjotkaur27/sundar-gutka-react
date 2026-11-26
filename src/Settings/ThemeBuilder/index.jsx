import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { useSelector, useDispatch } from "react-redux";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { themeBuilderPresets, vishraam } from "@theme/palette";
import PropTypes from "prop-types";
import { applyTheme, chooseBaniFontFace, setCustomTheme } from "@common/actions";
import useTokens from "@common/hooks/useTokens";
import {
  STRINGS,
  SafeArea,
  StatusBarComponent,
  GradientDivider,
  useBackHandler,
  useCustomScrollbar,
  constant,
  showConfirm,
} from "@common";
import { ScreenHeader, Text } from "../../common/components/ui";
import { getBaniFontFaces, getFontSizes } from "../components/comon/strings";
import { hexToHsl } from "./colorPickerUtils";
import BackgroundSection from "./components/BackgroundSection";
import ColorPickerModal from "./components/ColorPickerModal";
import ContrastWarningBanner from "./components/ContrastWarningBanner";
import LivePreviewCard from "./components/LivePreviewCard";
import SavedThemesSection from "./components/SavedThemesSection";
import SaveThemeModal from "./components/SaveThemeModal";
import TextColorsSection from "./components/TextColorsSection";
import ThemeBuilderActions from "./components/ThemeBuilderActions";
import TypographySection from "./components/TypographySection";
import VishramColorsSection from "./components/VishramColorsSection";
import {
  ACTIVE_CUSTOM_THEME_ID_KEY,
  CUSTOM_THEME_STORAGE_KEY,
  GRADIENT_DIRECTIONS,
  SAVED_CUSTOM_THEMES_KEY,
} from "./constants";
import { checkThemeContrast } from "./contrastCheck";
import ThemePreviewModal from "./ThemePreviewModal";

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  resetBtn: {
    paddingVertical: 6,
    paddingHorizontal: 8,
  },
});

const ThemeBuilder = ({ navigation }) => {
  const dispatch = useDispatch();
  const { c, theme: appTheme } = useTokens();

  // Re-render when app language changes
  useSelector((state) => state.language);

  // Load existing app values as initial state
  const currentFontSize = useSelector((state) => state.fontSize) || constant.SMALL;
  const currentFontFace = useSelector((state) => state.baniFontFace) || constant.GURBANI_AKHAR_TRUE;
  const solidPresets = themeBuilderPresets.solid;
  const gradientPresets = themeBuilderPresets.gradient;

  // Local state for the custom theme being built
  const [selectedFontSize, setSelectedFontSize] = useState(currentFontSize);
  const [selectedFontFamily, setSelectedFontFamily] = useState(currentFontFace);
  const [backgroundType, setBackgroundType] = useState("solid");
  const [backgroundColor, setBackgroundColor] = useState(c.background);
  const [gradientStops, setGradientStops] = useState(gradientPresets[0].stops);
  const [gradientDirectionKey, setGradientDirectionKey] = useState("vertical");
  const [backgroundImage, setBackgroundImage] = useState(null);
  const [backgroundImageOpacity, setBackgroundImageOpacity] = useState(0.25);
  const [translationColor, setTranslationColor] = useState(c.textSecondary);
  const [transliterationColor, setTransliterationColor] = useState(c.textBrand || c.accent);
  const [vishraamLongColor, setVishraamLongColor] = useState(vishraam.long);
  const [vishraamShortColor, setVishraamShortColor] = useState(vishraam.short);
  const [activePicker, setActivePicker] = useState(null);
  const [isPreviewModalVisible, setIsPreviewModalVisible] = useState(false);

  // Saved custom themes management state
  const [savedThemes, setSavedThemes] = useState([]);
  const [activeThemeId, setActiveThemeId] = useState(null);
  const [isSaveModalVisible, setIsSaveModalVisible] = useState(false);

  const fontSizes = useMemo(() => getFontSizes(STRINGS), []);
  const fontFaces = useMemo(() => getBaniFontFaces(STRINGS), []);

  const gradientCoords = useMemo(
    () => GRADIENT_DIRECTIONS.find((d) => d.key === gradientDirectionKey) || GRADIENT_DIRECTIONS[0],
    [gradientDirectionKey]
  );

  // Load saved custom themes, active ID, and current draft from storage
  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem(SAVED_CUSTOM_THEMES_KEY),
      AsyncStorage.getItem(ACTIVE_CUSTOM_THEME_ID_KEY),
      AsyncStorage.getItem(CUSTOM_THEME_STORAGE_KEY),
    ])
      .then(([rawSaved, rawActiveId, rawDraft]) => {
        if (rawSaved) {
          try {
            setSavedThemes(JSON.parse(rawSaved));
          } catch {
            // ignore malformed storage
          }
        }
        if (rawActiveId) {
          setActiveThemeId(rawActiveId);
        }
        if (rawDraft) {
          try {
            const saved = JSON.parse(rawDraft);
            if (saved.fontSize) setSelectedFontSize(saved.fontSize);
            if (saved.fontFamily) setSelectedFontFamily(saved.fontFamily);
            if (saved.backgroundType) setBackgroundType(saved.backgroundType);
            if (saved.backgroundColor) setBackgroundColor(saved.backgroundColor);
            if (saved.gradientStops) setGradientStops(saved.gradientStops);
            if (saved.gradientDirectionKey) setGradientDirectionKey(saved.gradientDirectionKey);
            if (saved.backgroundImage !== undefined) setBackgroundImage(saved.backgroundImage);
            if (saved.backgroundImageOpacity !== undefined) {
              setBackgroundImageOpacity(saved.backgroundImageOpacity);
            }
            if (saved.translationColor) setTranslationColor(saved.translationColor);
            if (saved.transliterationColor) setTransliterationColor(saved.transliterationColor);
            if (saved.vishraamLongColor) setVishraamLongColor(saved.vishraamLongColor);
            if (saved.vishraamShortColor) setVishraamShortColor(saved.vishraamShortColor);
          } catch {
            // ignore malformed storage
          }
        }
      })
      .catch(() => {});
  }, []);

  const handleBackPress = useCallback(() => {
    navigation.goBack();
    return true;
  }, [navigation]);

  useBackHandler(handleBackPress);

  const { scrollViewProps } = useCustomScrollbar();

  // Save current builder settings and apply to app
  const handleSaveAndApply = useCallback(async () => {
    dispatch(chooseBaniFontFace(selectedFontFamily));

    const isGradient = backgroundType === "gradient";
    const resolvedBgColor =
      isGradient && Array.isArray(gradientStops) && gradientStops.length > 0
        ? gradientStops[0]
        : backgroundColor;

    const config = {
      id: activeThemeId || undefined,
      fontSize: selectedFontSize,
      fontFamily: selectedFontFamily,
      backgroundType,
      backgroundColor: resolvedBgColor,
      gradientStops: isGradient ? gradientStops : undefined,
      gradientDirectionKey: isGradient ? gradientDirectionKey : undefined,
      backgroundImage: backgroundType === "image" ? backgroundImage : undefined,
      backgroundImageOpacity: backgroundType === "image" ? backgroundImageOpacity : undefined,
      translationColor,
      transliterationColor,
      vishraamLongColor,
      vishraamShortColor,
      updatedAt: Date.now(),
    };

    dispatch(setCustomTheme(config));
    dispatch(applyTheme("custom"));

    try {
      await AsyncStorage.setItem(CUSTOM_THEME_STORAGE_KEY, JSON.stringify(config));
      if (activeThemeId) {
        await AsyncStorage.setItem(ACTIVE_CUSTOM_THEME_ID_KEY, activeThemeId);
      }
    } catch {
      // Storage failure ignored
    }

    navigation.goBack();
  }, [
    dispatch,
    selectedFontSize,
    selectedFontFamily,
    backgroundType,
    backgroundColor,
    gradientStops,
    gradientDirectionKey,
    backgroundImage,
    backgroundImageOpacity,
    translationColor,
    transliterationColor,
    vishraamLongColor,
    vishraamShortColor,
    activeThemeId,
    navigation,
  ]);

  // Handle saving a theme with user-defined name
  const handleSaveThemeWithName = useCallback(
    async (name) => {
      const themeId = activeThemeId || `custom_${Date.now()}`;
      const isGradient = backgroundType === "gradient";
      const resolvedBgColor =
        isGradient && Array.isArray(gradientStops) && gradientStops.length > 0
          ? gradientStops[0]
          : backgroundColor;

      const newTheme = {
        id: themeId,
        name,
        fontSize: selectedFontSize,
        fontFamily: selectedFontFamily,
        backgroundType,
        backgroundColor: resolvedBgColor,
        gradientStops: isGradient ? gradientStops : undefined,
        gradientDirectionKey: isGradient ? gradientDirectionKey : undefined,
        backgroundImage: backgroundType === "image" ? backgroundImage : undefined,
        backgroundImageOpacity: backgroundType === "image" ? backgroundImageOpacity : undefined,
        translationColor,
        transliterationColor,
        vishraamLongColor,
        vishraamShortColor,
        updatedAt: Date.now(),
      };

      const exists = savedThemes.some((t) => t.id === themeId);
      const updatedList = exists
        ? savedThemes.map((t) => (t.id === themeId ? newTheme : t))
        : [...savedThemes, newTheme];

      setSavedThemes(updatedList);
      setActiveThemeId(themeId);
      setIsSaveModalVisible(false);

      try {
        await AsyncStorage.setItem(SAVED_CUSTOM_THEMES_KEY, JSON.stringify(updatedList));
        await AsyncStorage.setItem(ACTIVE_CUSTOM_THEME_ID_KEY, themeId);
        await AsyncStorage.setItem(CUSTOM_THEME_STORAGE_KEY, JSON.stringify(newTheme));
      } catch {
        // Storage failure ignored
      }
    },
    [
      activeThemeId,
      selectedFontSize,
      selectedFontFamily,
      backgroundType,
      backgroundColor,
      gradientStops,
      gradientDirectionKey,
      backgroundImage,
      backgroundImageOpacity,
      translationColor,
      transliterationColor,
      vishraamLongColor,
      vishraamShortColor,
      savedThemes,
    ]
  );

  // Switch to a saved custom theme
  const handleSelectTheme = useCallback((item) => {
    if (item.fontSize) setSelectedFontSize(item.fontSize);
    if (item.fontFamily) setSelectedFontFamily(item.fontFamily);
    if (item.backgroundType) setBackgroundType(item.backgroundType);
    if (item.backgroundColor) setBackgroundColor(item.backgroundColor);
    if (item.gradientStops) setGradientStops(item.gradientStops);
    if (item.gradientDirectionKey) setGradientDirectionKey(item.gradientDirectionKey);
    if (item.backgroundImage !== undefined) {
      setBackgroundImage(item.backgroundImage);
    } else {
      setBackgroundImage(null);
    }
    if (item.backgroundImageOpacity !== undefined) {
      setBackgroundImageOpacity(item.backgroundImageOpacity);
    } else {
      setBackgroundImageOpacity(0.25);
    }
    if (item.translationColor) setTranslationColor(item.translationColor);
    if (item.transliterationColor) setTransliterationColor(item.transliterationColor);
    if (item.vishraamLongColor) setVishraamLongColor(item.vishraamLongColor);
    if (item.vishraamShortColor) setVishraamShortColor(item.vishraamShortColor);
    setActiveThemeId(item.id);

    AsyncStorage.setItem(ACTIVE_CUSTOM_THEME_ID_KEY, item.id).catch(() => {});
    AsyncStorage.setItem(CUSTOM_THEME_STORAGE_KEY, JSON.stringify(item)).catch(() => {});
  }, []);

  // Edit a saved custom theme (load it into controls and open naming modal)
  const handleEditTheme = useCallback(
    (item) => {
      handleSelectTheme(item);
      setIsSaveModalVisible(true);
    },
    [handleSelectTheme]
  );

  // Delete a saved custom theme with confirmation dialog
  const handleDeleteTheme = useCallback(
    (item) => {
      showConfirm({
        title: "Delete Theme",
        message: `Are you sure you want to delete "${item.name}"?`,
        cancelText: STRINGS.cancel || "Cancel",
        confirmText: STRINGS.delete || "Delete",
        destructive: true,
        onConfirm: async () => {
          const nextList = savedThemes.filter((t) => t.id !== item.id);
          setSavedThemes(nextList);
          try {
            await AsyncStorage.setItem(SAVED_CUSTOM_THEMES_KEY, JSON.stringify(nextList));
            if (activeThemeId === item.id) {
              setActiveThemeId(null);
              await AsyncStorage.removeItem(ACTIVE_CUSTOM_THEME_ID_KEY);
            }
          } catch {
            // Storage failure ignored
          }
        },
      });
    },
    [savedThemes, activeThemeId]
  );

  // Start creating a new custom theme
  const handleNewTheme = useCallback(() => {
    setActiveThemeId(null);
    setBackgroundType("solid");
    setBackgroundColor(c.background);
    setBackgroundImage(null);
    setBackgroundImageOpacity(0.25);
    setGradientStops(gradientPresets[0].stops);
    setGradientDirectionKey("vertical");
    setTranslationColor(c.textSecondary);
    setTransliterationColor(c.textBrand || c.accent);
    setVishraamLongColor(vishraam.long);
    setVishraamShortColor(vishraam.short);
  }, [c, gradientPresets]);

  // Reset to default theme settings
  const handleResetToDefaults = useCallback(() => {
    showConfirm({
      title: "Reset Theme Settings",
      message: "Reset all customization options to their default settings?",
      cancelText: STRINGS.cancel || "Cancel",
      confirmText: "Reset",
      destructive: true,
      onConfirm: async () => {
        setSelectedFontSize(currentFontSize || constant.SMALL);
        setSelectedFontFamily(currentFontFace || constant.GURBANI_AKHAR_TRUE);
        setBackgroundType("solid");
        setBackgroundColor(c.background);
        setBackgroundImage(null);
        setBackgroundImageOpacity(0.25);
        setGradientStops(gradientPresets[0].stops);
        setGradientDirectionKey("vertical");
        setTranslationColor(c.textSecondary);
        setTransliterationColor(c.textBrand || c.accent);
        setVishraamLongColor(vishraam.long);
        setVishraamShortColor(vishraam.short);
        setActiveThemeId(null);

        dispatch(setCustomTheme(null));
        dispatch(applyTheme(constant.Default));

        try {
          await AsyncStorage.removeItem(CUSTOM_THEME_STORAGE_KEY);
          await AsyncStorage.removeItem(ACTIVE_CUSTOM_THEME_ID_KEY);
        } catch {
          // Storage failure ignored
        }
      },
    });
  }, [
    dispatch,
    currentFontSize,
    currentFontFace,
    solidPresets,
    gradientPresets,
    c.background,
    c.textSecondary,
    c.textBrand,
    c.accent,
  ]);

  // Compute text contrast against selected background
  const isLightBg = useMemo(() => {
    const isGradient = backgroundType === "gradient";
    const colorToCheck =
      isGradient && Array.isArray(gradientStops) && gradientStops.length > 0
        ? gradientStops[0]
        : backgroundColor;

    if (colorToCheck) {
      try {
        const hsl = hexToHsl(colorToCheck);
        return hsl.l >= 60;
      } catch {
        return false;
      }
    }
    return false;
  }, [backgroundType, backgroundColor, gradientStops]);

  // Contrast analysis against current background
  const contrastReport = useMemo(
    () =>
      checkThemeContrast({
        backgroundType,
        backgroundColor,
        gradientStops,
        translationColor,
        transliterationColor,
        vishraamLongColor,
        vishraamShortColor,
      }),
    [
      backgroundType,
      backgroundColor,
      gradientStops,
      translationColor,
      transliterationColor,
      vishraamLongColor,
      vishraamShortColor,
    ]
  );

  const contrastAgainstColor = useMemo(() => {
    if (backgroundType === "gradient" && Array.isArray(gradientStops) && gradientStops.length > 0) {
      return gradientStops[0];
    }
    return backgroundColor;
  }, [backgroundType, gradientStops, backgroundColor]);

  const activeThemeName = useMemo(() => {
    if (!activeThemeId) return "";
    const found = savedThemes.find((t) => t.id === activeThemeId);
    return found ? found.name : "";
  }, [activeThemeId, savedThemes]);

  return (
    <SafeArea backgroundColor={c.backgroundAlt} edges={["bottom", "left", "right"]}>
      <StatusBarComponent backgroundColor={c.backgroundAlt} />
      <ScreenHeader
        title={STRINGS.theme_builder || "Theme Builder"}
        onBack={handleBackPress}
        backAccessibilityLabel={STRINGS.GO_BACK}
        showBorder={false}
        actions={
          <TouchableOpacity
            onPress={handleResetToDefaults}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={styles.resetBtn}
            accessibilityRole="button"
            accessibilityLabel="Reset Theme Settings"
          >
            <Text variant="label" style={{ color: c.textSecondary }}>
              {STRINGS.reset || "Reset"}
            </Text>
          </TouchableOpacity>
        }
      />
      <GradientDivider />

      <View
        style={[
          styles.container,
          { backgroundColor: appTheme?.customGradient ? "transparent" : c.backgroundAlt },
        ]}
      >
        <ScrollView
          showsVerticalScrollIndicator={scrollViewProps.showsVerticalScrollIndicator}
          contentContainerStyle={{ paddingBottom: 32 }}
        >
          {/* Live Preview Card */}
          <LivePreviewCard
            fontFamily={selectedFontFamily}
            fontSizeKey={selectedFontSize}
            backgroundType={backgroundType}
            backgroundColor={backgroundColor}
            gradientStops={gradientStops}
            gradientStart={gradientCoords.start}
            gradientEnd={gradientCoords.end}
            backgroundImage={backgroundImage}
            backgroundImageOpacity={backgroundImageOpacity}
            isLightBg={isLightBg}
            translationColor={translationColor}
            transliterationColor={transliterationColor}
            vishraamLongColor={vishraamLongColor}
            vishraamShortColor={vishraamShortColor}
          />

          {/* Contrast & Visibility Warning Banner */}
          <ContrastWarningBanner warnings={contrastReport.warnings} />

          {/* Saved Themes Section */}
          <SavedThemesSection
            savedThemes={savedThemes}
            activeThemeId={activeThemeId}
            onSelectTheme={handleSelectTheme}
            onEditTheme={handleEditTheme}
            onDeleteTheme={handleDeleteTheme}
            onNewTheme={handleNewTheme}
          />

          {/* Typography Controls (Font Size & Font Family) */}
          <TypographySection
            fontSize={selectedFontSize}
            fontFamily={selectedFontFamily}
            fontSizes={fontSizes}
            fontFaces={fontFaces}
            onFontSizeChange={setSelectedFontSize}
            onFontFamilyChange={setSelectedFontFamily}
          />

          {/* Background Customization (Solid & Gradient) */}
          <BackgroundSection
            backgroundType={backgroundType}
            backgroundColor={backgroundColor}
            gradientStops={gradientStops}
            gradientDirectionKey={gradientDirectionKey}
            backgroundImage={backgroundImage}
            backgroundImageOpacity={backgroundImageOpacity}
            onTypeChange={setBackgroundType}
            onColorChange={setBackgroundColor}
            onGradientChange={setGradientStops}
            onDirectionChange={setGradientDirectionKey}
            onImageChange={setBackgroundImage}
            onImageOpacityChange={setBackgroundImageOpacity}
          />

          {/* Scripture Text Colors (Translation & Transliteration) */}
          <TextColorsSection
            translationColor={translationColor}
            transliterationColor={transliterationColor}
            translationWarning={contrastReport.items.translation.isWarning}
            transliterationWarning={contrastReport.items.transliteration.isWarning}
            onPickTranslation={() => setActivePicker("translation")}
            onPickTransliteration={() => setActivePicker("transliteration")}
          />

          {/* Vishram (Pause) Colors */}
          <VishramColorsSection
            vishraamLongColor={vishraamLongColor}
            vishraamShortColor={vishraamShortColor}
            vishraamLongWarning={contrastReport.items.vishraamLong.isWarning}
            vishraamShortWarning={contrastReport.items.vishraamShort.isWarning}
            onPickLong={() => setActivePicker("vishraamLong")}
            onPickShort={() => setActivePicker("vishraamShort")}
          />
        </ScrollView>

        {/* Pinned Bottom Actions */}
        <ThemeBuilderActions
          onPreview={() => setIsPreviewModalVisible(true)}
          onSave={() => setIsSaveModalVisible(true)}
          onApply={handleSaveAndApply}
        />
      </View>

      {/* Save Custom Theme Modal */}
      <SaveThemeModal
        visible={isSaveModalVisible}
        initialName={activeThemeName}
        onSave={handleSaveThemeWithName}
        onClose={() => setIsSaveModalVisible(false)}
      />

      {/* Full Preview Modal */}
      <ThemePreviewModal
        visible={isPreviewModalVisible}
        onClose={() => setIsPreviewModalVisible(false)}
        fontFamily={selectedFontFamily}
        fontSizeKey={selectedFontSize}
        backgroundType={backgroundType}
        backgroundColor={backgroundColor}
        gradientStops={gradientStops}
        gradientStart={gradientCoords.start}
        gradientEnd={gradientCoords.end}
        backgroundImage={backgroundImage}
        backgroundImageOpacity={backgroundImageOpacity}
        isLightBg={isLightBg}
        translationColor={translationColor}
        transliterationColor={transliterationColor}
        vishraamLongColor={vishraamLongColor}
        vishraamShortColor={vishraamShortColor}
      />

      {/* Scripture Text & Vishram Color Picker Modal */}
      <ColorPickerModal
        visible={activePicker !== null}
        contrastAgainstColor={contrastAgainstColor}
        minRequiredContrast={
          activePicker === "vishraamLong" || activePicker === "vishraamShort" ? 3.0 : 4.5
        }
        title={(() => {
          if (activePicker === "translation") return STRINGS.translations || "Translation Color";
          if (activePicker === "transliteration") {
            return STRINGS.transliteration || "Transliteration Color";
          }
          if (activePicker === "vishraamLong") return "Long Vishram Color";
          if (activePicker === "vishraamShort") return "Short Vishram Color";
          return "Pick Color";
        })()}
        initialColor={(() => {
          if (activePicker === "translation") return translationColor;
          if (activePicker === "transliteration") return transliterationColor;
          if (activePicker === "vishraamLong") return vishraamLongColor;
          if (activePicker === "vishraamShort") return vishraamShortColor;
          return "";
        })()}
        onSelect={(hex) => {
          if (activePicker === "translation") {
            setTranslationColor(hex);
          } else if (activePicker === "transliteration") {
            setTransliterationColor(hex);
          } else if (activePicker === "vishraamLong") {
            setVishraamLongColor(hex);
          } else if (activePicker === "vishraamShort") {
            setVishraamShortColor(hex);
          }
          setActivePicker(null);
        }}
        onClose={() => setActivePicker(null)}
      />
    </SafeArea>
  );
};

ThemeBuilder.propTypes = {
  navigation: PropTypes.shape({
    goBack: PropTypes.func.isRequired,
    navigate: PropTypes.func.isRequired,
  }).isRequired,
};

export default ThemeBuilder;
