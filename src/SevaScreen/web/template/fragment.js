// GENERATED from khalis-users-api src/seva-web/templates/ — the backend's default
// Seva v2 template. Edit there, then re-copy, so the bundled (offline) page and
// the served default stay the same page. See ./index.js.
/**
 * Reads v1's constrained Seva HTML fragment into blocks.
 *
 * The default v2 documents are built FROM the v1 fragment rather than from a
 * second copy of the copy: `buildSevaLayout` / `renderContent` already apply
 * the per-language translations, the `seva_strings` per-string overrides and
 * the `seva_links` URL overrides, and a whole-page DB `content` override is a
 * fragment too. Reading that fragment keeps every one of those levers working
 * for v2 without touching a line of v1.
 *
 * Same grammar the app's parseHtmlBlocks accepts: h1–h3 and p, an optional
 * class, inline <a href>. <!--SLOT:x--> and <!--CARD:x-->…<!--/CARD--> markers
 * are dropped — v2's default document has a fixed place for the donate card.
 */
const ENTITIES = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
};
const decode = (s) => s.replace(/&amp;|&lt;|&gt;|&quot;|&#39;|&nbsp;/g, (m) => ENTITIES[m]);
const parseInline = (inner) => {
  const linkRe = /<a\s+[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi;
  const out = [];
  let last = 0;
  let m = linkRe.exec(inner);
  while (m !== null) {
    const before = inner.slice(last, m.index);
    if (before) out.push({ text: decode(before) });
    out.push({ text: decode(m[2]), href: m[1] });
    last = m.index + m[0].length;
    m = linkRe.exec(inner);
  }
  const rest = inner.slice(last);
  if (rest.trim()) out.push({ text: decode(rest) });
  return out;
};

export function parseFragment(html) {
  if (!html || !html.trim()) return [];
  const clean = html.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "").replace(/<!--[\s\S]*?-->/g, "");
  const blockRe = /<(h1|h2|h3|p)([^>]*)>([\s\S]*?)<\/\1>/gi;
  const blocks = [];
  let m = blockRe.exec(clean);
  while (m !== null) {
    const cls = /class="([^"]*)"/i.exec(m[2] || "");
    const segments = parseInline(m[3]);
    if (segments.length) {
      blocks.push({
        tag: m[1].toLowerCase(),
        className: cls ? cls[1] : "",
        segments,
      });
    }
    m = blockRe.exec(clean);
  }
  return blocks;
}

export const blockText = (b) => b.segments.map((s) => s.text).join("");
export const hasClass = (b, cls) => b.className.split(/\s+/).includes(cls);
