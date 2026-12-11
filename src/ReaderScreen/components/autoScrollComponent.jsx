import React, { useState, useEffect, useCallback } from "react";
import { View, Pressable, StyleSheet } from "react-native";
import { useDispatch, useSelector } from "react-redux";
import { Slider } from "@miblanchard/react-native-slider";
import { useIsFocused } from "@react-navigation/native";
import { Icon } from "@rneui/themed";
import { withAlpha } from "@theme/colorUtils";
import PropTypes from "prop-types";
import {
  useTheme,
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

const localStyles = StyleSheet.create({
  outerContainer: {
    width: "100%",
    maxWidth: 500,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 8,
  },
  mainRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  playPauseButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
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
  },
  currentValueText: {
    fontSize: 15,
    fontWeight: "600",
    minWidth: 28,
    textAlign: "center",
  },
  presetsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
    marginTop: 6,
  },
  presetPill: {
    flex: 1,
    paddingVertical: 4,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  presetText: {
    fontSize: 12,
    fontWeight: "600",
  },
});

const AutoScrollComponent = ({
  shabadID,
  webViewRef,
  webViewLoadTick = 0,
  onActivity = undefined,
}) => {
  const { theme } = useTheme();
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

  return (
    <View
      style={[
        localStyles.outerContainer,
        { backgroundColor: withAlpha(barBg, 0.94), shadowColor: theme.c.shadow },
      ]}
    >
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
            onSlidingComplete={handleSlidingComplete}
            thumbStyle={localStyles.sliderThumb}
            thumbTintColor={textColor}
            trackStyle={localStyles.sliderTrack}
            minimumTrackTintColor={textColor}
            maximumTrackTintColor={withAlpha(theme.c.onPrimary, 0.3)}
          />
        </View>

        {/* Play/Pause */}
        <Pressable
          onPress={isPaused ? handlePlay : handlePause}
          hitSlop={8}
          style={[
            localStyles.playPauseButton,
            { backgroundColor: withAlpha(theme.c.onPrimary, 0.16) },
          ]}
          accessibilityLabel={isPaused ? STRINGS.AUTO_SCROLL_PLAY : STRINGS.AUTO_SCROLL_PAUSE}
        >
          <Icon name={isPaused ? "play-arrow" : "pause"} color={textColor} size={20} />
        </Pressable>
      </View>

      {/* Quick Presets */}
      <View style={localStyles.presetsRow}>
        {SPEED_PRESETS.map((preset) => {
          const isActive = sliderValue === preset;
          return (
            <Pressable
              key={preset}
              onPress={() => handleSelectPreset(preset)}
              style={[
                localStyles.presetPill,
                {
                  backgroundColor: isActive ? textColor : withAlpha(theme.c.onPrimary, 0.14),
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel={`${preset}`}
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
