import { useCallback } from "react";
import { useDispatch } from "react-redux";
import { deleteCustomTheme } from "@common/actions";
import { showConfirm, STRINGS } from "@common";

/**
 * Asks before a saved theme is deleted, then deletes it: `(theme) => void`.
 * One confirm for every place a theme can be deleted from, so they word it the
 * same and delete it the same way. Deleting the theme the app is wearing puts
 * the app back on its default theme (deleteCustomTheme); the account sync sees
 * the list change and deletes the theme from the account too.
 */
const useConfirmDeleteTheme = () => {
  const dispatch = useDispatch();
  return useCallback(
    (theme) =>
      showConfirm({
        title: STRINGS.delete_theme_title,
        message: STRINGS.delete_theme_message.replace("{name}", theme.name),
        cancelText: STRINGS.cancel,
        confirmText: STRINGS.delete,
        destructive: true,
        onConfirm: () => dispatch(deleteCustomTheme(theme.id)),
      }),
    [dispatch]
  );
};

export default useConfirmDeleteTheme;
