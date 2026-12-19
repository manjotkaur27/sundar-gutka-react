import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Icon } from "@rneui/themed";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { STRINGS } from "@common";
import { Text } from "../../common/components/ui";

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  open: {
    flex: 1,
    justifyContent: "center",
  },
  remove: {
    alignItems: "center",
    justifyContent: "center",
  },
});

/**
 * One saved Tuk in Bookmarks: the line opens it in the Reader, and the delete
 * button beside it removes it.
 *
 * The two are siblings rather than one button inside another. A button nested
 * in a button is a single element to VoiceOver, which could then never reach
 * the delete button at all.
 */
const SavedTukRow = ({ tuk, onOpen, onRemove }) => {
  const { c, space, layout } = useTokens();
  return (
    <View
      style={[
        styles.row,
        { paddingLeft: space.lg, paddingRight: space.xs, borderBottomColor: c.border },
      ]}
    >
      <Pressable
        onPress={() => onOpen(tuk)}
        style={[styles.open, { minHeight: layout.touchTarget, paddingVertical: space.md }]}
        accessibilityRole="button"
        accessibilityLabel={tuk.tukText}
      >
        <Text variant="body" numberOfLines={3}>
          {tuk.tukText}
        </Text>
      </Pressable>
      <Pressable
        onPress={() => onRemove(tuk)}
        style={[styles.remove, { width: layout.touchTarget, height: layout.touchTarget }]}
        accessibilityRole="button"
        accessibilityLabel={STRINGS.delete}
      >
        <Icon name="delete-outline" size={layout.header.closeIconSize} color={c.textSecondary} />
      </Pressable>
    </View>
  );
};

SavedTukRow.propTypes = {
  tuk: PropTypes.shape({
    elementId: PropTypes.oneOfType([PropTypes.string, PropTypes.number]).isRequired,
    tukText: PropTypes.string,
  }).isRequired,
  onOpen: PropTypes.func.isRequired,
  onRemove: PropTypes.func.isRequired,
};

export default SavedTukRow;
