import { normalizeHex } from "@theme/colorUtils";

// Colour input for the Theme Builder's picker.
//
// The conversions themselves live with the app's other colour helpers, because
// the custom theme derives its automatic colours with them too. The picker
// keeps the hex as the source of truth and derives HSL only to place its
// sliders, so opening and closing it never shifts a colour.

export { hexToHsl, hslToHex, normalizeHex } from "@theme/colorUtils";

/**
 * What the user has typed in the hex field, as a colour — or null while it is
 * not one yet. Only a complete code counts: six digits, or three when the field
 * is committed (`allowShort`), so typing "123" on the way to "123456" is not
 * expanded to "112233" under the user's fingers.
 */
export const parseHexInput = (text, { allowShort = false } = {}) => {
  const clean = String(text ?? "").replace(/[^0-9A-Fa-f]/g, "");
  if (clean.length === 6 || (allowShort && clean.length === 3)) return normalizeHex(`#${clean}`);
  return null;
};
