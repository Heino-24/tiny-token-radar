# tiny-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Heino-24/tiny-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Heino-24/tiny-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar v2: 198 pre-token protocols ranked by implied value — fitted size
curve x token odds, both fitted at runtime from the sealed DefiLlama snapshot.

## What it does

`main.ts` (Node 22, standard library only) reads `/input/snapshot.json`,
fits two models from the snapshot itself, and writes the ranked board plus a
static, no-network dashboard:

- **Size curve** — Huber log-log regression of market cap on TVL over the
  protocols that already trade (ratio-filtered comps). Miss 10-fold and
  walk-forward are computed on every run and printed on the dashboard.
- **Token odds** — logistic ridge (l2=1) + one-hot top-8 categories over the
  dated peers in board-eligible categories only (453, 246 with a token — the
  training population is the population the board ranks). Brier 0.188 and AUC
  0.785 10-fold, quintile-calibrated, with the record behind the odds by
  listing year shown in the Model tab. Category statistics train-only.
- **Implied value** = fitted market cap x token odds. Board: the 198
  protocols that pass the watchlist rule without the TVL floor (all 40
  watchlist slugs inside). 7 rows with no `listed_at` use the peer base rate
  and say so.
- **Farm verdicts** — costed economics, not promises: expected drop value
  (implied value x a stated drop share) minus gas by chain minus hands-on
  time at $25/h. FARM / MARGINAL / SKIP. The dashboard's drop-share slider
  re-runs every verdict live.
- **Ledger** — all 758 protocols accounted for: 198 ranked, 560 set aside
  with a reason (416 already have a token, 144 fail the watchlist rule).

## Run it

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json|directory>
```

Writes `board.json`, `data.js`, `dashboard/`, `screenshots/` and
`dossier.json` (via the vendored `vendor/makefun-board.ts`, byte-for-byte the
scorer's copy).

## Honesty notes

- AUC 10-fold is 0.785, inside the 0.78–0.84 band the best dashboards show;
  the calendar walk-forward is weak (AUC 0.537) because the launch hazard
  drifts across cohorts — the Model tab says so and shows the record by year.
- 20 `parentProtocol` products pass the snapshot filter because that field
  is not in the data — disclosed on the dashboard, not hidden.
- Odds are a peer record, not a forecast. No row says a token will launch.

## License

MIT — see LICENSE.
