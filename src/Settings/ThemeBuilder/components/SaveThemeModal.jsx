import React, { useEffect, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { STRINGS, constant } from "@common";
import { Button, Text } from "../../../common/components/ui";
import Overlay from "../../../common/components/ui/Overlay";

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  card: {
    width: "100%",
    maxWidth: 380,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
  },
  title: {
    marginBottom: 16,
  },
  input: {
    height: 48,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 16,
    fontFamily: constant.BALOO_PAAJI,
    marginBottom: 20,
  },
  buttonRow: {
    flexDirection: "row",
    gap: 12,
  },
  btnFlex: {
    flex: 1,
  },
});

const SaveThemeModal = ({ visible, initialName = "", onSave, onClose }) => {
  const { c } = useTokens();
  const [themeName, setThemeName] = useState(initialName);

  useEffect(() => {
    if (visible) {
      setThemeName(initialName);
    }
  }, [visible, initialName]);

  const handleSave = () => {
    const trimmed = themeName.trim();
    if (trimmed) {
      onSave(trimmed);
      onClose();
    }
  };

  const isSaveDisabled = !themeName.trim();

  return (
    <Overlay visible={visible} animationType="fade" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: c.scrim }]}>
        <View
          style={[
            styles.card,
            {
              backgroundColor: c.surfaceElevated,
              borderColor: c.border,
            },
          ]}
        >
          <Text variant="subheading" style={[styles.title, { color: c.textPrimary }]}>
            {initialName ? "Edit Theme Name" : "Save Custom Theme"}
          </Text>

          <TextInput
            value={themeName}
            onChangeText={setThemeName}
            placeholder="e.g. My Night Theme"
            placeholderTextColor={c.textSecondary}
            maxLength={30}
            autoFocus
            style={[
              styles.input,
              {
                backgroundColor: c.background,
                borderColor: c.border,
                color: c.textPrimary,
              },
            ]}
          />

          <View style={styles.buttonRow}>
            <View style={styles.btnFlex}>
              <Button
                title={STRINGS.cancel || "Cancel"}
                variant="secondary"
                onPress={onClose}
                fullWidth
              />
            </View>
            <View style={styles.btnFlex}>
              <Button
                title={STRINGS.SAVE || "Save"}
                variant="primary"
                onPress={handleSave}
                disabled={isSaveDisabled}
                fullWidth
              />
            </View>
          </View>
        </View>
      </View>
    </Overlay>
  );
};

SaveThemeModal.propTypes = {
  visible: PropTypes.bool.isRequired,
  initialName: PropTypes.string,
  onSave: PropTypes.func.isRequired,
  onClose: PropTypes.func.isRequired,
};

export default SaveThemeModal;
