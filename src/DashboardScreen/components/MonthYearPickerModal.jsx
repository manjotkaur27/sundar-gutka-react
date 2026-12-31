import React, { useEffect, useState } from "react";
import { View, StyleSheet, Pressable } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Reanimated from "react-native-reanimated";
import PropTypes from "prop-types";
import Overlay from "@common/components/ui/Overlay";
import { SheetGestureRoot, SheetHandle, useSheetMotion } from "@common/components/ui/sheetDrag";
import { monthShort } from "@common/dateLocale";
import { ChevronLeftIcon, ChevronRight, CloseIcon } from "@common/icons";
import { CustomText, constant } from "@common";
import { getNanakshahiYear, loadNanakshahiYear } from "../../services/dashboard/nanakshahiYears";
import useNanakshahiYears from "../../services/dashboard/useNanakshahiYears";
import useDashboardTheme from "./dashboardTheme";
import {
  nanakshahiMonthOfDate,
  nanakshahiMonthRange,
  toGurmukhiDigits,
} from "./nanakshahiCalendar";

// Localised short month labels (Jan…Dec in the app language), built at render
// time so a language switch is reflected immediately.
const monthLabels = () => Array.from({ length: 12 }, (_, i) => monthShort(i));

/**
 * Earliest month any activity can exist for. Nothing before it is reachable.
 * Read when it is used, not as this file loads: `constant` comes through
 * @common, which can still be loading then.
 */
const historyFloor = () => constant.DASHBOARD_HISTORY_FLOOR;

/** The floor as a `YYYY-MM-DD`, to compare with a Nanakshahi month's dates. */
const historyFloorDate = () => {
  const { year, month } = historyFloor();
  return `${year}-${String(month).padStart(2, "0")}-01`;
};

const getToday = () => {
  const n = new Date();
  return { year: n.getFullYear(), month: n.getMonth() + 1 };
};

const getTodayStr = () => {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(
    n.getDate()
  ).padStart(2, "0")}`;
};

// A Nanakshahi month can be picked once SGPC has published its Samat, and only
// if it reaches the history floor — the same rule the calendar's arrows follow.
const nanakshahiMonthPickable = (nsYear, nsMonth) => {
  const range = nanakshahiMonthRange(nsYear, nsMonth);
  return Boolean(range) && range.end >= historyFloorDate();
};

// A Samat is worth stepping to when any of its months can be picked.
const nanakshahiYearPickable = (nsYear) =>
  Array.from({ length: 12 }, (_, i) => i + 1).some((m) => nanakshahiMonthPickable(nsYear, m));

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "flex-end",
  },
  dim: {
    ...StyleSheet.absoluteFillObject,
    // Set at render from c.scrim — dark mode needs a heavier one.
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 24,
    // The grab bar brings its own space above and below it.
    paddingTop: 4,
    paddingBottom: 36,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 20,
  },
  // Arrows hug the year rather than being pushed to the sheet's edges.
  yearCluster: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  navBtn: { padding: 4 },
  navBtnPlaceholder: { padding: 4, width: 18 },
  // Nothing in this sheet is ever disabled, so the only state to express is the
  // touch. Matches the month arrows in MonthCalendar.
  navBtnPressed: { opacity: 0.45 },
  yearText: {
    fontSize: 18,
    fontWeight: "600",
    textAlign: "center",
    // Wide enough that stepping 2026 -> 2027 does not shuffle the arrows.
    minWidth: 64,
  },
  // Out of the flow entirely, so it cannot shift the centred year cluster.
  closeBtn: { position: "absolute", right: 0, padding: 4 },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  cell: {
    width: "22%",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    paddingVertical: 14,
  },
  cellPressed: {
    opacity: 0.6,
  },
  /** Unreachable months keep their chip but read as inert. */
  cellDisabled: {
    opacity: 0.4,
  },
  cellText: {
    fontSize: 15,
    fontWeight: "500",
  },
});

// react-native-modal-datetime-picker has no working dark-mode hook on Android
// (isDarkModeEnabled/accentColor/textColor are IOS-only in the underlying
// @react-native-community/datetimepicker — confirmed by grepping its native
// Android sources, which contain no theme concept at all). The native
// Android dialog always renders in the OS's day/night style, independent of
// this app's own in-app theme toggle — so it could never actually "match the
// app's theme" the way every other themed piece of the dashboard does. This
// is a fully custom, themed replacement: a plain dim (no blur) behind a
// sheet that slides up and down like every other sheet in the app.
//
// The same sheet picks a Nanakshahi month when the calendar shows that one
// (`nanakshahi`): the twelve months of a Samat by their Gurmukhi names, the
// Samat in Gurmukhi numerals, and only Samats SGPC has published to step to.
// `year`/`month` are then the Nanakshahi ones, and so is what `onSelect` gets.
const MonthYearPickerModal = ({ visible, year, month, onSelect, onClose, nanakshahi = false }) => {
  const { cardBg, accentBlue, primaryText, mutedText, c, layout } = useDashboardTheme();
  // Today's month in the calendar on show. Before SGPC has published today's
  // Samat there is none in Nanakshahi, and the picker opens on the month the
  // calendar is showing instead.
  const nsToday = nanakshahi ? nanakshahiMonthOfDate(getTodayStr()) : null;
  const today = nanakshahi
    ? { year: nsToday?.nsYear ?? year, month: nsToday?.nsMonth ?? null }
    : getToday();
  // Re-renders when a Samat arrives, so its months and the arrows appear.
  useNanakshahiYears();

  // Defaults to today's year every time the picker opens — same "show
  // today's date by default" behavior the native picker had, independent of
  // whichever month the calendar happens to be showing underneath.
  const [viewYear, setViewYear] = useState(today.year);
  // The shared motion, so this picker, the Dashboard's other sheets and the
  // Settings sheets all open and close the same way. Dragged from anywhere on
  // it: nothing inside scrolls or moves vertically, and a tap on a month still
  // selects it — only a downward drag closes.
  const motion = useSheetMotion({ visible, onClose, grabEverywhere: true });

  // The picker always opens on today's year, whichever month the calendar
  // behind it happens to be showing.
  useEffect(() => {
    if (visible) setViewYear(today.year);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on opening
  }, [visible]);

  // The Samats either side of the one on show, so the arrows know whether
  // there is one to step to. Each is cached, so this asks rarely.
  useEffect(() => {
    if (!visible || !nanakshahi) return;
    [viewYear - 1, viewYear + 1].forEach((y) => loadNanakshahiYear(y));
  }, [visible, nanakshahi, viewYear]);

  if (!motion.mounted) return null;

  // Every month and year is reachable. A month with no data reads as an empty
  // calendar, which tells the user more than an arrow that refuses to move.
  const chipBg = c.surfaceSelected;
  // Stepping back a whole year from the earliest year with any history would
  // land entirely before it, so the control is not offered. A Samat SGPC has
  // not published has no months to show, so neither arrow goes to one.
  const floor = historyFloor();
  const canGoBack = nanakshahi ? nanakshahiYearPickable(viewYear - 1) : viewYear - 1 >= floor.year;
  const canGoForward = nanakshahi ? nanakshahiYearPickable(viewYear + 1) : true;
  const nsMonths = nanakshahi ? getNanakshahiYear(viewYear)?.months ?? [] : null;
  const cells = nanakshahi
    ? nsMonths.map((m) => ({
        key: `ns-${viewYear}-${m.month}`,
        label: m.name.pa,
        month: m.month,
        unavailable: !nanakshahiMonthPickable(viewYear, m.month),
      }))
    : monthLabels().map((label, i) => ({
        key: label,
        label,
        month: i + 1,
        // In the floor year the months before the floor have no history and
        // never will. Shown but not selectable, rather than removed — pulling
        // four chips out of a 12-cell grid reflows the rest and makes the year
        // look like it starts in July.
        unavailable: viewYear === floor.year && i + 1 < floor.month,
      }));
  const yearLabel = nanakshahi ? toGurmukhiDigits(viewYear) : viewYear;

  return (
    // The slide up starts on `onShow` — see sheetDrag.
    <Overlay animationType="none" onRequestClose={onClose} onShow={motion.onShow}>
      {/* A Modal is its own window on Android, outside the app's gesture root.
          See sheetDrag. */}
      <SheetGestureRoot>
        <View style={styles.root}>
          {/* Instant, like every other scrim in the app, and thinning as the
            sheet is dragged away. */}
          <Reanimated.View
            pointerEvents="none"
            style={[styles.dim, { backgroundColor: c.scrim }, motion.scrimStyle]}
          />
          <View
            style={styles.dim}
            onStartShouldSetResponder={() => true}
            onResponderRelease={onClose}
          />
          <GestureDetector gesture={motion.gesture}>
            <Reanimated.View style={motion.panelStyle} onLayout={motion.onPanelLayout}>
              <View
                style={[styles.sheet, { backgroundColor: cardBg }]}
                onStartShouldSetResponder={() => true}
              >
                <SheetHandle onClose={onClose} />

                <View style={styles.header}>
                  {/* The arrows sit either side of the year as one cluster, centred
                in the sheet. The close button is taken out of the flow so it
                cannot pull that cluster off-centre. */}
                  <View style={styles.yearCluster}>
                    {canGoBack ? (
                      <Pressable
                        testID="picker-year-back"
                        onPress={() => setViewYear((y) => y - 1)}
                        hitSlop={8}
                        style={({ pressed }) => [styles.navBtn, pressed && styles.navBtnPressed]}
                      >
                        <ChevronLeftIcon size={18} color={primaryText} />
                      </Pressable>
                    ) : (
                      <View style={styles.navBtnPlaceholder} />
                    )}
                    <CustomText style={[styles.yearText, { color: primaryText }]}>
                      {yearLabel}
                    </CustomText>
                    {canGoForward ? (
                      <Pressable
                        testID="picker-year-forward"
                        onPress={() => setViewYear((y) => y + 1)}
                        hitSlop={8}
                        style={({ pressed }) => [styles.navBtn, pressed && styles.navBtnPressed]}
                      >
                        <ChevronRight size={18} color={primaryText} />
                      </Pressable>
                    ) : (
                      <View style={styles.navBtnPlaceholder} />
                    )}
                  </View>
                  <Pressable onPress={onClose} hitSlop={8} style={styles.closeBtn}>
                    <CloseIcon size={layout.header.closeIconSize} color={mutedText} />
                  </Pressable>
                </View>

                <View style={styles.grid}>
                  {cells.map(({ key, label, month: m, unavailable: beforeFloor }) => {
                    const isSelected = viewYear === year && m === month;
                    const isToday = viewYear === today.year && m === today.month;
                    return (
                      <Pressable
                        key={key}
                        onPress={() => onSelect(viewYear, m)}
                        disabled={beforeFloor}
                        accessibilityState={{ disabled: beforeFloor, selected: isSelected }}
                        style={({ pressed }) => [
                          styles.cell,
                          // Every cell keeps the same chip shape/size so the grid
                          // reads as one consistent grid regardless of state —
                          // only the fill/border changes.
                          { backgroundColor: chipBg },
                          isSelected && { backgroundColor: accentBlue },
                          !isSelected && isToday && { borderWidth: 1.5, borderColor: accentBlue },
                          beforeFloor && styles.cellDisabled,
                          pressed && !beforeFloor && styles.cellPressed,
                        ]}
                      >
                        <CustomText
                          style={[
                            styles.cellText,
                            { color: isSelected ? c.onAccent : primaryText },
                            beforeFloor && { color: mutedText },
                          ]}
                        >
                          {label}
                        </CustomText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </Reanimated.View>
          </GestureDetector>
        </View>
      </SheetGestureRoot>
    </Overlay>
  );
};

MonthYearPickerModal.propTypes = {
  visible: PropTypes.bool.isRequired,
  year: PropTypes.number.isRequired,
  month: PropTypes.number.isRequired,
  onSelect: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
  /** Picks a Nanakshahi month: `year`, `month` and `onSelect` are Nanakshahi. */
  nanakshahi: PropTypes.bool,
};

export default MonthYearPickerModal;
