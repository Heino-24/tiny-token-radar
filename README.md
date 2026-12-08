# tiny-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Heino-24/tiny-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Heino-24/tiny-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar v4 — 198 pre-token protocols ranked by a fitted size x growth x maturity value. No launch prediction: the bounty does not predict whether or when a token is issued, so the model follows only TVL, 7-day growth, and age with no token, fitted from the snapshot's own 87 tokenized comps. The dashboard is a static page (board, model, live tokens kept apart, ledger for all 758), sortable and filterable by search, category, verdict, chain and watchlist. Every row carries a six-step farm plan with a cost and a time on each step, plan totals (capital tied up, estimated gas, active minutes, hold days), and a verdict from the farming economics. Screenshots: board, detail, filtered FARM view, and model.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=tronx-z&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
