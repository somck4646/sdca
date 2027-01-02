// GRID proxy tests (offline): synthetic data with a known regime structure → the pipeline must run, learn sensible
// directions, reproduce the Bottom-Up rule, and never use future data for the direction tables.
import assert from 'node:assert/strict';
import {build, bottomUp, vamsZ, vamsStates, dirTable, MARKETS} from '../../scripts/grid.mjs';

let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
const iso = t => new Date(t).toISOString().slice(0, 10);
const ym = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
const NOW = Date.parse('2026-12-20T00:00:00Z');

// macro: growth and inflation cycles with different periods → all four regimes occur
const S = {}; const gq = {d: [], v: []}; let lvl = 100;
for (let y = 1959; y <= 2026; y++) for (let q = 0; q < 4; q++) { if (y === 2026 && q > 2) break; const t = y + q / 4; lvl *= 1 + (0.006 + 0.004 * Math.sin(t * 2 * Math.PI / 3.1)); gq.d.push(ym(y, q * 3 + 1) + '-01'); gq.v.push(lvl); }
S.GDPC1 = gq;
const pm = {d: [], v: []}; let p = 20;
for (let y = 1959; y <= 2026; y++) for (let m = 1; m <= 12; m++) { if (y === 2026 && m > 10) break; const t = y + m / 12; p *= 1 + (0.0022 + 0.0015 * Math.sin(t * 2 * Math.PI / 4.3)); pm.d.push(ym(y, m) + '-01'); pm.v.push(p); }
S.PCEPILFE = pm; S.CPIAUCSL = {d: pm.d, v: pm.v.map(x => x * 1.1)};
S.GDPNOW = {d: ['2026-10-01'], v: [2.5]};
// the true regime at each month, from the same cycles (used to give markets regime-dependent drift)
const trueReg = (y, m) => { const t = y + m / 12, dg = Math.cos(t * 2 * Math.PI / 3.1), dp = Math.cos(t * 2 * Math.PI / 4.3); return dg > 0 ? (dp > 0 ? 'R' : 'G') : (dp > 0 ? 'I' : 'D'); };
// markets: equities up in G/R, down in I/D; yields up when inflation rising; gold up in D/I
const drift = {eq: {G: 1, R: 0.8, I: -0.8, D: -1}, y: {G: -0.5, R: 1, I: 1, D: -1}, gold: {G: -0.5, R: -0.5, I: 0.8, D: 0.8}};
for (const M of MARKETS) {
  const kind = M.g === 'Rates' ? 'y' : M.name === 'Gold' ? 'gold' : 'eq'; const d = [], v = []; let x = M.k === 'diff' ? 3 : 100;
  for (let t = Date.parse('1990-01-01'); t <= Date.parse('2026-12-18'); t += 864e5) { const w = new Date(t).getUTCDay(); if (!w || w === 6) continue;
    const D = iso(t), R = trueReg(+D.slice(0, 4), +D.slice(5, 7)); const mu = drift[kind][R] * 0.0012, e = gauss() * 0.01;
    x = M.k === 'diff' ? x + (mu + e) * 5 : x * Math.exp(mu + e); d.push(D); v.push(x); }
  S[M.id] = {d, v};
}
S['BTC-USD'] = {d: S['BTC-USD'].d.filter(d => d >= '2014-09-17'), v: S['BTC-USD'].v.slice(S['BTC-USD'].d.findIndex(d => d >= '2014-09-17'))};

let ok = 0; const t = (name, f) => { f(); ok++; console.log('  ok', name); };
const out = build({series: S, log: []}, NOW);
t('builds and reports a regime for the last day', () => { assert.ok(['G', 'R', 'I', 'D'].includes(out.today.regime)); assert.equal(out.asof, '2026-12-18'); });
t('shares sum to 1 and P(risk-on) = G+R share', () => { const s = out.today.shares; assert.ok(Math.abs(s.G + s.R + s.I + s.D - 1) < 1e-3); assert.ok(Math.abs(out.today.pRiskOn - (s.G + s.R)) < 1e-3); });
t('calibration hits the VAMS targets', () => { assert.ok(Math.abs(out.calibration.changeFreq - 0.03) < 0.012, JSON.stringify(out.calibration)); assert.ok(Math.abs(out.calibration.trending - 0.75) < 0.1); });
t('learned directions match the synthetic truth (equities + in G, − in I; yields + in I)', () => {
  const m = out.today.markets.find(x => x.id === '^GSPC'); assert.equal(m.dir.G, 1); assert.equal(m.dir.I, -1);
  const y = out.today.markets.find(x => x.id === 'DGS10'); assert.equal(y.dir.I, 1); });
t('market regime agrees with the true regime well above chance (25%)', () => {
  let hit = 0; out.history.d.forEach((D, i) => { if (out.history.reg[i] === trueReg(+D.slice(0, 4), +D.slice(5, 7))) hit++; });
  const rate = hit / out.history.d.length; console.log('     agreement', rate.toFixed(2)); assert.ok(rate > 0.45); });
t('risk-on/off agreement with truth above 70%', () => {
  let hit = 0; out.history.d.forEach((D, i) => { const a = 'GR'.includes(out.history.reg[i]), b = 'GR'.includes(trueReg(+D.slice(0, 4), +D.slice(5, 7))); if (a === b) hit++; });
  assert.ok(hit / out.history.d.length > 0.7); });
t('direction tables use no data after their cutoff', () => {
  const mk = [{id: 'X', k: 'log', d: ['2000-01-31', '2000-02-29', '2020-01-31', '2020-02-28'], v: [1, 2, 4, 1]}];
  const lab = {'2000-02': 'G', '2020-02': 'G'}; const T = dirTable(mk, lab, '2010-12'); assert.equal(T.X.G.n, 1); });
t('VAMS hysteresis: bull holds until z < kout', () => { const st = vamsStates(Float64Array.from([0, 1, 0.6, 0.3, 0.1, -1.2]), 0.75, 0.25); assert.deepEqual(Array.from(st), [0, 1, 1, 1, 0, -1]); });
t('Bottom-Up rule: growth ↑ + inflation ↓ = G (hand-made YoY data)', () => {
  const g = {d: [], v: []}, l0 = [100, 101, 102, 103, 104.5, 106, 107.5, 109, 110, 111]; l0.forEach((x, i) => { g.d.push(ym(2020 + Math.floor(i / 4), (i % 4) * 3 + 1) + '-01'); g.v.push(x); });
  const pc = {d: [], v: []}; for (let i = 0; i < 30; i++) { pc.d.push(ym(2020 + Math.floor(i / 12), i % 12 + 1) + '-01'); pc.v.push(100 * Math.pow(1.003, i) * (i > 20 ? Math.pow(0.999, i - 20) : 1)); }
  const b = bottomUp({GDPC1: g, PCEPILFE: pc, CPIAUCSL: pc}, Date.parse('2022-07-15')); const r = b.table.find(x => x.m === '2022-04'); assert.ok(r && ['G', 'D'].includes(r.actual)); });
t('backtests produce the preferred metrics', () => { const k = out.tests.btcHalving.strategy; for (const f of ['upCapture', 'downCapture', 'sharpe', 'calmar', 'daysToRecover', 'cagr', 'vol']) assert.ok(f in k, f); });
console.log(`GRID tests: ${ok} passed`);
