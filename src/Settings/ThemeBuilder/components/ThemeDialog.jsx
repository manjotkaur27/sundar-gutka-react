import React from "react";
import { Platform, Pressable, ScrollView, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import PropTypes from "prop-types";
import useKeyboardHeight from "@common/hooks/useKeyboardHeight";
import useTokens from "@common/hooks/useTokens";
import { CloseIcon } from "@common/icons";
import { STRINGS } from "@common";
import { Text } from "../../../common/components/ui";
import Overlay from "../../../common/components/ui/Overlay";

// The one modal shell the Theme Builder's dialogs share: scrim, elevated card,
// a title and a close button, and a body that scrolls when it is taller than
// the screen — which it is at the largest text size on a small phone.
//
// Screen readers stay inside it. On iOS `accessibilityViewIsModal` keeps
// VoiceOver from reaching the screen behind; on Android the Overlay is a
// Dialog window of its own, which TalkBack does not leave while it is open.
//
// It centres itself in the space ABOVE the keyboard, so a field's actions are
// never under it. A Modal's window ignores the Activity's adjustResize on
// Android, so the dialog lifts itself by the keyboard height (see
// useKeyboardHeight), the same way the app's sheets do. On Android that height
// leaves out the navigation bar while this window is drawn under it, so the
// bottom inset is added back; on iOS the height already covers the home
// indicator.
const ThemeDialog = ({ visible, title, onClose, children, footer = null, testID = undefined }) => {
  const { c, space, layout, radii, elevation } = useTokens();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const keyboardLift = keyboardHeight + (Platform.OS === "android" ? insets.bottom : 0);
  const bottomSpace = keyboardHeight > 0 ? keyboardLift : insets.bottom;

  return (
    <Overlay visible={visible} animationType="fade" onRequestClose={onClose} testID={testID}>
      <View
        style={{
          flex: 1,
          backgroundColor: c.scrim,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: space.lg,
          paddingTop: insets.top,
          paddingBottom: bottomSpace,
        }}
      >
        <View
          accessibilityViewIsModal
          style={[
            {
              width: "100%",
              maxWidth: layout.dialog.maxWidth,
              // What is left between the status bar and the keyboard (or the
              // bottom inset), less a margin, so a tall dialog scrolls inside
              // it rather than running under either.
              maxHeight: (height - insets.top - bottomSpace) * 0.95,
              backgroundColor: c.surfaceElevated,
              borderRadius: radii.xl,
              overflow: "hidden",
            },
            elevation.overlay,
          ]}
        >
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: space.sm,
              paddingStart: layout.dialog.padding,
              paddingEnd: space.sm,
              paddingVertical: space.xs,
              borderBottomWidth: layout.borderWidth.hairline,
              borderBottomColor: c.border,
            }}
          >
            <Text variant="subheading" accessibilityRole="header" style={{ flex: 1 }}>
              {title}
            </Text>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={STRINGS.CLOSE}
              style={{
                minWidth: layout.touchTarget,
                minHeight: layout.touchTarget,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <CloseIcon size={layout.header.closeIconSize} color={c.textPrimary} />
            </Pressable>
          </View>
          <ScrollView
            bounces={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              padding: layout.dialog.padding,
              gap: layout.dialog.gap,
            }}
          >
            {children}
          </ScrollView>
          {footer ? (
            <View
              style={{
                paddingHorizontal: layout.dialog.padding,
                paddingBottom: layout.dialog.padding,
              }}
            >
              {footer}
            </View>
          ) : null}
        </View>
      </View>
    </Overlay>
  );
};

ThemeDialog.propTypes = {
  visible: PropTypes.bool.isRequired,
  /** Localised; also what a screen reader announces as the dialog's heading. */
  title: PropTypes.string.isRequired,
  onClose: PropTypes.func.isRequired,
  children: PropTypes.node.isRequired,
  /** Actions pinned below the scrolling body, so they are never scrolled away. */
  footer: PropTypes.node,
  testID: PropTypes.string,
};

export default ThemeDialog;
