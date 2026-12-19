// Scrolls a pothi's page to the divider that opens one of its banis, by the
// bani's place in the pothi (see `pothiSectionStart` in ReaderScreen/utils).
// "instant" lands at once; it is for a jump made while the page is changing
// size, which cancels a smooth scroll.
const jumpToPothiBani = (webViewRef, index, behavior = "smooth") => {
  try {
    webViewRef.current?.postMessage(JSON.stringify({ bookmark: `pothi-bani-${index}`, behavior }));
  } catch (_) {
    // the page can already be gone; there is nothing to scroll
  }
};

export default jumpToPothiBani;
