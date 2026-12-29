import { Platform } from "react-native";

// `readerTheme` is a resolved reading-theme record (src/theme/reader), not the
// app theme — this script styles only the Bani reading surface.
const script = (readerTheme) => {
  const listener = Platform.OS === "android" ? "document" : "window";
  const body = Platform.OS === "android" ? "document.body" : "window.document.body";
  return `

let autoScrollTimeout;
let autoScrollRAF = null;
let autoScrollSpeed = 0;
// Auto-scroll rate: slider step (1-100) to px/s, straight between these
// points. One straight line from 12 to 200 px/s left the low presets crawling
// (20 was 48 px/s) and the top two hard to tell apart (90 and 100 were 181 and
// 200, a tenth apart). This lifts the low end and spaces the presets
// (20, 40, 70, 90, 100) so each is clearly faster than the one before.
const AUTO_SCROLL_RATE_POINTS = [[1, 20], [20, 70], [40, 100], [70, 140], [90, 175], [100, 240]];
const autoScrollPxPerSecond = (speed) => {
  const points = AUTO_SCROLL_RATE_POINTS;
  const step = Math.min(Math.max(speed, points[0][0]), points[points.length - 1][0]);
  for (let i = 1; i < points.length; i += 1) {
    if (step <= points[i][0]) {
      const [fromStep, fromRate] = points[i - 1];
      const [toStep, toRate] = points[i];
      return fromRate + ((step - fromStep) / (toStep - fromStep)) * (toRate - fromRate);
    }
  }
  return points[points.length - 1][1];
};
let isScrolling;
let isManuallyScrolling = false;
let lastHighlightedElement = null;
// The node currently carrying .sync-enlarged (a .pline span in paragraph mode,
// a content-item div in line mode). Tracked separately from
// lastHighlightedElement so a line change WITHIN one paragraph still scrolls.
let lastEnlargedTarget = null;
let highlightTimeout = null;
let hasReachedEnd = false;
let accumulatedScroll = 0;
let lastFrameTime = 0;
// Timestamp until which programmatic (audio sync) scrolls suppress the show/hide
// header messages. Without this, an audio-driven scrollIntoView fires the scroll
// handler, which mistakes it for a user scroll-down and collapses the nav bar —
// repeatedly and fast on banis with 1–2 word lines — even after the user tapped
// to keep it visible. Audio sync-scroll's resulting scroll-progress messages are
// intentionally NOT suppressed — listening via synced scroll should count toward
// completion the same as manual reading.
let syncScrollUntil = 0;
// Timestamp until which the "resume where you left off" position-restore jump
// suppresses scroll-progress reporting specifically. Separate from
// syncScrollUntil above: that jump must NOT count toward read-completion (it's
// not the user reading this session, just the WebView re-scrolling to a
// previously-saved position on load/refocus), whereas audio sync-scroll must.
let restoreScrollUntil = 0;

// The line a "resume where you left off" jump put at the top, and until when
// its own scroll reports that line. The jump puts the line below the header,
// while a scroll reports the line nearest the very top of the screen — under
// the header, usually the line above. Reporting that saved the position one
// line higher on every open.
let restoredLine = { id: null, until: 0 };

// Whether the page was last seen resting at the very top or the very end of
// the bani. Arriving at either edge brings the bars back ("edge"), once per
// arrival: this is what makes it an arrival rather than every tick spent there.
let wasAtEdge = false;

// Where the reader was before the last reflow: the line at the top of the
// viewport, and how far down the viewport it sat. Captured by the scroll
// handler while the layout is stable, and used by the resize handler to put
// the page back after a rotation.
let lastViewportWidth = window.innerWidth;
let anchorElementId = null;
let anchorViewportTop = 0;
let reflowRestoreTimer = null;

// The active (sync-scroll) line is rendered slightly larger than the rest of
// the bani via the .sync-enlarged class — the scale itself lives in CSS
// (gutkahtml.js), derived from each line's own base size, so the text still
// re-wraps naturally and never clips. Class toggling is deliberate: the
// previous implementation read getComputedStyle(...).fontSize and wrote the
// value back as absolute px, and under Android's textZoom (computed =
// specified × system font scale) every highlight/restore cycle multiplied the
// line by the font scale — lines drifted permanently smaller (scale < 100%)
// or larger (> 100%). A class add/remove has no read-back, so it cannot
// drift, and any stale state is removable by a document-wide sweep.
const clearEnlarged = () => {
  const prev = document.querySelectorAll('.sync-enlarged');
  for (let i = 0; i < prev.length; i++) {
    prev[i].classList.remove('sync-enlarged');
  }
};

// Enlarge ONLY the sung Gurmukhi line: the verse's own .pline span inside a
// merged paragraph (db.js wraps each verse when merging), else the main
// gurmukhi content-item. The div is targeted by data-type, NOT the .gurmukhi
// class — the Punjabi translation div shares that class for its font.
// Transliteration/translation lines never enlarge.
const setEnlarged = (element, sequenceNumber, isParagraphMode) => {
  clearEnlarged();
  if (!element) return null;
  let target = isParagraphMode
    ? element.querySelector('.pline[data-pseq="' + sequenceNumber + '"]')
    : null;
  if (!target) {
    target = element.querySelector('.content-item[data-type="gurmukhi"]');
  }
  if (target) {
    target.classList.add('sync-enlarged');
  }
  return target;
};

// The sung line's highlight comes and goes at once. .text-item fades its
// background (the tuk press and bookmark tints), but the highlight's width is
// not animatable and snaps, so a fade left the colour on the full-width line
// for a moment at every change of line. Reading offsetWidth applies the styles
// with the fade off, before it is turned back on.
const withoutFade = (elements, apply) => {
  const lines = elements.filter(Boolean);
  lines.forEach((el) => { el.style.transition = 'none'; });
  apply();
  void document.body.offsetWidth;
  lines.forEach((el) => { el.style.transition = ''; });
};

// Puts back the styles a line had before it was highlighted.
const restoreLine = (el) => {
  el.style.backgroundColor = el.dataset.origBg || '';
  el.style.width = el.dataset.origWidth || '';
  el.style.margin = el.dataset.origMargin || '';
  el.style.borderRadius = '';
};

const clearAllHighlights = () => {
  if (highlightTimeout != null) {
    clearTimeout(highlightTimeout);
    highlightTimeout = null;
  }
  // Sweep the whole document, independent of lastHighlightedElement
  // bookkeeping — no line can survive a reset enlarged.
  clearEnlarged();
  lastEnlargedTarget = null;
  if (lastHighlightedElement) {
    const line = lastHighlightedElement;
    withoutFade([line], () => restoreLine(line));
    lastHighlightedElement = null;
  }
};

const clearScrollTimeout=()=> {
  if (autoScrollTimeout != null) {
    clearTimeout(autoScrollTimeout);
  }
  autoScrollTimeout = null;
  if (autoScrollRAF != null) {
    cancelAnimationFrame(autoScrollRAF);
    autoScrollRAF = null;
  }
}

let lastScrollFuncTime = 0;
// Tap-vs-scroll bookkeeping: any scroll event during a touch (or momentum that
// is still settling when a new touch lands) disqualifies that touch from being
// treated as a tap.
let scrolledDuringTouch = false;
let lastScrollTime = 0;
// Timestamp of the last programmatic auto-scroll step. Auto-scroll's scrollBy
// fires scroll events just like a finger drag; without excluding them the tap
// gate below sees a "recent scroll" every frame and rejects every tap, so the
// screen can't be tapped while auto-scrolling.
let lastAutoScrollTime = 0;

const scrollFunc=(e)=> {
  // Only user-driven scrolls disqualify a following touch from being a tap.
  // A scroll event fires within a frame of the scrollBy that caused it, so a
  // fresh lastAutoScrollTime means this event is auto-scroll's own motion.
  if (Date.now() - lastAutoScrollTime > 100) {
    scrolledDuringTouch = true;
    lastScrollTime = Date.now();
  }
  // During auto-scroll, throttle this handler to every 300ms
  // to prevent 60fps RAF from triggering 60 expensive DOM queries/sec
  if (autoScrollSpeed > 0) {
    const now = Date.now();
    if (now - lastScrollFuncTime < 300) return;
    lastScrollFuncTime = now;
  }

  // Check if user has reached the end of the document
  const scrollHeight = document.documentElement.scrollHeight;
  const scrollTop = window.scrollY || window.pageYOffset;
  const clientHeight = window.innerHeight;
  const threshold = 50; // pixels from bottom to consider "at end"
  const isAtEnd = scrollTop + clientHeight >= scrollHeight - threshold;
  
  if (isAtEnd && !hasReachedEnd) {
    hasReachedEnd = true;
  } else if (!isAtEnd && hasReachedEnd) {
    // Reset flag when user scrolls away from the end
    hasReachedEnd = false;
  }

  // A rotation resizes the WebView and Chromium reflows the text underneath
  // the scroll offset, so every scroll event between the resize and the
  // restore below describes a position the user never chose. Reporting those
  // overwrote the saved reading position — and near the bottom saved "end",
  // which reopens the bani at the top. Nothing is reported, and no anchor
  // captured, until the new layout is final.
  const reflowing = window.innerWidth !== lastViewportWidth;

  // Report topmost element on both manual and auto-scroll so read context
  // survives background/terminate mid-auto-scroll. The 300ms throttle above
  // keeps this off the 60fps RAF hot path during auto-scroll.
  const reportRestoredLine = restoredLine.id !== null && Date.now() <= restoredLine.until;
  let elementId = null;
  if (!reflowing) elementId = reportRestoredLine ? restoredLine.id : getTopmostElementId();
  const topEl = elementId ? document.getElementById(String(elementId)) : null;
  if (topEl) {
    // WHERE on screen that line sits, so a rotation can put it back in the
    // same place (see the resize handler).
    anchorElementId = String(elementId);
    anchorViewportTop = topEl.getBoundingClientRect().top;
  }
  if (!reflowing) {
    if (elementId && !hasReachedEnd) {
      const seq = topEl ? (topEl.getAttribute("data-sequence") || "") : "";
      window.ReactNativeWebView.postMessage("scroll-elementId-" + elementId + "|seq-" + seq);
    } else if (hasReachedEnd) {
      window.ReactNativeWebView.postMessage("scroll-elementId-null");
    }
    reportPothiBani(topEl, Date.now() > restoreScrollUntil);
  }

  // ── Scroll progress — bridge message on every scroll tick, except during a
  // position-restore jump (see restoreScrollUntil) which isn't genuine reading ──
  var arrivedAtEdge = false;
  if (!reflowing && Date.now() > restoreScrollUntil) {
    var sh = document.documentElement.scrollHeight;
    var ch = window.innerHeight;
    // Exclude the artificial bottom inset (body padding-bottom) from the reading
    // range: it exists only to give the last line room to scroll clear of the
    // nav/audio chrome, not to represent unread content. Without this, a bani
    // whose real content fits on one screen becomes 65px "scrollable" and a
    // stray nudge would report pct 0, undoing its auto-100%; and a longer bani
    // would reach 100% only after scrolling through the blank inset.
    var pb = parseFloat(getComputedStyle(document.body).paddingBottom) || 0;
    var maxScroll = sh - ch - pb;
    if (maxScroll > 0) {
      var pct = (window.scrollY || window.pageYOffset) / maxScroll;
      if (pct < 0) pct = 0;
      if (pct > 1) pct = 1;
      window.ReactNativeWebView.postMessage("scroll-progress-" + pct.toFixed(4));
      // Measured here, behind the same guard as progress, so a position-restore
      // jump or a reflow never counts as reaching the top or the end.
      //
      // The END is where the page can scroll no further, not where pct hits 1.
      // pct stops counting at the bottom inset, so it reaches 1 the moment the
      // last line touches the bottom of the screen — and the nav bar, brought
      // back there, landed on those last lines instead of the blank inset left
      // under them for it. Waiting for the inset to be fully in view puts the
      // returning bars over that gap. 2px of slack for a fractional scrollY, the
      // same the auto-scroll stop uses.
      var y = window.scrollY || window.pageYOffset;
      var atEdge = y <= 0 || y + ch >= sh - 2;
      arrivedAtEdge = atEdge && !wasAtEdge;
      wasAtEdge = atEdge;
    }
  }

  if (typeof scrollFunc.y == "undefined") {
    scrollFunc.y = window.pageYOffset;
  }
  // A reflow moves the page under the reader without them touching it, and the
  // delta it produces reads as a deliberate scroll up — which brought the bars
  // back every time the phone was rotated, and took the progress track up with
  // them onto a nav bar the reader had hidden.
  if (arrivedAtEdge) {
    // Reaching the top or the end of the bani shows the header and nav bar,
    // in place of this tick's hide or show — scrolling down onto the last line
    // would otherwise hide them at exactly the moment the reader is done.
    // Posted during auto-scroll too, which stops at the end with the bars up.
    window.ReactNativeWebView.postMessage("edge");
  } else if (!reflowing && autoScrollSpeed == 0 && Date.now() > syncScrollUntil) {
    let diffY = scrollFunc.y - window.pageYOffset;
    // Scroll direction drives the bars: scrolling DOWN hides them, scrolling UP
    // restores them together. (A tap also toggles — see the touch handlers
    // below.) The syncScrollUntil guard keeps audio-sync/position-restore
    // scrolls from flickering the bars.
    if (diffY < -3) {
      // Scroll down — except while resting at the end, where a last settling
      // tick would take away the bars "edge" has just brought back. Scrolling
      // through the bottom inset on the way there still hides them: the bars
      // come back only once the inset is fully in view.
      if (!wasAtEdge) window.ReactNativeWebView.postMessage("hide");
    } else if (diffY > 3) {
      // Scroll up
      window.ReactNativeWebView.postMessage("show");
    }
  }
  scrollFunc.y = window.pageYOffset;
}

// A whole pothi read as one page: each bani is a .pothi-bani section (see
// loadHTML). The Reader credits each bani's reading separately, so it is told
// which bani the line at the top of the page belongs to, and — on a scroll the
// reader made, never a position restore — whether that bani's last line is on
// screen. Each is posted only when it changes. A single bani has no sections,
// and nothing is posted.
let lastPothiBaniId = null;
let lastPothiEndVisible = null;
const reportPothiBani = (topEl, isGenuineScroll) => {
  const section = topEl && topEl.closest ? topEl.closest(".pothi-bani[data-bani]") : null;
  if (!section) return;
  const baniId = section.getAttribute("data-bani");
  if (baniId !== lastPothiBaniId) {
    lastPothiBaniId = baniId;
    lastPothiEndVisible = null;
    window.ReactNativeWebView.postMessage("pothi-bani-" + baniId);
  }
  if (!isGenuineScroll) return;
  const endVisible = section.getBoundingClientRect().bottom <= window.innerHeight;
  if (endVisible !== lastPothiEndVisible) {
    lastPothiEndVisible = endVisible;
    window.ReactNativeWebView.postMessage("pothi-end-" + baniId + "-" + (endVisible ? 1 : 0));
  }
};

const getTopmostElementId=()=> {
  const viewportTop = window.pageYOffset;
  const viewportBottom = viewportTop + window.innerHeight;
  const viewportCenter = viewportTop + (window.innerHeight / 2);
  
  // Get all text items
  const textItems = document.querySelectorAll('.text-item[id]');
  
  let topmostElement = null;
  let minDistance = Infinity;
  
  // Find the element closest to the top of the viewport
  for (let i = 0; i < textItems.length; i++) {
    const element = textItems[i];
    const rect = element.getBoundingClientRect();
    const elementTop = rect.top + window.pageYOffset;
    const elementBottom = elementTop + rect.height;
    
    // Check if element is visible in viewport
    if (elementBottom >= viewportTop && elementTop <= viewportBottom) {
      // Calculate distance from viewport top
      const distance = Math.abs(elementTop - viewportTop);
      if (distance < minDistance) {
        minDistance = distance;
        topmostElement = element;
      }
    }
  }
  
  // If no element found in viewport, find the closest element above viewport
  if (!topmostElement) {
    for (let i = textItems.length - 1; i >= 0; i--) {
      const element = textItems[i];
      const rect = element.getBoundingClientRect();
      const elementTop = rect.top + window.pageYOffset;
      
      if (elementTop < viewportCenter) {
        topmostElement = element;
        break;
      }
    }
  }
  
  // Fallback: if still no element, use first element
  if (!topmostElement && textItems.length > 0) {
    topmostElement = textItems[0];
  }
  
  return topmostElement ? topmostElement.id : null;
}

const fadeInEffect = () => {
  let fadeTarget = ${body};
  fadeTarget.style.opacity = 0;
  let fadeVal = 0;
  let fadeEffect = setInterval(() => {
    if (fadeVal < 1) {
      fadeVal = Number(fadeVal) + 0.1;
      fadeTarget.style.opacity = fadeVal;
    } else {
      fadeTarget.style.opacity = 1;
      clearInterval(fadeEffect);
    }
  }, 100);
};
const setAutoScroll=()=> {
  // Cancel any existing animation
  clearScrollTimeout();

  if (autoScrollSpeed <= 0) return;

  lastFrameTime = performance.now();
  accumulatedScroll = 0;

  const scrollStep = (currentTime) => {
    if (autoScrollSpeed <= 0) {
      autoScrollRAF = null;
      return;
    }

    // Stop at bottom
    const scrollHeight = document.documentElement.scrollHeight;
    const scrollTop = window.scrollY || window.pageYOffset;
    const clientHeight = window.innerHeight;
    if (scrollTop + clientHeight >= scrollHeight - 2) {
      autoScrollRAF = null;
      return;
    }

    if (!isManuallyScrolling) {
      // Compute from live autoScrollSpeed so speed changes take effect immediately.
      const pxPerSecond = autoScrollPxPerSecond(autoScrollSpeed);
      const deltaMs = currentTime - lastFrameTime;
      // Cap delta to prevent huge jumps after tab switch
      const deltaSec = Math.min(deltaMs / 1000, 0.05);
      accumulatedScroll += pxPerSecond * deltaSec;

      if (accumulatedScroll >= 1) {
        const px = Math.floor(accumulatedScroll);
        // Mark this as a programmatic scroll so scrollFunc doesn't count the
        // resulting scroll event as user activity that would block tap-to-toggle.
        lastAutoScrollTime = Date.now();
        window.scrollBy(0, px);
        accumulatedScroll -= px;
      }
    }

    lastFrameTime = currentTime;
    autoScrollRAF = requestAnimationFrame(scrollStep);
  };

  autoScrollRAF = requestAnimationFrame(scrollStep);
}

// Rotation: put the reader back where they were.
//
// Nothing reloads on rotation — the WebView is resized and Chromium reflows
// the text, so the document's height changes (landscape lines are about twice
// as wide, so the page is roughly half as tall) while the scroll offset in
// pixels stays as it was. That offset means a different place in the new
// layout, which is what threw the page down the bani.
//
// This used to run off "orientationchange" with a 50ms timeout, which fires
// BEFORE the new geometry exists: it measured the top line against a viewport
// mid-resize and smooth-scrolled to a target computed from the old layout. So
// each rotation displaced the page by a different amount — sometimes none,
// which is why it looked intermittent — and repeated rotations compounded it.
//
// The reflow is done when "resize" reports a new width. The anchor was
// captured by the scroll handler BEFORE it, so it describes where the user
// actually was. The restore is an instant scroll, not a smooth one: an
// animation runs over a layout that is still settling and lands elsewhere
// again.
const restoreAfterReflow = () => {
  reflowRestoreTimer = null;
  lastViewportWidth = window.innerWidth;
  const element = anchorElementId ? document.getElementById(anchorElementId) : null;
  if (!element) return;
  // The captured offset belongs to the old viewport; landscape is much
  // shorter, so clamp it into the new one. A line that began above the
  // viewport (offset < 0) is put at the top rather than scrolled past.
  const limit = Math.max(window.innerHeight - 40, 0);
  const offset = Math.min(Math.max(anchorViewportTop, 0), limit);
  const documentTop =
    element.getBoundingClientRect().top + (window.scrollY || window.pageYOffset);
  // Same suppressions as the load-time restore: this jump is not the user
  // reading, and must not toggle the nav bars.
  syncScrollUntil = Date.now() + 700;
  restoreScrollUntil = Date.now() + 700;
  window.scrollTo(0, Math.max(documentTop - offset, 0));
};

window.addEventListener(
  "resize",
  () => {
    // Only a width change re-wraps the text. Height alone changes for reasons
    // that reflow nothing.
    if (window.innerWidth === lastViewportWidth) return;
    if (reflowRestoreTimer) clearTimeout(reflowRestoreTimer);
    // Debounced: a rotation fires several resize events. Two frames after the
    // last one, the new layout is final.
    reflowRestoreTimer = setTimeout(() => {
      requestAnimationFrame(() => {
        requestAnimationFrame(restoreAfterReflow);
      });
    }, 120);
  },
  false
);

${listener}.onload = () => {
  // Gated on the READING theme's base, not the app's: a dark reading theme needs
  // the same first-paint fade whether or not the app itself is in light mode.
  if (${readerTheme.base === "dark"}) {
  //fade event
fadeInEffect();
}
}


//  Listen for scroll events
${listener}.addEventListener(
  "scroll",
  (event)=> {
    // Clear our timeout throughout the scroll
    window.clearTimeout(isScrolling);
    // Set a timeout to run after scrolling ends
    isScrolling = setTimeout( ()=> {
      isManuallyScrolling = false;
    }, 300);
  },
  false
);



${listener}.onscroll = scrollFunc;

// Touch events for auto-scroll handling + tap detection.
let wasAutoScrolling = false;
// Tap detection: a touch that ends without meaningful movement is a tap and
// toggles the bars. A touch that moves (a scroll) never toggles — scrolling
// only hides (see scrollFunc). This keeps scroll gestures from flipping the
// bars, while a genuine tap still shows or hides them.
let tapStartX = 0;
let tapStartY = 0;
let tapStartTime = 0;
let tapMoved = false;
const TAP_MOVE_THRESHOLD = 10; // px
const resumeAutoScroll = () => {
  isManuallyScrolling = false;
  // Resume auto-scroll if it was active before touch
  if (wasAutoScrolling && autoScrollSpeed !== 0 && autoScrollRAF == null) {
    wasAutoScrolling = false;
    setAutoScroll();
  }
};
let longPressTimer = null;
let pressHighlightTimer = null;
let activePressEl = null;
let longPressTriggered = false;
const LONG_PRESS_DURATION_MS = 500;
const PRESS_HIGHLIGHT_DELAY_MS = 140;

const clearPressHighlight = () => {
  if (pressHighlightTimer !== null) {
    clearTimeout(pressHighlightTimer);
    pressHighlightTimer = null;
  }
  if (activePressEl) {
    activePressEl.classList.remove("tuk-pressing");
    activePressEl = null;
  }
};

const cancelLongPress = () => {
  if (longPressTimer !== null) {
    clearTimeout(longPressTimer);
    longPressTimer = null;
  }
  clearPressHighlight();
};

const cleanText = (el) => {
  if (!el) return "";
  const raw = (el.textContent || "").replace(/\\s+/g, " ").trim();
  return raw.length > 140 ? raw.slice(0, 140) + "..." : raw;
};

const extractTukPayload = (textItem, pline, target) => {
  const gurbaniEl =
    pline ||
    (textItem &&
      (textItem.querySelector('[data-type="gurmukhi"]') ||
        textItem.querySelector(".content-item"))) ||
    textItem;
  const gurbaniText = cleanText(gurbaniEl);
  let translationText = "";
  // A paragraph's translation is one merged string with no per-verse
  // boundaries, so none of it can honestly be attributed to a single verse.
  if (textItem && !pline) {
    const pressedSub =
      target && target.closest
        ? target.closest('[data-type="translation"], [data-type="transliteration"]')
        : null;
    if (pressedSub) {
      translationText = cleanText(pressedSub);
    } else {
      const firstSub = textItem.querySelector('[data-type="translation"]');
      if (firstSub) translationText = cleanText(firstSub);
    }
  }
  return { gurbaniText, translationText };
};

${listener}.addEventListener("touchstart", (e)=> {
  // Any touch on the reading area is "activity" — restarts the idle countdown
  // that auto-hides the bars during auto-scroll / audio playback.
  window.ReactNativeWebView.postMessage("activity");
  if (autoScrollSpeed !== 0) {
    wasAutoScrolling = true;
    clearScrollTimeout();
  }
  tapMoved = false;
  scrolledDuringTouch = false;
  longPressTriggered = false;
  cancelLongPress();
  tapStartTime = Date.now();
  if (e.touches && e.touches.length > 0) {
    tapStartX = e.touches[0].clientX;
    tapStartY = e.touches[0].clientY;
  }
  // Long press to save a Tuk is switched off for now: the whole press
  // (the tint while a line is held, and the "tukLongPress" message to the
  // Reader) is commented out below. Taps and scrolling do not depend on it.
  // To bring it back, uncomment this block.
  /*
  const target = e.target && e.target.closest ? e.target : null;
  const textItem = target ? target.closest(".text-item[id]") : null;
  if (textItem) {
    // In paragraph mode a Tuk is one verse of the paragraph: the pressed verse,
    // or the paragraph's first when the press lands outside the Gurmukhi.
    // Either way it is named by the verse's own row ID, as in line mode.
    const pline =
      target.closest(".pline[data-id]") || textItem.querySelector(".pline[data-id]");
    const pressedEl = pline || textItem;
    const elementId = pline ? pline.getAttribute("data-id") : textItem.id;
    const sequence =
      (pline ? pline.getAttribute("data-pseq") : textItem.getAttribute("data-sequence")) || "";
    const { gurbaniText, translationText } = extractTukPayload(textItem, pline, target);
    // Which bani the line is in, when a whole pothi is on the page; null for a
    // single bani, where the Reader already knows.
    const pothiSection = textItem.closest(".pothi-bani[data-bani]");
    const baniId = pothiSection ? pothiSection.getAttribute("data-bani") : null;
    activePressEl = pressedEl;
    pressHighlightTimer = setTimeout(() => {
      pressHighlightTimer = null;
      if (!tapMoved && !scrolledDuringTouch && activePressEl) {
        activePressEl.classList.add("tuk-pressing");
      }
    }, PRESS_HIGHLIGHT_DELAY_MS);
    longPressTimer = setTimeout(() => {
      longPressTimer = null;
      if (!tapMoved && !scrolledDuringTouch) {
        longPressTriggered = true;
        pressedEl.classList.add("tuk-pressing");
        setTimeout(() => {
          pressedEl.classList.remove("tuk-pressing");
        }, 450);
        window.ReactNativeWebView.postMessage(
          JSON.stringify({
            type: "tukLongPress",
            elementId,
            baniId,
            sequence,
            tukText: gurbaniText,
            translationText,
          })
        );
      }
    }, LONG_PRESS_DURATION_MS);
  }
  */
});
${listener}.addEventListener("touchmove", (e)=> {
  isManuallyScrolling = true;
  if (!tapMoved && e.touches && e.touches.length > 0) {
    const dx = Math.abs(e.touches[0].clientX - tapStartX);
    const dy = Math.abs(e.touches[0].clientY - tapStartY);
    if (dx > TAP_MOVE_THRESHOLD || dy > TAP_MOVE_THRESHOLD) {
      tapMoved = true;
      cancelLongPress();
    }
  }
});
${listener}.addEventListener("touchend", ()=> {
  cancelLongPress();
  // A tap toggles the bars. It must be: quick, without finger movement, with no
  // scroll event during the touch, and not landing on still-settling momentum
  // (a tap-to-stop-scroll gesture). Any of these means it was a scroll, not a tap.
  const now = Date.now();
  const isTap =
    !longPressTriggered &&
    !tapMoved &&
    !scrolledDuringTouch &&
    (now - tapStartTime) < 300 &&
    (now - lastScrollTime) > 200;
  if (isTap) {
    window.ReactNativeWebView.postMessage("toggle");
  }
  resumeAutoScroll();
});
${listener}.addEventListener("touchcancel", () => {
  cancelLongPress();
  resumeAutoScroll();
});

${listener}.addEventListener(
  "message",
  (event)=> {
    const message = JSON.parse(event.data);

    if (message.hasOwnProperty("bookmark")) {
      const bookmarkId = String(message.bookmark);
      let element = document.getElementById(bookmarkId);
      let scrollTarget = element;
      // In paragraph mode a verse inside a paragraph has no element id of its
      // own; its .pline span carries the row ID instead.
      if (!element) {
        scrollTarget = document.querySelector('.pline[data-id="' + bookmarkId + '"]');
        element = scrollTarget && scrollTarget.closest(".text-item");
      }
      if(!element){
        return;
      }
        // Manually scroll to the bookmarked element because location.hash is unreliable inside WebView HTML.
        // "instant" lands at once, for a jump made while the page is being resized, which cancels a smooth scroll.
        // A tapped bookmark is centred, clear of the header and bottom bar; a bani's title goes to the top.
      scrollTarget.scrollIntoView({
        behavior: message.behavior === "instant" ? "auto" : "smooth",
        block: message.block === "center" ? "center" : "start",
        inline: "nearest"
      });
      const sequenceStringNormal=element.getAttribute("data-sequence");
      const sequenceStringParagraph=element.getAttribute("data-sequences");
      const sequenceString = sequenceStringNormal ? sequenceStringNormal : sequenceStringParagraph;
      window.ReactNativeWebView.postMessage("sequenceString-" + sequenceString);
      window.ReactNativeWebView.postMessage("hide");
    }
    if (Array.isArray(message.bookmarkedTuks)) {
      var savedSet = new Set(message.bookmarkedTuks.map(String));
      // A paragraph is marked verse by verse, never as a whole: its own id is
      // only its first verse's, and marking it would claim every verse in it.
      var allTuks = document.querySelectorAll(".text-item[id]");
      for (var bi = 0; bi < allTuks.length; bi += 1) {
        var el = allTuks[bi];
        var isParagraph = el.querySelector(".pline[data-id]") !== null;
        el.classList.toggle("tuk-bookmarked", !isParagraph && savedSet.has(String(el.id)));
      }
      var allVerses = document.querySelectorAll(".pline[data-id]");
      for (var vi = 0; vi < allVerses.length; vi += 1) {
        var verse = allVerses[vi];
        verse.classList.toggle("tuk-bookmarked", savedSet.has(verse.getAttribute("data-id")));
      }
      return;
    }
    if (message.hasOwnProperty("action") && message.action === "setBottomInset") {
      // Bottom inset so the last line can scroll clear of the audio player / nav
      // bar, which overlay the bottom of the WebView viewport when the bars are
      // visible. Applied as body padding-bottom (in CSS px ~= dp) rather than
      // baked into the HTML, so toggling audio never reloads/reflows the page.
      var inset = parseFloat(message.value);
      if (!isNaN(inset) && inset >= 0) {
        document.body.style.paddingBottom = inset + "px";
      }
      return;
    }
    if (message.hasOwnProperty("action") && message.action === "setTopMargin") {
      // A foldable's page margin follows the top inset, which changes when the
      // phone is folded or unfolded. Applied here rather than baked into the
      // HTML, because rebuilding the HTML reloads the page and loses the
      // reader's line. The margin sits above every line, so the page scrolls by
      // the same amount it grew and the text stays exactly where it was.
      var nextMargin = parseFloat(message.value);
      var prevMargin = parseFloat(getComputedStyle(document.body).marginTop) || 0;
      if (!isNaN(nextMargin) && nextMargin >= 0 && nextMargin !== prevMargin) {
        document.body.style.marginTop = nextMargin + "px";
        if ((window.scrollY || window.pageYOffset) > 0) {
          // Not the user reading, and must not toggle the nav bars.
          syncScrollUntil = Date.now() + 700;
          restoreScrollUntil = Date.now() + 700;
          window.scrollBy(0, nextMargin - prevMargin);
        }
      }
      return;
    }
    if (message.hasOwnProperty("resetHighlight")) {
      clearAllHighlights();
    }
    if (message.hasOwnProperty("freezeHighlight")) {
      if (highlightTimeout != null) {
        clearTimeout(highlightTimeout);
        highlightTimeout = null;
      }
    }
    if (message.hasOwnProperty("autoScroll")) {
      autoScrollSpeed = message.autoScroll;
      if (autoScrollRAF == null) {
        setAutoScroll();
      }
    }
      // Handle scroll to saved element or position
    if (message.hasOwnProperty("action") && message.action === "scrollToPosition") {
      let element = null;
      if (message.elementId) {
        const restoreId = String(message.elementId);
        // In paragraph mode a saved line is a verse inside a paragraph; its
        // .pline span carries the row ID, so the page opens at that verse.
        element = document.getElementById(restoreId)
               || document.querySelector('.pline[data-id="' + restoreId + '"]');
      }
      // Where the reader last scrolled to, sent with a saved line.
      const fallback = message.fallback;
      let fallbackElement = null;
      if (fallback && fallback.elementId) {
        fallbackElement = document.getElementById(String(fallback.elementId));
      }
      if (!fallbackElement && fallback && fallback.sequence) {
        const fallbackSeq = parseInt(fallback.sequence, 10);
        if (Number.isInteger(fallbackSeq) && fallbackSeq > 0) {
          fallbackElement = document.querySelector('[data-sequences*="|' + fallbackSeq + '|"]')
                 || document.querySelector('[data-sequence="' + fallbackSeq + '"]');
        }
      }
      // Read to the end: the reader left off at the page's last line, and the
      // page opens scrolled right to its end.
      const fallbackAtEnd = Boolean(!fallbackElement && fallback && fallback.atEnd);
      if (fallbackAtEnd) {
        const lines = document.querySelectorAll(".text-item[id]");
        fallbackElement = lines.length ? lines[lines.length - 1] : null;
      }
      // The saved line opens only if the reader left off above it. Left off
      // further down, the page opens where they were, as it does with no saved
      // line. A paragraph holding the saved line counts as above it.
      let leftOffBelow = false;
      if (message.center && element && fallbackElement) {
        const relation = element.compareDocumentPosition(fallbackElement);
        leftOffBelow = Boolean(relation & Node.DOCUMENT_POSITION_FOLLOWING)
          && !(relation & Node.DOCUMENT_POSITION_CONTAINED_BY);
      }
      if (leftOffBelow) element = fallbackElement;
      // Only the saved line itself is centred; the reader's own place goes
      // back to the top of the screen.
      const centerOnElement = Boolean(message.center && element && !leftOffBelow);
      // Fallback: locate by sequence so toggling paragraph mode mid-read
      // still restores position even though DOM ids changed.
      if (!element && message.sequence) {
        const seq = parseInt(message.sequence, 10);
        if (Number.isInteger(seq) && seq > 0) {
          element = document.querySelector('[data-sequences*="|' + seq + '|"]')
                 || document.querySelector('[data-sequence="' + seq + '"]');
        }
      }
      // A saved line this page does not have (its bani's length changed, say):
      // where the reader last scrolled to takes over.
      if (!element) element = fallbackElement;
      if (element) {
        // Programmatic position-restore — suppress the show/hide nav toggle
        // AND (separately) the scroll-progress completion tracking, since this
        // jump reflects a PREVIOUS session's position, not genuine reading now.
        syncScrollUntil = Date.now() + 700;
        restoreScrollUntil = Date.now() + 700;
        // The room kept below the last line for the bottom bar (see
        // setBottomInset), in place before measuring so a line near the end
        // can scroll as far up as it will once the page has settled.
        var restoreInset = parseFloat(message.bottomInset);
        if (!isNaN(restoreInset) && restoreInset >= 0) {
          document.body.style.paddingBottom = restoreInset + "px";
        }
        const openAtEnd = fallbackAtEnd && !centerOnElement && element === fallbackElement;
        // A line put at the top is reported as it is, not re-measured (see
        // restoredLine). A centred saved line is reported as measured: the line
        // at the top then is above it, which keeps the saved line in charge.
        // The end is measured too, so it is reported as the end again.
        const restoredRow = !centerOnElement && !openAtEnd && element.closest
          ? element.closest(".text-item[id]")
          : null;
        restoredLine = { id: restoredRow ? restoredRow.id : null, until: Date.now() + 700 };
        if (openAtEnd) {
          window.scrollTo(0, document.documentElement.scrollHeight);
        } else {
          // A saved line is centred, clear of the header and bottom bar, as a
          // tapped bookmark is (see the bookmark message above).
          element.scrollIntoView({
            behavior: "auto",
            block: centerOnElement ? "center" : "start",
            inline: "nearest"
          });
          // The header FLOATS over the page, so "top of the viewport" is behind it.
          // Without this the restored line landed underneath the header and the
          // only way to see it was to scroll back up — which is what made a bani
          // look like it had opened part-scrolled.
          if (!centerOnElement && message.topInset) {
            window.scrollBy(0, -message.topInset);
          }
        }
        // The normal scroll-progress report above is suppressed during
        // restoreScrollUntil (a restore isn't genuine reading), which also leaves
        // the visual progress bar empty despite the restored scroll position.
        // Emit the restored position on a SEPARATE channel so RN fills the bar to
        // match WITHOUT counting it toward completion. rAF lets the jump settle
        // so scrollY is accurate.
        requestAnimationFrame(function () {
          var sh = document.documentElement.scrollHeight;
          var ch = window.innerHeight;
          var pb = parseFloat(getComputedStyle(document.body).paddingBottom) || 0;
          var maxScroll = sh - ch - pb;
          if (maxScroll > 0) {
            var rpct = (window.scrollY || window.pageYOffset) / maxScroll;
            if (rpct < 0) rpct = 0;
            if (rpct > 1) rpct = 1;
            window.ReactNativeWebView.postMessage("scroll-progress-restore-" + rpct.toFixed(4));
          }
        });
      }
      return;
    }
      // Handle sync scroll to sequence
    if (message.hasOwnProperty("action") && message.action === "scrollToSequence") {
      // Sanitize and validate sequence number
      const sequenceNumber = parseInt(message.sequence, 10);
      const isParagraphMode = message.isParagraphMode;
      const timeOut = message.timeout;
      
      // Validate that it's a valid positive integer
      if (!Number.isInteger(sequenceNumber) || sequenceNumber < 1) {
        return;
      }
      
      let element = null;

      // A pothi holds several banis, each numbering its lines from 1, so the
      // line is looked for only inside the playing bani's section. A single
      // bani sends no bani and is searched whole, as before.
      const baniNumber = parseInt(message.bani, 10);
      const scope = Number.isInteger(baniNumber) ? '.pothi-bani[data-bani="' + baniNumber + '"] ' : '';

      if (isParagraphMode) {
        // Use CSS selector trick with pipe delimiters for instant match
        element = document.querySelector(scope + '[data-sequences*="|' + sequenceNumber + '|"]');
      } else {
        element = document.querySelector(scope + '[data-sequence="' + sequenceNumber + '"]');
      }
      
      if (element) {
        // Find the gurmukhi div within the element
        const gurmukhiDiv = element.querySelector('.gurmukhi') || element;
        
        // Check if this is the same element as last time
        const isSameElement = lastHighlightedElement === element;
        
        // Clear previous highlight timeout if exists
        if (highlightTimeout) {
          clearTimeout(highlightTimeout);
          highlightTimeout = null;
        }
        
        // The previous element, when it is a different one (its enlarged line
        // is cleared by the sweep inside setEnlarged below).
        const previous = isSameElement ? null : lastHighlightedElement;

        // Only snapshot original styles the first time this element is highlighted.
        // Re-highlighting the same element (e.g. multiple sequences in one paragraph)
        // must NOT overwrite origBg — it would capture the highlight colour and make
        // clearAllHighlights restore to the highlight colour instead of transparent.
        if (!isSameElement) {
          element.dataset.origBg = element.style.backgroundColor;
          element.dataset.origWidth = element.style.width;
          element.dataset.origMargin = element.style.margin;
        }

        withoutFade([previous, element], () => {
          if (previous) restoreLine(previous);

          // Apply highlight
          element.style.backgroundColor = "${readerTheme.highlight.color}";
          element.style.borderRadius = "15px";
          element.style.width = "fit-content";

          // Preserve alignment when using fit-content. The alignment class lives on
          // the inner gurmukhi div, not on the outer .text-item (element).
          if (gurmukhiDiv.classList.contains("center")) {
            element.style.margin = "0 auto";
          } else if (gurmukhiDiv.classList.contains("right")) {
            element.style.marginLeft = "auto";
            element.style.marginRight = "0";
          }
        });

        // Enlarge ONLY the sung line — BEFORE scrolling, so the centering math
        // sees the final (highlighted + enlarged) layout.
        const enlarged = setEnlarged(element, sequenceNumber, isParagraphMode);
        const scrollTarget = enlarged || gurmukhiDiv;

        // Scroll whenever the SUNG LINE changes — including line changes within
        // one merged paragraph (.pline target). The old element-level check
        // centered a long paragraph once and later lines could sit off-screen.
        if (scrollTarget !== lastEnlargedTarget) {
          // Programmatic sync-scroll — suppress scrollFunc's show/hide so the
          // nav bar the user chose to keep visible isn't collapsed by it.
          syncScrollUntil = Date.now() + 700;
          const behavior = message.behavior === "smooth" ? "smooth" : "auto";
          scrollTarget.scrollIntoView({
            behavior: behavior,
            block: "center",
            inline: "nearest"
          });
        }
        lastEnlargedTarget = scrollTarget;

        // Store current element
        lastHighlightedElement = element;

        // Remove highlight after timeout
        highlightTimeout = setTimeout(()=> {
          clearEnlarged();
          lastEnlargedTarget = null;
          withoutFade([element], () => restoreLine(element));
          highlightTimeout = null;
        }, timeOut);
      }
    }
  },
  false
);
      `;
};
export default script;
