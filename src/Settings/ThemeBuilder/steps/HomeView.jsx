import React from "react";
import { Pressable, View } from "react-native";
import { gradientDirection } from "@theme/reader/customTheme";
import { themeImageUri } from "@theme/reader/customThemeImage";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { PencilIcon } from "@common/icons";
import { STRINGS } from "@common";
import { Button, Text } from "../../../common/components/ui";
import DecorativeIcon from "../components/DecorativeIcon";
import Swatch from "../components/Swatch";
import ThemeRow from "../components/ThemeRow";

const ROW_SWATCH = 40;

// A saved theme's ground in miniature, from its definition.
const swatchOf = (theme) => {
  const direction = gradientDirection(theme.gradientDirectionKey);
  return (
    <Swatch
      size={ROW_SWATCH}
      ground={theme.backgroundColor}
      gradient={
        theme.backgroundType === "gradient" && theme.gradientStops
          ? { stops: theme.gradientStops, start: direction.start, end: direction.end }
          : null
      }
      image={theme.backgroundType === "image" ? themeImageUri(theme.backgroundImage) : null}
      imageOpacity={theme.backgroundImageOpacity}
    />
  );
};

// The builder's first screen: one big way in — make a new theme — then the
// user's own themes and ours, one row each. A saved theme opens on its review,
// ready to change; one of ours opens on the picture it can take.
const HomeView = ({
  savedThemes,
  appliedThemeId = null,
  builtInThemes,
  appliedValue = null,
  onCreate,
  onOpenTheme,
  onRenameTheme,
  onDeleteTheme,
  onOpenBuiltIn,
}) => {
  const { c, space, layout, radii } = useTokens();
  const iconButton = (onPress, label, testID, icon) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      style={({ pressed }) => ({
        minWidth: layout.touchTarget,
        minHeight: layout.touchTarget,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: pressed ? c.surfaceSelected : "transparent",
      })}
    >
      {icon}
    </Pressable>
  );
  const section = (title, hint, rows) => (
    <View style={{ gap: space.md }}>
      <View style={{ gap: space.xs }}>
        <Text variant="heading" accessibilityRole="header">
          {title}
        </Text>
        {hint ? (
          <Text variant="bodySmall" color="textSecondary">
            {hint}
          </Text>
        ) : null}
      </View>
      {rows}
    </View>
  );

  return (
    <>
      <View
        style={{
          gap: space.md,
          padding: space.lg,
          borderRadius: radii.lg,
          borderWidth: layout.borderWidth.hairline,
          borderColor: c.border,
          backgroundColor: c.surface,
        }}
      >
        <Text variant="heading" accessibilityRole="header">
          {STRINGS.theme_intro_title}
        </Text>
        <Text variant="body" color="textSecondary">
          {STRINGS.theme_intro_body}
        </Text>
        <Button
          title={STRINGS.create_theme}
          onPress={onCreate}
          fullWidth
          icon={<DecorativeIcon name="add" size={22} color={c.onPrimary} />}
          testID="create-theme"
        />
      </View>

      {section(
        STRINGS.saved_custom_themes,
        null,
        savedThemes.length === 0 ? (
          <Text variant="body" color="textSecondary">
            {STRINGS.no_saved_themes}
          </Text>
        ) : (
          savedThemes.map((theme) => (
            <ThemeRow
              key={theme.id}
              name={theme.name}
              swatch={swatchOf(theme)}
              inUse={theme.id === appliedThemeId}
              onPress={() => onOpenTheme(theme)}
              hint={STRINGS.edit_theme_hint}
              testID={`saved-theme-${theme.id}`}
            >
              {iconButton(
                () => onRenameTheme(theme),
                STRINGS.rename_theme_named.replace("{name}", theme.name),
                `rename-theme-${theme.id}`,
                <PencilIcon size={20} color={c.textSecondary} />
              )}
              {iconButton(
                () => onDeleteTheme(theme),
                STRINGS.delete_theme_named.replace("{name}", theme.name),
                `delete-theme-${theme.id}`,
                <DecorativeIcon name="delete-outline" size={22} color={c.textSecondary} />
              )}
            </ThemeRow>
          ))
        )
      )}

      {section(
        STRINGS.built_in_themes,
        STRINGS.built_in_theme_picture_hint,
        builtInThemes.map((theme) => {
          // The chosen picture only: a theme's own texture may be an SVG,
          // which the native Image cannot draw.
          const picture = theme.record.customImage;
          return (
            <ThemeRow
              key={theme.id}
              name={theme.label}
              swatch={
                <Swatch
                  size={ROW_SWATCH}
                  ground={theme.record.background.color}
                  image={picture ? themeImageUri(picture.name) : null}
                  imageOpacity={picture?.opacity}
                />
              }
              inUse={theme.value === appliedValue}
              onPress={() => onOpenBuiltIn(theme)}
              hint={STRINGS.built_in_theme_hint}
              testID={`built-in-theme-${theme.id}`}
            />
          );
        })
      )}
    </>
  );
};

HomeView.propTypes = {
  savedThemes: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      name: PropTypes.string.isRequired,
    })
  ).isRequired,
  /** The saved theme the app is wearing, if any. */
  appliedThemeId: PropTypes.string,
  /**
   * `{ id, value, label, record }` each: the record's id, the value the theme
   * setting stores for it, its name in the app's language, and its record with
   * the picture chosen for it.
   */
  builtInThemes: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      value: PropTypes.string.isRequired,
      label: PropTypes.string.isRequired,
      record: PropTypes.shape({
        background: PropTypes.shape({ color: PropTypes.string }).isRequired,
        customImage: PropTypes.shape({ name: PropTypes.string, opacity: PropTypes.number }),
      }).isRequired,
    })
  ).isRequired,
  /** The theme setting, to mark the built-in theme the app is wearing. */
  appliedValue: PropTypes.string,
  onCreate: PropTypes.func.isRequired,
  onOpenTheme: PropTypes.func.isRequired,
  onRenameTheme: PropTypes.func.isRequired,
  onDeleteTheme: PropTypes.func.isRequired,
  onOpenBuiltIn: PropTypes.func.isRequired,
};

export default HomeView;
