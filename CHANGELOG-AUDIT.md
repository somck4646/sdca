# Audit fix changelog

## MTPI (branch `fix-mtpi`)

Scope: the MTPI script block of `index.html` (the one holding `const ACTUAL_MTPI_DATA`), plus the MTPI rows of the
health check in the RSPS block. Strategy settings, indicator recipes and their parameters are unchanged.
Tests: `tests/run_mtpi.sh` (plain node, no network). `tests/_load_mtpi.js` loads the block into a stubbed vm;
`MTPI_HTML=<file>` runs a test against another copy of the page. Every behavioural test below fails on the pre-fix
page (checked), except m4_vidya_cap, which is mainly a source-text check.

| ID | What changed | Why | Test |
|---|---|---|---|
| T1/M1 | `STATE.btcWeight` defaults to 0.65 (= `recordedWeight`), so the recorded TradingView log is used and the live MTPI only extends it. The one-time migration that moved a stored 0.65 to 0.90 is removed. It is also undone once (`mtpi_w_v3`): if the migration wrote 0.9, that goes back to 0.65; a weighting set later on the slider is kept. New helpers `mtpiRecordedWeight()` and `mtpiWeightMismatch()`. The Signal Engine label warns "not your TradingView MTPI" when the weight differs. The health-check row "BTC / TOTALES weighting" now FAILs on a mismatch (it was INFO). Fixed the `STATE.btcWeight \|\| 0.65` bug (a weight of 0 showed as 65); same fix for `recordedWeight` and for the `cfg-btc-w` `\|\| 50` bug. | Before this, the recorded log was never used by default, and the 90/10 weighting had been picked on noise. | `t1_weight_default`, `hc_mtpi_rows` |
| M4 linreg | `linreg()` now returns Pine `ta.linreg(src,len,0)`: the fitted value at the current bar. It also takes an optional offset. | The old version returned the fitted value at the oldest bar. | `m4_linreg` |
| M4 TOTALES volume | Binance rows now carry `quoteVolume` (USDT, kline field 7). The basket volume is the sum of the six coins' USD volumes, like CRYPTOCAP:TOTALES volume. CryptoCompare rows: `volume` = coin units, `quoteVolume` = USD. If the TOTALES series has no usable volume (`seriesHasVolume`), Vol-WMA-HMA is set to NaN, dropped from the TOTALES average, and the average is taken over the other 9. `computeAllSignals` returns `totExcluded`. | The basket had `volume:0`, so Vol-WMA-HMA was stuck at -1. | `m4_totales_volume` |
| M4 Sigmoid Z | Adaptive steepness = 5 / max(0.5, ATR(volPeriod) / SMA(ATR(volPeriod), volPeriod)), via the new `sigmoidAdaptiveSteepness()`. | The old ratio divided a number by itself, so steepness was always 5. | `m4_sigmoid_adaptive` |
| M4 Vol-WMA-HMA | The weight is now a rolling `sum(volume,len)/len`, summed per bar, in place of cumulative volume counted from the fetch start. | Outputs used to depend on how much history was downloaded. Now a 500-bar later start changes 0 outputs in the last 300 bars, and 0 of the warm bars (the old code changed some). The composite MTPI is also identical over the last 300 days. | `m4_volwhma_start` |
| M4/M10 VIDYA | Alpha `k*sc` is capped at 1 in both VIDYA variants. | Uncapped, the weights could overshoot and flip sign. | `m4_vidya_cap` |
| M3 | New `mtpiPerfStats()`, one basis for strategy and B&H: every daily return of the equity curve counts (flat days = 0, fees included), 0% risk-free, √365. Sortino's downside deviation is taken over all days. It adds Calmar (CAGR/\|maxDD\|); max-DD recovery days, from trough back to the old peak, or "not recovered, N d" counted from the trough; underwater days; up/down capture vs BTC B&H (geometric mean of calendar-month returns); annualised volatility. CAGR uses (bars−1)/365. Both `runBacktestEngine` and `runBacktestFromActual` return these. The weighting table (`mwEnsureHead`/`mwRow`) shows Ann Vol, Calmar, Max DD recovery, Up and Down capture. The B&H line shows the same metrics and how they are defined. `mwRunSweep` ranks on the corrected Sharpe. | Sharpe/Sortino used only days with signal>0, which dropped exit days and flat days. | `m3_stats` |
| M2 | `runBacktestFromActual` values positions at true daily closes via `mtpiDailyCloses()`: Binance `STATE.btcPrices`, then CoinMetrics `PM_DATA.BTCd`. Live rows fall back to their own Binance close. Recorded rows fall back to the NEXT row's logged snapshot (≈ close of D). The signal of row D counts as known at close D, and the position is held close D → close D+1. `stats.priceSources` counts which source priced each day. | The logged price on row D is partly a 00:00 UTC snapshot (= close of D−1), and the score already reacts to day D's move, so trading at the same-row price used the signal before it existed. | `m2_alignment` |
| M7 | `fetchTOTALESData` sets `STATE.totalesDegraded = {mode:'partial'\|'eth'\|'btc', missing, reason}`, or `null` for the full 6-coin Binance basket. `mtpiDataWarnings()` feeds the Signal Engine label, the live badge (red DEGRADED) and a new health-check row "MTPI inputs (data source, TOTALES proxy, freshness)", which FAILs. The comment notes the survivorship of the fixed basket. | Missing coins and the ETH/BTC fallback used to be silent. | `m7_totales_degraded` |
| M8 | Every source drops the in-progress UTC candle (`mtpiDropInProgress`). Binance does so by default, unless RSPS `confirmedOnly === false`; before, it kept the candle when RSPS was not loaded. New `STATE.mtpiDataSource = {btc, tot, degraded}`; anything that is not Binance daily is flagged in the label and the health check. Blockchain.info now uses `sampled=false` (daily) and is labelled "fake high/low, no volume". Coinpaprika is labelled "volume in USD". Removed the dead CoinCap v2 function, which was never called. The header comment is corrected. | Fallbacks kept the partial bar and faked high/low without any warning. | `m8_sources` |
| M9 | `composeMTPI`/`init`/`extendMtpiOnLoad`/`setBtcStrats` set `STATE.mtpiStale` and `STATE.mtpiLastValidDate` via `mtpiRefreshStale()`. New helper `mtpiLatestDate()`. `mtpiIsStale()` now wraps it. When the live MTPI fails, the log is kept as history only: the status pill shows "STALE — last valid MTPI <date>", the gauge label shows (STALE), the label and health check give the reason (`STATE.mtpiLiveError`), and no rows are made up. | The old code silently fell back to the July-2026 log for today's signal. | `m9_stale` |
| M10 | Fixed the stale 50/50 comment in `composeMTPI`. `computeMTPI` now defaults to 0.65 (was 0.5). Added a note that the "Kalman RSI" is a fixed-gain one-pole filter (an EMA). Rows from `computeMTPI` carry `totSigs`; the TOTALES badge grid shows the real per-indicator states for live rows ("excl" if excluded) and mirrors the composite only for recorded-log rows. | | `m10_small` |
| Health check | The parity row ("Recomputed MTPI matches your recorded log") also reports the mean \|difference\|, because sign agreement alone hides differences in level. The thresholds are unchanged. | | `hc_mtpi_rows` |

### What the owner will notice

- The Signal Engine runs at 65/35 by default and shows the recorded TradingView log, with the live MTPI after it ("hybrid").
  A 0.9 stored by the old migration is reset once. Any other weighting now gives a FAIL in the health check and a
  WARNING in the MTPI label.
- The recorded-log backtest on the MTPI page now uses true daily closes. From 2024-03-01 with 10 bp fees, on CoinMetrics
  closes (my run, `runBacktestFromActual` on the embedded log), it shows **×0.97, CAGR −1.3% vs vol 29.5%, Sharpe 0.10,
  Sortino 0.15, max DD −31.1%, Calmar −0.04, max DD recovered in 38 d, up capture 28%, down capture 32%**. BTC B&H over
  the same days: ×1.02, CAGR 0.7% vs vol 47.4%, Sharpe 0.25, max DD −53.1%, not recovered. Before the fix the page
  showed ×1.18 and Sharpe 1.88 (same-row logged prices, Sharpe on held days only).
- The weighting table has 5 new columns. Every Sharpe/Sortino on the MTPI page is lower than before, because flat days
  and exit days now count.
- The live MTPI values change: linreg, sigmoid steepness, TOTALES volume, Vol-WMA-HMA and VIDYA all now follow Pine more
  closely. The parity row in the health check shows how close the live MTPI now is to the log.
- New red warnings: STALE (live MTPI failed or not computed yet), TOTALES proxy degraded, and non-Binance data source.

### Needs data / not verifiable here

- The Sigmoid Z steepness formula is inferred from variable names and comments; the Pine source is not in the repo. Check
  it against the TradingView script (`sigmoidAdaptiveSteepness`).
- Vol-WMA-HMA: if the Pine script really uses `ta.cum(volume)`, TradingView's own values depend on how much chart history
  it has. The rolling window here is a reproducible stand-in. Check it against the script.
- Basket USD volume vs CRYPTOCAP:TOTALES volume: the levels differ, and only the shape matters for the HMA sign. This
  should be checked on real data.
- The live-vs-log parity after these fixes (sign agreement, mean |diff|) needs real Binance data (no network here). It
  can be run from the health check in the browser.
- The 5 simplified BTC strategies (M4) and the parameter-count / weighting issues (M5, M6) were not changed: they need
  the Pine sources and a walk-forward study.

### For the other agents

- Use `mtpiLatestDate()` and `STATE.mtpiStale` / `STATE.mtpiLastValidDate` rather than treating the last row of
  `STATE.mtpiSignals` / `mtpiRowsSync()` as today's signal. `mtpiDataWarnings()` returns the current MTPI input warnings.


Scope: exposure functions (scoreSleeve/effSleeve/roActive/getMTPILatest), all `hld*` live code, `tradePlanUI`,
SDCA live logic (`sdca*`), and the risk-off branch of `btRun` (only so backtest == live). No setting values changed
(expLo 0.10, roTrendFrac 0.25, expTrigStep 0.25, rebalDays 3, SDCA thresholds and splits all unchanged).
Run all tests: `tests/run_all.sh` (plain node, no dependencies; `tests/lib/load.js` loads this worktree's index.html,
set `WT_HTML=<path>` to run the same tests against another copy, e.g. the pre-fix file, where they fail).

## D1 / S2 / T6 (lab_today C1, sdca H1, mtpi M6) — monotone exposure, no "SELL ALL to cash" at the flip
- What: the risk-off residual (`roActive`) is now active whenever the MTPI-driven RSPS sleeve is 0, i.e. MTPI < 0
  AND the band 0 <= MTPI <= expLo (was MTPI < 0 only). New hand-over floor in `gatedTargets`: once the sleeve is > 0,
  the floor (residual + SDCA coins) stays the target until the RSPS sleeve is worth at least as much (`held: true`),
  then the RSPS targets take over. `hldTargets` keeps the SDCA coins in the target while the sleeve is 0 or the floor
  is held; afterwards they rotate into the RSPS (never sold to cash).
- btRun: same rule (residual kept through the band; floor held while the RSPS sleeve < residual; `rmLast.held` makes
  the early-resize / sleeve-step / setPartial paths do a full re-check instead of scaling residual coins). btRun
  does not model the SDCA, so live == backtest when no SDCA coins are held.
- Why: invested was 7.5% at MTPI −0.05, 0% at +0.05, 6.7% at +0.30 → the system sold the SDCA coins and the
  residual at the exact moment the trend turned up.
- Test: `tests/test_monotone_exposure.js` — sweeps MTPI −1 → +1 in 0.01 steps with fixed prices/RSPS scores and
  asserts target invested is non-decreasing, SDCA coins stay targeted for MTPI <= expLo, no SDCA SELL ALL to cash,
  and btRun keeps the residual through the band. Against the pre-fix file it fails 6 of 10 checks.
- UI change: in the band 0 < MTPI <= 0.10 Today/Your Rebalance now show the residual + SDCA coins instead of 100%
  cash; a "Hand-over in progress" note shows while the floor is held. Backtests that cross the band change slightly.

## S1 + Red Team B — SDCA campaign auto-closes on the first MTPI print > 0
- What: `sdcaCampaignStep` (run inside `sdcaModel`, using the same MTPI row that sizes the RSPS) writes a
  `handover` log row on the first MTPI close > 0 (records the units, which become the "parcel" that rotates into the
  RSPS), zeroes the campaign's units/deployed (`sdcaBook` counts only rows after the last hand-over, by log order),
  clears the 0.90 latch and brake state, and marks the campaign closed. The next MTPI close <= 0 starts a fresh
  campaign (start date reset). A stale MTPI never closes a campaign or sizes a buy. The manual "Start a new
  campaign" button is kept. The parcel is finished when "Mark rebalance done" is pressed after the RSPS took over.
- Test: `tests/test_sdca_campaign.js` (replays −,−,+,+,+,−,−,+ MTPI signs; plus model integration).
- UI change: SDCA page shows "CAMPAIGN CLOSED · HAND-OVER TO THE RSPS"; hand-over rows appear in the buy log.

## H1 / D2, Red Team C, M6 / D4, M5 — live rebalance rules = backtest rules
- H1/D2: early resize compares the MTPI-driven sleeve now with the sleeve at the owner's LAST EXECUTED rebalance
  (stored by the new "Mark rebalance done" button on Your Rebalance and Today: date, sleeve, floor state, residual
  base). Resize factor = min(sleeve now / sleeve then, 1/invested), as btRun. Without a stored rebalance it falls
  back to the model's last scheduled rebalance/flip (labelled estimated). The old "exposure off target → full"
  trigger (not in the backtest) is removed.
- Red Team C: `getMTPILatest()` returns the last MTPI row on or before the price date of the live rankings, so
  sizing, the flip label, the SDCA gate and the eligibility threshold all read the same row.
- M6/D4: a flip stays "TRADE TODAY — flip on D NOT YET ACTIONED" until a rebalance on/after D is marked done.
- M5: while the residual (or the hand-over floor) is the target, a trend flip of a residual coin on the last close
  is shown as a trade for that coin only (target = stored residual base × 25%, or 0), same rule as btRun.
- Test: `tests/test_rebalance_rules.js`.
- UI change: new "Mark rebalance done" button; owner should press it after each executed rebalance.

## H2 / D3 + Red Team A — trade-safety gate
- What: `hldBlockers` blocks all BUY/SELL instructions on Today, Holdings (exit list) and Your Rebalance (and the
  old Trade Plan card) with a big red "DO NOT TRADE" banner when: a universe coin failed to load; a coin's last close
  is older than the latest UTC close; the MTPI's latest date (`mtpiLatestDate()` if present) is older than the price
  date; `STATE.mtpiStale` is true; or a holding has no price. Today shows the MTPI value with its close date.
- The health-check note claiming "the live engine drops it" is corrected: a stale coin is NOT dropped live, it is
  ranked on stale data (a missing coin is dropped); trading is blocked until the feed is current.
- Test: `tests/test_trade_gate.js`.

## S5 / M2 / M3 (sdca H5, M2, M3) — SDCA data integrity
- Buy amount only from the GitHub feed (sdca_data.json or its sdca_data.js copy, `src` = GitHub daily job) or manual
  readings. Relay reads and a PC-task file are shown as "compare only" (per-indicator and composite) and never size
  a buy.
- Plausibility: any indicator's score moving > 0.08 vs the stored previous-day GitHub reading → WARN and HOLD (no
  buy; manual readings override). Raw oscillator outside 0..100 (or rank score outside 0..1) → clipped to a 0–1
  score with a warning instead of rejecting the feed. Missing BTC price cross-check = failure.
- The 0.90 latch only latches on closes present in the GitHub feed history (`S.ghHist`, `S.indHist` are recorded
  only from GitHub feeds); manual/relay values never latch.
- Test: `tests/test_sdca_feed.js`.

## M4 — one capital base, honest reserve, backups
- SDCA capital = Holdings book total (coins + cash); the typed capital is only a fallback while Holdings is empty.
- Reserve shown next to the cash actually held, with a warning when cash < remaining bucket + reserve.
- Export reminder (last export date, warns after 7 days / never); warning when the SDCA log is empty but BTC/ETH/SOL
  are held while the MTPI <= 0.
- Test: `tests/test_sdca_feed.js` (last four checks).
- UI change: the daily SDCA amount now moves with the portfolio value.

## L2 / L3 / L4
- L2: exits under 0.5pp show SELL ALL (no dust) on Your Rebalance, Today and the Trade Plan card.
- L3: manual price overrides expire after 24 h (undated legacy overrides count as expired); stablecoins + USDE,
  PYUSD, USDS, TUSD; live prices carry their fetch time and are labelled with their real age after a failed
  refresh; daily-close fallbacks are dated.
- L4: the old Trade Plan card uses the Your Rebalance targets (`hldTargets`) and the same block gate; a failed run
  hides the previous plan.
- Test: `tests/test_hld_misc.js`.

## Needs data / notes
- The 0.08 day-over-day plausibility limit is a conservative default (not calibrated). Calibrate on the history of
  per-indicator daily changes (history.jsonl only stores the composite; per-indicator history needs the job to
  keep it).
- Live residual uses `res.volScale` (1 while portVolTarget = 0, as in all profiles); btRun's residual does not.
- The trend-flip trade uses the residual base stored at "Mark rebalance done" (exactly btRun's roBase); without a
  stored rebalance it uses today's RSPS allocation.
- The existing 0.90 latch (2026-11-19) is kept; it is cleared at the next hand-over.
- holdComputePrev ("yesterday's targets" display) was not changed (outside this task's region) and does not apply
  the hand-over floor.


Findings: /home/claude/audit/findings_pm_trend.md (F1–F13). Tests: `node tests/<name>.test.js` (plain node, no deps;
`tests/load.js` extracts the script blocks from this worktree's index.html). `node tests/run_all.js` runs everything.

## F1 — Benchmark inherited the trend filter; BTC benchmark rebalanced
- **What changed:** new `PMEngine.benchCfg(cfg, w)`. Every benchmark simulation in the PM UI (main run, crash table
  extended history, weight cloud) now uses it. A benchmark never has the RSI trend filter. A single-asset benchmark
  (100% BTC, 100% VT) is bought once and never rebalanced (pure buy-and-hold). Multi-asset benchmarks (60/40 etc.)
  keep the chosen rebalancing calendar.
- **Why:** with the filter ON, "100% Bitcoin" was itself trend-filtered (41 trades, A$25.4m vs true buy-and-hold
  A$13.0m from 2014), so upside/downside capture and every "vs bench" number were measured against the wrong thing.
- **Test:** `tests/f01_benchmark.test.js` — benchmark equity equals BTC buy-and-hold (AUD) to <1e-5 for D/W filter,
  tax on/off; one trade only; UI has no benchmark built from the portfolio cfg.
- **UI change you will notice:** with the trend filter ON, the benchmark line, capture ratios, beta, alpha and the
  "vs bench" columns change (BTC benchmark ends ≈A$13.0m from 2014, not ≈A$25m).

## F2 — Per-asset (hindsight) RSI lengths could leak into RSPS backtests
- **What changed:** `TrendMath.paramsFor(asset, cfg, opts)` returns per-asset lengths only for the Trend page's own
  display (`opts.display`) or when the config carries an explicit out-of-sample flag (`cfg.paOOS === true`, which
  nothing sets today). The RSPS backtest residual (`paramsFor(a, c)`) and the lab therefore always get the single
  length; the RSPS code was not touched. A loud red warning is inserted above the lab's trend study when per-asset is
  ON. The Trend tab note and the Notes page now say what is true: the trend composite drives the RSPS risk-off residual
  (MTPI < 0), always on the single length; per-asset lengths change only the Trend tab display.
- **Why:** ASSET_BEST was a full-history plateau pick to 2026-11-10; with per-asset ON it fed the risk-off residual
  in every RSPS backtest (hindsight). Walk-forward showed per-asset was worse in 10 of 16 coins.
- **Test:** `tests/f02_paramsfor.test.js`.
- **UI change:** with "Per-asset" ON, RSPS backtest numbers now equal the "Single" numbers; red warning in the lab.
- **For the merge:** the lab's own label (RSPS code, `labTrendInit`: "· PER-ASSET RSI lengths ON") and the holdings
  note at index.html ~l.1519 ("shown for information only: it does not change …") are in the RSPS region, which this
  branch does not edit. They should say the lab ignores per-asset lengths / the trend feeds the risk-off residual.

## F3 — Trend board backtest had no costs, no switch count, no split
- **What changed:** `TrendMath.trendBacktest(..., opt)` charges `opt.cost` per switch (default 0.2%; buy-and-hold pays
  one entry), and returns `switches`, `switchesPerYr`, and `h1`/`h2` (first/second half CAGR, Sharpe, max DD for both
  strategy and buy-and-hold). Trend page: new setting "Backtest cost per switch (%)" (default 0.2, saved), new columns
  "Switches / yr" and "Sharpe 1st / 2nd half" (B&H in brackets, date ranges in the tooltip), header says "after X%/switch".
  Methodology text and code comment state that how the +10 default lengths were chosen is **unknown** (no record).
- **Why:** BTC daily composite flips ≈24×/yr; uncosted Sharpe/CAGR overstated the filter. Example (BTC, last 5y daily,
  default lengths): CAGR 22.9% → 17.0%, Sharpe 0.80 → 0.65 after 0.2%/switch; halves 0.74 / 0.54.
- **Test:** `tests/f03_trendbt_costs.test.js` (exact (1−c)^switches arithmetic on synthetic data + real BTC).
- **UI change:** lower trend-follow Sharpe/DD numbers on the Trend board; two new columns.
- **Needs data:** the default length (+10) should be re-chosen walk-forward (owner decision: later).

## F4 — Trend labels said RSI 14/21/12; code uses 24/31/35/22
- **What changed:** code values kept (24 / 31 / stdev 35 / 22). Scoreboard tooltips are built from the params in use
  (per-asset shows L, L+7/L+11, L−2), the RSI-SD cell tooltip uses the asset's own params, the TrendMath header comment
  and the Notes "Trend tab" paragraph give 24 / 31/35 / 22 (= script default + 10).
- **Test:** `tests/f04_labels.test.js` (renders the header template with DEFAULTS).
- **UI change:** tooltips/Notes now show 24/31/35/22.

## F5 — Probable-range stats had no baseline, counted days, no uncertainty
- **What changed:** `TrendMath.probRange` returns per side `{mean, episodes (=n), days, se, ci}` plus `base`
  (mean h-bar change over every eligible bar) and `coverage` (share of h-bar-ahead closes inside the band). Closes
  outside the band within h bars of each other form one episode; the 95% CI is cluster-robust by episode. The card
  labels the band "≈68%", shows CI + "N episodes, M days", the baseline, and the band's realised coverage. Methodology
  text updated.
- **Why:** BTC 5y: below-band mean +0.16% (CI −1.15%..+1.46%, 69 episodes/262 days), above +0.72% (CI −0.73%..+2.17%),
  baseline +0.27% — baseline inside both CIs, i.e. no demonstrated edge; "n-size 262" overstated the evidence.
- **Test:** `tests/f05_probrange.test.js`.
- **UI change:** card text shows CI, episodes and baseline; "n-size" now reads as episodes/days.

## F6 — Stale PM/ETF snapshot shown as "now"
- **What changed:** `PMEngine.missedSessions(last, now, 'us'|'crypto')` + `STALE_SESSIONS = 3`. PM header reads
  "Data as of **YYYY-MM-DD** US close" and shows a red STALE banner when more than 3 US trading days have been missed
  (holidays ignored, so it can be a day early). PM trend table header "RSI now" → "RSI at <date>". Trend tab adds a red
  banner under the as-of line when the ETF snapshot is > 3 US trading days old or crypto is > 3 days behind.
- **Why:** PM_DATA ends 2026-10-23 (≈27 sessions old on 2026-12-02) but was presented without a date context.
- **Test:** `tests/f06_staleness.test.js`.
- **UI change:** red STALE banner on PM and Trend until the snapshot is refreshed.

## F7 — Trend-filter impact table was in-sample only
- **What changed:** engine records per-day cost/turnover (`res.dayCost`, `res.dayTurn`) and `PMEngine.sliceResult(res,a,b)`
  gives a sub-period view whose returns chain exactly to the full period. The impact card has a "Period scored"
  selector (Full / In-sample before split / Out-of-sample from split) and a split date (default **2022-01-01**). The
  metric table, equity/drawdown charts, histogram, crisis table, cut×timeframe table and one-asset table all re-score
  on the chosen period without re-simulating. The cut×timeframe table always shows Sharpe IS and Sharpe OOS; the ★ is
  picked on the in-sample part only, with a caption telling you to judge it by its OOS Sharpe. "Same close
  (optimistic)" renamed "Same close (look-ahead, unachievable)" with a tooltip (see F11). PM trend default timeframe is
  weekly (`DEFAULT_CFG.trend.tf = 'W'`, already the case; now asserted by test).
- **Why:** the table showed full-history results for settings chosen by looking at that history. Example (2018 start,
  default mix): the ★ picked in-sample (Weekly, 75% cut) has Sharpe 1.42 before 2022 and 0.54 after.
- **Test:** `tests/f07_impact_split.test.js` (engine slicing + UI run in a fake DOM).
- **UI change:** new period chips + split date on the impact card; two extra Sharpe columns; ★ meaning changed.
- Note: a saved config in the browser (localStorage `pm_cfg_v1`) keeps the owner's own last trend timeframe.

## F8 — Default start 2010 was dominated by early Bitcoin
- **What changed:** `DEFAULT_CFG.start = '2018-01-01'`; period buttons gain "Default (2018)"; "BTC era (Jul-2010) ⚠" kept.
  Status line warns when the start is before 2014 with BTC in the mix. A browser that saved the old default
  (start 2010-07-19, before this change) is moved to 2018 once; a start chosen by hand is kept. PM methodology and
  Notes text updated (proxy sentence, why 2018).
- **Why:** default mix 16.7% CAGR from 2010 vs 8.8% without BTC (audit) — the Mt.Gox era cannot repeat.
- **Test:** `tests/f08_default_start.test.js` (engine default, UI default, warning, localStorage migration).
- **UI change:** PM opens on 2018-01-02; all headline numbers change accordingly.

## F9 — ERC / inverse-vol presets used the last 3 years' covariance from the start
- **What changed:** new engine option `cfg.riskModel = {kind:'erc'|'iv', win:756, minObs:52, keys, wKey}`. On every
  rebalance date (and the first day) `riskWeightsAt` re-estimates the weights from weekly base-currency total returns
  over the trailing 756 trading days **ending the day before** (assets with < 52 weekly returns get 0 until they have
  history). The presets now set this model; the weight boxes show the latest estimate and the status line says how
  many times weights were re-estimated. Editing any weight / choosing a fixed preset / applying a sweep or cloud mix
  turns it off; the engine also ignores the model whenever `cfg.w` no longer matches the weights it was set with, so
  benchmarks, sweeps and sensitivity runs stay plain static mixes. Allocation sweeper "Out-of-sample check" now
  defaults to "Pick before 2022, test after".
- **Why:** weights computed from 2023–26 data were applied back to 2010/2018 (hindsight).
- **Test:** `tests/f09_riskmodel_pit.test.js` (perturbing prices after 2022-06-15 leaves every earlier weight
  unchanged, for ERC and inverse-vol; weights move over time; UI preset/fixed preset; benchmark unaffected).
- **UI change:** ERC/inverse-vol results change (weights now vary through time); sweeper opens with the 2022 split.

## F10 — AU tax: FY rollover after same-day income; 12-month test by day count
- **What changed:** the FY rollover now runs at the top of each day, before interest, dividends and trades, so a
  1-July ex-dividend (TLT pays on 1 July most years) is income of the new FY. CGT discount uses calendar dates:
  `anniv12(acquired)` = same day 12 months later (29 Feb → 28 Feb), discount only if disposed strictly after it.
  Methodology text updated.
- **Why:** TLT's July distribution was booked to the prior FY; `days > 365` gave the discount on the exact
  anniversary in leap years.
- **Test:** `tests/f10_tax_fy_cgt.test.js` (FY2019/FY2020 TLT dividend; BTC bought 2023-03-01 sold 2024-03-01 → no
  discount, sold 2024-03-04 → discount).
- **UI change:** small changes to FY tax rows and after-tax figures when tax is on.

## F11 — Start date past the data ran the whole history; lag-0 clock mismatch undocumented
- **What changed:** `simulate` returns `{error: 'Start date … is after the last data date …'}` instead of silently
  starting at the first day; the PM status line shows it. The "Same close" button tooltip explains the 3–4 hour
  BTC (00:00 UTC) vs ETF (16:00 New York) clock difference and that same-close is look-ahead.
- **Test:** `tests/f11_period_clock.test.js`.
- **UI change:** an impossible start date shows an error instead of a 2004–2026 run.

## F12 — BTC trade cost default (15 bp from 2020) optimistic for AU retail
- **What changed:** `DEFAULT_CFG.btcCost = 50` (bp per side). Selector relabelled "BTC trade cost per side (bps)" with
  "50 · AU retail (default)" first; "Auto by era (150→15, optimistic)" still available; tooltip explains fee + spread.
  A browser that saved the old default ('auto') moves to 50 once; a hand-picked value is kept (shared one-time
  migration flag `mig2` with F8). Methodology text updated. F13 (proxies) needed no change.
- **Test:** `tests/f12_btc_cost.test.js` (default, override, auto, UI value, migration).
- **UI change:** BTC trading costs ≈3.3× higher than before from 2020 (50/50 BTC/VT from 2020: A$4.7k vs A$1.4k on A$100k).
- **Needs data:** 50 bp is a conservative placeholder; set it to the owner's actual exchange fee + measured spread.

## F13 — Proxies (INFO)
- No change needed (audit found proxies fine). Proxy wording on the PM methodology updated for the 2018 default (F8).

## Other tests / harness
- `tests/pm_ui_smoke.js` + `tests/fakedom.js`: runs the PM UI end to end in a no-deps fake DOM (used by F7–F12 tests).
- `tests/trend_ui_smoke.test.js`: renders the Trend board with the ETF snapshot (labels, cost columns, stale banner).
- The original audit scripts (/home/claude/audit_work/pm_test*.js, pr_test.js) run against this worktree via
  `tests/load.js`. Note pm_test2.js rebuilds the OLD benchmark construction by hand, so it still prints the old
  numbers by design; the UI path is covered by `f01_benchmark.test.js`.

## Needs data (owner, later — walk-forward on real data)
- Trend default lengths (+10 offset) — origin unknown (F3).
- PM RSI-filter settings: judge on the out-of-sample view (F7).
- BTC cost 50 bp per side: replace with the owner's real exchange fee + measured spread (F12).

## For the merge (outside this branch's region)
- RSPS `labTrendInit` label "· PER-ASSET RSI lengths ON" and the holdings note (~l.1519 "shown for information only:
  it does not change …") should be reworded by the RSPS owner (see F2).


Tests: `tests/run_all.sh` (plain node; loads the RSPS script block of `index.html` in a stubbed VM with a
synthetic exchange — `tests/lib/load.js`). IDs refer to `/home/claude/audit/findings_rsps.md` (R*) and
`findings_lab_today.md` (L*/H*/M*).

## R11 — cash yield default 0%, risk-free = cash yield everywhere · R13 — standard Sortino
- What: `cashYield` default 4% → 0% (Balanced/all profiles and presets); a stored 4% (the old default) is moved to
  0% once (`rsps_cy0_v1`), later choices are kept. New `rfNow()` = cash yield; used by the tear sheet (the
  "Risk-free %" box is now read-only and mirrors the cash yield), `btMetrics`, every lab table (`labQuick` calls
  that hard-coded 4%), the robustness lab (`ROB_RF` 4% → `robRf()`), the health check. The MTPI-only benchmarks
  (simulated and recorded-log) now earn the same cash yield on idle cash.
- `btMetrics` Sortino: downside deviation = sqrt(mean over ALL days of min(0, r − rf)²) (was: losing days only).
- Why: 4% yield + 0% rf inflated Sharpe; different rf in different panels made numbers inconsistent.
- Test: `tests/test_r11_r13_riskfree_sortino.js`.
- UI change: Sharpe/Sortino/Martin numbers fall slightly (no free 4%); "Risk-free %" box can't be edited.

## R10 / L3 / R14 — owner priority metrics shown first everywhere
- What: new `ownerMetrics()` (+ `omCapture`, `omMonthly`, `omAgg`, `OM_HEAD`/`omCells`, `omOfRun`): upside / downside
  capture vs BTC buy & hold — geometric MONTHLY (Morningstar: geometric mean of the strategy's monthly returns in
  months BTC rose (fell) ÷ BTC's geometric mean in those months), daily geometric as a secondary line; Sharpe (vs cash
  yield); Calmar; days to recover the max drawdown (that drawdown's own episode, trough → back at the peak, calendar
  days; "not recovered, N days so far" when open); annualised return and volatility and their ratio.
- Where: tear-sheet KPI strip and metrics table (new first group "Priority metrics"), lab tear sheet (new first
  group), start-date test, trend-overlay and risk-off tables, rebalancing / composition / exposure / profile studies
  (priority columns first; across rebalance start days the MEDIAN is shown). Robustness lab: see R4.
- R14: tear-sheet daily capture was mean-daily-return ratio → now geometric (and labelled "daily"). CAGR in
  `tsStats` / `btMetrics` now uses n−1 return days (was n).
- Test: `tests/test_r10_r14_owner_metrics.js` (hand-computed capture/recovery values + full backtest/lab smoke run).

## R7 — execution labels; half-day lag; both in the health check
- What: "Next open" (which actually filled at the signal's own close, lag 0) is renamed "Signal close (no lag)";
  new "Half-day lag" (half of each trade fills at the signal close, the rest at the next close — `btRun` end-of-day
  block); "Next close (+1 day)" unchanged. A stored "Next open" maps to "Signal close". Default kept (signal close),
  but the health check now runs the CURRENT settings at both signal close and next close and shows Sharpe / CAGR /
  max DD side by side (WARN if one day of lag removes more than half the Sharpe). The "costs realistic" check no
  longer requires the old "Next open".
- Test: `tests/test_r7_execution_lag.js` (first-day P&L of the half-day lag = half of the no-lag P&L).
- UI: new option in the Execution box; tear sheet config line says "signal close (no lag)".

## R4 / M4 — robustness lab reports single schedules; decisions use the median single schedule
- What: `robBook` keeps every rebalance-offset run (`runs[]`, `liveOff` = 0 = the schedule the live trade plan uses,
  `dayNum % N === 0`) plus the BTC buy & hold curve. `robM` (used by every ΔMartin decision in `robSuite`/`robScan`/
  `robAbs`) is now the MEDIAN across single schedules of each metric; the old averaged-curve metric is `robMAvg`.
  Bear-market loss comparison also uses the median single schedule. New `robSched` (min / median / max / live / avg)
  and `robOM` (priority metrics). Robustness cards show priority metrics first, then Martin & Sharpe min / median /
  max over start days, the live schedule and the averaged curve.
- Why: averaging N schedules smooths drawdowns and flatters Martin; you trade one schedule.
- Test: `tests/test_r4_single_schedules.js`.
- UI: robustness verdicts can change (usually slightly lower Martin numbers).

## L1 / H3 — walk-forward, time halves, "N changes tried", bootstrap standard error
- Walk-forward (`robWalkForward`, button "Run walk-forward test" in the new "Overfitting checks" section of the
  robustness lab): candidates = current settings + every single change in the scan list; at each step the best
  (Martin) on the training window (default rolling 182 d; "anchored" option) is chosen and scored on the next unseen
  window (default 91 d); only out-of-sample segments are stitched; compared with your fixed current settings and BTC,
  priority metrics first, plus a per-fold table (what was picked, test returns).
- `robSuite`: new counted flags "Time halves" (ΔMartin must be ≥ 0 in the first AND second half of the dates; median
  single schedule) and "Bigger than noise" (ΔMartin must exceed its paired circular-block-bootstrap SE: live
  schedule daily returns, 20-day blocks, 500 resamples, `robDMse`). The coin-split check is relabelled "Coin-list
  halves". `robAbs` also gets time halves (each half ≥ half the full Martin).
- `robScan`: header shows "N changes tried"; a trials counter (`rsps_trials_v1`, starts at the ~2,600 variants
  recorded in the notes) grows with every scan / walk-forward and feeds the deflated Sharpe default.
- Test: `tests/test_l1_h3_walkforward_halves_bootstrap.js`.
- Note found while testing: with `msRegime` set (Balanced), the scan's "Minimum RSPS score" arms change nothing
  (the regime thresholds override `minScore`) — they show as identical books. Not changed (strategy setting).

## L2 / H4 — deflated Sharpe, bootstrap Sharpe range, random-selection test (runnable lab buttons)
- "Overfitting checks" section: **Deflated Sharpe** (Bailey & López de Prado 2014; N trials input, default = trials on
  record ≈ 2,600 + scans; skew and raw kurtosis from the backtest's daily excess returns; variance of trial Sharpes =
  measured from the last scan's changes when available, else the no-skill estimator variance 1/(T−1) — the panel
  says which), **Bootstrap Sharpe range** (circular block bootstrap, 20-day blocks, 1,000 resamples, 5/50/95%),
  **Random-selection test** (`BT_RAND` hook in `btScoresAt`: same caps, MTPI exposure, live schedule, costs and
  number of holdings as the real ranking at each close; coins drawn at random from every coin listed long enough to
  be scored; 200 seeded runs; reports the real ranking's percentile).
- Test: `tests/test_l2_h4_dsr_bootstrap_random.js` — DSR checked against a hand computation of the paper's worked
  example (N=100, V=½, T=1250, SR=2.5, skew −3, kurt 10 → 0.9004).

## M2 / L4 — noise test moves MTPI flips; stricter lag test
- `robShiftMtpi`: in every noisy run (both the change suite and "Check current settings") each MTPI sign flip is moved
  1–2 days earlier or later at random (seeded), on top of the close noise.
- Lag flag now also FAILS when the 1-day-late gain is less than half the on-time gain (was: only when late was better).
- Test: `tests/test_m2_l4_noise_lag.js`. UI: noise / lag cards may now fail where they passed before.

## R1 (code part) — removed coins kept in backtest history; without-ZEC / incl.-removed variants
- `HISTORY_COINS = ['TIA']` (High Beta until the Nov-2026 review) and `BT_UNIVERSE()`: TIA is fetched and kept in the
  backtest universe (`btPrepare`, `btPrecompute`) but is NOT in `ASSETS`, so it is never ranked or traded live.
- History-list robustness test (change suite and "Check current settings") now also puts removed coins back in
  their old group (`robWithHist`) while dropping the young coins.
- Profile study: every profile also runs without ZEC and with the removed coins back in High Beta, shown side by side
  (Sharpe, return, monthly down capture; medians over start days).
- Test: `tests/test_r1_r3_history_coins_profile_stats.js`.
- Needs data: whether TIA really is on Binance spot for the whole window, and any other coins removed earlier (only
  TIA is documented in the notes) — add them to `HISTORY_COINS` with care.

## R3 / M7 — stored profile stats labelled in-sample, with the settings they were measured on
- `PROFILE_STATS_META` (measured 2026-11-02, window 2024-03-01 → 2026-11-02, recorded 65/35 MTPI log, min score 2 at
  all times, 4% cash & rf, flat 10+10 bp, signal-close fills) + `settingsHash` (FNV-1a of `STATS_KEYS`) +
  `statsCfgOf` / `curStatsCfg` / `statsDiff`. The profile card shows "In-sample, measured … with settings #hash" and,
  when the settings in force differ, a warning listing the differences. (Stored numbers themselves unchanged.)
- Health check: replaces the "Balanced vs stored Sharpe" row with a fresh run of the CURRENT settings (priority
  metrics, median of start days + live schedule); compares with the stored stats only when the hashes match, else
  WARN with the differences.
- Test: same file. UI: the profile card and the health check now WARN for the default settings (msRegime 2/1.5,
  0% cash, in-browser MTPI at 65/35 all differ from what the stored numbers were measured on).

## R8 — trend-flag ×1.2 boost no longer rewrites history
- Trend flags are stored with the date they were set (`{asset: 'YYYY-MM-DD'}` = the last confirmed close when
  ticked); `totalsFrom(pts, list, date)` boosts only on closes on/after that date (`trendFlagOn`). Live uses the last
  close, the backtest each close's date, so live == backtest still holds. Old undated flags are migrated to start at
  the last confirmed close (yesterday UTC) — so they stop boosting the past.
- Test: `tests/test_r8_trend_flag_dated.js`. UI: a ticked flag no longer changes the backtest before its date.

## R5 (code part) — HYPE spot first, perp only before spot; perp funding; XMR flagged perp-only
- HYPE (`SRC.splice`): fetched from Bybit SPOT; the perp series is used only for days before spot trading started,
  scaled to meet the spot price on the first spot day (`spliceSpotPerp`). XMR (`SRC.perpOnly`): perp throughout.
- Funding: `fetchFunding` reads Bybit `/v5/market/funding/history` (8-hourly rates summed per UTC day; long pays a
  positive rate) for the perp segment; if unavailable a conservative 10%/yr drag is applied and the fetch card says
  "funding: assumed 10%/yr". `btPrepare` builds `prep.fund`; `btRun` charges funding on perp days for held units
  (`fundingPaid`, shown in the tear-sheet trading table). Signals still use the raw prices (TradingView-equal).
- UI: fetch cards show "perp before <date>" / "PERP ONLY — not spot tradable"; the ranking table tags XMR "PERP ONLY".
- Test: `tests/test_r5_perp_spot_funding.js`.
- Needs data: real Bybit funding history (live network) — the mechanism is tested on a mock only.

## R12 — per-coin cost model is the default in the main backtest
- New `CFG.costModel` ('Per-coin' default | 'Flat'), "Costs" select on the Backtest tab. Per-coin = the lab's
  `robCostR2` (0.075% fee + liquidity-tier impact: 0.02% BTC/ETH … 0.25% thin coins; history coins included).
  `btRealism()` passes it everywhere (tear sheet, lab studies, robustness books); the MTPI-only benchmarks use the
  BTC cost of the same model. The robustness "real costs" check now uses the harsher alternative (per-coin ×2,
  `robCostAlt`). Fee/slippage boxes apply only in Flat mode (stated in the tear-sheet config line).
- Test: `tests/test_r12_cost_model.js`. UI: BTC/ETH-heavy books get slightly cheaper, small-coin books dearer.

## R16 — High Beta ties broken by liquidity, not list order
- `pickHB(K, list, liq)`: equal trend-adjusted scores are ordered by average 90-day dollar volume (`liq90` live,
  `prep.dv` in the backtest), then list order. The High Beta table uses the same order. Live == backtest preserved.
- Test: `tests/test_r16_pickhb_liquidity.js`. Note: the main ranking keeps the spreadsheet's RANK.EQ + COUNTIF list-order
  tie rule (that one mirrors the v4 sheet).

## R17 — data gaps: carried at most 3 days, then exit at the last price (flagged)
- `btPrepare`: a missing day is carried flat at the last close for at most `GAP_FILL_MAX` = 3 days; after that the
  coin has no tradable price until data resumes. Every gap is recorded in `prep.gaps` (coin, dates, length, whether
  data resumed). Indicator maths (pair RSI/EMA, vols) use `prep.pxSig`, the fully carried series, so a hole never
  poisons a signal with NaN; live == backtest unchanged when there are no gaps.
- `btRun`: a held coin with no price is sold at its last available price (cost charged) and listed in `gapExits`;
  trades never buy a coin without a price. `btScoresAt` skips coins without a price that day.
- Tear-sheet config line shows the gaps and any forced exits (gold warning).
- Test: `tests/test_r17_data_gaps.js`.

## Merge notes / needs data
- Shared hunks other agents may also touch: the `btRun` loop (I edited the cash-yield line, a new funding line,
  the gap-exit loop before `pending`, `execTrades` price guards, the MTPI-only benchmark cost lines and a new
  half-day-lag block before the `maxW` line — NOT the risk-off / early-resize lines), and a new
  `window.RSPS_AUDIT = {...}` line just before the module's `return` (test hooks only).
- Needs data (mechanisms in place, calibrated only on synthetic data): Bybit funding history for HYPE/XMR; the
  real-data effect of every change on the owner's numbers (none of the stored profile numbers were re-measured —
  the profile card now says so); the list of coins removed before TIA.
- Not changed (strategy settings, per the brief): msRegime / minScore, caps, lists. Observed: the scan's "Minimum
  RSPS score" arms are no-ops while `msRegime` is set.

# Round 2 — independent review of the live / holdings / SDCA region (branch fix-live)
Tests: `tests/run_all.sh` (now includes `tests/review/*`: the reviewer's page-boot harness `boot.js`/`run3.js` with
repo-relative paths and his scenarios sdwhip, sdhand, resize, gate, eqgate turned into assertion tests).

- R2-1 HIGH, bucket doubling after a one-day MTPI blip — owner decision (a), 2026-12-04: the campaign still ends at the
  first MTPI close > 0, but the coins of a hand-over parcel that is not yet rotated keep counting as `deployed` (at cost)
  against the bucket, and the 0.90 latch is kept until the parcel is done ("Mark rebalance done" after the RSPS took
  over). A parcel that was never rotated is carried into the next hand-over. Test `tests/review/test_r2_sdwhip.js`
  (before: deployed 40,000 → 0 after the blip, remaining 10,000 → 50,000); `tests/test_sdca_campaign.js` updated.
  UI: "Deployed" on the SDCA page says how much of it is the last campaign's unrotated coins.
- R2-2 HIGH, hand-over floor could hold forever — owner decision (b): the SDCA parcel is protected until the RSPS
  invested share reaches the floor OR 14 calendar days after the hand-over row, then targets follow the RSPS fully
  (surplus to cash; the btRun risk-off residual rule is unchanged). Today shows "hand-over day N of 14", Your Rebalance
  explains it. Test `tests/review/test_r2_sdhand.js`. UI: at day 15 target invested can drop (owner's choice).
- R2-3 HIGH, early resize from an estimated base: with no stored "Mark rebalance done" the base's floor state is unknown,
  so the early-resize trigger now always gives a full rebalance (was a ×4 pro-rata scale of floor coins). With a stored
  base the btRun rule applies (scale unless the floor was held at that rebalance). Test `tests/review/test_r2_resize.js`.
- R2-4 MED, what-if MTPI weight: `mtpiWeightMismatch()` blocks trade instructions; the SDCA model never opens/closes a
  campaign, latches or sizes a buy under a what-if weight. Test `tests/review/test_r2_weight.js`.
- R2-5 MED, no way past DO NOT TRADE for a genuinely unavailable coin: the banner offers "Exclude XMR today — I accept the
  ranking differs"; the RSPS is recomputed without the coin (held position is left untouched), the block becomes a
  yellow WARNING, and the exclusion lapses at the next UTC close. Test `tests/review/test_r2_exclude.js`.
- R2-6 MED, undated manual override: the 24 h expiry applies only to coins the dashboard can price (live or daily
  source); for other coins the override is kept with its age shown as a WARNING (not a block).
  Test `tests/review/test_r2_override.js`.
- R2-7 LOW, page open across 00:00 UTC: one clear "new close — refreshing automatically" message (not every coin listed)
  and a debounced (5 min) automatic RSPS re-run, also from the 5-minute auto tick. Test `tests/review/test_r2_midnight.js`.
- R2-8 LOW, residual timing live vs btRun: live now follows btRun exactly — residual trend trades are keyed to the last
  EXECUTED rebalance (its stored residual base), and the early-resize full/scale decision uses only the floor state at
  that rebalance (as `rmLast.held`). New `tests/test_eqgate_multiday.js` simulates an owner following Today every day
  for 45/70/40-day sequences (risk-off, band, floor, risk-on, flips, early resize, forced residual trend flips) and
  compares daily holdings with btRun: worst difference 7e-5. Also checks holdTrend == btRun's residual trend state.
  Reviewer's last-day `eqgate.js` kept as `tests/review/test_r2_eqgate.js`.
- R2-10 docs: the lab's trend label now says per-asset RSI lengths are IGNORED there; the Holdings note now says the
  trend drives the risk-off residual and the hand-over floor; R3 line above corrected to 65/35; `holdComputePrev`
  (previous-close targets) applies the hand-over floor (`tests/test_holdprev_floor.js`).
- btRun: half-day lag combined with delay > 0 now applies the half/half split after the delay (was one full fill at
  delay + 1). Test `tests/test_halflag_delay.js`.
- Needs data: the 14-day hand-over limit and the 0.08 plausibility limit are owner/conservative choices, not calibrated.

# Dynamic universe (branch `dynamic-universe`)

## What

A rule-based, point-in-time, survivorship-free asset-selection universe for the RSPS, built on free data only, and a
**Universe** setting on the RSPS page with two modes: **Static lists** (the hand-picked lists, still the default) and
**Dynamic (rule-based)**. No RSPS strategy setting was changed (caps, eligibility, cadence, exposure, signal recipe).

- `scripts/universe.mjs` (node 22, no dependencies) ports the research harness rules (`wf-universe/univ.js` `build()`)
  exactly. Every parameter is one constant in the `CONFIG` object at the top:
  `{cad:'Q', N:21, look:90, stat:'median', minAge:90, buf:1.5, majors:'T3P', alts:7, pegVol:0.12, dupCorr:0.98, dupTE:0.15}`
  plus the TradFi thresholds, `minObs`, `hypeBinDays: 90`, `from: '2018-01-01'` and `minMembers: 15`.
  Rules, at each quarter start q, using only closes before q:
  - Candidates: every Binance USDT spot pair in `exchangeInfo` (TRADING and BREAK = delisted), plus HYPE from
    Hyperliquid spot (`@107`) until Binance has 90 days of HYPE. Stablecoin and fiat pair names are skipped before
    download, as the research data feed did. This keeps the candidate set the study measured; without it, a depegged UST
    would look like a volatile coin.
  - The coin must have traded on q−1 and have at least 60 closes in the last 90 days.
  - Exclusions: leveraged tokens (a listed coin + UP/DOWN/BULL/BEAR), pegged assets (90-day volatility below 12%),
    tokenised TradFi (weekend moves under half of weekday moves, plus thin weekend volume or low volatility), and
    duplicates (90-day correlation above 0.98 and tracking error below 15% against a more liquid coin).
  - Majors (T3P): the 3 most liquid coins by 180-day median volume, always including BTC, plus PAXG.
  - Ranking: the remaining coins aged at least 90 days, by 90-day median quote volume. The top 21 are members. A coin
    that is already a member stays while it ranks in the top 31 (the buffer). Ranks 1–7 are Alts; the rest form the
    High Beta pool.
  It writes `universe.json` with the current quarter: `asof`, `nextReconstitution`, `dataThrough`, `config`,
  `majors`, `alts`, `highBeta`, `ranks`, `majorsRank`, per-member metrics (90-day median and mean volume, 180-day median
  volume, age, 90-day volatility), `entered`, `exited`, `excluded` (a reason for each of the 60 most traded coins that is
  not a member), `symbols` and `rule`. It also writes `universe_history.json`: every quarter since 2018-01, computed
  point-in-time with the same code from full daily history.
  LayerZero is named `ZROL` in both files, as in the dashboard, and priced from `ZROUSDT`.
- Fail safe. The job exits non-zero and keeps the previous files unchanged if any of these hold:
  - the universe would have fewer than 15 members, or would shrink;
  - BTC or ETH history is missing;
  - BTC data ends before q−1;
  - more than 3% of downloads fail.
  If the content is unchanged apart from the timestamp, the files are not rewritten, so there is no commit. In a
  quarter that is already built with the same `CONFIG`, a run does nothing; set `FORCE=1` or use the workflow's
  *force* input to rebuild.
- `.github/workflows/universe.yml` runs daily at 00:37 UTC and on workflow_dispatch. It uses `concurrency: universe`
  and commits `universe.json` / `universe_history.json` to main only when they changed, retrying the push up to 5 times.
- Seed files: `universe.json` and `universe_history.json` are committed now. They were built by the same pure
  functions from the research data snapshot (the `data` branch, through 2026-12-02), and carry a `seed` note and no
  `configHash`, so the first GitHub run rebuilds them from live Binance data. Current quarter (2026-10-01):
  - Majors: BTC, ETH, SOL, PAXG.
  - Alts: ZEC, XRP, HYPE, BNB, DOGE, TRX, NEAR.
  - High Beta: ADA, SUI, UNI, PEPE, WLD, PUMP, LINK, ENA, AAVE, LTC, TAO, XLM, AVAX, ONDO, XPL, TRUMP, FET, BCH, PENGU.
  - Entered: PUMP, ONDO. Exited: TON, ASTER, HBAR.
- Dashboard (RSPS block of `index.html`):
  - `UNIV` state with the `univ*` helpers. The mode is stored per device in `localStorage['rsps_universe_v1']`.
  - In Dynamic mode, `universe.json` sets MAJORS, MAIN_FIXED (= Majors without PAXG, then the Alts), MAIN_TAIL
    (PAXG if it is a Major), HB_POOL and ASSETS. The live ranking, eligibility, caps (the Majors cap follows that
    quarter's Majors), Today / Holdings, the trade plan and the DO NOT TRADE gate all run on that list.
  - A coin you hold that is not in the universe gets a 0% target. The plan shows it as **not in system** and **SELL ALL**,
    with the reason "left the Dynamic universe at the <date> reconstitution; sold at the next rebalance".
  - The backtest replays `universe_history.json` quarter by quarter through the existing `BT_GROUPS` / `robDynApply`
    hook (`univDynApply`). Each quarter is in force from its first close, Majors included, and is applied before the
    score cache, so the Majors cap always matches the day being simulated. The backtest therefore holds what the live
    dashboard would have held. `BT_UNIVERSE()` returns today's members plus every coin of a quarter that overlaps the
    price window (82 coins with 1,500 days of history). Today's lists come back in force after every backtest (end of
    `btRun`, `compute`, `robApply`; `robApply` now also restores MAJORS / MAIN_TAIL). A lab study with its own fixed
    lists (`_alts` / `_hb`) uses those lists for its runs.
  - Freshness check, in the spirit of the SDCA feed check. The Dynamic universe is used only if:
    - `universe.json` loads, has a valid `asof` at most 100 days old, and has at least 15 members;
    - `universe_history.json` loads and has quarters before `asof`;
    - both files were built with the same settings.
    Otherwise the Static lists are used. A red banner appears at the top of the RSPS page and in the Universe card, and
    a warning appears in the Holdings / trade plan warnings. The files are re-read at most every 30 minutes; if a
    reload fails, the last good copy is kept (and its age still checked).
  - Fetching follows universe membership: any coin missing from `SRC` gets a generic Binance spot entry.
  - HYPE keeps its Bybit spot + perp route first. Two new fallbacks follow: Hyperliquid spot `@107` (new
    `fetchHyperliquid`, full history since Nov-2024), then Binance spot once it has 90 days. Hyperliquid comes before
    the young Binance pair because the 5-day tournament needs about 200 days of history.
  - New **Universe** card under Model Settings:
    - the mode selector;
    - members by tier, with rank, 90-day median volume, age, 90-day volatility and whether each coin is in the Static lists;
    - entered and exited this quarter, and Static coins that are not in the Dynamic universe;
    - exclusions with reasons;
    - as-of date, data-through date and next reconstitution;
    - a **Shadow comparison** of today's target book (portfolio % after the MTPI) under Static and Dynamic side by side,
      with the same prices, MTPI and settings. The coins of the other universe are fetched in the background after each run.
  - The base-cap labels name the coins of each tier. `HOLD_GRP` uses MAJORS instead of a hard-coded list.
- Two known bugs fixed:
  - **TRX / ARB / WLD never fetched (SRC keying).** The research glue decided what to fetch from "has no SRC entry".
    These three already had SRC entries from the lists watch, so they were never downloaded. The dashboard now fetches
    by universe membership. Test: `test_dashboard_dynamic` checks that TRXUSDT, ARBUSDT and WLDUSDT are requested and
    priced.
  - **ZRO stored as ZROL.** The alias is now applied consistently. Both files name LayerZero `ZROL` (with
    `symbols.ZROL = 'ZROUSDT'`), the dashboard maps any `ZRO` in a file to `ZROL`, and a held ZRO matches the ZROL
    member. Tests: port equivalence and `test_dashboard_dynamic` check there is one series (ZROL, from ZROUSDT); there
    is never a ZRO / ZROLUSDT series.
- Memory. The backtest's pairwise RSI precompute is now built lazily, on first use, in typed arrays (`btPair` /
  `btPairBuild`). It uses the RSI settings fixed at precompute time. Results are bit-identical to the old eager version
  (`test_lazy_precompute` compares against origin/main). With the 82-coin Dynamic universe the eager version needed
  about 1.6 GB of heap. The lazy version builds about 1,300 of the 3,300 pairs, about 0.15 GB.

## Why

The static lists carry hindsight. In the Dec-2026 walk-forward (OOS 2024-01 → 2026-12), the fixed lists scored
Sharpe 1.93. A point-in-time liquidity universe scored 1.22, and the robustness-study finalist used here
(`F_Q_N21_age90_b1.5_majT3P`) scored 1.54. About 0.7 Sharpe of the static result comes from choosing the coins
afterwards (ZEC, HYPE, SUI). A rule that only uses data available at each quarter start gives an honest backtest, and
gives a live list that updates itself.

## How to switch

RSPS page → **Universe** card → *Universe* = **Dynamic (rule-based, rebuilt quarterly)**. The setting is saved in this
browser, and the page re-fetches and recomputes. Switch back the same way. GitHub: make sure Actions may write to the
repo; *RSPS universe (quarterly, rule-based)* can be run by hand from the Actions tab (set force = true to rebuild).

## What the owner will see

- Static mode (default): the rankings, trade plan and backtest are unchanged; the full suite passes unchanged. The
  Universe card shows the rule-based list and the shadow book for comparison. A run also fetches the Dynamic-only coins
  in the background, for the shadow book.
- Dynamic mode:
  - The rankings, High Beta tournament (pool of 19 now), caps, trade plan and backtest use the rule-based list. The
    Price Feed card lists today's members plus the "(history)" coins needed by the backtest. A first run fetches about
    80 coins, which takes longer.
  - Held coins outside the universe show "not in system" and SELL ALL at the next rebalance.
  - If the GitHub job stops, the dashboard keeps the last good universe for up to 100 days, then falls back to Static
    with a red banner.
- The monthly asset-list review (Lists) still checks the lists in force. It is advisory and redundant in Dynamic mode.

## Real-data check (research harness, not part of the suite)

The dashboard's own Dynamic replay was run on the research data, with the same MTPI, costs and Balanced settings as
the study:

| Run | OOS Sharpe | OOS Calmar |
|---|---|---|
| Research `world.run` with the univ.js schedule | 1.537 | 2.81 |
| Research `world.run` with the 2018-carried `universe_history.json` | 1.537 | 2.81 |
| The dashboard's Dynamic backtest | 1.483 | 2.50 |

The dashboard's Dynamic backtest held the same coins as the research run on 1,215 of 1,373 days. The quarter lists are
identical from 2023-07, so the gap comes from the order of coins in the backtest universe. The RSI of A/B is not
exactly 100 − RSI of B/A, and the engine computes each pair in universe order. This is existing order sensitivity of
the engine, about 0.05 Sharpe here; treat it as noise when comparing variants.

## Tests (`tests/universe/`, wired into `tests/run_everything.sh`)

| Test | Proves |
|---|---|
| `test_port_equivalence.mjs` | On the research data, the pure builder reproduces `univ.js build()` for every quarter, 2018-01 → 2026-10: Majors, Alts and High Beta, in order. Also holds for 2 other settings (mean / age 180 / no buffer / fixed Majors; monthly / 30-day / N 15 / T3). `CONFIG` = the spec. File shapes, entered = new, ZROL alias. Skips if the research data is absent. |
| `test_job_failsafe.mjs` | The job's I/O path with a stubbed network: builds and writes both files; does nothing on a second run in the same quarter, or on a forced run with identical data. A shrunken universe, or BTC data that stops early, makes it fail and keep both files byte for byte. |
| `test_dashboard_dynamic.js` | Full page boot with synthetic data in both modes. Checks: tiers from the fixture, the TRX/ARB/WLD fetch, the ZRO→ZROL alias, the history coins fetched, caps by tier, the backtest replaying an older quarter, live == backtest at the last close, today's lists restored after btRun, the Universe panel and shadow comparison, and Static mode unchanged. |
| `test_dashboard_fallback.js` | File missing, stale (156 days), 12 members, or history missing → Static, with the red banner (page and card) and the Holdings warning. A valid file → Dynamic. The selector saves the mode and restores the original static fetch list. |
| `test_live_equals_backtest.js` | RSPS block alone, both modes: backtest allocation == live allocation on the last close (after a full replay with different old Majors / Alts). The live result is identical before and after a backtest. An old quarter is replayed with its own lists. Old-quarter-only coins are in the backtest universe, not live. |
| `test_sell_all.js` | A held coin that left the universe gets a 0 target, SELL ALL, "not in system" and the reason. A ZRO holding maps to ZROL. The same coin in Static mode is High Beta. A dynamic member without prices triggers DO NOT TRADE; a coin outside the universe does not. |
| `test_lazy_precompute.js` | Lazy typed-array pair precompute == the eager original (origin/main): bit-identical equity, weights and scores. |

## Not done / needs data

- `CONFIG` values are the study finalist, not yet confirmed by the planned robustness study. They are easy to change
  in one place; universe_history.json is rebuilt automatically when `CONFIG` changes (the config hash differs).
- The candidate set comes from live `exchangeInfo`. It may differ marginally from the research snapshot's 720 pairs
  (fully removed pairs that `exchangeInfo` no longer lists cannot be recovered from free data). The first GitHub run
  shows the counts (`candidates`, `series`, `failures` in universe.json).
- The coin-order sensitivity noted above is a property of the existing engine and was not changed.

## Dynamic universe — review round 2 (supersedes the points above where they differ)

| ID | What changed | Why | Test |
|---|---|---|---|
| H1 | The live list is the schedule entry in force **on the price date**: the last quarter whose date is on or before the last close. This is the same bar on which the backtest replay switches. A universe.json for a new quarter that lands before that quarter's first close does not change the live ranking until that close. Once the prices reach `nextReconstitution` while universe.json is still the old quarter, a **blocker** is raised: "Universe for <q> not published yet". The Universe card says when the live ranking still uses the previous quarter. The exit reason and the shadow book use the entry in force. | Live and backtest could disagree on reconstitution day, and a missed job could leave trading on a stale quarter. | `test_reconstitution_day` |
| H2 | Dynamic selected but the Static lists in force (fallback) now **blocks trading** (DO NOT TRADE). The block banner offers "Use the Static lists today — I accept the targets differ from the Dynamic universe". The acceptance is per day and lapses at the next UTC close, like a coin exclusion. Once accepted, the fallback shows as a warning. | A silent fallback would trade a different strategy than the one selected. | `test_dashboard_fallback` |
| M1 | Universe job: (a) zero download failures are tolerated among TRADING pairs and among every coin that was ever a member of the published history. Only other delisted (BREAK) pairs keep the 3% tolerance. Leveraged pairs are no longer downloaded or counted, so the exclusions list no longer labels them. (b) History is **append-only**: published quarters are kept, and a recomputed past quarter that differs makes the job fail unless `FORCE=1`. (c) A rebuild of the current quarter that changes its membership fails unless forced. The shrink check now compares with the previous member count: a new universe with fewer than 70% of the previous members (`SHRINK_LIMIT`) needs FORCE. The committed seed files (`seed` field) may be replaced once without FORCE. | Partial data or a silent rewrite of published history must never change what was traded. | `test_job_failsafe` |
| M2 | Static mode behaves exactly as on main. (a) HYPE's Hyperliquid and Binance-90-day steps are used only in Dynamic mode; Static keeps the original chain, Bybit linear fallback included. (b) universe.json reads time out after 9 s, and in Static mode `run()` does not wait for them (they are read in the background). (c) The shadow comparison keeps the other universe's coins in a separate price map with local source entries. PRICES, SRC and LISTING are untouched; bar anchors and the trend series of shadow-only coins are set only for the shadow compute and removed afterwards. | Static had to be bit-for-bit the system the owner has been running. | `test_static_equals_main`: branch vs origin/main for a HYPE Bybit-spot failure, a stalled universe.json, and plain. Same prices, ranking, targets, blockers and exchange requests in the same order; no PRICES/SRC/LISTING writes. |
| L1 | `getJSON` records the error on HTTP 429/418 before retrying, so a run that stays rate-limited reports "HTTP 429 (rate limited)". Before, it threw `undefined`. | Diagnosable failures. | `test_job_ratelimit` |
| L2 | Relisting rule `CONFIG.relistGap = 7`: a data gap longer than 7 days starts a new listing, and age and every window restart after it (re-used tickers, e.g. LUNA in May 2022). This is an intentional difference from univ.js. The port test compares with `relistGap = ∞` (identical every quarter) and checks that every difference with 7 involves a relisted ticker. Only 2022-07-01 differs: LUNA (31 days old after the relaunch, univ.js saw 679) is out and ROSE is in. Seed files rebuilt. | A new coin under an old ticker inherited the dead coin's age and volume. | `test_port_equivalence` |
| L3 | In Dynamic mode every universe coin is priced from Binance spot only, so its series ends on its last Binance close and the backtest never holds a coin after a Binance delisting. Example: XMR is priced from Binance (delisted Feb-2024) instead of the Bybit perp. HYPE keeps its documented route. Static mode is unchanged. | The universe is defined on Binance, so the prices are too. | `test_dynamic_binance_only` |
| L4 | `sdca.yml` retries its push (pull --rebase + push, 5 attempts), like the universe job. Its schedule is unchanged. | Two jobs now write to main. | `test_workflows` |
| L5 | universe.json keeps `configHash` and a dated `configLog` of every CONFIG change (date, hash, previous hash, settings). The Universe card shows "Universe settings changed on <date> (#old → #new: key old → new)" when there has been a change. | Parameter changes must be visible and dated. | `test_job_failsafe`, `test_dashboard_dynamic` |
| Robustness card | The Universe card shows the Robustness Factory results for the current spec, from the new `universe_robustness.json`. That file is written by `scripts/universe-robustness.mjs` from the factory outputs (it only reformats them). The card shows: the verdict **FAIL (strict) — 1st class C of V on 3/4 tests**; summary rows (Parameter 5.4% 1st FAIL; incl. RSPS context 6.0% 1st FAIL; Exchange 1.7% 1st PASS; Timeframe 9.3% 1st FAIL; Stress 3/5 2nd, no wipe-out); top-coin dependence in your priority metric order (OOS Sharpe 1.54 → 1.24 without ZEC → 0.65 without ZEC + DOGE); the deflated Sharpe (0.87 over 337 trials, 0.78 counting all 3,137); stress, exchange (2021-10-01), timeframe and per-parameter C of V tables with green / yellow / red marks; and the thresholds used. A spec that differs from the universe config is flagged. The file's date is 2026-12-04 and its spec hash is `ef339c06`. | Shows how fragile the chosen spec is next to the list it produces. | `test_robustness_card` |

What the owner will notice (round 2):
- On a quarter start, the new list takes over at the same close in live and backtest. If the GitHub job has not published the new quarter by then, the plan says DO NOT TRADE.
- In Dynamic mode, a missing or stale universe file blocks trading until the universe file is fixed, or until you press "Use the Static lists today".
- The universe job may now fail where it used to pass:
  - one failed download of a trading pair or a former member;
  - a changed past quarter;
  - a changed current quarter;
  - a large shrink.
  Each is fixed by investigating, or by a deliberate *force* run.
- Static mode is unchanged from main, including HYPE's sources.

## Live data & fixes (branch `live-ui`)

Scope: `index.html` (new last script block `LIVE` + `SDLAB`; small hooks in the RSPS / SDCA / PM / Trend / MTPI blocks and
the V / D snapshot blocks), `tests/live/*`, `tests/review/boot.js` (harness: `opts.files`, `noFx`, captures
`console.warn`). Signals and backtests still use confirmed UTC daily closes only. Strategy settings unchanged.
Tests: `tests/live/run_all.sh` (wired into `tests/run_everything.sh`). Fixtures: the real `sdca_history.json` /
`pm_data.json` from the repo root (after the live-data merge) or the Team DATA worktree; otherwise a seeded synthetic
history (`tests/live/fixtures.js`). The data files themselves are NOT in this branch.

| ID | What changed | Why | Test | What you will notice |
|---|---|---|---|---|
| A | One page-wide scheduler `window.LIVE`: Settings → "Auto-refresh every N minutes" (default 5, 0 = off; the RSPS-page box is the same setting). Every tick: live tickers (one batched Binance call + Bybit for the few without spot) and AUD/USD; data files re-read (cache-busted) only while older than the expected close (`sdca_data.json/.js`, `sdca_history.json`, `pm_data.json`; `universe*.json` at most every 6 h). On a new UTC close: MTPI recompute, RSPS re-run (with the universe check), SDCA model, the deep-dive, and every chart / backtest on the open page; other pages are marked stale and recomputed when opened. 1-second heartbeat drives the header "Last updated hh:mm:ss · next in m:ss" (click = refresh now); paused while the tab is hidden, catches up when visible. The RSPS 30-minute re-fetch timer and the SDCA 5-minute `setInterval` are gone. | Owner: everything current and refreshing itself. | `test_live_scheduler` | Indicator in the top bar; "Data Update Interval" select (it did nothing) replaced by the minutes box. |
| B | Provisional live points: dashed yellow segment from the last close to the live price, titled "live · HH:MM (not a close)", on the MTPI equity / mini charts, the RSPS backtest equity (BTC and the strategy at its last weights), the SDCA valuation chart (+ a "BTC live" tile), the deep-dive legend, Trend cards (crypto, daily bars) and the Portfolio BTC line. Drawn on top, never written into any series used by a signal, backtest or stored history. | Design rule in LIVE_BRIEF. | `test_live_points` | Yellow dashed tails. |
| C | `SDLAB` computes the SDCA valuation zones (`V`) and the deep-dive (`D`) in the browser from `sdca_history.json`: SDCA sims with the dashboard's own rules (`SDCA.rules()`: multipliers, 0.75 / 0.90, bucket, 61-day window, split, costs = the RSPS cost model, cash = your cash yield), the RSPS rows/hybrid from the dashboard's own engine (`robBook → btRun`) on the dashboard MTPI (prefixed with the browser-recomputed MTPI before the recorded log). With hindsight = refitted score + Static lists; no hindsight = point-in-time score (`pit.score9` + the true live record) + point-in-time lists (Dynamic replay, or the dynamic Alts/High Beta rule in Static mode). All tables, charts, headings, verdict and method text are generated from the result; falls back to the embedded snapshots (labelled "Embedded snapshot of 25 Nov 2026") when the file is missing/invalid. Runs only when the SDCA page is open and data/settings changed; every stage yields. | `const V` / `const D` were pasted snapshots. | `test_sdlab` | The SDCA page numbers move with the data; the hybrid window is the longest the dashboard's RSPS price history allows (≈ Oct 2022 → now with 1,500 days of prices), not Jul 2021. |
| D | `pm_data.json` replaces `window.PM_DATA` when it validates against the embedded schema and its last date ≥ the embedded one; a newer file later re-initialises the Portfolio engine (`PM.reload()`) and the Trend board. Sources/as-of shown (Portfolio as-of line, Trend source label). | Embedded snapshot ended 2026-10-23. | `test_pmdata` | STALE banners clear once the file is current. |
| E1 | AUD/USD fetched live on load (open.er-api.com → Frankfurter) and on every tick; a rate older than 6 h or the snapshot fallback is labelled "⚠ stale FX …" in the AUD/USD tiles and as a Holdings warning. | It silently used the Oct-23 snapshot until Holdings was refreshed. | `test_fixes` | |
| E2 | The SDCA box / Today card re-render on every RSPS/MTPI change even while the tab is hidden; the SDCA model reads the MTPI before the first RSPS run. | "MTPI not loaded yet" after it had loaded. | `test_fixes` | |
| E3 | The Backtest Lab is visible from the start; every lab button (health check, profile / composition / exposure / rebalancing / start-date / trend studies, robustness, walk-forward, DSR, bootstrap, random selection) runs the backtest first (progress on the button), then itself. | They were wired only after a backtest. | `test_fixes` | |
| E4 | Profile card: fresh in-browser measurement of every profile on your current shared settings (cost model, fee, slippage, execution, cash yield, MTPI, universe) with the profile-study logic (every start day averaged, ZEC-free variant), 2024-03-01 → latest close; cached in localStorage with date + settings hash; recomputed when those change, weekly, or when the data moved on (while the RSPS page is open). Still labelled in-sample. The health check compares like with like. | Stored Nov-2 numbers were on other settings. | `test_fixes`, `test_r1_r3…` (updated) | Table numbers change to your settings. |
| E5 | `data.json` is requested only outside GitHub Pages / local files (Claude artifact edition). | 404 in the console on GitHub Pages. | `test_fixes` | |
| E6 | Bugs fixed: health-check "Backtest costs are realistic" printed flat fee/slippage while the per-coin model is in force (now the per-coin range, PASS when every coin has fee + impact); monthly list-review reminder and its CoinGecko screen no longer run in Dynamic mode (and the reminder clears when you switch); "How an asset earns an allocation": the minimum score shown is the one in force today (it printed the below-0 value before the first ranking), the Universe line lists the lists actually in force (Static or Dynamic, HB slots and pool size, not a hard-coded list); list-review month is your local month (was UTC); profile "measured" date local; SDCA texts said "every 5 minutes" (now follows the setting); Portfolio sensitivity chart NaN x-positions when the select was empty; SDCA zone table showed "null%" when a zone had no forward window; deep-dive table cells printed "null%" / "null d"; profile table guards missing numbers. Page sweep: no console errors or warnings on any page in Static and Dynamic. | | `test_fixes`, `test_page_sweep` | |

Notes / needs data:
- Valuation bands are now estimated from the 365-day sensitivity of the score to BTC log-returns (the snapshot used a point-in-time cost-basis model whose inputs are not in `sdca_history.json`); the chart note says so.
- The "fully point-in-time" SDCA score of the snapshot (7 on-chain cost bases) is not in the file; "no hindsight" now = `pit.score9` + the live record. R (reduced hindsight) and P differ only on live-record days.
- Hybrid start-date / sensitivity rows reuse the RSPS curve (scale-invariant); "SDCA costs doubled", "1-day lag", "no interest" apply to the SDCA leg only (labels say so).
- `tests/review/boot.js` now records `console.warn` in `__warns` (tests that only check `__errs` are unaffected).

## Live data files (Team DATA): pm_data.json and sdca_history.json

| ID | What changed | Why | Test |
|---|---|---|---|
| LD1 | New `scripts/pm-data.mjs` and `.github/workflows/market-data.yml`. The workflow runs Mon–Fri at 22:41 UTC, Tue–Sat at 00:41 UTC, and on demand. It writes `pm_data.json` with exactly `window.PM_DATA`'s schema. **Append-only**: each run starts from the previous file and adds complete US trading days only. The NYSE calendar includes holidays and special closures; it reproduces all 5,517 PM_DATA dates from 2004 to 2026. Sources: VT, GLDM, REET, VNQ, TLT and SPY closes and dividends from Yahoo, with Stooq as fallback. BTC is the Coin Metrics daily close, with Binance as fallback; `BTC.P` on a US day is the BTCd value of the same date, as in PM_DATA. AUDUSD is FRED DEXUSAL, rfUSD is DTB3 and rfAUD is IR3TIB01AUM156N (monthly). A day is added only when every ETF and SPY has its close **and** that UTC day's BTC close exists. So a US day usually appears at about 00:45 UTC the next day. Seeded now from the embedded snapshot, which ends on 2026-10-23. | Portfolio, Trend board, MTPI BTCd fallback, AUD/USD fallback and SPY beta were frozen at 2026-10-23. | `tests/livedata/test_pm_seed_schema`, `test_pm_append` |
| LD2 | Fail-safe for LD1: the old file is kept and the job exits non-zero when any check fails. The checks: the source's last stored closes must match within 0.5% (this catches splits and adjusted series); no split; a day move of at most 25% (BTC 40%); a dividend between 0 and 5% of the price; Coin Metrics and Binance within 2% of each other; AUD/USD between 0.3 and 1.5; plausible rates; no close on a non-trading day. A missing ETF or BTC close stops the append, so no row is ever partial. | Never publish bad history. | `test_pm_append` (8 fail cases, partial-data cases) |
| LD3 | The one controlled exception to append-only: FX and rate values filled while FRED had not yet published them are listed in `meta.provisional` (the first provisional date per series). Once FRED publishes, they are replaced by the official value. In the seed, AUDUSD is provisional from 2026-10-19 (its 5-dp Yahoo values), rfUSD from 2026-10-19, and rfAUD from 2026-09-01 (August is the last month published). | DEXUSAL is about a week late and the AU bank-bill rate about 2 months; without this the series would quietly become Yahoo values or carried-forward rates. | `test_pm_append` |
| LD4 | New `scripts/sdca-history.mjs`, a separate `continue-on-error` step in `sdca.yml` after `update.mjs`. If it fails, `sdca_history.json` is restored and the daily feed is still committed. It writes `sdca_history.json`: the full checkonchain traces cut at sdca_data.json's asof, scored with update.mjs's own maths, plus the pit proxy, BTC/ETH/SOL closes and the live record from history.jsonl. It rebuilds only when asof or history.jsonl changes. Seeded now from the research data, asof 2026-12-03. That day's trace was not yet final in the research copy, so its raw values come from the live feed (listed in `patched`). | The valuation chart and the SDCA backtests used a 2026-11-25 paste. | `tests/livedata/test_sdca_history` (runs the real update.mjs at 15 cut-offs: exact match) |
| LD5 | `tests/livedata/run_all.sh` is wired into `tests/run_everything.sh`. | | `test_workflows` |

What the owner will notice: two new GitHub jobs or steps commit `pm_data.json` (weekday nights UTC) and `sdca_history.json` (with the daily SDCA update). If Yahoo, FRED or Coin Metrics serve inconsistent data, the market-data job fails and GitHub emails you. The dashboard keeps the last good file.

Needs data / to watch on the first GitHub runs:
- Yahoo's chart API, Coin Metrics' community API and FRED were not reachable from the build sandbox. Parsers are written to their documented formats and tested on fixtures only. Check the first market-data run's log (`meta.update.sources` shows Yahoo or Stooq per ticker).
- Stooq is accepted only if its closes on the last stored days match the stored ones within 0.5%. A dividend-adjusted Stooq series is refused.
- The restatement of the refitted checkonchain history against the live record, over the last 15 days, is at most 0.0015 on score9 and 0.003 per indicator. It reaches 0.0075 on 2026-11-18, which is outside those 15 days.

## Round 3 — live == btRun at every rebalance-calendar alignment (residual trend trades)
- `tests/test_eqgate_multiday.js` now runs every sequence at all 3 alignments of the 3-day UTC rebalance calendar (end
  date shifted 0/1/2 days, forced trend pattern shifted with it), so it no longer passes or fails depending on the run date.
- Root cause 1 (`hldPlanRows`): on a risk-off "trend" day, a coin from the last full rebalance's residual base that had
  dropped out of today's RSPS allocation was left out of the plan table, so its trend-up BUY never appeared (banner said
  TRADE TODAY, list said "Already on target"). Fixed: trend-trade coins are always listed.
- Root cause 2 (`hldMarkRebalanced`): pressing "Mark rebalance done" after a residual trend trade or an early resize
  replaced the stored rebalance (date, floor state and residual base) with today's, whereas btRun keeps the base from
  the last FULL rebalance (a resize only moves the sleeve). Later trend trades before the next scheduled rebalance then
  used the wrong base (could buy a coin btRun would not, or miss one). Fixed: trend → nothing replaced; resize → sleeve
  only; full/flip → everything, as btRun.

### Live data & fixes — round 2 (review)

| # | What changed | Test |
|---|---|---|
| 1 | Every request the scheduler waits on has a timeout: `tFetch` in the RSPS module (abort + racing 8 s timer: tickers, Bybit, FX, SDCA feed, BTC cross-checks, list screen 15 s) and `withTimeout`/`tfetch` in `LIVE` (8 s APIs, 20 s for the ~1 MB same-origin files, 20–30 s for a whole ticker refresh). Watchdog: a tick busy for more than 180 s is cleared (`LV.err = 'update timed out'`) and the schedule continues; a late finisher cannot overwrite the state (token). | `test_round2` (never-settling fetch; stuck busy) |
| 2 | `sdca_history.json` is re-read only when `sdca_data.json` (`SDCA.feedAsof()`) already has a newer close than the loaded history (and at most every 10 min); both data files are fetched with `cache: 'no-cache'` (304 when unchanged), no `t=` cache-buster. `pmExpected()` uses the NYSE calendar of `scripts/pm-data.mjs` (holidays, observed days, Juneteenth, special closures) and waits for the ~00:45 UTC publication. | `test_round2` |
| 3 | `btRun` is now a generator underneath (`btRunGen`); `btRun()` drives it in one go (identical numbers, tested), `btRunAsync()` runs it in ~40 ms slices with the study's settings applied only inside a slice; `robBookAsync()` uses it (dynamic-rule schedule built once). The SDCA deep-dive's RSPS books and the fresh profile measurement run sliced; the deep-dive's own SDCA/metric loops yield every ~30 ms. Worst main-thread block measured in the node harness (perf_hooks event-loop delay): deep-dive Static ≈ 105–110 ms, Dynamic ≈ 250–270 ms, profile measurement ≈ 95 / 165 ms (was up to ~2.4 s). The remaining Dynamic peak is one simulated day that builds many pairwise RSI tables on first use (a quarter switch); not split further. | `test_round2` |
| 4 | One Binance ticker batch per tick (the SDCA prices reuse the Holdings batch if < 60 s old); AUD/USD at most hourly, shared across tabs/reloads (`localStorage live_fx_v1`), 20 min back-off after a failure; cross-tab lock (`live_close_lock_v1`): the first visible tab loads a new close, another tab waits until it is done (max 150 s) before its own recompute. | `test_round2`, `test_live_scheduler` (updated) |
| 5 | Auto-refresh 0 now only stops the periodic price ticks; a new UTC close is still detected (heartbeat and on becoming visible). | `test_round2` |
| 6 | RSPS `run()` mutex: concurrent calls share the run in progress; `run(true)` (universe switch) waits and runs again. | `test_round2` |
| 7 | SDLAB: a request during a compute re-runs once afterwards; during a new close the deep-dive is held and recomputed once after MTPI + RSPS have settled; the key no longer contains a 'live MTPI computed' flag. | `test_round2` |
| 8 | Labels say exactly what was run: in Dynamic mode the hybrid / RSPS "as you run it" rows are the Dynamic-list ones (the Static-list rows are marked "hindsight; not what you run"); Static mode's other rows are "reduced hindsight (lists re-rated monthly from today's coin pool)"; the SDCA pit score is "reduced-hindsight score"; tabs, tiles, verdict and method text follow. | `test_round2` |
| 9 | `scripts/pm-data.mjs`: Binance already fills a day Coin Metrics lacks (now tested: only that day, 2% cross-check kept); a Yahoo bar of an unfinished session (`regularMarketTime < currentTradingPeriod.regular.end`) is dropped; the weekday run moved from 22:41 to 23:41 UTC. | `tests/livedata/test_pm_append.mjs`, `test_workflows.mjs` |
| 10 | `pm_data.json` whose last date equals the embedded snapshot is not adopted; deep-dive selling phases end where the phase ends (score back at 0.50) and `c[6]` = % of the phase's starting holdings scheduled for sale, as in the snapshot. | `test_round2` |

## GRID proxy (Jan 2027) — context only, feeds no signal

| # | Change | Test |
|---|---|---|
| 1 | New GRID page + `grid.json`: free-data reconstruction of 42 Macro's GRID. Bottom-Up regime = signs of the 3-month change in real GDP YoY and core PCE YoY (CPI variant, smoothed nowcast, 3-month projection); proxy Risk Matrix of ~29 markets (volatility-scaled momentum "VAMS" calibrated to ~3% state changes / ~75% trending; per-regime directions re-estimated each January from data known then). | `tests/grid/test_grid.mjs`, `test_grid_page.mjs` |
| 2 | `scripts/grid-fetch.mjs` + `scripts/grid.mjs`, daily job `.github/workflows/grid.yml` (Tue–Sat 00:53 UTC + manual run). Fails safe: missing GDP/PCE or < 15 live markets leaves `grid.json` unchanged. | — |
| 3 | Self-checks vs 42 Macro's published numbers (US Bottom-Up row, 24 months; Risk Matrix 4 Dec 2026) and context-only backtests (BTC and S&P 500 100%/50% by risk-on/off, KISS replica) on upside/downside capture, Sharpe, Calmar, days to recover, return vs volatility. | — |
| 4 | `test_sdca_history`: seed end date no longer hard-coded (the daily job moves it forward). | `test_sdca_history` |
