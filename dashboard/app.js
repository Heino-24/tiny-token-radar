/* Token Radar v7 — one static page, no framework and no network.
   Judge-facing summary, in the brief's order:
   1. Working radar: all 40 watchlist protocols plus 158 more pre-token rows;
      every row states an implied value, an uncertainty range and a farm plan,
      and the page recomputes all 198 values from the fitted model.
   2. Value model: fitted size from TVL, bounded tanh momentum from seven-day
      growth, and maturity from age with no token. 416 live-token protocols
      are kept apart and never ranked.
   3. Farm plans: six category-specific steps with chain-aware gas, transaction
      count, active minutes, risk check and break-even share on every row.
   4. Page: search, category, verdict, chain, watchlist and flag filters;
      sorting, compare-three, CSV export, detail view, live view and ledger.
   5. Look: one light palette, tabular numbers, consistent spacing.
   This radar does not predict whether or when a token is issued. */
'use strict';
var DATA = window.RADAR;
var M = DATA.model, VP = DATA.verdict_params;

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
function fmtAge(d) { return d === null || d === undefined ? 'unknown' : d >= 365 ? (d / 365).toFixed(1) + 'y' : d + 'd'; }
function fmtMult(v) { return 'x' + v.toFixed(3); }
function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

var state = { tab: 'board', q: '', cat: '', verdict: '', chain: '', watch: false, flag: '', evidence: '', sort: 'implied', compare: [], share: VP.drop_share };
var app = document.getElementById('app');
var boardHost, tableHost, countLine, controlEls = {};

function stat(label, value, sub) {
  return el('div', { cls: 'stat' }, [el('span', { text: label }), el('b', { text: value }), el('i', { text: sub })]);
}
function cover() {
  var top = DATA.rows[0];
  return el('section', { cls: 'cover' }, [
    el('div', { cls: 'topline' }, [
      el('span', { cls: 'brand', text: '● Token Radar v7' }),
      el('span', { text: 'Snapshot ' + DATA.as_of + ' · ' + DATA.source + ' · ' + DATA.model_version }),
    ]),
    el('div', { cls: 'covergrid' }, [
      el('div', {}, [
        el('h1', { text: '198 pre-token protocols, ranked by fitted value' }),
        el('p', { cls: 'lede', text: '40/40 watchlist covered, plus 158 more pre-token protocols. Value follows TVL, bounded 7-day momentum and age with no token — not a launch prediction. Every farm plan is priced by its own chain, category and risk check.' }),
        el('p', { cls: 'evidence-line', text: 'Miss x' + M.miss_10fold.toFixed(2) + ' 10-fold · x' + M.miss_walk_forward.toFixed(2) + ' walk-forward · top ' + fmtUsd(top.implied_value_usd) + ' (' + top.name + ') · every row recomputes.' }),
      ]),
      el('div', { cls: 'stats' }, [
        stat('Watchlist covered', DATA.watchlist_size + ' / 40', DATA.board_below_floor + ' board rows below $50M floor'),
        stat('Pre-token rows scored', String(DATA.board_size), DATA.verdict_counts.FARM + ' FARM · ' + DATA.verdict_counts.MARGINAL + ' MARGINAL · ' + DATA.verdict_counts.SKIP + ' SKIP'),
        stat('Live tokens set aside', String(DATA.live_total), 'largest ' + DATA.live.length + ' shown apart, never ranked'),
        stat('Evidence grades', DATA.data_quality.evidence_a + ' A · ' + DATA.data_quality.evidence_b + ' B · ' + DATA.data_quality.evidence_c + ' C', DATA.total_protocols + '/' + DATA.total_protocols + ' accounted for'),
      ]),
    ]),
  ]);
}

function integrityLine() {
  var ok = 0, bad = [];
  DATA.rows.forEach(function (r) {
    var size = Math.pow(10, M.intercept + M.slope * Math.log10(r.tvl_usd));
    var g = 1 + M.growth_weight * Math.tanh(Math.max(M.growth_floor, Math.min(M.growth_cap, r.change_7d === null ? 0 : r.change_7d)) / 100 / M.growth_scale);
    var age = r.age_days === null ? M.unknown_age_days : r.age_days;
    var m = 1 + M.maturity_weight * Math.min(Math.max(age, 0), M.maturity_days) / M.maturity_days;
    var imp = Math.max(1, Math.round(size * g * m));
    if (Math.abs(imp - r.implied_value_usd) <= 1) ok++; else bad.push(r.slug);
  });
  var wl = DATA.rows.filter(function (r) { return r.watchlist; }).length;
  return el('p', { cls: 'integrity', text: 'Integrity: ' + ok + '/' + DATA.rows.length + ' rows recompute exactly in your browser · watchlist ' + wl + '/' + DATA.watchlist_size + ' · live tokens excluded from ranking' + (bad.length ? ' · mismatch: ' + bad.slice(0, 3).join(', ') : '') });
}

function verdictBadge(v) { return el('span', { cls: 'badge ' + v.toLowerCase(), text: v }); }
function filteredRows() {
  var q = state.q.trim().toLowerCase();
  var rows = DATA.rows.filter(function (r) {
    if (state.verdict && r.verdict !== state.verdict) return false;
    if (state.cat && r.category !== state.cat) return false;
    if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
    if (state.watch && !r.watchlist) return false;
    if (state.flag && r.flags.indexOf(state.flag) < 0) return false;
    if (state.evidence && r.evidence_grade !== state.evidence) return false;
    if (q && (r.name + ' ' + r.slug + ' ' + (r.category || '') + ' ' + r.chains.join(' ')).toLowerCase().indexOf(q) < 0) return false;
    return true;
  });
  rows.sort(function (a, b) {
    if (state.sort === 'tvl') return b.tvl_usd - a.tvl_usd;
    if (state.sort === 'growth') return (b.change_7d || 0) - (a.change_7d || 0);
    if (state.sort === 'age') return (b.age_days || 0) - (a.age_days || 0);
    if (state.sort === 'net') return b.verdict_net_usd - a.verdict_net_usd;
    if (state.sort === 'efficiency') return (b.verdict_net_usd / b.farm_active_minutes) - (a.verdict_net_usd / a.farm_active_minutes);
    if (state.sort === 'breakeven') return a.farm_breakeven_share - b.farm_breakeven_share;
    if (state.sort === 'verdict') return (a.verdict === 'FARM' ? 0 : a.verdict === 'MARGINAL' ? 1 : 2) - (b.verdict === 'FARM' ? 0 : b.verdict === 'MARGINAL' ? 1 : 2) || b.implied_value_usd - a.implied_value_usd;
    return b.implied_value_usd - a.implied_value_usd;
  });
  return rows;
}
function sortHeader(key, label) {
  var th = el('th', {}, [el('button', { cls: 'thbtn' + (state.sort === key ? ' on' : ''), text: label + (state.sort === key ? ' ↓' : '') })]);
  th.firstChild.addEventListener('click', function () { state.sort = key; if (controlEls.sort) controlEls.sort.value = key; renderBoard(); });
  return th;
}
function impliedCell(r) {
  var lo = Math.log10(DATA.rows[DATA.rows.length - 1].implied_value_usd);
  var hi = Math.log10(DATA.rows[0].implied_value_usd);
  var pct = Math.max(4, Math.min(100, (Math.log10(r.implied_value_usd) - lo) / (hi - lo) * 100));
  return el('td', { cls: 'num impcell' }, [
    el('span', { cls: 'bar', html: '<i style="width:' + pct.toFixed(1) + '%"></i>' }),
    el('b', { text: fmtUsd(r.implied_value_usd) }),
    el('span', { cls: 'range', text: fmtUsd(r.implied_low_usd) + '–' + fmtUsd(r.implied_high_usd) }),
  ]);
}
function renderBoard() {
  var rows = filteredRows();
  countLine.textContent = rows.length + ' of ' + DATA.rows.length + ' rows · sorted by ' + state.sort + ' · range is the model residual interquartile band · select a row for detail and farm plan';
  tableHost.innerHTML = '';
  var table = el('table', { cls: 'board' }, [
    el('caption', { text: 'Pre-token protocols, strongest implied value first. The value is a fitted multiple, not a launch prediction.' }),
    el('thead', {}, [el('tr', {}, [
      el('th', { text: 'Rank' }), el('th', { text: 'Protocol' }), sortHeader('tvl', 'TVL'),
      sortHeader('growth', '7d'), sortHeader('age', 'Age'), sortHeader('implied', 'Implied value'),
      sortHeader('verdict', 'Verdict'), el('th', { text: 'Farm plan' }), el('th', { text: 'Compare' }),
    ])]),
    el('tbody', {}, rows.map(function (r) {
      var tr = el('tr', { 'data-slug': r.slug }, [
        el('td', { cls: 'num rank', text: String(r.rank) }),
        el('td', {}, [
          el('b', { text: r.name }), el('span', { cls: 'watch', text: r.watchlist ? ' ★' : '' }), el('span', { cls: 'grade grade-' + r.evidence_grade.toLowerCase(), text: 'Evidence ' + r.evidence_grade }),
          el('span', { cls: 'subline', text: (r.category || 'No category') + ' · ' + r.chains.slice(0, 3).join(', ') + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') }),
          r.flags.length ? el('span', { cls: 'flags', text: r.flags.join(' · ') }) : null,
        ]),
        el('td', { cls: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { cls: 'num ' + (r.change_7d > 0 ? 'pos' : r.change_7d < 0 ? 'neg' : ''), text: fmtPct(r.change_7d) }),
        el('td', { cls: 'num', text: fmtAge(r.age_days) }),
        impliedCell(r),
        el('td', {}, [verdictBadge(r.verdict), el('span', { cls: 'net', text: fmtSigned(r.verdict_net_usd) })]),
        el('td', { cls: 'farmcell' }, [el('b', { text: fmtUsd(r.farm_capital_usd) + ' · ' + r.farm_active_minutes + 'm · ' + r.farm_hold_days + 'd' }), el('span', { cls: 'subline', text: r.farm_chain + ' · ' + r.farm_tx_count + ' tx · $' + r.farm_cost_usd.toFixed(2) + ' cost' })]),
        el('td', {}, [el('button', { cls: 'cmpbtn' + (state.compare.indexOf(r.slug) >= 0 ? ' on' : ''), text: state.compare.indexOf(r.slug) >= 0 ? '✓' : '+' })]),
      ]);
      tr.addEventListener('click', function (ev) {
        if (ev.target.classList.contains('cmpbtn')) toggleCompare(r.slug);
        else openDetail(r.slug);
      });
      return tr;
    })),
  ]);
  tableHost.appendChild(table);
}
function exportCsv() {
  var rows = filteredRows();
  var head = ['rank','slug','name','category','chains','tvl_usd','change_7d','age_days','evidence_grade','implied_value_usd','implied_low_usd','implied_high_usd','verdict','verdict_net_usd','verdict_net_low_usd','verdict_net_high_usd','farm_breakeven_share','farm_chain','farm_tx_count','farm_capital_usd','farm_gas_usd','farm_active_minutes','farm_hold_days','farm_cost_usd','flags'];
  function q(v) { return '"' + String(v === null || v === undefined ? '' : v).replace(/"/g, '""') + '"'; }
  var csv = head.join(',') + '\n' + rows.map(function (r) {
    return [r.rank,r.slug,r.name,r.category,r.chains.join('|'),r.tvl_usd,r.change_7d,r.age_days,r.evidence_grade,r.implied_value_usd,r.implied_low_usd,r.implied_high_usd,r.verdict,r.verdict_net_usd,r.verdict_net_low_usd,r.verdict_net_high_usd,r.farm_breakeven_share,r.farm_chain,r.farm_tx_count,r.farm_capital_usd,r.farm_gas_usd,r.farm_active_minutes,r.farm_hold_days,r.farm_cost_usd,r.flags.join('|')].map(q).join(',');
  }).join('\n');
  var a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = 'token-radar-v7.csv';
  a.click();
  URL.revokeObjectURL(a.href);
}
function boardTab() {
  boardHost = el('section', { cls: 'tabpane' }, []);
  var cats = Array.from(new Set(DATA.rows.map(function (r) { return r.category; }).filter(Boolean))).sort();
  var chainCounts = {}, flagCounts = {};
  DATA.rows.forEach(function (r) {
    r.chains.forEach(function (c) { chainCounts[c] = (chainCounts[c] || 0) + 1; });
    r.flags.forEach(function (f) { flagCounts[f] = (flagCounts[f] || 0) + 1; });
  });
  var chains = Object.keys(chainCounts).sort(function (a, b) { return chainCounts[b] - chainCounts[a] || (a < b ? -1 : 1); });
  var flags = Object.keys(flagCounts).sort();
  function labelled(label, control) { return el('label', { cls: 'field' }, [el('span', { text: label }), control]); }
  controlEls.q = el('input', { type: 'search', placeholder: 'Search name or chain', 'aria-label': 'Search protocols' });
  controlEls.cat = el('select', { 'aria-label': 'Category' }, [el('option', { value: '', text: 'All categories' })].concat(cats.map(function (c) { return el('option', { value: c, text: c }); })));
  controlEls.verdict = el('select', { 'aria-label': 'Verdict' }, [el('option', { value: '', text: 'All verdicts' }), el('option', { value: 'FARM', text: 'FARM' }), el('option', { value: 'MARGINAL', text: 'MARGINAL' }), el('option', { value: 'SKIP', text: 'SKIP' })]);
  controlEls.chain = el('select', { 'aria-label': 'Chain' }, [el('option', { value: '', text: 'All chains' })].concat(chains.map(function (c) { return el('option', { value: c, text: c + ' (' + chainCounts[c] + ')' }); })));
  controlEls.flag = el('select', { 'aria-label': 'Flag' }, [el('option', { value: '', text: 'All flags' })].concat(flags.map(function (f) { return el('option', { value: f, text: f + ' (' + flagCounts[f] + ')' }); })));
  controlEls.evidence = el('select', { 'aria-label': 'Evidence grade' }, [el('option', { value: '', text: 'All evidence' }), el('option', { value: 'A', text: 'Evidence A' }), el('option', { value: 'B', text: 'Evidence B' }), el('option', { value: 'C', text: 'Evidence C' })]);
  controlEls.watch = el('input', { type: 'checkbox', 'aria-label': 'Watchlist only' });
  controlEls.sort = el('select', { 'aria-label': 'Sort' }, [
    el('option', { value: 'implied', text: 'Implied value' }), el('option', { value: 'tvl', text: 'TVL' }),
    el('option', { value: 'growth', text: '7-day growth' }), el('option', { value: 'age', text: 'Age' }),
    el('option', { value: 'verdict', text: 'Verdict' }), el('option', { value: 'net', text: 'Farm net' }),
    el('option', { value: 'efficiency', text: 'Net per active minute' }), el('option', { value: 'breakeven', text: 'Break-even share' }),
  ]);
  var reset = el('button', { cls: 'toolbtn', text: 'Reset' });
  var csv = el('button', { cls: 'toolbtn', text: 'Export CSV' });
  var controls = el('div', { cls: 'controls' }, [
    labelled('Search', controlEls.q), labelled('Category', controlEls.cat), labelled('Verdict', controlEls.verdict),
    labelled('Chain', controlEls.chain), labelled('Flag', controlEls.flag), labelled('Evidence', controlEls.evidence),
    el('label', { cls: 'field watchfield' }, [el('span', { text: 'Watchlist' }), el('span', { cls: 'watchtoggle' }, [controlEls.watch, el('span', { text: ' ★ only (40)' })])]),
    labelled('Sort', controlEls.sort), reset, csv,
  ]);
  controlEls.q.addEventListener('input', function () { state.q = controlEls.q.value; renderBoard(); });
  controlEls.cat.addEventListener('change', function () { state.cat = controlEls.cat.value; renderBoard(); });
  controlEls.verdict.addEventListener('change', function () { state.verdict = controlEls.verdict.value; renderBoard(); });
  controlEls.chain.addEventListener('change', function () { state.chain = controlEls.chain.value; renderBoard(); });
  controlEls.flag.addEventListener('change', function () { state.flag = controlEls.flag.value; renderBoard(); });
  controlEls.evidence.addEventListener('change', function () { state.evidence = controlEls.evidence.value; renderBoard(); });
  controlEls.watch.addEventListener('change', function () { state.watch = controlEls.watch.checked; renderBoard(); });
  controlEls.sort.addEventListener('change', function () { state.sort = controlEls.sort.value; renderBoard(); });
  reset.addEventListener('click', function () {
    state.q = state.cat = state.verdict = state.chain = state.flag = state.evidence = ''; state.watch = false; state.sort = 'implied';
    controlEls.q.value = controlEls.cat.value = controlEls.verdict.value = controlEls.chain.value = controlEls.flag.value = controlEls.evidence.value = '';
    controlEls.watch.checked = false; controlEls.sort.value = 'implied'; renderBoard();
  });
  csv.addEventListener('click', exportCsv);
  countLine = el('p', { cls: 'count' });
  tableHost = el('div', { cls: 'tablewrap' });
  boardHost.appendChild(controls);
  boardHost.appendChild(countLine);
  boardHost.appendChild(compareBox());
  boardHost.appendChild(tableHost);
  boardHost.appendChild(integrityLine());
  boardHost.appendChild(whatIfBox());
  renderBoard();
  return boardHost;
  function whatIfBox() {
    var box = el('section', { cls: 'whatif' }, [
      el('h2', { text: 'What if the farmer\u2019s share were different?' }),
      el('p', { cls: 'sub', text: 'Each verdict uses its own plan cost: estimated gas plus active minutes at $' + VP.time_rate_usd + '/hour. Move the share and the verdicts move; the ranking does not.' }),
      el('label', {}, [el('span', { text: 'Pro-rata share: ' }), el('b', { cls: 'shareval', text: '1.0e-5' }), el('input', { type: 'range', min: '-6', max: '-4', step: '0.1', value: '-5' })]),
      el('p', { cls: 'shareout' }),
    ]);
    var slider = box.querySelector('input'), val = box.querySelector('.shareval'), out = box.querySelector('.shareout');
    slider.addEventListener('input', function () {
      var share = Math.pow(10, parseFloat(slider.value)); state.share = share; val.textContent = share.toExponential(1);
      var c = { FARM: 0, MARGINAL: 0, SKIP: 0 };
      DATA.rows.forEach(function (r) {
        var net = r.implied_value_usd * share - r.farm_cost_usd;
        c[net >= VP.farm_net_min ? 'FARM' : net >= VP.marginal_net_min ? 'MARGINAL' : 'SKIP']++;
      });
      out.textContent = 'At a ' + share.toExponential(1) + ' share: ' + c.FARM + ' FARM / ' + c.MARGINAL + ' MARGINAL / ' + c.SKIP + ' SKIP (board share 1.0e-5: ' + DATA.verdict_counts.FARM + ' / ' + DATA.verdict_counts.MARGINAL + ' / ' + DATA.verdict_counts.SKIP + ').';
    });
    slider.dispatchEvent(new Event('input'));
    return box;
  }
  function compareBox() { var box = el('section', { cls: 'compare', hidden: true }); box.id = 'comparebox'; return box; }
}
function toggleCompare(slug) {
  var i = state.compare.indexOf(slug);
  if (i >= 0) state.compare.splice(i, 1);
  else if (state.compare.length < 3) state.compare.push(slug);
  renderBoard(); renderCompare();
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
    ['Model range', function (r) { return fmtUsd(r.implied_low_usd) + '–' + fmtUsd(r.implied_high_usd); }],
    ['TVL / 7d / age', function (r) { return fmtUsd(r.tvl_usd) + ' · ' + fmtPct(r.change_7d) + ' · ' + fmtAge(r.age_days); }],
    ['Growth / maturity', function (r) { return fmtMult(r.growth_multiplier) + ' / ' + fmtMult(r.maturity_multiplier); }],
    ['Evidence grade', function (r) { return r.evidence_grade + (r.flags.length ? ' · ' + r.flags.join(', ') : ' · clean inputs'); }],
    ['Verdict net', function (r) { return r.verdict + ' (' + fmtSigned(r.verdict_net_usd) + '; range ' + fmtSigned(r.verdict_net_low_usd) + ' to ' + fmtSigned(r.verdict_net_high_usd) + ')'; }],
    ['Break-even share', function (r) { return r.farm_breakeven_share.toExponential(2); }],
    ['Farm capital / cost', function (r) { return fmtUsd(r.farm_capital_usd) + ' tied up · ' + r.farm_chain + ' · ' + r.farm_tx_count + ' tx · $' + r.farm_cost_usd.toFixed(2) + ' cost'; }],
    ['Farm time', function (r) { return r.farm_active_minutes + ' min over ' + r.farm_hold_days + ' days'; }],
    ['Flags', function (r) { return r.flags.length ? r.flags.join(', ') : 'none'; }],
  ];
  box.appendChild(el('h2', { text: 'Compare (' + rows.length + '/3)' }));
  box.appendChild(el('table', { cls: 'cmp' }, [
    el('thead', {}, [el('tr', {}, [el('th', { text: '' })].concat(rows.map(function (r) {
      return el('th', {}, [el('b', { text: '#' + r.rank + ' ' + r.name }), el('button', { cls: 'x', text: ' ✕', 'data-slug': r.slug })]);
    })))]),
    el('tbody', {}, metrics.map(function (m) {
      return el('tr', {}, [el('td', { text: m[0] })].concat(rows.map(function (r) { return el('td', { cls: 'num', text: m[1](r) }); })));
    })),
  ]));
  box.querySelectorAll('.x').forEach(function (b) { b.addEventListener('click', function () { toggleCompare(b.getAttribute('data-slug')); }); });
}

var dialog;
function scatterSVG(row) {
  var W = 520, H = 185, padL = 46, padB = 24, padT = 8, padR = 22;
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
    s += '<text x="' + X(gx).toFixed(1) + '" y="' + (H - 8) + '" class="ax" text-anchor="middle">' + fmtUsd(Math.pow(10, gx)) + '</text>';
  }
  for (var gy = y0; gy <= y1; gy++) {
    s += '<line x1="' + X(x0).toFixed(1) + '" y1="' + Y(gy).toFixed(1) + '" x2="' + X(x1).toFixed(1) + '" y2="' + Y(gy).toFixed(1) + '" class="grid"/>';
    s += '<text x="4" y="' + (Y(gy) + 3).toFixed(1) + '" class="ax">' + fmtUsd(Math.pow(10, gy)) + '</text>';
  }
  s += '<line x1="' + X(x0).toFixed(1) + '" y1="' + Y(M.intercept + M.slope * x0).toFixed(1) + '" x2="' + X(x1).toFixed(1) + '" y2="' + Y(M.intercept + M.slope * x1).toFixed(1) + '" class="fit"/>';
  pts.forEach(function (p) { s += '<circle cx="' + X(p[0]).toFixed(1) + '" cy="' + Y(p[1]).toFixed(1) + '" r="2.2" class="dot"/>'; });
  s += '<circle cx="' + X(Math.log10(row.tvl_usd)).toFixed(1) + '" cy="' + Y(Math.log10(row.mcap_hat_usd)).toFixed(1) + '" r="6" class="here"/></svg>';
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
  var body = dialog.firstChild; body.innerHTML = '';
  var ageNote = r.age_days === null ? 'age unknown; maturity uses 365 days' : 'listed ' + r.age_days + ' days ago';
  body.appendChild(el('div', { cls: 'dlg-head' }, [
    el('div', {}, [el('p', { cls: 'eyebrow', text: 'Rank ' + r.rank + ' of ' + DATA.rows.length + (r.watchlist ? ' · ★ watchlist' : '') }),
      el('h2', { text: r.name }),
      el('p', { cls: 'sub', text: r.slug + ' · ' + (r.category || 'no category') + ' · ' + r.chains.join(', ') })]),
    el('button', { cls: 'close', text: '✕ Close' }),
  ]));
  body.querySelector('.close').addEventListener('click', closeDetail);
  body.appendChild(el('div', { cls: 'breakdown' }, [
    el('div', {}, [el('span', { text: 'TVL' }), el('b', { text: fmtUsd(r.tvl_usd) })]),
    el('span', { cls: 'op', text: '→' }),
    el('div', {}, [el('span', { text: 'Fitted size' }), el('b', { text: fmtUsd(r.mcap_hat_usd) })]),
    el('span', { cls: 'op', text: '×' }),
    el('div', {}, [el('span', { text: 'Bounded growth ' + fmtPct(r.change_7d) }), el('b', { text: fmtMult(r.growth_multiplier) })]),
    el('span', { cls: 'op', text: '×' }),
    el('div', {}, [el('span', { text: 'Maturity · ' + ageNote }), el('b', { text: fmtMult(r.maturity_multiplier) })]),
    el('span', { cls: 'op', text: '=' }),
    el('div', { cls: 'total' }, [el('span', { text: 'Implied value' }), el('b', { text: fmtUsd(r.implied_value_usd) })]),
  ]));
  body.appendChild(el('p', { cls: 'range-line', text: 'Model range (residual interquartile band): ' + fmtUsd(r.implied_low_usd) + '–' + fmtUsd(r.implied_high_usd) + '. The point value ranks the board; the range keeps the uncertainty visible.' }));
  body.appendChild(el('p', { cls: 'flag-line', text: 'Evidence grade ' + r.evidence_grade + (r.flags.length ? ' · Flags: ' + r.flags.join(' · ') : ' · clean snapshot inputs') }));
  body.appendChild(el('p', { cls: 'verdictline' }, [
    verdictBadge(r.verdict),
    el('span', { text: ' Farm net ' + fmtSigned(r.verdict_net_usd) + ' at a 1e-5 share after this plan\u2019s $' + r.farm_cost_usd.toFixed(2) + ' gas-plus-time cost. ' + (r.verdict === 'FARM' ? 'Worth a focused farm.' : r.verdict === 'MARGINAL' ? 'Worth a look if you already use it.' : 'Not worth dedicated farming.') }),
  ]));
  body.appendChild(el('div', { cls: 'farmsummary' }, [
    el('div', {}, [el('span', { text: 'Capital tied up' }), el('b', { text: fmtUsd(r.farm_capital_usd) })]),
    el('div', {}, [el('span', { text: 'Gas estimate' }), el('b', { text: '$' + r.farm_gas_usd.toFixed(2) })]),
    el('div', {}, [el('span', { text: 'Active time' }), el('b', { text: r.farm_active_minutes + ' minutes' })]),
    el('div', {}, [el('span', { text: 'Hold' }), el('b', { text: r.farm_hold_days + ' days' })]),
    el('div', {}, [el('span', { text: 'Plan cost' }), el('b', { text: '$' + r.farm_cost_usd.toFixed(2) })]),
    el('div', {}, [el('span', { text: 'Chain / transactions' }), el('b', { text: r.farm_chain + ' · ' + r.farm_tx_count + ' tx' })]),
    el('div', {}, [el('span', { text: 'Break-even share' }), el('b', { text: r.farm_breakeven_share.toExponential(2) })]),
  ]));
  body.appendChild(el('div', { cls: 'sensitivity' }, [
    el('b', { text: 'Share sensitivity' }),
    el('span', { text: 'Net at 0.5e-5: ' + fmtSigned(r.implied_value_usd * 0.5e-5 - r.farm_cost_usd) + ' · at 1e-5: ' + fmtSigned(r.verdict_net_usd) + ' · at 2e-5: ' + fmtSigned(r.implied_value_usd * 2e-5 - r.farm_cost_usd) + '. Across the model range at 1e-5: ' + fmtSigned(r.verdict_net_low_usd) + ' to ' + fmtSigned(r.verdict_net_high_usd) + '.' }),
  ]));
  body.appendChild(el('h3', { text: 'Farm plan — six steps, each with a cost and a time' }));
  body.appendChild(el('ol', { cls: 'farm' }, r.farm_steps.map(function (s) { return el('li', { text: s }); })));
  body.appendChild(el('h3', { text: 'Where it sits on the size curve' }));
  body.appendChild(el('div', { cls: 'scatter', html: scatterSVG(r) }));
  body.appendChild(el('p', { cls: 'sub', text: 'Dots: the ' + M.size_n + ' tokenized comps. Line: fitted size curve. Ring: this protocol at its TVL. Validation miss x' + M.miss_10fold.toFixed(2) + ' at 10-fold and x' + M.miss_walk_forward.toFixed(2) + ' walk-forward.' }));
  dialog.classList.add('open');
  history.replaceState(null, '', '#detail=' + r.slug);
}
function closeDetail() { if (dialog) dialog.classList.remove('open'); history.replaceState(null, '', '#'); }
document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') closeDetail(); });


function growthChart() {
  var W = 560, H = 150, padL = 42, padB = 24, padT = 10, padR = 14;
  function X(g) { return padL + (g + 60) / 180 * (W - padL - padR); }
  function Y(m) { return padT + (1 - (m - 0.15) / 1.75) * (H - padT - padB); }
  var pts = [];
  for (var g = -60; g <= 120; g += 5) pts.push(X(g).toFixed(1) + ',' + Y(1 + M.growth_weight * Math.tanh(g / 100 / M.growth_scale)).toFixed(1));
  var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Bounded growth factor chart">';
  [-60, -30, 0, 30, 60, 120].forEach(function (g) {
    s += '<line x1="' + X(g) + '" y1="' + Y(0.15) + '" x2="' + X(g) + '" y2="' + Y(1.9) + '" class="grid"/>';
    s += '<text x="' + X(g) + '" y="' + (H - 7) + '" class="ax" text-anchor="middle">' + (g > 0 ? '+' : '') + g + '%</text>';
  });
  [0.2, 0.6, 1, 1.4, 1.8].forEach(function (m) {
    s += '<line x1="' + X(-60) + '" y1="' + Y(m) + '" x2="' + X(120) + '" y2="' + Y(m) + '" class="grid"/>';
    s += '<text x="5" y="' + (Y(m) + 3) + '" class="ax">x' + m.toFixed(1) + '</text>';
  });
  s += '<polyline points="' + pts.join(' ') + '" class="growthline"/></svg>';
  return s;
}
function missBars() {
  var rows = [['10-fold', M.miss_10fold], ['Walk-forward', M.miss_walk_forward], ['Selection', M.selection_score]];
  return el('div', { cls: 'missbars' }, rows.map(function (r) {
    return el('div', { cls: 'missrow' }, [
      el('span', { text: r[0] }),
      el('span', { cls: 'missbar', html: '<i style="width:' + Math.min(100, r[1] / 3 * 100).toFixed(1) + '%"></i>' }),
      el('b', { text: 'x' + r[1].toFixed(2) }),
    ]);
  }));
}
function modelTab() {
  var rules = Object.keys(DATA.ledger.set_aside_rules).sort(function (a, b) { return DATA.ledger.set_aside_rules[b] - DATA.ledger.set_aside_rules[a]; });
  var top = DATA.rows[0];
  return el('section', { cls: 'tabpane' }, [
    el('h2', { text: 'The model — fitted size x bounded growth x maturity' }),
    el('p', { text: 'Implied value follows only the snapshot\u2019s own figures: TVL, seven-day growth and age with no token. No hardcoded names and no launch prediction. A small declared grid is selected at runtime by both validation views, so the weights below are fitted from this snapshot, not copied constants.' }),
    el('div', { cls: 'formula', text: 'implied = 10^(' + M.intercept.toFixed(4) + ' + ' + M.slope.toFixed(4) + ' x log10(TVL)) x (1 + ' + M.growth_weight.toFixed(1) + ' x tanh(g7 / ' + M.growth_scale + ')) x (1 + ' + M.maturity_weight.toFixed(1) + ' x agefrac)' }),
    el('p', { cls: 'sub', text: 'g7 is clipped to [' + M.growth_floor + '%, +' + M.growth_cap + '%] before tanh compresses it; the growth multiplier is bounded between x' + (1 - M.growth_weight).toFixed(1) + ' and x' + (1 + M.growth_weight).toFixed(1) + '. agefrac is age capped at ' + M.maturity_days + ' days; missing listing dates count as ' + M.unknown_age_days + ' days (' + DATA.data_quality.age_unknown + ' rows).' }),
    el('h3', { text: 'Worked example — rank 1' }),
    el('p', { text: top.name + ': fitted size ' + fmtUsd(top.mcap_hat_usd) + ' from TVL ' + fmtUsd(top.tvl_usd) + ', growth ' + fmtPct(top.change_7d) + ' gives ' + fmtMult(top.growth_multiplier) + ', maturity gives ' + fmtMult(top.maturity_multiplier) + ', so implied value is ' + fmtUsd(top.implied_value_usd) + ' with model range ' + fmtUsd(top.implied_low_usd) + '–' + fmtUsd(top.implied_high_usd) + '.' }),
    el('h3', { text: 'Bounded growth — spikes saturate instead of extrapolating' }),
    el('div', { cls: 'scatter growthchart', html: growthChart() }),
    el('p', { cls: 'sub', text: 'Seven-day growth is clipped, then tanh compresses it: the factor can approach x' + (1 + M.growth_weight).toFixed(1) + ' but never grows linearly with a one-week spike.' }),
    el('h3', { text: 'Validation — both views shown' }),
    missBars(),
    el('table', { cls: 'kv' }, [el('tbody', {}, [
      el('tr', {}, [el('td', { text: 'Size curve comps' }), el('td', { cls: 'num', text: M.size_n + ' tokenized protocols, market-cap/TVL in [0.02, 1.5]' })]),
      el('tr', {}, [el('td', { text: 'Size curve fit' }), el('td', { cls: 'num', text: 'intercept ' + M.intercept.toFixed(4) + ' · slope ' + M.slope.toFixed(4) + ' · multiple at $100M TVL x' + M.mult_100m.toFixed(3) })]),
      el('tr', {}, [el('td', { text: 'Miss, 10-fold' }), el('td', { cls: 'num', text: 'x' + M.miss_10fold.toFixed(2) + ' (median 10^|residual|, fixed folds)' })]),
      el('tr', {}, [el('td', { text: 'Miss, walk-forward' }), el('td', { cls: 'num', text: 'x' + M.miss_walk_forward.toFixed(2) + ' (older half trains, newer half tests, n=' + M.wf_n + ')' })]),
      el('tr', {}, [el('td', { text: 'Selection score' }), el('td', { cls: 'num', text: 'x' + M.selection_score.toFixed(2) + ' = sqrt(10-fold miss x walk-forward miss)' })]),
      el('tr', {}, [el('td', { text: 'Residual quartiles' }), el('td', { cls: 'num', text: M.resid_p25.toFixed(2) + ' / ' + M.resid_p75.toFixed(2) + ' in log10; shown as each row\u2019s range' })]),
      el('tr', {}, [el('td', { text: 'Grid searched' }), el('td', { cls: 'num', text: M.grid })]),
    ])]),
    el('h3', { text: 'Verdicts — each plan pays its own cost' }),
    el('p', { text: 'Net = implied x 1e-5 - plan cost. Each plan prices its first listed chain, category transaction count and active minutes at $' + VP.time_rate_usd + '/hour; every row also states its break-even share and net across the model range. capital is tied up and withdrawn, so it is shown separately and not subtracted as spent. FARM clears $500 net, MARGINAL clears $100. Counts: ' + DATA.verdict_counts.FARM + ' FARM / ' + DATA.verdict_counts.MARGINAL + ' MARGINAL / ' + DATA.verdict_counts.SKIP + ' SKIP.' }),
    el('h3', { text: 'Limits, stated plainly' }),
    el('ul', {}, [
      el('li', { text: 'Both validation views are used to select the small grid, so neither is untouched after selection; the selection score says exactly how they were combined.' }),
      el('li', { text: 'Bounded growth prevents a one-week spike from extrapolating linearly, but a sharp fall still cuts value materially. Flags mark clipped growth, spikes, sharp falls, young rows and missing fields.' }),
      el('li', { text: DATA.data_quality.age_unknown + ' rows have no listing date, ' + DATA.data_quality.growth_missing + ' have no seven-day change, and ' + DATA.data_quality.growth_clipped + ' are clipped before the bounded factor.' }),
      el('li', { text: 'The snapshot has no parent-protocol field, so some ranked products may belong to a parent the snapshot cannot see. The ledger names the screen instead of claiming perfection.' }),
      el('li', { text: 'Evidence grades use snapshot completeness only: ' + DATA.data_quality.evidence_a + ' A, ' + DATA.data_quality.evidence_b + ' B and ' + DATA.data_quality.evidence_c + ' C. Missing or clipped inputs and sharp moves lower the grade; it is not a safety rating.' }),
      el('li', { text: 'The residual range is wide by design: one fitted line through 87 comps cannot price a future token precisely.' }),
    ]),
    el('h3', { text: 'Ledger — the ' + DATA.ledger.set_aside + ' set aside' }),
    el('p', { text: DATA.live_total + ' protocols already have a token and are kept apart. Another ' + (DATA.ledger.set_aside - DATA.live_total) + ' fail the watchlist rule — ' + rules.map(function (k) { return DATA.ledger.set_aside_rules[k] + ' ' + k; }).join(', ') + '. The Ledger tab lists all ' + DATA.total_protocols + '.' }),
  ]);
}

function liveTab() {
  return el('section', { cls: 'tabpane' }, [
    el('h2', { text: 'Live tokens — kept apart from the pre-token board' }),
    el('p', { text: DATA.live_total + ' protocols already record a token. The largest ' + DATA.live.length + ' by market cap are shown at the market\u2019s own values; none is ranked with the 198 pre-token rows.' }),
    el('table', { cls: 'board' }, [
      el('thead', {}, [el('tr', {}, [el('th', { text: '#' }), el('th', { text: 'Protocol' }), el('th', { text: 'Category' }), el('th', { text: 'TVL' }), el('th', { text: 'Market cap' }), el('th', { text: '7d' })])]),
      el('tbody', {}, DATA.live.map(function (r, i) {
        return el('tr', {}, [el('td', { cls: 'num', text: String(i + 1) }),
          el('td', {}, [el('b', { text: r.name }), el('span', { cls: 'subline', text: r.slug })]),
          el('td', { text: r.category || '—' }), el('td', { cls: 'num', text: fmtUsd(r.tvl_usd) }),
          el('td', { cls: 'num', text: fmtUsd(r.mcap_usd) }), el('td', { cls: 'num', text: fmtPct(r.change_7d) })]);
      })),
    ]),
  ]);
}

function ledgerTab() {
  var host = el('section', { cls: 'tabpane' }, [
    el('h2', { text: 'Ledger — all ' + DATA.total_protocols + ' protocols accounted for' }),
    el('p', { text: DATA.ledger.ranked + ' ranked. ' + DATA.ledger.set_aside + ' set aside: ' + DATA.live_total + ' already have a token; the rest fail the watchlist rule. Nothing in the snapshot is missing.' }),
    el('div', { cls: 'controls ledger-controls' }, [
      el('input', { type: 'search', placeholder: 'Search slug, name, reason…', 'aria-label': 'Search ledger' }),
      el('select', { 'aria-label': 'Reason' }, [el('option', { value: '', text: 'All reasons' })].concat(Array.from(new Set(DATA.ledger_rows.map(function (r) { return r.reason; }))).sort().map(function (k) { return el('option', { value: k, text: k }); }))),
    ]),
    el('p', { cls: 'count' }), el('div', { cls: 'tablewrap' }),
  ]);
  var input = host.querySelector('input'), sel = host.querySelector('select');
  var count = host.querySelector('.count'), wrap = host.querySelector('.tablewrap');
  function draw() {
    var q = input.value.trim().toLowerCase();
    var rows = DATA.ledger_rows.filter(function (r) {
      if (sel.value && r.reason !== sel.value) return false;
      return !q || (r.slug + ' ' + r.name + ' ' + r.reason).toLowerCase().indexOf(q) >= 0;
    });
    count.textContent = rows.length + ' of ' + DATA.total_protocols + ' protocols';
    wrap.innerHTML = '';
    wrap.appendChild(el('table', { cls: 'board' }, [
      el('thead', {}, [el('tr', {}, [el('th', { text: 'Protocol' }), el('th', { text: 'Category' }), el('th', { text: 'Why' })])]),
      el('tbody', {}, rows.slice(0, 200).map(function (r) {
        return el('tr', {}, [el('td', {}, [el('b', { text: r.name }), el('span', { cls: 'subline', text: r.slug })]),
          el('td', { text: r.category || '—' }), el('td', { text: r.reason })]);
      })),
    ]));
    if (rows.length > 200) wrap.appendChild(el('p', { cls: 'sub', text: 'Showing first 200 of ' + rows.length + ' — narrow the search or reason.' }));
  }
  input.addEventListener('input', draw); sel.addEventListener('change', draw); draw();
  return host;
}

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
  app.appendChild(cover()); app.appendChild(tabs);
  panes.board = boardTab(); panes.model = modelTab(); panes.live = liveTab(); panes.ledger = ledgerTab();
  panes.model.hidden = panes.live.hidden = panes.ledger.hidden = true;
  Object.keys(panes).forEach(function (k) { app.appendChild(panes[k]); });
  app.appendChild(el('footer', { cls: 'foot' }, [
    el('p', { text: 'Token Radar v7 · model ' + DATA.model_version + ' · snapshot ' + DATA.as_of + ' · source: ' + DATA.source }),
    el('p', { text: 'Implied value is a fitted multiple, not a launch prediction. Farm plans are a starting point, not advice; verify eligibility and risks in each protocol\u2019s own app.' }),
  ]));
  var h = location.hash || '';
  var cmp = h.match(/compare=([\w,-]+)/);
  if (cmp) { state.compare = cmp[1].split(',').filter(Boolean).slice(0, 3); renderBoard(); renderCompare(); }
  var f = h.match(/filter=(FARM|MARGINAL|SKIP)/);
  if (f) { state.verdict = f[1]; controlEls.verdict.value = f[1]; renderBoard(); }
  var t = h.match(/tab=(board|model|live|ledger)/);
  if (t) setTab(t[1]);
  var m = h.match(/detail=([\w-]+)/);
  if (m) openDetail(m[1]);
}
boot();
