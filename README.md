# tiny-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Heino-24/tiny-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Heino-24/tiny-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar v7 — 198 pre-token protocols ranked by fitted size x bounded growth x maturity. No launch prediction: the bounty does not predict whether or when a token is issued, so the model follows only TVL, 7-day growth, and age with no token, fitted from the snapshot's own 87 tokenized comps. Growth is compressed with a bounded tanh factor so one-week spikes do not extrapolate linearly. The static dashboard separates 416 live-token protocols, accounts for all 758 in a ledger, and is sortable/filterable by search, category, verdict, chain, watchlist and data-quality flags. Every row carries an implied-value range, an evidence grade from snapshot completeness, a six-step category-specific farm plan with chain-aware gas, transaction count, risk check, break-even share, plan totals, and a verdict using that plan's own gas-plus-time cost. Screenshots: board, detail, filtered FARM view, and model.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=tronx-z&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
