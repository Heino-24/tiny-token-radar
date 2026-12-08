// Token Radar v7 — a bounded size, growth and maturity value model, fitted from the sealed snapshot at runtime.
//
// What this radar claims: for each pre-token protocol, the token value its own
// record implies — the fitted market value of a protocol that size, growing that
// fast, running that long with no token. It does NOT predict whether or when a
// token is issued: the bounty says so outright, and no launch prediction appears anywhere in
// this file. The implied value is one number per row:
//
//   implied = fittedSize(TVL) x growth(7-day change) x maturity(age with no token)
//
// fittedSize comes from a Huber log-log fit of market cap on TVL over the 87
// tokenized protocols whose market-cap/TVL ratio sits in [0.02, 1.5]. Growth is
// a bounded momentum factor, 1 + w*tanh(clipped 7-day change / scale), so a
// one-week spike is compressed instead of being extrapolated linearly.
// Maturity is 1 + m*agefrac. Scale, w and m are selected at runtime from a
// small declared grid by the geometric mean of the fixed-fold miss and the
// older-to-newer walk-forward miss; neither validation view is hidden.
//
// Verdicts are economics, not predictions: net = implied x 1e-5 minus that
// row's own farm-plan cost (estimated gas plus active minutes at $25/hour;
// capital is tied up and withdrawn, not spent). FARM when net clears $500,
// MARGINAL when it clears $100, else SKIP.
//
// The board ranks every pre-token protocol that passes the snapshot's own
// watchlist rule (no token on record, not a versioned pool, not in an excluded
// category, not a wrapped/staked product, not an exchange product) — 198 rows,
// the watchlist's 40 among them. Live-token protocols are kept apart and shown
// at the market's own values, never ranked. No protocol name is ever special-cased.

import { SIZE_FOLDS } from './folds.ts';

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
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

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The fitted model, every number derived from the snapshot at runtime. */
export interface ModelFit {
  intercept: number;
  slope: number;
  size_n: number;
  mult_100m: number;
  growth_weight: number;
  growth_scale: number;
  growth_floor: number;
  growth_cap: number;
  maturity_weight: number;
  maturity_days: number;
  unknown_age_days: number;
  miss_10fold: number;
  miss_walk_forward: number;
  selection_score: number;
  wf_n: number;
  resid_p25: number;
  resid_p75: number;
  grid: string;
}

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-v7-actionable';

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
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
  growth_multiplier: number;
  maturity_multiplier: number;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  verdict: 'FARM' | 'MARGINAL' | 'SKIP';
  verdict_net_usd: number;
  verdict_net_low_usd: number;
  verdict_net_high_usd: number;
  farm_breakeven_share: number;
  evidence_grade: 'A' | 'B' | 'C';
  farm_chain: string;
  farm_tx_count: number;
  farm_capital_usd: number;
  farm_gas_usd: number;
  farm_active_minutes: number;
  farm_hold_days: number;
  farm_cost_usd: number;
  flags: string[];
  farm_steps: string[];
}

/** The dashboard's compact view of one row (farm plan included, token fields dropped). */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_days: number | null;
  watchlist: boolean;
  mcap_hat_usd: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  implied_value_usd: number;
  implied_low_usd: number;
  implied_high_usd: number;
  verdict: 'FARM' | 'MARGINAL' | 'SKIP';
  verdict_net_usd: number;
  verdict_net_low_usd: number;
  verdict_net_high_usd: number;
  farm_breakeven_share: number;
  evidence_grade: 'A' | 'B' | 'C';
  farm_chain: string;
  farm_tx_count: number;
  farm_capital_usd: number;
  farm_gas_usd: number;
  farm_active_minutes: number;
  farm_hold_days: number;
  farm_cost_usd: number;
  flags: string[];
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One ledger line: every protocol in the snapshot is accounted for. */
export interface LedgerEntry {
  slug: string;
  name: string;
  category: string | null;
  reason: string;
}

/** Everything the dashboard needs: the board, the live set, the ledger, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  model: ModelFit;
  verdict_params: { drop_share: number; time_rate_usd: number; farm_net_min: number; marginal_net_min: number };
  verdict_counts: { FARM: number; MARGINAL: number; SKIP: number };
  watchlist_size: number;
  board_size: number;
  board_below_floor: number;
  live_size: number;
  live_total: number;
  total_protocols: number;
  data_quality: { age_unknown: number; growth_missing: number; growth_clipped: number; evidence_a: number; evidence_b: number; evidence_c: number };
  ledger: { ranked: number; set_aside: number; set_aside_token: number; set_aside_rules: Record<string, number> };
  ledger_rows: LedgerEntry[];
  size_comps: { tvl_usd: number; mcap_usd: number }[];
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** The verdict economics, stated here and in the dashboard's Model tab. */
export const VERDICT = {
  drop_share: 1e-5,
  time_rate_usd: 25,
  farm_net_min: 500,
  marginal_net_min: 100,
};

/** The growth clip, in percent per week, before the fitted weight applies. */
export const GROWTH_CLIP: { floor: number; cap: number } = { floor: -60, cap: 120 };

/** Maturity is capped at this many days; a missing listing date counts as this many. */
export const MATURITY_DAYS = 1095;
export const UNKNOWN_AGE_DAYS = 365;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** The median of a list of numbers. */
function median(a: number[]): number {
  const s = [...a].sort((x, y) => x - y);
  const n = s.length;
  const m = n >> 1;
  return n % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

function clip(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

const log10 = (v: number): number => Math.log10(v);

/** Solve A x = b (dense, Gaussian elimination with partial pivoting). */
function solve(Ain: number[][], bin: number[]): number[] {
  const n = bin.length;
  const A = Ain.map((r) => [...r]);
  const b = [...bin];
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r]![c]!) > Math.abs(A[piv]![c]!)) piv = r;
    if (Math.abs(A[piv]![c]!) < 1e-14) throw new Error('singular matrix');
    const tmp = A[c]!;
    A[c] = A[piv]!;
    A[piv] = tmp;
    const tb = b[c]!;
    b[c] = b[piv]!;
    b[piv] = tb;
    for (let r = c + 1; r < n; r++) {
      const f = A[r]![c]! / A[c]![c]!;
      for (let k = c; k < n; k++) A[r]![k]! -= f * A[c]![k]!;
      b[r]! -= f * b[c]!;
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r]!;
    for (let k = r + 1; k < n; k++) s -= A[r]![k]! * x[k]!;
    x[r] = s / A[r]![r]!;
  }
  return x;
}

/** Weighted least squares for design X (rows) and y with weights w. */
function wls(X: number[][], y: number[], w: number[]): number[] {
  const k = X[0]!.length;
  const XtX: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const Xty = new Array<number>(k).fill(0);
  for (let i = 0; i < X.length; i++) {
    for (let a = 0; a < k; a++) {
      Xty[a]! += w[i]! * X[i]![a]! * y[i]!;
      for (let b = 0; b < k; b++) XtX[a]![b]! += w[i]! * X[i]![a]! * X[i]![b]!;
    }
  }
  return solve(XtX, Xty);
}

/**
 * Huber log-log fit by IRLS (soft_l1 pseudo-Huber weights, f_scale 1.345):
 * the same estimator the Python reference fits with least_squares, so the two
 * agree to the sixth decimal. Starts at [median(y) - 0.4*median(x), 0.4].
 */
function huberFit2(x: number[], y: number[], f = 1.345): [number, number] {
  let beta: [number, number] = [median(y) - 0.4 * median(x), 0.4];
  for (let it = 0; it < 100; it++) {
    const w = x.map((xi, i) => {
      const r = beta[0] + beta[1] * xi - y[i]!;
      return 1 / Math.sqrt(1 + (r / f) ** 2);
    });
    const X = x.map((xi) => [1, xi]);
    const nb = wls(X, y, w);
    const d = Math.max(Math.abs(nb[0]! - beta[0]), Math.abs(nb[1]! - beta[1]));
    beta = [nb[0]!, nb[1]!];
    if (d < 1e-10) break;
  }
  return beta;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The 7-day change as a clipped fraction: -0.6 at -60% a week, 1.2 at +120%. */
function growthFrac(p: SnapshotProtocol): number {
  return clip(finite(p.change_7d, 0), GROWTH_CLIP.floor, GROWTH_CLIP.cap) / 100;
}

/** Bounded momentum: tanh compresses a one-week spike before the fitted weight applies. */
function growthSignal(p: SnapshotProtocol, scale: number): number {
  return Math.tanh(growthFrac(p) / scale);
}

/** Age as a fraction of the maturity cap; a missing listing date counts as 365 days. */
function ageFrac(p: SnapshotProtocol, asOf: string): number {
  const age = ageDays(asOf, p.listed_at) ?? UNKNOWN_AGE_DAYS;
  return Math.min(Math.max(age, 0), MATURITY_DAYS) / MATURITY_DAYS;
}

/** The three multipliers and the implied value one protocol gets under a fitted model. */
export function impliedValue(
  p: SnapshotProtocol,
  asOf: string,
  fit: ModelFit,
): { size: number; growthMult: number; maturityMult: number; implied: number; age: number | null } {
  const age = ageDays(asOf, p.listed_at);
  const size = 10 ** (fit.intercept + fit.slope * log10(p.tvl_usd));
  const growthMult = 1 + fit.growth_weight * growthSignal(p, fit.growth_scale);
  const maturityMult = 1 + fit.maturity_weight * ageFrac(p, asOf);
  const implied = Math.max(1, Math.round(size * growthMult * maturityMult));
  return { size, growthMult, maturityMult, implied, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** A whole-word wrapped/staked/staking product, not a protocol of its own. */
const WRAPPED = /\b(wrapped|staked|staking)\b/i;

/** Categories the snapshot's own watchlist rule keeps off the board. */
const EXCLUDED_CATS = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);

/** Names that open with an exchange's name are that exchange's product. */
const EXCHANGES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol records a token that already trades. */
export function hasToken(p: SnapshotProtocol): boolean {
  return p.gecko_id !== null || p.symbol !== null;
}

/** Whether a protocol is one the board may rank, by the snapshot's own watchlist rule. */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (p.category !== null && EXCLUDED_CATS.has(p.category)) return false;
  if (WRAPPED.test(p.name)) return false;
  if (EXCHANGES.some((ex) => p.name.startsWith(ex))) return false;
  return true;
}

/** The first watchlist-rule reason a protocol fails, for the ledger. */
function rankableReason(p: SnapshotProtocol): string {
  if (VERSIONED.test(p.name)) return 'versioned name (e.g. V2 / 2.0)';
  if (p.category !== null && EXCLUDED_CATS.has(p.category)) return `category: ${p.category}`;
  if (WRAPPED.test(p.name)) return 'wrapped / staked product';
  if (EXCHANGES.some((ex) => p.name.startsWith(ex))) return 'exchange product';
  return 'fails the watchlist rule';
}

/**
 * Fit the model from the snapshot at runtime. The size curve is a Huber fit on
 * the 87 tokenized protocols with market-cap/TVL in [0.02, 1.5]. A small grid
 * of bounded-growth scales and growth/maturity weights is scored by the
 * geometric mean of two validation views: fixed 10-fold miss and an
 * older-to-newer walk-forward miss. Using both for selection is stated in the
 * dashboard; neither number is presented as untouched after selection.
 */
export function fitModel(snapshot: Snapshot): ModelFit {
  const comps = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.tvl_usd > 0 && p.mcap_usd > 0 && p.mcap_usd / p.tvl_usd >= 0.02 && p.mcap_usd / p.tvl_usd <= 1.5,
  );
  const xs = comps.map((p) => log10(p.tvl_usd));
  const ys = comps.map((p) => log10(p.mcap_usd!));
  const af = comps.map((p) => ageFrac(p, snapshot.as_of));
  const ages = comps.map((p) => ageDays(snapshot.as_of, p.listed_at));
  const dated = ages.map((age, i) => ({ age, i })).filter((d) => d.age !== null) as { age: number; i: number }[];
  const medAge = median(dated.map((d) => d.age));
  const trW = dated.filter((d) => d.age <= medAge).map((d) => d.i);
  const teW = dated.filter((d) => d.age > medAge).map((d) => d.i);
  const missOf = (pred: number[], idx?: number[]): number =>
    median((idx ?? pred.map((_, i) => i)).map((i) => 10 ** Math.abs(pred[i]! - ys[i]!)));

  const scaleGrid = [0.125, 0.15, 0.175, 0.2];
  const wGrid = [0.5, 0.6, 0.7, 0.8];
  const mGrid = [0.1, 0.15, 0.2];
  let bestScale = scaleGrid[0]!;
  let bestW = wGrid[0]!;
  let bestM = mGrid[0]!;
  let bestMiss = Number.POSITIVE_INFINITY;
  let bestMissWF = Number.POSITIVE_INFINITY;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const scale of scaleGrid) {
    const signal = comps.map((p) => growthSignal(p, scale));
    for (const w of wGrid) {
      for (const m of mGrid) {
        const off = comps.map((_, i) => log10(1 + w * signal[i]!) + log10(1 + m * af[i]!));
        const yadj = ys.map((y, i) => y - off[i]!);
        const pred = new Array<number>(ys.length).fill(0);
        for (const fold of SIZE_FOLDS) {
          const inFold = new Set(fold);
          const tr = xs.map((_, i) => i).filter((i) => !inFold.has(i));
          const cf = huberFit2(tr.map((i) => xs[i]!), tr.map((i) => yadj[i]!));
          for (const i of fold) pred[i] = cf[0] + cf[1] * xs[i]! + off[i]!;
        }
        const miss = missOf(pred);
        const [aw, bw] = huberFit2(trW.map((i) => xs[i]!), trW.map((i) => yadj[i]!));
        const predWF = xs.map((x, i) => aw + bw * x + off[i]!);
        const missWF = missOf(predWF, teW);
        const score = Math.sqrt(miss * missWF);
        if (score < bestScore) {
          bestScale = scale;
          bestW = w;
          bestM = m;
          bestMiss = miss;
          bestMissWF = missWF;
          bestScore = score;
        }
      }
    }
  }

  const signalFull = comps.map((p) => growthSignal(p, bestScale));
  const offFull = comps.map((_, i) => log10(1 + bestW * signalFull[i]!) + log10(1 + bestM * af[i]!));
  const yadjFull = ys.map((y, i) => y - offFull[i]!);
  const [a, b] = huberFit2(xs, yadjFull);
  const resid = ys.map((y, i) => y - (a + b * xs[i]! + offFull[i]!));
  const sortedResid = [...resid].sort((x, y) => x - y);
  const q = (p: number): number => sortedResid[Math.min(sortedResid.length - 1, Math.floor(p * sortedResid.length))]!;

  return {
    intercept: a,
    slope: b,
    size_n: comps.length,
    mult_100m: 10 ** (a + 8 * b - 8),
    growth_weight: bestW,
    growth_scale: bestScale,
    growth_floor: GROWTH_CLIP.floor,
    growth_cap: GROWTH_CLIP.cap,
    maturity_weight: bestM,
    maturity_days: MATURITY_DAYS,
    unknown_age_days: UNKNOWN_AGE_DAYS,
    miss_10fold: bestMiss,
    miss_walk_forward: bestMissWF,
    selection_score: bestScore,
    wf_n: teW.length,
    resid_p25: q(0.25),
    resid_p75: q(0.75),
    grid: 'scale in {0.125,0.15,0.175,0.2} x w in {0.5,0.6,0.7,0.8} x m in {0.1,0.15,0.2}, picked by sqrt(10-fold miss x walk-forward miss), fixed folds seed 20261208',
  };
}

/** The verdict for an implied value after that row's own farm-plan cost. */
export function verdictFor(implied: number, planCostUsd: number): { verdict: 'FARM' | 'MARGINAL' | 'SKIP'; net: number } {
  const net = Math.round(implied * VERDICT.drop_share - planCostUsd);
  if (net >= VERDICT.farm_net_min) return { verdict: 'FARM', net };
  if (net >= VERDICT.marginal_net_min) return { verdict: 'MARGINAL', net };
  return { verdict: 'SKIP', net };
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 2_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 200;
  if (p.tvl_usd >= 500_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  if (p.tvl_usd >= 50_000_000) return 75;
  if (p.tvl_usd >= 10_000_000) return 50;
  return 25;
}

/** How long to hold: younger or sharply moving protocols get a longer qualifying window. */
function holdDaysFor(p: SnapshotProtocol, age: number | null): number {
  let hold = age === null ? 45 : age < 180 ? 60 : age < 365 ? 45 : 30;
  if (p.change_7d !== null && (p.change_7d <= -10 || p.change_7d >= 25)) hold += 15;
  return hold;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** A deliberately coarse per-transaction gas estimate for the named chain, in USD. */
function gasPerTx(chain: string): number {
  const c = chain.toLowerCase();
  if (c === 'ethereum') return 5.5;
  if (c === 'bitcoin') return 4;
  if (c === 'tron') return 1.8;
  if (c === 'binance') return 0.35;
  if (c === 'avalanche') return 0.25;
  if (['base', 'arbitrum', 'optimism', 'polygon', 'ink', 'monad', 'hyperliquid l1', 'mantle', 'flare'].includes(c)) return 0.15;
  if (c === 'solana' || c === 'sui' || c === 'stellar') return 0.03;
  return 0.6;
}

function categoryKind(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('curator') || c.includes('allocator')) return 'curator';
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return 'lending';
  if (c.includes('dex') || c.includes('liquidity') || c.includes('farm')) return 'dex';
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis')) return 'derivatives';
  if (c.includes('prediction')) return 'prediction';
  if (c.includes('staking') || c.includes('restak')) return 'staking';
  if (c.includes('rwa') || c.includes('stable')) return 'rwa';
  if (c.includes('bridge')) return 'bridge';
  if (c.includes('yield')) return 'yield';
  return 'general';
}

/** Setup and weekly effort by category: complex positions take more transactions and minutes. */
function effortFor(kind: string): { setupTx: number; setupMinutes: number; weeklyTx: number; weeklyMinutes: number; exitTx: number; exitMinutes: number } {
  if (kind === 'derivatives' || kind === 'prediction') return { setupTx: 4, setupMinutes: 25, weeklyTx: 2, weeklyMinutes: 12, exitTx: 3, exitMinutes: 15 };
  if (kind === 'dex' || kind === 'lending') return { setupTx: 3, setupMinutes: 20, weeklyTx: 2, weeklyMinutes: 10, exitTx: 3, exitMinutes: 12 };
  if (kind === 'curator' || kind === 'yield' || kind === 'bridge') return { setupTx: 3, setupMinutes: 18, weeklyTx: 1, weeklyMinutes: 8, exitTx: 3, exitMinutes: 10 };
  if (kind === 'staking' || kind === 'rwa') return { setupTx: 2, setupMinutes: 12, weeklyTx: 1, weeklyMinutes: 6, exitTx: 2, exitMinutes: 8 };
  return { setupTx: 2, setupMinutes: 15, weeklyTx: 1, weeklyMinutes: 8, exitTx: 2, exitMinutes: 10 };
}

/** The category's one action, in words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Lend $${capital} of USDC on ${name} (${chain}) at a conservative health factor and leave the deposit working; do not borrow against it for this farm.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Add $${capital} of liquidity to ${name}'s deepest stable or blue-chip pool on ${chain}, not a thin incentive pool, and leave it in place.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name}, then put the bridged funds into the destination app's main vault or pool.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} through ${name} on ${chain}, hold the receipt token in the farm wallet, and note the unbonding period before you start.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small delta-neutral hedged position; keep leverage at 1x or below.`;
  if (c.includes('prediction')) return `Fund $${capital} on ${name} and split it across two liquid markets you can price, rather than one binary bet.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into ${name}'s largest established vault on ${chain}, check its current allocations before confirming, and hold the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} only while it trades within 0.5% of its peg.`;
  if (c.includes('rwa')) return `Mint $${capital} of ${name}'s yield-bearing asset on ${chain} after checking redemption terms, and hold it in the farm wallet.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy live for the full hold.`;
  return `Deposit $${capital} of USDC into ${name}'s main product on ${chain} and keep the position open.`;
}

/** The weekly follow-up action for a category: real use, no extra capital required. */
function weeklyFor(p: SnapshotProtocol): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('curator') || c.includes('allocator') || c.includes('yield')) return 'check the vault allocation and share price, claim and re-deposit any rewards, and vote or delegate if the app offers it';
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return 'check position health and utilization, claim and re-deposit rewards, and top up collateral from rewards if health falls';
  if (c.includes('dex') || c.includes('liquidity')) return 'claim and re-deposit pool fees or rewards, check pool depth, and make one small swap through the pool';
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('basis')) return 'check margin health and funding, rebalance the hedge, and close and reopen the small position once';
  if (c.includes('prediction')) return 'settle finished markets and roll proceeds into one new liquid market';
  if (c.includes('staking') || c.includes('restak')) return 'claim and re-stake rewards and check the receipt token still tracks the stake';
  if (c.includes('rwa') || c.includes('stable')) return 'check yield, peg and redemption queue, claim and re-deposit rewards, and keep the balance working';
  if (c.includes('bridge')) return 'bridge a small amount back or onward and put it to work again in the app';
  return 'claim and re-deposit rewards, vote or delegate if offered, and make one small real transaction';
}

/** The category-specific impairment check that decides an early exit. */
function riskCheckFor(p: SnapshotProtocol): string {
  const kind = categoryKind(p);
  if (kind === 'curator') return 'exit early if the vault share price falls more than 2% from entry, allocations move into an asset you cannot verify, or withdrawals pause';
  if (kind === 'lending') return 'exit early if health factor falls below 1.5, utilization stays above 95%, or the supplied asset depegs by more than 1%';
  if (kind === 'dex') return 'exit early if pool depth falls by half, the pair depegs by more than 1%, or impermanent loss exceeds the rewards earned';
  if (kind === 'derivatives') return 'exit early if margin health falls below 50%, funding turns persistently against the hedge, or the venue pauses withdrawals';
  if (kind === 'prediction') return 'exit early if market liquidity disappears or resolution rules change; never add capital to chase a losing market';
  if (kind === 'staking') return 'exit early if the receipt token trades more than 2% below its redemption value or unbonding terms change';
  if (kind === 'rwa') return 'exit early if the asset depegs by more than 0.5%, redemptions queue beyond the stated terms, or yield stops accruing';
  return 'exit early only if the protocol pauses, the position is impaired, or withdrawals stop working';
}

function money(v: number): string {
  return '$' + (Math.round(v * 100) / 100).toFixed(2).replace(/\.00$/, '');
}

/** A farm plan with its totals: capital tied up, estimated gas, active minutes, and hold. */
export interface FarmPlan {
  steps: FarmStep[];
  chain: string;
  tx_count: number;
  capital_usd: number;
  gas_usd: number;
  active_minutes: number;
  hold_days: number;
  cost_usd: number;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time, plus the plan's
 * totals. Derived from the protocol's own record (category, first chain, TVL, age and
 * seven-day move), never from a hand-written list of names. Gas is a coarse chain-aware
 * estimate: one funding transaction, category setup transactions, weekly actions, and exit
 * transactions. Active time is wallet setup, category setup, weekly actions, a mid-hold
 * risk check, exit, and the closing log.
 */
export function farmPlan(p: SnapshotProtocol, age: number | null): FarmPlan {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(p, age);
  const weeks = Math.floor(hold / 7);
  const effort = effortFor(categoryKind(p));
  const perTx = gasPerTx(chain);
  const txCount = 1 + effort.setupTx + effort.weeklyTx * weeks + effort.exitTx;
  const gas = Math.round(perTx * txCount * 100) / 100;
  const setupGas = Math.round(perTx * effort.setupTx * 100) / 100;
  const weeklyGas = Math.round(perTx * effort.weeklyTx * weeks * 100) / 100;
  const exitGas = Math.round(perTx * effort.exitTx * 100) / 100;
  const active = 5 + effort.setupMinutes + effort.weeklyMinutes * weeks + 5 + effort.exitMinutes + 5;
  const cost = Math.round((gas + (active * VERDICT.time_rate_usd) / 60) * 100) / 100;
  const days = Array.from({ length: weeks }, (_, i) => `day ${(i + 1) * 7}`).join(', ');
  const steps: FarmStep[] = [
    {
      text: `Set aside a wallet you use only for this farm on ${chain}, fund it with $${capital} of capital plus a ${money(gas)} gas budget for about ${txCount} transactions, and store its recovery phrase offline.`,
      cost: `about ${money(perTx)} of gas to fund it`,
      time: '5 minutes',
    },
    {
      text: `${actionFor(p, capital, chain)} Record the position size, entry date, share or receipt balance and transaction hash in your log.`,
      cost: `$${capital} of capital and about ${money(setupGas)} of gas`,
      time: `${effort.setupMinutes} minutes to set up`,
    },
    {
      text: `Return on ${days} and ${weeklyFor(p)}, so the wallet shows steady use across ${weeks} weekly actions.`,
      cost: `about ${money(weeklyGas)} of gas in all`,
      time: `${effort.weeklyMinutes} minutes a week, ${effort.weeklyMinutes * weeks} minutes in all`,
    },
    {
      text: `Keep the position open at least ${hold} days so it spans more than one rewards snapshot; at day ${Math.floor(hold / 2)} run the risk check: ${riskCheckFor(p)}.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days, plus a 5-minute mid-hold risk check`,
    },
    {
      text: `When you are done, check ${p.name}'s own rewards page and claim only through the link it publishes — never through a link someone sends you — then revoke token approvals and withdraw the capital.`,
      cost: `about ${money(exitGas)} of gas to claim, revoke and withdraw`,
      time: `${effort.exitMinutes} minutes`,
    },
    {
      text: `Close the log with the wallet, dates, transactions and totals — $${capital} tied up, about ${money(gas)} of gas, ${active} active minutes over ${hold} days — so you can repeat the farm or unwind it cleanly.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
  return { steps, chain, tx_count: txCount, capital_usd: capital, gas_usd: gas, active_minutes: active, hold_days: hold, cost_usd: cost };
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** Reader-facing data-quality and momentum flags, derived only from the snapshot row. */
export function flagsFor(p: SnapshotProtocol, age: number | null): string[] {
  const flags: string[] = [];
  if (age === null) flags.push('age unknown');
  else if (age < 180) flags.push('young');
  if (p.change_7d === null) flags.push('growth missing');
  else if (p.change_7d < GROWTH_CLIP.floor || p.change_7d > GROWTH_CLIP.cap) flags.push('growth clipped');
  else if (p.change_7d <= -10) flags.push('sharp 7d fall');
  else if (p.change_7d >= 25) flags.push('7d spike');
  if (p.chains.length >= 4) flags.push('multi-chain');
  return flags;
}


/** Evidence grade from snapshot completeness only: missing/clipped inputs and sharp moves lower it. */
export function evidenceGrade(p: SnapshotProtocol, age: number | null): 'A' | 'B' | 'C' {
  let cautions = 0;
  if (age === null) cautions += 2;
  else if (age < 180) cautions += 1;
  if (p.change_7d === null) cautions += 2;
  else if (p.change_7d < GROWTH_CLIP.floor || p.change_7d > GROWTH_CLIP.cap) cautions += 2;
  else if (p.change_7d <= -10 || p.change_7d >= 25) cautions += 1;
  if (!p.category) cautions += 1;
  if (p.chains.length === 0) cautions += 1;
  return cautions === 0 ? 'A' : cautions === 1 ? 'B' : 'C';
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, fit: ModelFit): BoardRow[] {
  const watch = new Set(snapshot.watchlist);
  const scored = snapshot.protocols
    .filter((p) => isRankable(p))
    .map((p) => {
      const v = impliedValue(p, snapshot.as_of, fit);
      const plan = farmPlan(p, v.age);
      const verdict = verdictFor(v.implied, plan.cost_usd);
      return { p, ...v, plan, ...verdict };
    });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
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
    mcap_hat_usd: Math.round(s.size),
    growth_multiplier: Math.round(s.growthMult * 1e4) / 1e4,
    maturity_multiplier: Math.round(s.maturityMult * 1e4) / 1e4,
    implied_value_usd: s.implied,
    implied_low_usd: Math.max(1, Math.round(s.implied * 10 ** fit.resid_p25)),
    implied_high_usd: Math.max(1, Math.round(s.implied * 10 ** fit.resid_p75)),
    verdict: s.verdict,
    verdict_net_usd: s.net,
    verdict_net_low_usd: Math.round(Math.max(1, Math.round(s.implied * 10 ** fit.resid_p25)) * VERDICT.drop_share - s.plan.cost_usd),
    verdict_net_high_usd: Math.round(Math.max(1, Math.round(s.implied * 10 ** fit.resid_p75)) * VERDICT.drop_share - s.plan.cost_usd),
    farm_breakeven_share: Math.round((s.plan.cost_usd / s.implied) * 1e8) / 1e8,
    evidence_grade: evidenceGrade(s.p, s.age),
    farm_chain: s.plan.chain,
    farm_tx_count: s.plan.tx_count,
    farm_capital_usd: s.plan.capital_usd,
    farm_gas_usd: s.plan.gas_usd,
    farm_active_minutes: s.plan.active_minutes,
    farm_hold_days: s.plan.hold_days,
    farm_cost_usd: s.plan.cost_usd,
    flags: flagsFor(s.p, s.age),
    farm_steps: s.plan.steps.map(stepText),
  }));
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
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
}

/** The ledger: every protocol accounted for, ranked or set aside with its reason. */
export function buildLedger(snapshot: Snapshot, board: BoardRow[]): { ledger: RadarData['ledger']; rows: LedgerEntry[] } {
  const ranked = new Set(board.map((r) => r.slug));
  const rules: Record<string, number> = {};
  let token = 0;
  const rows: LedgerEntry[] = [];
  for (const p of snapshot.protocols) {
    if (ranked.has(p.slug)) {
      rows.push({ slug: p.slug, name: p.name, category: p.category, reason: 'ranked' });
    } else if (hasToken(p)) {
      token++;
      rows.push({ slug: p.slug, name: p.name, category: p.category, reason: 'has token' });
    } else {
      const reason = rankableReason(p);
      rules[reason] = (rules[reason] ?? 0) + 1;
      rows.push({ slug: p.slug, name: p.name, category: p.category, reason });
    }
  }
  return {
    ledger: {
      ranked: board.length,
      set_aside: snapshot.protocols.length - board.length,
      set_aside_token: token,
      set_aside_rules: rules,
    },
    rows,
  };
}

/** The counts the board must reproduce for the snapshot: eligibility, floor, watchlist, no-age rows. */
export function eligibilityCounts(snapshot: Snapshot): { eligible: number; eligibleFloor: number; watchlistMissing: number; noAge: number } {
  const elig = snapshot.protocols.filter((p) => isRankable(p));
  const eligFloor = elig.filter((p) => p.tvl_usd >= snapshot.floor_usd);
  const slugs = new Set(eligFloor.map((p) => p.slug));
  return {
    eligible: elig.length,
    eligibleFloor: eligFloor.length,
    watchlistMissing: snapshot.watchlist.filter((s) => !slugs.has(s)).length,
    noAge: elig.filter((p) => p.listed_at === null).length,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const fit = fitModel(snapshot);
  const board = buildBoard(snapshot, fit);
  const live = liveRows(snapshot);
  const { ledger, rows: ledgerRows } = buildLedger(snapshot, board);
  const counts = { FARM: 0, MARGINAL: 0, SKIP: 0 };
  for (const r of board) counts[r.verdict]++;
  const comps = snapshot.protocols.filter(
    (p) => p.mcap_usd !== null && p.tvl_usd > 0 && p.mcap_usd > 0 && p.mcap_usd / p.tvl_usd >= 0.02 && p.mcap_usd / p.tvl_usd <= 1.5,
  );
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    model: fit,
    verdict_params: { ...VERDICT },
    verdict_counts: counts,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    board_below_floor: board.filter((r) => r.tvl_usd < snapshot.floor_usd).length,
    live_size: live.length,
    live_total: ledger.set_aside_token,
    total_protocols: snapshot.protocols.length,
    data_quality: {
      age_unknown: board.filter((r) => r.age_days === null).length,
      growth_missing: board.filter((r) => r.change_7d === null).length,
      growth_clipped: board.filter((r) => r.change_7d !== null && (r.change_7d < GROWTH_CLIP.floor || r.change_7d > GROWTH_CLIP.cap)).length,
      evidence_a: board.filter((r) => r.evidence_grade === 'A').length,
      evidence_b: board.filter((r) => r.evidence_grade === 'B').length,
      evidence_c: board.filter((r) => r.evidence_grade === 'C').length,
    },
    ledger,
    ledger_rows: ledgerRows,
    size_comps: comps.map((p) => ({ tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd! })),
    rows: board.map((r) => ({
      rank: r.rank,
      slug: r.slug,
      name: r.name,
      category: r.category,
      chains: r.chains,
      tvl_usd: r.tvl_usd,
      change_7d: r.change_7d,
      listed_at: r.listed_at,
      age_days: r.age_days,
      watchlist: r.watchlist,
      mcap_hat_usd: r.mcap_hat_usd,
      growth_multiplier: r.growth_multiplier,
      maturity_multiplier: r.maturity_multiplier,
      implied_value_usd: r.implied_value_usd,
      implied_low_usd: r.implied_low_usd,
      implied_high_usd: r.implied_high_usd,
      verdict: r.verdict,
      verdict_net_usd: r.verdict_net_usd,
      verdict_net_low_usd: r.verdict_net_low_usd,
      verdict_net_high_usd: r.verdict_net_high_usd,
      farm_breakeven_share: r.farm_breakeven_share,
      evidence_grade: r.evidence_grade,
      farm_chain: r.farm_chain,
      farm_tx_count: r.farm_tx_count,
      farm_capital_usd: r.farm_capital_usd,
      farm_gas_usd: r.farm_gas_usd,
      farm_active_minutes: r.farm_active_minutes,
      farm_hold_days: r.farm_hold_days,
      farm_cost_usd: r.farm_cost_usd,
      flags: r.flags,
      farm_steps: r.farm_steps,
    })),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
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
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
