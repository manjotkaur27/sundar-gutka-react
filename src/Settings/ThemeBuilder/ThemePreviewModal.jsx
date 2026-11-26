import React from "react";
import { Image, StyleSheet, View, Text as RNText, TouchableOpacity } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import { previewContrast } from "@theme/palette";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { CloseIcon } from "@common/icons";
import { STRINGS } from "@common";
import { Text } from "../../common/components/ui";
import Overlay from "../../common/components/ui/Overlay";
import { FONT_SIZE_MAP } from "./constants";

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalContainer: {
    width: "100%",
    maxWidth: 420,
    borderRadius: 20,
    overflow: "hidden",
    elevation: 8,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  readingCard: {
    padding: 24,
    minHeight: 280,
    justifyContent: "center",
    alignItems: "center",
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

const ThemePreviewModal = ({
  visible,
  onClose,
  fontFamily,
  fontSizeKey,
  backgroundType = "solid",
  backgroundColor = "",
  gradientStops = [],
  gradientStart = { x: 0, y: 0 },
  gradientEnd = { x: 0, y: 1 },
  backgroundImage = null,
  backgroundImageOpacity = 0.25,
  isLightBg = false,
  translationColor = undefined,
  transliterationColor = undefined,
  vishraamLongColor = undefined,
  vishraamShortColor = undefined,
}) => {
  const { c } = useTokens();

  const gurbaniFontSize = FONT_SIZE_MAP[fontSizeKey] || 22;
  const metaFontSize = Math.round(gurbaniFontSize * 0.65);

  const textColor = isLightBg ? previewContrast.lightText : previewContrast.darkText;
  const mutedColor = isLightBg ? previewContrast.lightMuted : previewContrast.darkMuted;

  const resolvedBg = backgroundColor || c.surface;
  const resolvedGradient =
    gradientStops && gradientStops.length >= 2 ? gradientStops : [c.background, c.surface];

  const renderContent = () => (
    <>
      <RNText
        style={[
          styles.gurbaniText,
          {
            fontFamily,
            fontSize: gurbaniFontSize,
            color: textColor,
            lineHeight: Math.round(gurbaniFontSize * 1.4),
          },
        ]}
      >
        {"ਸਤਿ "}
        <RNText style={{ color: vishraamLongColor || textColor }}>ਨਾਮੁ</RNText>
        {" ਕਰਤਾ "}
        <RNText style={{ color: vishraamShortColor || textColor }}>ਪੁਰਖੁ</RNText>
      </RNText>
      <RNText
        style={[
          styles.transliterationText,
          {
            fontSize: metaFontSize,
            color: transliterationColor || mutedColor,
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
            color: translationColor || mutedColor,
            lineHeight: Math.round(metaFontSize * 1.3),
          },
        ]}
      >
        {SAMPLE_TRANSLATION}
      </RNText>
    </>
  );

  return (
    <Overlay visible={visible} animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: c.scrim }]}>
        <View
          style={[
            styles.modalContainer,
            { backgroundColor: c.surfaceElevated, shadowColor: c.shadow },
          ]}
        >
          <View style={[styles.header, { borderBottomColor: c.border }]}>
            <Text variant="subheading" style={{ color: c.textPrimary }}>
              {STRINGS.preview || "Full Preview"}
            </Text>
            <TouchableOpacity
              onPress={onClose}
              accessibilityLabel={STRINGS.CLOSE || "Close"}
              accessibilityRole="button"
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <CloseIcon size={20} color={c.textPrimary} />
            </TouchableOpacity>
          </View>

          {backgroundType === "gradient" ? (
            <LinearGradient
              colors={resolvedGradient}
              start={gradientStart}
              end={gradientEnd}
              style={styles.readingCard}
            >
              {renderContent()}
            </LinearGradient>
          ) : (
            <View style={[styles.readingCard, { backgroundColor: resolvedBg, overflow: "hidden" }]}>
              {backgroundType === "image" && backgroundImage ? (
                <Image
                  source={{ uri: backgroundImage }}
                  style={StyleSheet.absoluteFillObject}
                  opacity={
                    typeof backgroundImageOpacity === "number" ? backgroundImageOpacity : 0.25
                  }
                  resizeMode="cover"
                />
              ) : null}
              {renderContent()}
            </View>
          )}
        </View>
      </View>
    </Overlay>
  );
};

ThemePreviewModal.propTypes = {
  visible: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  fontFamily: PropTypes.string.isRequired,
  fontSizeKey: PropTypes.string.isRequired,
  backgroundType: PropTypes.oneOf(["solid", "gradient", "image"]),
  backgroundColor: PropTypes.string,
  gradientStops: PropTypes.arrayOf(PropTypes.string),
  gradientStart: PropTypes.shape({ x: PropTypes.number, y: PropTypes.number }),
  gradientEnd: PropTypes.shape({ x: PropTypes.number, y: PropTypes.number }),
  backgroundImage: PropTypes.string,
  backgroundImageOpacity: PropTypes.number,
  isLightBg: PropTypes.bool,
  translationColor: PropTypes.string,
  transliterationColor: PropTypes.string,
  vishraamLongColor: PropTypes.string,
  vishraamShortColor: PropTypes.string,
};

export default ThemePreviewModal;
