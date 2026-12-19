import React from "react";
import { Pressable } from "react-native";
import { Icon } from "@rneui/themed";
import PropTypes from "prop-types";
import { convertToUnicode, CustomText, STRINGS, useTheme, useThemedStyles } from "@common";
import createStyles from "../styles";

// The title a pothi bani is shown by: its Unicode Gurmukhi when the pothi has
// it, otherwise its GurbaniAkhar title converted.
export const pothiBaniTitle = (bani) => bani.titleUni || convertToUnicode(bani.title);

/**
 * One of the Reader's Previous / Next Bani buttons for a bani opened from a
 * pothi. Its title wraps to a second line rather than being cut to a width
 * that only suits English, and the button is never shorter than a tap target.
 */
const PothiNavPill = ({ bani, direction, onPress }) => {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const isNext = direction === "next";
  const title = pothiBaniTitle(bani);
  const icon = (
    <Icon name={isNext ? "chevron-right" : "chevron-left"} size={18} color={theme.c.onPrimary} />
  );
  return (
    <Pressable
      onPress={() => onPress(bani)}
      style={styles.pothiNavPill}
      accessibilityRole="button"
      accessibilityLabel={STRINGS.formatString(isNext ? STRINGS.NEXT_BANI : STRINGS.PREVIOUS_BANI, {
        title,
      })}
    >
      {isNext ? null : icon}
      <CustomText numberOfLines={2} style={styles.pothiNavText}>
        {title}
      </CustomText>
      {isNext ? icon : null}
    </Pressable>
  );
};

PothiNavPill.propTypes = {
  bani: PropTypes.shape({
    id: PropTypes.oneOfType([PropTypes.number, PropTypes.string]).isRequired,
    title: PropTypes.string,
    titleUni: PropTypes.string,
  }).isRequired,
  direction: PropTypes.oneOf(["previous", "next"]).isRequired,
  onPress: PropTypes.func.isRequired,
};

export default PothiNavPill;
