import React from "react";
import { View } from "react-native";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";

const BAR = 6;

// How far through the steps the user is: one segment per step, the ones done
// and the current one filled. Decorative — the header already says "Step 2 of
// 6" in words, which is what a screen reader reads.
const StepProgress = ({ current, total }) => {
  const { c, space, layout } = useTokens();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        flexDirection: "row",
        gap: space.xs,
        paddingHorizontal: layout.screenGutter,
        paddingTop: space.md,
      }}
    >
      {Array.from({ length: total }, (_, i) => (
        <View
          key={i}
          style={{
            flex: 1,
            height: BAR,
            borderRadius: BAR / 2,
            backgroundColor: i < current ? c.controlAccent : c.surfaceSelected,
          }}
        />
      ))}
    </View>
  );
};

StepProgress.propTypes = {
  /** The step on screen, counting from 1. */
  current: PropTypes.number.isRequired,
  total: PropTypes.number.isRequired,
};

export default StepProgress;
