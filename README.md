# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/51prass/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/51prass/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar — the pre-token protocol board, rebuilt with a fitted value model. It reads the sealed DefiLlama snapshot, fits a ridge regression for log market cap on the 116 priced peers and a logistic model for token odds on all 758 protocols, tests both held-out twice, and ranks the 198 strict pre-token protocols by implied value = exp(value) × odds. Each protocol gets a costed farm plan, a costed verdict, and its nearest priced peers — including peers the fit never saw, with what the held-out fit predicted for them.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <path-to-snapshot-dir>
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=we-kolim&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
