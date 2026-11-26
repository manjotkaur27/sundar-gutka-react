import React from "react";
import { useSelector } from "react-redux";
import PropTypes from "prop-types";
import { PencilIcon } from "@common/icons";
import { STRINGS } from "@common";
import SettingsRow from "./comon/SettingsRow";

const ThemeBuilderRow = ({ navigate }) => {
  // Subscribe to language state so the row re-renders when language changes
  useSelector((state) => state.language);
  const title = STRINGS.theme_builder;
  const subtitle = STRINGS.theme_builder_subtitle;

  return (
    <SettingsRow
      title={title}
      subtitle={subtitle}
      IconComponent={PencilIcon}
      onPress={() => navigate("ThemeBuilder")}
    />
  );
};

ThemeBuilderRow.propTypes = {
  navigate: PropTypes.func.isRequired,
};

export default ThemeBuilderRow;
