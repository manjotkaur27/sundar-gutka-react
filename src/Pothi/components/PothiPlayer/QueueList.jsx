import React from "react";
import { Animated, Pressable, View } from "react-native";
import { useReaderTheme } from "@theme/reader";
import PropTypes from "prop-types";
import { useCustomScrollbar } from "@common/components/ScrollIndicator";
import useBaniTitle from "@common/hooks/useBaniTitle";
import { MusicNoteIcon, PlayIcon, ReadIcon } from "@common/icons";
import { CustomText, STRINGS } from "@common";
import {
  audioControlBarStyles,
  audioTrackDialogStyles,
} from "../../../ReaderScreen/components/AudioPlayer/style";
import {
  useAudioTheme,
  useAudioThemedStyles,
} from "../../../ReaderScreen/components/AudioPlayer/useAudioTheme";
import formatClock from "../../../ReaderScreen/components/AudioPlayer/utils/formatClock";

/**
 * The pothi's banis in order, as rows of the single-bani player's reciter list
 * (same row, selected and disabled styles, same scrollbar). A bani with a
 * recording plays from its row; one without says so and cannot be tapped.
 */
const QueueList = ({ entries, banis, currentIndex = null, onPlay, header = null }) => {
  const { theme } = useAudioTheme();
  const styles = useAudioThemedStyles(audioTrackDialogStyles);
  const barStyles = useAudioThemedStyles(audioControlBarStyles);
  const { theme: readerTheme } = useReaderTheme();
  const { scrollViewProps, Indicator } = useCustomScrollbar(readerTheme.scrollbar.thumb);
  const { titleFor, titleFontFamily } = useBaniTitle();

  return (
    <View style={styles.trackListWrapper}>
      <Animated.ScrollView
        // eslint-disable-next-line react/jsx-props-no-spreading
        {...scrollViewProps}
        style={styles.trackList}
        contentContainerStyle={styles.trackListContent}
        nestedScrollEnabled
      >
        {header}
        {entries.map((entry, index) => {
          const bani = banis[index];
          if (!bani) return null;
          const selected = index === currentIndex;
          const missing = !entry.track;
          const ink = selected ? theme.c.onPrimary : theme.c.textPrimary;
          const iconColor = selected ? theme.c.onPrimary : theme.c.textBrand;
          const name = titleFor(bani);
          const detail = missing
            ? STRINGS.POTHI_NO_AUDIO_READ_YOURSELF
            : `${entry.track.displayName} · ${formatClock(entry.track.trackLengthSec)}`;
          let Icon = PlayIcon;
          if (missing) Icon = ReadIcon;
          else if (selected) Icon = MusicNoteIcon;
          return (
            <Pressable
              // A bani can appear in a pothi more than once.
              // eslint-disable-next-line react/no-array-index-key
              key={`${entry.baniId}-${index}`}
              style={[
                styles.trackItem,
                { backgroundColor: theme.c.accentSubtle },
                selected && styles.selectedTrackItem,
                missing && styles.trackItemDisabled,
              ]}
              onPress={() => onPlay(index)}
              disabled={missing}
              accessibilityRole="button"
              accessibilityState={{ selected, disabled: missing }}
              accessibilityLabel={`${name}, ${detail}`}
            >
              <CustomText
                style={[styles.trackName, { color: ink, fontFamily: titleFontFamily ?? undefined }]}
              >
                {name}
                {"\n"}
                <CustomText style={[barStyles.trackInfoText, { color: ink }]}>{detail}</CustomText>
              </CustomText>
              <View style={styles.trackItemRight}>
                <Icon size={30} color={iconColor} />
              </View>
            </Pressable>
          );
        })}
      </Animated.ScrollView>
      {Indicator}
    </View>
  );
};

QueueList.propTypes = {
  entries: PropTypes.arrayOf(
    PropTypes.shape({
      baniId: PropTypes.number,
      track: PropTypes.shape({
        displayName: PropTypes.string,
        trackLengthSec: PropTypes.number,
      }),
    })
  ).isRequired,
  banis: PropTypes.arrayOf(PropTypes.shape({ id: PropTypes.number })).isRequired,
  currentIndex: PropTypes.number,
  onPlay: PropTypes.func.isRequired,
  /** Rendered above the first row, inside the scroller. */
  header: PropTypes.node,
};

export default QueueList;
