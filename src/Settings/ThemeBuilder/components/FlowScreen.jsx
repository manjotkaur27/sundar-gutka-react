import React from "react";
import { ScrollView, useWindowDimensions, View } from "react-native";
import PropTypes from "prop-types";
import useTextScale from "@common/hooks/useTextScale";
import useTokens from "@common/hooks/useTokens";
import { effectiveTextScale } from "@common/textScale";
import { GradientDivider, STRINGS, useCustomScrollbar } from "@common";
import { ScreenHeader, Text } from "../../../common/components/ui";
import StepProgress from "./StepProgress";

// The height, in points at 1x text, a screen needs before its buttons stay
// fixed at the bottom. Below it — a phone on its side, at a large text size —
// fixed buttons would leave the choices only a sliver, so they scroll at the
// end of the content instead.
const FIXED_FOOTER_ROOM = 400;

// One screen of the Theme Builder: the header with Back, how far along the
// steps are (on a step), one plain question with a line of help under it, the
// screen's own content, and the way on fixed at the bottom.
//
// Everything between the header and the footer scrolls, so a long translation,
// the largest text size or a small phone only make the screen longer; on a
// short screen the footer scrolls with it (FIXED_FOOTER_ROOM).
const FlowScreen = ({
  headerTitle,
  onBack,
  progress = null,
  title = null,
  hint = null,
  headerActions = null,
  footer = null,
  testID = undefined,
  children,
}) => {
  const { c, space, layout, theme } = useTokens();
  const { scrollViewProps } = useCustomScrollbar();
  const { height, fontScale } = useWindowDimensions();
  const { app, max } = useTextScale();
  const footerScrolls = height / effectiveTextScale(app, fontScale, max) < FIXED_FOOTER_ROOM;
  return (
    <>
      <ScreenHeader
        title={headerTitle}
        onBack={onBack}
        backAccessibilityLabel={STRINGS.GO_BACK}
        showBorder={false}
        actions={headerActions}
      />
      <GradientDivider />
      <View
        style={{
          flex: 1,
          backgroundColor: theme?.customGradient ? "transparent" : c.backgroundAlt,
        }}
        testID={testID}
      >
        {progress ? <StepProgress current={progress.current} total={progress.total} /> : null}
        <ScrollView
          showsVerticalScrollIndicator={scrollViewProps.showsVerticalScrollIndicator}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            paddingHorizontal: layout.screenGutter,
            paddingTop: space.lg,
            paddingBottom: footerScrolls && footer ? 0 : space.xxl,
            gap: space.lg,
          }}
        >
          {title || hint ? (
            <View style={{ gap: space.sm }}>
              {title ? (
                <Text variant="heading" accessibilityRole="header">
                  {title}
                </Text>
              ) : null}
              {hint ? (
                <Text variant="body" color="textSecondary">
                  {hint}
                </Text>
              ) : null}
            </View>
          ) : null}
          {children}
          {footerScrolls && footer ? (
            <View style={{ marginHorizontal: -layout.screenGutter }} testID="flow-footer-scrolls">
              {footer}
            </View>
          ) : null}
        </ScrollView>
        {footerScrolls ? null : footer}
      </View>
    </>
  );
};

FlowScreen.propTypes = {
  headerTitle: PropTypes.string.isRequired,
  onBack: PropTypes.func.isRequired,
  /** `{ current, total }` on a step: the progress bar under the header. */
  progress: PropTypes.shape({
    current: PropTypes.number.isRequired,
    total: PropTypes.number.isRequired,
  }),
  /** The screen's question, as its first heading. */
  title: PropTypes.string,
  hint: PropTypes.string,
  headerActions: PropTypes.node,
  /** A FlowFooter. */
  footer: PropTypes.node,
  testID: PropTypes.string,
  children: PropTypes.node.isRequired,
};

export default FlowScreen;
