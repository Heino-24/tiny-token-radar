# Token Radar v2

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Heino-24/tiny-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Heino-24/tiny-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Ranks pre-token DeFi protocols by the value a token launch would
plausibly unlock, so a farmer can tell which protocols are worth a
position and which are not. Built for the make.fun `token-radar-01`
bounty.

## What it does

The entry reads one DefiLlama protocol snapshot and produces a
ranked board of the 198 protocols that have no token yet and pass the
eligibility rules, plus a dashboard payload with the full model
behind the ranking.

- **Size curve.** A robust pseudo-Huber log-log fit of market cap on
  TVL over the 87 protocols that already have a token and a sane
  mcap/TVL ratio. It predicts the market cap a pre-token protocol
  would carry if it launched today.
- **Token odds.** A logistic regression over the 453 dated peers in
  board-eligible categories. Features: age, TVL, 7-day change, chain
  count, a smoothed category token share, age splines, a
  category-relative TVL term, and one-hot flags for the eight most
  common categories. Category statistics are always computed on the
  training slice only.
- **Board.** Implied value = fitted market cap x token odds. Rows are
  sorted by implied value, ties broken by slug. Each row carries a
  verdict — FARM, MARGINAL, or SKIP — from the expected net value of
  farming it, and a six-step farming plan with deposit, hold length,
  and gas sized to the protocol.
- **Ledger.** All 758 protocols are accounted for: ranked, or set
  aside with the reason (already has a token, versioned name,
  excluded category, wrapped/staked product, exchange storefront).

## Results on the snapshot (2026-11-14)

- Size curve: intercept 0.997, slope 0.775, 10-fold miss x2.56,
  walk-forward miss x1.94.
- Token odds: 10-fold Brier 0.188, AUC 0.785; walk-forward
  median-date Brier 0.225, AUC 0.643.
- Board: 6 FARM, 23 MARGINAL, 169 SKIP. The top row is Steakhouse
  Financial at $81.0M implied value.

## How to run

```sh
mkdir -p out
MAKEFUN_OUTPUT_DIR=out node main.ts --input path/to/snapshot.json
```

The input defaults to `/input/snapshot.json` and the output
directory defaults to `/output`. Outputs:

- `board.json` — the ranked board with verdicts and farm plans.
- `data.js` — `window.RADAR = {...}`, the dashboard payload.
- `dashboard/`, `screenshots/` — copied through unchanged.
- `dossier.json` — the scorer dossier for the dashboard.

## Layout

- `main.ts` — entry point: reads the snapshot, writes the outputs.
- `lib/model.ts` — the whole model: fits, board, ledger, payload.
- `lib/folds.ts` — fixed 10-fold indices (numpy `default_rng`,
  seed 20261208) for the odds and size cross-validation.
- `vendor/makefun-board.ts` — the scorer's dossier builder, vendored.
- `dashboard/` — the board UI (`index.html`, `app.js`, `app.css`).

## Determinism

The same snapshot always produces the same board and payload: the
folds are fixed, every fit starts from a fixed point, and no step
reads the clock or the network.
