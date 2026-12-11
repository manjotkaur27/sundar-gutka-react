import React, { useEffect, useState } from "react";
import { TextInput, View } from "react-native";
import { withAlpha } from "@theme/colorUtils";
import { THEME_NAME_MAX_LENGTH } from "@theme/reader/customTheme";
import PropTypes from "prop-types";
import useTextScale from "@common/hooks/useTextScale";
import useTokens from "@common/hooks/useTokens";
import { osScaleCap } from "@common/textScale";
import { STRINGS } from "@common";
import { Button, Text } from "../../../common/components/ui";
import ThemeDialog from "./ThemeDialog";

export const SAVE_MODES = { save: "save", saveAndApply: "saveAndApply", rename: "rename" };

// Names a theme — to save it, to save and apply it, or to rename a saved one.
//
// Save and Apply is what Apply opens for a theme that has never been saved:
// every theme the app wears is a saved one, so it is named on the way on.
//
// Saving while a saved theme is loaded offers both choices the way document
// apps do: "Save" updates that theme, "Save as new" keeps it and adds a copy
// under the name in the field. With nothing loaded there is only one thing
// Save can mean, so only Save is shown.
//
// The keyboard's Return key saves only when Save is the one thing it can mean.
// With both Save and Save as new on offer it just closes the keyboard: Return
// choosing the overwrite for the user would replace a saved theme they may
// have meant to keep, so they pick one of the two buttons themselves.
//
// The actions sit in a wrapping row, like the app's Dialog: side by side when
// they fit, one per line when a translation makes them too wide.
// Read when the dialog renders, so a language change is picked up.
const CONFIRM_LABELS = {
  [SAVE_MODES.save]: () => STRINGS.SAVE,
  [SAVE_MODES.saveAndApply]: () => STRINGS.save_and_apply,
  [SAVE_MODES.rename]: () => STRINGS.rename,
};

const SaveThemeModal = ({
  visible,
  mode = SAVE_MODES.save,
  initialName = "",
  canOverwrite = false,
  onSave,
  onClose,
}) => {
  const { c, space, layout, radii } = useTokens();
  const { app: multiplier, max } = useTextScale();
  const [name, setName] = useState(initialName);

  useEffect(() => {
    if (visible) setName(initialName);
  }, [visible, initialName]);

  const trimmed = name.replace(/\s+/g, " ").trim();
  const isRename = mode === SAVE_MODES.rename;
  const offersBoth = mode === SAVE_MODES.save && canOverwrite;
  const submit = (asNew) => {
    if (!trimmed) return;
    onSave(trimmed, { asNew });
    onClose();
  };

  const grow = { flexGrow: 1, flexBasis: "auto" };
  const title = isRename ? STRINGS.rename_theme : STRINGS.save_theme_title;

  return (
    <ThemeDialog
      visible={visible}
      title={title}
      onClose={onClose}
      footer={
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.sm }}>
          <Button title={STRINGS.cancel} variant="ghost" onPress={onClose} style={grow} />
          {offersBoth ? (
            <Button
              title={STRINGS.save_as_new}
              variant="secondary"
              onPress={() => submit(true)}
              disabled={!trimmed}
              style={grow}
              testID="save-as-new"
            />
          ) : null}
          <Button
            title={CONFIRM_LABELS[mode]()}
            variant="primary"
            onPress={() => submit(false)}
            disabled={!trimmed}
            style={grow}
            testID="save-theme-confirm"
          />
        </View>
      }
    >
      <Text variant="label">{STRINGS.theme_name_label}</Text>
      <TextInput
        value={name}
        onChangeText={setName}
        placeholder={STRINGS.theme_name_placeholder}
        placeholderTextColor={c.textDisabled}
        maxLength={THEME_NAME_MAX_LENGTH}
        autoFocus
        selectTextOnFocus={isRename}
        selectionColor={withAlpha(c.accent, 0.35)}
        returnKeyType="done"
        onSubmitEditing={offersBoth ? undefined : () => submit(false)}
        accessibilityLabel={STRINGS.theme_name_label}
        allowFontScaling
        maxFontSizeMultiplier={osScaleCap(multiplier, max)}
        testID="theme-name-input"
        style={{
          minHeight: layout.touchTarget,
          paddingHorizontal: space.md,
          paddingVertical: space.sm,
          borderRadius: radii.sm,
          borderWidth: layout.borderWidth.hairline,
          borderColor: c.borderStrong,
          backgroundColor: c.surface,
          color: c.textPrimary,
          fontSize: 16 * multiplier,
        }}
      />
    </ThemeDialog>
  );
};

SaveThemeModal.propTypes = {
  visible: PropTypes.bool.isRequired,
  /** "save" names the builder's theme, "saveAndApply" names it and applies
   * it, and "rename" renames a saved one. */
  mode: PropTypes.oneOf(Object.values(SAVE_MODES)),
  initialName: PropTypes.string,
  /** A saved theme is loaded, so Save updates it and Save as new is offered. */
  canOverwrite: PropTypes.bool,
  /** `(name, { asNew })`. */
  onSave: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

export default SaveThemeModal;
