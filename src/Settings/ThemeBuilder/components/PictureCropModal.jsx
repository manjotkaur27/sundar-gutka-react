import React, { useEffect, useState } from "react";
import { ScrollView, useWindowDimensions, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  centredPlacement,
  DEFAULT_PLACEMENT,
  draggedPlacement,
  MAX_PICTURE_ZOOM,
  orientationOf,
  pictureFrame,
  sanitizePictureLayout,
  sanitizePlacement,
  zoomedPlacement,
} from "@theme/reader/pictureLayout";
import { pictureLayoutShape, placementShape } from "@theme/reader/propTypes";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { STRINGS } from "@common";
import { Button, Text } from "../../../common/components/ui";
import Overlay from "../../../common/components/ui/Overlay";
import ChoiceChips from "./ChoiceChips";
import ThemeSlider from "./ThemeSlider";

// How far one accessibility action moves the picture: a tenth of the frame.
const NUDGE = 0.1;
// How much one accessibility action zooms.
const ZOOM_STEP = 1.25;
// The frame keeps at least this much height when the text size makes the
// controls below it tall; they scroll instead.
const MIN_FRAME_AREA = 160;
// The most of the screen the controls take: below the frame on a tall
// screen, beside it on a wide one. They scroll within it.
const CONTROLS_SHARE = 0.45;

/**
 * The picture in a frame shaped like the screen, moved by dragging, zoomed by
 * pinching, and centred on a spot by tapping it — the crop every app offers
 * for a profile picture. The gesture runs on the UI thread (Reanimated), so
 * the picture follows the finger on a slow phone too; the placement is handed
 * back when the gesture ends.
 *
 * A screen reader cannot drag or pinch, so the frame offers the same moves as
 * actions ("Move picture left", "Zoom in"…), and the Zoom slider below it does
 * the pinch's work with one finger.
 */
const CropFrame = ({ image, ground, width, height, placement, label, onChange }) => {
  const { c, radii } = useTokens();
  const live = useSharedValue(placement);
  const start = useSharedValue(placement);
  const startZoom = useSharedValue(placement.zoom);
  const box = useSharedValue({ width, height });
  const size = useSharedValue(null);
  const [natural, setNatural] = useState(null);

  // A change from outside the frame — the slider, the chips, Reset, the other
  // orientation — moves the picture too.
  useEffect(() => {
    live.value = placement;
  }, [placement, live]);
  useEffect(() => {
    box.value = { width, height };
  }, [width, height, box]);

  const pan = Gesture.Pan()
    .onStart(() => {
      start.value = live.value;
    })
    .onUpdate((e) => {
      const from = { ...start.value, zoom: live.value.zoom };
      live.value = draggedPlacement(box.value, size.value, from, e.translationX, e.translationY);
    })
    .onEnd(() => {
      runOnJS(onChange)(live.value);
    });
  const pinch = Gesture.Pinch()
    .onStart(() => {
      startZoom.value = live.value.zoom;
    })
    .onUpdate((e) => {
      live.value = zoomedPlacement({ ...live.value, zoom: startZoom.value }, e.scale);
    })
    .onEnd(() => {
      runOnJS(onChange)(live.value);
    });
  const tap = Gesture.Tap().onEnd((e, success) => {
    if (!success) return;
    live.value = centredPlacement(box.value, size.value, live.value, e.x, e.y);
    runOnJS(onChange)(live.value);
  });
  const gesture = Gesture.Race(tap, Gesture.Simultaneous(pan, pinch));

  // Until the picture's size is known it is laid over the whole frame, unseen.
  // It must have a size of its own to load at all: Android resizes a picture
  // from the phone to its view, and waits for the view to have a size first
  // (ReactImageView.maybeUpdateView) — at 0×0 it would never load, and its
  // size would never arrive.
  const pictureStyle = useAnimatedStyle(() => {
    const frame = pictureFrame(box.value, size.value, live.value);
    return frame
      ? { opacity: 1, ...frame }
      : {
          opacity: 0,
          left: 0,
          top: 0,
          width: box.value.width,
          height: box.value.height,
        };
  });

  const box0 = { width, height };
  const actions = [
    {
      name: "moveLeft",
      label: STRINGS.picture_move_left,
      move: [-width * NUDGE, 0],
    },
    {
      name: "moveRight",
      label: STRINGS.picture_move_right,
      move: [width * NUDGE, 0],
    },
    {
      name: "moveUp",
      label: STRINGS.picture_move_up,
      move: [0, -height * NUDGE],
    },
    {
      name: "moveDown",
      label: STRINGS.picture_move_down,
      move: [0, height * NUDGE],
    },
    ...(placement.fit === "fill"
      ? [
          { name: "zoomIn", label: STRINGS.picture_zoom_in, zoom: ZOOM_STEP },
          {
            name: "zoomOut",
            label: STRINGS.picture_zoom_out,
            zoom: 1 / ZOOM_STEP,
          },
        ]
      : []),
  ];
  const onAction = ({ nativeEvent }) => {
    const action = actions.find((a) => a.name === nativeEvent.actionName);
    if (!action) return;
    onChange(
      action.zoom
        ? zoomedPlacement(placement, action.zoom)
        : draggedPlacement(box0, natural, placement, ...action.move)
    );
  };

  return (
    <GestureDetector gesture={gesture}>
      <View
        accessible
        accessibilityLabel={label}
        accessibilityHint={STRINGS.adjust_picture_hint}
        accessibilityActions={actions.map(({ name, label: actionLabel }) => ({
          name,
          label: actionLabel,
        }))}
        onAccessibilityAction={onAction}
        testID="picture-crop-frame"
        style={{
          width,
          height,
          overflow: "hidden",
          borderRadius: radii.sm,
          borderWidth: 1,
          borderColor: c.borderStrong,
          backgroundColor: ground,
        }}
      >
        <Animated.Image
          source={{ uri: image }}
          onLoad={({ nativeEvent }) => {
            const { width: w, height: h } = nativeEvent?.source || {};
            if (!(w > 0 && h > 0)) return;
            size.value = { width: w, height: h };
            setNatural({ width: w, height: h });
          }}
          resizeMode="stretch"
          style={[{ position: "absolute" }, pictureStyle]}
          accessibilityIgnoresInvertColors
          testID="picture-crop-image"
        />
      </View>
    </GestureDetector>
  );
};

CropFrame.propTypes = {
  image: PropTypes.string.isRequired,
  ground: PropTypes.string.isRequired,
  width: PropTypes.number.isRequired,
  height: PropTypes.number.isRequired,
  placement: placementShape.isRequired,
  label: PropTypes.string.isRequired,
  onChange: PropTypes.func.isRequired,
};

// The frame's size: the screen's own shape in the chosen orientation, as large
// as the space allows.
const frameSize = (area, window, orientation) => {
  if (!area) return null;
  const long = Math.max(window.width, window.height);
  const short = Math.min(window.width, window.height);
  const tall = orientation === "portrait";
  const ratio = tall ? short / long : long / short; // width ÷ height
  const width = Math.min(area.width, area.height * ratio);
  return { width: Math.floor(width), height: Math.floor(width / ratio) };
};

/**
 * Crop a theme's picture, as a profile picture is cropped: a frame shaped like
 * the screen, the picture dragged and pinched inside it. Portrait and
 * landscape each keep their own crop — a picture that suits a tall screen
 * rarely suits a wide one the same way — and each can show the whole picture
 * instead of filling the screen. Nothing changes until Done.
 */
const PictureCropModal = ({ visible, image, ground, layout, onDone, onClose }) => {
  const { c, space, layout: tokens } = useTokens();
  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState(() => sanitizePictureLayout(layout));
  const [orientation, setOrientation] = useState(() => orientationOf(window));
  const [area, setArea] = useState(null);

  // Opening starts from the saved crop, in the orientation the phone is in.
  // Only on opening: a rotation or a save while it is open keeps the user's
  // work in it.
  useEffect(() => {
    if (!visible) return;
    setDraft(sanitizePictureLayout(layout));
    setOrientation(orientationOf(window));
  }, [visible]);

  const placement = draft[orientation];
  const change = (next) =>
    setDraft((d) => ({
      ...d,
      [orientation]: sanitizePlacement({ ...d[orientation], ...next }),
    }));
  const frame = frameSize(area, window, orientation);
  const sideways = orientationOf(window) === "landscape";
  const orientationLabel =
    orientation === "portrait" ? STRINGS.orientation_portrait : STRINGS.orientation_landscape;

  return (
    <Overlay visible={visible} animationType="slide" onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <View
          accessibilityViewIsModal
          style={{
            flex: 1,
            backgroundColor: c.background,
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          }}
        >
          {/* The title has a row of its own under Cancel and Done: squeezed
              between them, a long translation at a large text size is
              narrower than one of its words, which then breaks mid-word. */}
          <View
            style={{
              gap: space.xs,
              paddingHorizontal: tokens.screenGutter,
              paddingVertical: space.xs,
              borderBottomWidth: tokens.borderWidth.hairline,
              borderBottomColor: c.border,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: space.sm,
              }}
            >
              <Button title={STRINGS.cancel} variant="ghost" size="sm" onPress={onClose} />
              <Button
                title={STRINGS.DONE}
                size="sm"
                onPress={() => onDone(sanitizePictureLayout(draft))}
                testID="picture-crop-done"
              />
            </View>
            <Text variant="subheading" accessibilityRole="header" testID="picture-crop-title">
              {STRINGS.adjust_picture}
            </Text>
          </View>

          {/* On a wide screen the controls sit beside the frame, as photo
              editors lay out sideways; below it they would leave the frame a
              thin strip. */}
          <View
            style={{ flex: 1, flexDirection: sideways ? "row" : "column" }}
            testID="picture-crop-body"
          >
            <View
              style={{
                flex: 1,
                minHeight: MIN_FRAME_AREA,
                padding: space.md,
                alignItems: "center",
                justifyContent: "center",
              }}
              onLayout={({ nativeEvent }) => {
                const { width, height } = nativeEvent.layout;
                setArea({
                  width: width - space.md * 2,
                  height: height - space.md * 2,
                });
              }}
              testID="picture-crop-area"
            >
              {frame ? (
                <CropFrame
                  image={image}
                  ground={ground}
                  width={frame.width}
                  height={frame.height}
                  placement={placement}
                  label={`${STRINGS.adjust_picture}, ${orientationLabel}`}
                  onChange={change}
                />
              ) : null}
            </View>

            <ScrollView
              style={
                sideways
                  ? { flexGrow: 0, width: window.width * CONTROLS_SHARE }
                  : { flexGrow: 0, maxHeight: window.height * CONTROLS_SHARE }
              }
              contentContainerStyle={{
                paddingHorizontal: tokens.screenGutter,
                paddingVertical: space.md,
                gap: space.md,
              }}
            >
              <Text variant="caption" color="textSecondary">
                {STRINGS.adjust_picture_hint}
              </Text>
              <ChoiceChips
                label={STRINGS.screen_orientation}
                options={[
                  { key: "portrait", label: STRINGS.orientation_portrait },
                  { key: "landscape", label: STRINGS.orientation_landscape },
                ]}
                value={orientation}
                onChange={setOrientation}
              />
              <ChoiceChips
                label={STRINGS.picture_fit}
                options={[
                  { key: "fill", label: STRINGS.picture_fit_fill },
                  { key: "fit", label: STRINGS.picture_fit_whole },
                ]}
                value={placement.fit}
                onChange={(fit) => change({ fit })}
              />
              {placement.fit === "fill" ? (
                <ThemeSlider
                  label={STRINGS.picture_zoom}
                  value={placement.zoom}
                  min={1}
                  max={MAX_PICTURE_ZOOM}
                  step={0.05}
                  valueText={`${placement.zoom.toFixed(1)}×`}
                  onChange={(zoom) => change({ zoom })}
                />
              ) : null}
              <Button
                title={STRINGS.reset}
                variant="secondary"
                onPress={() => change(DEFAULT_PLACEMENT)}
                testID="picture-crop-reset"
              />
            </ScrollView>
          </View>
        </View>
      </GestureHandlerRootView>
    </Overlay>
  );
};

PictureCropModal.propTypes = {
  visible: PropTypes.bool.isRequired,
  /** The picture's URI on this phone. */
  image: PropTypes.string.isRequired,
  /** The theme's colour, which shows around a whole picture. */
  ground: PropTypes.string.isRequired,
  layout: pictureLayoutShape.isRequired,
  /** Called with the new layout. */
  onDone: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

export default PictureCropModal;
