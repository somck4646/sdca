# Audit fixes and walk-forward results (Dec 2026)

This branch fixes every bug and overstatement found in the Dec 2026 audit (details per fix: `CHANGELOG-AUDIT.md`),
then re-tests every dashboard setting by **walk-forward** on real data: settings are chosen on earlier data and
scored only on the following unseen period. A setting is changed only if the new value beats the current one out of
sample on Sharpe **and** Calmar, by more than a block-bootstrap standard error, in both halves of the test period.

**Result: no setting met that bar, so all RSPS and SDCA settings stay as they are.** What changed is the code
(bugs, live-trading safety) and the honesty of the numbers the dashboard shows.

Data: Binance daily spot history for 719 USDT pairs including 197 delisted (`data` branch, built by
`.github/workflows/history.yml`), checkonchain charts as published 2026-12-03. MTPI at 65/35: recorded TradingView log
2024-03-01 → 2026-07-05, the fixed in-browser MTPI outside it. Per-coin costs, 0% cash yield, fills at the signal close.

## RSPS + MTPI (Balanced profile), out of sample 2024-01-01 → 2026-12-02

Metrics in the owner's priority order. Capture = geometric monthly vs BTC buy-and-hold.

| Run | Up / down capture | Sharpe | Calmar | Days to recover max DD | Ann. return vs vol | Max DD |
|---|---|---|---|---|---|---|
| Current settings, fixed coin lists | 64% / −57% | 1.93 | 5.17 | 110 | 121% vs 47% | −23.4% |
| Current settings, without ZEC | 59% / 9% | 1.21 | 1.86 | — | 47% vs 37% | −25.1% |
| Current settings, point-in-time coin universe* | 66% / 5% | 1.22 | 1.42 | — | 58% vs 46% | −41.1% |
| Walk-forward chosen settings (anchored) | 39% / −58% | 1.68 | 3.90 | 74 | 85% vs 41% | −21.8% |
| BTC buy-and-hold | 100% / 100% | 0.48 | 0.23 | not recovered | 12% vs 47% | −53.0% |

\* Alts and High-Beta lists rebuilt each quarter from the top Binance coins by trailing 90-day volume, delisted coins
included — what a rule could have known at the time. The gap to the fixed lists (~0.7 Sharpe) is hindsight in the
lists. ZEC alone is worth a similar amount.

- 768 setting combinations tested (rebalance days, caps, top-N, exposure ramp start, eligibility rule, risk-off share);
  ~2,800 trials counted in total. Walk-forward picks were unstable (7–11 different picks in 12 quarters).
- Allocating from MTPI 0 instead of 0.10 makes no measurable difference (+0.03 Sharpe, within noise).
- Deflated Sharpe of the current settings: 0.99 with ZEC, 0.92 without (below the 95% bar).
- **Planning expectation: Sharpe ≈ 1.0–1.2 and drawdowns ≈ 40%**, not the 2+ / −23% of the fixed-list backtest.

## SDCA (Bottom Score DCA), 4 bottom episodes 2018 → 2026 (2026 still open)

| Episode | Contribution of current settings (× capital vs cash until hand-over) |
|---|---|
| 2018-19 | ×1.017 |
| 2020 | ×1.156 |
| 2022-23 | ×1.274 |
| 2026 (open) | ×1.121 |

- 192 trials (start zone, window, multipliers, 0.90 switch, 9 vs 8 inputs; live and point-in-time score versions),
  expanding and leave-one-episode-out folds. Nothing passed the rule; **keep all SDCA settings.**
- Start zone 0.80 was chosen in every fold but its gain is within noise and it buys less; re-test when the 2026
  episode closes.
- Dropping the duplicate ISM input raises returns but deepens drawdowns (−18.2% vs −12.6%); keep 9 inputs.
- Evidence is weak by nature: four bottoms, and checkonchain's refit hindsight cannot be removed with today's data.

## Tests

`bash tests/run_everything.sh` runs all suites (MTPI, live/SDCA, PM/Trend, RSPS/lab, review regressions) against
`index.html`; includes a multi-day test that the live Today/Rebalance targets equal the backtest every day.
