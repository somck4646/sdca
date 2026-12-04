// Compacts the Robustness Factory results for the current universe spec into universe_robustness.json (read by the
// dashboard's Universe card). Usage: node scripts/universe-robustness.mjs <factory results dir> [out file]
// The factory runs on the research machine (real data); this file only reformats its outputs — no numbers are computed here.
import fs from 'node:fs'; import path from 'node:path';
import {CONFIG, configHash} from './universe.mjs';
const dir = process.argv[2] || '/home/claude/factory/results', out = process.argv[3] || path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'universe_robustness.json');
const F = JSON.parse(fs.readFileSync(path.join(dir, 'factory.json'), 'utf8')), S5 = JSON.parse(fs.readFileSync(path.join(dir, 'sec5.json'), 'utf8'));
const r4 = x => x == null || !isFinite(x) ? null : +(+x).toPrecision(4);
const SPEC_KEYS = ['cad','N','look','stat','minAge','buf','majors','alts','pegVol','dupCorr','dupTE'];
const spec = {}; for(const k of SPEC_KEYS) spec[k] = CONFIG[k];
const table = T => ({cols: T.cols, rows: T.rows.map(r => ({metric: r.name, k: r.k, values: r.xs.map(r4), marks: r.marks, cov: r4(r.cov)})), pass: (T.colPass || []).map(p => ({green: p.g, red: p.r, pass: p.pass})), avgCov: r4(T.avgCov)});
const E = F.evaluation;
const summary = [
  {test: 'Parameter (9 universe parameters)', score: E.parameter.score, cls: E.parameter.cls, strictPass: !!E.parameter.pass},
  {test: 'Parameter incl. RSPS context', score: E.parameterInclRSPS.score, cls: E.parameterInclRSPS.cls, strictPass: !!E.parameterInclRSPS.pass},
  {test: 'Exchange (start 2021-10-01)', score: E.exchange.score, cls: E.exchange.cls, strictPass: !!E.exchange.pass},
  {test: 'Timeframe (6 start dates)', score: E.timeframe.score, cls: E.timeframe.cls, strictPass: !!E.timeframe.pass},
  {test: 'Stress (profitable added years)', score: E.stress.score, cls: E.stress.cls, strictPass: !!E.stress.pass, note: 'pass = no wipe-out'}];
const params = F.paramSummary.perParam.map(p => { const steps = (F.param[p.k] && F.param[p.k].cols.length) || null; return {k: p.k, name: p.name, cov: r4(p.cov), steps, failSteps: p.nFail, passSteps: steps != null ? steps - p.nFail : null, pass: !!p.pass, context: !!p.ctx}; });
const pick = m => ({upCapture: r4(m.upM), downCapture: r4(m.downM), sharpe: r4(m.sharpe), calmar: r4(m.calmar), recoverDays: m.recDays, cagr: r4(m.cagr), vol: r4(m.vol), maxDD: r4(m.mdd), sortino: r4(m.sortino)});
const c = S5.cand.oos; const top = S5.cand.topCoins;
const J = {v: 1, date: '2026-12-04', spec, specHash: configHash(spec), source: 'Robustness Factory (research harness, real Binance data incl. delisted, Balanced RSPS settings), OOS 2024-01-01 → 2026-12-02 unless stated',
  verdict: 'FAIL (strict) — 1st class C of V on 3/4 tests',
  thresholds: {marks: F.rules, cls: 'C of V < 10% = 1st class, < 20% = 2nd, < 30% = 3rd, else Economy; stress: ≤ 1 unprofitable added year = 1st, 2 = 2nd, 3 = 3rd', strict: 'strict pass = every step / column passes (≥ 5/7 green, no red)'},
  summary, parameters: params,
  stress: F.stress.rows.map(r => ({start: r.start, equityMultiple: r4(r.mult), maxDD: r4(r.mdd), sharpe: r4(r.sharpe), calmar: r4(r.calmar), btcMultiple: r4(r.btcMult), addedYearProfitable: r.addedYearProfitable, wipeOut: !!r.wipe})),
  exchange: Object.assign({start: '2021-10-01'}, table(F['exchange_2021-10-01'])), timeframe: table(F.timeframe),
  withoutTop: {coins: top, all: pick(c.main), ['without ' + top[0]]: pick(c.noTop), ['without ' + top.join(' + ')]: pick(c.noTop2)},
  deflatedSharpe: {dsr: r4(S5.dsr.cand.dsr), trials: S5.dsr.cand.N, dsrWithAllHistory: r4(S5.dsr.candWithHistory.dsr), trialsWithAllHistory: S5.dsr.candWithHistory.N, sharpeAnn: r4(S5.dsr.cand.srAnn), sr0Ann: r4(S5.dsr.cand.sr0Ann)},
  note: 'Measured before the relisting rule (CONFIG.relistGap = 7) was added; that rule changes one quarter (2022-07-01, before the OOS window).'};
fs.writeFileSync(out, JSON.stringify(J, null, 1) + '\n'); console.log('wrote', out, 'spec', J.specHash);
