import React from "react";
import { Pressable, View } from "react-native";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { Text } from "../../../common/components/ui";
import DecorativeIcon from "./DecorativeIcon";

const RADIO = 26;

/**
 * One of a few big choices, as a card: what it looks like, its name and a
 * line about it, and a round radio mark. Used where seeing the choice matters
 * more than its name — the kind of background, the letters, the pause colours.
 *
 * The card grows with its content; `stacked` puts the picture above the words
 * (for a line of Gurbani that needs the full width) instead of beside them.
 * Chosen, it has a heavier accent border and a ticked radio, so the choice
 * never rests on colour alone.
 */
const OptionCard = ({
  title,
  description = null,
  visual = null,
  selected,
  onPress,
  stacked = false,
  testID = undefined,
}) => {
  const { c, space, layout, radii } = useTokens();
  const radio = (
    <View
      style={{
        width: RADIO,
        height: RADIO,
        borderRadius: RADIO / 2,
        borderWidth: 2,
        alignItems: "center",
        justifyContent: "center",
        borderColor: selected ? c.controlAccent : c.textSecondary,
        backgroundColor: selected ? c.controlAccent : "transparent",
      }}
    >
      {selected ? <DecorativeIcon name="check" size={16} color={c.onControlAccent} /> : null}
    </View>
  );
  const words = (
    <View style={{ flex: 1, gap: space.xxs }}>
      <Text variant="body">{title}</Text>
      {description ? (
        <Text variant="bodySmall" color="textSecondary">
          {description}
        </Text>
      ) : null}
    </View>
  );

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={description ? `${title}, ${description}` : title}
      testID={testID}
      style={({ pressed }) => ({
        gap: space.md,
        minHeight: layout.touchTarget,
        padding: space.md,
        borderRadius: radii.lg,
        borderWidth: selected ? 2 : layout.borderWidth.hairline,
        borderColor: selected ? c.controlAccent : c.borderStrong,
        backgroundColor: pressed || selected ? c.surfaceSelected : c.surface,
      })}
    >
      {stacked ? (
        <>
          {visual}
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
            {words}
            {radio}
          </View>
        </>
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
          {visual}
          {words}
          {radio}
        </View>
      )}
    </Pressable>
  );
};

OptionCard.propTypes = {
  /** Localised. */
  title: PropTypes.string.isRequired,
  description: PropTypes.string,
  /** What the choice looks like. */
  visual: PropTypes.node,
  selected: PropTypes.bool.isRequired,
  onPress: PropTypes.func.isRequired,
  /** The visual above the words instead of beside them. */
  stacked: PropTypes.bool,
  testID: PropTypes.string,
};

export default OptionCard;
