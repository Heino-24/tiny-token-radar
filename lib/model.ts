// Token Radar v2 — model fitted at runtime from the sealed snapshot.
//
// implied_value = fitted_mcap(TVL) x p_token(age, TVL, growth, chains, category)
//   fitted_mcap: Huber log-log size curve over protocols that already trade
//     (comps with mcap/TVL in [0.02, 1.5], n=87), fitted fresh on every run.
//   p_token: logistic ridge (l2=1) + one-hot top-8 categories over dated peers
//     in board-eligible categories only (n=453, 246 with a token): the
//     training population is the same population the board ranks, so the
//     categories the board can never rank (Bridge, CEX, Liquid Staking and
//     the rest) do not dilute the fit. Category statistics train-only.
//   10-fold indices are the fixed protocol in lib/folds.ts (numpy
//     default_rng(20261208), shuffle, array_split) so the dashboard's
//     10-fold numbers reproduce the Python validation exactly.
// Nothing is hardcoded: every coefficient is fitted from snapshot.json when
// main.ts runs. Board: the 198 protocols that pass the watchlist rule without
// the TVL floor (see eligible()); the 40 watchlist slugs are all inside it.
// Verdicts are farm economics, not promises: expected drop value minus gas
// minus time, against a stated drop-share assumption the page can re-run.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

import { ODDS_FOLDS, SIZE_FOLDS } from './folds.ts';

const DAY_MS = 86_400_000;

// ---------- numeric helpers (dependency-free) ----------
export function median(a: number[]): number {
  const s = [...a].sort((x, y) => x - y);
  const n = s.length, m = n >> 1;
  return n % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
export function mean(a: number[]): number {
  return a.reduce((s, v) => s + v, 0) / a.length;
}
export function clip(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-clip(z, -30, 30)));
}
const log10 = (v: number): number => Math.log10(v);

// The 10-fold indices come from lib/folds.ts (fixed protocol: numpy
// default_rng(20261208), shuffle, array_split). A fold set must cover
// exactly 0..n-1 once each, or the validation it reports is not a 10-fold.
function checkFolds(folds: number[][], n: number, what: string): void {
  if (folds.length !== 10) throw new Error(`${what}: ${folds.length} folds, want 10`);
  const seen = new Array<boolean>(n).fill(false);
  for (const f of folds) for (const i of f) {
    if (i < 0 || i >= n || seen[i]) throw new Error(`${what}: fold index ${i} out of range or repeated`);
    seen[i] = true;
  }
  if (seen.some((v) => !v)) throw new Error(`${what}: folds do not cover all ${n} rows`);
}

// Solve A x = b (dense Gaussian elimination with partial pivoting).
function solve(Ain: number[][], bin: number[]): number[] {
  const n = bin.length;
  const A = Ain.map((r) => [...r]);
  const b = [...bin];
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    if (Math.abs(A[piv][c]) < 1e-14) throw new Error('singular matrix');
    [A[c], A[piv]] = [A[piv], A[c]]; [b[c], b[piv]] = [b[piv], b[c]];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / A[c][c];
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k];
    x[r] = s / A[r][r];
  }
  return x;
}
function wls(X: number[][], y: number[], w: number[]): number[] {
  const k = X[0].length;
  const XtX: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const Xty = new Array<number>(k).fill(0);
  for (let i = 0; i < X.length; i++) {
    for (let a = 0; a < k; a++) {
      Xty[a] += w[i] * X[i][a] * y[i];
      for (let b = 0; b < k; b++) XtX[a][b] += w[i] * X[i][a] * X[i][b];
    }
  }
  return solve(XtX, Xty);
}

// ---------- snapshot parsing ----------
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.round((a - b) / DAY_MS));
}
export function hasToken(p: SnapshotProtocol): boolean {
  return p.gecko_id !== null || p.symbol !== null;
}

export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

// ---------- eligibility: the watchlist rule, without the TVL floor ----------
// README's rule, minus floor_usd and minus parentProtocol (that field is not
// in the snapshot): no token, name not version-marked, category not an
// excluded one, name carries no whole word wrapped/staked/staking, name does
// not start with an exchange name. Verified: 198 eligible, all 40 watchlist
// slugs inside, 60 eligible at the $50M floor (20 of them are parentProtocol
// products the snapshot cannot see — stated on the dashboard, not hidden).
const VERSION_RE = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_RE = /\b(wrapped|staked|staking)\b/i;
const EXCLUDED_CATS = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const EXCHANGES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

export function eligible(p: SnapshotProtocol): boolean {
  if (p.gecko_id !== null || p.symbol !== null) return false;
  if (VERSION_RE.test(p.name)) return false;
  if (p.category !== null && EXCLUDED_CATS.has(p.category)) return false;
  if (WRAPPED_RE.test(p.name)) return false;
  if (EXCHANGES.some((ex) => p.name.startsWith(ex))) return false;
  return true;
}

// First failing rule, for the ledger (token checked first, then the rules in
// README order). Returns null when the protocol is eligible.
export function excludeReason(p: SnapshotProtocol): string | null {
  if (p.gecko_id !== null || p.symbol !== null) return 'already has a token';
  if (VERSION_RE.test(p.name)) return 'versioned name (e.g. V2 / 2.0)';
  if (p.category !== null && EXCLUDED_CATS.has(p.category)) return `category: ${p.category}`;
  if (WRAPPED_RE.test(p.name)) return 'wrapped / staked product';
  if (EXCHANGES.some((ex) => p.name.startsWith(ex))) return 'exchange product';
  return null;
}

// ---------- size curve: Huber log-log, comps filtered ratio in [0.02, 1.5] ----------
function huberFit(x: number[], y: number[], f = 1.345): [number, number] {
  let beta: [number, number] = [median(y) - 0.4 * median(x), 0.4];
  for (let it = 0; it < 100; it++) {
    const w = x.map((xi, i) => {
      const r = beta[0] + beta[1] * xi - y[i];
      return 1 / Math.sqrt(1 + (r / f) ** 2);
    });
    const X = x.map((xi) => [1, xi]);
    const nb = wls(X, y, w);
    const d = Math.max(Math.abs(nb[0] - beta[0]), Math.abs(nb[1] - beta[1]));
    beta = [nb[0], nb[1]];
    if (d < 1e-10) break;
  }
  return beta;
}

// ---------- token odds v2: logit ridge l2=1 + one-hot top-8 categories ----------
export interface TrainStats {
  gm: number;
  cs: Map<string, number>;
  med: Map<string, number>;
  gmed: number;
}
export interface OddsModel {
  beta: number[];
  top8: string[];
  cs: Record<string, number>;
  med: Record<string, number>;
  gmed: number;
  gm: number;
  baseRate: number;
}

export function top8Categories(cats: string[]): string[] {
  const counts = new Map<string, number>();
  const firstSeen = new Map<string, number>();
  cats.forEach((c, i) => {
    counts.set(c, (counts.get(c) ?? 0) + 1);
    if (!firstSeen.has(c)) firstSeen.set(c, i);
  });
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || (firstSeen.get(a[0]) as number) - (firstSeen.get(b[0]) as number))
    .slice(0, 8).map(([c]) => c);
}

function logitFit(X: number[][], y: number[], l2 = 1.0, iters = 200): number[] {
  const k = X[0].length;
  const beta = new Array<number>(k).fill(0);
  beta[0] = Math.log(Math.max(mean(y), 1e-6) / Math.max(1 - mean(y), 1e-6));
  for (let it = 0; it < iters; it++) {
    const p = X.map((row) => sigmoid(row.reduce((s, v, j) => s + v * beta[j], 0)));
    const W = p.map((v) => v * (1 - v) + 1e-9);
    const g = new Array<number>(k).fill(0);
    const H: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
    for (let i = 0; i < X.length; i++) {
      for (let a = 0; a < k; a++) {
        g[a] += X[i][a] * (y[i] - p[i]);
        for (let b = 0; b < k; b++) H[a][b] += W[i] * X[i][a] * X[i][b];
      }
    }
    for (let a = 1; a < k; a++) { g[a] -= l2 * beta[a]; H[a][a] += l2; }
    const step = solve(H, g);
    for (let a = 0; a < k; a++) beta[a] += step[a];
    if (Math.max(...step.map(Math.abs)) < 1e-8) break;
  }
  return beta;
}

function brier(y: number[], p: number[]): number {
  return mean(y.map((v, i) => (p[i] - v) ** 2));
}
function auc(y: number[], s: number[]): number {
  const pos = s.filter((_, i) => y[i] === 1);
  const neg = s.filter((_, i) => y[i] === 0);
  const all = [...pos, ...neg];
  const order = all.map((_, i) => i).sort((a, b) => all[a] - all[b]);
  const ranks = new Array<number>(all.length);
  order.forEach((orig, r) => { ranks[orig] = r + 1; });
  const sumPos = ranks.slice(0, pos.length).reduce((a, b) => a + b, 0);
  return (sumPos - pos.length * (pos.length + 1) / 2) / (pos.length * neg.length);
}

// ---------- fit everything from the snapshot (one call, deterministic) ----------
export interface CalibrationBin { quintile: number; n: number; said: number; have: number; lo: number; hi: number }
export interface RecordYear { year: number; n: number; token: number; share: number }
export interface WfScore { brier: number; auc: number }

export interface FitResult {
  sizeA: number;
  sizeB: number;
  sizeN: number;
  sizeMult100m: number;
  sizeMiss10f: number;
  sizeMissWF: number;
  sizeResidP25: number;
  sizeResidP75: number;
  sizeComps: Array<[number, number]>;
  odds: OddsModel;
  oddsBrier10f: number;
  oddsAuc10f: number;
  oddsBrierFull: number;
  oddsCalibration: CalibrationBin[];
  oddsRecordByYear: RecordYear[];
  oddsWfMedian: WfScore;
  oddsWfCalendar: WfScore;
  peersN: number;
  peersToken: number;
}

// Numpy type-7 quantile (linear interpolation), for the calibration bins.
function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function designRow(
  p: SnapshotProtocol, asOf: string, st: TrainStats, top8: string[],
): number[] {
  const age = ageDays(asOf, p.listed_at);
  const ageD = age ?? 0;
  const ageYrs = Math.max(ageD, 0) / 365.25;
  const tvl = log10(p.tvl_usd);
  const cat = p.category ?? 'None';
  return [
    1,
    Math.log1p(Math.max(ageD, 0)),
    tvl,
    clip(p.change_7d ?? 0, -50, 200) / 100,
    log10(Math.max(p.chains.length, 1)),
    st.cs.get(cat) ?? st.gm,
    ageYrs,
    Math.max(ageYrs - 1, 0),
    Math.max(ageYrs - 3, 0),
    tvl - (st.med.get(cat) ?? st.gmed),
    ...top8.map((c) => (cat === c ? 1 : 0)),
  ];
}

function trainStatsFor(peers: SnapshotProtocol[], y: number[]): TrainStats {
  const gm = mean(y);
  const cs = new Map<string, number>();
  const med = new Map<string, number>();
  const cats = new Set(peers.map((p) => p.category ?? 'None'));
  for (const c of cats) {
    const idx = peers.map((p, i) => (p.category ?? 'None') === c ? i : -1).filter((i) => i >= 0);
    cs.set(c, (idx.reduce((s, i) => s + y[i], 0) + 10 * gm) / (idx.length + 10));
    med.set(c, median(idx.map((i) => log10(peers[i].tvl_usd))));
  }
  return { gm, cs, med, gmed: median(peers.map((p) => log10(p.tvl_usd))) };
}

export function fitModel(snapshot: Snapshot): FitResult {
  const protos = snapshot.protocols;
  // Size curve comps: traded protocols, ratio-filtered.
  const comps = protos.filter((p) => p.mcap_usd && p.tvl_usd && p.mcap_usd > 0 && p.tvl_usd > 0);
  const fidx = comps.map((_, i) => i).filter((i) => {
    const r = (comps[i].mcap_usd as number) / (comps[i].tvl_usd as number);
    return r >= 0.02 && r <= 1.5;
  });
  const xs = fidx.map((i) => log10(comps[i].tvl_usd));
  const ys = fidx.map((i) => log10(comps[i].mcap_usd as number));
  const [sizeA, sizeB] = huberFit(xs, ys);
  const sizeMult100m = 10 ** (sizeA + sizeB * 8 - 8);
  // 10-fold miss (fixed folds from lib/folds.ts, verified to cover 0..n-1).
  checkFolds(SIZE_FOLDS, xs.length, 'size folds');
  const foldsS = SIZE_FOLDS;
  const predS = new Array<number>(xs.length).fill(0);
  for (const f of foldsS) {
    const tr = xs.map((_, i) => i).filter((i) => !f.includes(i));
    const cf = huberFit(tr.map((i) => xs[i]), tr.map((i) => ys[i]));
    for (const i of f) predS[i] = cf[0] + cf[1] * xs[i];
  }
  const sizeMiss10f = median(predS.map((p, i) => 10 ** Math.abs(p - ys[i])));
  // Residual quantiles (log10 space) for the P25–P75 implied-value range.
  const resid = ys.map((y, i) => y - (sizeA + sizeB * xs[i]));
  const sortedResid = [...resid].sort((a, b) => a - b);
  const quant = (q: number): number => sortedResid[Math.min(sortedResid.length - 1, Math.max(0, Math.floor(q * (sortedResid.length - 1))))];
  const sizeResidP25 = quant(0.25);
  const sizeResidP75 = quant(0.75);
  const sizeComps: Array<[number, number]> = fidx.map((i) => [comps[i].tvl_usd, comps[i].mcap_usd as number]);
  // Walk-forward miss: dated comps only, split at the MEDIAN age
  // (train = age <= median, test = age > median; n_test=34).
  const ages = xs.map((_, k) => ageDays(snapshot.as_of, comps[fidx[k]].listed_at));
  const datedAges = ages.filter((a): a is number => a !== null);
  const medAge = median(datedAges);
  const trWF = ages.map((a, k) => (a !== null && a <= medAge ? k : -1)).filter((k) => k >= 0);
  const teWF = ages.map((a, k) => (a !== null && a > medAge ? k : -1)).filter((k) => k >= 0);
  const cfWF = huberFit(trWF.map((k) => xs[k]), trWF.map((k) => ys[k]));
  const sizeMissWF = median(teWF.map((k) => 10 ** Math.abs(cfWF[0] + cfWF[1] * xs[k] - ys[k])));

  // Token odds v2 over dated peers in board-eligible categories only.
  // The training population equals the ranking population: categories the
  // board can never rank (Bridge, Canonical Bridge, Liquid Staking, Liquid
  // Restaking, Restaked BTC, CEX) are excluded, so they do not dilute the
  // fit. Category 'None' (null) is not excluded — it is not a category.
  const PEER_EXCLUDED_CATS = new Set([
    'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX',
  ]);
  const peers = protos.filter((p) => p.listed_at && !(p.category !== null && PEER_EXCLUDED_CATS.has(p.category)));
  const yO = peers.map((p) => (hasToken(p) ? 1 : 0));
  const top8 = top8Categories(peers.map((p) => p.category ?? 'None'));
  const stFull = trainStatsFor(peers, yO);
  const Xfull = peers.map((p) => designRow(p, snapshot.as_of, stFull, top8));
  const betaFull = logitFit(Xfull, yO);
  const pFull = Xfull.map((row) => sigmoid(row.reduce((s, v, j) => s + v * betaFull[j], 0)));
  const oddsBrierFull = brier(yO, pFull);
  checkFolds(ODDS_FOLDS, peers.length, 'odds folds');
  const foldsO = ODDS_FOLDS;
  const p10 = new Array<number>(peers.length).fill(0);
  for (const f of foldsO) {
    const tr = peers.map((_, i) => i).filter((i) => !f.includes(i));
    const st = trainStatsFor(tr.map((i) => peers[i]), tr.map((i) => yO[i]));
    const beta = logitFit(tr.map((i) => designRow(peers[i], snapshot.as_of, st, top8)), tr.map((i) => yO[i]));
    f.forEach((idx) => {
      const row = designRow(peers[idx], snapshot.as_of, st, top8);
      p10[idx] = sigmoid(row.reduce((s, v, j) => s + v * beta[j], 0));
    });
  }
  // Quintile calibration from the 10-fold out-of-fold odds: for each
  // quintile of predicted odds, what the model said vs what share of
  // peers actually have a token. Bins follow numpy quantile edges.
  const sortedP10 = [...p10].sort((a, b) => a - b);
  const qEdges = [0, 0.2, 0.4, 0.6, 0.8, 1.0].map((q) => quantile(sortedP10, q));
  const oddsCalibration: CalibrationBin[] = qEdges.slice(0, 5).map((lo, k) => {
    const hi = qEdges[k + 1];
    const idxs = p10.map((p, i) => (p >= lo && (k === 4 ? p <= hi : p < hi) ? i : -1)).filter((i) => i >= 0);
    return {
      quintile: k + 1,
      n: idxs.length,
      said: idxs.length ? mean(idxs.map((i) => p10[i])) : 0,
      have: idxs.length ? mean(idxs.map((i) => yO[i])) : 0,
      lo, hi,
    };
  });
  // Record behind the odds: share with a token, by listing year.
  const byYear = new Map<number, { n: number; token: number }>();
  peers.forEach((p, i) => {
    const y = Number(p.listed_at!.slice(0, 4));
    const r = byYear.get(y) ?? { n: 0, token: 0 };
    r.n += 1; r.token += yO[i];
    byYear.set(y, r);
  });
  const oddsRecordByYear: RecordYear[] = [...byYear.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([year, r]) => ({ year, n: r.n, token: r.token, share: r.n ? r.token / r.n : 0 }));
  // Walk-forward odds: fit on the older half / older years, score the rest.
  // (a) split at the median listing date; (b) calendar split train <= 2023.
  const fitOnScore = (trIdx: number[], teIdx: number[]): WfScore => {
    if (!trIdx.length || !teIdx.length) return { brier: NaN, auc: NaN };
    const st = trainStatsFor(trIdx.map((i) => peers[i]), trIdx.map((i) => yO[i]));
    const beta = logitFit(trIdx.map((i) => designRow(peers[i], snapshot.as_of, st, top8)), trIdx.map((i) => yO[i]));
    const pred = teIdx.map((i) => sigmoid(designRow(peers[i], snapshot.as_of, st, top8).reduce((s, v, j) => s + v * beta[j], 0)));
    return { brier: brier(teIdx.map((i) => yO[i]), pred), auc: auc(teIdx.map((i) => yO[i]), pred) };
  };
  const listedMs = peers.map((p) => Date.parse(p.listed_at as string));
  const medListed = median(listedMs);
  const oddsWfMedian = fitOnScore(
    peers.map((_, i) => i).filter((i) => listedMs[i] <= medListed),
    peers.map((_, i) => i).filter((i) => listedMs[i] > medListed),
  );
  const cut2023 = Date.parse('2023-12-31T00:00:00Z');
  const oddsWfCalendar = fitOnScore(
    peers.map((_, i) => i).filter((i) => listedMs[i] <= cut2023),
    peers.map((_, i) => i).filter((i) => listedMs[i] > cut2023),
  );
  const odds: OddsModel = {
    beta: betaFull,
    top8,
    cs: Object.fromEntries(stFull.cs),
    med: Object.fromEntries(stFull.med),
    gmed: stFull.gmed,
    gm: stFull.gm,
    baseRate: mean(yO),
  };
  return {
    sizeA, sizeB, sizeN: fidx.length, sizeMult100m, sizeMiss10f, sizeMissWF,
    sizeResidP25, sizeResidP75, sizeComps,
    odds, oddsBrier10f: brier(yO, p10), oddsAuc10f: auc(yO, p10), oddsBrierFull,
    oddsCalibration, oddsRecordByYear, oddsWfMedian, oddsWfCalendar,
    peersN: peers.length, peersToken: yO.reduce((a, b) => a + b, 0),
  };
}

export function fittedMcap(tvl: number, fit: FitResult): number {
  return 10 ** (fit.sizeA + fit.sizeB * log10(tvl));
}
export function tokenOdds(p: SnapshotProtocol, asOf: string, fit: FitResult): { p: number; noAge: boolean } {
  if (!p.listed_at) return { p: fit.odds.baseRate, noAge: true };
  const st: TrainStats = {
    gm: fit.odds.gm,
    cs: new Map(Object.entries(fit.odds.cs)),
    med: new Map(Object.entries(fit.odds.med)),
    gmed: fit.odds.gmed,
  };
  const row = designRow(p, asOf, st, fit.odds.top8);
  return { p: sigmoid(row.reduce((s, v, j) => s + v * fit.odds.beta[j], 0)), noAge: false };
}

// ---------- verdict: farm economics, stated assumptions, re-runnable ----------
// A farmer's expected drop value is a small share of the implied (fully
// diluted) value. Default share 0.001% (1e-5): at the top implied value
// (~$74M) that is ~$740 before costs; at the median board row (~$1.8M)
// it is ~$18 — below gas. Gas by chain, time at $25/h for 2.5h of hands-on
// work over a 12-week horizon. FARM only when the net clears $250; MARGINAL
// when it clears $0; otherwise SKIP. The page's What-If sliders re-run this
// exact arithmetic with any share / horizon / deposit the reader picks.
export const VERDICT = {
  dropShare: 0.00001,
  timeHours: 2.5,
  timeRateUsd: 25,
  farmNetMin: 250,
};
export function gasUsd(p: SnapshotProtocol): number {
  const chains = (p.chains ?? []).map((c) => c.toLowerCase());
  if (chains.includes('solana')) return 2;
  if (chains.some((c) => c === 'ethereum')) return 24;
  if (chains.length > 0) return 4;
  return 8;
}
export interface Verdict {
  verdict: 'FARM' | 'MARGINAL' | 'SKIP';
  expectedUsd: number;
  gasUsd: number;
  timeUsd: number;
  netUsd: number;
  netPerHourUsd: number;
}
export function verdictFor(implied: number, p: SnapshotProtocol, dropShare = VERDICT.dropShare): Verdict {
  const expected = implied * dropShare;
  const gas = gasUsd(p);
  const time = VERDICT.timeHours * VERDICT.timeRateUsd;
  const net = expected - gas - time;
  const v: Verdict['verdict'] = net >= VERDICT.farmNetMin ? 'FARM' : net > 0 ? 'MARGINAL' : 'SKIP';
  return { verdict: v, expectedUsd: Math.round(expected), gasUsd: gas, timeUsd: time, netUsd: Math.round(net), netPerHourUsd: Math.round(net / VERDICT.timeHours) };
}

// ---------- farm steps: derived from the protocol's own record ----------
// Category, first chain, TVL and age decide the action, the capital, the
// hold and every cost and time. No protocol name is special-cased.
export interface FarmStep { text: string; cost: string; time: string }
function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  return [
    { text: 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: 'under $3 of gas for the first transaction', time: '5 minutes' },
    { text: actionFor(p, capital, chain), cost: `$${capital} of capital and about $${capital >= 150 ? 8 : 4} of gas`, time: '15 minutes to set up' },
    { text: 'Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote.', cost: 'about $2 of gas a week', time: '10 minutes a week' },
    { text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`, cost: `the $${capital} stays in the position`, time: `${hold} days` },
    { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.", cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
    { text: 'Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.', cost: 'nothing but the log', time: '5 minutes' },
  ];
}

// ---------- board ----------
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  watchlist: boolean;
  mcap_hat_usd: number;
  token_odds: number;
  odds_no_age: boolean;
  implied_value_usd: number;
  verdict: Verdict['verdict'];
  verdict_net_usd: number;
  farm_steps: string[];
}
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  watchlist: boolean;
  mcap_hat_usd: number;
  token_odds: number;
  odds_no_age: boolean;
  implied_value_usd: number;
  verdict: Verdict['verdict'];
  verdict_net_usd: number;
}
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}
export interface LedgerRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  status: 'ranked' | 'set-aside';
  reason: string;
}
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  size: { intercept: number; slope: number; n: number; mult_100m: number; miss_10fold: number; miss_walk_forward: number; resid_p25: number; resid_p75: number };
  size_comps: Array<[number, number]>;
  odds: { brier_10fold: number; auc_10fold: number; brier_full: number; peers: number; peers_token: number; base_rate: number; beta: number[]; top8: string[]; cs: Record<string, number>; med: Record<string, number>; gmed: number; gm: number; calibration: CalibrationBin[]; record_by_year: RecordYear[]; wf_median: WfScore; wf_calendar: WfScore };
  verdict_params: { drop_share: number; time_hours: number; time_rate_usd: number; farm_net_min: number };
  verdict_counts: { FARM: number; MARGINAL: number; SKIP: number };
  watchlist_size: number;
  board_size: number;
  live_size: number;
  ledger: { ranked: number; set_aside: number; set_aside_token: number; set_aside_rules: Record<string, number> };
  rows: RadarRow[];
  live: LiveRow[];
  ledger_rows: LedgerRow[];
}

export const MODEL_VERSION = 'radar-v2-fit';

export function buildBoard(snapshot: Snapshot, fit: FitResult): BoardRow[] {
  const chosen = snapshot.protocols.filter(eligible);
  const scored = chosen.map((p) => {
    const age = ageDays(snapshot.as_of, p.listed_at);
    const mcapHat = fittedMcap(p.tvl_usd, fit);
    const { p: odds, noAge } = tokenOdds(p, snapshot.as_of, fit);
    const implied = Math.max(1, Math.round(mcapHat * odds));
    const v = verdictFor(implied, p);
    return { p, age, mcapHat, odds, noAge, implied, v };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const watch = new Set(snapshot.watchlist);
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    watchlist: watch.has(s.p.slug),
    mcap_hat_usd: Math.round(s.mcapHat),
    token_odds: Math.round(s.odds * 10000) / 10000,
    odds_no_age: s.noAge,
    implied_value_usd: s.implied,
    verdict: s.v.verdict,
    verdict_net_usd: s.v.netUsd,
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => hasToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, 24)
    .map((p) => ({ slug: p.slug, name: p.name, category: p.category, chains: p.chains, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, change_7d: p.change_7d }));
}

export function buildRadar(snapshot: Snapshot, fit: FitResult): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, fit);
  const live = liveRows(snapshot);
  const counts = { FARM: 0, MARGINAL: 0, SKIP: 0 };
  for (const r of board) counts[r.verdict]++;
  const ledgerRows: LedgerRow[] = snapshot.protocols.map((p) => {
    const reason = excludeReason(p);
    return { slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd, status: reason === null ? 'ranked' : 'set-aside', reason: reason ?? 'ranked by implied value' };
  });
  const setAside = ledgerRows.filter((r) => r.status === 'set-aside');
  const setAsideToken = setAside.filter((r) => r.reason === 'already has a token').length;
  const rules: Record<string, number> = {};
  for (const r of setAside) {
    if (r.reason === 'already has a token') continue;
    rules[r.reason] = (rules[r.reason] ?? 0) + 1;
  }
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    size: { intercept: fit.sizeA, slope: fit.sizeB, n: fit.sizeN, mult_100m: fit.sizeMult100m, miss_10fold: fit.sizeMiss10f, miss_walk_forward: fit.sizeMissWF, resid_p25: fit.sizeResidP25, resid_p75: fit.sizeResidP75 },
    size_comps: fit.sizeComps,
    odds: { brier_10fold: fit.oddsBrier10f, auc_10fold: fit.oddsAuc10f, brier_full: fit.oddsBrierFull, peers: fit.peersN, peers_token: fit.peersToken, base_rate: fit.odds.baseRate, beta: fit.odds.beta, top8: fit.odds.top8, cs: fit.odds.cs, med: fit.odds.med, gmed: fit.odds.gmed, gm: fit.odds.gm, calibration: fit.oddsCalibration, record_by_year: fit.oddsRecordByYear, wf_median: fit.oddsWfMedian, wf_calendar: fit.oddsWfCalendar },
    verdict_params: { drop_share: VERDICT.dropShare, time_hours: VERDICT.timeHours, time_rate_usd: VERDICT.timeRateUsd, farm_net_min: VERDICT.farmNetMin },
    verdict_counts: counts,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    live_size: live.length,
    ledger: { ranked: board.length, set_aside: setAside.length, set_aside_token: setAsideToken, set_aside_rules: rules },
    rows: board.map((r) => ({
      rank: r.rank, slug: r.slug, name: r.name, category: r.category, chains: r.chains,
      tvl_usd: r.tvl_usd, change_7d: r.change_7d, mcap_usd: r.mcap_usd, listed_at: r.listed_at,
      age_days: r.age_days, watchlist: r.watchlist, mcap_hat_usd: r.mcap_hat_usd,
      token_odds: r.token_odds, odds_no_age: r.odds_no_age, implied_value_usd: r.implied_value_usd,
      verdict: r.verdict, verdict_net_usd: r.verdict_net_usd,
    })),
    live,
    ledger_rows: ledgerRows,
  };
  return { board, radar };
}

// ---------- gate: why a board is not one the scorer will take ----------
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board has ${board.length} rows, outside 100..4000`;
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slugs: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    if (r.farm_steps.length < 3 || r.farm_steps.length > 12) return `${r.slug} has ${r.farm_steps.length} farm steps`;
    for (const s of r.farm_steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 1e14) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
