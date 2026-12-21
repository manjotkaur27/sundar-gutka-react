import React, { useCallback, useMemo, useState } from "react";
import { Animated, Platform, Pressable, View } from "react-native";
import { useDispatch } from "react-redux";
import { Slider } from "@miblanchard/react-native-slider";
import { BlurView } from "@react-native-community/blur";
import PropTypes from "prop-types";
import { setDefaultAudio } from "@common/actions";
import { Spinner } from "@common/components/ui";
import { useNetwork } from "@common/context";
import useBaniTitle from "@common/hooks/useBaniTitle";
import {
  ChevronDownIcon,
  CloseIcon,
  ExpandCollapseIcon,
  MusicNoteIcon,
  PauseIcon,
  PersonOutlineIcon,
  PlayIcon,
  SettingsIcon,
  SkipTenIcon,
} from "@common/icons";
import { CustomText, STRINGS } from "@common";
import ActionComponents from "../../../ReaderScreen/components/AudioPlayer/components/ActionComponent";
import AudioSettingsModal from "../../../ReaderScreen/components/AudioPlayer/components/AudioSettingsModal";
import DownloadButton from "../../../ReaderScreen/components/AudioPlayer/components/DownloadButton";
import errorFallbackStyles from "../../../ReaderScreen/components/AudioPlayer/components/ErrorFallback/styles";
import MinimizePlayer from "../../../ReaderScreen/components/AudioPlayer/components/MinimizePlayer";
import useAnimation from "../../../ReaderScreen/components/AudioPlayer/hooks/useAnimation";
import { audioControlBarStyles } from "../../../ReaderScreen/components/AudioPlayer/style";
import {
  useAudioTheme,
  useAudioThemedStyles,
} from "../../../ReaderScreen/components/AudioPlayer/useAudioTheme";
import formatClock from "../../../ReaderScreen/components/AudioPlayer/utils/formatClock";
import { audioRunFrom, runTimeline } from "../../audio/pothiPlaylist";
import QueueList from "./QueueList";
import SevadarList from "./SevadarList";

const SEEK_STEP_SEC = 10;
// The player's glyphs are the single-bani player's sizes.
const ICON_SIZE = 30;
const MINIMISE_ICON_SIZE = 26;
// The bani player's transport sizes, so the two players' controls match.
const SKIP_ICON_SIZE = 28;
const PLAY_ICON_SIZE = 40;
// Grows each glyph's touch area to the 44pt minimum without moving the layout.
const ICON_HIT_SLOP = 8;
// The gap cut into the progress bar where one bani hands over to the next.
const BOUNDARY_WIDTH = 2;

const pillsWrap = { flexWrap: "wrap" };
// In the pothi's column the player shares the height with the page. The page
// gives way first, as it does under the bani player; if the player still does
// not fit, the panel shrinks and scrolls rather than push the tabs off screen.
const shrinks = { flexShrink: 1 };
// A pill's label is sized at 100% of the pill, so the pill must be stretched to
// a definite height, as the bar's fixed height does for it in the bani player.
// Each pill sits in a row of that height, which stretches it the same way.
const pillSlotBase = { flexDirection: "row", flexShrink: 1, minWidth: 0 };

/**
 * The pothi's player. It is the single-bani player's layout and parts — the
 * Audios / Options pills, the minimise and close controls, the reciter list,
 * the settings panel, the play button, slider and clock, and the floating
 * pill — so the two read as one player and follow the reading theme the same
 * way. What a pothi adds:
 *   - Audios lists the pothi's banis; a row plays that bani.
 *   - A Sevadars pill sets the reciter for each bani of the pothi.
 *   - Ten seconds back and forward beside Play.
 *   - The track row names the bani as well as its Sevadar.
 *   - A bani with no recording stops the audio in place: the row names it, says
 *     to read it, and links to request audio for it, and Play carries on with
 *     the next bani that has audio. The player stays the player throughout.
 */
const PothiPlayer = ({
  entries,
  banis,
  downloads,
  title = "",
  player,
  stoppedAt = null,
  onRequestAudio,
  onClose,
  setRate,
}) => {
  const dispatch = useDispatch();
  const { theme } = useAudioTheme();
  const styles = useAudioThemedStyles(audioControlBarStyles);
  const linkStyles = useAudioThemedStyles(errorFallbackStyles);
  const { isOffline } = useNetwork();
  const { titleFor, titleFontFamily } = useBaniTitle();
  const [panel, setPanel] = useState(null);
  const [isMinimized, setIsMinimized] = useState(false);
  // The bani player's panel height and open/close animation.
  const { modalHeight, modalOpacity } = useAnimation(
    panel === "options",
    panel === "audios" || panel === "sevadars",
    isMinimized
  );

  // The bani the controls are about: the one playing, or the one Play would
  // start — after a stop, the first with audio past it.
  const focusIndex = useMemo(() => {
    if (player.currentEntryIndex != null) return player.currentEntryIndex;
    const from = stoppedAt != null ? stoppedAt + 1 : 0;
    return audioRunFrom(entries, from)[0] ?? audioRunFrom(entries, 0)[0] ?? null;
  }, [player.currentEntryIndex, entries, stoppedAt]);
  const focus = focusIndex != null ? entries[focusIndex] : null;
  const focusBani = focusIndex != null ? banis[focusIndex] : null;
  const track = focus?.track ?? null;
  // Stopped at a bani with no recording, until the next run starts.
  const stoppedBani =
    stoppedAt != null && !player.isActive && banis[stoppedAt] ? banis[stoppedAt] : null;
  const shownBani = stoppedBani ?? focusBani;

  // The clock, slider and marks cover the whole run, as video chapters do: the
  // queued run while there is one, else the run Play would start, so the bar
  // shows its length before it plays.
  const timeline = useMemo(
    () =>
      player.isActive
        ? player.timeline
        : runTimeline(entries, focusIndex != null ? audioRunFrom(entries, focusIndex) : []),
    [player.isActive, player.timeline, entries, focusIndex]
  );
  const position = player.isActive ? Number(player.position) || 0 : 0;
  const duration = timeline.total;
  const boundaries = useMemo(() => timeline.parts.slice(1).map((part) => part.start), [timeline]);
  const elapsedLabel = formatClock(position);
  const durationLabel = formatClock(duration);
  const accent = player.isActive ? theme.c.textBrand : theme.c.border;
  const { height: barHeight, padding: barPadding } = styles.topControlBar;
  const barGrows = useMemo(() => ({ height: undefined, minHeight: barHeight }), [barHeight]);
  const pillSlot = useMemo(
    () => [pillSlotBase, { height: barHeight - 2 * barPadding }],
    [barHeight, barPadding]
  );
  // The slider places a mark where it would place the thumb's left edge, so the
  // mark is the thumb's size with the gap down its middle, centred on the point.
  const { width: thumbWidth, height: thumbHeight } = styles.sliderThumb;
  const renderBoundary = useCallback(
    () => (
      <View style={{ width: thumbWidth, height: thumbHeight, alignItems: "center" }}>
        <View style={{ width: BOUNDARY_WIDTH, flex: 1, backgroundColor: theme.c.surface }} />
      </View>
    ),
    [thumbWidth, thumbHeight, theme.c.surface]
  );

  // ActionComponents hands its toggle an updater, as it would a useState setter.
  const toggleFor = useCallback(
    (key) => (update) => setPanel((open) => (update(open === key) ? key : null)),
    []
  );

  // The panel stays open, so a Sevadar can be set for several banis in turn.
  const selectSevadar = useCallback(
    (entryIndex, choice) => {
      const entry = entries[entryIndex];
      if (!entry) return;
      // The local path is this device's; the choice itself is the catalogue's.
      const { localPath, ...rest } = choice;
      dispatch(setDefaultAudio(rest, entry.baniId));
    },
    [dispatch, entries]
  );

  if (isMinimized) {
    return (
      <View style={styles.container} pointerEvents="box-none">
        <MinimizePlayer
          setMinimized={(minimized) => setIsMinimized(minimized)}
          handlePlayPause={player.toggle}
          isPlaying={player.isPlaying}
          progress={elapsedLabel}
          duration={durationLabel}
          displayName={track?.displayName || ""}
        />
      </View>
    );
  }

  const actionComponents = [
    { key: "audios", Icon: MusicNoteIcon, text: STRINGS.MUSIC },
    { key: "sevadars", Icon: PersonOutlineIcon, text: STRINGS.POTHI_SEVADARS },
    { key: "options", Icon: SettingsIcon, text: STRINGS.OPTIONS },
  ];
  const hasLyrics = entries.some((e) => Boolean(e.track?.lyricsUrl));

  const controlIcon = ({ label, onPress, Icon, size = ICON_SIZE }) => (
    <Pressable
      onPress={onPress}
      hitSlop={ICON_HIT_SLOP}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Icon size={size} color={theme.c.textBrand} />
    </Pressable>
  );

  const panelBody = () => {
    if (panel === "options") {
      return <AudioSettingsModal isLyricsAvailable={hasLyrics} setRate={setRate} />;
    }
    if (panel === "sevadars") {
      return (
        <View style={styles.moreTracksModalContainer}>
          <SevadarList
            entries={entries}
            banis={banis}
            initialOpenIndex={focusIndex}
            isOffline={isOffline}
            onSelect={selectSevadar}
          />
        </View>
      );
    }
    if (panel === "audios") {
      return (
        <View style={styles.moreTracksModalContainer}>
          <QueueList
            entries={entries}
            banis={banis}
            currentIndex={player.currentEntryIndex}
            onPlay={(index) => {
              setPanel(null);
              player.playEntry(index);
            }}
          />
        </View>
      );
    }
    return null;
  };

  return (
    <View style={[styles.container, shrinks]}>
      <View style={[styles.mainContainer, shrinks]}>
        {Platform.OS === "ios" && (
          <BlurView
            style={styles.blurOverlay}
            blurType={theme.chrome.blurType}
            blurAmount={5}
            reducedTransparencyFallbackColor={theme.c.surface}
          />
        )}
        {/* The bani player's bar holds two pills at a fixed height; with a third,
            the pills wrap to a second line at a large text size instead of
            cutting their labels short. */}
        <View style={[styles.topControlBar, barGrows]}>
          <View style={[styles.leftControls, pillsWrap]}>
            {actionComponents.map((item) => (
              <View key={item.key} style={pillSlot}>
                <ActionComponents
                  selector={panel === item.key}
                  toggle={toggleFor(item.key)}
                  Icon={item.Icon}
                  text={item.text}
                />
              </View>
            ))}
          </View>
          <View style={styles.rightControls}>
            {panel ? (
              controlIcon({
                label: STRINGS.CLOSE,
                onPress: () => setPanel(null),
                Icon: ChevronDownIcon,
              })
            ) : (
              <>
                {controlIcon({
                  label: STRINGS.POTHI_MINIMISE_PLAYER,
                  onPress: () => setIsMinimized(true),
                  Icon: ExpandCollapseIcon,
                  size: MINIMISE_ICON_SIZE,
                })}
                {controlIcon({ label: STRINGS.CLOSE, onPress: onClose, Icon: CloseIcon })}
              </>
            )}
          </View>
        </View>

        <View style={styles.separator} />
        <Animated.View
          style={[
            styles.modalAnimation,
            shrinks,
            { maxHeight: modalHeight, opacity: modalOpacity },
          ]}
        >
          {panelBody()}
        </Animated.View>
        {panel && <View style={styles.separator} />}

        <View style={styles.mainSection}>
          <View style={styles.trackInfo}>
            <View style={styles.trackInfoName}>
              {shownBani && (
                <CustomText
                  style={[styles.trackName, { fontFamily: titleFontFamily ?? undefined }]}
                >
                  {titleFor(shownBani)}
                </CustomText>
              )}
              {(stoppedBani || !track) && (
                <CustomText style={[styles.trackInfoText, styles.timestampWithColor]}>
                  {STRINGS.POTHI_NO_AUDIO_READ_YOURSELF}
                </CustomText>
              )}
              {stoppedBani && (
                <Pressable
                  onPress={onRequestAudio}
                  accessibilityRole="link"
                  hitSlop={ICON_HIT_SLOP}
                >
                  {/* The bani player's request link, at the size of this row. */}
                  <CustomText
                    style={[
                      styles.trackInfoText,
                      { color: theme.c.link, textDecorationLine: "underline" },
                    ]}
                  >
                    {STRINGS.REQUEST_AUDIO_FOR_THIS_PAATH}
                    <CustomText style={linkStyles.joinMailingListArrow}>{"\u00A0→"}</CustomText>
                  </CustomText>
                </Pressable>
              )}
              {!stoppedBani && track && (
                <CustomText style={[styles.trackInfoText, styles.timestampWithColor]}>
                  {`${track.displayName} · ${STRINGS.formatString(STRINGS.POTHI_BANI_OF, {
                    current: focusIndex + 1,
                    total: entries.length,
                  })}`}
                </CustomText>
              )}
            </View>
            <View style={styles.trackMeta}>
              {!stoppedBani && track && (
                // Downloads the whole pothi's audio, not only this bani's.
                <DownloadButton items={downloads} title={title} />
              )}
              {!stoppedBani && (
                <CustomText style={[styles.timestamp, styles.timestampWithColor]}>
                  {`${elapsedLabel} / ${durationLabel}`}
                </CustomText>
              )}
            </View>
          </View>

          <View style={styles.progressBar}>
            <Slider
              value={position}
              minimumValue={0}
              maximumValue={duration > 0 ? duration : 1}
              onSlidingComplete={(value) => player.seekTo(Array.isArray(value) ? value[0] : value)}
              minimumTrackTintColor={accent}
              maximumTrackTintColor={theme.c.surfaceSelected}
              disabled={!player.isActive}
              trackStyle={styles.sliderTrack}
              thumbTintColor={accent}
              thumbStyle={styles.sliderThumb}
              trackMarks={boundaries}
              // The slider draws a mark at 0 for an empty list, so a run of one
              // bani renders none at all.
              renderTrackMarkComponent={boundaries.length > 0 ? renderBoundary : undefined}
            />
          </View>

          {/* The bani player's transport: its own row under the slider, so the
              slider keeps the full width at the largest display size. */}
          <View style={styles.playbackControls}>
            <Pressable
              style={styles.transportButton}
              onPress={() => player.seekBy(-SEEK_STEP_SEC)}
              disabled={!player.isActive}
              accessibilityRole="button"
              accessibilityLabel={STRINGS.SKIP_BACK_10}
              accessibilityState={{ disabled: !player.isActive }}
            >
              <SkipTenIcon
                direction="back"
                size={SKIP_ICON_SIZE}
                color={player.isActive ? theme.c.textBrand : theme.c.border}
              />
            </Pressable>
            <Pressable
              style={styles.transportButton}
              onPress={player.toggle}
              disabled={!track || player.isBuffering}
              accessibilityRole="button"
              accessibilityLabel={player.isPlaying ? STRINGS.PAUSE : STRINGS.PLAY}
            >
              {/* eslint-disable-next-line no-nested-ternary -- loading / pause / play icon states */}
              {player.isBuffering ? (
                <Spinner
                  size="small"
                  color={theme.c.textBrand}
                  style={styles.playButtonLoadingSpinner}
                />
              ) : player.isPlaying ? (
                <PauseIcon size={PLAY_ICON_SIZE} color={theme.c.textBrand} />
              ) : (
                <PlayIcon size={PLAY_ICON_SIZE} color={theme.c.textBrand} />
              )}
            </Pressable>
            <Pressable
              style={styles.transportButton}
              onPress={() => player.seekBy(SEEK_STEP_SEC)}
              disabled={!player.isActive}
              accessibilityRole="button"
              accessibilityLabel={STRINGS.SKIP_FORWARD_10}
              accessibilityState={{ disabled: !player.isActive }}
            >
              <SkipTenIcon
                direction="forward"
                size={SKIP_ICON_SIZE}
                color={player.isActive ? theme.c.textBrand : theme.c.border}
              />
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
};

const trackShape = PropTypes.shape({
  id: PropTypes.oneOfType([PropTypes.string, PropTypes.number]),
  displayName: PropTypes.string,
  trackLengthSec: PropTypes.number,
});

PothiPlayer.propTypes = {
  entries: PropTypes.arrayOf(
    PropTypes.shape({
      baniId: PropTypes.number,
      tracks: PropTypes.arrayOf(trackShape),
      track: trackShape,
    })
  ).isRequired,
  banis: PropTypes.arrayOf(PropTypes.shape({ id: PropTypes.number })).isRequired,
  /** The pothi's recordings for its download button (usePothiDownloads). */
  downloads: PropTypes.arrayOf(PropTypes.shape({ trackKey: PropTypes.string })).isRequired,
  /** The pothi's name, for the download dialogs. */
  title: PropTypes.string,
  player: PropTypes.shape({
    currentEntryIndex: PropTypes.number,
    isActive: PropTypes.bool,
    isPlaying: PropTypes.bool,
    isBuffering: PropTypes.bool,
    timeline: PropTypes.shape({
      parts: PropTypes.arrayOf(
        PropTypes.shape({
          index: PropTypes.number,
          start: PropTypes.number,
          length: PropTypes.number,
        })
      ),
      total: PropTypes.number,
    }),
    /** Seconds into the run, on its combined clock. */
    position: PropTypes.number,
    toggle: PropTypes.func,
    playEntry: PropTypes.func,
    seekTo: PropTypes.func,
    seekBy: PropTypes.func,
  }).isRequired,
  /** The bani without audio the last run stopped at; Play carries on after it. */
  stoppedAt: PropTypes.number,
  onRequestAudio: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
  setRate: PropTypes.func.isRequired,
};

export default PothiPlayer;
