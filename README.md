# tiny-token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Heino-24/tiny-token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Heino-24/tiny-token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar vrx27 — 198 pre-token protocols ranked by a curved fitted size curve x bounded growth x log maturity. No launch prediction: the model follows only TVL, 7-day growth, and age with no token, fitted from the snapshot's own 87 tokenized comps. The size curve is a Huber log-log fit with a ridge-shrunk quadratic curvature term, so elasticity can bend with scale; growth is tanh-compressed and maturity is logarithmic in age. Scale, weights and ridge are selected on both fixed-fold and walk-forward validation (selection miss x1.98, walk-forward x1.75). Every row carries an implied-value range, evidence grade, six-step farm plan with chain-aware gas, and a decision net that blends point and range-low net minus execution-risk, evidence and flag penalties; FARM/MARGINAL verdicts must clear both net and decision thresholds. The Action queue is an exact branch-and-bound optimum over FARM+MARGINAL decision net under capital, active-time, gas, category, chain-concentration and high-risk caps — not a greedy fill. The dashboard separates 416 live-token protocols (758 = 198 ranked + 416 live + 144 other, zero overlap), accounts for all 758 in a ledger, and is sortable/filterable with detail, compare, CSV, audit, scenarios, Pareto and watchlist proof.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=tronx-z&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
