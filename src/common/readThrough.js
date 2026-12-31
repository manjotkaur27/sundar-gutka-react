// When a bani counts as read through in the Reader: the moment the reader
// reaches its end, scrolling down. Opening at a saved position already at the
// end, or scrolling up from it, is not reaching it.

// Completion is based on how far the user scrolled through the bani, not time
// spent — a bani is "read" once the scroll bar crosses this percentage.
const COMPLETION_SCROLL_PERCENT = 95;

/**
 * Whether a scroll from `previous` to `percent` (both 0–100) took the reader
 * down into the end of a bani.
 */
export const scrolledIntoEnd = (previous, percent) =>
  previous < COMPLETION_SCROLL_PERCENT && percent >= COMPLETION_SCROLL_PERCENT;

/**
 * The same for each bani of a pothi read whole as one page, where the page
 * reports the bani at the top of the screen and whether its last line is on
 * screen. A bani is read when its last line comes on screen from above it, or
 * when the reader scrolls on past it into a later bani after being above its
 * end. Coming forward into a bani puts the reader above its end; opening in
 * one, or scrolling back up into one from the next, does not — its last line
 * may already be on screen — until the page says that line has left it.
 */
export const createPothiReadThrough = () => {
  const aboveEnd = new Set();
  return {
    /** The reader is now in `baniKey`, come from `previous`. True if `previous` was read. */
    enter(baniKey, previous, forward) {
      const passed = forward && aboveEnd.has(previous);
      if (forward) aboveEnd.add(baniKey);
      else aboveEnd.delete(baniKey);
      return passed;
    },
    /** `baniKey`'s last line is now on screen, or off it. True if that read it. */
    endShown(baniKey, shown) {
      if (!shown) {
        aboveEnd.add(baniKey);
        return false;
      }
      return aboveEnd.has(baniKey);
    },
  };
};
