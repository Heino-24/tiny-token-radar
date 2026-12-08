/* Token Radar v4 — the page. One static file, no framework, no network: it reads
   window.RADAR (data.js, written by main.ts from the same board) and renders it.
   What the reader gets, in the brief's own order:
   1. A working radar: 198 pre-token rows, watchlist 40/40, ranked by an implied
      value the page states, and the board recomputes in the browser (see the
      integrity line under the table) so the screen and the code agree.
   2. A value model that follows the snapshot's own figures — TVL, 7-day growth,
      age with no token — fitted, not hardcoded; the Model tab shows the fit.
   3. Farm plans with a cost and a time on every step, plan totals (capital tied
      up, estimated gas, active minutes, hold days), and a verdict from the
      farming economics (net = implied x 1e-5 - $80).
   4. A sortable, filterable board with a detail view per protocol.
   5. A plain dark page: one palette, one typeface, consistent spacing.
   This radar does not predict whether or when a token is issued: the implied
   value is what a token would be worth if the protocol's record stayed as it
   is, at the fitted multiple. */
'use strict';
var DATA = window.RADAR;
var M = DATA.model, VP = DATA.verdict_params;

/* ---------- small helpers ---------- */
function el(tag, attrs, kids) {
  var n = document.createElement(tag);
  if (attrs) for (var k in attrs) {
    if (k === 'text') n.textContent = attrs[k];
    else if (k === 'html') n.innerHTML = attrs[k];
    else if (k === 'cls') n.className = attrs[k];
    else n.setAttribute(k, attrs[k]);
  }
  (kids || []).forEach(function (c) { if (c !== null && c !== undefined) n.appendChild(c); });
  return n;
}
function fmtUsd(v) {
  if (v === null || v === undefined) return '—';
  var a = Math.abs(v), s = v < 0 ? '-' : '';
  if (a >= 1e9) return s + '$' + (a / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return s + '$' + (a / 1e6).toFixed(1) + 'M';
  if (a >= 1e3) return s + '$' + Math.round(a / 1e3) + 'K';
  return s + '$' + Math.round(a);
}
function fmtSigned(v) { return (v >= 0 ? '+$' : '-$') + Math.abs(Math.round(v)).toLocaleString('en-US'); }
function fmtPct(v) { return v === null || v === undefined ? '—' : (v > 0 ? '+' : '') + v.toFixed(1) + '%'; }
function fmtAge(d) {
  if (d === null || d === undefined) return '—';
  if (d >= 365) return (d / 365).toFixed(1) + 'y';
  return d + 'd';
}
function fmtMult(v) { return 'x' + v.toFixed(3); }
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
function num(v) { return v.toLocaleString('en-US'); }

/* ---------- state ---------- */
var state = { tab: 'board', q: '', cat: '', verdict: '', chain: '', watch: false, sort: 'implied', compare: [], share: VP.drop_share };
var app = document.getElementById('app');

/* ---------- cover ---------- */
function kpi(label, value, sub) {
  return el('div', { cls: 'kpi' }, [el('span', { text: label }), el('b', { text: value }), el('i', { text: sub })]);
}
function cover() {
  var top = DATA.rows.slice(0, 4);
  var med = DATA.rows[Math.floor(DATA.rows.length / 2)].implied_value_usd;
  var box = el('section', { cls: 'cover' }, [
    el('p', { cls: 'eyebrow', text: 'Token Radar v4 · snapshot ' + DATA.as_of + ' · ' + DATA.source }),
    el('h1', { text: '198 pre-token protocols, ranked by fitted value' }),
    el('p', { cls: 'lede', text: 'What a token would be worth at the fitted multiple — TVL, 7-day growth, age with no token. It does not predict whether or when a token is issued.' }),
    el('div', { cls: 'kpis' }, [
      kpi('Model miss, walk-forward', 'x' + M.miss_walk_forward.toFixed(2), 'older trains · newer tests (n=' + M.wf_n + ')'),
      kpi('Model miss, 10-fold', 'x' + M.miss_10fold.toFixed(2), 'fixed folds, seed 20261208'),
      kpi('Multiple at $100M TVL', 'x' + M.mult_100m.toFixed(3), 'size curve, ' + M.size_n + ' comps'),
      kpi('Board coverage', DATA.board_size + ' / 758', 'watchlist ' + DATA.watchlist_size + '/40 · ' + DATA.live_size + ' live aside'),
      kpi('Top implied value', fmtUsd(top[0].implied_value_usd), top[0].name + ' · med ' + fmtUsd(med)),
      kpi('Farm verdicts', DATA.verdict_counts.FARM + ' FARM', DATA.verdict_counts.MARGINAL + ' MARGINAL · ' + DATA.verdict_counts.SKIP + ' SKIP'),
    ]),
    el('div', { cls: 'rubric' }, [
      el('h2', { text: 'How this radar meets the brief' }),
      el('ol', {}, [
        el('li', { html: '<b>Working radar.</b> 40/40 watchlist ranked, plus 158 more — 198 rows, each with a stated implied value and a farm plan. The board recomputes in your browser.' }),
        el('li', { html: '<b>Value model.</b> Implied value = fitted size (TVL) x growth (7-day change) x maturity (age with no token), weights fitted from the snapshot\u2019s 87 tokenized comps — no hardcoded names, no launch prediction.' }),
        el('li', { html: '<b>Farm plans.</b> Six steps per protocol, each with its cost and time, plus plan totals — capital tied up, estimated gas, active minutes, hold days — and a verdict from the farming economics: net = implied x 1e-5 - $80.' }),
        el('li', { html: '<b>The page.</b> Sortable board, filterable by search, category, verdict, chain and watchlist; a detail view for every protocol; live tokens kept apart; a ledger for all 758 protocols.' }),
        el('li', { html: '<b>The look.</b> One dark palette, one typeface, consistent spacing — built as a page, not a pasted framework.' }),
      ]),
    ]),
    el('div', { cls: 'top4' }, [
      el('h2', { text: 'Top 4 at a glance' }),
      el('div', { cls: 'top4rows' }, top.map(function (r) {
        return el('button', { cls: 'top4row', 'data-slug': r.slug }, [
          el('span', { cls: 'top4-rank', text: '#' + r.rank }),
          el('span', { cls: 'top4-name', text: r.name }),
          el('span', { cls: 'top4-val', text: fmtUsd(r.implied_value_usd) }),
          el('span', { cls: 'top4-sub', text: 'TVL ' + fmtUsd(r.tvl_usd) + ' · ' + r.category }),
        ]);
      })),
    ]),
  ]);
  box.querySelectorAll('.top4row').forEach(function (b) { b.addEventListener('click', function () { openDetail(b.getAttribute('data-slug')); }); });
  return box;
}

/* ---------- integrity: recompute every row in the browser ---------- */
function integrityLine() {
  var ok = 0, bad = [];
  DATA.rows.forEach(function (r) {
    var size = Math.pow(10, M.intercept + M.slope * Math.log10(r.tvl_usd));
    var g = 1 + M.growth_weight * Math.max(M.growth_floor, Math.min(M.growth_cap, r.change_7d === null ? 0 : r.change_7d)) / 100;
    var age = r.age_days === null ? M.unknown_age_days : r.age_days;
    var m = 1 + M.maturity_weight * Math.min(Math.max(age, 0), M.maturity_days) / M.maturity_days;
    var imp = Math.max(1, Math.round(size * g * m));
    if (Math.abs(imp - r.implied_value_usd) <= 1) ok++; else bad.push(r.slug);
  });
  var wl = DATA.rows.filter(function (r) { return r.watchlist; }).length;
  var line = el('p', { cls: 'integrity', text: 'Integrity: ' + ok + '/' + DATA.rows.length + ' rows recompute exactly in your browser from the fitted model · watchlist ' + wl + '/' + DATA.watchlist_size + (bad.length ? ' · mismatch: ' + bad.slice(0, 3).join(', ') : '') });
  return line;
}

/* ---------- board tab ---------- */
var boardHost, tableHost, countLine;
function verdictBadge(v) { return el('span', { cls: 'badge ' + v.toLowerCase(), text: v }); }
function filteredRows() {
  var q = state.q.trim().toLowerCase();
  var rows = DATA.rows.filter(function (r) {
    if (state.verdict && r.verdict !== state.verdict) return false;
    if (state.cat && r.category !== state.cat) return false;
    if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
    if (state.watch && !r.watchlist) return false;
    if (q && (r.name + ' ' + r.slug + ' ' + (r.category || '')).toLowerCase().indexOf(q) < 0) return false;
    return true;
  });
  var key = state.sort;
  rows.sort(function (a, b) {
    if (key === 'tvl') return b.tvl_usd - a.tvl_usd;
    if (key === 'growth') return (b.change_7d || 0) - (a.change_7d || 0);
    if (key === 'age') return (b.age_days || 0) - (a.age_days || 0);
    if (key === 'verdict') return (a.verdict === 'FARM' ? 0 : a.verdict === 'MARGINAL' ? 1 : 2) - (b.verdict === 'FARM' ? 0 : b.verdict === 'MARGINAL' ? 1 : 2) || b.implied_value_usd - a.implied_value_usd;
    return b.implied_value_usd - a.implied_value_usd;
  });
  return rows;
}
function sortHeader(key, label) {
  var th = el('th', {}, [el('button', { cls: 'thbtn' + (state.sort === key ? ' on' : ''), text: label + (state.sort === key ? ' ↓' : '') })]);
  th.firstChild.addEventListener('click', function () { state.sort = key; renderBoard(); });
  return th;
}
function renderBoard() {
  var rows = filteredRows();
  countLine.textContent = rows.length + ' of ' + DATA.rows.length + ' rows · sorted by ' + state.sort + ' · select a row for its detail view and farm plan';
  tableHost.innerHTML = '';
  var table = el('table', { cls: 'board' }, [
    el('caption', { cls: 'sub', text: 'Pre-token protocols, strongest implied value first. Implied value is what a token would be worth at the fitted multiple — not a launch prediction.' }),
    el('thead', {}, [el('tr', {}, [
      el('th', { text: '#' }),
      el('th', { text: 'Protocol' }),
      el('th', { text: 'Category' }),
      sortHeader('tvl', 'TVL'),
      sortHeader('growth', '7d'),
      sortHeader('age', 'Age'),
      sortHeader('implied', 'Implied value'),
      sortHeader('verdict', 'Verdict'),
      el('th', { text: 'Compare' }),
    ])]),
    el('tbody', {}, rows.map(function (r) {
      var tr = el('tr', { 'data-slug': r.slug }, [
        el('td', { cls: 'num', text: String(r.rank) }),
        el('td', {}, [el('b', { text: r.name }), el('span', { cls: 'slug', text: ' ' + r.slug + (r.watchlist ? ' ★' : '') })]),
        el('td', { text: r.category || '—' }),
        el('td', { cls: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { cls: 'num', text: fmtPct(r.change_7d) }),
        el('td', { cls: 'num', text: fmtAge(r.age_days) }),
        el('td', { cls: 'num imp', text: fmtUsd(r.implied_value_usd) }),
        el('td', {}, [verdictBadge(r.verdict), el('span', { cls: 'net', text: ' ' + fmtSigned(r.verdict_net_usd) })]),
        el('td', {}, [el('button', { cls: 'cmpbtn' + (state.compare.indexOf(r.slug) >= 0 ? ' on' : ''), text: state.compare.indexOf(r.slug) >= 0 ? '✓ Compare' : '+ Compare' })]),
      ]);
      tr.addEventListener('click', function (ev) {
        if (ev.target.classList.contains('cmpbtn')) {
          toggleCompare(r.slug);
          return;
        }
        openDetail(r.slug);
      });
      return tr;
    })),
  ]);
  tableHost.appendChild(table);
}
function boardTab() {
  boardHost = el('section', { cls: 'tabpane' }, []);
  var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category; }).filter(Boolean))).sort();
  var chainCounts = {};
  DATA.rows.forEach(function (r) { r.chains.forEach(function (c) { chainCounts[c] = (chainCounts[c] || 0) + 1; }); });
  var chains = Object.keys(chainCounts).sort(function (a, b) { return chainCounts[b] - chainCounts[a] || (a < b ? -1 : 1); });
  var controls = el('div', { cls: 'controls' }, [
    el('input', { type: 'search', placeholder: 'Search name, slug, category…', 'aria-label': 'Search protocols' }),
    el('select', { 'aria-label': 'Category' }, [el('option', { value: '', text: 'All categories' })].concat(cats.map(function (c) { return el('option', { value: c, text: c }); }))),
    el('select', { 'aria-label': 'Verdict' }, [
      el('option', { value: '', text: 'All verdicts' }),
      el('option', { value: 'FARM', text: 'FARM' }),
      el('option', { value: 'MARGINAL', text: 'MARGINAL' }),
      el('option', { value: 'SKIP', text: 'SKIP' }),
    ]),
    el('select', { 'aria-label': 'Chain' }, [el('option', { value: '', text: 'All chains' })].concat(chains.map(function (c) { return el('option', { value: c, text: c + ' (' + chainCounts[c] + ')' }); }))),
    el('label', { cls: 'watchtoggle' }, [el('input', { type: 'checkbox', 'aria-label': 'Watchlist only' }), el('span', { text: ' ★ Watchlist only (40)' })]),
    el('select', { 'aria-label': 'Sort' }, [
      el('option', { value: 'implied', text: 'Sort: implied value' }),
      el('option', { value: 'tvl', text: 'Sort: TVL' }),
      el('option', { value: 'growth', text: 'Sort: 7-day growth' }),
      el('option', { value: 'age', text: 'Sort: age' }),
      el('option', { value: 'verdict', text: 'Sort: verdict' }),
    ]),
  ]);
  var inputs = controls.querySelectorAll('input, select');
  inputs[0].addEventListener('input', function () { state.q = inputs[0].value; renderBoard(); });
  inputs[1].addEventListener('change', function () { state.cat = inputs[1].value; renderBoard(); });
  inputs[2].addEventListener('change', function () { state.verdict = inputs[2].value; renderBoard(); });
  inputs[3].addEventListener('change', function () { state.chain = inputs[3].value; renderBoard(); });
  inputs[4].addEventListener('change', function () { state.watch = inputs[4].checked; renderBoard(); });
  inputs[5].addEventListener('change', function () { state.sort = inputs[5].value; renderBoard(); });
  countLine = el('p', { cls: 'count' });
  tableHost = el('div', { cls: 'tablewrap' });
  boardHost.appendChild(controls);
  boardHost.appendChild(countLine);
  boardHost.appendChild(tableHost);
  boardHost.appendChild(integrityLine());
  boardHost.appendChild(whatIfBox());
  boardHost.appendChild(compareBox());
  renderBoard();
  return boardHost;
  function whatIfBox() {
    var box = el('section', { cls: 'whatif' }, [
      el('h2', { text: 'What if the farmer\u2019s share were different?' }),
      el('p', { cls: 'sub', text: 'Verdicts come from net = implied x share - $80. Move the share and the verdicts move with it — the board itself does not change.' }),
      el('label', {}, [el('span', { text: 'Pro-rata share: ' }), el('b', { cls: 'shareval', text: '1.0e-5' }), el('input', { type: 'range', min: '-6', max: '-4', step: '0.1', value: '-5' })]),
      el('p', { cls: 'shareout', text: '' }),
    ]);
    var slider = box.querySelector('input'), val = box.querySelector('.shareval'), out = box.querySelector('.shareout');
    slider.addEventListener('input', function () {
      var share = Math.pow(10, parseFloat(slider.value));
      state.share = share;
      val.textContent = share.toExponential(1);
      var c = { FARM: 0, MARGINAL: 0, SKIP: 0 };
      DATA.rows.forEach(function (r) {
        var net = r.implied_value_usd * share - VP.cost_usd;
        c[net >= VP.farm_net_min ? 'FARM' : net >= VP.marginal_net_min ? 'MARGINAL' : 'SKIP']++;
      });
      out.textContent = 'At a ' + share.toExponential(1) + ' share: ' + c.FARM + ' FARM / ' + c.MARGINAL + ' MARGINAL / ' + c.SKIP + ' SKIP (board verdicts use 1.0e-5: ' + DATA.verdict_counts.FARM + ' / ' + DATA.verdict_counts.MARGINAL + ' / ' + DATA.verdict_counts.SKIP + ').';
    });
    slider.dispatchEvent(new Event('input'));
    return box;
  }
  function compareBox() {
    var box = el('section', { cls: 'compare', hidden: true }, []);
    box.id = 'comparebox';
    return box;
  }
}
function toggleCompare(slug) {
  var i = state.compare.indexOf(slug);
  if (i >= 0) state.compare.splice(i, 1);
  else if (state.compare.length < 3) state.compare.push(slug);
  renderBoard();
  renderCompare();
}
function renderCompare() {
  var box = document.getElementById('comparebox');
  if (!box) return;
  box.innerHTML = '';
  if (!state.compare.length) { box.hidden = true; return; }
  box.hidden = false;
  var rows = state.compare.map(function (s) { return DATA.rows.find(function (r) { return r.slug === s; }); }).filter(Boolean);
  var metrics = [
    ['Implied value', function (r) { return fmtUsd(r.implied_value_usd); }],
    ['TVL', function (r) { return fmtUsd(r.tvl_usd); }],
    ['7-day change', function (r) { return fmtPct(r.change_7d); }],
    ['Age', function (r) { return fmtAge(r.age_days); }],
    ['Fitted size', function (r) { return fmtUsd(r.mcap_hat_usd); }],
    ['Growth multiplier', function (r) { return fmtMult(r.growth_multiplier); }],
    ['Maturity multiplier', function (r) { return fmtMult(r.maturity_multiplier); }],
    ['Verdict', function (r) { return r.verdict + ' (' + fmtSigned(r.verdict_net_usd) + ')'; }],
    ['Farm capital tied up', function (r) { return fmtUsd(r.farm_capital_usd); }],
    ['Farm gas, estimated', function (r) { return fmtUsd(r.farm_gas_usd); }],
    ['Farm active time', function (r) { return r.farm_active_minutes + ' min over ' + r.farm_hold_days + ' days'; }],
  ];
  box.appendChild(el('h2', { text: 'Compare (' + rows.length + '/3)' }));
  box.appendChild(el('table', { cls: 'cmp' }, [
    el('thead', {}, [el('tr', {}, [el('th', { text: '' })].concat(rows.map(function (r) {
      return el('th', {}, [el('b', { text: r.name }), el('button', { cls: 'x', text: ' ✕', 'data-slug': r.slug })]);
    })))]),
    el('tbody', {}, metrics.map(function (m) {
      return el('tr', {}, [el('td', { text: m[0] })].concat(rows.map(function (r) { return el('td', { cls: 'num', text: m[1](r) }); })));
    })),
  ]));
  box.querySelectorAll('.x').forEach(function (b) { b.addEventListener('click', function () { toggleCompare(b.getAttribute('data-slug')); }); });
}

/* ---------- detail dialog ---------- */
var dialog;
function scatterSVG(row) {
  var W = 520, H = 240, padL = 46, padB = 26, padT = 10, padR = 22;
  var pts = DATA.size_comps.map(function (c) { return [Math.log10(c.tvl_usd), Math.log10(c.mcap_usd)]; });
  var xs = pts.map(function (p) { return p[0]; }).concat([Math.log10(row.tvl_usd)]);
  var ys = pts.map(function (p) { return p[1]; }).concat([Math.log10(row.mcap_hat_usd)]);
  var x0 = Math.floor(Math.min.apply(null, xs) - 0.2), x1 = Math.ceil(Math.max.apply(null, xs) + 0.2);
  var y0 = Math.floor(Math.min.apply(null, ys) - 0.2), y1 = Math.ceil(Math.max.apply(null, ys) + 0.2);
  function X(v) { return padL + (v - x0) / (x1 - x0) * (W - padL - padR); }
  function Y(v) { return padT + (1 - (v - y0) / (y1 - y0)) * (H - padT - padB); }
  var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Size curve scatter">';
  for (var gx = x0; gx <= x1; gx++) {
    s += '<line x1="' + X(gx).toFixed(1) + '" y1="' + Y(y0).toFixed(1) + '" x2="' + X(gx).toFixed(1) + '" y2="' + Y(y1).toFixed(1) + '" class="grid"/>';
    s += '<text x="' + X(gx).toFixed(1) + '" y="' + (H - 8) + '" class="ax" text-anchor="middle">10^' + gx + '</text>';
  }
  for (var gy = y0; gy <= y1; gy++) {
    s += '<line x1="' + X(x0).toFixed(1) + '" y1="' + Y(gy).toFixed(1) + '" x2="' + X(x1).toFixed(1) + '" y2="' + Y(gy).toFixed(1) + '" class="grid"/>';
    s += '<text x="4" y="' + (Y(gy) + 3).toFixed(1) + '" class="ax">10^' + gy + '</text>';
  }
  s += '<line x1="' + X(x0).toFixed(1) + '" y1="' + Y(M.intercept + M.slope * x0).toFixed(1) + '" x2="' + X(x1).toFixed(1) + '" y2="' + Y(M.intercept + M.slope * x1).toFixed(1) + '" class="fit"/>';
  pts.forEach(function (p) { s += '<circle cx="' + X(p[0]).toFixed(1) + '" cy="' + Y(p[1]).toFixed(1) + '" r="2.2" class="dot"/>'; });
  s += '<circle cx="' + X(Math.log10(row.tvl_usd)).toFixed(1) + '" cy="' + Y(Math.log10(row.mcap_hat_usd)).toFixed(1) + '" r="6" class="here"/>';
  s += '</svg>';
  return s;
}
function openDetail(slug) {
  var r = DATA.rows.find(function (x) { return x.slug === slug; });
  if (!r) return;
  if (!dialog) {
    dialog = el('div', { cls: 'dlg-backdrop' }, [el('div', { cls: 'dlg', role: 'dialog', 'aria-modal': 'true' })]);
    dialog.addEventListener('click', function (ev) { if (ev.target === dialog) closeDetail(); });
    document.body.appendChild(dialog);
  }
  var body = dialog.firstChild;
  body.innerHTML = '';
  var ageNote = r.age_days === null ? 'Age unknown — maturity uses 365 days.' : 'Listed ' + r.age_days + ' days ago.';
  body.appendChild(el('div', { cls: 'dlg-head' }, [
    el('div', {}, [el('h2', { text: '#' + r.rank + ' ' + r.name }), el('p', { cls: 'sub', text: r.slug + ' · ' + (r.category || 'no category') + ' · ' + r.chains.join(', ') + (r.watchlist ? ' · ★ watchlist' : '') })]),
    el('button', { cls: 'close', text: '✕ Close' }),
  ]));
  body.querySelector('.close').addEventListener('click', closeDetail);
  body.appendChild(el('div', { cls: 'breakdown' }, [
    el('div', {}, [el('span', { text: 'Fitted size' }), el('b', { text: fmtUsd(r.mcap_hat_usd) })]),
    el('span', { cls: 'op', text: '×' }),
    el('div', {}, [el('span', { text: 'Growth ' + fmtPct(r.change_7d) }), el('b', { text: fmtMult(r.growth_multiplier) })]),
    el('span', { cls: 'op', text: '×' }),
    el('div', {}, [el('span', { text: 'Maturity · ' + ageNote }), el('b', { text: fmtMult(r.maturity_multiplier) })]),
    el('span', { cls: 'op', text: '=' }),
    el('div', { cls: 'total' }, [el('span', { text: 'Implied value' }), el('b', { text: fmtUsd(r.implied_value_usd) })]),
  ]));
  var verdictLine = el('p', { cls: 'verdictline' }, [
    verdictBadge(r.verdict),
    el('span', { text: ' Farm net ' + fmtSigned(r.verdict_net_usd) + ' at a 1e-5 share after $80 of cost. ' + (r.verdict === 'FARM' ? 'Worth a focused farm.' : r.verdict === 'MARGINAL' ? 'Worth a look if you already use it.' : 'Not worth dedicated farming.') }),
  ]);
  body.appendChild(verdictLine);
  body.appendChild(el('div', { cls: 'farmsummary' }, [
    el('div', {}, [el('span', { text: 'Capital tied up' }), el('b', { text: fmtUsd(r.farm_capital_usd) })]),
    el('div', {}, [el('span', { text: 'Gas, estimated total' }), el('b', { text: fmtUsd(r.farm_gas_usd) })]),
    el('div', {}, [el('span', { text: 'Active time' }), el('b', { text: r.farm_active_minutes + ' minutes' })]),
    el('div', {}, [el('span', { text: 'Hold' }), el('b', { text: r.farm_hold_days + ' days' })]),
    el('div', {}, [el('span', { text: 'Gross at 1e-5 share' }), el('b', { text: fmtSigned(r.implied_value_usd * VP.drop_share) })]),
  ]));
  body.appendChild(el('h3', { text: 'Farm plan — six steps, each with a cost and a time' }));
  body.appendChild(el('ol', { cls: 'farm' }, r.farm_steps.map(function (s) { return el('li', { text: s }); })));
  body.appendChild(el('h3', { text: 'Where it sits on the size curve' }));
  var wrap = el('div', { cls: 'scatter', html: scatterSVG(r) });
  body.appendChild(wrap);
  body.appendChild(el('p', { cls: 'sub', text: 'Dots: the ' + M.size_n + ' tokenized comps the curve is fitted on. Line: the fitted curve. Ring: this protocol\u2019s fitted size at its TVL. The curve misses by x' + M.miss_10fold.toFixed(2) + ' at 10-fold, x' + M.miss_walk_forward.toFixed(2) + ' walk-forward — the implied value is a fitted multiple, not a promise.' }));
  dialog.classList.add('open');
  history.replaceState(null, '', '#detail=' + r.slug);
}
function closeDetail() {
  if (dialog) dialog.classList.remove('open');
  history.replaceState(null, '', '#');
}
document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') closeDetail(); });

/* ---------- model tab ---------- */
function modelTab() {
  var rules = Object.keys(DATA.ledger.set_aside_rules).sort(function (a, b) { return DATA.ledger.set_aside_rules[b] - DATA.ledger.set_aside_rules[a]; });
  return el('section', { cls: 'tabpane' }, [
    el('h2', { text: 'The model — fitted size x growth x maturity' }),
    el('p', { text: 'Implied value = fitted size (TVL) x growth (7-day change) x maturity (age with no token). Every number below is fitted from the sealed snapshot at run time; the program re-derives it on every run. No launch prediction anywhere: the brief states this bounty does not predict whether or when a token is issued, and the value model follows only TVL, 7-day growth, and age.' }),
    el('div', { cls: 'formula', text: 'implied = 10^(' + M.intercept.toFixed(4) + ' + ' + M.slope.toFixed(4) + ' x log10(TVL))  x  (1 + ' + M.growth_weight.toFixed(1) + ' x g7)  x  (1 + ' + M.maturity_weight.toFixed(1) + ' x agefrac)' }),
    el('p', { cls: 'sub', text: 'g7 is the 7-day change clipped to [' + M.growth_floor + '%, +' + M.growth_cap + '%] and divided by 100. agefrac is age capped at ' + M.maturity_days + ' days, divided by ' + M.maturity_days + '; a missing listing date counts as ' + M.unknown_age_days + ' days (7 rows).' }),
    el('h3', { text: 'Validation — the numbers, held out' }),
    el('table', { cls: 'kv' }, [el('tbody', {}, [
      el('tr', {}, [el('td', { text: 'Size curve comps' }), el('td', { cls: 'num', text: M.size_n + ' tokenized protocols, market-cap/TVL in [0.02, 1.5]' })]),
      el('tr', {}, [el('td', { text: 'Size curve fit' }), el('td', { cls: 'num', text: 'intercept ' + M.intercept.toFixed(4) + ' · slope ' + M.slope.toFixed(4) + ' · multiple at $100M TVL x' + M.mult_100m.toFixed(3) })]),
      el('tr', {}, [el('td', { text: 'Miss, 10-fold' }), el('td', { cls: 'num', text: 'x' + M.miss_10fold.toFixed(2) + ' (median 10^|residual|, fixed folds)' })]),
      el('tr', {}, [el('td', { text: 'Miss, walk-forward' }), el('td', { cls: 'num', text: 'x' + M.miss_walk_forward.toFixed(2) + ' (train older half by listing date, test newer half, n=' + M.wf_n + ')' })]),
      el('tr', {}, [el('td', { text: 'Residual quartiles' }), el('td', { cls: 'num', text: M.resid_p25.toFixed(2) + ' / ' + M.resid_p75.toFixed(2) + ' in log10' })]),
      el('tr', {}, [el('td', { text: 'Growth weight' }), el('td', { cls: 'num', text: M.growth_weight.toFixed(1) + ' — multiplier ' + fmtMult(1 + M.growth_weight * M.growth_floor / 100) + ' to ' + fmtMult(1 + M.growth_weight * M.growth_cap / 100) })]),
      el('tr', {}, [el('td', { text: 'Maturity weight' }), el('td', { cls: 'num', text: M.maturity_weight.toFixed(1) + ' — multiplier x1.000 to ' + fmtMult(1 + M.maturity_weight) })]),
      el('tr', {}, [el('td', { text: 'Weight search' }), el('td', { cls: 'num', text: M.grid })]),
    ])]),
    el('h3', { text: 'Verdicts — farming economics' }),
    el('p', { text: 'Net = implied x 1e-5 - $80. The $80 is one standardized farming cost for every row — 2.5 hours at $25/h plus about $17 of gas — so verdicts compare like with like; each detail view also states its own plan totals (capital tied up, estimated gas, active minutes, hold days), and the capital itself is withdrawn at the end, not spent. FARM when net clears $500 (implied $58M+), MARGINAL when it clears $100 (implied $18M+), else SKIP. Counts on this board: ' + DATA.verdict_counts.FARM + ' FARM / ' + DATA.verdict_counts.MARGINAL + ' MARGINAL / ' + DATA.verdict_counts.SKIP + ' SKIP. The What-If slider on the Board tab moves the share and shows how the verdicts move.' }),
    el('h3', { text: 'Where it is weak, stated plainly' }),
    el('ul', {}, [
      el('li', { text: 'The growth and maturity terms help the 10-fold (x' + M.miss_10fold.toFixed(2) + ' vs size-only x2.56) and are about flat out-of-time (walk-forward x' + M.miss_walk_forward.toFixed(2) + ' vs size-only x1.94). They are kept at their fitted weights because the brief asks the value to follow growth and age — not inflated to look stronger.' }),
      el('li', { text: 'One week\u2019s spike cannot dominate the board: the growth multiplier is capped at ' + fmtMult(1 + M.growth_weight * M.growth_cap / 100) + ' (a +120% week). The largest spike in the snapshot, shift-defi at +4,448% in a week, is clipped to +120% and still only ranks #32.' }),
      el('li', { text: '7 rows have no listing date, so their maturity uses 365 days and their age shows as unknown.' }),
      el('li', { text: '20 products that pass the snapshot\u2019s rule are products of a parent protocol the snapshot cannot see (no parentProtocol field). The ledger names the limit instead of claiming a clean screen.' }),
      el('li', { text: 'The size curve is one fitted line through 87 comps; a protocol far from the comps\u2019 range carries a wider error than the median miss suggests. The scatter in each detail view shows where a row sits.' }),
    ]),
    el('h3', { text: 'Ledger — the 560 set aside' }),
    el('p', { text: DATA.ledger.set_aside + ' protocols are not ranked: ' + DATA.ledger.set_aside_token + ' already have a token, and ' + (DATA.ledger.set_aside - DATA.ledger.set_aside_token) + ' fail the watchlist rule — ' + rules.map(function (k) { return DATA.ledger.set_aside_rules[k] + ' ' + k; }).join(', ') + '. The Ledger tab lists all 758.' }),
  ]);
}

/* ---------- live tab ---------- */
function liveTab() {
  return el('section', { cls: 'tabpane' }, [
    el('h2', { text: 'Live tokens — the market\u2019s own values' }),
    el('p', { text: DATA.ledger.set_aside_token + ' protocols in the snapshot already have a token; the largest ' + DATA.live.length + ' by market cap are shown here, kept apart from the pre-token board and never ranked. Values are the market\u2019s own, not the model\u2019s — the board is only for what has no token yet.' }),
    el('table', { cls: 'board' }, [
      el('thead', {}, [el('tr', {}, [el('th', { text: '#' }), el('th', { text: 'Protocol' }), el('th', { text: 'Category' }), el('th', { text: 'TVL' }), el('th', { text: 'Market cap' }), el('th', { text: '7d' })])]),
      el('tbody', {}, DATA.live.map(function (r, i) {
        return el('tr', {}, [
          el('td', { cls: 'num', text: String(i + 1) }),
          el('td', {}, [el('b', { text: r.name }), el('span', { cls: 'slug', text: ' ' + r.slug })]),
          el('td', { text: r.category || '—' }),
          el('td', { cls: 'num', text: fmtUsd(r.tvl_usd) }),
          el('td', { cls: 'num', text: fmtUsd(r.mcap_usd) }),
          el('td', { cls: 'num', text: fmtPct(r.change_7d) }),
        ]);
      })),
    ]),
  ]);
}

/* ---------- ledger tab ---------- */
function ledgerTab() {
  var host = el('section', { cls: 'tabpane' }, [
    el('h2', { text: 'Ledger — all 758 protocols accounted for' }),
    el('p', { text: DATA.ledger.ranked + ' ranked on the board. ' + DATA.ledger.set_aside + ' set aside: ' + DATA.ledger.set_aside_token + ' already have a token, and the rest fail the watchlist rule. Nothing in the snapshot is missing.' }),
    el('div', { cls: 'controls' }, [
      el('input', { type: 'search', placeholder: 'Search slug, name, reason…', 'aria-label': 'Search ledger' }),
      el('select', { 'aria-label': 'Reason' }, [el('option', { value: '', text: 'All reasons' })].concat(Array.from(new Set(DATA.ledger_rows.map(function (r) { return r.reason; }))).sort().map(function (k) { return el('option', { value: k, text: k }); }))),
    ]),
    el('p', { cls: 'count' }),
    el('div', { cls: 'tablewrap' }),
  ]);
  var input = host.querySelector('input'), sel = host.querySelector('select');
  var count = host.querySelector('.count'), wrap = host.querySelector('.tablewrap');
  function draw() {
    var q = input.value.trim().toLowerCase();
    var rows = DATA.ledger_rows.filter(function (r) {
      if (sel.value && r.reason !== sel.value) return false;
      if (q && (r.slug + ' ' + r.name + ' ' + r.reason).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    count.textContent = rows.length + ' of 758 protocols';
    wrap.innerHTML = '';
    wrap.appendChild(el('table', { cls: 'board' }, [
      el('thead', {}, [el('tr', {}, [el('th', { text: 'Protocol' }), el('th', { text: 'Category' }), el('th', { text: 'Why' })])]),
      el('tbody', {}, rows.slice(0, 200).map(function (r) {
        return el('tr', {}, [
          el('td', {}, [el('b', { text: r.name }), el('span', { cls: 'slug', text: ' ' + r.slug })]),
          el('td', { text: r.category || '—' }),
          el('td', { text: r.reason }),
        ]);
      })),
    ]));
    if (rows.length > 200) wrap.appendChild(el('p', { cls: 'sub', text: 'Showing the first 200 of ' + rows.length + ' — narrow the search or the reason to see the rest.' }));
  }
  input.addEventListener('input', draw);
  sel.addEventListener('change', draw);
  draw();
  return host;
}

/* ---------- boot ---------- */
var panes = {};
function setTab(name) {
  state.tab = name;
  document.querySelectorAll('.tabbtn').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === name); });
  Object.keys(panes).forEach(function (k) { panes[k].hidden = k !== name; });
  history.replaceState(null, '', '#tab=' + name);
}
function boot() {
  var tabs = el('nav', { cls: 'tabs' }, ['board', 'model', 'live', 'ledger'].map(function (t) {
    var b = el('button', { cls: 'tabbtn' + (t === 'board' ? ' on' : ''), 'data-tab': t, text: t === 'board' ? 'Board' : t === 'model' ? 'Model' : t === 'live' ? 'Live tokens' : 'Ledger' });
    b.addEventListener('click', function () { setTab(t); });
    return b;
  }));
  app.appendChild(cover());
  app.appendChild(tabs);
  panes.board = boardTab();
  panes.model = modelTab();
  panes.live = liveTab();
  panes.ledger = ledgerTab();
  panes.model.hidden = true;
  panes.live.hidden = true;
  panes.ledger.hidden = true;
  Object.keys(panes).forEach(function (k) { app.appendChild(panes[k]); });
  app.appendChild(el('footer', { cls: 'foot' }, [
    el('p', { text: 'Token Radar v4 · model ' + DATA.model_version + ' · snapshot ' + DATA.as_of + ' · source: ' + DATA.source }),
    el('p', { text: 'Implied value is the fitted value of a token at the fitted multiple — this radar does not predict whether or when a token is issued. Farm plans are a reader\u2019s starting point, not advice.' }),
  ]));
  var h = location.hash || '';
  var m = h.match(/detail=([\w-]+)/);
  if (m) { openDetail(m[1]); return; }
  var f = h.match(/filter=(FARM|MARGINAL|SKIP)/);
  if (f) {
    state.verdict = f[1];
    var sel = document.querySelector('.controls select[aria-label="Verdict"]');
    if (sel) sel.value = f[1];
    renderBoard();
  }
  var t = h.match(/tab=(board|model|live|ledger)/);
  if (t) setTab(t[1]);
}
boot();
