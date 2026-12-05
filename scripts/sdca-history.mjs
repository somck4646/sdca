// SDCA history file — runs on GitHub's servers right after scripts/update.mjs (separate step in sdca.yml; if it fails,
// the daily SDCA feed is unaffected). Writes sdca_history.json for the dashboard's valuation-zone chart and backtests:
//   {v:1, built, asof, start, dates:[every UTC day start..asof],
//    ind:{mri,rp,sth,d200,w200,pl,ism,plq,tmm: {raw:[…], score:[…]}},  score9:[…],
//    px:{BTC:[…], ETH:[…], SOL:[…]},  pit:{score9:[…]},  live:{dates, score9, ind},  notes, sources, patched}
// Scores use exactly the live job's maths (scripts/update.mjs):
//   osc  (mri + the 7 quantile oscillators): 1 − value/100
//   rank (pl, ism): 1 − expanding percentile rank = 1 − lowerBound(value in all values so far)/n  (point in time)
//   each rounded to 4 dp like update.mjs; score9 = mean of the 9 rounded scores, rounded to 4 dp (= history.jsonl
//   'bottom'); null unless all 9 have a value that day.
// pit.score9 (point-in-time proxy, same as the research file wf-sdca/score.js): every indicator scored as
//   1 − expanding percentile rank of its raw value (pl/ism therefore exactly as live); mean of the 9 unrounded
//   scores, rounded to 4 dp. It removes the 0–100 scaling hindsight, not checkonchain's refit of the raw values.
// The checkonchain traces are re-fitted on all history every day, so everything except pit's scaling and the
// `live` block (= history.jsonl, the true point-in-time record) carries hindsight.
// The cutoff (asof) is sdca_data.json's asof: the last close the live job confirmed as finalised by checkonchain.
// px: Binance spot daily UTC closes (BTCUSDT/ETHUSDT/SOLUSDT, unfinished candle dropped); BTC before its Binance
// listing (2017-08-17) from the checkonchain price trace; null before listing.
// Fail-safe: any validation problem keeps the previous sdca_history.json and exits non-zero. Writes only on change;
// a run whose asof and live record match the saved file does nothing (checkonchain's intraday refits do not churn it).
// Env: FORCE=1 rebuild even if unchanged · SDCA_SRC_DIR=<dir> read checkonchain/<id>.csv.gz (+ binance_1d/<SYM>.csv.gz)
// from a research-data checkout instead of the network (used for the seed) · OUT_DIR (default .) · SDCA_BASE.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {pathToFileURL} from 'node:url';

export const IND = [
  ['mri', 'meanreversion_index/meanreversion_index', 'Index', 'osc'],
  ['rp', 'quantiles_realizedprice/quantiles_realizedprice', 'Quantile Oscillator', 'osc'],
  ['sth', 'quantiles_realizedprice_sth/quantiles_realizedprice_sth', 'Quantile Oscillator', 'osc'],
  ['d200', 'quantiles_200dma/quantiles_200dma', 'Quantile Oscillator', 'osc'],
  ['w200', 'quantiles_200wma/quantiles_200wma', 'Quantile Oscillator', 'osc'],
  ['pl', 'pricing_powerlaw_porkopolis/pricing_powerlaw_porkopolis', 'Power Law Oscillator', 'rank'],
  ['ism', 'ism_pmi_bitcoin/ism_pmi_bitcoin', 'Bitcoin vs Trend Index', 'rank'],
  ['plq', 'quantiles_powerlaw/quantiles_powerlaw', 'Quantile Oscillator', 'osc'],
  ['tmm', 'quantiles_pricetruemean/quantiles_pricetruemean', 'Quantile Oscillator', 'osc']];
export const IDS = IND.map(r => r[0]);
export const PX_SYMS = {BTC: 'BTCUSDT', ETH: 'ETHUSDT', SOL: 'SOLUSDT'};
export const WAIT = {retry: 5000};
const BINANCE_BTC_START = '2017-08-17';
const BASE = () => process.env.SDCA_BASE || 'https://charts-cdn.checkonchain.com/btconchain/pricing/';
const UA = {'User-Agent': 'Mozilla/5.0 (sdca-history; daily read of public charts)'};
const DAY = 864e5;
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const addDays = (d, n) => iso(Date.parse(d + 'T00:00:00Z') + n * DAY);
const ok = v => typeof v === 'number' && isFinite(v);
const r4 = x => +x.toFixed(4);
const p8 = x => +(+x).toPrecision(8);

// ── same Plotly parsing as scripts/update.mjs (tests/livedata check the two copies stay identical) ──
const decode = v => {
  if (Array.isArray(v)) return v;
  if (v && typeof v === 'object' && v.bdata != null) {
    const T = {f8: Float64Array, f4: Float32Array, i4: Int32Array, i2: Int16Array, i1: Int8Array, u4: Uint32Array, u2: Uint16Array, u1: Uint8Array}[v.dtype];
    if (!T) throw new Error('unknown dtype ' + v.dtype);
    const b = Buffer.from(v.bdata, 'base64'); const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    return Array.from(new T(ab));
  }
  return [];
};
// pull the traces array out of a Plotly HTML export: Plotly.newPlot("id", [ …traces… ], {layout}, …)
const traces = html => {
  const p = html.indexOf('Plotly.newPlot('); if (p < 0) throw new Error('no chart in page');
  const a = html.indexOf('[', p); let depth = 0, inStr = false, esc = false, b = -1;
  for (let i = a; i < html.length; i++) { const c = html[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true; else if (c === '[') depth++; else if (c === ']') { depth--; if (depth === 0) { b = i; break; } } }
  if (b < 0) throw new Error('chart data cut off');
  return JSON.parse(html.slice(a, b + 1)).map(t => ({name: t.name, x: decode(t.x), y: decode(t.y)}));
};
export const _parse = {decode, traces};

async function get(url, tries = 3, json = false) {
  let err;
  for (let k = 0; k < tries; k++) {
    try { const r = await fetch(url, {headers: UA, signal: AbortSignal.timeout(60000)});
      if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url.split('?')[0]);
      return json ? await r.json() : await r.text(); }
    catch (e) { err = e; if (k < tries - 1) await new Promise(r => setTimeout(r, WAIT.retry * (k + 1))); }
  }
  throw err;
}

// ── maths (identical to update.mjs read()) ──
export function expandingRankScore(V) {   // 1 − lowerBound(V[i] in V[0..i]) / (i+1)
  const s = [], out = new Array(V.length);
  const lb = x => { let lo = 0, hi = s.length; while (lo < hi) { const m = (lo + hi) >> 1; if (s[m] < x) lo = m + 1; else hi = m; } return lo; };
  for (let i = 0; i < V.length; i++) { s.splice(lb(V[i]), 0, V[i]); out[i] = 1 - lb(V[i]) / s.length; }
  return out;
}
export function liveScores(V, mode) { return mode === 'osc' ? V.map(v => 1 - v / 100) : expandingRankScore(V); }

// series: {id: {d:[dates asc], v:[values], p:{date: price}}} — values already filtered to finite numbers
export function build({series, cutoff, px, liveLines, patched, built}) {
  const S = {};
  for (const id of IDS) {
    const s = series[id]; if (!s) throw new Error('missing indicator ' + id);
    const D = [], V = []; for (let i = 0; i < s.d.length; i++) if (s.d[i] <= cutoff && ok(s.v[i])) { D.push(s.d[i]); V.push(s.v[i]); }
    if (V.length < 500) throw new Error(id + ': short history (' + V.length + ')');
    for (let i = 1; i < D.length; i++) if (D[i] <= D[i - 1]) throw new Error(id + ': dates not increasing at ' + D[i]);
    S[id] = {D, V, live: liveScores(V, IND.find(r => r[0] === id)[3]), pit: expandingRankScore(V)};
  }
  const start = IDS.map(id => S[id].D[0]).sort()[0];
  const dates = []; for (let d = start; d <= cutoff; d = addDays(d, 1)) dates.push(d);
  const at = Object.fromEntries(dates.map((d, i) => [d, i])), n = dates.length;
  const ind = {}, pitS = {};
  for (const id of IDS) {
    const raw = new Array(n).fill(null), score = new Array(n).fill(null), ps = new Array(n).fill(null);
    S[id].D.forEach((d, j) => { const i = at[d]; raw[i] = p8(S[id].V[j]); score[i] = r4(S[id].live[j]); ps[i] = S[id].pit[j]; });
    ind[id] = {raw, score}; pitS[id] = ps;
  }
  const score9 = new Array(n).fill(null), pit9 = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    if (IDS.every(id => ind[id].score[i] != null)) score9[i] = r4(IDS.reduce((a, id) => a + ind[id].score[i], 0) / 9);
    if (IDS.every(id => pitS[id][i] != null)) pit9[i] = r4(IDS.reduce((a, id) => a + pitS[id][i], 0) / 9);
  }
  // prices: Binance closes; BTC before Binance from the checkonchain price trace (first indicator that has the day)
  const PX = {};
  for (const k of Object.keys(PX_SYMS)) {
    const m = px[k] || {}; const first = Object.keys(m).filter(d => m[d] > 0).sort()[0];
    PX[k] = dates.map(d => (m[d] > 0 ? m[d] : null));
    if (k === 'BTC') dates.forEach((d, i) => { if (first && d >= first) return; for (const id of IDS) { const v = series[id].p && series[id].p[d]; if (v > 0) { PX.BTC[i] = p8(v); break; } } });
  }
  const live = {dates: [], score9: [], ind: Object.fromEntries(IDS.map(id => [id, []]))};
  for (const h of (liveLines || []).filter(h => h.d >= start && h.d <= cutoff).sort((a, b) => (a.d < b.d ? -1 : 1))) {
    live.dates.push(h.d); live.score9.push(h.bottom); for (const id of IDS) live.ind[id].push(h.ind && h.ind[id] != null ? h.ind[id] : null); }
  const out = {v: 1, built: built || new Date().toISOString(), asof: cutoff, start, dates, ind, score9, px: PX, pit: {score9: pit9}, live,
    notes: 'refitted checkonchain history (hindsight) except pit and history.jsonl dates',
    sources: {ind: 'checkonchain charts as published on the build day (re-fitted on all history)', px: 'Binance spot daily UTC closes (BTCUSDT, ETHUSDT, SOLUSDT); BTC before 2017-08-17 from the checkonchain price trace', live: 'history.jsonl (the live job’s point-in-time record)',
      score: 'osc: 1 − v/100; pl, ism: 1 − expanding percentile rank (lower bound / n); 4 dp; score9 = mean of the 9 rounded scores (4 dp), null unless all 9 present', pit: 'all 9 as 1 − expanding percentile rank of the raw value; mean of unrounded scores, 4 dp'}};
  if (patched && patched.length) out.patched = patched;
  return out;
}

// pxTail: allow trailing missing closes (seed from research data, which stops the day before its fetch)
export function validate(h, {prev, feed, force, pxTail} = {}) {
  const P = [], n = h.dates.length;
  if (!n || h.dates[n - 1] !== h.asof || h.dates[0] !== h.start) P.push('dates do not run start..asof');
  for (let i = 1; i < n; i++) if (Date.parse(h.dates[i] + 'T00:00:00Z') - Date.parse(h.dates[i - 1] + 'T00:00:00Z') !== DAY) { P.push('date gap at ' + h.dates[i]); break; }
  const arrs = [h.score9, h.pit.score9, ...IDS.flatMap(id => [h.ind[id].raw, h.ind[id].score]), ...Object.values(h.px)];
  if (arrs.some(a => !Array.isArray(a) || a.length !== n)) P.push('array length differs from dates');
  for (const id of IDS) if (h.ind[id].score.some(x => x != null && !(x >= 0 && x <= 1))) P.push(id + ' score outside 0–1');
  if (h.score9[n - 1] == null) P.push('score9 missing on asof ' + h.asof);
  if (h.px.BTC[n - 1] == null) P.push('BTC close missing on asof ' + h.asof);
  for (const k of Object.keys(h.px)) { const a = h.px[k]; const f = a.findIndex(x => x != null);
    if (f >= 0) for (let i = f + 1; i < n; i++) { if (a[i] == null) { if (pxTail && a.slice(i).every(x => x == null)) break; P.push(k + ' close missing on ' + h.dates[i]); break; }
      if (h.dates[i] >= BINANCE_BTC_START && Math.abs(a[i] / a[i - 1] - 1) > 0.6) { P.push(k + ' close jumps ' + a[i - 1] + ' → ' + a[i] + ' on ' + h.dates[i]); break; } } }
  // the asof day must agree with the live feed that confirmed it
  if (feed && feed.asof === h.asof && feed.ind) {
    const ls = IDS.map(id => feed.ind[id] && feed.ind[id][2]); const bottom = ls.every(ok) ? r4(ls.reduce((a, b) => a + b, 0) / 9) : null;
    if (bottom != null && Math.abs(bottom - h.score9[n - 1]) > 0.0006) P.push('score9 ' + h.score9[n - 1] + ' on ' + h.asof + ' differs from the live feed ' + bottom);
    const fp = IDS.map(id => feed.ind[id] && feed.ind[id][3]).find(x => x > 0);
    if (fp && h.px.BTC[n - 1] && Math.abs(fp / h.px.BTC[n - 1] - 1) > 0.03) P.push('checkonchain price ' + fp + ' >3% from the BTC close ' + h.px.BTC[n - 1]);
  }
  if (prev && !force) {
    if (h.asof < prev.asof) P.push('asof ' + h.asof + ' is older than the saved ' + prev.asof);
    if (h.start !== prev.start) P.push('start moved ' + prev.start + ' → ' + h.start);
    if (n < prev.dates.length) P.push('history shrank');
    // confirmed Binance closes never change (a guard against bugs; the last 3 days are re-read and may be corrected)
    for (const k of Object.keys(h.px)) { const a = prev.px && prev.px[k]; if (!a || prev.dates[0] !== h.dates[0]) continue;
      for (let i = 0; i < Math.min(a.length, n) - 3; i++) if (h.dates[i] >= BINANCE_BTC_START && a[i] != null && h.px[k][i] != null && Math.abs(h.px[k][i] / a[i] - 1) > 1e-6) { P.push(k + ' close on ' + h.dates[i] + ' changed ' + a[i] + ' → ' + h.px[k][i]); break; } }
  }
  return P;
}

// ── inputs ──
const readGzCsv = f => zlib.gunzipSync(fs.readFileSync(f)).toString().trim().split('\n').slice(1).map(l => l.split(','));
export function seriesFromCsvDir(dir) {
  const out = {};
  for (const id of IDS) { const rows = readGzCsv(path.join(dir, 'checkonchain', id + '.csv.gz')); const d = [], v = [], p = {};
    for (const r of rows) { const x = r[1] === '' ? NaN : +r[1]; if (!ok(x)) continue; d.push(r[0]); v.push(x); if (r[2] !== '' && +r[2] > 0) p[r[0]] = +r[2]; }
    out[id] = {d, v, p}; }
  return out;
}
export async function seriesFromCheckonchain() {
  const out = {};
  for (const [id, p, trace] of IND) {
    const T = traces(await get(BASE() + p + '_light.html?t=' + Date.now()));
    const t = T.find(q => q.name === trace); if (!t) throw new Error(id + ': trace missing');
    const pt = T.find(q => q.name === 'Price' || q.name === 'Bitcoin Price');
    const pm = {}; if (pt) for (let i = 0; i < pt.x.length; i++) if (ok(pt.y[i])) pm[String(pt.x[i]).slice(0, 10)] = pt.y[i];
    const d = [], v = []; for (let i = 0; i < t.x.length; i++) if (ok(t.y[i])) { d.push(String(t.x[i]).slice(0, 10)); v.push(t.y[i]); }
    out[id] = {d, v, p: pm};
  }
  return out;
}
export function closesFromCsvDir(dir, sym) {
  const f = path.join(dir, 'binance_1d', sym + '.csv.gz'); if (!fs.existsSync(f)) return {};
  return Object.fromEntries(readGzCsv(f).filter(r => +r[4] > 0).map(r => [r[0], +r[4]]));
}
// Binance daily closes for days from..to (inclusive, completed UTC days only)
export async function binanceCloses(sym, from, to) {
  const out = {}; let t = Date.parse(from + 'T00:00:00Z'); const end = Date.parse(to + 'T00:00:00Z');
  const todayStart = Date.parse(iso(Date.now()) + 'T00:00:00Z');
  for (let guard = 0; guard < 20 && t <= end; guard++) {
    const k = await get('https://data-api.binance.vision/api/v3/klines?symbol=' + sym + '&interval=1d&startTime=' + t + '&limit=1000', 3, true);
    if (!Array.isArray(k) || !k.length) break;
    for (const b of k) if (b[0] < todayStart && b[0] <= end) out[iso(b[0])] = +b[4];
    const last = k[k.length - 1][0]; if (k.length < 1000) break; t = last + DAY;
  }
  return out;
}

// prices: keep confirmed closes from the previous file, re-read the last few days and any gap after listing
async function gatherPx({prev, dir, cutoff, start, log}) {
  const px = {};
  for (const [k, sym] of Object.entries(PX_SYMS)) {
    const m = {};
    // (BTC before its Binance listing is rebuilt from the checkonchain price trace each time, so it is not carried)
    if (prev && prev.px && prev.px[k]) prev.dates.forEach((d, i) => { const v = prev.px[k][i]; if (v > 0 && d <= cutoff && (k !== 'BTC' || d >= BINANCE_BTC_START)) m[d] = v; });
    if (dir) Object.assign(m, Object.fromEntries(Object.entries(closesFromCsvDir(dir, sym)).filter(([d]) => d <= cutoff)));
    if (!dir) {
      // from: first missing day after the listing (or the whole history on a first run), and at least the last 3 days
      const have = Object.keys(m).sort(); let from;
      if (!have.length) from = k === 'BTC' ? '2017-08-01' : start;
      else { from = addDays(cutoff, -3); for (let d = have[0]; d <= cutoff; d = addDays(d, 1)) if (!(m[d] > 0)) { from = d < from ? d : from; break; } }
      const got = await binanceCloses(sym, from, cutoff); Object.assign(m, got);
      log.push(k + ': ' + Object.keys(got).length + ' Binance closes from ' + from);
    }
    px[k] = m;
  }
  return px;
}

function readJSON(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } }
function readHistory(f) { if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch (e) { return null; } }).filter(h => h && h.d && ok(h.bottom)); }
const sameContent = (a, b) => { if (!a || !b) return false; const x = {...a, built: 0}, y = {...b, built: 0}; return JSON.stringify(x) === JSON.stringify(y); };

export async function main() {
  const OUT = process.env.OUT_DIR || '.', FORCE = !!process.env.FORCE, dir = process.env.SDCA_SRC_DIR || '';
  const feedFile = readJSON(path.join(OUT, 'sdca_data.json')); const feed = feedFile && feedFile.data;
  if (!feed || !/^\d{4}-\d{2}-\d{2}$/.test(feed.asof || '')) throw new Error('sdca_data.json missing or has no asof');
  const cutoff = process.env.ASOF || feed.asof;
  const hp = path.join(OUT, 'sdca_history.json'); const prev = readJSON(hp);
  const prevOk = prev && prev.v === 1 && Array.isArray(prev.dates) && prev.asof;
  const liveLines = readHistory(path.join(OUT, 'history.jsonl'));
  if (prevOk && !FORCE && prev.asof === cutoff) {
    const lv = liveLines.filter(h => h.d >= prev.start && h.d <= cutoff).sort((a, b) => (a.d < b.d ? -1 : 1));
    if (JSON.stringify(lv.map(h => [h.d, h.bottom])) === JSON.stringify((prev.live && prev.live.dates || []).map((d, i) => [d, prev.live.score9[i]]))) {
      console.log('sdca_history.json already at ' + cutoff + '; nothing to do'); return {changed: false}; }
  }
  const series = dir ? seriesFromCsvDir(dir) : await seriesFromCheckonchain();
  // the asof day must be checkonchain's finalised value: if a trace still shows a provisional value for that day
  // (its price differs from the price the live job confirmed), take the live job's raw value for that day.
  const patched = [];
  if (feed.asof === cutoff) for (const id of IDS) {
    const f = feed.ind && feed.ind[id]; const s = series[id]; if (!f || f[0] !== cutoff) continue;
    const j = s.d.lastIndexOf(cutoff); const tp = s.p[cutoff];
    const stale = j < 0 || (f[3] > 0 && tp > 0 && Math.abs(tp / f[3] - 1) > 0.002);
    if (stale) { if (j < 0) { s.d.push(cutoff); s.v.push(f[1]); } else s.v[j] = f[1]; if (f[3] > 0) s.p[cutoff] = f[3];
      patched.push({id, date: cutoff, raw: f[1], tracePrice: tp == null ? null : tp, feedPrice: f[3], why: 'trace not finalised; live job value used'}); }
  }
  const start = IDS.map(id => series[id].d[0]).sort()[0];
  const log = []; const px = await gatherPx({prev: prevOk ? prev : null, dir, cutoff, start, log});
  if (dir && !(px.BTC[cutoff] > 0) && feed.asof === cutoff && feed.closeSrc === 'Binance' && feed.binClose > 0) {   // seed only: research data stops the day before
    px.BTC[cutoff] = feed.binClose; patched.push({px: 'BTC', date: cutoff, close: feed.binClose, why: 'research data has no close for this day; live job’s Binance close (rounded to $1) used'}); }
  const h = build({series, cutoff, px, liveLines, patched});
  const problems = validate(h, {prev: prevOk ? prev : null, feed, force: FORCE, pxTail: !!dir});
  if (dir) for (const k of Object.keys(h.px)) { const a = h.px[k]; let i = a.length; while (i > 0 && a[i - 1] == null) i--;
    if (i < a.length && a.some(x => x != null)) patched.push({px: k, from: h.dates[i], why: 'research data has no close yet; null until the GitHub job re-reads Binance'}); }
  console.log(JSON.stringify({asof: h.asof, start: h.start, days: h.dates.length, score9: h.score9[h.dates.length - 1], pit9: h.pit.score9[h.dates.length - 1], live: h.live.dates.length, patched: patched.length, px: log, problems}));
  if (problems.length) throw new Error('NOT saved: ' + problems.join(' | '));
  if (prevOk && sameContent(prev, h)) { console.log('no change'); return {changed: false}; }
  fs.writeFileSync(hp, JSON.stringify(h));
  console.log('saved sdca_history.json asof ' + h.asof + ' (' + h.dates.length + ' days)');
  return {changed: true, h};
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  main().catch(e => { console.error(e.message); process.exit(1); });
}
