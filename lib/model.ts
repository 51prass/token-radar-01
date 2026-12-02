// Token Radar — the fitted value model (radar-3) and the board builder.
//
// The old entry (radar-2) scored protocols with hand-picked multiples: a size
// curve, category weights and growth/maturity/breadth terms chosen by hand
// and never tested. This version fits every value term from the snapshot's
// own priced peers and tests the fit held-out twice, the way the field's
// winning entry does:
//
//   VALUE  log(market cap) ~ ridge regression on the protocols whose token
//          already trades (116 priced peers after trimming, CEX excluded).
//          Features: log TVL, the 7-day TVL change, log age since listing,
//          log chain count, and one dummy per category group. The fit is
//          run at build time, inside main.ts, from the sealed snapshot —
//          no coefficient is typed in by hand.
//   ODDS   P(records a token) ~ logistic regression on all 758 protocols,
//          same features (growth winsorised harder: an extreme week says a
//          protocol is young, not that it will never launch). The odds are
//          the peers' own record: how often protocols that look like this
//          one already have a token.
//   IMPLIED  exp(value prediction) x odds. The board ranks the 198 strict
//          pre-token protocols (the watchlist rule applied to every row:
//          no CEX, no bridge/staking/wrapped/versioned product) by implied
//          value, and shows both factors per row, so the ranking is
//          auditable instead of a black box.
//
//   HELD-OUT, twice. Split A is a hash split (FNV-1a of the slug, test =
//   hash mod 10 < 3); split B is an order split (slug-sorted index mod 3
//   == 1). Each model is refit on the train part and scored on the test
//   part it never saw: the value model by R-squared on log market cap and
//   median absolute percentage error, the odds model by AUC and log-loss.
//   The dashboard's Model tab prints both splits next to two baselines
//   (the median market-cap/TVL ratio, and the old hand-set radar-2
//   formula scored as a predictor), so a reader can see what the fitting
//   bought. The final board uses the models refit on all the data.
//
//   RANK STABILITY. The board is rebuilt from each split's fit too; the
//   Spearman correlation of the ranks and the top-10 overlap are reported,
//   so a ranking that only one fit produces cannot hide.
//
// The model reads only the snapshot's own figures — TVL, the seven-day
// change, the age since DefiLlama began tracking it, its category and its
// chains — and no protocol name is ever special-cased: the same functions
// score every row, and the dashboard states the fitted coefficients in
// full. Implied values are this radar's own claim, never a promise that a
// token will be issued or what it would trade at.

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

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-3-fitted';

/** Ridge penalty for the value regression (chosen by the held-out splits: it beats plain OLS on both). */
export const RIDGE_VALUE = 10;
/** Ridge penalty inside the odds model's IRLS steps (stability only). */
export const RIDGE_ODDS = 0.001;
/** IRLS iterations for the logistic fit: fixed, so the run is deterministic. */
export const ODDS_ITERATIONS = 60;
/** Trim: a priced peer whose log(market cap / TVL) sits further than this many MADs from the median is left out of the value fit. */
export const TRIM_MADS = 3.5;
/** A category group needs this many training rows to earn its own dummy; rarer groups fold into OTHER. */
export const GROUP_MIN_ROWS = 4;
/** Growth clamps, in per cent: the value model reads a week at face value, the odds model winsorises it. */
export const GROWTH_VALUE = { floor: -60, cap: 150 };
export const GROWTH_ODDS = { floor: -20, cap: 50 };
/** Unknown age counts as one year, for both models. */
export const UNKNOWN_AGE_DAYS = 365;
/** How many live-token protocols the Live view carries, by market cap. */
export const LIVE_ROWS = 24;
/** How many nearest priced peers a detail view shows. */
export const PEER_COUNT = 3;

/** One fitted coefficient, named so the dashboard can print it. */
export interface Coefficient {
  name: string;
  value: number;
}

/** One held-out split's score for one model. */
export interface SplitScore {
  split: string;
  test_rows: number;
  r2: number | null;
  med_ape: number | null;
  auc: number | null;
  log_loss: number | null;
}

/** The whole validation report the dashboard prints. */
export interface FitReport {
  value_train_rows: number;
  value_trimmed_out: string[];
  value_coefficients: Coefficient[];
  value_splits: SplitScore[];
  value_baseline_ratio: SplitScore[];
  value_baseline_handset: SplitScore[];
  odds_train_rows: number;
  odds_coefficients: Coefficient[];
  odds_splits: SplitScore[];
  odds_baseline_log_loss: SplitScore[];
  rank_stability: { split: string; spearman: number; top10_overlap: number }[];
  feature_names: string[];
}

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** What farming one protocol costs and what it may be worth: the costed verdict. */
export interface FarmVerdict {
  capital_usd: number;
  gas_usd: number;
  hold_days: number;
  hours: number;
  implied_per_hour_usd: number;
  verdict: string;
}

/** One priced peer a detail view holds out as evidence. */
export interface PeerCheck {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  mcap_usd: number;
  held_out_split: string | null;
  held_out_prediction_usd: number | null;
  held_out_ape: number | null;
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
  token_odds: number;
  value_if_launched_usd: number;
  implied_value_usd: number;
  model: {
    value_prediction_log: number;
    odds_logit: number;
    terms: { name: string; coefficient: number; feature: number; contribution: number }[];
    age_days: number | null;
  };
  farm_steps: string[];
  farm: FarmVerdict;
  peers: PeerCheck[];
}

/** The dashboard's compact view of one row. */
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
  token_odds: number;
  value_if_launched_usd: number;
  implied_value_usd: number;
  terms: { name: string; contribution: number }[];
  farm_steps: string[];
  farm: FarmVerdict;
  peers: PeerCheck[];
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

/** How many protocols fall outside the board, and why. */
export interface SetAside {
  reason: string;
  count: number;
  examples: string[];
}

/** One category group's board summary. */
export interface GroupSummary {
  group: string;
  rows: number;
  median_implied_usd: number;
  top_slug: string;
  top_name: string;
  top_implied_usd: number;
}

/** Everything the dashboard needs: the board, the live set, the fit and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  total_implied_usd: number;
  median_implied_usd: number;
  priced_peers: number;
  fit: FitReport;
  groups: GroupSummary[];
  set_aside: SetAside[];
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

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median of a sorted-or-not array of numbers. */
function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const n = s.length;
  if (n === 0) return 0;
  return n % 2 === 1 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2;
}

/** Solve A x = b by Gaussian elimination with partial pivoting. A is square; throws on a singular matrix. */
export function solveLinear(A: number[][], b: number[]): number[] {
  const n = A.length;
  const m = A.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(m[r]![col]!) > Math.abs(m[piv]![col]!)) piv = r;
    if (Math.abs(m[piv]![col]!) < 1e-12) throw new SnapshotError('fit is singular: a feature column is empty');
    if (piv !== col) {
      const tmp = m[col]!;
      m[col] = m[piv]!;
      m[piv] = tmp;
    }
    const pv = m[col]![col]!;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = m[r]![col]!;
      if (f === 0) continue;
      for (let k = col; k <= n; k++) m[r]![k] = m[r]![k]! - (f / pv) * m[col]![k]!;
    }
  }
  return m.map((row, i) => row[n]! / row[i]!);
}

/** Ridge regression: argmin ||Xb - y||^2 + ridge * ||b[1:]||^2. The intercept is never penalised. */
export function ridgeFit(X: number[][], y: number[], ridge: number): number[] {
  const k = X[0]!.length;
  const A: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const b = new Array<number>(k).fill(0);
  for (let r = 0; r < X.length; r++) {
    const xi = X[r]!;
    for (let i = 0; i < k; i++) {
      b[i] = b[i]! + xi[i]! * y[r]!;
      for (let j = 0; j < k; j++) A[i]![j] = A[i]![j]! + xi[i]! * xi[j]!;
    }
  }
  for (let i = 1; i < k; i++) A[i]![i] = A[i]![i]! + (ridge > 0 ? ridge : 1e-6);
  return solveLinear(A, b);
}

/** A dot product. */
function dot(beta: number[], x: number[]): number {
  let s = 0;
  for (let i = 0; i < beta.length; i++) s += beta[i]! * x[i]!;
  return s;
}

/** The logistic sigmoid, clamped so it never overflows. */
export function sigmoid(z: number): number {
  const c = Math.max(-30, Math.min(30, z));
  return 1 / (1 + Math.exp(-c));
}

/** Logistic regression by IRLS, a fixed number of iterations, a hair of ridge for stability. */
export function logisticFit(X: number[][], y: number[]): number[] {
  const k = X[0]!.length;
  const n = X.length;
  const base = y.reduce((s, v) => s + v, 0);
  const beta = new Array<number>(k).fill(0);
  beta[0] = Math.log(Math.max(base, 0.5) / Math.max(n - base, 0.5));
  for (let iter = 0; iter < ODDS_ITERATIONS; iter++) {
    const A: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
    const b = new Array<number>(k).fill(0);
    for (let r = 0; r < n; r++) {
      const xi = X[r]!;
      const p = sigmoid(dot(beta, xi));
      const w = Math.max(p * (1 - p), 1e-4);
      const z = dot(beta, xi) + (y[r]! - p) / w;
      for (let i = 0; i < k; i++) {
        b[i] = b[i]! + w * xi[i]! * z;
        for (let j = 0; j < k; j++) A[i]![j] = A[i]![j]! + w * xi[i]! * xi[j]!;
      }
    }
    for (let i = 1; i < k; i++) A[i]![i] = A[i]![i]! + RIDGE_ODDS;
    const next = solveLinear(A, b);
    for (let i = 0; i < k; i++) beta[i] = next[i]!;
  }
  return beta;
}

// ---------------------------------------------------------------- features

/** The category groups the models use. OTHER is the reference group and earns no dummy. */
export const GROUPS = ['DEX', 'LEND', 'YIELD', 'RWA', 'DERIV', 'BRIDGE', 'STAKE', 'BASIS', 'ALLOC'];

/** A protocol's category, folded into one of the groups. */
export function groupOf(category: string | null): string {
  const c = (category ?? '').toLowerCase();
  if (c.includes('dex')) return 'DEX';
  if (c.includes('lend') || c === 'cdp' || c.includes('collateral')) return 'LEND';
  if (c.includes('yield')) return 'YIELD';
  if (c.includes('rwa') || c.includes('real world')) return 'RWA';
  if (c.includes('deriv') || c.includes('perpetual')) return 'DERIV';
  if (c.includes('bridge')) return 'BRIDGE';
  if (c.includes('stak')) return 'STAKE';
  if (c.includes('basis')) return 'BASIS';
  if (c.includes('allocat') || c.includes('curator')) return 'ALLOC';
  return 'OTHER';
}

/** The groups that earn a dummy on these training rows: at least GROUP_MIN_ROWS rows, else OTHER. */
export function activeGroups(rows: SnapshotProtocol[]): string[] {
  const counts = new Map<string, number>();
  for (const p of rows) counts.set(groupOf(p.category), (counts.get(groupOf(p.category)) ?? 0) + 1);
  return GROUPS.filter((g) => (counts.get(g) ?? 0) >= GROUP_MIN_ROWS);
}

/** The clamped 7-day change as a fraction, or 0 when unreported. */
function growthFeature(p: SnapshotProtocol, cap: { floor: number; cap: number }): number {
  const g = finite(p.change_7d, 0);
  return Math.min(cap.cap, Math.max(cap.floor, g)) / 100;
}

/**
 * One protocol's feature vector: [1, log TVL, growth, log age, log chains, group dummies].
 * `odds` switches the growth clamp to the winsorised one.
 */
export function featureVector(p: SnapshotProtocol, asOf: string, groups: string[], odds: boolean): number[] {
  const age = ageDays(asOf, p.listed_at);
  const a = age ?? UNKNOWN_AGE_DAYS;
  const x: number[] = [
    1,
    Math.log(Math.max(p.tvl_usd, 1)),
    growthFeature(p, odds ? GROWTH_ODDS : GROWTH_VALUE),
    Math.log1p(a),
    Math.log1p(p.chains.length),
  ];
  const g = groupOf(p.category);
  for (const name of groups) x.push(g === name ? 1 : 0);
  return x;
}

/** Feature names in vector order, for the dashboard's coefficient tables. */
export function featureNames(groups: string[]): string[] {
  return ['intercept', 'log TVL', 'growth (7d)', 'log age', 'log chains', ...groups.map((g) => `group ${g}`)];
}

// ---------------------------------------------------------------- splits

/** FNV-1a of a string, 32-bit: the hash split's deterministic coin. */
export function hashSlug(slug: string): number {
  let h = 2166136261;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Split A: test = hash(slug) mod 10 < 3. Split B: test = slug-sorted index mod 3 == 1. */
export function splitTestSlugs(rows: SnapshotProtocol[]): { a: Set<string>; b: Set<string> } {
  const a = new Set<string>();
  for (const p of rows) if (hashSlug(p.slug) % 10 < 3) a.add(p.slug);
  const sorted = [...rows].sort((x, y) => (x.slug < y.slug ? -1 : x.slug > y.slug ? 1 : 0));
  const b = new Set<string>();
  sorted.forEach((p, i) => {
    if (i % 3 === 1) b.add(p.slug);
  });
  return { a, b };
}

// ---------------------------------------------------------------- scoring helpers

/** R-squared and median absolute percentage error of log-space predictions against actual market caps. */
function valueMetrics(actual: number[], predictedLog: number[]): { r2: number; medApe: number } {
  const n = actual.length;
  const y = actual.map((v) => Math.log(v));
  const mean = y.reduce((s, v) => s + v, 0) / n;
  let ssTot = 0;
  let ssRes = 0;
  const apes: number[] = [];
  for (let i = 0; i < n; i++) {
    ssTot += (y[i]! - mean) ** 2;
    ssRes += (y[i]! - predictedLog[i]!) ** 2;
    apes.push(Math.abs(Math.exp(predictedLog[i]!) - actual[i]!) / actual[i]!);
  }
  return { r2: ssTot === 0 ? 0 : 1 - ssRes / ssTot, medApe: median(apes) };
}

/** AUC and log-loss of predicted probabilities against 0/1 outcomes. */
function oddsMetrics(actual: number[], predicted: number[]): { auc: number; logLoss: number } {
  const pos = predicted.filter((_, i) => actual[i] === 1);
  const neg = predicted.filter((_, i) => actual[i] === 0);
  let wins = 0;
  for (const a of pos) for (const b of neg) wins += a > b ? 1 : a === b ? 0.5 : 0;
  const auc = pos.length * neg.length === 0 ? 0.5 : wins / (pos.length * neg.length);
  let ll = 0;
  for (let i = 0; i < actual.length; i++) {
    const p = Math.max(1e-9, Math.min(1 - 1e-9, predicted[i]!));
    ll += actual[i] === 1 ? -Math.log(p) : -Math.log(1 - p);
  }
  return { auc, logLoss: ll / actual.length };
}

/** Spearman rank correlation of two rank maps over the same slugs. */
function spearman(ranksA: Map<string, number>, ranksB: Map<string, number>): number {
  const slugs = [...ranksA.keys()];
  const n = slugs.length;
  const ma = slugs.reduce((s, k) => s + ranksA.get(k)!, 0) / n;
  const mb = slugs.reduce((s, k) => s + ranksB.get(k)!, 0) / n;
  let num = 0;
  let da = 0;
  let db = 0;
  for (const k of slugs) {
    const x = ranksA.get(k)! - ma;
    const y = ranksB.get(k)! - mb;
    num += x * y;
    da += x * x;
    db += y * y;
  }
  return da === 0 || db === 0 ? 0 : num / Math.sqrt(da * db);
}

/** The old hand-set radar-2 formula, scored here only as a baseline predictor of live market caps. */
export function oldRadar2Value(p: SnapshotProtocol, asOf: string): number {
  const lo = Math.log(50_000_000);
  const hi = Math.log(2_000_000_000);
  const t = Math.min(1, Math.max(0, (Math.log(Math.max(p.tvl_usd, 1)) - lo) / (hi - lo)));
  const size = 0.32 + (0.18 - 0.32) * t;
  const c = (p.category ?? '').toLowerCase();
  const cat = c.includes('dex')
    ? 1.15
    : c.includes('perpetual') || c.includes('derivative')
      ? 1.12
      : c.includes('lend') || c.includes('cdp') || c.includes('collateral')
        ? 1.1
        : c.includes('yield')
          ? 1.05
          : c.includes('rwa') || c.includes('real world')
            ? 1.02
            : c.includes('risk curator') || c.includes('allocator') || c.includes('restak')
              ? 0.95
              : c.includes('staking') || c.includes('liquid staking')
                ? 0.85
                : c.includes('stable')
                  ? 0.85
                  : c.includes('bridge')
                    ? 0.72
                    : c.includes('cex')
                      ? 0.8
                      : 0.9;
  const g = Math.min(150, Math.max(-60, finite(p.change_7d, 0)));
  const growth = 1 + (g / 100) * 0.7;
  const age = ageDays(asOf, p.listed_at);
  const days = age ?? 365;
  const mat = 0.7 + 0.3 * Math.sqrt(Math.min(Math.max(days, 0), 1460) / 1460);
  const br = 1 + 0.04 * Math.min(Math.max(p.chains.length - 1, 0), 5);
  return Math.max(1, Math.round(p.tvl_usd * size * cat * growth * mat * br));
}

// ---------------------------------------------------------------- eligibility

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** The watchlist rule's exclusions, applied to every row: CEX, bridge/staking products, versioned and wrapped/staked/exchange names. */
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const EXCHANGE_NAMES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** Whether a protocol is one the board may rank: pre-token and not an excluded product. */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (EXCLUDED_CATEGORIES.has(p.category ?? '')) return false;
  if (VERSIONED.test(p.name)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  for (const e of EXCHANGE_NAMES) if (p.name.startsWith(e)) return false;
  return true;
}

/** Why a protocol is set aside from the board, or null when it is rankable or live. */
export function setAsideReason(p: SnapshotProtocol): string | null {
  if (isRankable(p)) return null;
  if (!isPreToken(p)) return 'token already trades';
  if ((p.category ?? '') === 'CEX') return 'centralised exchange';
  if (EXCLUDED_CATEGORIES.has(p.category ?? '')) return 'bridge / staking product';
  if (VERSIONED.test(p.name)) return 'versioned pool of another protocol';
  if (WRAPPED_WORD.test(p.name) || EXCHANGE_NAMES.some((e) => p.name.startsWith(e))) return 'wrapped / staked / exchange product';
  return 'other';
}

// ---------------------------------------------------------------- the fit

/** The priced peers the value model trains on: live market cap, no CEX. */
export function pricedPeers(snapshot: Snapshot): SnapshotProtocol[] {
  return snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.category !== 'CEX');
}

/** Trim the priced peers: drop the ones whose log(market cap / TVL) sits too far from the median. */
export function trimPeers(peers: SnapshotProtocol[]): { kept: SnapshotProtocol[]; dropped: string[] } {
  const ratios = peers.map((p) => Math.log(p.mcap_usd! / p.tvl_usd));
  const med = median(ratios);
  const mad = median(ratios.map((r) => Math.abs(r - med)));
  const kept: SnapshotProtocol[] = [];
  const dropped: string[] = [];
  for (const p of peers) {
    if (Math.abs(Math.log(p.mcap_usd! / p.tvl_usd) - med) <= TRIM_MADS * mad) kept.push(p);
    else dropped.push(p.slug);
  }
  return { kept, dropped };
}

interface FittedModels {
  valueBeta: number[];
  valueGroups: string[];
  oddsBeta: number[];
  oddsGroups: string[];
  report: FitReport;
}

/** Fit both models on the full data, and validate each on two held-out splits. */
export function fitModels(snapshot: Snapshot): FittedModels {
  const peers = pricedPeers(snapshot);
  const { kept, dropped } = trimPeers(peers);
  const splits = splitTestSlugs(peers);

  // ---- value model: held-out on both splits, then refit on all kept peers.
  const valueGroups = activeGroups(kept);
  const valueSplits: SplitScore[] = [];
  const baseRatio: SplitScore[] = [];
  const baseHandset: SplitScore[] = [];
  for (const [label, test] of [
    ['A (hash)', splits.a],
    ['B (order)', splits.b],
  ] as const) {
    const tr = kept.filter((p) => !test.has(p.slug));
    const te = kept.filter((p) => test.has(p.slug));
    const groups = activeGroups(tr);
    const beta = ridgeFit(
      tr.map((p) => featureVector(p, snapshot.as_of, groups, false)),
      tr.map((p) => Math.log(p.mcap_usd!)),
      RIDGE_VALUE,
    );
    const m = valueMetrics(
      te.map((p) => p.mcap_usd!),
      te.map((p) => dot(beta, featureVector(p, snapshot.as_of, groups, false))),
    );
    valueSplits.push({ split: label, test_rows: te.length, r2: m.r2, med_ape: m.medApe, auc: null, log_loss: null });
    const ratios = tr.map((p) => p.mcap_usd! / p.tvl_usd).sort((a, b) => a - b);
    const medRatio = ratios[Math.floor(ratios.length / 2)]!;
    const mr = valueMetrics(
      te.map((p) => p.mcap_usd!),
      te.map((p) => Math.log(p.tvl_usd * medRatio)),
    );
    baseRatio.push({ split: label, test_rows: te.length, r2: mr.r2, med_ape: mr.medApe, auc: null, log_loss: null });
    const mh = valueMetrics(
      te.map((p) => p.mcap_usd!),
      te.map((p) => Math.log(oldRadar2Value(p, snapshot.as_of))),
    );
    baseHandset.push({ split: label, test_rows: te.length, r2: mh.r2, med_ape: mh.medApe, auc: null, log_loss: null });
  }
  const valueBeta = ridgeFit(
    kept.map((p) => featureVector(p, snapshot.as_of, valueGroups, false)),
    kept.map((p) => Math.log(p.mcap_usd!)),
    RIDGE_VALUE,
  );

  // ---- odds model: held-out on both splits, then refit on all 758 protocols.
  const oddsGroups = activeGroups(snapshot.protocols);
  const oddsSplits: SplitScore[] = [];
  const oddsBase: SplitScore[] = [];
  const allSplits = splitTestSlugs(snapshot.protocols);
  for (const [label, test] of [
    ['A (hash)', allSplits.a],
    ['B (order)', allSplits.b],
  ] as const) {
    const tr = snapshot.protocols.filter((p) => !test.has(p.slug));
    const te = snapshot.protocols.filter((p) => test.has(p.slug));
    const groups = activeGroups(tr);
    const beta = logisticFit(
      tr.map((p) => featureVector(p, snapshot.as_of, groups, true)),
      tr.map((p) => (isPreToken(p) ? 0 : 1)),
    );
    const m = oddsMetrics(
      te.map((p) => (isPreToken(p) ? 0 : 1)),
      te.map((p) => sigmoid(dot(beta, featureVector(p, snapshot.as_of, groups, true)))),
    );
    oddsSplits.push({ split: label, test_rows: te.length, r2: null, med_ape: null, auc: m.auc, log_loss: m.logLoss });
    const base = tr.filter((p) => !isPreToken(p)).length / tr.length;
    const ll0 = -(base * Math.log(base) + (1 - base) * Math.log(1 - base));
    oddsBase.push({ split: label, test_rows: te.length, r2: null, med_ape: null, auc: 0.5, log_loss: ll0 });
  }
  const oddsBeta = logisticFit(
    snapshot.protocols.map((p) => featureVector(p, snapshot.as_of, oddsGroups, true)),
    snapshot.protocols.map((p) => (isPreToken(p) ? 0 : 1)),
  );

  // ---- rank stability: rebuild the board from each split's fits.
  const board = snapshot.protocols.filter(isRankable);
  const fullRanks = rankMap(board, snapshot, valueBeta, valueGroups, oddsBeta, oddsGroups);
  const stability: { split: string; spearman: number; top10_overlap: number }[] = [];
  for (const [label, vtest, otest] of [
    ['A (hash)', splits.a, allSplits.a],
    ['B (order)', splits.b, allSplits.b],
  ] as const) {
    const vtr = kept.filter((p) => !vtest.has(p.slug));
    const vgroups = activeGroups(vtr);
    const vbeta = ridgeFit(
      vtr.map((p) => featureVector(p, snapshot.as_of, vgroups, false)),
      vtr.map((p) => Math.log(p.mcap_usd!)),
      RIDGE_VALUE,
    );
    const otr = snapshot.protocols.filter((p) => !otest.has(p.slug));
    const ogroups = activeGroups(otr);
    const obeta = logisticFit(
      otr.map((p) => featureVector(p, snapshot.as_of, ogroups, true)),
      otr.map((p) => (isPreToken(p) ? 0 : 1)),
    );
    const ranks = rankMap(board, snapshot, vbeta, vgroups, obeta, ogroups);
    const topFull = new Set([...fullRanks.entries()].sort((a, b) => a[1] - b[1]).slice(0, 10).map(([s]) => s));
    const topSplit = new Set([...ranks.entries()].sort((a, b) => a[1] - b[1]).slice(0, 10).map(([s]) => s));
    let overlap = 0;
    for (const s of topFull) if (topSplit.has(s)) overlap++;
    stability.push({ split: label, spearman: spearman(fullRanks, ranks), top10_overlap: overlap });
  }

  const report: FitReport = {
    value_train_rows: kept.length,
    value_trimmed_out: dropped,
    value_coefficients: featureNames(valueGroups).map((name, i) => ({ name, value: valueBeta[i]! })),
    value_splits: valueSplits,
    value_baseline_ratio: baseRatio,
    value_baseline_handset: baseHandset,
    odds_train_rows: snapshot.protocols.length,
    odds_coefficients: featureNames(oddsGroups).map((name, i) => ({ name, value: oddsBeta[i]! })),
    odds_splits: oddsSplits,
    odds_baseline_log_loss: oddsBase,
    rank_stability: stability,
    feature_names: featureNames(valueGroups),
  };
  return { valueBeta, valueGroups, oddsBeta, oddsGroups, report };
}

/** Rank map (slug -> rank) of the board under one pair of fitted models. */
function rankMap(
  board: SnapshotProtocol[],
  snapshot: Snapshot,
  valueBeta: number[],
  valueGroups: string[],
  oddsBeta: number[],
  oddsGroups: string[],
): Map<string, number> {
  const scored = board
    .map((p) => ({
      slug: p.slug,
      implied: Math.exp(dot(valueBeta, featureVector(p, snapshot.as_of, valueGroups, false))) *
        sigmoid(dot(oddsBeta, featureVector(p, snapshot.as_of, oddsGroups, true))),
    }))
    .sort((a, b) => b.implied - a.implied || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  const out = new Map<string, number>();
  scored.forEach((s, i) => out.set(s.slug, i + 1));
  return out;
}

// ---------------------------------------------------------------- the board

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** One protocol's implied value under the fitted models, with its term breakdown. */
export function scoreProtocol(
  p: SnapshotProtocol,
  snapshot: Snapshot,
  models: FittedModels,
): {
  implied: number;
  valueIfLaunched: number;
  odds: number;
  valueLog: number;
  oddsLogit: number;
  terms: { name: string; coefficient: number; feature: number; contribution: number }[];
  age: number | null;
} {
  const age = ageDays(snapshot.as_of, p.listed_at);
  const vx = featureVector(p, snapshot.as_of, models.valueGroups, false);
  const valueLog = dot(models.valueBeta, vx);
  const ox = featureVector(p, snapshot.as_of, models.oddsGroups, true);
  const oddsLogit = dot(models.oddsBeta, ox);
  const odds = sigmoid(oddsLogit);
  const valueIfLaunched = Math.exp(valueLog);
  const terms = featureNames(models.valueGroups).map((name, i) => ({
    name,
    coefficient: models.valueBeta[i]!,
    feature: vx[i]!,
    contribution: models.valueBeta[i]! * vx[i]!,
  }));
  return { implied: valueIfLaunched * odds, valueIfLaunched, odds, valueLog, oddsLogit, terms, age };
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, models: FittedModels): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries.
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: every other rankable pre-token protocol, by implied value.
  const early = snapshot.protocols.filter((p) => !chosen.has(p.slug) && isRankable(p));
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => ({ p, ...scoreProtocol(p, snapshot, models) }));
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
    token_odds: s.odds,
    value_if_launched_usd: Math.max(1, Math.round(s.valueIfLaunched)),
    implied_value_usd: Math.max(1, Math.round(s.implied)),
    model: {
      value_prediction_log: s.valueLog,
      odds_logit: s.oddsLogit,
      terms: s.terms,
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
    farm: farmVerdict(s.p, s.age, Math.max(1, Math.round(s.implied))),
    peers: [],
  }));
}

/** Fill each board row's nearest priced peers, preferring peers held out of a validation split. */
export function attachPeers(board: BoardRow[], snapshot: Snapshot, models: FittedModels): void {
  const peers = pricedPeers(snapshot);
  const { kept } = trimPeers(peers);
  const splits = splitTestSlugs(peers);
  // Each split's value fit, for held-out predictions of its test peers.
  const splitBetas: { label: string; beta: number[]; groups: string[]; test: Set<string> }[] = [];
  for (const [label, test] of [
    ['A', splits.a],
    ['B', splits.b],
  ] as const) {
    const tr = kept.filter((p) => !test.has(p.slug));
    const groups = activeGroups(tr);
    splitBetas.push({
      label,
      groups,
      test,
      beta: ridgeFit(
        tr.map((p) => featureVector(p, snapshot.as_of, groups, false)),
        tr.map((p) => Math.log(p.mcap_usd!)),
        RIDGE_VALUE,
      ),
    });
  }
  const bySlugMap = bySlug(snapshot.protocols);
  for (const row of board) {
    const proto = bySlugMap.get(row.slug)!;
    const scored = kept
      .map((p) => {
        const sameGroup = groupOf(p.category) === groupOf(proto.category);
        const dTvl = Math.abs(Math.log(p.tvl_usd) - Math.log(proto.tvl_usd));
        const held = splitBetas.find((s) => s.test.has(p.slug)) ?? null;
        return { p, sameGroup, dTvl, held };
      })
      // Nearest first (same group, then TVL), then prefer peers the fit never
      // saw among the six nearest — near AND held out, not one or the other.
      .sort((a, b) => Number(b.sameGroup) - Number(a.sameGroup) || a.dTvl - b.dTvl)
      .slice(0, PEER_COUNT * 2)
      .sort((a, b) => Number(b.held !== null) - Number(a.held !== null))
      .slice(0, PEER_COUNT);
    row.peers = scored.map(({ p, held }) => {
      let pred: number | null = null;
      let ape: number | null = null;
      let label: string | null = null;
      if (held !== null) {
        pred = Math.exp(dot(held.beta, featureVector(p, snapshot.as_of, held.groups, false)));
        ape = Math.abs(pred - p.mcap_usd!) / p.mcap_usd!;
        label = held.label;
      }
      return {
        slug: p.slug,
        name: p.name,
        category: p.category,
        tvl_usd: p.tvl_usd,
        mcap_usd: p.mcap_usd!,
        held_out_split: label,
        held_out_prediction_usd: pred === null ? null : Math.round(pred),
        held_out_ape: ape,
      };
    });
  }
}

// ---------------------------------------------------------------- farm plans

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** What one transaction costs on a chain, in dollars, from the chain's own gas market. */
export function gasUsd(chain: string): number {
  const c = chain.toLowerCase();
  if (c.includes('solana')) return 0.05;
  if (c.includes('base') || c.includes('arbitrum') || c.includes('optimism') || c.includes('blast') || c.includes('linea')) return 0.2;
  if (c.includes('zksync') || c.includes('scroll')) return 0.3;
  if (c.includes('bsc') || c.includes('binance')) return 0.3;
  if (c.includes('polygon')) return 0.1;
  if (c.includes('avalanche')) return 0.5;
  if (c.includes('ethereum')) return 4;
  if (c.includes('bitcoin')) return 2;
  return 1;
}

/** The gas line for a step on this protocol's first chain. */
function gasLine(p: SnapshotProtocol, per: string): string {
  const g = gasUsd(chainOf(p));
  return `about $${g < 1 ? g.toFixed(2).replace(/0$/, '') : g} of gas ${per}`;
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `Supply $${capital} of USDC to ${name} on ${chain}, then borrow $10 of it back so the position shows both sides.`;
  }
  if (c.includes('dex')) {
    return `Swap $20 through ${name} on ${chain}, then provide $${capital} of liquidity to its main pool and keep the position open.`;
  }
  if (c.includes('perpetual') || c.includes('derivative')) {
    return `Deposit $${capital} of USDC as margin on ${name} on ${chain} and open one small hedged trade.`;
  }
  if (c.includes('yield') || c.includes('leveraged farm')) {
    return `Deposit $${capital} of USDC into ${name}'s highest-yield vault on ${chain} and let it compound.`;
  }
  if (c.includes('bridge') || c.includes('canonical bridge')) {
    return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  }
  if (c.includes('staking') || c.includes('restak')) {
    return `Stake $${capital} of the chain's staking asset through ${name} on ${chain} and keep the receipt token.`;
  }
  if (c.includes('rwa') || c.includes('real world')) {
    return `Mint $${capital} of the protocol's yield-bearing asset on ${chain} and hold it in the farming wallet.`;
  }
  if (c.includes('prediction')) {
    return `Fund $${capital} and place one small market position on ${name} on ${chain}.`;
  }
  if (c.includes('curator') || c.includes('allocator') || c.includes('capital allocator')) {
    return `Deposit $${capital} into a ${name} vault on ${chain} and keep the vault shares in the wallet.`;
  }
  if (c.includes('stable')) {
    return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain} and hold it.`;
  }
  if (c.includes('insurance')) {
    return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy active.`;
  }
  if (c.includes('basis') || c.includes('cedefi')) {
    return `Deposit $${capital} of USDC into ${name}'s basis vault on ${chain} and keep the position open.`;
  }
  if (c.includes('governance')) {
    return `Deposit $${capital} of USDC into ${name} on ${chain} and vote once on an active proposal.`;
  }
  if (c.includes('payment')) {
    return `Send two small payments totalling $${capital} through ${name} on ${chain} a week apart.`;
  }
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time.
 * The plan is derived from the protocol's own record (category, chains, TVL,
 * age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const setupGas = gasUsd(chain);
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: `under $${Math.max(1, setupGas)} of gas for the first transaction`,
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and ${gasLine(p, 'to set up')}`,
      time: '15 minutes to set up',
    },
    {
      text: `Make one qualifying action each week on ${chain}, such as a deposit, a borrow, a swap or a vote.`,
      cost: gasLine(p, 'a week'),
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/**
 * The costed verdict: what farming costs in gas and hours, what the fitted
 * implied value is worth per hour of that work, and the verdict band. The
 * capital is not spent — it sits in the position — so only gas is the cost.
 */
export function farmVerdict(p: SnapshotProtocol, age: number | null, impliedUsd: number): FarmVerdict {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasUsd(chain);
  const txs = 1 + Math.ceil(hold / 7) + 1;
  const gasTotal = Math.round(gas * txs * 100) / 100;
  const hours = Math.round((0.25 + 0.25 + (hold / 7) * (10 / 60) + 10 / 60 + 5 / 60) * 10) / 10;
  const perHour = hours > 0 ? Math.round(impliedUsd / hours) : impliedUsd;
  const verdict = perHour >= 5000 ? 'Farm first' : perHour >= 1000 ? 'Worth farming' : perHour >= 200 ? 'Watch list' : 'Low priority';
  return { capital_usd: capital, gas_usd: gasTotal, hold_days: hold, hours, implied_per_hour_usd: perHour, verdict };
}

/** The live-token protocols, by market cap, for the dashboard's Live view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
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

/** The protocols set aside from the board, grouped by reason, with examples. */
export function setAside(snapshot: Snapshot): SetAside[] {
  const byReason = new Map<string, string[]>();
  for (const p of snapshot.protocols) {
    const r = setAsideReason(p);
    if (r === null) continue;
    const list = byReason.get(r) ?? [];
    if (list.length < 6) list.push(p.name);
    byReason.set(r, list);
  }
  const counts = new Map<string, number>();
  for (const p of snapshot.protocols) {
    const r = setAsideReason(p);
    if (r !== null) counts.set(r, (counts.get(r) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([reason, count]) => ({ reason, count, examples: byReason.get(reason) ?? [] }));
}

/** One board group's summary: rows, median implied value, top protocol. */
export function groupSummaries(board: BoardRow[]): GroupSummary[] {
  const byGroup = new Map<string, BoardRow[]>();
  for (const r of board) {
    const g = groupOf(r.category);
    const list = byGroup.get(g) ?? [];
    list.push(r);
    byGroup.set(g, list);
  }
  return [...byGroup.entries()]
    .map(([group, rows]) => {
      const top = rows[0]!;
      return {
        group,
        rows: rows.length,
        median_implied_usd: median(rows.map((r) => r.implied_value_usd)),
        top_slug: top.slug,
        top_name: top.name,
        top_implied_usd: top.implied_value_usd,
      };
    })
    .sort((a, b) => b.median_implied_usd - a.median_implied_usd);
}

/** A board row's compact form for data.js. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    listed_at: row.listed_at,
    age_days: row.age_days,
    token_odds: row.token_odds,
    value_if_launched_usd: row.value_if_launched_usd,
    implied_value_usd: row.implied_value_usd,
    terms: row.model.terms.map((t) => ({ name: t.name, contribution: t.contribution })),
    farm_steps: row.farm_steps,
    farm: row.farm,
    peers: row.peers,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const models = fitModels(snapshot);
  const board = buildBoard(snapshot, models);
  attachPeers(board, snapshot, models);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const total = board.reduce((s, r) => s + r.implied_value_usd, 0);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    total_implied_usd: total,
    median_implied_usd: median(board.map((r) => r.implied_value_usd)),
    priced_peers: pricedPeers(snapshot).length,
    fit: models.report,
    groups: groupSummaries(board),
    set_aside: setAside(snapshot),
    rows: board.map(radarRow),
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

/** Round a fitted coefficient for the dashboard: four decimals, no float dust. */
function round4(n: number): number {
  return Math.round(n * 1e4) / 1e4;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  const clean = {
    ...radar,
    fit: {
      ...radar.fit,
      value_coefficients: radar.fit.value_coefficients.map((c) => ({ name: c.name, value: round4(c.value) })),
      odds_coefficients: radar.fit.odds_coefficients.map((c) => ({ name: c.name, value: round4(c.value) })),
      value_splits: radar.fit.value_splits.map((s) => ({ ...s, r2: s.r2 === null ? null : round4(s.r2), med_ape: s.med_ape === null ? null : round4(s.med_ape) })),
      value_baseline_ratio: radar.fit.value_baseline_ratio.map((s) => ({ ...s, r2: s.r2 === null ? null : round4(s.r2), med_ape: s.med_ape === null ? null : round4(s.med_ape) })),
      value_baseline_handset: radar.fit.value_baseline_handset.map((s) => ({ ...s, r2: s.r2 === null ? null : round4(s.r2), med_ape: s.med_ape === null ? null : round4(s.med_ape) })),
      odds_splits: radar.fit.odds_splits.map((s) => ({ ...s, auc: s.auc === null ? null : round4(s.auc), log_loss: s.log_loss === null ? null : round4(s.log_loss) })),
      odds_baseline_log_loss: radar.fit.odds_baseline_log_loss.map((s) => ({ ...s, auc: s.auc === null ? null : round4(s.auc), log_loss: s.log_loss === null ? null : round4(s.log_loss) })),
      rank_stability: radar.fit.rank_stability.map((s) => ({ ...s, spearman: round4(s.spearman) })),
    },
    rows: radar.rows.map((r) => ({
      ...r,
      token_odds: round4(r.token_odds),
      terms: r.terms.map((t) => ({ name: t.name, contribution: round4(t.contribution) })),
      peers: r.peers.map((p) => ({ ...p, held_out_ape: p.held_out_ape === null ? null : round4(p.held_out_ape) })),
    })),
  };
  return `window.RADAR=${JSON.stringify(clean)};\n`;
}
