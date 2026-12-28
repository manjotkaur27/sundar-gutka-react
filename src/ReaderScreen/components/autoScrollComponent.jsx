import React, { useState, useEffect, useCallback } from "react";
import { View, Pressable } from "react-native";
import { useDispatch, useSelector } from "react-redux";
import { Slider } from "@miblanchard/react-native-slider";
import { useIsFocused } from "@react-navigation/native";
import { Icon } from "@rneui/themed";
import { withAlpha } from "@theme/colorUtils";
import PropTypes from "prop-types";
import {
  useTheme,
  useThemedStyles,
  constant,
  actions,
  trackReaderEvent,
  logError,
  CustomText,
  STRINGS,
} from "@common";

const MIN_SPEED = 1;
const MAX_SPEED = 100;
const SPEED_PRESETS = [20, 40, 70, 90, 100];

const clampSpeed = (value) => {
  const num = Number(value);
  if (!Number.isFinite(num)) return constant.DEFAULT_SPEED;
  return Math.min(MAX_SPEED, Math.max(MIN_SPEED, Math.round(num)));
};

// The play button and the preset pills are drawn smaller than a tap target and
// reach it through hitSlop: `space.xxl` (32) plus `space.sm` (8) either side is
// 48, `layout.touchTarget`. The presets' slop above lands in the gap between
// the two rows, so it never takes a touch meant for the slider.
const createStyles = (theme) => ({
  outerContainer: {
    width: "100%",
    maxWidth: 500,
    borderRadius: theme.radii.lg,
    paddingHorizontal: theme.space.md,
    paddingVertical: theme.space.sm,
    ...theme.elevation.raised,
  },
  mainRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.space.sm,
  },
  playPauseButton: {
    width: theme.space.xxl,
    height: theme.space.xxl,
    borderRadius: theme.radii.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  sliderWrapper: {
    flex: 1,
    justifyContent: "center",
  },
  sliderTrack: {
    height: 3,
    borderRadius: 1.5,
  },
  sliderThumb: {
    width: 14,
    height: 14,
    borderRadius: 7,
    // No shadow, and the fill comes from the theme at the call site.
    //
    // The dot and the filled track are the SAME white (`c.onPrimary`), but a
    // black shadow under a 12pt dot darkened its edges enough that it read as a
    // duller grey than the track it sits on. There is nothing for it to lift off
    // either — the bar behind it is one solid fill.
  },
  currentValueText: {
    fontSize: theme.typography.sizes.lg,
    fontWeight: "700",
    minWidth: theme.space.xl,
    textAlign: "center",
  },
  presetsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.space.sm,
    marginTop: theme.space.sm,
  },
  presetPill: {
    flex: 1,
    minHeight: theme.space.xxl,
    paddingVertical: theme.space.xs,
    borderRadius: theme.radii.md,
    alignItems: "center",
    justifyContent: "center",
  },
  presetText: {
    fontSize: theme.typography.sizes.md,
    fontWeight: "700",
  },
});

const AutoScrollComponent = ({
  shabadID,
  webViewRef,
  webViewLoadTick = 0,
  onActivity = undefined,
}) => {
  const { theme } = useTheme();
  const localStyles = useThemedStyles(createStyles);
  const isFocused = useIsFocused();
  const [isPaused, togglePaused] = useState(true);
  const isAutoScroll = useSelector((state) => state.isAutoScroll);
  // One speed for every bani. It used to be kept per bani, so 67% chosen in
  // Jaap Sahib meant nothing in Japji Sahib and each bani opened at the
  // default again. Persisted, so it also survives switching auto-scroll off
  // and on.
  const autoScrollSpeed = useSelector((state) => state.autoScrollSpeed);
  // The per-bani map it replaced, read only to carry an existing install's
  // choice forward: this bani's own value if it had one, else whatever was
  // last chosen anywhere. Nothing writes it any more.
  const legacySpeeds = useSelector((state) => state.autoScrollSpeedObj) ?? {};
  const savedSpeed = clampSpeed(
    autoScrollSpeed ??
      legacySpeeds[shabadID] ??
      Object.values(legacySpeeds).pop() ??
      constant.DEFAULT_SPEED
  );

  const [sliderValue, setSliderValue] = useState(savedSpeed);
  // True while the thumb is being dragged. The presets light up only once it
  // settles: matched against the live value, each one the thumb passed over lit
  // and went out again, and dragging to and fro made the row flicker.
  const [isSliding, setIsSliding] = useState(false);
  const dispatch = useDispatch();

  // Send a stop signal to the WebView to halt auto-scroll
  const sendStopSignal = useCallback(() => {
    if (webViewRef?.current?.postMessage) {
      try {
        webViewRef.current.postMessage(JSON.stringify({ autoScroll: 0 }));
      } catch (error) {
        logError("Error sending auto-scroll stop:", error);
      }
    }
  }, [webViewRef]);

  // Send auto-scroll state to WebView — pauses when screen loses focus, resumes on return.
  // webViewLoadTick is included so we re-send after a WebView remount (e.g. paragraph
  // mode/larivaar toggled in Settings): on iOS postMessages sent before the fresh
  // WKWebView is ready get dropped, so without this the scroll silently stalls.
  useEffect(() => {
    // If screen not focused, manually paused, or auto-scroll disabled, send stop signal
    const shouldScroll = isFocused && !isPaused && isAutoScroll;
    const speed = shouldScroll ? sliderValue : 0;
    const autoScrollObj = { autoScroll: speed };

    if (webViewRef?.current?.postMessage) {
      try {
        webViewRef.current.postMessage(JSON.stringify(autoScrollObj));
      } catch (error) {
        logError("Error sending auto-scroll message:", error);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPaused, sliderValue, isFocused, isAutoScroll, webViewLoadTick]);

  // Send stop signal on unmount so the WebView doesn't keep scrolling
  // after the component is removed (e.g. when user switches to Audio mode)
  useEffect(() => {
    return () => {
      sendStopSignal();
    };
  }, [sendStopSignal]);

  const handleSlidingComplete = useCallback(
    (valueArr) => {
      const val = clampSpeed(valueArr[0]);
      setIsSliding(false);
      dispatch(actions.setAutoScrollSpeed(val));
      trackReaderEvent("autoScrollSpeed", val);
      onActivity?.();
    },
    [dispatch, onActivity]
  );

  const handlePause = useCallback(() => {
    togglePaused(true);
    onActivity?.();
  }, [onActivity]);

  const handlePlay = useCallback(() => {
    togglePaused(false);
    onActivity?.();
  }, [onActivity]);

  const handleSelectPreset = useCallback(
    (preset) => {
      const val = clampSpeed(preset);
      setSliderValue(val);
      dispatch(actions.setAutoScrollSpeed(val));
      trackReaderEvent("autoScrollSpeed", val);
      onActivity?.();
    },
    [dispatch, onActivity]
  );

  const barBg = theme.c.primary;
  const textColor = theme.c.onPrimary;
  const presetSlop = { top: theme.space.sm, bottom: theme.space.sm };

  return (
    // Fully opaque: the panel floats over the bani, and at any translucency the
    // lines scrolling beneath showed through behind the slider and presets.
    <View style={[localStyles.outerContainer, { backgroundColor: barBg }]}>
      <View style={localStyles.mainRow}>
        <CustomText style={[localStyles.currentValueText, { color: textColor }]}>
          {sliderValue}
        </CustomText>

        {/* Slider */}
        <View style={localStyles.sliderWrapper}>
          <Slider
            value={sliderValue}
            minimumValue={MIN_SPEED}
            maximumValue={MAX_SPEED}
            step={1}
            onValueChange={(val) => {
              setSliderValue(clampSpeed(val[0]));
              onActivity?.();
            }}
            onSlidingStart={() => setIsSliding(true)}
            onSlidingComplete={handleSlidingComplete}
            thumbStyle={localStyles.sliderThumb}
            // The library's own prop, NOT a backgroundColor in `thumbStyle`.
            // It renders the thumb as { backgroundColor: thumbTintColor, ...thumbStyle },
            // so an ARRAY passed as thumbStyle spreads to { 0: ..., 1: ... } and the
            // colour inside it is silently dropped — leaving the default #343434,
            // which is why the dot stayed blackish grey.
            thumbTintColor={textColor}
            trackStyle={localStyles.sliderTrack}
            minimumTrackTintColor={textColor}
            maximumTrackTintColor={withAlpha(theme.c.onPrimary, 0.3)}
          />
        </View>

        {/* Play/Pause */}
        <Pressable
          onPress={isPaused ? handlePlay : handlePause}
          hitSlop={theme.layout.hitSlop}
          // Solid, the panel's colours reversed: the one control that starts and
          // stops the scroll has to stand out from the speed pills around it.
          style={[localStyles.playPauseButton, { backgroundColor: textColor }]}
          accessibilityLabel={isPaused ? STRINGS.AUTO_SCROLL_PLAY : STRINGS.AUTO_SCROLL_PAUSE}
        >
          <Icon name={isPaused ? "play-arrow" : "pause"} color={barBg} size={24} />
        </Pressable>
      </View>

      {/* Quick Presets */}
      <View style={localStyles.presetsRow}>
        {SPEED_PRESETS.map((preset) => {
          const isActive = !isSliding && sliderValue === preset;
          return (
            <Pressable
              key={preset}
              onPress={() => handleSelectPreset(preset)}
              hitSlop={presetSlop}
              style={[
                localStyles.presetPill,
                {
                  backgroundColor: isActive ? textColor : withAlpha(theme.c.onPrimary, 0.22),
                },
              ]}
              accessibilityRole="button"
              accessibilityState={{ selected: isActive }}
              accessibilityLabel={STRINGS.formatString(STRINGS.AUTO_SCROLL_SPEED_PRESET, {
                speed: preset,
              })}
            >
              <CustomText style={[localStyles.presetText, { color: isActive ? barBg : textColor }]}>
                {preset}
              </CustomText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

AutoScrollComponent.propTypes = {
  /** Only used to look up this bani's speed in the old per-bani map. */
  shabadID: PropTypes.number.isRequired,
  webViewRef: PropTypes.shape({
    current: PropTypes.shape({
      postMessage: PropTypes.func,
    }),
  }).isRequired,
  webViewLoadTick: PropTypes.number,
  onActivity: PropTypes.func,
};

export default React.memo(AutoScrollComponent);
