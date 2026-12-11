import React from "react";
import { View } from "react-native";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { Button } from "../../../common/components/ui";

const actionShape = PropTypes.shape({
  title: PropTypes.string.isRequired,
  onPress: PropTypes.func.isRequired,
  testID: PropTypes.string,
});

// The one thing to do next, full width at the bottom of a builder screen,
// with any lesser choices under it. Fixed below the scrolling content so the
// way on is always in reach, however long the screen.
const FlowFooter = ({ primary, secondary = [] }) => {
  const { c, space, layout } = useTokens();
  return (
    <View
      style={{
        gap: space.sm,
        paddingTop: space.md,
        paddingBottom: space.lg,
        paddingHorizontal: layout.screenGutter,
        borderTopWidth: layout.borderWidth.hairline,
        borderTopColor: c.border,
        backgroundColor: c.backgroundAlt,
      }}
    >
      <Button
        title={primary.title}
        variant="primary"
        onPress={primary.onPress}
        fullWidth
        testID={primary.testID}
      />
      {secondary.map((action) => (
        <Button
          key={action.title}
          title={action.title}
          variant="secondary"
          onPress={action.onPress}
          fullWidth
          testID={action.testID}
        />
      ))}
    </View>
  );
};

FlowFooter.propTypes = {
  primary: actionShape.isRequired,
  secondary: PropTypes.arrayOf(actionShape),
};

export default FlowFooter;
