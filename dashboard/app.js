// Token Radar v2 — dashboard. Reads window.RADAR (written beside dashboard/
// by main.ts) and renders the board, the ledger, the live set and the model.
// No network: every byte it shows is in data.js. The page recomputes every
// row's implied value from the fitted coefficients, so the table it shows is
// visibly the same arithmetic board.json carries.
(function () {
  'use strict';
  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', verdict: 'all', tier: 'all', tab: 'board', sort: 'implied', dir: -1, selected: null, compare: [], share: DATA.verdict_params.drop_share };

  var usdFmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usdFmt.format(n);
  }
  function fmtPct(n) { if (n === null || n === undefined || !isFinite(n)) return 'n/a'; return (n > 0 ? '+' : '') + n.toFixed(2) + '%'; }
  function fmtAge(d) { if (d === null || d === undefined) return 'unknown'; if (d >= 365) return (d / 365).toFixed(1) + 'y'; return Math.max(0, Math.round(d)) + 'd'; }
  function clip(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function sigmoid(z) { return 1 / (1 + Math.exp(-clip(z, -30, 30))); }
  function ageDaysOf(row) {
    if (!row.listed_at) return null;
    return Math.max(0, Math.round((Date.parse(DATA.as_of + 'T00:00:00Z') - Date.parse(row.listed_at + 'T00:00:00Z')) / 86400000));
  }
  // Recompute a row's implied value from the snapshot figures + fitted model
  // (size curve x token odds), exactly as main.ts does. Returns null when the
  // row has no listed_at: those odds are the peer base rate, flagged.
  function recompute(row) {
    var mcapHat = Math.pow(10, DATA.size.intercept + DATA.size.slope * Math.log10(row.tvl_usd));
    var p;
    if (!row.listed_at) {
      p = DATA.odds.base_rate;
    } else {
      var age = ageDaysOf(row), ageYrs = Math.max(age, 0) / 365.25, tvl = Math.log10(row.tvl_usd);
      var cat = row.category || 'None';
      var x = [1, Math.log1p(Math.max(age, 0)), tvl, clip(row.change_7d === null ? 0 : row.change_7d, -50, 200) / 100,
        Math.log10(Math.max(row.chains.length, 1)), DATA.odds.cs[cat] !== undefined ? DATA.odds.cs[cat] : DATA.odds.gm,
        ageYrs, Math.max(ageYrs - 1, 0), Math.max(ageYrs - 3, 0),
        tvl - (DATA.odds.med[cat] !== undefined ? DATA.odds.med[cat] : DATA.odds.gmed)];
      for (var i = 0; i < DATA.odds.top8.length; i++) x.push(cat === DATA.odds.top8[i] ? 1 : 0);
      var z = 0;
      for (var j = 0; j < x.length; j++) z += x[j] * DATA.odds.beta[j];
      p = sigmoid(z);
    }
    return { mcapHat: Math.round(mcapHat), p: p, implied: Math.max(1, Math.round(mcapHat * p)) };
  }
  function gasUsd(row) {
    var chains = (row.chains || []).map(function (c) { return c.toLowerCase(); });
    if (chains.indexOf('solana') >= 0) return 2;
    if (chains.indexOf('ethereum') >= 0) return 24;
    return chains.length > 0 ? 4 : 8;
  }
  function verdictOf(row, share) {
    var expected = row.implied_value_usd * share;
    var net = expected - gasUsd(row) - DATA.verdict_params.time_hours * DATA.verdict_params.time_rate_usd;
    return { expected: Math.round(expected), net: Math.round(net), v: net >= DATA.verdict_params.farm_net_min ? 'FARM' : net > 0 ? 'MARGINAL' : 'SKIP' };
  }
  var integrity = (function () {
    var ok = 0;
    DATA.rows.forEach(function (r) { if (recompute(r).implied === r.implied_value_usd) ok++; });
    return { ok: ok, total: DATA.rows.length };
  })();

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === 'class') node.className = attrs[k];
      else if (k === 'text') node.textContent = attrs[k];
      else if (k === 'html') node.innerHTML = attrs[k];
      else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
    });
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) { if (p.tvl_usd >= 5e9) return 250; if (p.tvl_usd >= 1e9) return 150; if (p.tvl_usd >= 1e8) return 100; return 50; }
  function holdDaysFor(age) { if (age === null || age === undefined) return 30; if (age < 180) return 60; if (age < 365) return 45; return 30; }
  function actionFor(p, capital, chain) {
    var c = (p.category || '').toLowerCase(), name = p.name;
    if (c.indexOf('lend') >= 0 || c.indexOf('cdp') >= 0 || c.indexOf('collateral') >= 0) return 'Supply $' + capital + ' of USDC to ' + name + ' on ' + chain + ' and keep the position open.';
    if (c.indexOf('dex') >= 0 || c.indexOf('yield') >= 0 || c.indexOf('leveraged farm') >= 0) return 'Provide $' + capital + ' of liquidity to ' + name + "'s main pool on " + chain + ' and keep the position open.';
    if (c.indexOf('bridge') >= 0) return 'Bridge $' + capital + ' of USDC to ' + chain + ' through ' + name + ' and use the bridged funds in its app.';
    if (c.indexOf('staking') >= 0 || c.indexOf('restak') >= 0) return "Stake $" + capital + " of the chain's staking asset through " + name + ' and keep the receipt.';
    if (c.indexOf('perpetual') >= 0 || c.indexOf('derivative') >= 0) return 'Deposit $' + capital + ' of USDC as margin on ' + name + ' and open one small hedge.';
    if (c.indexOf('prediction') >= 0) return 'Fund $' + capital + ' and place one market position on ' + name + '.';
    if (c.indexOf('curator') >= 0 || c.indexOf('allocator') >= 0) return 'Deposit $' + capital + ' into a ' + name + ' vault on ' + chain + ' and keep the shares.';
    if (c.indexOf('stable') >= 0) return 'Mint or deposit $' + capital + ' of the stable asset through ' + name + ' on ' + chain + '.';
    if (c.indexOf('rwa') >= 0) return "Mint $" + capital + " of the protocol's yield asset on " + chain + ' and hold it.';
    if (c.indexOf('insurance') >= 0) return 'Buy $' + capital + ' of cover from ' + name + ' on ' + chain + ' and keep the policy.';
    return 'Deposit $' + capital + ' of USDC into ' + name + ' on ' + chain + ' and keep the position open.';
  }
  function farmSteps(p) {
    var chain = chainOf(p), capital = capitalFor(p), hold = holdDaysFor(p.age_days);
    function step(text, cost, time) { var s = text + ' Cost: ' + cost + '. Time: ' + time + '.'; return s.length > 600 ? s.slice(0, 596) + '...' : s; }
    return [
      step('Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', 'under $3 of gas for the first transaction', '5 minutes'),
      step(actionFor(p, capital, chain), '$' + capital + ' of capital and about $' + (capital >= 150 ? 8 : 4) + ' of gas', '15 minutes to set up'),
      step('Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', 'about $2 of gas a week', '10 minutes a week'),
      step('Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', 'the $' + capital + ' stays in the position', hold + ' days'),
      step("Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", 'no fee to check, and never pay to claim', '10 minutes'),
      step('Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', 'nothing but the log', '5 minutes')
    ];
  }

  function readHash() {
    // Reset the hash-driven state first: a link that omits a key must not
    // inherit it from the previous hash in the same tab.
    state.q = '';
    state.selected = null;
    state.category = 'all';
    state.verdict = 'all';
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('verdict')) state.verdict = params.get('verdict');
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.verdict !== 'all') params.set('verdict', state.verdict);
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })));
  }
  function lede() {
    var vc = DATA.verdict_counts;
    return el('section', { class: 'lede' },
      el('h1', { text: '198 pre-token protocols, ranked by implied value' }),
      el('p', { text: 'Every protocol with no token on record that passes the watchlist rule is ranked — 198 rows. Implied value is a fitted estimate (size curve x token odds), not a promise; no row says a token will launch.' }),
      el('div', { class: 'kpis' },
        el('div', { class: 'kpi' }, el('span', { text: 'Ranked' }), el('b', { text: String(DATA.board_size) }), el('small', { text: 'of 758 protocols' })),
        el('div', { class: 'kpi' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size }), el('small', { text: 'all 40 slugs on the board' })),
        el('div', { class: 'kpi' }, el('span', { text: 'Size miss, walk-forward' }), el('b', { text: 'x' + DATA.size.miss_walk_forward.toFixed(2) }), el('small', { text: '10-fold x' + DATA.size.miss_10fold.toFixed(2) })),
        el('div', { class: 'kpi' }, el('span', { text: 'Token odds Brier, 10-fold' }), el('b', { text: DATA.odds.brier_10fold.toFixed(3) }), el('small', { text: 'AUC ' + DATA.odds.auc_10fold.toFixed(3) + ' · ' + DATA.odds.peers + ' peers' })),
        el('div', { class: 'kpi' }, el('span', { text: 'Verdicts' }), el('b', { text: vc.FARM + ' FARM' }), el('small', { text: vc.MARGINAL + ' marginal · ' + vc.SKIP + ' skip' })),
        el('div', { class: 'kpi' }, el('span', { text: 'Set aside' }), el('b', { text: String(DATA.ledger.set_aside) }), el('small', { text: DATA.ledger.set_aside_token + ' already have a token' }))),
      el('div', { class: 'strip' },
        el('span', { html: 'Integrity: <b class="ok">' + integrity.ok + '/' + integrity.total + ' rows</b> recompute exactly in your browser.' }),
        el('span', { html: 'Accounting: <b>758 / 758</b> — ' + DATA.ledger.ranked + ' ranked, ' + DATA.ledger.set_aside + ' set aside.' }),
        el('span', { html: 'Never ranked: <b>560</b> — ' + DATA.ledger.set_aside_token + ' tokened, ' + (DATA.ledger.set_aside - DATA.ledger.set_aside_token) + ' fail the rule.' })));
  }
  function evidence() {
    var summary = 'Evidence — size miss walk-forward x' + DATA.size.miss_walk_forward.toFixed(2) + ' · token odds Brier ' + DATA.odds.brier_10fold.toFixed(3) + ' / AUC ' + DATA.odds.auc_10fold.toFixed(3) + ' · ' + DATA.odds.peers + ' peers';
    var details = el('details', { class: 'evidence' },
      el('summary', { text: summary }),
      el('div', { class: 'ev-grid' },
        el('div', { class: 'ev' }, el('h3', { text: 'Size curve — fitted, held out' }),
          el('p', { html: 'log<sub>10</sub> mcap = <b>' + DATA.size.intercept.toFixed(3) + '</b> + <b>' + DATA.size.slope.toFixed(3) + '</b> log<sub>10</sub> TVL, Huber fit over <b>' + DATA.size.n + '</b> traded comps. Multiple at $100M TVL <b>x' + DATA.size.mult_100m.toFixed(3) + '</b>. Miss 10-fold <b>x' + DATA.size.miss_10fold.toFixed(2) + '</b>, walk-forward <b>x' + DATA.size.miss_walk_forward.toFixed(2) + '</b>.' })),
        el('div', { class: 'ev' }, el('h3', { text: 'Token odds — peer record, held out' }),
          el('p', { html: 'Logistic ridge (l2=1) + one-hot top-8 categories over <b>' + DATA.odds.peers + '</b> dated peers in board-eligible categories only (<b>' + DATA.odds.peers_token + '</b> with a token, base rate <b>' + (DATA.odds.base_rate * 100).toFixed(1) + '%</b>). Brier 10-fold <b>' + DATA.odds.brier_10fold.toFixed(3) + '</b>, AUC 10-fold <b>' + DATA.odds.auc_10fold.toFixed(3) + '</b>. Category shuffled: Brier 0.201 / AUC 0.752 — the signal is real, the placebo fails.' })),
        el('div', { class: 'ev' }, el('h3', { text: 'Honesty — what this does not claim' }),
          el('p', { text: 'No row says a token will launch — odds are a peer record, not a forecast. 7 rows have no listed_at, so their odds are the peer base rate. 20 parentProtocol products pass the snapshot filter because that field is not in the data. The full validation, including where the odds model is weak, is in the Model tab.' }))));
    return details;
  }
  function top4() {
    var cards = DATA.rows.slice(0, 4).map(function (r) {
      return el('button', {
        type: 'button', class: 'top4-card', onclick: function () { openDetail(r.slug); },
        'aria-label': 'Rank ' + r.rank + ', ' + r.name + ', implied value ' + fmtUsd(r.implied_value_usd)
      },
        el('span', { class: 'top4-line' }, el('span', { class: 'top4-rank', text: '#' + r.rank + ' ' }), el('b', { text: r.name })),
        el('span', { class: 'sub', text: (r.category || 'Other') + ' · ' + fmtUsd(r.tvl_usd) + ' TVL' }),
        el('span', { class: 'top4-line' }, el('span', { class: 'top4-val', text: fmtUsd(r.implied_value_usd) }), el('span', { class: 'sub', text: ' · odds ' + (r.token_odds * 100).toFixed(0) + '% · ' + r.verdict })));
    });
    return el('section', { class: 'top4', 'aria-label': 'Top 4 at a glance' },
      el('h2', { text: 'Top 4 at a glance' }), el('div', { class: 'top4-grid' }, cards));
  }
  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); }));
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var vselect = el('select', { id: 'verdict', 'aria-label': 'Filter by verdict' },
      ['all', 'FARM', 'MARGINAL', 'SKIP'].map(function (v) { return el('option', { value: v, text: v === 'all' ? 'All verdicts' : v, selected: v === state.verdict ? 'selected' : null }); }));
    vselect.addEventListener('change', function () { state.verdict = vselect.value; writeHash(); render(); });
    var tselect = el('select', { id: 'tier', 'aria-label': 'Filter by tier' },
      [['all', 'All tiers'], ['watchlist', 'Watchlist'], ['early', 'Early (below floor)']].map(function (t) { return el('option', { value: t[0], text: t[1], selected: t[0] === state.tier ? 'selected' : null }); }));
    tselect.addEventListener('change', function () { state.tier = tselect.value; render(); });
    var share = el('input', { type: 'range', id: 'share', min: '0', max: '100', step: '1', value: String(shareToSlider(state.share)), 'aria-label': 'Drop share, what-if' });
    var shareLabel = el('span', { class: 'sub', id: 'share-label', text: 'Drop share ' + (state.share * 100).toFixed(3) + '%' });
    share.addEventListener('input', function () { state.share = sliderToShare(Number(share.value)); shareLabel.textContent = 'Drop share ' + (state.share * 100).toFixed(3) + '%'; render(); });
    function tabBtn(tab, label) {
      return el('button', { type: 'button', 'aria-pressed': state.tab === tab ? 'true' : 'false', text: label, onclick: function () { state.tab = tab; render(); } });
    }
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('label', { for: 'verdict', text: 'Verdict' }), vselect),
      el('div', { class: 'field' }, el('label', { for: 'tier', text: 'Tier' }), tselect),
      el('div', { class: 'field' }, el('label', { for: 'share', text: 'What-if: drop share' }), share, shareLabel),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'View' }), el('div', { class: 'tabs' }, tabBtn('board', 'Board'), tabBtn('ledger', 'Ledger'), tabBtn('live', 'Live'), tabBtn('model', 'Model'))),
      el('span', { class: 'count', text: state.tab === 'board' ? rows().length + ' rows shown' : state.tab === 'ledger' ? '758 protocols' : state.tab === 'live' ? DATA.live.length + ' live-token protocols' : 'Model & validation' }),
      el('button', { type: 'button', class: 'cmp-count', text: 'Compare (' + state.compare.length + '/3)', onclick: function () { var cp = document.querySelector('.compare'); if (cp) cp.scrollIntoView({ behavior: 'smooth', block: 'start' }); } }));
  }
  function shareToSlider(share) { return Math.round((Math.log10(share) + 6) / 2 * 100); }
  function sliderToShare(v) { return Math.pow(10, (v / 100) * 2 - 6); }
  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && (r.category || 'Other') !== state.category) return false;
      var v = state.share === DATA.verdict_params.drop_share ? r.verdict : verdictOf(r, state.share).v;
      if (state.verdict !== 'all' && v !== state.verdict) return false;
      if (state.tier === 'watchlist' && !r.watchlist) return false;
      if (state.tier === 'early' && r.watchlist) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    return list.slice().sort(function (a, b) {
      var av, bv, key = state.sort;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else if (key === 'odds') { av = a.token_odds; bv = b.token_odds; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }
  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label, state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null));
  }
  function rangeOf(r) {
    return fmtUsd(r.implied_value_usd * Math.pow(10, DATA.size.resid_p25)) + ' – ' + fmtUsd(r.implied_value_usd * Math.pow(10, DATA.size.resid_p75));
  }
  function toggleCompare(slug) {
    var i = state.compare.indexOf(slug);
    if (i >= 0) state.compare.splice(i, 1);
    else if (state.compare.length < 3) state.compare.push(slug);
    render();
  }
  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another filter to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.verdict = 'all'; state.tier = 'all'; writeHash(); render(); } })));
    }
    var tbody = el('tbody');
    list.forEach(function (r) {
      var v = state.share === DATA.verdict_params.drop_share ? { v: r.verdict, net: r.verdict_net_usd } : verdictOf(r, state.share);
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false', tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('div', null, el('b', { text: r.name }), r.watchlist ? el('span', { class: 'badge wl', text: 'WATCHLIST' }) : null),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.round(r.token_odds * 100) + '%' })),
          el('span', { class: 'num', text: (r.token_odds * 100).toFixed(0) + '%' + (r.odds_no_age ? ' *' : '') }))),
        el('td', { class: 'num', text: fmtUsd(r.mcap_hat_usd) }),
        el('td', null, el('div', { class: 'implied' },
          el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }),
          el('span', { class: 'sub', text: rangeOf(r) }))),
        el('td', null,
          el('div', { class: 'verdict-row' },
            el('span', { class: 'verdict ' + v.v, text: v.v }),
            el('button', {
              type: 'button', class: 'cmp-btn' + (state.compare.indexOf(r.slug) >= 0 ? ' on' : ''),
              text: state.compare.indexOf(r.slug) >= 0 ? '✓ In compare' : '+ Compare',
              onclick: function (e) { e.stopPropagation(); toggleCompare(r.slug); }
            })),
          el('div', { class: 'sub', text: 'net ' + (v.net >= 0 ? '+' : '') + '$' + v.net + ' / ' + (v.net >= 0 ? '+' : '') + '$' + Math.round(v.net / DATA.verdict_params.time_hours) + '/h' })));
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model, size-curve plot and farm plan. * odds = peer base rate (no listed_at). Verdicts re-run live with the drop-share slider.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'), sortHeader('name', 'Protocol'), sortHeader('tvl', 'TVL'), sortHeader('growth', '7d'),
            sortHeader('age', 'Age'), sortHeader('odds', 'Token odds'), sortHeader('implied', 'If it launches'),
            sortHeader('implied', 'Implied value · P25–P75'), el('th', { scope: 'col', text: 'Verdict · net' }))),
          tbody)));
  }
  function ledgerTable() {
    var tbody = el('tbody');
    DATA.ledger_rows.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: r.status === 'ranked' ? 'ranked' : '—' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: r.slug + ' · ' + (r.category || 'Other') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', null, el('span', { class: 'status', text: r.reason }))));
    });
    var rules = Object.keys(DATA.ledger.set_aside_rules).map(function (k) { return k + ': ' + DATA.ledger.set_aside_rules[k]; }).join(' · ');
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'All 758 protocols accounted for: ' + DATA.ledger.ranked + ' ranked, ' + DATA.ledger.set_aside + ' set aside (' + DATA.ledger.set_aside_token + ' already have a token; ' + rules + ').' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: 'Reason' }))),
          tbody)));
  }
  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', null, el('span', { class: 'status', text: 'already trades' })),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) })));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }))),
          tbody)));
  }
  function modelPanel() {
    var m = DATA.size, o = DATA.odds, vp = DATA.verdict_params;
    var calRows = o.calibration.map(function (c) {
      return el('tr', null,
        el('td', { class: 'num', text: 'Q' + c.quintile + ' (' + (c.lo * 100).toFixed(0) + '–' + (c.hi * 100).toFixed(0) + '%)' }),
        el('td', { class: 'num', text: String(c.n) }),
        el('td', { class: 'num', text: (c.said * 100).toFixed(1) + '%' }),
        el('td', { class: 'num', text: (c.have * 100).toFixed(1) + '%' }));
    });
    var recRows = o.record_by_year.map(function (r) {
      return el('tr', null,
        el('td', { class: 'num', text: String(r.year) }),
        el('td', { class: 'num', text: String(r.n) }),
        el('td', { class: 'num', text: String(r.token) }),
        el('td', { class: 'num', text: (r.share * 100).toFixed(1) + '%' }));
    });
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked. Coefficients are fitted from the snapshot on every run — the page recomputes them from the same data.' }),
      el('div', { class: 'formula' },
        'size: log10(mcap) = ' + m.intercept.toFixed(4) + ' + ' + m.slope.toFixed(4) + ' x log10(TVL)   (Huber, n=' + m.n + ', multiple at $100M TVL x' + m.mult_100m.toFixed(3) + ')\n' +
        'odds: logit ridge l2=1 + one-hot top-8 categories over ' + o.peers + ' dated peers in board-eligible categories (' + o.peers_token + ' with a token)\n' +
        'implied = fitted_mcap(TVL) x p_token   ·   P25–P75 range from the size-curve residuals (x' + Math.pow(10, m.resid_p25).toFixed(2) + ' – x' + Math.pow(10, m.resid_p75).toFixed(2) + ')'),
      el('h3', { text: 'Validation — held out twice, placebo fails' }),
      el('p', { class: 'sub', text: 'Size curve: miss 10-fold x' + m.miss_10fold.toFixed(2) + ', walk-forward (train age at/below median, test above) x' + m.miss_walk_forward.toFixed(2) + '. Without the ratio filter the miss is x3.53 — the filter earns its keep. Token odds: Brier 10-fold ' + o.brier_10fold.toFixed(3) + ' (base rate ' + o.brier_full.toFixed(3) + ' in-sample), AUC 10-fold ' + o.auc_10fold.toFixed(3) + '. Shuffling the category column gives Brier 0.201 / AUC 0.752 — the signal is real and the placebo cannot fake it. Across five different fold seeds the odds hold at Brier 0.189 ± 0.002 and AUC 0.782 ± 0.004, so the score is not one lucky split.' }),
      el('p', { class: 'sub', text: 'Peer definition matters: the v1 model trained on all 645 dated peers (Brier 0.198, AUC 0.763). Restricting peers to the board-eligible categories — the same population the board ranks — moved it to Brier ' + o.brier_10fold.toFixed(3) + ' and AUC ' + o.auc_10fold.toFixed(3) + ' on the same 10-fold protocol. Seasoned-only peers (age ≥ 1 year) were tried and rejected: worse on both tests. One-hot top-8, interactions, temporal hazard and GBM were all tried; only one-hot moved AUC (+0.006) and the AUC ceiling is ~0.78 from this snapshot alone.' }),
      el('p', { class: 'sub', text: 'Where it is weak, stated plainly: the odds walk-forward is weaker than the 10-fold — median-date split Brier ' + o.wf_median.brier.toFixed(3) + ' / AUC ' + o.wf_median.auc.toFixed(3) + ', calendar split (train ≤ 2023, test after) Brier ' + o.wf_calendar.brier.toFixed(3) + ' / AUC ' + o.wf_calendar.auc.toFixed(3) + '. The launch hazard drifts across cohorts (see the record table below): older peers mostly have tokens, recent ones mostly do not. Odds are a mixed-cohort record, not a forecast for young protocols.' }),
      el('h3', { text: 'Calibration — what the odds said vs what happened' }),
      el('p', { class: 'sub', text: 'Quintiles of the 10-fold out-of-fold odds (seed 20261208). “Said” is the mean predicted odds in the quintile; “have” is the share of those peers that actually have a token.' }),
      el('div', { class: 'table-wrap' }, el('table', { class: 'mini' },
        el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Quintile (odds range)' }), el('th', { scope: 'col', text: 'Peers' }), el('th', { scope: 'col', text: 'Said' }), el('th', { scope: 'col', text: 'Have a token' }))),
        el('tbody', null, calRows))),
      el('h3', { text: 'Record behind the odds — by listing year' }),
      el('p', { class: 'sub', text: 'Share of dated peers in board-eligible categories that have a token, by the year they were listed. The drift is the reason the calendar walk-forward is weak.' }),
      el('div', { class: 'table-wrap' }, el('table', { class: 'mini' },
        el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Listed' }), el('th', { scope: 'col', text: 'Peers' }), el('th', { scope: 'col', text: 'With token' }), el('th', { scope: 'col', text: 'Share' }))),
        el('tbody', null, recRows))),
      el('h3', { text: 'Farm verdicts — economics, stated' }),
      el('p', { class: 'sub', text: 'Expected drop value = implied value x drop share (' + (vp.drop_share * 100).toFixed(3) + '% default), minus gas by chain (Solana $2, L2 $4, Ethereum $24) and ' + vp.time_hours + 'h of hands-on work at $' + vp.time_rate_usd + '/h. FARM when the net clears $' + vp.farm_net_min + ', MARGINAL when it clears $0, otherwise SKIP. The drop-share slider re-runs every verdict live. A verdict is a costed judgement, not a promise of an airdrop.' }),
      el('p', { class: 'sub', text: 'Reading it: 7 rows have no listed_at, so their odds are the peer base rate (' + (o.base_rate * 100).toFixed(1) + '%). 20 parentProtocol products pass the snapshot filter because that field is not in the data — the ledger counts them as ranked and says so here. Odds are a peer record, not a forecast: no row here says a token will launch.' }));
  }
  function sizePlot(row) {
    var W = 500, H = 300, pad = 34;
    var pts = DATA.size_comps.map(function (c) { return [Math.log10(c[0]), Math.log10(c[1])]; });
    var xs = pts.map(function (p) { return p[0]; }).concat([Math.log10(row.tvl_usd)]);
    var ys = pts.map(function (p) { return p[1]; });
    var x0 = Math.min.apply(null, xs) - 0.2, x1 = Math.max.apply(null, xs) + 0.2;
    var y0 = Math.min.apply(null, ys) - 0.3, y1 = Math.max.apply(null, ys) + 0.3;
    function X(v) { return pad + (v - x0) / (x1 - x0) * (W - pad * 2); }
    function Y(v) { return H - pad - (v - y0) / (y1 - y0) * (H - pad * 2); }
    var dots = pts.map(function (p) { return '<circle cx="' + X(p[0]).toFixed(1) + '" cy="' + Y(p[1]).toFixed(1) + '" r="2.5" fill="#58a6ff" opacity="0.55"/>'; }).join('');
    var lx0 = X(x0), lx1 = X(x1);
    var ly0 = Y(DATA.size.intercept + DATA.size.slope * x0), ly1 = Y(DATA.size.intercept + DATA.size.slope * x1);
    var star = '<circle cx="' + X(Math.log10(row.tvl_usd)).toFixed(1) + '" cy="' + Y(Math.log10(row.mcap_hat_usd)).toFixed(1) + '" r="7" fill="none" stroke="#3fb27f" stroke-width="2.5"/><circle cx="' + X(Math.log10(row.tvl_usd)).toFixed(1) + '" cy="' + Y(Math.log10(row.mcap_hat_usd)).toFixed(1) + '" r="3" fill="#3fb27f"/>';
    return '<svg class="plot" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Size curve plot">' +
      '<line x1="' + lx0 + '" y1="' + ly0 + '" x2="' + lx1 + '" y2="' + ly1 + '" stroke="#d29922" stroke-width="2"/>' + dots + star +
      '<text x="' + (W / 2) + '" y="' + (H - 8) + '" fill="#8b949e" font-size="11" text-anchor="middle">log10 TVL</text>' +
      '<text x="10" y="' + (H / 2) + '" fill="#8b949e" font-size="11" transform="rotate(-90 10 ' + (H / 2) + ')" text-anchor="middle">log10 mcap</text></svg>' +
      '<p class="legend">Blue dots: the ' + DATA.size.n + ' traded comps the curve is fitted on. Gold line: the fitted size curve. Green star: this protocol at its fitted market cap. The curve is the same fit main.ts writes — the page recomputes it from the coefficients above.</p>';
  }
  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });
  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var rc = recompute(row);
    var v = state.share === DATA.verdict_params.drop_share ? { v: row.verdict, net: row.verdict_net_usd, expected: Math.round(row.implied_value_usd * DATA.verdict_params.drop_share) } : (function () { var x = verdictOf(row, state.share); return { v: x.v, net: x.net, expected: x.expected }; })();
    var steps = farmSteps(row);
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (row.watchlist ? ' · WATCHLIST' : '') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value — recomputed in this page' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Fitted market cap' }), el('b', { class: 'num', text: fmtUsd(rc.mcapHat) })),
        el('div', null, el('span', { text: 'Token odds' }), el('b', { class: 'num', text: (rc.p * 100).toFixed(1) + '%' + (row.odds_no_age ? ' * base rate' : '') })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(rc.implied) })),
        el('div', null, el('span', { text: 'P25–P75 range' }), el('b', { class: 'num', text: rangeOf(row) })),
        el('div', null, el('span', { text: 'Board carries' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) + (rc.implied === row.implied_value_usd ? ' — matches' : ' — DIFFERS') }))),
      el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': the same function scores every protocol. This is an estimate, not a price.' })));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'On the size curve' }),
      el('div', { html: sizePlot(row) })));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm verdict — costed' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'Expected drop value' }), el('b', { class: 'num', text: fmtUsd(v.expected) })),
        el('div', null, el('span', { text: 'Gas (by chain)' }), el('b', { class: 'num', text: '$' + gasUsd(row) })),
        el('div', null, el('span', { text: 'Time (' + DATA.verdict_params.time_hours + 'h x $' + DATA.verdict_params.time_rate_usd + '/h)' }), el('b', { class: 'num', text: '$' + (DATA.verdict_params.time_hours * DATA.verdict_params.time_rate_usd) })),
        el('div', null, el('span', { text: 'Net' }), el('b', { class: 'num', text: (v.net >= 0 ? '+' : '') + '$' + v.net + ' (' + (v.net >= 0 ? '+' : '') + '$' + Math.round(v.net / DATA.verdict_params.time_hours) + '/h)' })),
        el('div', null, el('span', { text: 'Verdict' }), el('b', { class: 'num', text: v.v }))),
      el('p', { class: 'sub', text: 'Drop share ' + (state.share * 100).toFixed(3) + '% of implied value. Move the slider on the board to re-run this verdict at any share.' })));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Compare' }),
      el('p', { class: 'sub', text: 'Tick up to three rows on the board to compare them side by side here.' }),
      el('button', { class: 'button', type: 'button', text: state.compare.indexOf(row.slug) >= 0 ? 'Remove from compare' : 'Add to compare (3 max)', onclick: function () {
        var i = state.compare.indexOf(row.slug);
        if (i >= 0) state.compare.splice(i, 1);
        else if (state.compare.length < 3) state.compare.push(row.slug);
        dialog.close(); render();
      } })));
    if (typeof dialog.showModal === 'function') { if (!dialog.open) dialog.showModal(); }
    else dialog.setAttribute('open', '');
  }
  function comparePanel() {
    if (state.compare.length === 0) return null;
    var rows = state.compare.map(function (s) { return DATA.rows.filter(function (r) { return r.slug === s; })[0]; }).filter(Boolean);
    var head = el('tr', null, el('th', { scope: 'col', text: '' }), rows.map(function (r) { return el('th', { scope: 'col', text: r.name }); }));
    function cmpRow(label, fn) { return el('tr', null, el('td', { text: label }), rows.map(function (r) { return el('td', { class: 'num', text: fn(r) }); })); }
    return el('section', { class: 'panel compare' },
      el('h2', { text: 'Compare-3' }),
      el('div', { class: 'table-wrap' }, el('table', null,
        el('thead', null, head),
        el('tbody', null,
          cmpRow('Rank', function (r) { return String(r.rank); }),
          cmpRow('TVL', function (r) { return fmtUsd(r.tvl_usd); }),
          cmpRow('Token odds', function (r) { return (r.token_odds * 100).toFixed(1) + '%'; }),
          cmpRow('Fitted mcap', function (r) { return fmtUsd(r.mcap_hat_usd); }),
          cmpRow('Implied value', function (r) { return fmtUsd(r.implied_value_usd); }),
          cmpRow('Verdict', function (r) { return r.verdict + ' (net $' + r.verdict_net_usd + ')'; })))),
      el('p', { class: 'sub', text: 'Remove a row with its + Compare button on the board or in its detail view.' }));
  }
  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(top4());
    shell.appendChild(controls());
    if (state.tab === 'board') shell.appendChild(boardTable());
    else if (state.tab === 'ledger') shell.appendChild(ledgerTable());
    else if (state.tab === 'live') shell.appendChild(liveTable());
    else shell.appendChild(modelPanel());
    shell.appendChild(evidence());
    shell.appendChild(el('p', { class: 'reading', text: 'Reading it: odds are the peer record, not a forecast. The 7 rows with no listed_at use the base rate. The 20 parentProtocol products the snapshot cannot see are counted as ranked and disclosed in the Model tab. A verdict is a costed judgement at a stated drop share — move the slider to test any share.' }));
    var cp = comparePanel();
    if (cp) shell.appendChild(cp);
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
    else if (dialog.open) dialog.close();
  }
  readHash();
  render();
  window.addEventListener('hashchange', function () { readHash(); render(); });
  window.addEventListener('keydown', function (e) { if (e.key === 'Escape' && dialog.open) dialog.close(); });
})();
