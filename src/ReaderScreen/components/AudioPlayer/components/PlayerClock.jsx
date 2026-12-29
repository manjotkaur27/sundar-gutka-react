import React, { useState } from "react";
import { View } from "react-native";
import PropTypes from "prop-types";
import { CustomText } from "@common";
import { audioControlBarStyles } from "../style";
import { useAudioThemedStyles } from "../useAudioTheme";

// The time under the seek bar, shared by the bani player and the pothi player:
// how far in on the left, the whole length on the right, each under its own end
// of the bar.
//
// It used to share a line with the reciter's name and the download button, as
// "1:04:05 / 1:07:10", taking width the name needed. Here it has a row of its
// own, so the name has that whole line.
//
// Both labels hold the width of the length — measured from an invisible copy of
// it — so the elapsed time growing a digit (9:59 to 10:00) never moves anything.
// At a large text size on a narrow phone the two may not fit side by side; the
// row then wraps and the length goes to the line below, still on the right,
// rather than either label being cut or running out of the player.
const PlayerClock = ({ elapsed, duration }) => {
  const styles = useAudioThemedStyles(audioControlBarStyles);
  const [labelWidth, setLabelWidth] = useState(0);
  const holdWidth = labelWidth > 0 ? { minWidth: labelWidth } : null;

  return (
    <View
      style={styles.clockRow}
      testID="player-clock"
      // It overlaps the bottom of the seek bar's touch box (see clockRow), and
      // only shows the time, so touches there go through to the seek bar.
      pointerEvents="none"
      // Read as one, the way it reads on screen.
      accessible
      accessibilityLabel={`${elapsed} / ${duration}`}
    >
      <CustomText
        style={[styles.clockText, styles.timestampWithColor, styles.clockElapsed, holdWidth]}
      >
        {elapsed}
      </CustomText>
      <CustomText
        style={[styles.clockText, styles.timestampWithColor, styles.clockDuration, holdWidth]}
      >
        {duration}
      </CustomText>
      <CustomText
        style={[styles.clockText, styles.clockMeasure]}
        onLayout={(e) => setLabelWidth(e.nativeEvent.layout.width)}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {duration}
      </CustomText>
    </View>
  );
};

PlayerClock.propTypes = {
  /** How far in, as the player's clock writes it ("1:04:05"). */
  elapsed: PropTypes.string.isRequired,
  /** The whole length, in the same form. */
  duration: PropTypes.string.isRequired,
};

export default PlayerClock;
