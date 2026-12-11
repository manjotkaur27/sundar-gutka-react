import React from "react";
import { View } from "react-native";
import { readerThemeShape } from "@theme/reader";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { STRINGS } from "@common";
import { Text } from "../../../common/components/ui";
import ThemeSample from "./ThemeSample";

// The preview card at the top of each builder screen, redrawn as each choice
// changes. Its heading is drawn in the theme's accent, as headings are across
// the app. `focus` outlines the part a step is choosing (see ThemeSample);
// choosing the accent adds a sample button, the other thing it colours.
// With `fontSize` the lines are drawn at the Reader's size for that setting;
// without it they stay at a fixed size that leaves room for the step below.
const LivePreviewCard = ({ theme, focus = null, fontSize = undefined }) => {
  const { c, space, layout, radii, elevation } = useTokens();

  return (
    <ThemeSample
      theme={theme}
      focus={focus}
      fontSize={fontSize}
      compact={!fontSize}
      style={[
        {
          marginHorizontal: layout.screenGutter,
          marginTop: space.lg,
          padding: space.lg,
          gap: space.sm,
          borderRadius: radii.lg,
          borderWidth: layout.borderWidth.hairline,
          borderColor: c.border,
          overflow: "hidden",
        },
        elevation.card,
      ]}
    >
      <View style={{ alignItems: "center", gap: space.sm }}>
        <Text
          variant="caption"
          align="center"
          accessibilityRole="header"
          style={{ color: theme.app.accent }}
        >
          {STRINGS.live_preview}
        </Text>
        {focus === "accent" ? (
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{
              paddingHorizontal: space.lg,
              paddingVertical: space.sm,
              borderRadius: radii.md,
              backgroundColor: theme.app.accent,
            }}
          >
            <Text variant="label" align="center" style={{ color: theme.background.color }}>
              {STRINGS.NEXT}
            </Text>
          </View>
        ) : null}
      </View>
    </ThemeSample>
  );
};

LivePreviewCard.propTypes = {
  theme: readerThemeShape.isRequired,
  /** The part a builder step is choosing; outlined, the rest drawn faintly. */
  focus: PropTypes.oneOf(["gurbani", "vishraam", "transliteration", "translation", "accent"]),
  /** The app's Font Size setting, to draw the lines at the Reader's size. */
  fontSize: PropTypes.string,
};

export default LivePreviewCard;
