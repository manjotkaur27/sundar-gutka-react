import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Animated, Pressable, View, StyleSheet, useWindowDimensions } from "react-native";
import { useDispatch, useSelector } from "react-redux";
import { CUSTOM_THEME_ID } from "@theme/reader/customTheme";
import { withChosenBackground } from "@theme/reader/themePresets";
import useThemeRegistry from "@theme/reader/useThemeRegistry";
import PropTypes from "prop-types";
import { applyTheme, renameCustomTheme, setCustomTheme } from "@common/actions";
import useAfterDismiss from "@common/hooks/useAfterDismiss";
import useTokens from "@common/hooks/useTokens";
import { PlusIcon } from "@common/icons";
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
import { Row, ScreenHeader, Sheet, Text } from "../../common/components/ui";
import { usePresetPickerRefresh } from "../../services/themePresets/useThemePresets";
import { useThemePickerRefresh } from "../../services/themes/useRemoteThemesSync";
import DecorativeIcon from "../ThemeBuilder/components/DecorativeIcon";
import SaveThemeModal, { SAVE_MODES } from "../ThemeBuilder/components/SaveThemeModal";
import useConfirmDeleteTheme from "../ThemeBuilder/useConfirmDeleteTheme";
import { customThemeOptions, SYSTEM, themeLabel, themeOptions } from "./options";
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
  const stored = useSelector((state) => state.theme);
  const customThemeConfig = useSelector((state) => state.customThemeConfig);
  const savedCustomThemes = useSelector((state) => state.savedCustomThemes);
  const language = useSelector((state) => state.language);
  // Bundled themes plus whatever the backend has added, corrected or withdrawn.
  const registry = useThemeRegistry();
  // Opening the picker is the one place a stale catalogue is visible, so it
  // asks for a fresh one — TTL-gated, and a no-op offline.
  useThemePickerRefresh();
  usePresetPickerRefresh();
  const presets = useSelector((state) => state.themePresets?.list) || [];
  const presetFiles = useSelector((state) => state.presetFiles);
  const backgrounds = useSelector((state) => state.themeBackgrounds);
  // Every tile previews with the picture chosen behind it, as the Reader will
  // draw it.
  const options = useMemo(
    () =>
      themeOptions(registry).map((option) => ({
        ...option,
        record: withChosenBackground(option.record, { backgrounds, presets, files: presetFiles }),
      })),
    [registry, backgrounds, presets, presetFiles]
  );
  // "custom" with no definition behind it renders as System (see
  // ThemeProvider), so that is the tile shown as chosen.
  const selected = stored === CUSTOM_THEME_ID && !registry.byId[CUSTOM_THEME_ID] ? SYSTEM : stored;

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

  const applyCustomTheme = useCallback(
    (definition) => {
      trackThemeEvent("selected", {
        theme_id: CUSTOM_THEME_ID,
        previous: selected,
        source: "custom",
      });
      dispatch(setCustomTheme(definition));
      dispatch(applyTheme(CUSTOM_THEME_ID));
    },
    [dispatch, selected]
  );

  const customTiles = useMemo(
    () => customThemeOptions({ saved: savedCustomThemes, applied: customThemeConfig, selected }),
    [savedCustomThemes, customThemeConfig, selected]
  );

  const labelFor = (option) => themeLabel(option, language, STRINGS);

  // Each theme's menu: Edit for every theme, Rename and Delete for the user's
  // own. Ours cannot be renamed or deleted, so those rows are left out rather
  // than greyed — a greyed row invites a tap and then explains nothing.
  // `menuFor` outlives `menuOpen` so the sheet keeps its title while it slides
  // away.
  const [menuFor, setMenuFor] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState(null);
  const { after, onDismiss } = useAfterDismiss();
  const confirmDelete = useConfirmDeleteTheme();
  const openMenu = (entry) => {
    setMenuFor(entry);
    setMenuOpen(true);
  };
  const menuActions = (entry) => {
    if (!entry) return [];
    const edit = {
      key: "edit",
      label: STRINGS.EDIT,
      // A saved theme opens on its review, one of ours on its picture.
      run: () =>
        navigation.navigate(
          "ThemeBuilder",
          entry.saved ? { edit: entry.saved.id } : { builtIn: entry.builtInId }
        ),
    };
    if (!entry.saved) return [edit];
    return [
      edit,
      { key: "rename", label: STRINGS.rename, run: () => setRenaming(entry.saved) },
      {
        key: "delete",
        label: STRINGS.delete,
        destructive: true,
        run: () => confirmDelete(entry.saved),
      },
    ];
  };

  return (
    <SafeArea backgroundColor={c.backgroundAlt} edges={["bottom", "left", "right"]}>
      <StatusBarComponent backgroundColor={c.backgroundAlt} />
      <ScreenHeader
        title={STRINGS.theme}
        onBack={handleBackPress}
        backAccessibilityLabel={STRINGS.GO_BACK}
        surface="backgroundAlt"
        showBorder={false}
        actions={
          // The way into the Theme Builder: making a theme, and managing the
          // saved ones and the pictures behind ours.
          <Pressable
            onPress={() => navigation.navigate("ThemeBuilder")}
            accessibilityRole="button"
            accessibilityLabel={STRINGS.theme_builder}
            hitSlop={layout.hitSlop}
            testID="open-theme-builder"
            style={({ pressed }) => ({
              width: layout.header.actionSize,
              height: layout.header.actionSize,
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <PlusIcon size={layout.header.iconSize} color={c.headerFg} />
          </Pressable>
        }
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
            {options.map((option) => {
              const label = labelFor(option);
              return (
                <View key={option.value} style={{ width: `${100 / columns}%`, padding: space.xs }}>
                  <ThemeTile
                    theme={option.record ?? undefined}
                    label={label}
                    selected={selected === option.value}
                    onPress={() => apply(option.value)}
                    previewNode={option.record ? undefined : <SystemThemePreview />}
                    // System follows the phone and has nothing to edit.
                    onMore={
                      option.record
                        ? () => openMenu({ name: label, builtInId: option.record.id })
                        : undefined
                    }
                    moreLabel={STRINGS.theme_actions_named.replace("{name}", label)}
                  />
                </View>
              );
            })}

            {customTiles.map((tile) => (
              <View key={tile.key} style={{ width: `${100 / columns}%`, padding: space.xs }}>
                <ThemeTile
                  theme={tile.record}
                  label={tile.label}
                  selected={tile.selected}
                  onPress={() => applyCustomTheme(tile.definition)}
                  onMore={() => openMenu({ name: tile.label, saved: tile.definition })}
                  moreLabel={STRINGS.theme_actions_named.replace("{name}", tile.label)}
                />
              </View>
            ))}

            <View style={{ width: `${100 / columns}%`, padding: space.xs }}>
              <Pressable
                onPress={() => navigation.navigate("ThemeBuilder", { start: "new" })}
                accessibilityRole="button"
                accessibilityLabel={STRINGS.create_theme}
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
                  <DecorativeIcon name="add" size={32} color={c.accent} />
                </View>
                <CustomText style={[styles.label, { color: c.textPrimary }]}>
                  {STRINGS.create_theme}
                </CustomText>
              </Pressable>
            </View>
          </View>
        </Animated.ScrollView>
        {Indicator}
      </View>

      {/* Mounted from the first time a menu is opened: most visits open none,
          and the sheet's gesture machinery is not free on a slow phone. */}
      {menuFor ? (
        <Sheet
          visible={menuOpen}
          onClose={() => setMenuOpen(false)}
          onDismiss={onDismiss}
          title={menuFor.name}
          variant="flush"
        >
          {menuActions(menuFor).map((action) => (
            <Row
              key={action.key}
              title={action.label}
              titleStyle={action.destructive ? { color: c.error } : undefined}
              onPress={() => {
                setMenuOpen(false);
                after(action.run);
              }}
              accessibilityRole="button"
              testID={`theme-menu-${action.key}`}
              showDivider
            />
          ))}
        </Sheet>
      ) : null}

      <SaveThemeModal
        visible={renaming !== null}
        mode={SAVE_MODES.rename}
        initialName={renaming?.name}
        onSave={(name) => dispatch(renameCustomTheme(renaming.id, name))}
        onClose={() => setRenaming(null)}
      />
    </SafeArea>
  );
};

Themes.propTypes = {
  navigation: PropTypes.shape({ goBack: PropTypes.func, navigate: PropTypes.func }).isRequired,
};

export default Themes;
