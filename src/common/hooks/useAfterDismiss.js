import { useCallback, useRef } from "react";

/**
 * Runs what a menu row asked for once the menu is off the screen.
 *
 * A row that closes its sheet and then opens something else — a dialog, a
 * confirm, another screen — must wait for the sheet to be gone. On iOS a Modal
 * is a view controller presented by another, and a controller presents one
 * thing at a time, so while the sheet is still sliding out the next
 * presentation is refused and the tap looks like it did nothing. On Android a
 * screen pushed while the sheet's window is still closing can be left undrawn.
 * The Sheet's `onDismiss` fires once it is gone on both platforms.
 *
 * Pass `onDismiss` to the Sheet; call `after(run)` from the row.
 */
const useAfterDismiss = () => {
  const pending = useRef(null);

  const after = useCallback((run) => {
    pending.current = run;
  }, []);

  const onDismiss = useCallback(() => {
    const run = pending.current;
    pending.current = null;
    // Nothing is pending when the sheet was closed by its scrim or a gesture.
    if (run) run();
  }, []);

  return { after, onDismiss };
};

export default useAfterDismiss;
