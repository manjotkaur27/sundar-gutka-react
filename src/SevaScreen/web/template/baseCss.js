// GENERATED from khalis-users-api src/seva-web/templates/ — the backend's default
// Seva v2 template. Edit there, then re-copy, so the bundled (offline) page and
// the served default stay the same page. See ./index.js.
/**
 * The stylesheet of the default Seva v2 documents.
 *
 * Responsive by construction: every size is a clamp() of the viewport (the same
 * clamps the native screen used), content is capped and centred on wide
 * screens, rows wrap instead of overflowing, and wide layouts (tablet, phone
 * landscape) move to two columns. Text scales with `--font-scale`, which the app
 * sets from the system text size — the WebView's own text zoom is pinned at
 * 100% so the two never stack.
 */
export function baseCss(t) {
  return `
:root {
  color-scheme: ${t.scheme};
  --page-bg: ${t.pageBg};
  --card-bg: ${t.cardBg};
  --panel-bg: ${t.panelBg};
  --inset-bg: ${t.insetBg};
  --heading: ${t.heading};
  --body: ${t.bodyText};
  --muted: ${t.mutedText};
  --link: ${t.link};
  --border: ${t.border};
  --border-strong: ${t.borderStrong};
  --selected-bg: ${t.selectedBg};
  --selected-text: ${t.selectedText};
  --error: ${t.error};
  --tint-social: ${t.meansTints.social};
  --tint-coding: ${t.meansTints.coding};
  --tint-qa: ${t.meansTints.qa};
  --tint-other: ${t.meansTints.other};
  --font-scale: 1;
  --pad: clamp(16px, 6.4vw, 28px);
  --gap: clamp(14px, 2vh, 24px);
  --font: 'BalooPaaji', -apple-system, system-ui, 'Segoe UI', Roboto, 'Noto Sans', sans-serif;
  --font-strong: 'BalooPaajiSemiBold', 'BalooPaaji', -apple-system, system-ui, sans-serif;
  --fs: calc(1px * var(--font-scale));
}
*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
html, body { margin: 0; padding: 0; background: var(--page-bg); }
body {
  font-family: var(--font);
  color: var(--body);
  font-size: calc(15 * var(--fs));
  line-height: 1.45;
  overflow-wrap: anywhere;
  -webkit-tap-highlight-color: transparent;
  -webkit-user-select: none;
  user-select: none;
}
img, video { max-width: 100%; height: auto; }
a { color: var(--link); }
button { font: inherit; color: inherit; }
:focus-visible { outline: 2px solid var(--link); outline-offset: 2px; }

.page {
  width: 100%;
  max-width: 640px;
  margin: 0 auto;
  padding: calc(var(--pad) * 0.4) var(--pad) calc(var(--pad) + env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  gap: var(--gap);
}

/* ── Hero ─────────────────────────────────────────────────────────────── */
.hero { display: flex; flex-direction: column; gap: 6px; }
.hero-title {
  margin: 0;
  font-family: var(--font-strong);
  font-weight: 600;
  font-size: calc(clamp(20px, 5.6vw, 26px) * var(--font-scale));
  line-height: 1.3;
  color: var(--heading);
}
.hero-desc { margin: 0; font-size: calc(15 * var(--fs)); color: var(--muted); }
.hero-desc a { font-family: var(--font-strong); }
.hero-icon { color: var(--link); display: inline-flex; }
.hero.centered { align-items: center; text-align: center; padding-top: calc(var(--pad) * 0.8); }

/* ── Cards ────────────────────────────────────────────────────────────── */
.card {
  width: 100%;
  background: var(--panel-bg);
  border: 1px solid var(--border);
  border-radius: 16px;
  padding: clamp(14px, 4.2vw, 22px);
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.card-head { display: flex; align-items: center; gap: 12px; }
.card-icon {
  flex: none; width: 44px; height: 44px; border-radius: 50%;
  display: grid; place-items: center;
  background: var(--inset-bg); color: var(--link);
}
.card-title { margin: 0; font-family: var(--font-strong); font-size: calc(17 * var(--fs)); color: var(--heading); }
.card-sub { margin: 0; font-size: calc(13 * var(--fs)); color: var(--muted); }

/* ── Donate widget ────────────────────────────────────────────────────── */
.amount {
  width: 100%;
  border: 1px solid var(--border);
  border-radius: 16px;
  background: var(--card-bg);
  padding: 8px 20px 10px;
  display: flex; justify-content: center; align-items: baseline;
  cursor: text;
  overflow: hidden;
}
.amount:active { opacity: 0.85; }
.figure {
  display: inline-flex; align-items: baseline; justify-content: center;
  max-width: 100%;
  white-space: nowrap;
  color: var(--heading);
  font-family: var(--font);
  font-size: calc(clamp(34px, 13vw, 52px) * var(--font-scale));
  line-height: 1.25;
}
.figure .sym { margin-right: 0.18em; }
.figure .sym.system { font-family: -apple-system, system-ui, Roboto, sans-serif; font-size: 0.82em; }
.figure input {
  font: inherit; color: inherit;
  background: transparent; border: 0; padding: 0; margin: 0;
  outline: none;
  min-width: 1ch;
  width: 1ch;
  field-sizing: content;
  text-align: left;
  caret-color: var(--heading);
  -webkit-user-select: text; user-select: text;
}
.figure input::placeholder { color: var(--muted); opacity: 0.6; }
.figure .per { font-size: 0.36em; color: var(--muted); margin-left: 0.3em; }
.min-notice { margin: -4px 0 0; text-align: center; font-size: calc(13 * var(--fs)); color: var(--error); }

.chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; }
.chip {
  flex: 1 1 auto;
  min-width: 64px;
  padding: 12px 6px;
  border-radius: 8px;
  border: 2px solid var(--border-strong);
  background: transparent;
  color: var(--heading);
  font-weight: 600;
  font-size: calc(16 * var(--fs));
  line-height: 1.2;
  cursor: pointer;
}
.chip .sym.system { font-family: -apple-system, system-ui, Roboto, sans-serif; }
.chip[aria-pressed="true"] { background: var(--selected-bg); border-color: var(--selected-bg); color: var(--selected-text); }

.freq {
  align-self: center;
  max-width: 100%;
  display: flex; flex-wrap: wrap; justify-content: center;
  border: 1px solid var(--border);
  border-radius: 16px;
  overflow: hidden;
}
.freq label {
  flex: 1 1 auto;
  display: flex; align-items: center; justify-content: center; gap: 10px;
  min-height: 48px;
  padding: 12px clamp(10px, 3.6vw, 18px);
  color: var(--muted);
  font-size: calc(15 * var(--fs));
  cursor: pointer;
}
.freq label + label { border-left: 1px solid var(--border); }
.freq input {
  appearance: none; -webkit-appearance: none; margin: 0;
  flex: none; width: 20px; height: 20px; border-radius: 50%;
  border: 2px solid var(--border-strong);
  display: grid; place-items: center;
}
.freq input:checked { border-color: var(--link); }
.freq input:checked::after { content: ''; width: 10px; height: 10px; border-radius: 50%; background: var(--link); }
.freq input:checked + span { color: var(--heading); font-family: var(--font-strong); }

.donate-btn {
  width: 100%;
  display: flex; align-items: center; justify-content: center; gap: 10px;
  border: 0; border-radius: 100px;
  padding: 14px 18px;
  background: var(--selected-bg);
  color: var(--selected-text);
  font-size: calc(22 * var(--fs));
  cursor: pointer;
}
.donate-btn:active { opacity: 0.9; }
.donate-btn:disabled { background: var(--inset-bg); color: var(--muted); cursor: default; }
.tax { margin: 0; padding: 0 8px; text-align: center; font-size: calc(13 * var(--fs)); color: var(--muted); }

/* ── Sections and rows ────────────────────────────────────────────────── */
/* The section headings, rows and footer stack with the page's own gap at
   every width, so a heading never sits flush on the list below it. */
.col-b { display: flex; flex-direction: column; gap: var(--gap); }
.section-title {
  margin: 2px 0 0;
  font-family: var(--font-strong);
  font-weight: 600;
  font-size: calc(18 * var(--fs));
  color: var(--heading);
}
.list { display: flex; flex-direction: column; gap: 12px; }
.row {
  display: flex; align-items: center; gap: 14px;
  width: 100%;
  padding: 14px 16px;
  border-radius: 14px;
  border: 1px solid var(--border);
  background: var(--panel-bg);
  color: var(--heading);
  text-decoration: none;
}
.row:active { opacity: 0.8; }
.row-icon {
  flex: none; width: 40px; height: 40px; border-radius: 50%;
  display: grid; place-items: center;
  color: var(--tint, var(--link));
  background: color-mix(in srgb, var(--tint, var(--link)) 13%, transparent);
}
.row-text { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.row-title { font-family: var(--font-strong); font-size: calc(15.5 * var(--fs)); color: var(--heading); }
.row-sub { font-size: calc(13 * var(--fs)); line-height: 1.3; color: var(--muted); margin-top: 2px; }
.row-trail { flex: none; color: var(--muted); display: inline-flex; }

.intro { margin: 0; font-size: calc(15 * var(--fs)); color: var(--body); }
.para { margin: 0; font-size: calc(15 * var(--fs)); color: var(--body); }
.footer { margin: calc(var(--gap) * 0.6) 0 0; padding: 0 16px; text-align: center; font-size: calc(13 * var(--fs)); color: var(--muted); }

/* ── Wide screens: tablets, phones in landscape ───────────────────────── */
@media (min-width: 840px) {
  .page.two-col {
    max-width: 1040px;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    column-gap: 32px;
    align-items: start;
  }
  .page.two-col > .hero { grid-column: 1 / -1; }
  .page.two-col > .col-a { grid-column: 1; }
  .page.two-col > .col-b { grid-column: 2; }
}
`;
}

export default baseCss;
