import React from "react";
import PropTypes from "prop-types";
import useBaniTitle from "@common/hooks/useBaniTitle";
import { STRINGS } from "@common";
import { Row, Sheet } from "../../common/components/ui";
import usePothiBanis from "../hooks/usePothiBanis";

// Bookmarks for a pothi read whole: every bani of the pothi, in its order;
// picking one closes the sheet and hands back that bani, whose own bookmarks
// and saved Tuks then open. A bani the database cannot name has no row.
const PothiBaniPicker = ({ visible, baniIds, onClose, onPick }) => {
  const { titleFor, titleFontFamily } = useBaniTitle();
  const banis = usePothiBanis(baniIds);
  return (
    <Sheet visible={visible} onClose={onClose} title={STRINGS.bookmarks} variant="flush">
      {banis.map((bani) =>
        bani ? (
          <Row
            key={bani.id}
            title={titleFor(bani)}
            titleStyle={titleFontFamily ? { fontFamily: titleFontFamily } : undefined}
            onPress={() => {
              onClose();
              onPick(bani);
            }}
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
