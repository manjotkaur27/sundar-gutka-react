import React from "react";
import { Image, ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import { Icon } from "@rneui/themed";
import PropTypes from "prop-types";
import useTokens from "@common/hooks/useTokens";
import { PencilIcon } from "@common/icons";
import { STRINGS } from "@common";
import { Text } from "../../../common/components/ui";

const styles = StyleSheet.create({
  section: {
    paddingTop: 16,
  },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  sectionTitle: {},
  scrollContent: {
    paddingHorizontal: 16,
    gap: 10,
  },
  themeChip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  newThemeChip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: "dashed",
  },
  swatch: {
    width: 22,
    height: 22,
    borderRadius: 11,
    marginRight: 8,
    borderWidth: 1,
    overflow: "hidden",
  },
  swatchGradient: {
    width: "100%",
    height: "100%",
  },
  name: {
    maxWidth: 160,
    marginRight: 6,
  },
  actionBtn: {
    padding: 4,
    marginLeft: 2,
  },
  emptyContainer: {
    marginHorizontal: 16,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed",
    alignItems: "center",
  },
});

const SavedThemesSection = ({
  savedThemes,
  activeThemeId = undefined,
  onSelectTheme,
  onRenameTheme,
  onDeleteTheme,
  onNewTheme = undefined,
}) => {
  const { c } = useTokens();

  if (!savedThemes || savedThemes.length === 0) {
    return (
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Text variant="subheading" style={[styles.sectionTitle, { color: c.textPrimary }]}>
            {STRINGS.saved_custom_themes || "Saved Custom Themes"}
          </Text>
        </View>
        <View
          style={[styles.emptyContainer, { backgroundColor: c.surface, borderColor: c.border }]}
        >
          <Text variant="caption" style={{ color: c.textSecondary, textAlign: "center" }}>
            No saved custom themes yet. Customize your colors above and tap &quot;Save Theme&quot;!
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text variant="subheading" style={[styles.sectionTitle, { color: c.textPrimary }]}>
          {`${STRINGS.saved_custom_themes || "Saved Custom Themes"} (${savedThemes.length})`}
        </Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {onNewTheme && (
          <TouchableOpacity
            onPress={onNewTheme}
            activeOpacity={0.8}
            style={[
              styles.newThemeChip,
              {
                backgroundColor: c.surface,
                borderColor: c.border,
              },
            ]}
          >
            <Icon
              name="add"
              type="material"
              size={18}
              color={c.controlAccent || c.accent}
              style={{ marginRight: 4 }}
            />
            <Text variant="label" style={{ color: c.textPrimary }}>
              {STRINGS.new_theme || "New Theme"}
            </Text>
          </TouchableOpacity>
        )}

        {savedThemes.map((item) => {
          const isActive = item.id === activeThemeId;
          const isGradient = item.backgroundType === "gradient" && item.gradientStops;

          return (
            <TouchableOpacity
              key={item.id}
              onPress={() => onSelectTheme(item)}
              activeOpacity={0.8}
              style={[
                styles.themeChip,
                {
                  backgroundColor: c.surface,
                  borderColor: isActive ? c.controlAccent || c.accent : c.border,
                },
              ]}
            >
              {/* Mini Preview Swatch */}
              <View style={[styles.swatch, { borderColor: c.border }]}>
                {(() => {
                  if (item.backgroundType === "image" && item.backgroundImage) {
                    return (
                      <Image source={{ uri: item.backgroundImage }} style={styles.swatchGradient} />
                    );
                  }
                  if (isGradient) {
                    return (
                      <LinearGradient
                        colors={item.gradientStops}
                        style={styles.swatchGradient}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                      />
                    );
                  }
                  return (
                    <View
                      style={[
                        styles.swatchGradient,
                        { backgroundColor: item.backgroundColor || c.background },
                      ]}
                    />
                  );
                })()}
              </View>

              {/* Theme Name */}
              <Text
                variant="label"
                numberOfLines={1}
                style={[
                  styles.name,
                  { color: isActive ? c.controlAccent || c.accent : c.textPrimary },
                ]}
              >
                {item.name}
              </Text>

              {/* Active Indicator */}
              {isActive && (
                <Icon
                  name="check-circle"
                  type="material"
                  size={16}
                  color={c.controlAccent || c.accent}
                  style={{ marginRight: 6 }}
                />
              )}

              {/* Rename Button */}
              <TouchableOpacity
                onPress={(e) => {
                  e.stopPropagation();
                  onRenameTheme(item);
                }}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                style={styles.actionBtn}
                accessibilityLabel={`Rename ${item.name}`}
              >
                <PencilIcon size={14} color={c.textSecondary} />
              </TouchableOpacity>

              {/* Delete Button */}
              <TouchableOpacity
                onPress={(e) => {
                  e.stopPropagation();
                  onDeleteTheme(item);
                }}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                style={styles.actionBtn}
                accessibilityLabel={`Delete ${item.name}`}
              >
                <Icon name="delete-outline" type="material" size={17} color={c.textSecondary} />
              </TouchableOpacity>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
};

SavedThemesSection.propTypes = {
  savedThemes: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      name: PropTypes.string.isRequired,
      backgroundColor: PropTypes.string,
      backgroundType: PropTypes.string,
      backgroundImage: PropTypes.string,
      gradientStops: PropTypes.arrayOf(PropTypes.string),
    })
  ).isRequired,
  activeThemeId: PropTypes.string,
  onSelectTheme: PropTypes.func.isRequired,
  onRenameTheme: PropTypes.func.isRequired,
  onDeleteTheme: PropTypes.func.isRequired,
  onNewTheme: PropTypes.func,
};

export default SavedThemesSection;
