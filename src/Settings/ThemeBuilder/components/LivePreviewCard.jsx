import React from "react";
import { Image, StyleSheet, View, Text as RNText } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import { previewContrast } from "@theme/palette";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { STRINGS } from "@common";
import { Text } from "../../../common/components/ui";
import { FONT_SIZE_MAP } from "../constants";

const styles = StyleSheet.create({
  cardContainer: {
    marginHorizontal: 16,
    marginTop: 16,
    borderRadius: 20,
    borderWidth: 1,
    overflow: "hidden",
    elevation: 3,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
  },
  content: {
    padding: 20,
    alignItems: "center",
  },
  badge: {
    marginBottom: 8,
    letterSpacing: 0.8,
  },
  gurbaniText: {
    textAlign: "center",
    marginBottom: 10,
  },
  transliterationText: {
    textAlign: "center",
    marginBottom: 6,
  },
  translationText: {
    textAlign: "center",
  },
});

const SAMPLE_TRANSLITERATION = "sat naam kartaa purakh nirbho nirvair";
const SAMPLE_TRANSLATION =
  "One Universal Creator God, The Name Is Truth, Creative Being Personified, No Fear, No Hatred";

const LivePreviewCard = ({
  fontFamily,
  fontSizeKey,
  backgroundType,
  backgroundColor,
  gradientStops,
  gradientStart = { x: 0, y: 0 },
  gradientEnd = { x: 0, y: 1 },
  gradientDirection = undefined,
  backgroundImage = null,
  backgroundImageOpacity = 0.25,
  isLightBg,
  translationColor = undefined,
  transliterationColor = undefined,
  vishraamLongColor = undefined,
  vishraamShortColor = undefined,
}) => {
  const { c } = useTokens();

  const gurbaniFontSize = FONT_SIZE_MAP[fontSizeKey] || 22;
  const metaFontSize = Math.round(gurbaniFontSize * 0.65);

  const previewTextColor = isLightBg ? previewContrast.lightText : previewContrast.darkText;
  const previewMutedColor = isLightBg ? previewContrast.lightMuted : previewContrast.darkMuted;

  const startCoord = gradientDirection?.start || gradientStart || { x: 0, y: 0 };
  const endCoord = gradientDirection?.end || gradientEnd || { x: 0, y: 1 };

  const content = (
    <>
      <Text variant="caption" style={[styles.badge, { color: previewMutedColor }]}>
        {STRINGS.live_preview || "LIVE PREVIEW"}
      </Text>
      <RNText
        style={[
          styles.gurbaniText,
          {
            fontFamily,
            fontSize: gurbaniFontSize,
            color: previewTextColor,
            lineHeight: Math.round(gurbaniFontSize * 1.4),
          },
        ]}
      >
        {"ਸਤਿ "}
        <RNText style={{ color: vishraamLongColor || previewTextColor }}>ਨਾਮੁ</RNText>
        {" ਕਰਤਾ "}
        <RNText style={{ color: vishraamShortColor || previewTextColor }}>ਪੁਰਖੁ</RNText>
      </RNText>
      <RNText
        style={[
          styles.transliterationText,
          {
            fontSize: metaFontSize,
            color: transliterationColor || previewMutedColor,
            lineHeight: Math.round(metaFontSize * 1.3),
          },
        ]}
      >
        {SAMPLE_TRANSLITERATION}
      </RNText>
      <RNText
        style={[
          styles.translationText,
          {
            fontSize: metaFontSize,
            color: translationColor || previewMutedColor,
            lineHeight: Math.round(metaFontSize * 1.3),
          },
        ]}
      >
        {SAMPLE_TRANSLATION}
      </RNText>
    </>
  );

  if (backgroundType === "gradient" && gradientStops && gradientStops.length >= 2) {
    return (
      <View style={[styles.cardContainer, { borderColor: c.border, shadowColor: c.shadow }]}>
        <LinearGradient
          colors={gradientStops}
          start={startCoord}
          end={endCoord}
          style={styles.content}
        >
          {content}
        </LinearGradient>
      </View>
    );
  }

  if (backgroundType === "image" && backgroundImage) {
    return (
      <View
        style={[
          styles.cardContainer,
          {
            backgroundColor: backgroundColor || c.surface,
            borderColor: c.border,
            shadowColor: c.shadow,
          },
        ]}
      >
        <Image
          source={{ uri: backgroundImage }}
          style={StyleSheet.absoluteFillObject}
          opacity={typeof backgroundImageOpacity === "number" ? backgroundImageOpacity : 0.25}
          resizeMode="cover"
        />
        <View style={styles.content}>{content}</View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.cardContainer,
        {
          backgroundColor: backgroundColor || c.surface,
          borderColor: c.border,
          shadowColor: c.shadow,
        },
      ]}
    >
      <View style={styles.content}>{content}</View>
    </View>
  );
};

LivePreviewCard.propTypes = {
  fontFamily: PropTypes.string.isRequired,
  fontSizeKey: PropTypes.string.isRequired,
  backgroundType: PropTypes.oneOf(["solid", "gradient", "image"]).isRequired,
  backgroundColor: PropTypes.string.isRequired,
  gradientStops: PropTypes.arrayOf(PropTypes.string).isRequired,
  gradientStart: PropTypes.shape({
    x: PropTypes.number,
    y: PropTypes.number,
  }),
  gradientEnd: PropTypes.shape({
    x: PropTypes.number,
    y: PropTypes.number,
  }),
  gradientDirection: PropTypes.shape({
    start: PropTypes.shape({ x: PropTypes.number, y: PropTypes.number }),
    end: PropTypes.shape({ x: PropTypes.number, y: PropTypes.number }),
  }),
  backgroundImage: PropTypes.string,
  backgroundImageOpacity: PropTypes.number,
  isLightBg: PropTypes.bool.isRequired,
  translationColor: PropTypes.string,
  transliterationColor: PropTypes.string,
  vishraamLongColor: PropTypes.string,
  vishraamShortColor: PropTypes.string,
};

export default LivePreviewCard;
