// GRID proxy — a free-data reconstruction of 42 Macro's GRID process (research/context only; it sets no signal).
//
//  1. Bottom-Up Macro Regime (economy, monthly). Growth = sign of the 3-month change in real GDP YoY; inflation = sign of
//     the 3-month change in core PCE YoY (headline CPI as a switchable alternative). G = growth up / inflation down,
//     R = both up, I = growth down / inflation up, D = both down. "actual" uses published quarterly GDP (each quarter's YoY
//     repeated for its 3 months — the rule reproduces 42 Macro's own "Bottom-Up Macro Regime" row); "nowcast" uses a
//     smoothed monthly GDP YoY (quarterly YoY interpolated between mid-quarter months, then the NY Fed Weekly Economic
//     Index, bias-adjusted, and Atlanta Fed GDPNow for the open quarter). Plus a simple 3-month projection.
//  2. Top-Down Market Regime (Risk Matrix, daily). ~29 markets each get a proxy VAMS state (bull/neutral/bear) from a
//     volatility-scaled multi-horizon momentum z-score with hysteresis, calibrated so states change on ~3% of days and
//     trend ~75% of the time (42 Macro's own diagnostics). Each market's expected direction in each regime comes from its
//     monthly returns during past "actual" regimes (|t| > 1, ≥ 24 months), re-estimated every January from data that was
//     known by then (no look-ahead). A market votes for every regime its state matches; neutral votes for none. Share_k =
//     votes_k / all votes; Market Regime = most votes (ties keep yesterday's); P(risk-on) = (G+R)/all.
//  Writes grid.json for the dashboard's GRID page. `node scripts/grid.mjs [raw.json]` uses a saved download instead of
//  fetching (research / tests).
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const MARKETS = [
  {id: '^GSPC', name: 'S&P 500', g: 'Equities', k: 'log'},
  {id: '^NDX', name: 'Nasdaq 100', g: 'Equities', k: 'log'},
  {id: '^RUT', name: 'Russell 2000', g: 'Equities', k: 'log'},
  {id: '^N225', name: 'Nikkei 225', g: 'Equities', k: 'log'},
  {id: '^STOXX50E', name: 'Euro Stoxx 50', g: 'Equities', k: 'log'},
  {id: '000001.SS', name: 'Shanghai Composite', g: 'Equities', k: 'log'},
  {id: 'EEM', name: 'Emerging markets (EEM)', g: 'Equities', k: 'log'},
  {id: 'VIXCLS', name: 'VIX', g: 'Volatility', k: 'log'},
  {id: '^MOVE', name: 'MOVE (Treasury vol)', g: 'Volatility', k: 'log'},
  {id: 'DCOILBRENTEU', name: 'Brent crude', g: 'Commodities', k: 'log'},
  {id: 'GC=F', name: 'Gold', g: 'Commodities', k: 'log'},
  {id: 'HG=F', name: 'Copper', g: 'Commodities', k: 'log'},
  {id: 'DBA', name: 'Agriculture (DBA)', g: 'Commodities', k: 'log'},
  {id: 'DBB', name: 'Base metals (DBB)', g: 'Commodities', k: 'log'},
  {id: 'BTC-USD', name: 'Bitcoin', g: 'Commodities', k: 'log'},
  {id: 'DX-Y.NYB', name: 'US dollar (DXY)', g: 'FX', k: 'log', alt: 'DTWEXBGS'},
  {id: 'DEXUSAL', name: 'AUD/USD', g: 'FX', k: 'log'},
  {id: 'DEXUSEU', name: 'EUR/USD', g: 'FX', k: 'log'},
  {id: 'DEXUSUK', name: 'GBP/USD', g: 'FX', k: 'log'},
  {id: 'DEXSZUS', name: 'USD/CHF', g: 'FX', k: 'log'},
  {id: 'DEXCHUS', name: 'USD/CNY', g: 'FX', k: 'log'},
  {id: 'DEXJPUS', name: 'USD/JPY', g: 'FX', k: 'log'},
  {id: 'DGS2', name: 'US 2-year yield', g: 'Rates', k: 'diff'},
  {id: 'DGS10', name: 'US 10-year yield', g: 'Rates', k: 'diff'},
  {id: 'DGS30', name: 'US 30-year yield', g: 'Rates', k: 'diff'},
  {id: 'DFII10', name: 'US 10-year real yield', g: 'Rates', k: 'diff'},
  {id: 'T10YIE', name: 'US 10-year breakeven', g: 'Rates', k: 'diff'},
  {id: 'BAMLH0A0HYM2', name: 'US high-yield spread', g: 'Credit', k: 'diff', ratio: ['HYG', 'IEF'], ratioName: 'High yield vs Treasurys (HYG/IEF)'},
  {id: 'BAMLC0A0CM', name: 'US investment-grade spread', g: 'Credit', k: 'diff', ratio: ['LQD', 'IEF'], ratioName: 'Investment grade vs Treasurys (LQD/IEF)'},
];
export const REG = ['G', 'R', 'I', 'D'];
export const CFG = {
  infl: 'PCEPILFE', inflAlt: 'CPIAUCSL', lookbacks: [21, 63, 126], volLen: 63,
  target: {changeFreq: 0.03, trending: 0.75}, calibEnd: '2012-12-31',
  minRegimeMonths: 24, tMin: 1, matrixStart: '2000-01-03', stale: 10,
};

// ── date helpers (UTC, ISO strings) ──
const ms = d => Date.parse(d + 'T00:00:00Z');
const iso = t => new Date(t).toISOString().slice(0, 10);
const addDays = (d, n) => iso(ms(d) + n * 864e5);
const ym = d => d.slice(0, 7);
const ymAdd = (m, n) => { const y = +m.slice(0, 4), mo = +m.slice(5, 7) - 1 + n; const Y = y + Math.floor(mo / 12), M = ((mo % 12) + 12) % 12; return `${Y}-${String(M + 1).padStart(2, '0')}`; };
const ymDiff = (a, b) => (+a.slice(0, 4) - +b.slice(0, 4)) * 12 + (+a.slice(5, 7) - +b.slice(5, 7));
const qStart = m => ymAdd(m.slice(0, 4) + '-01', Math.floor((+m.slice(5, 7) - 1) / 3) * 3);
const r2 = x => (Number.isFinite(x) ? Math.round(x * 100) / 100 : null);
const r4 = x => (Number.isFinite(x) ? Math.round(x * 1e4) / 1e4 : null);
const regimeOf = (g, p) => (g > 0 ? (p > 0 ? 'R' : 'G') : (p > 0 ? 'I' : 'D'));

// ── 1. Bottom-Up Macro Regime ──
function monthlyMap(s) { const o = {}; if (s) s.d.forEach((d, i) => { o[ym(d)] = s.v[i]; }); return o; }
function yoyMonthly(s) { const m = monthlyMap(s), o = {}; for (const k of Object.keys(m)) { const p = m[ymAdd(k, -12)]; if (p > 0) o[k] = (m[k] / p - 1) * 100; } return o; }
function weiMonthly(s) { const a = {}; if (s) s.d.forEach((d, i) => { const k = ym(d); (a[k] = a[k] || []).push(s.v[i]); }); const o = {}; for (const k in a) o[k] = a[k].reduce((x, y) => x + y, 0) / a[k].length; return o; }
// sign of 3-month changes → regimes; a change of exactly 0 keeps the previous direction
function regimes(months, G, P) {
  const out = {}; let gd = 0, pd = 0;
  for (const m of months) {
    const g0 = G[m], g3 = G[ymAdd(m, -3)], p0 = P[m], p3 = P[ymAdd(m, -3)];
    if (![g0, g3, p0, p3].every(Number.isFinite)) continue;
    const dg = g0 - g3, dp = p0 - p3; if (Math.abs(dg) > 1e-9) gd = Math.sign(dg); if (Math.abs(dp) > 1e-9) pd = Math.sign(dp);
    if (gd && pd) out[m] = regimeOf(gd, pd);
  }
  return out;
}
export function bottomUp(S, now) {
  const gdp = S.GDPC1; if (!gdp || !S[CFG.infl]) throw new Error('Bottom-Up GRID needs GDPC1 and ' + CFG.infl);
  const q = {}; gdp.d.forEach((d, i) => { q[ym(d)] = gdp.v[i]; });           // quarter-start month → level
  const qs = Object.keys(q).sort(), lastQ = qs.at(-1);
  const qYoY = {}; for (const k of qs) { const p = q[ymAdd(k, -12)]; if (p > 0) qYoY[k] = (q[k] / p - 1) * 100; }
  // open quarter(s) from GDPNow (SAAR % q/q): level = previous level × (1 + g)^(1/4)
  const nowQ = {}; const gn = S.GDPNOW;
  if (gn) gn.d.forEach((d, i) => { const k = qStart(ym(d)); if (k > lastQ) nowQ[k] = gn.v[i]; });
  let lvl = q[lastQ], k = ymAdd(lastQ, 3); const nowcastQ = [];
  while (nowQ[k] != null) { lvl = lvl * Math.pow(1 + nowQ[k] / 100, 0.25); const p = q[ymAdd(k, -12)]; if (p > 0) { qYoY[k] = (lvl / p - 1) * 100; nowcastQ.push(k); } q[k] = lvl; k = ymAdd(k, 3); }
  const inf = yoyMonthly(S[CFG.infl]), infAlt = yoyMonthly(S[CFG.inflAlt]);
  const lastInf = Object.keys(inf).sort().at(-1);
  const curM = ym(iso(now));
  const months = []; for (let m = '1961-01'; m <= curM; m = ymAdd(m, 1)) months.push(m);
  // actual (step): each month takes its quarter's YoY
  const gA = {}; for (const m of months) { const v = qYoY[qStart(m)]; if (v != null) gA[m] = v; }
  // smoothed: quarterly YoY at the quarter's middle month, linear in between; after the last point, bias-adjusted WEI
  const gS = {}; const mids = Object.keys(qYoY).sort().map(k2 => ymAdd(k2, 1));
  for (let i = 0; i + 1 < mids.length; i++) { const a = mids[i], b = mids[i + 1], va = qYoY[ymAdd(a, -1)], vb = qYoY[ymAdd(b, -1)], n = ymDiff(b, a);
    for (let j = 0; j < n; j++) gS[ymAdd(a, j)] = va + (vb - va) * j / n; }
  gS[mids.at(-1)] = qYoY[ymAdd(mids.at(-1), -1)];
  const wei = weiMonthly(S.WEI); let weiBias = null;
  { const diffs = []; for (const k2 of Object.keys(qYoY).sort().slice(-12)) { const w = [0, 1, 2].map(j => wei[ymAdd(k2, j)]).filter(Number.isFinite); if (w.length === 3 && !nowcastQ.includes(k2)) diffs.push(w.reduce((x, y) => x + y, 0) / 3 - qYoY[k2]); }
    if (diffs.length >= 4) weiBias = diffs.slice(-8).reduce((x, y) => x + y, 0) / diffs.slice(-8).length; }
  for (let m = ymAdd(mids.at(-1), 1); m <= curM; m = ymAdd(m, 1)) { if (weiBias != null && wei[m] != null) gS[m] = wei[m] - weiBias; else if (gS[ymAdd(m, -1)] != null && m <= lastInf) gS[m] = gS[ymAdd(m, -1)]; }
  const upto = months.filter(m => m <= lastInf);
  const actual = regimes(upto, gA, inf), nowcast = regimes(upto, gS, inf), actualCPI = regimes(upto, gA, infAlt);
  // simple projection (3 months past the last inflation print): inflation index grows at its trailing 6-month average;
  // GDP grows at the open quarter's GDPNow rate, then at its trailing 8-quarter average q/q
  const fc = [];
  { const I = monthlyMap(S[CFG.infl]); const mk = Object.keys(I).sort(); const l = mk.at(-1);
    const mom = Math.pow(I[l] / I[ymAdd(l, -6)], 1 / 6); const Ip = {...I}; for (let j = 1; j <= 3; j++) Ip[ymAdd(l, j)] = Ip[ymAdd(l, j - 1)] * mom;
    const infP = {}; for (const m of Object.keys(Ip)) { const p = Ip[ymAdd(m, -12)]; if (p > 0) infP[m] = (Ip[m] / p - 1) * 100; }
    const qq = Object.keys(q).sort(); const gq = Math.pow(q[qq.at(-1)] / q[qq.at(-9)], 1 / 8);
    const qP = {...q}; let kk = ymAdd(qq.at(-1), 3); while (kk <= ymAdd(l, 3)) { qP[kk] = qP[ymAdd(kk, -3)] * gq; kk = ymAdd(kk, 3); }
    const gP = {}; for (const m2 of months.concat([1, 2, 3].map(j => ymAdd(curM, j)))) { const a = qP[qStart(m2)], p = qP[ymAdd(qStart(m2), -12)]; if (a > 0 && p > 0) gP[m2] = (a / p - 1) * 100; }
    const fm = [1, 2, 3].map(j => ymAdd(l, j)); const rr = regimes(Object.keys(gP).sort().filter(m2 => m2 <= fm.at(-1)), gP, infP);
    for (const m2 of fm) fc.push({m: m2, regime: rr[m2] || null, gdpYoY: r2(gP[m2]), inflYoY: r2(infP[m2])}); }
  const tail = upto.slice(-36);
  return {
    lastInflMonth: lastInf, lastGdpQuarter: lastQ, nowcastQuarters: nowcastQ, weiBias: r2(weiBias),
    table: tail.map(m => ({m, gdpYoY: r2(gA[m]), gdpSmooth: r2(gS[m]), inflYoY: r2(inf[m]), cpiYoY: r2(infAlt[m]), actual: actual[m] || null, nowcast: nowcast[m] || null, actualCPI: actualCPI[m] || null})),
    forecast: fc, labels: actual,
  };
}

// ── 2. VAMS proxy ──
export function vamsZ(v, kind) {
  const n = v.length, r = new Float64Array(n), Z = new Float64Array(n).fill(NaN);
  for (let i = 1; i < n; i++) r[i] = kind === 'log' ? Math.log(v[i] / v[i - 1]) : v[i] - v[i - 1];
  const S = new Float64Array(n), S2 = new Float64Array(n);
  for (let i = 1; i < n; i++) { S[i] = S[i - 1] + r[i]; S2[i] = S2[i - 1] + r[i] * r[i]; }
  const V = CFG.volLen, Lmax = Math.max(...CFG.lookbacks);
  for (let i = Lmax + 1; i < n; i++) {
    const s = S[i] - S[i - V], s2 = S2[i] - S2[i - V], mean = s / V, sd = Math.sqrt(Math.max(0, s2 / V - mean * mean));
    if (!(sd > 1e-12)) { Z[i] = 0; continue; }
    let z = 0; for (const L of CFG.lookbacks) z += (S[i] - S[i - L]) / (sd * Math.sqrt(L));
    Z[i] = z / CFG.lookbacks.length;
  }
  return Z;
}
export function vamsStates(Z, kin, kout) {
  const st = new Int8Array(Z.length); let s = 0;
  for (let i = 0; i < Z.length; i++) {
    const z = Z[i]; if (!Number.isFinite(z)) { st[i] = 0; continue; }
    if (s === 1 && z < kout) s = 0; else if (s === -1 && z > -kout) s = 0;
    if (s === 0) s = z > kin ? 1 : z < -kin ? -1 : 0;
    st[i] = s;
  }
  return st;
}
function vamsStats(Z, st, d, end) {
  let n = 0, ch = 0, tr = 0;
  for (let i = 1; i < Z.length; i++) { if (!Number.isFinite(Z[i]) || !Number.isFinite(Z[i - 1]) || d[i] > end) continue; n++; if (st[i] !== st[i - 1]) ch++; if (st[i] !== 0) tr++; }
  return n > 250 ? {changeFreq: ch / n, trending: tr / n} : null;
}
const median = a => { const b = [...a].sort((x, y) => x - y); return b.length ? (b.length % 2 ? b[(b.length - 1) / 2] : (b[b.length / 2 - 1] + b[b.length / 2]) / 2) : NaN; };
export function calibrate(mk) {
  let best = null;
  for (let kin = 0.3; kin <= 1.6001; kin += 0.05) for (let kout = 0; kout < kin - 0.05; kout += 0.05) {
    const cf = [], tr = [];
    for (const m of mk) { const s = vamsStats(m.Z, vamsStates(m.Z, kin, kout), m.d, CFG.calibEnd); if (s) { cf.push(s.changeFreq); tr.push(s.trending); } }
    if (cf.length < 5) continue;
    const c = median(cf), t = median(tr), loss = ((c - CFG.target.changeFreq) / CFG.target.changeFreq) ** 2 + ((t - CFG.target.trending) / 0.25) ** 2;
    if (!best || loss < best.loss) best = {kin: r2(kin), kout: r2(kout), changeFreq: r4(c), trending: r4(t), loss: r4(loss), markets: cf.length};
  }
  return best;
}

// ── 3. market set, direction tables, Risk Matrix ──
function buildMarkets(S, log) {
  const out = [];
  for (const M of MARKETS) {
    let s = S[M.id], id = M.id, name = M.name, k = M.k;
    if (M.ratio && (!s || s.d[0] > '2010-01-01')) {             // ICE spread history on FRED is short → ETF ratio instead
      const [a, b] = M.ratio.map(x => S[x]);
      if (a && b) { const mb = new Map(b.d.map((d, i) => [d, b.v[i]])); const d = [], v = [];
        a.d.forEach((x, i) => { const w = mb.get(x); if (w > 0 && a.v[i] > 0) { d.push(x); v.push(a.v[i] / w); } });
        s = {d, v}; id = M.ratio.join('/'); name = M.ratioName; k = 'log'; log.push(M.id + ' history too short: using ' + id); }
    }
    if (!s && M.alt && S[M.alt]) { s = S[M.alt]; id = M.alt; log.push(M.id + ' missing: using ' + M.alt); }
    if (!s || s.d.length < 300) { log.push(M.name + ': no usable data, left out'); continue; }
    out.push({id, name, g: M.g, k, d: s.d, v: s.v, Z: vamsZ(s.v, k)});
  }
  return out;
}
function monthEnd(m) { const o = {}; m.d.forEach((d, i) => { o[ym(d)] = m.v[i]; }); return o; }
export function dirTable(mk, labels, cutoff) {
  const T = {};
  for (const m of mk) {
    const me = monthEnd(m), ks = Object.keys(me).sort(); const acc = {G: [], R: [], I: [], D: []};
    for (let i = 1; i < ks.length; i++) { const k = ks[i]; if (k > cutoff || ymDiff(k, ks[i - 1]) !== 1) continue; const L = labels[k]; if (!L) continue;
      acc[L].push(m.k === 'log' ? Math.log(me[k] / me[ks[i - 1]]) : me[k] - me[ks[i - 1]]); }
    T[m.id] = {};
    for (const R of REG) { const a = acc[R], n = a.length; if (n < CFG.minRegimeMonths) { T[m.id][R] = {dir: 0, n, t: null, ann: null}; continue; }
      const mean = a.reduce((x, y) => x + y, 0) / n, sd = Math.sqrt(a.reduce((x, y) => x + (y - mean) ** 2, 0) / (n - 1)), t = sd > 0 ? mean / (sd / Math.sqrt(n)) : 0;
      T[m.id][R] = {dir: t > CFG.tMin ? 1 : t < -CFG.tMin ? -1 : 0, n, t: r2(t), ann: r4(mean * 12)}; }
  }
  return T;
}
const weekdays = (a, b) => { const o = []; for (let t = ms(a); t <= ms(b); t += 864e5) { const w = new Date(t).getUTCDay(); if (w && w < 6) o.push(iso(t)); } return o; };
export function riskMatrix(mk, labels, cal) {
  for (const m of mk) m.st = vamsStates(m.Z, cal.kin, cal.kout);
  const last = mk.reduce((a, m) => (m.d.at(-1) > a ? m.d.at(-1) : a), '');
  const days = weekdays(CFG.matrixStart, last);
  const tables = {}; const tab = y => (tables[y] = tables[y] || dirTable(mk, labels, `${y - 1}-08`));
  const ptr = mk.map(() => 0);
  const out = {d: [], reg: [], sums: [], pOn: [], share: [], n: []}; let prev = null; const leads = [];
  for (const D of days) {
    const T = tab(+D.slice(0, 4)); const s = {G: 0, R: 0, I: 0, D: 0}; let live = 0;
    mk.forEach((m, j) => { while (ptr[j] + 1 < m.d.length && m.d[ptr[j] + 1] <= D) ptr[j]++; const i = ptr[j];
      if (m.d[i] > D || ms(D) - ms(m.d[i]) > CFG.stale * 864e5 || !Number.isFinite(m.Z[i])) return; live++;
      const st = m.st[i]; if (!st) return; for (const R of REG) if (T[m.id][R].dir === st) s[R]++; });
    const tot = s.G + s.R + s.I + s.D; if (live < 12) continue;
    let reg = prev; const mx = Math.max(s.G, s.R, s.I, s.D);
    if (tot > 0) { const top = REG.filter(R => s[R] === mx); reg = top.length === 1 || !top.includes(prev) ? top[0] : prev; }
    if (!reg) continue; prev = reg;
    const lead = tot ? mx / tot : 0; leads.push(lead);
    out.d.push(D); out.reg.push(reg); out.sums.push([s.G, s.R, s.I, s.D]); out.pOn.push(tot ? (s.G + s.R) / tot : 0.5); out.share.push(lead); out.n.push(live);
  }
  // strength = percentile of today's leading share among all earlier days
  const sorted = [...leads].sort((a, b) => a - b); const lastLead = leads.at(-1);
  let lo = 0, hi = sorted.length; while (lo < hi) { const md = (lo + hi) >> 1; if (sorted[md] < lastLead) lo = md + 1; else hi = md; }
  out.strength = sorted.length ? lo / sorted.length : null; out.tables = tables;
  return out;
}

// ── 4. context-only backtests (signals lagged one day) ──
function seriesOn(days, s) { const o = new Float64Array(days.length).fill(NaN); let j = 0; days.forEach((D, i) => { while (j + 1 < s.d.length && s.d[j + 1] <= D) j++; if (s.d[j] <= D) o[i] = s.v[j]; }); return o; }
export function metrics(days, eq, bench) {
  const n = eq.length, yrs = (ms(days[n - 1]) - ms(days[0])) / (365.25 * 864e5);
  const rets = []; for (let i = 1; i < n; i++) rets.push(eq[i] / eq[i - 1] - 1);
  const mean = rets.reduce((a, b) => a + b, 0) / rets.length, sd = Math.sqrt(rets.reduce((a, b) => a + (b - mean) ** 2, 0) / (rets.length - 1));
  const ppy = rets.length / yrs, cagr = Math.pow(eq[n - 1] / eq[0], 1 / yrs) - 1, vol = sd * Math.sqrt(ppy);
  let pk = eq[0], pkI = 0, mdd = 0, mddPk = 0, mddTr = 0;
  for (let i = 0; i < n; i++) { if (eq[i] > pk) { pk = eq[i]; pkI = i; } const dd = eq[i] / pk - 1; if (dd < mdd) { mdd = dd; mddPk = pkI; mddTr = i; } }
  let rec = null; for (let i = mddTr; i < n; i++) if (eq[i] >= eq[mddPk]) { rec = Math.round((ms(days[i]) - ms(days[mddTr])) / 864e5); break; }
  const o = {cagr: r4(cagr), vol: r4(vol), sharpe: r2(mean / sd * Math.sqrt(ppy)), maxDD: r4(mdd), calmar: r2(mdd < 0 ? cagr / -mdd : null), daysToRecover: rec, retOverVol: r2(cagr / vol)};
  if (bench) { // monthly upside / downside capture vs the benchmark
    const mE = {}, mB = {}; days.forEach((D, i) => { mE[ym(D)] = eq[i]; mB[ym(D)] = bench[i]; }); const ks = Object.keys(mE).sort();
    let up = [0, 0, 0], dn = [0, 0, 0];
    for (let i = 1; i < ks.length; i++) { const re = mE[ks[i]] / mE[ks[i - 1]] - 1, rb = mB[ks[i]] / mB[ks[i - 1]] - 1; if (rb > 0) { up[0] += re; up[1] += rb; up[2]++; } else if (rb < 0) { dn[0] += re; dn[1] += rb; dn[2]++; } }
    o.upCapture = r2(up[1] ? up[0] / up[1] : null); o.downCapture = r2(dn[1] ? dn[0] / dn[1] : null);
  }
  return o;
}
export function backtests(mx, S, mk, cal) {
  const res = {}; const idx = new Map(mx.d.map((d, i) => [d, i]));
  const run = (start, assets, weightFn, benchFn) => {
    const days = mx.d.filter(d => d >= start); const px = assets.map(a => seriesOn(days, a));
    const eq = [1], bench = [1]; let w = null;
    for (let i = 1; i < days.length; i++) {
      const j = idx.get(days[i - 1]); w = weightFn(j, i - 1);          // decided on yesterday's close
      let r = 0; px.forEach((p, a) => { if (p[i] > 0 && p[i - 1] > 0) r += w[a] * (p[i] / p[i - 1] - 1); }); eq.push(eq[i - 1] * (1 + r));
      bench.push(bench[i - 1] * (1 + benchFn(px, i)));
    }
    return {days, eq, bench};
  };
  const on = j => (mx.reg[j] === 'G' || mx.reg[j] === 'R');
  const vm = id => mk.find(m => m.id === id);
  const stateOn = (m, D) => { if (!m) return 1; let lo = 0, hi = m.d.length - 1; if (m.d[0] > D) return 0; while (lo < hi) { const md = (lo + hi + 1) >> 1; if (m.d[md] <= D) lo = md; else hi = md - 1; } return m.st[lo]; };
  const size = st => (st === 1 ? 1 : st === 0 ? 0.5 : 0);
  // a) Bitcoin: 100% in risk-on, 50% in risk-off vs buy-and-hold
  if (S['BTC-USD']) { const R = run('2015-06-01', [S['BTC-USD']], j => [on(j) ? 1 : 0.5], (p, i) => p[0][i] / p[0][i - 1] - 1);
    res.btcHalving = {label: 'Bitcoin: 100% risk-on / 50% risk-off', from: R.days[0], strategy: metrics(R.days, R.eq, R.bench), buyHold: metrics(R.days, R.bench, R.bench)}; }
  // b) S&P 500 since 2000: 100% risk-on / 50% risk-off
  if (S['^GSPC']) { const R = run('2000-06-01', [S['^GSPC']], j => [on(j) ? 1 : 0.5], (p, i) => p[0][i] / p[0][i - 1] - 1);
    res.spxHalving = {label: 'S&P 500: 100% risk-on / 50% risk-off', from: R.days[0], strategy: metrics(R.days, R.eq, R.bench), buyHold: metrics(R.days, R.bench, R.bench)}; }
  // c) KISS replica: regime targets (60/30/10, risk-off 30/30 or 15/5) × proxy VAMS sizing (100/50/0), rest cash (0%)
  if (S['^GSPC'] && S['GC=F'] && S['BTC-USD']) {
    const ids = ['^GSPC', 'GC=F', 'BTC-USD'], ms3 = ids.map(vm);
    const R = run('2015-06-01', ids.map(i => S[i]), (j, i) => { const reg = mx.reg[j], D = mx.d[j]; const t = reg === 'G' || reg === 'R' ? [0.6, 0.3, 0.1] : reg === 'I' ? [0.3, 0.15, 0.05] : [0.3, 0.3, 0.05];
      return t.map((x, a) => x * size(stateOn(ms3[a], D))); }, (p, i) => [0.6, 0.3, 0.1].reduce((s, w, a) => s + w * (p[a][i] / p[a][i - 1] - 1), 0));
    res.kiss = {label: 'KISS replica (S&P 500 / gold / Bitcoin) vs 60/30/10 buy-and-hold', from: R.days[0], strategy: metrics(R.days, R.eq, R.bench), buyHold: metrics(R.days, R.bench, R.bench)}; }
  return res;
}

// ── 5. checks against 42 Macro's published numbers (Around The Horn, 4 Dec 2026, slide 53 US "Bottom-Up Macro Regime") ──
export const SLIDE53 = {'2024-10': 'I', '2024-11': 'D', '2024-12': 'I', '2025-01': 'D', '2025-02': 'D', '2025-03': 'D', '2025-04': 'G', '2025-05': 'G', '2025-06': 'R',
  '2025-07': 'R', '2025-08': 'R', '2025-09': 'G', '2025-10': 'D', '2025-11': 'D', '2025-12': 'I', '2026-01': 'R', '2026-02': 'R', '2026-03': 'R', '2026-04': 'I', '2026-05': 'I',
  '2026-06': 'D', '2026-07': 'G', '2026-08': 'G', '2026-09': 'R'};
export const KNOWN_MARKET = [{d: '2026-12-04', regime: 'I', pRiskOn: 0.32, src: '42 Macro Risk Matrix, Around The Horn 4 Dec 2026'}];

// ── build ──
export function build(raw, now = Date.now()) {
  const S = raw.series, log = [...(raw.log || [])];
  const bu = bottomUp(S, now);
  const mk = buildMarkets(S, log);
  const cal = calibrate(mk);
  const mx = riskMatrix(mk, bu.labels, cal);
  const L = mx.d.length - 1, D = mx.d[L], T = mx.tables[+D.slice(0, 4)];
  const today = {date: D, regime: mx.reg[L], sums: Object.fromEntries(REG.map((R, i) => [R, mx.sums[L][i]])), pRiskOn: r4(mx.pOn[L]), strength: r4(mx.strength), live: mx.n[L],
    markets: mk.map(m => { let i = m.d.length - 1; while (i > 0 && m.d[i] > D) i--; const st = m.st[i];
      return {id: m.id, name: m.name, g: m.g, last: m.d[i], z: r2(m.Z[i]), state: st, dir: Object.fromEntries(REG.map(R => [R, T[m.id][R].dir])), t: Object.fromEntries(REG.map(R => [R, T[m.id][R].t])),
        votes: st ? REG.filter(R => T[m.id][R].dir === st) : []}; })};
  const tot = REG.reduce((a, R) => a + today.sums[R], 0); today.shares = Object.fromEntries(REG.map(R => [R, r4(tot ? today.sums[R] / tot : 0)]));
  // flips between risk-on and risk-off per year (excluding flips reversed within 15 trading days, as 42 Macro counts them)
  const ro = mx.reg.map(r => (r === 'G' || r === 'R' ? 1 : 0)); const flips = []; for (let i = 1; i < ro.length; i++) if (ro[i] !== ro[i - 1]) flips.push(i);
  const durable = flips.filter((f, k) => !(flips[k + 1] != null && flips[k + 1] - f < 15) && !(k > 0 && f - flips[k - 1] < 15));
  const yrs = (ms(mx.d.at(-1)) - ms(mx.d[0])) / (365.25 * 864e5);
  const s53 = Object.entries(SLIDE53).map(([m, r]) => ({m, theirs: r, ours: bu.labels[m] || null}));
  const checks = {
    slide53: {months: s53.length, match: s53.filter(x => x.ours === x.theirs).length, rows: s53, note: 'Our regimes use today\'s (revised) FRED data; 42 Macro used the data as published at the time.'},
    known: KNOWN_MARKET.map(k => { const i = mx.d.indexOf(k.d); return {...k, ours: i >= 0 ? mx.reg[i] : null, oursPRiskOn: i >= 0 ? r4(mx.pOn[i]) : null, oursSums: i >= 0 ? mx.sums[i] : null}; }),
    flipsPerYear: r2(durable.length / yrs), rawFlipsPerYear: r2(flips.length / yrs),
    timeInRegime: Object.fromEntries(REG.map(R => [R, r4(mx.reg.filter(x => x === R).length / mx.reg.length)])),
  };
  // compact history for the page: regime letters + P(risk-on) in whole percent
  const hist = {start: mx.d[0], d: mx.d, reg: mx.reg.join(''), pOn: mx.pOn.map(x => Math.round(x * 100))};
  return {v: 1, built: new Date(now).toISOString(), asof: D, config: {...CFG, markets: mk.map(m => m.id)}, calibration: cal,
    bottomUp: {lastInflMonth: bu.lastInflMonth, lastGdpQuarter: bu.lastGdpQuarter, nowcastQuarters: bu.nowcastQuarters, weiBias: bu.weiBias, table: bu.table, forecast: bu.forecast},
    today, history: hist, checks, tests: backtests(mx, S, mk, cal), log,
    sources: {FRED: 'fred.stlouisfed.org (GDPC1, PCEPILFE, CPIAUCSL, GDPNOW, WEI, daily rates/FX/VIX/Brent/spreads)', Yahoo: 'finance.yahoo.com (indices, futures, ETFs, MOVE, DXY, Bitcoin)'}};
}

const here = path.dirname(fileURLToPath(import.meta.url));
if (import.meta.url === `file://${process.argv[1]}`) {
  const raw = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : await (await import('./grid-fetch.mjs')).fetchAll();
  const missing = ['GDPC1', CFG.infl].filter(k => !raw.series[k]);
  if (missing.length) { console.error('GRID: required series missing (' + missing.join(', ') + '); grid.json left as it was'); process.exit(1); }
  const out = build(raw);
  if (out.today.live < 15) { console.error('GRID: only ' + out.today.live + ' markets live; grid.json left as it was'); process.exit(1); }
  fs.writeFileSync(path.join(here, '..', 'grid.json'), JSON.stringify(out));
  console.log(`GRID ${out.asof}: Market Regime ${out.today.regime} (P(risk-on) ${Math.round(out.today.pRiskOn * 100)}%), Bottom-Up ${out.bottomUp.table.at(-1).m} ${out.bottomUp.table.at(-1).actual}; slide 53 ${out.checks.slide53.match}/${out.checks.slide53.months}`);
  if (out.log.length) console.log(out.log.join('\n'));
}
