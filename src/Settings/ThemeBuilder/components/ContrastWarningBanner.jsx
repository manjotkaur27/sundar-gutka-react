import React from "react";
import { View } from "react-native";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { STRINGS } from "@common";
import { Text } from "../../../common/components/ui";

// On the review, the parts of the theme that fall below AA contrast on the
// background, by name — the only place the builder says so, and said plainly,
// without a warning sign. With an image the check assumes it can be as dark or
// as light as its opacity allows, so the note says lowering it helps.
const ContrastWarningBanner = ({ warnings, hasImage = false }) => {
  const { c, space, layout, radii } = useTokens();
  if (!warnings.length) return null;

  return (
    <View
      accessibilityRole="alert"
      style={{
        marginHorizontal: layout.screenGutter,
        marginTop: space.md,
        padding: space.md,
        gap: space.xs,
        borderRadius: radii.md,
        borderWidth: layout.borderWidth.hairline,
        borderColor: c.borderStrong,
        backgroundColor: c.surface,
      }}
    >
      <Text variant="body">{STRINGS.contrast_warning_title}</Text>
      <Text variant="bodySmall" color="textSecondary">
        {STRINGS.contrast_warning_desc}
      </Text>
      {warnings.map((w) => (
        <Text key={w.id} variant="bodySmall">
          {`• ${STRINGS[w.labelKey]}`}
        </Text>
      ))}
      {hasImage ? (
        <Text variant="bodySmall" color="textSecondary">
          {STRINGS.contrast_warning_image}
        </Text>
      ) : null}
    </View>
  );
};

ContrastWarningBanner.propTypes = {
  warnings: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      labelKey: PropTypes.string.isRequired,
    })
  ).isRequired,
  /** The background is an image, so the hint about its opacity applies. */
  hasImage: PropTypes.bool,
};

export default ContrastWarningBanner;
