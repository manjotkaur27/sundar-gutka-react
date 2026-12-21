import React, { useCallback, useRef } from "react";
import PropTypes from "prop-types";
import useBaniTitle from "@common/hooks/useBaniTitle";
import { STRINGS } from "@common";
import { Row, Sheet } from "../../common/components/ui";
import usePothiBanis from "../hooks/usePothiBanis";

// Bookmarks for a pothi read whole: every bani of the pothi, in its order;
// picking one closes the sheet and hands back that bani, whose own bookmarks
// and saved Tuks then open. A bani the database cannot name has no row.
//
// The pick is handed back only once the sheet has left the screen (Sheet's
// `onDismiss`), on both platforms. A Bookmarks screen opened while it was still
// on its way out came up blank. On iOS the sheet is a Modal presented by a
// controller that can show only one thing at a time. On Android this sheet's
// blur redraws the whole app into a bitmap before every frame while it is up,
// and a screen pushed underneath it in that time was laid out but never
// painted, until the app was sent to the background and back.
const PothiBaniPicker = ({ visible, baniIds, onClose, onPick }) => {
  const { titleFor, titleFontFamily } = useBaniTitle();
  const banis = usePothiBanis(baniIds);
  const pendingPickRef = useRef(null);
  const pick = (bani) => {
    pendingPickRef.current = bani;
    onClose();
  };
  const handOverPick = useCallback(() => {
    const bani = pendingPickRef.current;
    pendingPickRef.current = null;
    // Nothing waits when the sheet was dismissed without a pick.
    if (bani) onPick(bani);
  }, [onPick]);
  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      onDismiss={handOverPick}
      title={STRINGS.bookmarks}
      variant="flush"
    >
      {banis.map((bani) =>
        bani ? (
          <Row
            key={bani.id}
            title={titleFor(bani)}
            titleStyle={titleFontFamily ? { fontFamily: titleFontFamily } : undefined}
            onPress={() => pick(bani)}
            accessibilityRole="button"
            showDivider
          />
        ) : null
      )}
    </Sheet>
  );
};

PothiBaniPicker.propTypes = {
  visible: PropTypes.bool.isRequired,
  /** The pothi's bani ids, in its order. */
  baniIds: PropTypes.arrayOf(PropTypes.number).isRequired,
  onClose: PropTypes.func.isRequired,
  /** Called with the bani picked. */
  onPick: PropTypes.func.isRequired,
};

export default PothiBaniPicker;
