/**
 * The script injected into every Seva document BEFORE its own content runs
 * (WebView `injectedJavaScriptBeforeContentLoaded`). It defines
 * `window.SevaApp`, the page's only line to the app — see
 * docs/seva-web-contract.md for the API the backend's HTML may rely on.
 *
 * Requests go out as JSON over ReactNativeWebView.postMessage; answers and
 * events come back through `SevaApp.__resolve` / `SevaApp.__emit`, which the
 * app calls with injectJavaScript.
 *
 * Plain ES5: it runs on every WebView the app supports.
 */
const BRIDGE_TEMPLATE = `
(function () {
  if (window.SevaApp && window.SevaApp.__native) return;
  var listeners = {};
  var pending = {};
  var seq = 0;
  function post(action, payload, id) {
    if (!window.ReactNativeWebView) return;
    window.ReactNativeWebView.postMessage(JSON.stringify({ id: id, action: action, payload: payload || {} }));
  }
  function applyFontScale(ctx) {
    var root = document.documentElement;
    if (root && ctx && ctx.fontScale) root.style.setProperty('--font-scale', String(ctx.fontScale));
  }
  var app = {
    __native: true,
    context: __SEVA_CONTEXT__,
    on: function (event, fn) {
      if (typeof fn !== 'function') return;
      (listeners[event] = listeners[event] || []).push(fn);
    },
    ready: function () { post('ready'); },
    donate: function (p) {
      return new Promise(function (resolve) {
        seq += 1;
        pending[seq] = resolve;
        post('donate', p, seq);
      });
    },
    navigate: function (page) { post('navigate', { page: page }); },
    openUrl: function (url) { post('openUrl', { url: url }); },
    track: function (event, params) { post('track', { event: event, params: params || {} }); },
    __resolve: function (id, result) {
      var fn = pending[id];
      delete pending[id];
      if (fn) fn(result);
    },
    __emit: function (event, data) {
      if (event === 'context') { app.context = data; applyFontScale(data); }
      var fns = listeners[event] || [];
      for (var i = 0; i < fns.length; i++) { try { fns[i](data); } catch (e) {} }
    },
  };
  window.SevaApp = app;
  applyFontScale(app.context);
  document.addEventListener('DOMContentLoaded', function () { applyFontScale(app.context); });
  window.addEventListener('resize', function () {
    app.__emit('resize', { width: window.innerWidth, height: window.innerHeight });
  });
})();
true;
`;

/**
 * JSON for embedding inside a <script>: `</script>` and the two JS line
 * separators cannot appear raw in a script body.
 */
export const safeJson = (value) =>
  JSON.stringify(value ?? {})
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");

/** The bridge, seeded with the context the page sees on its first run. */
export const buildBridgeScript = (context) =>
  // A function replacer: a `$` in the JSON must not be read as a replacement
  // pattern (`$'`, `$&`…), which a string replacement would do.
  BRIDGE_TEMPLATE.replace("__SEVA_CONTEXT__", () => safeJson(context));

/** Script that delivers a later event (a new context) to the running page. */
export const emitScript = (event, data) =>
  `window.SevaApp && window.SevaApp.__emit(${safeJson(event)}, ${safeJson(data)}); true;`;

/** Script that answers one SevaApp request. */
export const resolveScript = (id, result) =>
  `window.SevaApp && window.SevaApp.__resolve(${Number(id) || 0}, ${safeJson(result)}); true;`;

export default buildBridgeScript;
