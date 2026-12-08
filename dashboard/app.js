/* Token Radar vrx27. */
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
if (a >= 1e4) return s + '$' + Math.round(a / 1e3) + 'K';
if (a >= 1e3) return s + '$' + Math.round(a).toLocaleString('en-US');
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
    el('span', { cls: 'brand', text: '● Token Radar vrx27' }),
    el('span', { text: 'Snapshot ' + DATA.as_of + ' · ' + DATA.source + ' · ' + DATA.model_version }),
  ]),
  el('div', { cls: 'covergrid' }, [
    el('div', {}, [
      el('h1', { text: '198 pre-token protocols by fitted value' }),
      el('p', { cls: 'lede', text: '40/40 watchlist + 158 more — not a launch prediction.' }),
      el('p', { cls: 'evidence-line', text: 'Miss x' + M.miss_10fold.toFixed(2) + ' 10-fold · x' + M.miss_walk_forward.toFixed(2) + ' walk-forward · top ' + top.name + ' ' + fmtUsd(top.implied_value_usd) + '.' }),
    ]),
    el('div', { cls: 'stats' }, [
      stat('Watchlist', DATA.watchlist_size + ' / 40', DATA.board_below_floor + ' rows below $50M floor'),
      stat('Pre-token rows', String(DATA.board_size), DATA.verdict_counts.FARM + ' FARM · ' + DATA.verdict_counts.MARGINAL + ' MARGINAL · ' + DATA.verdict_counts.SKIP + ' SKIP'),
      stat('Live set aside', String(DATA.live_total), '0 overlap · largest ' + DATA.live.length + ' shown'),
      stat('Evidence', DATA.data_quality.evidence_a + ' A · ' + DATA.data_quality.evidence_b + ' B · ' + DATA.data_quality.evidence_c + ' C', 'all accounted for'),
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
return el('p', { cls: 'integrity', text: 'Integrity: ' + ok + '/' + DATA.rows.length + ' rows recompute · watchlist ' + wl + '/' + DATA.watchlist_size + (bad.length ? ' · mismatch: ' + bad.slice(0, 3).join(', ') : '') });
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
countLine.textContent = rows.length + '/' + DATA.rows.length + ' rows · sorted by ' + state.sort + ' · range = residual IQR · Pareto = non-dominated net/capital/minutes · select a row';
tableHost.innerHTML = '';
var table = el('table', { cls: 'board' }, [
  el('caption', { text: 'Pre-token protocols by fitted value — not a launch prediction.' }),
  el('thead', {}, [el('tr', {}, [
    el('th', { text: 'Rank' }), el('th', { text: 'Name' }), sortHeader('tvl', 'TVL'),
    sortHeader('growth', '7d'), sortHeader('age', 'Age'), sortHeader('implied', 'Implied value'),
    sortHeader('verdict', 'Verdict'), el('th', { text: 'Plan' }), el('th', { text: 'Cmp' }),
  ])]),
  el('tbody', {}, rows.map(function (r) {
    var tr = el('tr', { 'data-slug': r.slug }, [
      el('td', { cls: 'num rank', text: String(r.rank) }),
      el('td', {}, [
        el('b', { text: r.name }), el('span', { cls: 'watch', text: r.watchlist ? ' ★' : '' }), el('span', { cls: 'grade grade-' + r.evidence_grade.toLowerCase(), text: 'Evidence ' + r.evidence_grade }),
        queueOrder(r.slug) ? el('span', { cls: 'grade queuebadge', text: 'Queue #' + queueOrder(r.slug) }) : null,
        DATA.pareto.indexOf(r.slug) >= 0 ? el('span', { cls: 'grade queuebadge', text: 'Pareto' }) : null,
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
var head = ['rank','slug','name','category','chains','tvl_usd','change_7d','age_days','evidence_grade','implied_value_usd','implied_low_usd','implied_high_usd','verdict','verdict_net_usd','decision_net_usd','verdict_net_low_usd','verdict_net_high_usd','farm_breakeven_share','farm_chain','farm_tx_count','farm_capital_usd','farm_gas_usd','farm_active_minutes','farm_hold_days','farm_cost_usd','flags'];
function q(v) { return '"' + String(v === null || v === undefined ? '' : v).replace(/"/g, '""') + '"'; }
var csv = head.join(',') + '\n' + rows.map(function (r) {
  return [r.rank,r.slug,r.name,r.category,r.chains.join('|'),r.tvl_usd,r.change_7d,r.age_days,r.evidence_grade,r.implied_value_usd,r.implied_low_usd,r.implied_high_usd,r.verdict,r.verdict_net_usd,r.decision_net_usd,r.verdict_net_low_usd,r.verdict_net_high_usd,r.farm_breakeven_share,r.farm_chain,r.farm_tx_count,r.farm_capital_usd,r.farm_gas_usd,r.farm_active_minutes,r.farm_hold_days,r.farm_cost_usd,r.flags.join('|')].map(q).join(',');
}).join('\n');
var a = document.createElement('a');
a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
a.download = 'token-radar-vrx27.csv';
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
controlEls.q = el('input', { type: 'search', placeholder: 'Search name/chain', 'aria-label': 'Search' });
controlEls.cat = el('select', { 'aria-label': 'Category' }, [el('option', { value: '', text: 'All cats' })].concat(cats.map(function (c) { return el('option', { value: c, text: c }); })));
controlEls.verdict = el('select', { 'aria-label': 'Verdict' }, [el('option', { value: '', text: 'All' }), el('option', { value: 'FARM', text: 'FARM' }), el('option', { value: 'MARGINAL', text: 'MARGINAL' }), el('option', { value: 'SKIP', text: 'SKIP' })]);
controlEls.chain = el('select', { 'aria-label': 'Chain' }, [el('option', { value: '', text: 'All' })].concat(chains.map(function (c) { return el('option', { value: c, text: c + ' (' + chainCounts[c] + ')' }); })));
controlEls.flag = el('select', { 'aria-label': 'Flag' }, [el('option', { value: '', text: 'All' })].concat(flags.map(function (f) { return el('option', { value: f, text: f + ' (' + flagCounts[f] + ')' }); })));
controlEls.evidence = el('select', { 'aria-label': 'Evidence grade' }, [el('option', { value: '', text: 'All grades' }), el('option', { value: 'A', text: 'Evidence A' }), el('option', { value: 'B', text: 'Evidence B' }), el('option', { value: 'C', text: 'Evidence C' })]);
controlEls.watch = el('input', { type: 'checkbox', 'aria-label': 'Watchlist only' });
controlEls.sort = el('select', { 'aria-label': 'Sort' }, [
  el('option', { value: 'implied', text: 'Implied' }), el('option', { value: 'tvl', text: 'TVL' }),
  el('option', { value: 'growth', text: '7d growth' }), el('option', { value: 'age', text: 'Age' }),
  el('option', { value: 'verdict', text: 'Call' }), el('option', { value: 'net', text: 'Farm net' }),
  el('option', { value: 'efficiency', text: 'Net/minute' }), el('option', { value: 'breakeven', text: 'Break-even' }),
]);
var reset = el('button', { cls: 'toolbtn', text: 'Reset' });
var csv = el('button', { cls: 'toolbtn', text: 'CSV' });
var controls = el('div', { cls: 'controls' }, [
  labelled('Search', controlEls.q), labelled('Cat', controlEls.cat), labelled('Call', controlEls.verdict),
  labelled('Chain', controlEls.chain), labelled('Flag', controlEls.flag), labelled('Grade', controlEls.evidence),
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
var W = DATA.watchlist_proof;
boardHost.appendChild(el('p', { cls: 'accteq', text: 'Watchlist ' + W.ranked + '/' + W.size + ' · ranks ' + W.best_rank + '–' + W.worst_rank + ' median ' + W.median_rank + ' · ' + W.in_top10 + ' top10 · ' + W.in_top50 + ' top50' }));
boardHost.appendChild(compareBox());
boardHost.appendChild(tableHost);
boardHost.appendChild(integrityLine());
boardHost.appendChild(whatIfBox());
renderBoard();
return boardHost;
function whatIfBox() {
  var box = el('section', { cls: 'whatif' }, [
    el('h2', { text: 'Share sensitivity' }),
    el('p', { cls: 'sub', text: 'Each plan pays its own cost. Move the share; ranking stays.' }),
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
  ['Implied', function (r) { return fmtUsd(r.implied_value_usd); }],
  ['Model range', function (r) { return fmtUsd(r.implied_low_usd) + '–' + fmtUsd(r.implied_high_usd); }],
  ['TVL/7d/age', function (r) { return fmtUsd(r.tvl_usd) + ' · ' + fmtPct(r.change_7d) + ' · ' + fmtAge(r.age_days); }],
  ['Growth/maturity', function (r) { return fmtMult(r.growth_multiplier) + ' / ' + fmtMult(r.maturity_multiplier); }],
  ['Evidence', function (r) { return r.evidence_grade + (r.flags.length ? ' · ' + r.flags.join(', ') : ' · clean inputs'); }],
  ['Net / decision', function (r) { return r.verdict + ' (' + fmtSigned(r.verdict_net_usd) + '; decision ' + fmtSigned(r.decision_net_usd) + ')'; }],
  ['Break-even', function (r) { return r.farm_breakeven_share.toExponential(2); }],
  ['Capital / cost', function (r) { return fmtUsd(r.farm_capital_usd) + ' tied up · ' + r.farm_chain + ' · ' + r.farm_tx_count + ' tx · $' + r.farm_cost_usd.toFixed(2) + ' cost'; }],
  ['Time', function (r) { return r.farm_active_minutes + ' min over ' + r.farm_hold_days + ' days'; }],
  ['Pareto (net/capital/minutes)', function (r) { return DATA.pareto.indexOf(r.slug) >= 0 ? 'non-dominated in FARM+MARGINAL' : 'dominated or SKIP'; }],
  ['Flags', function (r) { return r.flags.length ? r.flags.join(', ') : 'none'; }],
];
box.appendChild(el('h2', { text: 'Compare ' + rows.length + '/3' }));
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
  el('div', {}, [el('span', { text: 'Size' }), el('b', { text: fmtUsd(r.mcap_hat_usd) })]),
  el('span', { cls: 'op', text: '×' }),
  el('div', {}, [el('span', { text: 'Bounded growth ' + fmtPct(r.change_7d) }), el('b', { text: fmtMult(r.growth_multiplier) })]),
  el('span', { cls: 'op', text: '×' }),
  el('div', {}, [el('span', { text: 'Maturity' }), el('b', { text: fmtMult(r.maturity_multiplier) })]),
  el('span', { cls: 'op', text: '=' }),
  el('div', { cls: 'total' }, [el('span', { text: 'Implied value' }), el('b', { text: fmtUsd(r.implied_value_usd) })]),
]));
body.appendChild(el('p', { cls: 'range-line', text: 'Range IQR ' + fmtUsd(r.implied_low_usd) + '–' + fmtUsd(r.implied_high_usd) + ' · local (15 nearest comps) ' + fmtUsd(r.implied_low_local_usd) + '–' + fmtUsd(r.implied_high_local_usd) + ' (width x' + r.range_width_factor.toFixed(2) + ').' }));
body.appendChild(el('p', { cls: 'flag-line', text: 'Evidence ' + r.evidence_grade + (r.flags.length ? ' · ' + r.flags.join(' · ') : ' · clean inputs') + ' · quality ' + r.quality_score + ' (' + r.quality_gate + ') · verdict ' + (r.robust ? 'holds at range-low' : 'flips inside the model range') }));
body.appendChild(el('p', { cls: 'verdictline' }, [
  verdictBadge(r.verdict),
  el('span', { text: ' Farm net ' + fmtSigned(r.verdict_net_usd) + ', decision net ' + fmtSigned(r.decision_net_usd) + ' after penalties — ' + r.verdict_reason + ' (margin ' + fmtSigned(r.verdict_margin_usd) + '). ' }),
]));
body.appendChild(el('div', { cls: 'farmsummary' }, [
  el('div', {}, [el('span', { text: 'Capital' }), el('b', { text: fmtUsd(r.farm_capital_usd) })]),
  el('div', {}, [el('span', { text: 'Gas' }), el('b', { text: '$' + r.farm_gas_usd.toFixed(2) })]),
  el('div', {}, [el('span', { text: 'Active' }), el('b', { text: r.farm_active_minutes + ' minutes' })]),
  el('div', {}, [el('span', { text: 'Hold' }), el('b', { text: r.farm_hold_days + ' days' })]),
  el('div', {}, [el('span', { text: 'Cost' }), el('b', { text: '$' + r.farm_cost_usd.toFixed(2) })]),
  el('div', {}, [el('span', { text: 'Chain / tx' }), el('b', { text: r.farm_chain + ' · ' + r.farm_tx_count + ' tx' })]),
  el('div', {}, [el('span', { text: 'Break-even share' }), el('b', { text: r.farm_breakeven_share.toExponential(2) })]),
]));
body.appendChild(el('div', { cls: 'sensitivity' }, [
  el('b', { text: 'Share sensitivity' }),
  el('span', { text: '0.5e-5 ' + fmtSigned(r.implied_value_usd * 0.5e-5 - r.farm_cost_usd) + ' · 2e-5 ' + fmtSigned(r.implied_value_usd * 2e-5 - r.farm_cost_usd) + ' · range ' + fmtSigned(r.verdict_net_low_usd) + ' to ' + fmtSigned(r.verdict_net_high_usd) }),
]));
body.appendChild(el('p', { cls: 'flag-line', text: 'Risk: ' + r.risk_tier + ' · ' + r.exit_trigger }));
body.appendChild(el('h3', { text: 'Farm plan' }));
body.appendChild(el('ol', { cls: 'farm' }, r.farm_steps.map(function (s) { return el('li', { text: s }); })));
body.appendChild(el('h3', { text: 'On the size curve' }));
body.appendChild(el('div', { cls: 'scatter', html: scatterSVG(r) }));
body.appendChild(el('p', { cls: 'sub', text: 'Dots: ' + M.size_n + ' comps. Ring: this protocol.' }));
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
function evidenceMap() {
var S = DATA.separation, Q = DATA.action_queue;
var rows = [
  ['1 Working radar', DATA.watchlist_proof.ranked + '/' + DATA.watchlist_proof.size + ' watchlist · median rank ' + DATA.watchlist_proof.median_rank + ' · ' + DATA.board_size + ' rows recompute'],
  ['2 Value model', 'curved TVL x bounded 7d x log age · miss x' + M.selection_score.toFixed(2) + ' · stability #' + M.stability.chosen_rank + '/' + M.stability.top_n + ' · ' + S.live_token + ' live apart'],
  ['3 Farm plans', '6 steps/row · exact queue ' + Q.items.length + '/' + Q.pool_size + ' · decision ' + fmtSigned(Q.totals.decision_net_usd) + ' · ' + Q.schedule.calendar_days + 'd schedule · quality-gated'],
  ['4 Page', 'filter/sort/compare/CSV · detail/queue/live/ledger'],
  ['5 Look', 'one palette · tabular numbers'],
];
return el('div', { cls: 'evmap' }, rows.map(function (r) {
  return el('div', {}, [el('b', { text: r[0] }), el('span', { text: r[1] })]);
}));
}
function residualChart() {
var max = Math.max.apply(null, M.resid_bins.map(function (b) { return b.count; }).concat([1]));
var f = function (v) { return 'x' + Math.pow(10, v).toFixed(2); };
return el('div', {}, [
  el('div', { cls: 'resid' }, M.resid_bins.map(function (b) {
    return el('div', { cls: 'residcol' }, [
      el('span', { cls: 'residbar', html: '<i style="height:' + Math.round(b.count / max * 100) + '%"></i>' }),
      el('b', { text: String(b.count) }), el('span', { text: b.label })]);
  })),
  el('p', { cls: 'sub', text: 'Residuals, ' + M.size_n + ' comps. p10 ' + f(M.resid_p10) + ' · median ' + f(M.resid_p50) + ' · p90 ' + f(M.resid_p90) + '.' }),
]);
}
function panel(rows) { return el('div', { cls: 'evmap' }, rows.map(function (r) { return el('div', {}, [el('b', { text: r[0] }), el('span', { text: r[1] })]); })); }
function auditPanel() { var A = DATA.audit; return panel([
['Audit', A.clean + ' clean rows · ' + A.with_issue + ' flagged'],
['Missing', A.age_unknown + ' no age · ' + A.growth_missing + ' no 7d'],
['Distorted', A.growth_clipped + ' clipped · ' + A.sharp_fall + ' fall · ' + A.spike + ' spike'],
['Robustness', 'FARM ' + A.farm_robust + '/' + A.farm_total + ' hold at range-low'],
['Marginal', A.marginal_robust + '/' + A.marginal_total + ' hold at range-low'],
]); }
function modelTab() {
var rules = Object.keys(DATA.ledger.set_aside_rules).sort(function (a, b) { return DATA.ledger.set_aside_rules[b] - DATA.ledger.set_aside_rules[a]; });
var top = DATA.rows[0];
return el('section', { cls: 'tabpane' }, [
  el('h2', { text: 'Model' }),
  evidenceMap(),
  auditPanel(),
  panel(DATA.threshold_sensitivity.map(function (x) { return ['Thresholds x' + x.scale, x.farm + ' FARM · ' + x.marginal + ' MARGINAL · ' + x.skip + ' SKIP']; })),
  panel([['Calibration', 'local range LOO coverage ' + Math.round(DATA.calibration.loo_coverage * 100) + '% vs global ' + Math.round(DATA.calibration.global_coverage * 100) + '% · width ' + DATA.calibration.loo_width.toFixed(2) + ' vs ' + DATA.calibration.global_width.toFixed(2) + ' log10']]),
  panel([['Stability', 'top-' + M.stability.top_n + ' grid configs x ' + M.stability.repeats + ' repeated folds · chosen ranks #' + M.stability.chosen_rank + ' · repeated miss x' + M.stability.repeated_median_miss.toFixed(2) + ' (p90 x' + M.stability.repeated_p90_miss.toFixed(2) + ')']]),
  panel(DATA.resid_breakdown.by_category.map(function (g) { return [g.label + ' comps', 'n=' + g.n + ' median x' + g.median_factor.toFixed(2) + ' miss x' + g.miss_factor.toFixed(2)]; })),
  el('p', { text: 'Value follows TVL, 7d growth, age only.' }),
  el('div', { cls: 'formula', text: 'implied = 10^(' + M.intercept.toFixed(4) + ' + ' + M.slope.toFixed(4) + 'x + ' + M.curvature.toFixed(4) + '(x-7.5)^2) x (1+' + M.growth_weight.toFixed(1) + ' tanh(g7/' + M.growth_scale + ')) x (1+' + M.maturity_weight.toFixed(1) + ' log-age), x=log10(TVL)' }),
    el('h3', { text: 'Example #1' }),
  el('p', { text: top.name + ': size ' + fmtUsd(top.mcap_hat_usd) + ' x growth ' + fmtMult(top.growth_multiplier) + ' x maturity ' + fmtMult(top.maturity_multiplier) + ' = ' + fmtUsd(top.implied_value_usd) + ' (' + fmtUsd(top.implied_low_usd) + '–' + fmtUsd(top.implied_high_usd) + ').' }),
  el('h3', { text: 'Growth' }),
  el('div', { cls: 'scatter growthchart', html: growthChart() }),
    el('h3', { text: 'Validation' }),
  missBars(),
  residualChart(),
  el('table', { cls: 'kv' }, [el('tbody', {}, [
    el('tr', {}, [el('td', { text: 'Comps' }), el('td', { cls: 'num', text: M.size_n + ' comps, mcap/TVL [0.02, 1.5]' })]),
    el('tr', {}, [el('td', { text: 'Size curve fit' }), el('td', { cls: 'num', text: 'intercept ' + M.intercept.toFixed(4) + ' · slope ' + M.slope.toFixed(4) + ' · curvature ' + M.curvature.toFixed(4) + ' (ridge ' + M.curvature_ridge + ') · x' + M.mult_100m.toFixed(3) + ' at $100M' })]),
    el('tr', {}, [el('td', { text: 'Miss 10-fold' }), el('td', { cls: 'num', text: 'x' + M.miss_10fold.toFixed(2) + ' (fixed folds)' })]),
    el('tr', {}, [el('td', { text: 'Miss walk-forward' }), el('td', { cls: 'num', text: 'x' + M.miss_walk_forward.toFixed(2) + ' (n=' + M.wf_n + ')' })]),
    el('tr', {}, [el('td', { text: 'Selection' }), el('td', { cls: 'num', text: 'x' + M.selection_score.toFixed(2) + ' = sqrt(10-fold x walk-forward)' })]),
    el('tr', {}, [el('td', { text: 'Quartiles' }), el('td', { cls: 'num', text: M.resid_p25.toFixed(2) + ' / ' + M.resid_p75.toFixed(2) + ' log10' })]),
    el('tr', {}, [el('td', { text: 'Grid' }), el('td', { cls: 'num', text: M.grid })]),
  ])]),
  el('h3', { text: 'Verdicts' }),
  el('p', { text: 'Decision = .55 net + .45 low net - penalties. FARM net>=$500, decision>=$250; MARGINAL net>=$100, decision>=$0: ' + DATA.verdict_counts.FARM + '/' + DATA.verdict_counts.MARGINAL + '/' + DATA.verdict_counts.SKIP + '.' }),
  el('h3', { text: 'Limits' }),
  el('ul', {}, [
    el('li', { text: 'Both validation views select the grid; neither is untouched.' }),
    el('li', { text: DATA.data_quality.age_unknown + ' no listing date, ' + DATA.data_quality.growth_missing + ' no 7d change, ' + DATA.data_quality.growth_clipped + ' clipped.' }),
    el('li', { text: 'Evidence = completeness, not safety; range stays wide.' }),
  ]),
  el('h3', { text: 'Ledger' }),
  el('p', { text: DATA.live_total + ' live apart; ' + (DATA.ledger.set_aside - DATA.live_total) + ' fail watchlist rule. Ledger lists all ' + DATA.total_protocols + '.' }),
]);
}
function queueOrder(slug) { var q = DATA.action_queue.items.find(function (i) { return i.slug === slug; }); return q ? q.order : 0; }
function buildQueue(capBudget, activeBudget) {
var Q = DATA.action_queue, gasBudget = Q.gas_budget_usd;
var pool = DATA.rows.filter(function (r) { return r.verdict !== 'SKIP' && r.decision_net_usd > 0 && r.quality_gate !== 'block'; })
  .sort(function (a, b) { return b.decision_net_usd / (b.farm_capital_usd + b.farm_active_minutes) - a.decision_net_usd / (a.farm_capital_usd + a.farm_active_minutes) || a.rank - b.rank; });
var suffix = [0]; for (var i = pool.length - 1; i >= 0; i--) suffix[i] = (suffix[i + 1] || 0) + Math.max(0, pool[i].decision_net_usd);
var best = -1, bestSet = [], chosen = [], byCat = {}, byChain = {};
(function search(i, cap, act, gas, high, val) {
  if (val + (suffix[i] || 0) <= best) return;
  if (i === pool.length) { best = val; bestSet = chosen.slice(); return; }
  var r = pool[i], cat = r.category || 'No category', hi = r.risk_tier === 'high' ? 1 : 0;
  if (cap + r.farm_capital_usd <= capBudget && act + r.farm_active_minutes <= activeBudget && gas + r.farm_gas_usd <= gasBudget
    && (byCat[cat] || 0) < Q.category_cap && (byChain[r.farm_chain] || 0) + r.farm_capital_usd <= Q.chain_capital_cap_usd && high + hi <= Q.high_risk_cap) {
    byCat[cat] = (byCat[cat] || 0) + 1; byChain[r.farm_chain] = (byChain[r.farm_chain] || 0) + r.farm_capital_usd; chosen.push(r);
    search(i + 1, cap + r.farm_capital_usd, act + r.farm_active_minutes, gas + r.farm_gas_usd, high + hi, val + r.decision_net_usd);
    chosen.pop(); byCat[cat]--; byChain[r.farm_chain] -= r.farm_capital_usd;
  }
  search(i + 1, cap, act, gas, high, val);
})(0, 0, 0, 0, 0, 0);
bestSet.sort(function (a, b) { return b.decision_net_usd - a.decision_net_usd || a.rank - b.rank; });
var picked = {}; bestSet.forEach(function (r) { picked[r.slug] = 1; });
var items = [], capital = 0, active = 0, gas = 0;
bestSet.forEach(function (r) {
  capital += r.farm_capital_usd; active += r.farm_active_minutes; gas += r.farm_gas_usd;
  items.push({ order: items.length + 1, slug: r.slug, name: r.name, rank: r.rank, category: r.category, chain: r.farm_chain,
    capital_usd: r.farm_capital_usd, gas_usd: r.farm_gas_usd, active_minutes: r.farm_active_minutes, hold_days: r.farm_hold_days,
    tx_count: r.farm_tx_count, cost_usd: r.farm_cost_usd, net_usd: r.verdict_net_usd, net_low_usd: r.verdict_net_low_usd,
    decision_net_usd: r.decision_net_usd, evidence_grade: r.evidence_grade,
    priority: r.decision_net_usd / (r.farm_capital_usd + r.farm_active_minutes),
    cumulative_capital_usd: capital, cumulative_active_minutes: active });
});
var reserves = pool.filter(function (r) { return !picked[r.slug]; })
  .sort(function (a, b) { return b.decision_net_usd - a.decision_net_usd || a.rank - b.rank; })
  .map(function (r) { return { name: r.name, rank: r.rank, reason: 'not in exact optimum' }; });
return { items: items, reserves: reserves, capital: capital, active: active, gas: gas, pool: pool.length };
}
function concentration(items, key) {
var sums = {}, total = 0;
items.forEach(function (i) { var k = key(i); sums[k] = (sums[k] || 0) + i.capital_usd; total += i.capital_usd; });
return Object.keys(sums).map(function (k) { return { label: k, capital_usd: sums[k], share: total ? sums[k] / total : 0 }; })
  .sort(function (a, b) { return b.capital_usd - a.capital_usd || (a.label < b.label ? -1 : 1); });
}
function concBars(title, rows, fmt) {
return el('div', { cls: 'conc' }, [el('h3', { text: title })].concat(rows.map(function (r) {
  return el('div', { cls: 'concrow' }, [el('span', { text: r.label }),
    el('span', { cls: 'concbar', html: '<i style="width:' + Math.round(r.share * 100) + '%"></i>' }),
    el('b', { text: (fmt ? fmt(r.capital_usd) : fmtUsd(r.capital_usd)) + ' · ' + Math.round(r.share * 100) + '%' })]);
})));
}
function queueTab() {
var Q = DATA.action_queue;
var host = el('section', { cls: 'tabpane' }, [
  el('h2', { text: 'Action queue' }),
  el('p', { text: 'Exact optimum over ' + Q.pool_size + ' decision nets: budgets + caps. Move a budget; optimum recomputes.' }),
  el('div', { cls: 'queuecontrols' }, [
    el('label', {}, [el('span', { text: 'Capital budget ' }), el('b', { cls: 'capval', text: fmtUsd(Q.capital_budget_usd) }),
      el('input', { type: 'range', min: '500', max: '2000', step: '250', value: String(Q.capital_budget_usd), 'aria-label': 'Capital' })]),
    el('label', {}, [el('span', { text: 'Active-time budget ' }), el('b', { cls: 'actval', text: Q.active_budget_minutes + ' min' }),
      el('input', { type: 'range', min: '240', max: '720', step: '60', value: String(Q.active_budget_minutes), 'aria-label': 'Time' })]),
    el('span', { cls: 'sub', text: 'Gas budget ' + fmtUsd(Q.gas_budget_usd) + ' · net at 1e-5 after plan cost' }),
  ]),
  panel([['Risk (FARM)', DATA.risk.farm_low + ' low · ' + DATA.risk.farm_medium + ' medium · ' + DATA.risk.farm_high + ' high']].concat(DATA.risk.checklist.map(function (c, i) { return ['Check ' + (i + 1), c]; }))),
  panel([['Quality gate', DATA.quality.pass + ' pass · ' + DATA.quality.caution + ' caution · ' + DATA.quality.block + ' block · pool blocked ' + DATA.quality.pool_blocked + ' · queue min quality ' + DATA.quality.queue_min_quality]]),
  panel([['Schedule', Q.schedule.calendar_days + ' calendar days · peak ' + Q.schedule.peak_weekly_minutes + 'm/week · ' + Q.schedule.batches.map(function (b) { return b.chain + ' day ' + b.setup_day; }).join(' · ')]]),
  panel(DATA.pareto_queues.map(function (x) { return [x.name, x.queued + ' queued · decision ' + fmtSigned(x.decision_net_usd) + ' · low ' + fmtSigned(x.net_low_usd) + ' · ' + fmtUsd(x.capital_usd) + ' · ' + x.active_minutes + 'm' + (x.dominated ? ' · dominated' : ' · Pareto')]; })),
  panel(DATA.scenarios.map(function (x) { return [x.name + ' scenario', x.queued + ' queued · ' + fmtUsd(x.capital_usd) + '/' + fmtUsd(x.capital_budget_usd) + ' · ' + x.active_minutes + '/' + x.active_budget_minutes + 'm · gas $' + x.gas_usd.toFixed(0) + ' · net ' + fmtSigned(x.net_usd) + ' (low ' + fmtSigned(x.net_low_usd) + ')']; })),
  el('div', { cls: 'queueout' }),
]);
var inputs = host.querySelectorAll('input'), out = host.querySelector('.queueout');
function draw() {
  var capB = parseFloat(inputs[0].value), actB = parseFloat(inputs[1].value);
  host.querySelector('.capval').textContent = fmtUsd(capB);
  host.querySelector('.actval').textContent = actB + ' min';
  var q = buildQueue(capB, actB), items = q.items;
  var tot = function (f) { return items.reduce(function (s, i) { return s + f(i); }, 0); };
  out.innerHTML = '';
  out.appendChild(el('div', { cls: 'stats queuestats' }, [
    stat('Queued', items.length + '/' + q.pool + ' pool', q.reserves.length + ' reserves · exact optimum'),
    stat('Capital', fmtUsd(q.capital) + ' / ' + fmtUsd(capB), 'withdrawn at exit'),
    stat('Gas + active time', '$' + q.gas.toFixed(2) + ' · ' + q.active + ' min', tot(function (i) { return i.tx_count; }) + ' tx · longest hold ' + Math.max.apply(null, items.map(function (i) { return i.hold_days; }).concat([0])) + ' days'),
    stat('Queue net', fmtSigned(tot(function (i) { return i.net_usd; })), 'decision ' + fmtSigned(tot(function (i) { return i.decision_net_usd; })) + ' · range-low ' + fmtSigned(tot(function (i) { return i.net_low_usd; }))),
  ]));
  out.appendChild(el('div', { cls: 'tablewrap' }, [el('table', { cls: 'board queuetable' }, [
    el('thead', {}, [el('tr', {}, ['Order','Protocol','Capital','Gas','Active','Hold','Net','Cumulative'].map(function (h) { return el('th', { text: h }); }))]),
    el('tbody', {}, items.map(function (i) {
      return el('tr', {}, [el('td', { cls: 'num rank', text: String(i.order) }),
        el('td', {}, [el('b', { text: i.name }), el('span', { cls: 'grade grade-' + i.evidence_grade.toLowerCase(), text: 'Evidence ' + i.evidence_grade }),
          el('span', { cls: 'subline', text: 'board #' + i.rank + ' · ' + (i.category || 'No category') + ' · ' + i.chain + ' · decision ' + fmtSigned(i.decision_net_usd) })]),
        el('td', { cls: 'num', text: fmtUsd(i.capital_usd) }), el('td', { cls: 'num', text: '$' + i.gas_usd.toFixed(2) }),
        el('td', { cls: 'num', text: i.active_minutes + 'm' }), el('td', { cls: 'num', text: i.hold_days + 'd' }),
        el('td', { cls: 'num', text: fmtSigned(i.net_usd) }),
        el('td', { cls: 'num', text: fmtUsd(i.cumulative_capital_usd) + ' · ' + i.cumulative_active_minutes + 'm' })]);
    })),
  ])]));
  out.appendChild(el('div', { cls: 'concgrid' }, [
    concBars('Chain concentration', concentration(items, function (i) { return i.chain; })),
    concBars('Category concentration', concentration(items, function (i) { return i.category || 'No category'; })),
  ]));
  var S = DATA.separation;
  out.appendChild(el('p', { cls: 'accteq', text: 'Separation: ' + S.total + ' = ' + S.ranked_pre_token + ' ranked + ' + S.live_token + ' live + ' + S.other_set_aside + ' other · overlap ' + S.overlap }));
  out.appendChild(el('p', { cls: 'reserves', text: 'Reserves: ' + (q.reserves.length ? q.reserves.map(function (r) { return '#' + r.rank + ' ' + r.name + ' (' + r.reason + ')'; }).join(' · ') : 'none') + '.' }));
}
inputs.forEach(function (i) { i.addEventListener('input', draw); });
draw();
return host;
}
function liveTab() {
var S = DATA.separation;
var seg = function (label, n, cls) {
  return el('div', { cls: 'acctseg ' + cls, style: 'flex:' + n }, [el('b', { text: String(n) }), el('span', { text: label })]);
};
return el('section', { cls: 'tabpane' }, [
  el('h2', { text: 'Live tokens — separation proof' }),
  el('p', { text: 'Ranked = no token recorded; live = token present, never ranked.' }),
  el('div', { cls: 'acct' }, [
    seg('ranked pre-token', S.ranked_pre_token, 'acct-ranked'),
    seg('live token, set aside', S.live_token, 'acct-live'),
    seg('other set aside (watchlist rule)', S.other_set_aside, 'acct-other'),
  ]),
  el('p', { cls: 'accteq', text: S.total + ' = ' + S.ranked_pre_token + ' ranked + ' + S.live_token + ' live + ' + S.other_set_aside + ' other · overlap ' + S.overlap }),
  el('div', { cls: 'concgrid' }, [
    concBars('Live mix by category', S.live_breakdown.map(function (r) { return { label: r.label, capital_usd: r.count, share: r.count / S.live_token }; }), function (n) { return String(n); }),
    el('div', { cls: 'conc' }, [el('h3', { text: 'Per-row rule' }),
      el('p', { cls: 'sub', text: 'No live row is scored.' })]),
  ]),
  el('table', { cls: 'board livetable' }, [
    el('thead', {}, [el('tr', {}, ['#','Protocol','Category','TVL','Market cap','Mcap/TVL','7d','Token evidence'].map(function (h) { return el('th', { text: h }); }))]),
    el('tbody', {}, DATA.live.map(function (r, i) {
      return el('tr', {}, [el('td', { cls: 'num', text: String(i + 1) }),
        el('td', {}, [el('b', { text: r.name }), el('span', { cls: 'subline', text: r.slug + ' · ' + r.chains.slice(0, 2).join(', ') })]),
        el('td', { text: r.category || '—' }), el('td', { cls: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { cls: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', { cls: 'num', text: r.mcap_tvl === null ? '—' : 'x' + r.mcap_tvl.toFixed(2) }),
        el('td', { cls: 'num', text: fmtPct(r.change_7d) }), el('td', { cls: 'evidencecell', text: r.token_evidence })]);
    })),
  ]),
]);
}
function ledgerTab() {
var host = el('section', { cls: 'tabpane' }, [
  el('h2', { text: 'Ledger — all ' + DATA.total_protocols + ' accounted for' }),
  el('p', { text: DATA.ledger.ranked + ' ranked, ' + DATA.ledger.set_aside + ' set aside (' + DATA.live_total + ' live-token). Nothing missing.' }),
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
  if (rows.length > 200) wrap.appendChild(el('p', { cls: 'sub', text: 'First 200 of ' + rows.length + ' — narrow search/reason.' }));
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
var tabs = el('nav', { cls: 'tabs' }, ['board', 'queue', 'model', 'live', 'ledger'].map(function (t) {
  var b = el('button', { cls: 'tabbtn' + (t === 'board' ? ' on' : ''), 'data-tab': t, text: t === 'board' ? 'Board' : t === 'queue' ? 'Action queue' : t === 'model' ? 'Model' : t === 'live' ? 'Live tokens' : 'Ledger' });
  b.addEventListener('click', function () { setTab(t); });
  return b;
}));
app.appendChild(cover()); app.appendChild(tabs);
panes.board = boardTab(); panes.queue = queueTab(); panes.model = modelTab(); panes.live = liveTab(); panes.ledger = ledgerTab();
panes.queue.hidden = panes.model.hidden = panes.live.hidden = panes.ledger.hidden = true;
Object.keys(panes).forEach(function (k) { app.appendChild(panes[k]); });
app.appendChild(el('footer', { cls: 'foot' }, [
  el('p', { text: 'Token Radar vrx27 · model ' + DATA.model_version + ' · snapshot ' + DATA.as_of + ' · source: ' + DATA.source }),
  el('p', { text: 'Fitted multiple, not advice; verify eligibility in-app.' }),
]));
var h = location.hash || '';
var cmp = h.match(/compare=([\w,-]+)/);
if (cmp) { state.compare = cmp[1].split(',').filter(Boolean).slice(0, 3); renderBoard(); renderCompare(); }
var f = h.match(/filter=(FARM|MARGINAL|SKIP)/);
if (f) { state.verdict = f[1]; controlEls.verdict.value = f[1]; renderBoard(); }
var t = h.match(/tab=(board|queue|model|live|ledger)/);
if (t) setTab(t[1]);
var m = h.match(/detail=([\w-]+)/);
if (m) openDetail(m[1]);
}
boot();
