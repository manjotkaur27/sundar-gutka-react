import React, { useState } from "react";
import { pictureLayoutShape } from "@theme/reader/propTypes";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { STRINGS } from "@common";
import { Button } from "../../../common/components/ui";
import DecorativeIcon from "./DecorativeIcon";
import PictureCropModal from "./PictureCropModal";

// Opens the crop for a theme's picture — the same control for a built-in
// theme's picture and for a theme of the user's own.
const AdjustPictureButton = ({ image, ground, layout, onChange }) => {
  const { c, layout: tokens } = useTokens();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        title={STRINGS.adjust_picture}
        variant="secondary"
        icon={<DecorativeIcon name="crop" size={tokens.icon.sm} color={c.accent} />}
        onPress={() => setOpen(true)}
        fullWidth
        testID="adjust-picture"
      />
      <PictureCropModal
        visible={open}
        image={image}
        ground={ground}
        layout={layout}
        onDone={(next) => {
          onChange(next);
          setOpen(false);
        }}
        onClose={() => setOpen(false)}
      />
    </>
  );
};

AdjustPictureButton.propTypes = {
  /** The picture's URI on this phone. */
  image: PropTypes.string.isRequired,
  /** The theme's colour, shown around a whole picture. */
  ground: PropTypes.string.isRequired,
  layout: pictureLayoutShape.isRequired,
  onChange: PropTypes.func.isRequired,
};

export default AdjustPictureButton;
