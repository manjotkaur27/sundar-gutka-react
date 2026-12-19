// GENERATED from khalis-users-api src/seva-web/templates/ — the backend's default
// Seva v2 template. Edit there, then re-copy, so the bundled (offline) page and
// the served default stay the same page. See ./index.js.
import { baseCss } from "./baseCss";
import { blockText, hasClass } from "./fragment";
import { ICONS, MEANS_ICONS } from "./icons";
import { detectSocialBrand, socialBadge } from "./socialIcons";
import { WIDGET_SCRIPT } from "./widgetScript";
import { widgetText } from "./widgetStrings";
/**
 * Builds the DEFAULT Seva v2 documents — today's Seva UI as complete,
 * responsive HTML. These are only defaults: a `seva_web_pages` row replaces a
 * document outright with whatever HTML it holds.
 */
const esc = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const attr = (s) => esc(s);
/** Inline segments → HTML; links keep their href for the app to intercept. */
const inline = (segments) =>
  segments
    .map((s) => (s.href ? `<a href="${attr(s.href)}">${esc(s.text)}</a>` : esc(s.text)))
    .join("");
const shell = (lang, tokens, title, body, script) => `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="${tokens.scheme}">
<title>${esc(title)}</title>
<style>${baseCss(tokens)}</style>
</head>
<body>
${body}
<script>${script}</script>
</body>
</html>`;
/** Tells the app the page is up. Every document must call SevaApp.ready(). */
const READY_SCRIPT =
  "(function(){if(window.SevaApp&&window.SevaApp.ready)window.SevaApp.ready();})();";
// ── Main Seva page ─────────────────────────────────────────────────────────
/** One "Other ways to do Seva" row from a v1 `seva-means` block. */
const meansRow = (block) => {
  const link = block.segments.find((s) => s.href);
  const subText = block.segments
    .filter((s) => !s.href)
    .map((s) => s.text)
    .join("")
    .trim();
  const href = link?.href ?? "";
  const target = href.startsWith("seva-means:") ? href.slice("seva-means:".length) : "";
  const page = target.split("?")[0];
  const opensBrowser = /(?:^|[?&])open=/.test(target.split("?")[1] ?? "");
  const key = MEANS_ICONS[page] ? page : "other";
  return `<a class="row" href="${attr(href)}" style="--tint: var(--tint-${key})">
  <span class="row-icon">${MEANS_ICONS[key]}</span>
  <span class="row-text"><span class="row-title">${esc(link?.text ?? blockText(block))}</span>${
    subText ? `<span class="row-sub">${esc(subText)}</span>` : ""
  }</span>
  <span class="row-trail">${opensBrowser ? ICONS.externalLink : ICONS.chevronRight}</span>
</a>`;
};
const donateCard = (lang, cardTitle, cardSub) => {
  const strings = {
    other: widgetText("other", lang),
    minAmount: widgetText("min_amount", lang),
    taxUs: widgetText("tax_us", lang),
    taxNonUs: widgetText("tax_non_us", lang),
  };
  const head =
    cardTitle || cardSub
      ? `<div class="card-head">
    <span class="card-icon">${ICONS.handHeart}</span>
    <div>${cardTitle ? `<p class="card-title">${esc(cardTitle)}</p>` : ""}${
          cardSub ? `<p class="card-sub">${esc(cardSub)}</p>` : ""
        }</div>
  </div>`
      : "";
  return `<section class="card col-a" id="donate" data-strings="${attr(JSON.stringify(strings))}">
  ${head}
  <div class="amount" data-seva="amount" role="button" aria-label="${attr(strings.other)}">
    <span class="figure"><span class="sym" data-seva="symbol"></span><input data-seva="input" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" placeholder="0" aria-label="${attr(
      strings.other
    )}" readonly><span class="per" data-seva="per">/${esc(
    widgetText("per_month", lang)
  )}</span></span>
  </div>
  <p class="min-notice" data-seva="min-notice" aria-live="polite" hidden></p>
  <div class="chips" data-seva="chips"></div>
  <div class="freq" role="radiogroup">
    <label><input type="radio" name="seva-frequency" value="Monthly" checked><span>${esc(
      widgetText("monthly", lang)
    )}</span></label>
    <label><input type="radio" name="seva-frequency" value="One Time"><span>${esc(
      widgetText("one_time", lang)
    )}</span></label>
  </div>
  <button type="button" class="donate-btn" data-seva="donate">${ICONS.donate}<span>${esc(
    widgetText("donate", lang)
  )}</span></button>
  <p class="tax" data-seva="tax" hidden></p>
</section>`;
};
/**
 * The main Seva page. `blocks` is v1's translated fragment (see fragment.ts):
 * the hero, then the "other ways" section and rows. The donate card sits
 * between them, where v1's <!--CARD--> marker put it.
 */
export function buildMainDocument(lang, tokens, blocks, pageTitle) {
  const hero = [];
  const rest = [];
  let rows = [];
  let cardTitle = "";
  let cardSub = "";
  const flushRows = () => {
    if (rows.length) rest.push(`<nav class="list">${rows.join("\n")}</nav>`);
    rows = [];
  };
  for (const b of blocks) {
    if (hasClass(b, "seva-hero-title")) {
      hero.push(`<h1 class="hero-title">${esc(blockText(b))}</h1>`);
    } else if (hasClass(b, "seva-hero-desc")) {
      hero.push(`<p class="hero-desc">${inline(b.segments)}</p>`);
    } else if (hasClass(b, "seva-card-title")) {
      cardTitle = blockText(b);
    } else if (hasClass(b, "seva-card-sub")) {
      cardSub = blockText(b);
    } else if (hasClass(b, "seva-means")) {
      rows.push(meansRow(b));
    } else if (hasClass(b, "seva-section") || b.tag !== "p") {
      flushRows();
      rest.push(`<h2 class="section-title">${esc(blockText(b))}</h2>`);
    } else if (hasClass(b, "seva-footer")) {
      flushRows();
      rest.push(`<p class="footer">${inline(b.segments)}</p>`);
    } else {
      flushRows();
      rest.push(`<p class="para">${inline(b.segments)}</p>`);
    }
  }
  flushRows();
  const body = `<main class="page two-col">
${hero.length ? `<header class="hero">${hero.join("\n")}</header>` : ""}
${donateCard(lang, cardTitle, cardSub)}
<div class="col-b">${rest.join("\n")}</div>
</main>`;
  return shell(lang, tokens, pageTitle, body, WIDGET_SCRIPT);
}
// ── "Seva by other means" sub-pages ────────────────────────────────────────
const linkRow = (block) => {
  const link = block.segments.find((s) => s.href);
  const sub = block.segments
    .filter((s) => !s.href)
    .map((s) => s.text)
    .join("")
    .replace(/^\s*—\s*/, "")
    .trim();
  const badge = socialBadge(detectSocialBrand(link?.href));
  return `<a class="row" href="${attr(link?.href ?? "")}">
  ${badge ? `<span class="row-icon brand">${badge}</span>` : ""}
  <span class="row-text"><span class="row-title">${esc(link?.text ?? blockText(block))}</span>${
    sub ? `<span class="row-sub">${esc(sub)}</span>` : ""
  }</span>
  <span class="row-trail">${ICONS.chevronRight}</span>
</a>`;
};
export function buildMeansDocument(lang, tokens, blocks, pageTitle) {
  const out = [];
  let rows = [];
  let hero = [];
  const flushRows = () => {
    if (rows.length) out.push(`<nav class="list">${rows.join("\n")}</nav>`);
    rows = [];
  };
  const flushHero = () => {
    if (hero.length) {
      out.push(
        `<header class="hero centered"><span class="hero-icon">${ICONS.star}</span>${hero.join(
          "\n"
        )}</header>`
      );
    }
    hero = [];
  };
  for (const b of blocks) {
    if (hasClass(b, "seva-hero-title")) {
      flushRows();
      hero.push(`<h2 class="hero-title">${esc(blockText(b))}</h2>`);
    } else if (hasClass(b, "seva-hero-sub")) {
      hero.push(`<p class="hero-desc">${inline(b.segments)}</p>`);
    } else if (hasClass(b, "seva-link")) {
      flushHero();
      rows.push(linkRow(b));
    } else if (b.tag !== "p") {
      flushHero();
      flushRows();
      out.push(`<h2 class="section-title">${esc(blockText(b))}</h2>`);
    } else if (hasClass(b, "seva-intro")) {
      flushHero();
      flushRows();
      out.push(`<p class="intro">${inline(b.segments)}</p>`);
    } else if (hasClass(b, "seva-footer")) {
      flushHero();
      flushRows();
      out.push(`<p class="footer">${inline(b.segments)}</p>`);
    } else {
      flushHero();
      flushRows();
      out.push(`<p class="para">${inline(b.segments)}</p>`);
    }
  }
  flushHero();
  flushRows();
  const body = `<main class="page">
${out.join("\n")}
</main>`;
  // Brand badges are full-colour artwork: drop the tinted plate behind them.
  const extraCss = "<style>.row-icon.brand{background:transparent;color:var(--heading)}</style>";
  return shell(lang, tokens, pageTitle, extraCss + body, READY_SCRIPT);
}
