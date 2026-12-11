import React, { Children } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import PropTypes from "prop-types";
import useTextScale from "@common/hooks/useTextScale";
import useTokens from "@common/hooks/useTokens";
import { effectiveTextScale } from "@common/textScale";
import { STRINGS } from "@common";
import { Text } from "../../../common/components/ui";
import DecorativeIcon from "./DecorativeIcon";

// The room the swatch and name need beside the row's controls at 1x text.
// With less — a narrow screen, a large text size — the controls go under the
// name rather than squeeze it until a word breaks.
const NAME_ROOM = 160;

/**
 * One theme on the builder's first screen, a full-width row: its ground in
 * miniature, its name, "In use" when the app is wearing it, and an arrow —
 * tapping it opens the theme.
 *
 * `children` are further controls on the row (rename, delete). They are
 * SIBLINGS of the opening control, not buttons nested inside it: a screen
 * reader cannot reach a control inside another control, and a nested press
 * fights the outer one. Each meets the touch target on its own.
 */
const ThemeRow = ({ name, swatch, inUse, onPress, hint, testID, children = null }) => {
  const { c, space, layout, radii } = useTokens();
  const { width, fontScale } = useWindowDimensions();
  const { app, max } = useTextScale();
  const room = width - layout.screenGutter * 2;
  const controls = Children.count(children) * layout.touchTarget;
  const stacked =
    controls > 0 && NAME_ROOM * effectiveTextScale(app, fontScale, max) + controls > room;
  return (
    <View
      style={{
        flexDirection: stacked ? "column" : "row",
        alignItems: stacked ? "stretch" : "center",
        borderRadius: radii.md,
        borderWidth: inUse ? 2 : layout.borderWidth.hairline,
        borderColor: inUse ? c.controlAccent : c.borderStrong,
        backgroundColor: c.surface,
        overflow: "hidden",
      }}
      testID={`${testID}-container`}
    >
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={inUse ? `${name}, ${STRINGS.in_use}` : name}
        accessibilityHint={hint}
        accessibilityState={{ selected: inUse }}
        testID={testID}
        style={({ pressed }) => ({
          flex: stacked ? undefined : 1,
          minHeight: layout.touchTarget + space.md,
          flexDirection: "row",
          alignItems: "center",
          gap: space.md,
          paddingStart: space.md,
          paddingEnd: children && !stacked ? space.xs : space.md,
          paddingVertical: space.sm,
          backgroundColor: pressed ? c.surfaceSelected : "transparent",
        })}
      >
        {swatch}
        <View style={{ flex: 1, gap: space.xxs }}>
          <Text variant="body">{name}</Text>
          {inUse ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: space.xs }}>
              <DecorativeIcon name="check-circle" size={16} color={c.controlAccent} />
              <Text variant="bodySmall" style={{ color: c.controlAccent, flexShrink: 1 }}>
                {STRINGS.in_use}
              </Text>
            </View>
          ) : null}
        </View>
        {children ? null : (
          <DecorativeIcon name="chevron-right" size={24} color={c.textSecondary} />
        )}
      </Pressable>
      {children ? (
        <View
          style={{ flexDirection: "row", alignSelf: stacked ? "flex-end" : "center" }}
          testID={`${testID}-controls`}
        >
          {children}
        </View>
      ) : null}
    </View>
  );
};

ThemeRow.propTypes = {
  name: PropTypes.string.isRequired,
  swatch: PropTypes.node.isRequired,
  /** The app is wearing this theme. */
  inUse: PropTypes.bool.isRequired,
  onPress: PropTypes.func.isRequired,
  /** What opening it does, for screen readers. */
  hint: PropTypes.string.isRequired,
  testID: PropTypes.string.isRequired,
  children: PropTypes.node,
};

export default ThemeRow;
