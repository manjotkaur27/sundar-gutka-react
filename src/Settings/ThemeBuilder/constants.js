import constant from "../../common/constant";
import { fontSizeForReader } from "../../ReaderScreen/utils";

// Scripture samples for the previews. Content, not interface text, so they
// are not translated: the Reader shows the same English translation and
// transliteration whatever language the app is in.
//
// An ordinary verse (Japji Sahib, line 10), not Manglacharan: the Reader keeps
// Manglacharan centred whatever the theme, so only a verse shows how a theme's
// alignment moves the lines. Its long and short Vishraams are the ones the
// Reader marks on it ("v" on ਚਲਣਾ, "y" on ਨਾਨਕ).
const SAMPLE_GURBANI = {
  before: "ਹੁਕਮਿ ਰਜਾਈ ",
  long: "ਚਲਣਾ",
  between: " ",
  short: "ਨਾਨਕ",
  after: " ਲਿਖਿਆ ਨਾਲਿ ॥੧॥",
};
// The same line as the Reader gives every Bani font but Baloo Paaji: in the
// encoding those fonts draw Gurmukhi from (Latin letters mapped to its
// glyphs). Given Unicode, they have no glyphs for it and the phone falls back
// to its own Gurmukhi font, so every font would look alike.
const SAMPLE_GURBANI_ASCII = {
  before: "hukim rjweI ",
  long: "clxw",
  between: " ",
  short: "nwnk",
  after: " iliKAw nwil ]1]",
};

// The step screens' preview cards show a theme's colours and letters, not its
// size — the Font Size setting decides that, and the review's preview shows it. Their
// Gurbani is drawn at the Reader's default size and grows with the phone's
// text size only this far, so a large text size never pushes the choices the
// preview is showing off the screen.
export const PREVIEW_MAX_SCALE = 1.25;

/** A preview line's size: Gurbani, or with `meta` its translation lines. */
export const previewTextSize = (meta, themeFontScale = 1) =>
  fontSizeForReader(constant.SMALL, 0, meta, themeFontScale);

/** The sample line in the text the Reader draws `fontFace` from. */
export const sampleGurbaniFor = (fontFace) =>
  fontFace === constant.BALOO_PAAJI ? SAMPLE_GURBANI : SAMPLE_GURBANI_ASCII;
export const SAMPLE_TRANSLITERATION = "hukam rajaiee chalanaa naanak likhiaa naal ||1||";
export const SAMPLE_TRANSLATION =
  "O Nanak, it is written that you shall obey the Hukam of His Command, and walk in the Way of His Will. ||1||";
