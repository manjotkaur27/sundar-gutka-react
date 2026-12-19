import React, { useEffect } from "react";
import { View } from "react-native";
import { useDispatch, useSelector } from "react-redux";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import {
  actions,
  BaniList,
  GradientDivider,
  SafeArea,
  showConfirm,
  StatusBarComponent,
  STRINGS,
} from "@common";
import { ScreenHeader, Text } from "../common/components/ui";
import constant from "../common/constant";
import SavedTukRow from "./components/SavedTukRow";
import useBookmarks from "./hooks/useBookmarks";

// A bani with no saved Tuks. One shared empty list, so the selector's answer
// does not change identity on every render.
const NO_TUKS = Object.freeze([]);

// Migrated onto the design system. This screen hardcoded `#041126` five times
// and repeated the same `theme.mode === "dark" ? … : …` ternary alongside each
// one — the surface colour, the status bar, the app bar, the title and the
// content wrapper each deciding the theme for themselves. All of it is now
// `c.background`, which also drops the navy dark ground in favour of the
// neutral one.
//
// `styles.js` had no consumers at all and `hooks/useHeader.js` only set
// `headerShown: false`; both are deleted.

const Bookmarks = ({ navigation, route }) => {
  const { c, space } = useTokens();
  const { bookmarksData } = useBookmarks(route);
  const dispatch = useDispatch();

  useEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  const fontFace = useSelector((state) => state.fontFace);
  const baniId = route?.params?.id;
  const savedTuks = useSelector((state) => state.tukBookmarks?.[String(baniId)]) ?? NO_TUKS;
  const isBaloo = fontFace === constant.BALOO_PAAJI;

  const onPress = (item) => {
    dispatch(actions.setBookmarkPosition(item.item.shabadID));
    navigation.goBack();
  };

  const onPressSavedTuk = (tuk) => {
    dispatch(actions.setBookmarkPosition(tuk.elementId));
    navigation.goBack();
  };

  // Asks first, as removing one from the Reader does.
  const onRemoveSavedTuk = (tuk) => {
    showConfirm({
      title: STRINGS.TUK_BOOKMARK_REMOVE_TITLE,
      message: tuk.tukText,
      cancelText: STRINGS.cancel,
      confirmText: STRINGS.delete,
      destructive: true,
      onConfirm: () => dispatch(actions.removeTukBookmark(baniId, tuk.elementId)),
    });
  };

  // A section's heading, above the saved Tuks and above the bookmarks.
  const sectionHeading = (label) => (
    <Text
      variant="label"
      color="textSecondary"
      accessibilityRole="header"
      style={{ paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.xs }}
    >
      {label}
    </Text>
  );

  const formattedData = bookmarksData?.map((item, index) => {
    const { gurmukhi, gurmukhiUni, tukGurmukhi, tukGurmukhiUni, shabadID } = item;
    const title = isBaloo && gurmukhiUni ? gurmukhiUni : gurmukhi;
    // The tuk line ONLY, and only in a script the current bani font can draw.
    //
    // The subtitle renders in the bani font, so the old fallback chain produced
    // two kinds of nonsense on banis that carry no tuk for a bookmark:
    //   • under Baloo it fell through to the ASCII `tukGurmukhi`, which that
    //     font cannot render — Mool Mantar's first bookmark showed a garbled
    //     "mool ma(n)tar" beneath a perfectly good Gurmukhi title, and
    //   • failing that it fell through to `translit`, the Roman name, so Tav
    //     Prasad Sawaiye read "ਪਉੜੀ ੧" with "Pauree 1" repeated underneath.
    //
    // An empty string means the row simply has no second line, which is the
    // right answer when there is no tuk to show.
    const subtitle = isBaloo ? tukGurmukhiUni || "" : tukGurmukhi || "";

    return {
      ...item,
      key: (shabadID ?? index).toString(),
      gurmukhi: title,
      tukGurmukhi: subtitle,
    };
  });

  return (
    <SafeArea backgroundColor={c.background} edges={["bottom"]}>
      <StatusBarComponent backgroundColor={c.background} />
      <ScreenHeader
        title={STRINGS.bookmarks}
        onBack={() => navigation.goBack()}
        backAccessibilityLabel={STRINGS.GO_BACK}
        // The GradientDivider below IS this header's rule. Without this the
        // header also drew its own hairline, stacking two lines.
        showBorder={false}
      />
      <GradientDivider />
      <View style={{ flex: 1, backgroundColor: c.background }}>
        <BaniList
          data={formattedData}
          onPress={onPress}
          // The saved Tuks scroll with the bookmarks as the list's header, so
          // however many there are, or however large the font, every row
          // stays reachable.
          ListHeaderComponent={
            savedTuks.length > 0 ? (
              <View>
                {sectionHeading(STRINGS.SAVED_TUKS)}
                {savedTuks.map((tuk) => (
                  <SavedTukRow
                    key={String(tuk.elementId)}
                    tuk={tuk}
                    onOpen={onPressSavedTuk}
                    onRemove={onRemoveSavedTuk}
                  />
                ))}
                {sectionHeading(STRINGS.bookmarks)}
              </View>
            ) : null
          }
        />
      </View>
    </SafeArea>
  );
};

Bookmarks.propTypes = {
  navigation: PropTypes.shape().isRequired,
  route: PropTypes.shape().isRequired,
};

export default Bookmarks;
