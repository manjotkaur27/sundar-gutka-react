import React, { useState } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";
import { Line, Svg } from "react-native-svg";
import { useSelector } from "react-redux";
import { useReaderTheme } from "@theme/reader";
import PropTypes from "prop-types";
import { useCustomScrollbar } from "@common/components/ScrollIndicator";
import useBaniTitle from "@common/hooks/useBaniTitle";
import { ChevronDownIcon, ChevronRight } from "@common/icons";
import { baniName } from "@common/reminders/title";
import { CustomText, STRINGS } from "@common";
import DownloadButton from "../../../ReaderScreen/components/AudioPlayer/components/DownloadButton";
import {
  isOfflineAvailable,
  splitByDownloaded,
} from "../../../ReaderScreen/components/AudioPlayer/components/ScrollViewComponent";
import { audioTrackDialogStyles } from "../../../ReaderScreen/components/AudioPlayer/style";
import {
  useAudioTheme,
  useAudioThemedStyles,
} from "../../../ReaderScreen/components/AudioPlayer/useAudioTheme";

const CHEVRON_SIZE = 22;
const LEADER_STROKE = 2;
// A zero-length dash with round caps draws a dot the stroke's width across. The
// leader is drawn rather than given a dotted bottom border: a dotted border on
// one side alone draws solid on Android and not at all on iOS.
const LEADER_DASHES = "0 6";
const RADIO_SIZE = 20;
const RADIO_RING = 2;
const RADIO_DOT = 10;

const sevadarListStyles = (theme) => ({
  title: {
    fontFamily: theme.typography.fonts.balooPaaji,
    fontSize: theme.typography.sizes.lg,
    fontWeight: theme.typography.weights.semibold,
    color: theme.c.textBrand,
    marginBottom: theme.spacing.sm,
  },
  bani: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.c.border,
  },
  baniRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: theme.layout.touchTarget,
    paddingVertical: theme.spacing.sm,
    gap: theme.spacing.sm,
  },
  // The name and the Sevadar both wrap rather than push the row wider, for a
  // long translation or a large text size.
  baniName: {
    flexShrink: 1,
    fontSize: theme.typography.sizes.lg,
    color: theme.c.textPrimary,
  },
  leader: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: theme.spacing.md,
    height: LEADER_STROKE,
  },
  choice: {
    flexShrink: 1,
    textAlign: "right",
    fontFamily: theme.typography.fonts.balooPaaji,
    fontSize: theme.typography.sizes.sm,
    color: theme.c.textBrand,
  },
  noAudio: {
    color: theme.c.textSecondary,
  },
  reciters: {
    paddingBottom: theme.spacing.md,
    gap: theme.spacing.md,
  },
  reciter: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: theme.layout.touchTarget,
    paddingVertical: theme.spacing.sm,
    paddingHorizontal: theme.spacing.md_12,
    gap: theme.spacing.md_12,
    borderWidth: 1,
    borderRadius: theme.borderRadius.sm,
    borderColor: theme.c.border,
    backgroundColor: theme.c.surface,
  },
  reciterSelected: {
    borderColor: theme.c.textBrand,
    backgroundColor: theme.c.accentSubtle,
  },
  reciterName: {
    flex: 1,
    fontFamily: theme.typography.fonts.balooPaaji,
    fontSize: theme.typography.sizes.md,
    color: theme.c.textPrimary,
  },
  radio: {
    width: RADIO_SIZE,
    height: RADIO_SIZE,
    borderRadius: RADIO_SIZE / 2,
    borderWidth: RADIO_RING,
    borderColor: theme.c.textBrand,
    alignItems: "center",
    justifyContent: "center",
  },
  radioDot: {
    width: RADIO_DOT,
    height: RADIO_DOT,
    borderRadius: RADIO_DOT / 2,
    backgroundColor: theme.c.textBrand,
  },
});

/**
 * The Sevadar for every bani of the pothi, in one list: each bani's row names
 * the Sevadar chosen for it and opens to that bani's reciters, one choice
 * each — a radio, the name, and the player's download control — downloaded
 * ones first. One bani is open at a time, starting with the one playing. A
 * bani without a recording says so and does not open.
 */
const SevadarList = ({ entries, banis, initialOpenIndex = null, isOffline = false, onSelect }) => {
  const { theme } = useAudioTheme();
  const listStyles = useAudioThemedStyles(audioTrackDialogStyles);
  const styles = useAudioThemedStyles(sevadarListStyles);
  const downloadRegistry = useSelector((state) => state.downloadRegistry);
  const { theme: readerTheme } = useReaderTheme();
  const { scrollViewProps, Indicator } = useCustomScrollbar(readerTheme.scrollbar.thumb);
  const { titleFor, titleFontFamily } = useBaniTitle();
  const [openIndex, setOpenIndex] = useState(initialOpenIndex);
  const nameFont = { fontFamily: titleFontFamily ?? undefined };

  const downloadedFirst = (tracks) => {
    const { downloadedTracks, nonDownloadedTracks } = splitByDownloaded(tracks, downloadRegistry);
    return [...downloadedTracks, ...nonDownloadedTracks];
  };

  const renderReciter = (entryIndex, bani, track) => {
    const selected = track.id === entries[entryIndex].track?.id;
    // Offline, a recording not on the phone cannot play, so it cannot be chosen.
    const unavailable = isOffline && !isOfflineAvailable(track, downloadRegistry);
    return (
      <Pressable
        key={track.id}
        style={[
          styles.reciter,
          selected && styles.reciterSelected,
          unavailable && listStyles.trackItemDisabled,
        ]}
        onPress={() => onSelect(entryIndex, track)}
        disabled={unavailable}
        accessibilityRole="radio"
        accessibilityState={{ checked: selected, disabled: unavailable }}
        accessibilityLabel={track.displayName}
      >
        <View style={styles.radio}>{selected && <View style={styles.radioDot} />}</View>
        <CustomText style={styles.reciterName}>{track.displayName}</CustomText>
        <DownloadButton
          track={track}
          baniTitle={titleFor(bani)}
          baniNameUni={baniName(bani)}
          baniId={String(entries[entryIndex].baniId)}
        />
      </Pressable>
    );
  };

  return (
    <View style={listStyles.trackListWrapper}>
      <Animated.ScrollView
        // eslint-disable-next-line react/jsx-props-no-spreading
        {...scrollViewProps}
        style={listStyles.trackList}
        contentContainerStyle={listStyles.trackListContent}
        nestedScrollEnabled
      >
        <CustomText style={styles.title} accessibilityRole="header">
          {STRINGS.POTHI_SEVADAR_EACH_BANI}
        </CustomText>
        {entries.map((entry, index) => {
          const bani = banis[index];
          if (!bani) return null;
          const name = titleFor(bani);
          const hasAudio = Boolean(entry.track);
          const open = hasAudio && openIndex === index;
          const choice = hasAudio ? entry.track.displayName : STRINGS.POTHI_NO_AUDIO_AVAILABLE;
          const Chevron = open ? ChevronDownIcon : ChevronRight;
          return (
            // A bani can appear in a pothi more than once.
            // eslint-disable-next-line react/no-array-index-key
            <View key={`${entry.baniId}-${index}`} style={styles.bani}>
              <Pressable
                style={styles.baniRow}
                onPress={() => setOpenIndex(open ? null : index)}
                disabled={!hasAudio}
                accessibilityRole="button"
                accessibilityState={{ expanded: open, disabled: !hasAudio }}
                accessibilityLabel={`${name}, ${choice}`}
              >
                <CustomText style={[styles.baniName, nameFont]}>{name}</CustomText>
                <View style={styles.leader}>
                  <Svg width="100%" height={LEADER_STROKE}>
                    <Line
                      x1={LEADER_STROKE / 2}
                      y1={LEADER_STROKE / 2}
                      x2="100%"
                      y2={LEADER_STROKE / 2}
                      stroke={theme.c.border}
                      strokeWidth={LEADER_STROKE}
                      strokeDasharray={LEADER_DASHES}
                      strokeLinecap="round"
                    />
                  </Svg>
                </View>
                <CustomText style={[styles.choice, !hasAudio && styles.noAudio]}>
                  {choice}
                </CustomText>
                {hasAudio && <Chevron size={CHEVRON_SIZE} color={theme.c.textBrand} />}
              </Pressable>
              {open && (
                <View style={styles.reciters}>
                  {downloadedFirst(entry.tracks).map((track) => renderReciter(index, bani, track))}
                </View>
              )}
            </View>
          );
        })}
      </Animated.ScrollView>
      {Indicator}
    </View>
  );
};

const trackShape = PropTypes.shape({
  id: PropTypes.string,
  displayName: PropTypes.string,
});

SevadarList.propTypes = {
  entries: PropTypes.arrayOf(
    PropTypes.shape({
      baniId: PropTypes.number,
      tracks: PropTypes.arrayOf(trackShape),
      track: trackShape,
    })
  ).isRequired,
  banis: PropTypes.arrayOf(PropTypes.shape({ id: PropTypes.number })).isRequired,
  /** The bani open when the list opens: the one playing, or the one Play would start. */
  initialOpenIndex: PropTypes.number,
  isOffline: PropTypes.bool,
  /** Called with the entry index and the reciter picked for it. */
  onSelect: PropTypes.func.isRequired,
};

export default SevadarList;
