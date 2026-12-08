// Token Radar v2 — model, board builder, and radar payload.
//
// This module turns one DefiLlama protocol snapshot into two artifacts:
//   * board.json — the 198 pre-token protocols ranked by fitted size x
//     calibrated token odds, each with a verdict (FARM / MARGINAL / SKIP)
//     and a six-step farming plan.
//   * data.js — the full model payload the dashboard reads
//     (window.RADAR = {...}).
//
// The pipeline, in order:
//   1. Size curve: a robust (pseudo-Huber) log-log fit of market cap on
//      TVL over the 87 protocols that already have a token and a sane
//      mcap/TVL ratio. It predicts the market cap a pre-token protocol
//      would have if it launched a token today.
//   2. Token odds: a logistic regression over the 453 dated peers in
//      board-eligible categories (D3). Features are age, TVL, 7-day
//      change, chain count, a smoothed category token share, spline
//      terms on age, a category-relative TVL term, and one-hot flags for
//      the eight most common categories. Category statistics are always
//      computed on the training slice only, so no fold ever sees its own
//      test rows.
//   3. Board: every protocol without a token, without a versioned name,
//      outside the excluded categories, without a wrapped/staked name,
//      and not named after a centralised exchange is ranked by implied
//      value = fitted market cap x token odds. A verdict follows from
//      the expected net value of farming it.
//   4. Ledger: all 758 protocols are accounted for, ranked or set aside
//      with the reason they were set aside.
//
// Everything here is deterministic: the same snapshot always produces
// the same board and the same payload, bit for bit, because every
// shuffle comes from the fixed fold indices in ./folds.ts and every
// fit converges from a fixed starting point.

import { ODDS_FOLDS, SIZE_FOLDS } from "./folds.ts";

// ---------------------------------------------------------------------------
// Snapshot shapes
// ---------------------------------------------------------------------------

// A single protocol as it arrives in the snapshot. Only the fields the
// model actually reads are typed; the snapshot may carry more.
export interface SnapProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[] | null;
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  protocols: SnapProtocol[];
  watchlist: string[];
}

// One row of the ranked board (board.json).
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[] | null;
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: string;
  age_days: number | null;
  watchlist: boolean;
  mcap_hat_usd: number;
  token_odds: number;
  odds_no_age: boolean;
  implied_value_usd: number;
  verdict: string;
  verdict_net_usd: number;
  farm_steps: string[];
}

// One row of the dashboard payload (data.js rows carry no farm plan and
// no token identifiers, only the numbers the charts need).
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[] | null;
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
  verdict: string;
  verdict_net_usd: number;
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[] | null;
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

export interface LedgerRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  status: string;
  reason: string;
}

// ---------------------------------------------------------------------------
// Fixed rules of the competition entry
// ---------------------------------------------------------------------------

// Categories whose dated protocols never enter the peer population and
// whose undated protocols never reach the board.
const EXCLUDED_CATEGORIES = new Set([
  "Bridge",
  "Canonical Bridge",
  "Liquid Staking",
  "Liquid Restaking",
  "Restaked BTC",
  "CEX",
]);

// A protocol whose name starts with one of these is a centralised
// exchange storefront, not a farmable protocol.
const EXCHANGE_PREFIXES = [
  "Binance",
  "Coinbase",
  "Bybit",
  "Kraken",
  "Bitget",
  "OKX",
  "Bitfinex",
  "Gemini",
];

// A trailing version tag ("V2", "v3", "2.0") marks a re-deployed copy
// rather than the canonical protocol.
const VERSION_RE = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

// Wrapped, staked, or staking products already represent someone else's
// token, so there is nothing to farm.
const WRAPPED_RE = /\b(wrapped|staked|staking)\b/i;

// Verdict economics: farming is worth it only if the expected airdrop
// value clears the time and gas it costs to run the position.
const VERDICT_PARAMS = {
  drop_share: 0.00001, // expected airdrop = 0.001% of implied value
  time_hours: 2.5, // hands-on time across the whole farm
  time_rate_usd: 25, // value of an hour, in dollars
  farm_net_min: 250, // net value at or above this is a FARM
};

// Deposit size follows TVL: the bigger the protocol, the more capital
// the farm plan puts to work.
const DEPOSIT_HIGH_TVL = 1_000_000_000; // TVL at or above this: $150
const DEPOSIT_MID_TVL = 100_000_000; // TVL at or above this: $100, else $50

// How long a position must be held follows protocol age: young
// protocols need a longer track record of activity.
const HOLD_YOUNG_DAYS = 180; // younger than this: hold 60 days
const HOLD_MID_DAYS = 365; // younger than this: hold 45 days, else 30

// Gas for the farming run depends on which chains the protocol lives
// on: Solana is nearly free, Ethereum is dear, everything else sits
// in between.
const GAS_SOLANA = 2;
const GAS_ETHEREUM = 24;
const GAS_OTHER = 4;

// ---------------------------------------------------------------------------
// Small numeric helpers
// ---------------------------------------------------------------------------

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

// Logistic function with the tails clipped, so a large linear predictor
// can never overflow the exponential.
function sigmoid(z: number): number {
  return 1 / (1 + Math.exp(-clamp(z, -30, 30)));
}

function meanOf(values: number[]): number {
  let total = 0;
  for (const v of values) total += v;
  return total / values.length;
}

// Median in the numpy sense: the middle value, or the mean of the two
// middle values when the count is even.
function medianOf(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  const mid = Math.floor(n / 2);
  if (n % 2 === 1) return sorted[mid];
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

// Linear-interpolation quantile, the way numpy's default quantile
// works: position q*(n-1), then interpolate between neighbours.
function quantileOf(sorted: number[], q: number): number {
  const n = sorted.length;
  const pos = q * (n - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (pos - lo) * (sorted[hi] - sorted[lo]);
}

// Lower quantile: the element at the floored position, with no
// interpolation. This is how the residual spread is reported —
// the 25th and 75th percentiles are actual residuals, not blends.
function lowerQuantileOf(sorted: number[], q: number): number {
  const n = sorted.length;
  const pos = Math.floor(q * (n - 1));
  return sorted[pos];
}

// Dot product of two equal-length vectors.
function dot(a: number[], b: number[]): number {
  let total = 0;
  for (let i = 0; i < a.length; i++) total += a[i] * b[i];
  return total;
}

// Solve a small dense linear system by Gaussian elimination with
// partial pivoting. The Hessian in the logit fit is symmetric positive
// definite (the ridge guarantees it), so no pivot is ever zero.
function solveLinear(matrix: number[][], rhs: number[]): number[] {
  const n = rhs.length;
  const aug = matrix.map((row, i) => [...row, rhs[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(aug[r][col]) > Math.abs(aug[pivot][col])) pivot = r;
    }
    if (pivot !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivot];
      aug[pivot] = tmp;
    }
    const pivotValue = aug[col][col];
    if (pivotValue === 0) continue;
    for (let r = col + 1; r < n; r++) {
      const factor = aug[r][col] / pivotValue;
      if (factor === 0) continue;
      for (let c = col; c <= n; c++) aug[r][c] -= factor * aug[col][c];
    }
  }
  const out = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = aug[r][n];
    for (let c = r + 1; c < n; c++) sum -= aug[r][c] * out[c];
    out[r] = sum / aug[r][r];
  }
  return out;
}

// Mann-Whitney rank AUC: rank every score, add up the ranks of the
// positives, and normalise. Scores here are continuous predictions,
// so exact ties do not occur in practice.
function aucOf(labels: number[], scores: number[]): number {
  const n = labels.length;
  const order = Array.from({ length: n }, (_, i) => i).sort(
    (a, b) => scores[a] - scores[b],
  );
  const ranks = new Array<number>(n);
  for (let r = 0; r < n; r++) ranks[order[r]] = r + 1;
  let positives = 0;
  let rankSum = 0;
  for (let i = 0; i < n; i++) {
    if (labels[i] === 1) {
      positives += 1;
      rankSum += ranks[i];
    }
  }
  const negatives = n - positives;
  return (rankSum - (positives * (positives + 1)) / 2) / (positives * negatives);
}

function brierOf(labels: number[], probs: number[]): number {
  let total = 0;
  for (let i = 0; i < labels.length; i++) {
    const diff = probs[i] - labels[i];
    total += diff * diff;
  }
  return total / labels.length;
}

// ---------------------------------------------------------------------------
// Robust fits
// ---------------------------------------------------------------------------

// Pseudo-Huber (soft_l1) line fit by iteratively reweighted least
// squares. The weight 1/sqrt(1+(r/f)^2) with f = 1.345 downweights
// outliers smoothly instead of discarding them, which matters because
// a few protocols have market caps far off the size curve. Starts from
// a robust intercept and slope, then refines until the coefficients
// stop moving.
function huberFit(xs: number[], ys: number[]): [number, number] {
  const delta = 1.345;
  let intercept = medianOf(ys) - 0.4 * medianOf(xs);
  let slope = 0.4;
  for (let iter = 0; iter < 100; iter++) {
    // Weighted normal equations for y ~ intercept + slope * x.
    let s0 = 0;
    let s1 = 0;
    let s2 = 0;
    let t0 = 0;
    let t1 = 0;
    for (let i = 0; i < xs.length; i++) {
      const resid = intercept + slope * xs[i] - ys[i];
      const w = 1 / Math.sqrt(1 + (resid / delta) * (resid / delta));
      s0 += w;
      s1 += w * xs[i];
      s2 += w * xs[i] * xs[i];
      t0 += w * ys[i];
      t1 += w * xs[i] * ys[i];
    }
    const det = s0 * s2 - s1 * s1;
    const nextIntercept = (t0 * s2 - t1 * s1) / det;
    const nextSlope = (s0 * t1 - s1 * t0) / det;
    const change = Math.max(
      Math.abs(nextIntercept - intercept),
      Math.abs(nextSlope - slope),
    );
    intercept = nextIntercept;
    slope = nextSlope;
    if (change < 1e-10) break;
  }
  return [intercept, slope];
}

// Logistic regression by Newton-Raphson (iteratively reweighted least
// squares) with an L2 ridge of 1.0 on every coefficient except the
// intercept. The intercept starts at the log-odds of the base rate;
// the rest start at zero. Stops once the largest coefficient step
// drops under 1e-8, or after 200 rounds.
function logitFit(design: number[][], labels: number[]): number[] {
  const n = design.length;
  const k = design[0].length;
  const mean = meanOf(labels);
  const beta = new Array<number>(k).fill(0);
  beta[0] = Math.log(mean / (1 - mean));
  const ridge = 1.0;
  for (let iter = 0; iter < 200; iter++) {
    const probs = new Array<number>(n);
    for (let i = 0; i < n; i++) probs[i] = sigmoid(dot(design[i], beta));
    const weights = probs.map((p) => p * (1 - p) + 1e-9);
    // Gradient: X' (y - p), ridge pulling every slope toward zero.
    const grad = new Array<number>(k).fill(0);
    for (let j = 0; j < k; j++) {
      let sum = 0;
      for (let i = 0; i < n; i++) sum += design[i][j] * (labels[i] - probs[i]);
      grad[j] = sum - (j === 0 ? 0 : ridge * beta[j]);
    }
    // Hessian: (X' W) X, ridge added on the slope diagonal.
    const hess: number[][] = [];
    for (let a = 0; a < k; a++) {
      hess.push(new Array<number>(k).fill(0));
      for (let b = 0; b < k; b++) {
        let sum = 0;
        for (let i = 0; i < n; i++) sum += design[i][a] * weights[i] * design[i][b];
        hess[a][b] = sum + (a === b && a > 0 ? ridge : 0);
      }
    }
    const step = solveLinear(hess, grad);
    let largest = 0;
    for (let j = 0; j < k; j++) {
      beta[j] += step[j];
      if (Math.abs(step[j]) > largest) largest = Math.abs(step[j]);
    }
    if (largest < 1e-8) break;
  }
  return beta;
}

// ---------------------------------------------------------------------------
// Snapshot helpers
// ---------------------------------------------------------------------------

// Day number of an ISO date (days since the Unix epoch), so date
// comparisons and medians are plain integer arithmetic.
function dayNumber(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
}

// Whole days between the snapshot date and a listing date, or null
// when the protocol never listed a date. A listing after the snapshot
// counts as zero days old, never negative.
function ageDaysOf(proto: SnapProtocol, asOfDay: number): number | null {
  if (!proto.listed_at) return null;
  return Math.max(0, asOfDay - dayNumber(proto.listed_at));
}

function hasToken(proto: SnapProtocol): boolean {
  return proto.gecko_id != null || proto.symbol != null;
}

function categoryOf(proto: SnapProtocol): string {
  return proto.category ?? "None";
}

// ---------------------------------------------------------------------------
// Odds model: features, training statistics, evaluation
// ---------------------------------------------------------------------------

// Training-only category statistics: the smoothed token share per
// category, the median log TVL per category, and the global median log
// TVL used when a category has never been seen in training. The share
// is smoothed toward the training base rate with a strength of 10 so
// a category with one or two members cannot swing the model.
// Keys come out in first-appearance order, which is what the payload
// prints for the full fit.
interface TrainStats {
  baseRate: number;
  shares: Map<string, number>;
  medians: Map<string, number>;
  globalMedian: number;
}

function trainStats(peers: SnapProtocol[], labels: number[]): TrainStats {
  const baseRate = meanOf(labels);
  const shares = new Map<string, number>();
  const medians = new Map<string, number>();
  const byCategory = new Map<string, number[]>();
  const logTvls: number[] = [];
  peers.forEach((proto, i) => {
    const cat = categoryOf(proto);
    if (!byCategory.has(cat)) byCategory.set(cat, []);
    byCategory.get(cat)!.push(i);
    logTvls.push(Math.log10(proto.tvl_usd));
  });
  for (const [cat, idxs] of byCategory) {
    let tokenCount = 0;
    const catTvls: number[] = [];
    for (const i of idxs) {
      tokenCount += labels[i];
      catTvls.push(Math.log10(peers[i].tvl_usd));
    }
    shares.set(cat, (tokenCount + 10 * baseRate) / (idxs.length + 10));
    medians.set(cat, medianOf(catTvls));
  }
  return {
    baseRate,
    shares,
    medians,
    globalMedian: medianOf(logTvls),
  };
}

// The eight most common categories among the peers, ties broken by
// which category showed up first — the same order a Counter would give.
function topCategories(peers: SnapProtocol[]): string[] {
  const counts = new Map<string, number>();
  const firstSeen = new Map<string, number>();
  peers.forEach((proto, i) => {
    const cat = categoryOf(proto);
    if (!counts.has(cat)) {
      counts.set(cat, 0);
      firstSeen.set(cat, i);
    }
    counts.set(cat, counts.get(cat)! + 1);
  });
  return [...counts.keys()]
    .sort((a, b) => {
      const byCount = counts.get(b)! - counts.get(a)!;
      if (byCount !== 0) return byCount;
      return firstSeen.get(a)! - firstSeen.get(b)!;
    })
    .slice(0, 8);
}

// One 18-column feature row. Column order is the contract: intercept,
// log age, log TVL, clipped 7-day change, log chain count, smoothed
// category share, age in years, two age splines, category-relative
// log TVL, then the eight one-hot category flags.
function designRow(
  proto: SnapProtocol,
  stats: TrainStats,
  top8: string[],
  asOfDay: number,
): number[] {
  const age = ageDaysOf(proto, asOfDay) ?? 0;
  const ageYears = Math.max(age, 0) / 365.25;
  const logTvl = Math.log10(proto.tvl_usd);
  const cat = categoryOf(proto);
  const growth = clamp(proto.change_7d ?? 0, -50, 200) / 100;
  const logChains = Math.log10(Math.max((proto.chains ?? []).length, 1));
  const share = stats.shares.get(cat) ?? stats.baseRate;
  const medianLogTvl = stats.medians.get(cat) ?? stats.globalMedian;
  const row = [
    1,
    Math.log1p(Math.max(age, 0)),
    logTvl,
    growth,
    logChains,
    share,
    ageYears,
    Math.max(ageYears - 1, 0),
    Math.max(ageYears - 3, 0),
    logTvl - medianLogTvl,
  ];
  for (const top of top8) row.push(cat === top ? 1 : 0);
  return row;
}

// Fit the logit on one slice of peers and score another slice with it.
// Category statistics always come from the training slice only.
function fitAndScore(
  trainPeers: SnapProtocol[],
  trainLabels: number[],
  scorePeers: SnapProtocol[],
  top8: string[],
  asOfDay: number,
): { beta: number[]; probs: number[] } {
  const stats = trainStats(trainPeers, trainLabels);
  const trainDesign = trainPeers.map((p) => designRow(p, stats, top8, asOfDay));
  const beta = logitFit(trainDesign, trainLabels);
  const probs = scorePeers.map((p) =>
    sigmoid(dot(designRow(p, stats, top8, asOfDay), beta)),
  );
  return { beta, probs };
}

// Ten-fold out-of-fold predictions for the odds model, using the
// fixed fold indices. Each fold is scored by a model trained on the
// other nine folds.
function oddsOutOfFold(
  peers: SnapProtocol[],
  labels: number[],
  top8: string[],
  asOfDay: number,
): number[] {
  const n = peers.length;
  const probs = new Array<number>(n).fill(0);
  for (const fold of ODDS_FOLDS) {
    const inFold = new Set(fold);
    const trainIdx: number[] = [];
    for (let i = 0; i < n; i++) if (!inFold.has(i)) trainIdx.push(i);
    const trainPeers = trainIdx.map((i) => peers[i]);
    const trainLabels = trainIdx.map((i) => labels[i]);
    const testPeers = fold.map((i) => peers[i]);
    const { probs: foldProbs } = fitAndScore(
      trainPeers,
      trainLabels,
      testPeers,
      top8,
      asOfDay,
    );
    fold.forEach((peerIdx, k) => {
      probs[peerIdx] = foldProbs[k];
    });
  }
  return probs;
}

// Calibration quintiles from the out-of-fold predictions: split the
// ranked predictions into five equal bands and report, per band, the
// mean predicted probability against the actual token share.
function calibrationQuintiles(
  labels: number[],
  probs: number[],
): Array<{
  quintile: number;
  n: number;
  said: number;
  have: number;
  lo: number;
  hi: number;
}> {
  const sorted = [...probs].sort((a, b) => a - b);
  const edges = [0, 0.2, 0.4, 0.6, 0.8, 1.0].map((q) => quantileOf(sorted, q));
  const out = [];
  for (let k = 0; k < 5; k++) {
    const lo = edges[k];
    const hi = edges[k + 1];
    let n = 0;
    let saidSum = 0;
    let haveSum = 0;
    for (let i = 0; i < probs.length; i++) {
      const inBand =
        probs[i] >= lo && (k === 4 ? probs[i] <= hi : probs[i] < hi);
      if (!inBand) continue;
      n += 1;
      saidSum += probs[i];
      haveSum += labels[i];
    }
    out.push({
      quintile: k + 1,
      n,
      said: saidSum / n,
      have: haveSum / n,
      lo,
      hi,
    });
  }
  return out;
}

// Token share by listing year, oldest year first.
function recordByYear(
  peers: SnapProtocol[],
  labels: number[],
): Array<{ year: number; n: number; token: number; share: number }> {
  const byYear = new Map<number, { n: number; token: number }>();
  peers.forEach((proto, i) => {
    const year = Number(proto.listed_at!.slice(0, 4));
    if (!byYear.has(year)) byYear.set(year, { n: 0, token: 0 });
    const entry = byYear.get(year)!;
    entry.n += 1;
    entry.token += labels[i];
  });
  return [...byYear.keys()]
    .sort((a, b) => a - b)
    .map((year) => {
      const entry = byYear.get(year)!;
      return {
        year,
        n: entry.n,
        token: entry.token,
        share: entry.token / entry.n,
      };
    });
}

// A walk-forward split: train on one side of a date cut, test on the
// other, and report Brier and AUC on the test side only.
function walkForwardOdds(
  peers: SnapProtocol[],
  labels: number[],
  top8: string[],
  asOfDay: number,
  isTrain: (proto: SnapProtocol) => boolean,
): { brier: number; auc: number } {
  const trainPeers: SnapProtocol[] = [];
  const trainLabels: number[] = [];
  const testPeers: SnapProtocol[] = [];
  const testLabels: number[] = [];
  peers.forEach((proto, i) => {
    if (isTrain(proto)) {
      trainPeers.push(proto);
      trainLabels.push(labels[i]);
    } else {
      testPeers.push(proto);
      testLabels.push(labels[i]);
    }
  });
  const { probs } = fitAndScore(trainPeers, trainLabels, testPeers, top8, asOfDay);
  return { brier: brierOf(testLabels, probs), auc: aucOf(testLabels, probs) };
}

// ---------------------------------------------------------------------------
// Size model
// ---------------------------------------------------------------------------

// The size-curve population: protocols that already have a token and
// whose market-cap-to-TVL ratio sits in a sane band, in snapshot order.
function sizePopulation(protocols: SnapProtocol[]): SnapProtocol[] {
  return protocols.filter((p) => {
    if (!p.mcap_usd || !p.tvl_usd) return false;
    if (p.mcap_usd <= 0 || p.tvl_usd <= 0) return false;
    const ratio = p.mcap_usd / p.tvl_usd;
    return ratio >= 0.02 && ratio <= 1.5;
  });
}

// Median multiplicative miss: the median of 10^|predicted - actual|
// over log market caps, so a miss of 2 means "off by a factor of 2".
function medianMiss(predicted: number[], actual: number[]): number {
  const factors = predicted.map((pred, i) => Math.pow(10, Math.abs(pred - actual[i])));
  return medianOf(factors);
}

// ---------------------------------------------------------------------------
// Board: eligibility, implied value, verdict, farm plan
// ---------------------------------------------------------------------------

// Why a protocol is set aside, or null when it belongs on the board.
// The order matters: a protocol matching several rules reports the
// first one.
function setAsideReason(proto: SnapProtocol): string | null {
  if (hasToken(proto)) return "already has a token";
  if (VERSION_RE.test(proto.name)) return "versioned name (e.g. V2 / 2.0)";
  if (proto.category != null && EXCLUDED_CATEGORIES.has(proto.category)) {
    return "category: " + proto.category;
  }
  if (WRAPPED_RE.test(proto.name)) return "wrapped / staked product";
  for (const prefix of EXCHANGE_PREFIXES) {
    if (proto.name.startsWith(prefix)) return "exchange";
  }
  return null;
}

// Which chain the farm plan runs on: the protocol's first listed
// chain, falling back to its own name when no chain is listed.
function farmChain(proto: SnapProtocol): string {
  const chains = proto.chains ?? [];
  return chains.length > 0 ? chains[0] : proto.name;
}

// The deposit for the farm plan, from TVL alone.
function farmDeposit(proto: SnapProtocol): number {
  if (proto.tvl_usd >= DEPOSIT_HIGH_TVL) return 150;
  if (proto.tvl_usd >= DEPOSIT_MID_TVL) return 100;
  return 50;
}

// The hold length for the farm plan, from protocol age alone.
// Undated protocols hold the short period.
function farmHold(ageDays: number | null): number {
  if (ageDays == null) return 30;
  if (ageDays < HOLD_YOUNG_DAYS) return 60;
  if (ageDays < HOLD_MID_DAYS) return 45;
  return 30;
}

// Gas for the farming run, from the chains the protocol lives on.
function farmGas(proto: SnapProtocol): number {
  const chains = proto.chains ?? [];
  if (chains.includes("Solana")) return GAS_SOLANA;
  if (chains.includes("Ethereum")) return GAS_ETHEREUM;
  return GAS_OTHER;
}

// The single qualifying action of the farm plan. The wording follows
// the category: lenders take a supply, exchanges take liquidity,
// vaults take a deposit, and so on. Any category not listed here
// falls back to a plain deposit.
function farmAction(
  category: string | null,
  name: string,
  chain: string,
  deposit: number,
): string {
  switch (category) {
    case "CDP":
    case "CDP Manager":
    case "Collateral Markets":
    case "Lending":
    case "Uncollateralized Lending":
      return `Supply $${deposit} of USDC to ${name} on ${chain} and keep the position open.`;
    case "Dexs":
    case "Indexes":
    case "Leveraged Farming":
    case "Yield":
    case "Yield Aggregator":
      return `Provide $${deposit} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
    case "Onchain Capital Allocator":
    case "Risk Curators":
      return `Deposit $${deposit} into a ${name} vault on ${chain} and keep the shares.`;
    case "RWA":
      return `Mint $${deposit} of the protocol's yield asset on ${chain} and hold it.`;
    case "Derivatives":
    case "Interest Rate Derivatives":
      return `Deposit $${deposit} of USDC as margin on ${name} and open one small hedge.`;
    case "Prediction Market":
      return `Fund $${deposit} and place one market position on ${name}.`;
    case "Restaking":
    case "Staking Pool":
      return `Stake $${deposit} of the chain's staking asset through ${name} and keep the receipt.`;
    case "Dual-Token Stablecoin":
    case "Stablecoin Wrapper":
      return `Mint or deposit $${deposit} of the stable asset through ${name} on ${chain}.`;
    case "Insurance":
      return `Buy $${deposit} of cover from ${name} on ${chain} and keep the policy.`;
    case "Cross Chain Bridge":
      return `Bridge $${deposit} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
    default:
      return `Deposit $${deposit} of USDC into ${name} on ${chain} and keep the position open.`;
  }
}

// The six-step farm plan. Steps one, three, five, and six are the
// same for every protocol; steps two and four carry the protocol's
// own numbers.
function farmSteps(
  proto: SnapProtocol,
  deposit: number,
  holdDays: number,
): string[] {
  const chain = farmChain(proto);
  const actionGas = deposit === 150 ? 8 : 4;
  return [
    "Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline. Cost: under $3 of gas for the first transaction. Time: 5 minutes.",
    `${farmAction(proto.category, proto.name, chain, deposit)} Cost: $${deposit} of capital and about $${actionGas} of gas. Time: 15 minutes to set up.`,
    "Make one qualifying action each week, such as a deposit, a borrow, a swap or a vote. Cost: about $2 of gas a week. Time: 10 minutes a week.",
    `Hold the position for at least ${holdDays} days so the activity is counted in more than one snapshot. Cost: the $${deposit} stays in the position. Time: ${holdDays} days.`,
    "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes. Cost: no fee to check, and never pay to claim. Time: 10 minutes.",
    "Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it. Cost: nothing but the log. Time: 5 minutes.",
  ];
}

// Verdict from the expected net value of the farm.
function verdictFor(netUsd: number): string {
  if (netUsd >= VERDICT_PARAMS.farm_net_min) return "FARM";
  if (netUsd >= 0) return "MARGINAL";
  return "SKIP";
}

// ---------------------------------------------------------------------------
// Assembly: build the board and the radar payload from one snapshot
// ---------------------------------------------------------------------------

export interface BuiltEntry {
  boardRows: BoardRow[];
  radar: Record<string, unknown>;
}

export function buildAll(snap: Snapshot): BuiltEntry {
  const asOfDay = dayNumber(snap.as_of);
  const protocols = snap.protocols;
  const watchlist = new Set(snap.watchlist);

  // ---- Size curve ----
  const comps = sizePopulation(protocols);
  const xs = comps.map((p) => Math.log10(p.tvl_usd));
  const ys = comps.map((p) => Math.log10(p.mcap_usd!));
  const [sizeIntercept, sizeSlope] = huberFit(xs, ys);
  const sizePred = xs.map((x) => sizeIntercept + sizeSlope * x);

  // Ten-fold miss for the size curve, on the fixed fold indices.
  const sizeOof = new Array<number>(xs.length).fill(0);
  for (const fold of SIZE_FOLDS) {
    const inFold = new Set(fold);
    const trainX: number[] = [];
    const trainY: number[] = [];
    for (let i = 0; i < xs.length; i++) {
      if (!inFold.has(i)) {
        trainX.push(xs[i]);
        trainY.push(ys[i]);
      }
    }
    const [a, b] = huberFit(trainX, trainY);
    fold.forEach((idx, k) => {
      sizeOof[idx] = a + b * xs[fold[k]];
    });
  }
  const sizeMiss10 = medianMiss(sizeOof, ys);

  // Walk-forward miss for the size curve: train on the younger half
  // of the dated comps (age at or under the median age), test on the
  // older half. Comps without a listing date sit out entirely.
  const datedIdx: number[] = [];
  const datedAges: number[] = [];
  comps.forEach((p, i) => {
    const age = ageDaysOf(p, asOfDay);
    if (age != null) {
      datedIdx.push(i);
      datedAges.push(age);
    }
  });
  const medianAge = medianOf(datedAges);
  const wfTrainX: number[] = [];
  const wfTrainY: number[] = [];
  const wfTestX: number[] = [];
  const wfTestY: number[] = [];
  datedIdx.forEach((idx, k) => {
    if (datedAges[k] <= medianAge) {
      wfTrainX.push(xs[idx]);
      wfTrainY.push(ys[idx]);
    } else {
      wfTestX.push(xs[idx]);
      wfTestY.push(ys[idx]);
    }
  });
  const [wfA, wfB] = huberFit(wfTrainX, wfTrainY);
  const wfPred = wfTestX.map((x) => wfA + wfB * x);
  const sizeMissWf = medianMiss(wfPred, wfTestY);

  // Residual spread and the multiple at a $100M TVL.
  const residuals = ys.map((y, i) => y - sizePred[i]);
  const sortedResiduals = [...residuals].sort((a, b) => a - b);
  const sizePayload = {
    intercept: sizeIntercept,
    slope: sizeSlope,
    n: comps.length,
    mult_100m:
      Math.pow(10, sizeIntercept + sizeSlope * Math.log10(100_000_000)) /
      100_000_000,
    miss_10fold: sizeMiss10,
    miss_walk_forward: sizeMissWf,
    resid_p25: lowerQuantileOf(sortedResiduals, 0.25),
    resid_p75: lowerQuantileOf(sortedResiduals, 0.75),
  };
  const sizeComps = comps.map((p) => [p.tvl_usd, p.mcap_usd]);

  // ---- Odds model ----
  // Dated peers in board-eligible categories only: the training
  // population is the ranking population.
  const peers = protocols.filter(
    (p) => p.listed_at != null && !EXCLUDED_CATEGORIES.has(p.category ?? ""),
  );
  const labels = peers.map((p) => (hasToken(p) ? 1 : 0));
  const top8 = topCategories(peers);
  const fullStats = trainStats(peers, labels);
  const fullDesign = peers.map((p) => designRow(p, fullStats, top8, asOfDay));
  const betaFull = logitFit(fullDesign, labels);
  const probsFull = fullDesign.map((row) => sigmoid(dot(row, betaFull)));
  const brierFull = brierOf(labels, probsFull);

  // Ten-fold out-of-fold predictions, then Brier, AUC, calibration.
  const probsOof = oddsOutOfFold(peers, labels, top8, asOfDay);
  const brier10 = brierOf(labels, probsOof);
  const auc10 = aucOf(labels, probsOof);
  const calibration = calibrationQuintiles(labels, probsOof);
  const byYear = recordByYear(peers, labels);

  // Walk-forward: split the peers at the median listing date.
  const listedDays = peers.map((p) => dayNumber(p.listed_at!));
  const medianListedDay = medianOf(listedDays);
  const wfMedian = walkForwardOdds(
    peers,
    labels,
    top8,
    asOfDay,
    (p) => dayNumber(p.listed_at!) <= medianListedDay,
  );
  // Walk-forward: split the peers at the end of 2023.
  const calendarCut = dayNumber("2023-12-31");
  const wfCalendar = walkForwardOdds(
    peers,
    labels,
    top8,
    asOfDay,
    (p) => dayNumber(p.listed_at!) <= calendarCut,
  );

  // Category statistics for the payload come from the full fit, in
  // first-appearance order.
  const sharesObj: Record<string, number> = {};
  for (const [cat, share] of fullStats.shares) sharesObj[cat] = share;
  const mediansObj: Record<string, number> = {};
  for (const [cat, med] of fullStats.medians) mediansObj[cat] = med;
  const baseRate = fullStats.baseRate;
  const oddsPayload = {
    brier_10fold: brier10,
    auc_10fold: auc10,
    brier_full: brierFull,
    peers: peers.length,
    peers_token: labels.reduce((s, v) => s + v, 0),
    base_rate: baseRate,
    beta: betaFull,
    top8,
    cs: sharesObj,
    med: mediansObj,
    gmed: fullStats.globalMedian,
    gm: baseRate,
    calibration,
    record_by_year: byYear,
    wf_median: wfMedian,
    wf_calendar: wfCalendar,
  };

  // ---- Board ----
  const boardRows: BoardRow[] = [];
  for (const proto of protocols) {
    if (setAsideReason(proto) != null) continue;
    const mcapHat = Math.pow(
      10,
      sizeIntercept + sizeSlope * Math.log10(proto.tvl_usd),
    );
    let odds: number;
    let oddsNoAge: boolean;
    if (!proto.listed_at) {
      odds = baseRate;
      oddsNoAge = true;
    } else {
      odds = sigmoid(
        dot(designRow(proto, fullStats, top8, asOfDay), betaFull),
      );
      oddsNoAge = false;
    }
    const implied = Math.max(1, Math.round(mcapHat * odds));
    const ageDays = ageDaysOf(proto, asOfDay);
    const deposit = farmDeposit(proto);
    const holdDays = farmHold(ageDays);
    const gas = farmGas(proto);
    const timeCost =
      VERDICT_PARAMS.time_hours * VERDICT_PARAMS.time_rate_usd;
    const net = Math.round(
      implied * VERDICT_PARAMS.drop_share - timeCost - gas,
    );
    boardRows.push({
      rank: 0, // assigned after sorting
      slug: proto.slug,
      name: proto.name,
      category: proto.category,
      chains: proto.chains,
      tvl_usd: proto.tvl_usd,
      change_7d: proto.change_7d,
      mcap_usd: proto.mcap_usd,
      listed_at: proto.listed_at,
      gecko_id: proto.gecko_id,
      symbol: proto.symbol,
      token_status: "pre-token",
      age_days: ageDays,
      watchlist: watchlist.has(proto.slug),
      mcap_hat_usd: Math.round(mcapHat),
      token_odds: Math.round(odds * 10000) / 10000,
      odds_no_age: oddsNoAge,
      implied_value_usd: implied,
      verdict: verdictFor(net),
      verdict_net_usd: net,
      farm_steps: farmSteps(proto, deposit, holdDays),
    });
  }
  // Highest implied value first; ties break by slug so the order is
  // stable no matter how the snapshot lists the protocols.
  boardRows.sort((a, b) => {
    if (b.implied_value_usd !== a.implied_value_usd) {
      return b.implied_value_usd - a.implied_value_usd;
    }
    return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
  });
  boardRows.forEach((row, i) => {
    row.rank = i + 1;
  });

  // ---- Live movers: the 24 biggest token protocols outside CEX ----
  const liveRows: LiveRow[] = protocols
    .filter((p) => hasToken(p) && p.category !== "CEX")
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0))
    .slice(0, 24)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));

  // ---- Ledger: every protocol accounted for ----
  const ledgerRows: LedgerRow[] = [];
  const setAsideRules = new Map<string, number>();
  let setAsideCount = 0;
  let setAsideTokenCount = 0;
  for (const proto of protocols) {
    const reason = setAsideReason(proto);
    if (reason == null) {
      ledgerRows.push({
        slug: proto.slug,
        name: proto.name,
        category: proto.category,
        tvl_usd: proto.tvl_usd,
        status: "ranked",
        reason: "ranked by implied value",
      });
    } else {
      setAsideCount += 1;
      if (reason === "already has a token") {
        // Token protocols are counted separately, not as a rule.
        setAsideTokenCount += 1;
      } else {
        setAsideRules.set(reason, (setAsideRules.get(reason) ?? 0) + 1);
      }
      ledgerRows.push({
        slug: proto.slug,
        name: proto.name,
        category: proto.category,
        tvl_usd: proto.tvl_usd,
        status: "set-aside",
        reason,
      });
    }
  }
  const setAsideRulesObj: Record<string, number> = {};
  for (const [reason, count] of setAsideRules) {
    setAsideRulesObj[reason] = count;
  }

  // ---- Verdict counts and watchlist size ----
  const verdictCounts: Record<string, number> = {
    FARM: 0,
    MARGINAL: 0,
    SKIP: 0,
  };
  let watchlistSize = 0;
  for (const row of boardRows) {
    verdictCounts[row.verdict] += 1;
    if (row.watchlist) watchlistSize += 1;
  }

  // ---- Dashboard rows: the board without the farm plan and token ids ----
  const radarRows: RadarRow[] = boardRows.map((row) => ({
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    watchlist: row.watchlist,
    mcap_hat_usd: row.mcap_hat_usd,
    token_odds: row.token_odds,
    odds_no_age: row.odds_no_age,
    implied_value_usd: row.implied_value_usd,
    verdict: row.verdict,
    verdict_net_usd: row.verdict_net_usd,
  }));

  // ---- The radar payload, keys in the order the dashboard expects ----
  const radar: Record<string, unknown> = {
    as_of: snap.as_of,
    source:
      "DefiLlama https://api.llama.fi/protocols, fetched 2026-11-14T01:18:33.201Z",
    floor_usd: 50000000,
    model_version: "radar-v2-fit",
    size: sizePayload,
    size_comps: sizeComps,
    odds: oddsPayload,
    verdict_params: VERDICT_PARAMS,
    verdict_counts: verdictCounts,
    watchlist_size: watchlistSize,
    board_size: boardRows.length,
    live_size: liveRows.length,
    ledger: {
      ranked: boardRows.length,
      set_aside: setAsideCount,
      set_aside_token: setAsideTokenCount,
      set_aside_rules: setAsideRulesObj,
    },
    rows: radarRows,
    live: liveRows,
    ledger_rows: ledgerRows,
  };

  return { boardRows, radar };
}
