import React from "react";
import { View, Pressable, StyleSheet } from "react-native";
import { readerThemeShape } from "@theme/reader";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { CustomText, STRINGS } from "@common";
import DecorativeIcon from "../ThemeBuilder/components/DecorativeIcon";
import ThemePreview from "./ThemePreview";

const styles = StyleSheet.create({
  // 3:4 via aspectRatio, which resolves identically on both platforms and
  // avoids deriving a height from a measured width.
  card: { aspectRatio: 3 / 4, overflow: "hidden" },
  // The selection ring is drawn as a BORDER on this outer view, never as a
  // shadow: Android `elevation` and iOS `shadow*` render differently and the
  // two platforms would disagree about what "selected" looks like.
  //
  // The border is always present and only changes colour, so selecting a tile
  // never changes its size — a transparent-to-2px swap would make the whole
  // grid reflow on every tap.
  ring: { borderWidth: 2, overflow: "hidden" },
  // Size comes from the caller — it grows with the OS text setting, because the
  // tick inside it does. A fixed 22pt box clipped the glyph at a large font.
  // Top-left, so the corner where menus sit is free for the tile's own.
  check: {
    position: "absolute",
    top: 6,
    start: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  // The menu button is a full touch target laid over the card's top-right
  // corner; the round chip inside it is what shows.
  more: {
    position: "absolute",
    top: 0,
    end: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  label: { marginTop: 6, textAlign: "center" },
});

/**
 * One selectable theme in the grid: a live miniature of the reading surface with
 * its name underneath.
 *
 * `previewNode` overrides the rendered preview, for "Follow app appearance"
 * which is not a theme record and shows a split of light and dark instead.
 *
 * `onMore` adds a menu button to the card's corner, also reached by a long
 * press. It is the tile's SIBLING, not its child: the tile is one accessibility
 * element (a radio), and a button inside it could not be reached by a screen
 * reader at all.
 */
const ThemeTile = ({
  label,
  selected,
  onPress,
  theme = undefined,
  previewNode = undefined,
  onMore = undefined,
  moreLabel = undefined,
}) => {
  const { c, radii, scale, layout } = useTokens();
  // The tick and the badge around it grow together with the OS text size, so
  // the glyph is never clipped by its own chip.
  const checkFont = 13;
  const checkSize = Math.round(checkFont * 1.7 * scale.container);
  // The menu's dots are an icon, not text, so they keep one size at every text
  // size — grown with it, the chip covered the preview's heading.
  const moreIcon = layout.icon.sm;
  const moreChip = layout.icon.lg;

  return (
    <View>
      <Pressable
        onPress={onPress}
        onLongPress={onMore}
        accessibilityRole="radio"
        accessibilityState={{ selected }}
        // The name alone would be announced as just "Light"; this says what
        // choosing it does.
        accessibilityLabel={`${label} — ${STRINGS.theme}`}
        accessibilityHint={selected ? STRINGS.theme_selected : undefined}
      >
        <View
          style={[
            styles.card,
            styles.ring,
            {
              borderRadius: radii.md,
              borderColor: selected ? c.accent : c.border,
              backgroundColor: c.surface,
            },
          ]}
        >
          {previewNode ?? <ThemePreview theme={theme} />}
          {selected ? (
            <View
              style={[
                styles.check,
                {
                  backgroundColor: c.accent,
                  width: checkSize,
                  height: checkSize,
                  borderRadius: checkSize / 2,
                },
              ]}
            >
              <CustomText style={{ color: c.onPrimary, fontSize: checkFont }}>✓</CustomText>
            </View>
          ) : null}
        </View>
        {/* No numberOfLines and no adjustsFontSizeToFit: a translated theme name
            may run three to four times the English, and it must wrap and grow the
            row rather than shrink to a different size in every cell. */}
        <CustomText style={[styles.label, { color: selected ? c.textBrand : c.textPrimary }]}>
          {label}
        </CustomText>
      </Pressable>
      {onMore ? (
        <Pressable
          onPress={onMore}
          accessibilityRole="button"
          accessibilityLabel={moreLabel}
          style={[styles.more, { width: layout.touchTarget, height: layout.touchTarget }]}
        >
          {({ pressed }) => (
            // An opaque chip of the app's own surface, so the dots read the same
            // over any theme's preview, in the light and the dark app alike.
            <View
              style={{
                width: moreChip,
                height: moreChip,
                borderRadius: moreChip / 2,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: pressed ? c.surfaceSelected : c.surface,
                borderWidth: layout.borderWidth.hairline,
                borderColor: c.borderStrong,
              }}
            >
              <DecorativeIcon name="more-vert" size={moreIcon} color={c.textPrimary} />
            </View>
          )}
        </Pressable>
      ) : null}
    </View>
  );
};

ThemeTile.propTypes = {
  label: PropTypes.string.isRequired,
  selected: PropTypes.bool.isRequired,
  onPress: PropTypes.func.isRequired,
  theme: readerThemeShape,
  previewNode: PropTypes.node,
  /** Opens the tile's menu; without it the tile has none. */
  onMore: PropTypes.func,
  /** The menu button's name for screen readers, naming the theme. */
  moreLabel: PropTypes.string,
};

export default ThemeTile;
