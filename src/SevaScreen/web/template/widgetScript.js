// GENERATED from khalis-users-api src/seva-web/templates/ — the backend's default
// Seva v2 template. Edit there, then re-copy, so the bundled (offline) page and
// the served default stay the same page. See ./index.js.
/**
 * The donate widget's behaviour in the default Seva v2 document.
 *
 * It only ever TALKS to the app through `window.SevaApp` (injected by the app
 * before the page loads — see docs/seva-web-contract.md in sundar-gutka-react).
 * It never builds a payment URL: `SevaApp.donate()` hands the LOCAL amount to
 * the app, which converts it to USD, re-checks the minimum and opens Qgiv
 * itself. The page's own checks are for feedback only.
 *
 * Plain ES5 inside a string so it runs on every WebView the app supports.
 */
export const WIDGET_SCRIPT = `
(function () {
  var root = document.getElementById('donate');
  if (!root) return;

  // A stub so the page still works when opened outside the app (a desktop
  // browser while editing the HTML): nothing is charged, actions are logged.
  var app = window.SevaApp || {
    context: {},
    on: function () {},
    ready: function () {},
    donate: function (p) { console.log('[SevaApp stub] donate', p); return Promise.resolve({ ok: true }); },
    track: function (e, p) { console.log('[SevaApp stub] track', e, p); },
  };

  var S = {};
  try { S = JSON.parse(root.getAttribute('data-strings') || '{}'); } catch (e) {}

  var el = {
    amount: root.querySelector('[data-seva="amount"]'),
    sym: root.querySelector('[data-seva="symbol"]'),
    input: root.querySelector('[data-seva="input"]'),
    per: root.querySelector('[data-seva="per"]'),
    notice: root.querySelector('[data-seva="min-notice"]'),
    chips: root.querySelector('[data-seva="chips"]'),
    btn: root.querySelector('[data-seva="donate"]'),
    tax: root.querySelector('[data-seva="tax"]'),
    radios: root.querySelectorAll('input[name="seva-frequency"]'),
  };

  var state = { amount: null, other: false, custom: '', freq: 'Monthly', below: false, ready: false, code: null };

  function ctx() { return app.context || {}; }
  function currency() {
    var c = ctx().currency || {};
    var presets = c.presets && c.presets.length ? c.presets : [10, 50, 100];
    return { code: c.code || 'USD', symbol: c.symbol || '$', presets: presets, min: Number(c.min) || 1 };
  }
  function group(n) {
    return String(Math.round(Number(n) || 0)).replace(/\\B(?=(\\d{3})+(?!\\d))/g, ',');
  }
  function localAmount() { return state.other ? Number(state.custom || 0) : Number(state.amount || 0); }
  function symbolClass(code) { return code === 'INR' ? 'sym system' : 'sym'; }

  function renderChips() {
    var c = currency();
    var html = '';
    for (var i = 0; i < c.presets.length; i++) {
      var v = c.presets[i];
      var on = !state.other && Number(state.amount) === Number(v);
      html += '<button type="button" class="chip" data-amount="' + v + '" aria-pressed="' + on + '">' +
        '<span class="' + symbolClass(c.code) + '">' + c.symbol + '</span>' + group(v) + '</button>';
    }
    html += '<button type="button" class="chip" data-amount="other" aria-pressed="' + state.other + '">' + (S.other || 'Other') + '</button>';
    el.chips.innerHTML = html;
  }

  function render() {
    var c = currency();
    el.sym.className = symbolClass(c.code);
    el.sym.textContent = c.symbol;
    if (state.other) {
      el.input.readOnly = false;
      if (el.input.value !== state.custom) el.input.value = state.custom;
    } else {
      el.input.readOnly = true;
      el.input.value = group(state.amount);
    }
    // field-sizing: content handles the width where supported; this is the fallback.
    el.input.style.width = Math.max(1, (el.input.value || el.input.placeholder || '0').length) + 'ch';
    el.per.hidden = state.freq !== 'Monthly';

    var amount = localAmount();
    var below = amount > 0 && amount < c.min;
    el.notice.hidden = !below;
    if (below) {
      el.notice.textContent = (S.minAmount || 'Minimum is {amount}').replace('{amount}', c.symbol + group(c.min));
    }
    if (below && !state.below) {
      app.track('below_minimum', { amount: amount, is_custom: state.other });
    }
    state.below = below;
    el.btn.disabled = !(amount > 0) || below;

    var tax = ctx().tax || {};
    var taxText = tax.show ? (tax.isUS ? S.taxUs : S.taxNonUs) : '';
    el.tax.textContent = taxText || '';
    el.tax.hidden = !taxText;

    renderChips();
  }

  function selectPreset(v) {
    state.other = false;
    state.amount = Number(v);
    state.custom = '';
    el.input.blur();
    app.track('amount_selected', { is_custom: false, amount: state.amount });
    render();
  }

  function selectOther() {
    var was = state.other;
    state.other = true;
    if (!was) app.track('amount_selected', { is_custom: true });
    render();
    setTimeout(function () { el.input.focus(); }, 50);
  }

  el.chips.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('.chip') : null;
    if (!b) return;
    var v = b.getAttribute('data-amount');
    if (v === 'other') selectOther(); else selectPreset(v);
  });

  el.amount.addEventListener('click', function () { selectOther(); });

  el.input.addEventListener('input', function () {
    if (!state.other) return;
    state.custom = el.input.value.replace(/[^0-9]/g, '').slice(0, 15);
    el.input.value = state.custom;
    render();
  });

  for (var i = 0; i < el.radios.length; i++) {
    el.radios[i].addEventListener('change', function (e) {
      state.freq = e.target.value;
      app.track('frequency_changed', { frequency: state.freq });
      render();
    });
  }

  el.btn.addEventListener('click', function () {
    if (el.btn.disabled) return;
    Promise.resolve(app.donate({ amount: localAmount(), frequency: state.freq, isCustom: state.other }))
      .then(function (r) {
        if (r && !r.ok && r.reason === 'below_minimum') { state.below = false; render(); }
      })
      .catch(function () {});
  });

  function onContext() {
    var c = currency();
    var inLadder = false;
    for (var i = 0; i < c.presets.length; i++) if (Number(c.presets[i]) === Number(state.amount)) inLadder = true;
    // First context, a different currency (resolved late — the same figure
    // means a different amount now), or a ladder that no longer holds the pick.
    var currencyChanged = state.code !== null && state.code !== c.code;
    if (!state.ready || currencyChanged || (!state.other && !inLadder)) {
      state.amount = Number(c.presets[0]);
      if (currencyChanged) { state.other = false; state.custom = ''; }
    }
    state.code = c.code;
    state.ready = true;
    render();
  }

  app.on('context', onContext);
  onContext();
  app.ready();
})();
`;

export default WIDGET_SCRIPT;
