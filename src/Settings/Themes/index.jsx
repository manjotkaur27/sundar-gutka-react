import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Animated, Pressable, View, StyleSheet, useWindowDimensions } from "react-native";
import { useDispatch, useSelector } from "react-redux";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Icon } from "@rneui/themed";
import { buildCustomReaderTheme } from "@theme/reader/customTheme";
import useThemeRegistry from "@theme/reader/useThemeRegistry";
import PropTypes from "prop-types";
import { applyTheme, setCustomTheme } from "@common/actions";
import useTokens from "@common/hooks/useTokens";
import {
  STRINGS,
  SafeArea,
  StatusBarComponent,
  GradientDivider,
  useBackHandler,
  useCustomScrollbar,
  trackThemeEvent,
  CustomText,
} from "@common";
import { ScreenHeader, Text } from "../../common/components/ui";
import { useThemePickerRefresh } from "../../services/themes/useRemoteThemesSync";
import {
  ACTIVE_CUSTOM_THEME_ID_KEY,
  CUSTOM_THEME_STORAGE_KEY,
  SAVED_CUSTOM_THEMES_KEY,
} from "../ThemeBuilder/constants";
import { themeLabel, themeOptions } from "./options";
import SystemThemePreview from "./SystemThemePreview";
import ThemeTile from "./ThemeTile";

// Three columns from 600dp up — tablets, unfolded foldables and landscape
// phones. Recomputed from useWindowDimensions, so rotating reflows the grid
// rather than leaving a stale column count.
const WIDE_BREAKPOINT = 600;

const styles = StyleSheet.create({
  body: { flex: 1 },
  hint: { textAlign: "center" },
  grid: { flexDirection: "row", flexWrap: "wrap" },
  createCard: {
    aspectRatio: 3 / 4,
    borderWidth: 1.5,
    borderStyle: "dashed",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  label: { marginTop: 6, textAlign: "center" },
});

const Themes = ({ navigation }) => {
  const dispatch = useDispatch();
  const { c, space, layout, radii } = useTokens();
  const selected = useSelector((state) => state.theme);
  const customThemeConfig = useSelector((state) => state.customThemeConfig);
  const language = useSelector((state) => state.language);
  // Bundled themes plus whatever the backend has added, corrected or withdrawn.
  const registry = useThemeRegistry();
  // Opening the picker is the one place a stale catalogue is visible, so it
  // asks for a fresh one — TTL-gated, and a no-op offline.
  useThemePickerRefresh();
  const options = useMemo(() => themeOptions(registry), [registry]);

  const [savedCustomThemes, setSavedCustomThemes] = useState([]);
  const [activeCustomId, setActiveCustomId] = useState(null);

  const loadCustomThemes = useCallback(() => {
    Promise.all([
      AsyncStorage.getItem(SAVED_CUSTOM_THEMES_KEY),
      AsyncStorage.getItem(ACTIVE_CUSTOM_THEME_ID_KEY),
    ])
      .then(([rawSaved, rawActiveId]) => {
        if (rawSaved) {
          try {
            const parsed = JSON.parse(rawSaved);
            if (Array.isArray(parsed)) {
              setSavedCustomThemes(parsed);
            }
          } catch {
            // ignore malformed storage
          }
        }
        setActiveCustomId(rawActiveId || null);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadCustomThemes();
    if (typeof navigation?.addListener === "function") {
      return navigation.addListener("focus", loadCustomThemes);
    }
    return undefined;
  }, [loadCustomThemes, navigation]);

  const { width } = useWindowDimensions();
  const columns = width >= WIDE_BREAKPOINT ? 3 : 2;
  // The same scrollbar as every other list: under a designed theme the thumb
  // follows the theme on both platforms, which the native bar cannot do.
  const { scrollViewProps, Indicator } = useCustomScrollbar();

  // Once per visit. `theme_selected` on its own cannot tell a picker nobody
  // opens from one people open and leave — this is that denominator, and it
  // also reports how much of the grid the backend is supplying.
  useEffect(() => {
    trackThemeEvent("picker_opened", {
      current: selected,
      option_count: options.length,
      remote_count: options.filter((o) => registry.byId[o.value]?.remote).length,
    });
    // Empty deps on purpose: the screen is pushed and popped, so a remount IS
    // a new visit, and the values above are the ones it OPENED with — re-firing
    // them when the selection changes would double-count every visit.
  }, []);

  const handleBackPress = useCallback(() => {
    navigation.goBack();
    return true;
  }, [navigation]);
  useBackHandler(handleBackPress);

  const apply = useCallback(
    (value) => {
      trackThemeEvent("selected", {
        theme_id: value,
        previous: selected,
        source: registry.byId[value]?.remote ? "remote" : "bundled",
      });
      return dispatch(applyTheme(value));
    },
    [dispatch, selected, registry]
  );

  const applyCustomThemeItem = useCallback(
    (item) => {
      trackThemeEvent("selected", {
        theme_id: "custom",
        previous: selected,
        source: "custom",
      });
      setActiveCustomId(item.id || null);
      dispatch(setCustomTheme(item));
      dispatch(applyTheme("custom"));
      AsyncStorage.setItem(CUSTOM_THEME_STORAGE_KEY, JSON.stringify(item)).catch(() => {});
      if (item.id) {
        AsyncStorage.setItem(ACTIVE_CUSTOM_THEME_ID_KEY, item.id).catch(() => {});
      } else {
        AsyncStorage.removeItem(ACTIVE_CUSTOM_THEME_ID_KEY).catch(() => {});
      }
    },
    [dispatch, selected]
  );

  const customThemeTiles = useMemo(() => {
    const items = [...savedCustomThemes];
    const activeId = customThemeConfig?.id || activeCustomId;
    const hasUnsavedActive =
      selected === "custom" &&
      customThemeConfig &&
      (!activeId || !items.some((t) => t.id === activeId));
    if (hasUnsavedActive) {
      items.push({
        ...customThemeConfig,
        id: customThemeConfig.id || "__active_custom__",
        name: customThemeConfig.name || STRINGS.reader_theme_custom || "Custom",
      });
    }
    return items
      .map((item) => {
        const record = buildCustomReaderTheme(item);
        if (!record) return null;
        const isCurrent =
          selected === "custom" &&
          (item.id === "__active_custom__"
            ? !activeId || !savedCustomThemes.some((t) => t.id === activeId)
            : item.id === activeId);
        return {
          key: item.id,
          item,
          record,
          label: item.name || STRINGS.reader_theme_custom || "Custom",
          isSelected: isCurrent,
        };
      })
      .filter(Boolean);
  }, [savedCustomThemes, customThemeConfig, activeCustomId, selected]);

  const labelFor = (option) => themeLabel(option, language, STRINGS);

  return (
    <SafeArea backgroundColor={c.backgroundAlt} edges={["bottom", "left", "right"]}>
      <StatusBarComponent backgroundColor={c.backgroundAlt} />
      <ScreenHeader
        title={STRINGS.theme}
        onBack={handleBackPress}
        backAccessibilityLabel={STRINGS.GO_BACK}
        surface="backgroundAlt"
        showBorder={false}
      />
      <GradientDivider />

      {/* Indicator is a SIBLING inside a flex:1 wrapper, as the hook requires. */}
      <View style={styles.body}>
        <Animated.ScrollView
          style={{ backgroundColor: c.backgroundAlt }}
          contentContainerStyle={{ paddingBottom: layout.screenPaddingBottom, padding: space.md }}
          // eslint-disable-next-line react/jsx-props-no-spreading
          {...scrollViewProps}
        >
          <Text
            variant="caption"
            color="textSecondary"
            style={[styles.hint, { paddingBottom: space.md }]}
          >
            {STRINGS.theme_hint}
          </Text>

          {/* One radiogroup over every tile, so a screen reader announces the
              whole grid as a single choice.

              A plain wrapped View grid rather than a FlatList: a handful of tiles
              in total, so virtualisation buys nothing and a FlatList nested in a
              ScrollView would only add scroll conflicts. */}
          <View style={styles.grid} accessibilityRole="radiogroup">
            {options.map((option) => (
              <View key={option.value} style={{ width: `${100 / columns}%`, padding: space.xs }}>
                <ThemeTile
                  theme={option.record ?? undefined}
                  label={labelFor(option)}
                  selected={selected === option.value}
                  onPress={() => apply(option.value)}
                  previewNode={option.record ? undefined : <SystemThemePreview />}
                />
              </View>
            ))}

            {customThemeTiles.map(({ key, item, record, label, isSelected }) => (
              <View key={key} style={{ width: `${100 / columns}%`, padding: space.xs }}>
                <ThemeTile
                  theme={record}
                  label={label}
                  selected={isSelected}
                  onPress={() => applyCustomThemeItem(item)}
                />
              </View>
            ))}

            <View style={{ width: `${100 / columns}%`, padding: space.xs }}>
              <Pressable
                onPress={() => navigation.navigate("ThemeBuilder")}
                accessibilityRole="button"
                accessibilityLabel={STRINGS.create_theme || "Create Theme"}
              >
                <View
                  style={[
                    styles.createCard,
                    {
                      borderRadius: radii.md,
                      borderColor: c.accent,
                      backgroundColor: c.surface,
                    },
                  ]}
                >
                  <Icon name="add" type="material" size={32} color={c.accent} />
                </View>
                <CustomText style={[styles.label, { color: c.textPrimary }]}>
                  {STRINGS.create_theme || "Create Theme"}
                </CustomText>
              </Pressable>
            </View>
          </View>
        </Animated.ScrollView>
        {Indicator}
      </View>
    </SafeArea>
  );
};

Themes.propTypes = {
  navigation: PropTypes.shape({
    goBack: PropTypes.func,
    navigate: PropTypes.func,
    addListener: PropTypes.func,
  }).isRequired,
};

export default Themes;
