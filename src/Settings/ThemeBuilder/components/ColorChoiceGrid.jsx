import React from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { gradientDirection } from "@theme/reader/customTheme";
import PropTypes from "prop-types";
import useTextScale from "@common/hooks/useTextScale";
import useTokens from "@common/hooks/useTokens";
import { effectiveTextScale } from "@common/textScale";
import { STRINGS } from "@common";
import { Text } from "../../../common/components/ui";
import DecorativeIcon from "./DecorativeIcon";
import Swatch from "./Swatch";

const CIRCLE = 56;
const BADGE = 24;
const RING = 3;
// The room one choice needs at 1x text: the circle, and its name under it on
// up to two lines. Grows with the text size, so the grid drops a column
// rather than break a name in the middle of a word.
const CELL = 84;
const COLUMNS = { min: 2, max: 5 };

const swatchShape = {
  color: PropTypes.string,
  stops: PropTypes.arrayOf(PropTypes.string),
  direction: PropTypes.string,
};

/**
 * Round colour choices in a grid, each named under its circle. One
 * radiogroup: a screen reader announces the grid as a single choice and each
 * circle by name.
 *
 * The chosen one is ringed and carries a tick, so the choice never rests on
 * colour alone; "Recommended", when there is one, comes first with its name in
 * the accent colour.
 *
 * `custom` adds the user's own colour right after "Recommended": a dashed
 * circle with a plus, or — once their own colour is in use — that colour,
 * chosen. Tapping it opens the way to pick one.
 */
const ColorChoiceGrid = ({ choices, onSelect, custom = null, label, testID = "choice" }) => {
  const { c, space, layout } = useTokens();
  const { width, fontScale } = useWindowDimensions();
  const { app, max } = useTextScale();
  const room = width - layout.screenGutter * 2;
  const columns = Math.min(
    COLUMNS.max,
    Math.max(COLUMNS.min, Math.floor(room / (CELL * effectiveTextScale(app, fontScale, max))))
  );

  const swatchOf = (choice) => {
    const direction = choice.stops ? gradientDirection(choice.direction) : null;
    return (
      <Swatch
        size={CIRCLE}
        ground={choice.stops ? choice.stops[0] : choice.color}
        gradient={
          choice.stops ? { stops: choice.stops, start: direction.start, end: direction.end } : null
        }
      />
    );
  };

  const cell = ({ key, selected, spoken, onPress, cellTestID, circle, name, brand = false }) => (
    <Pressable
      key={key}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={spoken}
      testID={cellTestID}
      style={({ pressed }) => ({
        width: `${100 / columns}%`,
        alignItems: "center",
        gap: space.sm,
        minHeight: layout.touchTarget,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View
        style={{
          padding: RING,
          borderRadius: CIRCLE,
          borderWidth: RING,
          borderColor: selected ? c.controlAccent : "transparent",
        }}
      >
        {circle}
        {selected ? (
          <View
            style={{
              position: "absolute",
              top: -space.xs,
              right: -space.xs,
              width: BADGE,
              height: BADGE,
              borderRadius: BADGE / 2,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: c.controlAccent,
            }}
          >
            <DecorativeIcon name="check" size={16} color={c.onControlAccent} />
          </View>
        ) : null}
      </View>
      <Text variant="bodySmall" align="center" style={brand ? { color: c.textBrand } : undefined}>
        {name}
      </Text>
    </Pressable>
  );

  const customCell = custom
    ? cell({
        key: "custom",
        selected: Boolean(custom.choice),
        spoken: STRINGS.custom_color,
        onPress: custom.onPress,
        cellTestID: `${testID}-custom`,
        name: STRINGS.custom_color,
        circle: custom.choice ? (
          swatchOf(custom.choice)
        ) : (
          <View
            style={{
              width: CIRCLE,
              height: CIRCLE,
              borderRadius: CIRCLE / 2,
              borderWidth: 2,
              borderStyle: "dashed",
              borderColor: c.textSecondary,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <DecorativeIcon name="add" size={28} color={c.textPrimary} />
          </View>
        ),
      })
    : null;

  const cells = choices.map((choice) =>
    cell({
      key: choice.id,
      selected: choice.selected,
      spoken: choice.ourPick ? `${choice.label}, ${STRINGS.recommended}` : choice.label,
      onPress: () => onSelect(choice.id),
      cellTestID: `${testID}-${choice.id}`,
      circle: swatchOf(choice),
      name: choice.ourPick ? STRINGS.recommended : choice.label,
      brand: choice.ourPick,
    })
  );
  // Right after "Recommended", or first when there is none.
  const at = choices.findIndex((choice) => choice.ourPick) + 1;
  if (customCell) cells.splice(at, 0, customCell);

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={{ flexDirection: "row", flexWrap: "wrap", rowGap: space.lg }}
    >
      {cells}
    </View>
  );
};

ColorChoiceGrid.propTypes = {
  /**
   * `{ id, label, selected, ourPick, color }`, or `stops` and `direction` for a
   * two-colour blend instead of `color`.
   */
  choices: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      label: PropTypes.string.isRequired,
      selected: PropTypes.bool.isRequired,
      ourPick: PropTypes.bool,
      ...swatchShape,
    })
  ).isRequired,
  onSelect: PropTypes.func.isRequired,
  /**
   * The user's own colour: `onPress` opens the way to pick one; `choice` is the
   * colour (or blend) in use when it is their own, else null.
   */
  custom: PropTypes.shape({
    onPress: PropTypes.func.isRequired,
    choice: PropTypes.shape(swatchShape),
  }),
  /** Localised name of the choice, for screen readers. */
  label: PropTypes.string.isRequired,
  testID: PropTypes.string,
};

export default ColorChoiceGrid;
