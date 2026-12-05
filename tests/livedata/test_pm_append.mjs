// scripts/pm-data.mjs through its real I/O path (main → fetchInputs → parsers → appendDays) with a stubbed network:
// Yahoo chart JSON, Stooq CSV, Coin Metrics JSON, Binance klines, FRED CSV.
//  (1) appends complete US trading days only, after the session close and once the BTC close of that UTC day exists;
//      stored rows stay byte-identical (append-only); dividends land on the row index; SPY/BTCd/BTC follow PM_DATA's rules
//  (2) a second identical run writes nothing; provisional FX/rates are upgraded to FRED's official values later and
//      nothing else changes; holidays (Thanksgiving) are skipped; an unscheduled closure is skipped with a warning
//  (3) fail-safes keep pm_data.json byte for byte and fail: 30% jump, dividend 10% of price, split/adjusted history,
//      close on a Saturday, Coin Metrics vs Binance 5% apart, AUD/USD 2.0, no source at all
//  (4) partial data: a missing ETF or BTC close stops the append (no partial rows); Yahoo down → Stooq used (with a
//      warning that dividends were not checked); a Stooq series that is dividend-adjusted is refused
import fs from 'node:fs'; import path from 'node:path';
import {ROOT, ok, done, iso, ms, addDays, tmpdir} from './lib.mjs';
const M = await import(path.join(ROOT, 'scripts/pm-data.mjs')); M.WAIT.retry = 1;
const SEED = fs.readFileSync(path.join(ROOT, 'pm_data.json'), 'utf8'); const S0 = JSON.parse(SEED);
const N0 = S0.dates.length, LAST = S0.dates[N0 - 1];
const B0 = S0.BTCd.start, bdate = i => addDays(B0, i);

// ── a deterministic world: stored values up to the seed, then a gentle drift ──
function world(o = {}) {
  const W = {px: {}, div: {}, split: {}, btc: {}, bin: {}, fx: {}, fred: {DEXUSAL: [], DTB3: [], IR3TIB01AUM156N: []}};
  for (const T of M.TICKERS) { const m = {}; if (T === 'SPY') S0.MACRO.SPY.d.forEach((d, i) => { m[d] = S0.MACRO.SPY.P[i]; }); else S0.dates.forEach((d, i) => { m[d] = S0[T].P[i]; });
    let p = m[LAST], k = 0; for (let d = addDays(LAST, 1); d <= '2027-01-31'; d = addDays(d, 1)) if (M.isTradingDay(d) && !(o.closed || []).includes(d)) { k++; p = +(p * (1 + 0.002 * Math.sin(k + T.length))).toFixed(2); m[d] = p; }
    W.px[T] = m; W.div[T] = {}; W.split[T] = {}; }
  S0.BTCd.P.forEach((v, i) => { W.btc[bdate(i)] = v; W.bin[bdate(i)] = +(v * 1.0007).toFixed(2); });
  let b = W.btc[bdate(S0.BTCd.P.length - 1)], k = 0; for (let d = bdate(S0.BTCd.P.length); d <= '2027-01-31'; d = addDays(d, 1)) { k++; b = +(b * (1 + 0.01 * Math.cos(k))).toFixed(1); W.btc[d] = b; W.bin[d] = +(b * 1.0005).toFixed(2); }
  for (let d = '2026-09-01'; d <= '2027-01-31'; d = addDays(d, 1)) { const w = new Date(ms(d)).getUTCDay(); if (w === 0 || w === 6) continue; W.fx[d] = +(0.7 + 0.001 * (ms(d) / DAY % 7)).toFixed(5); }
  // FRED: DEXUSAL with 4 dp and no Columbus/Veterans day; DTB3; monthly AU bank bill
  for (const d of Object.keys(W.fx).sort()) { if (d === '2026-10-12' || d === '2026-11-11') continue; W.fred.DEXUSAL.push([d, +W.fx[d].toFixed(4)]); W.fred.DTB3.push([d, 4.0 + (ms(d) / DAY % 5) / 100]); }
  for (const m of ['2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']) W.fred.IR3TIB01AUM156N.push([m + '-01', m === '2026-08' ? 4.51 : 4.5 + (+m.slice(5)) / 100]);
  return W;
}
const DAY = 864e5;
let W, CFG = {};
function stub() { return async (url) => {
  const u = new URL(url), J = o => ({ok: true, status: 200, json: async () => o, text: async () => JSON.stringify(o)}), T = t => ({ok: true, status: 200, text: async () => t, json: async () => JSON.parse(t)});
  const bad = s => ({ok: false, status: s, json: async () => ({}), text: async () => ''});
  const asof = CFG.asof;   // a source only "knows" data published up to its own as-of
  if (/yahoo\.com$/.test(u.hostname)) {
    const sym = decodeURIComponent(u.pathname.split('/').pop()); if ((CFG.yahooDown || []).includes(sym)) return bad(503);
    const p1 = +u.searchParams.get('period1'), off = sym === 'AUDUSD=X' ? 0 : -18000;
    const src = sym === 'AUDUSD=X' ? W.fx : W.px[sym]; const ds = Object.keys(src).filter(d => ms(d) / 1000 >= p1 - 86400 && d <= asof.etf).sort();
    const ts = ds.map(d => ms(d) / 1000 + (sym === 'AUDUSD=X' ? 0 : 14.5 * 3600));
    const div = {}, spl = {}; for (const d of Object.keys((W.div[sym] || {}))) if (d <= asof.etf) div[ms(d) / 1000 + 52200] = {amount: W.div[sym][d], date: ms(d) / 1000 + 52200};
    for (const d of Object.keys((W.split[sym] || {}))) spl[ms(d) / 1000 + 52200] = {date: ms(d) / 1000 + 52200, numerator: 2, denominator: 1};
    return J({chart: {result: [{meta: {gmtoffset: off}, timestamp: ts, events: {dividends: div, splits: spl}, indicators: {quote: [{close: ds.map(d => src[d])}]}}], error: null}});
  }
  if (/stooq\.com$/.test(u.hostname)) { if (CFG.stooqDown) return bad(404); const sym = u.searchParams.get('s').replace('.us', '').toUpperCase(); const f = CFG.stooqAdj || 1;
    return T('Date,Open,High,Low,Close,Volume\n' + Object.keys(W.px[sym]).filter(d => d <= asof.etf && d >= '2026-09-01').sort().map(d => [d, 1, 1, 1, +(W.px[sym][d] * (d <= '2026-11-02' ? f : 1)).toFixed(2), 100].join(',')).join('\n')); }
  if (/coinmetrics/.test(u.hostname)) { if (CFG.cmDown) return bad(500); const st = u.searchParams.get('start_time');
    return J({data: Object.keys(W.btc).filter(d => d >= st && d <= asof.btc).sort().map(d => ({asset: 'btc', time: d + 'T00:00:00.000000000Z', PriceUSD: String((CFG.cmSkew && d > LAST ? 1.05 : 1) * W.btc[d])}))}); }
  if (/binance/.test(u.hostname)) { if (CFG.binDown) return bad(500); const st = +u.searchParams.get('startTime');
    return J(Object.keys(W.bin).filter(d => ms(d) >= st && d <= asof.btcLive).sort().map(d => [ms(d), '1', '1', '1', String(W.bin[d]), '1', ms(d) + DAY - 1, '1'])); }
  if (/stlouisfed/.test(u.hostname)) { const id = u.searchParams.get('id'), cosd = u.searchParams.get('cosd'); if ((CFG.fredDown || []).includes(id)) return bad(500);
    return T('observation_date,' + id + '\n' + W.fred[id].filter(([d]) => d >= cosd && d <= asof.fred[id]).map(([d, v]) => d + ',' + v).join('\n') + '\n'); }
  return bad(404);
}; }
const dir = tmpdir('pmdata-'); process.env.OUT_DIR = dir; const F = path.join(dir, 'pm_data.json');
const reset = (txt = SEED) => fs.writeFileSync(F, txt);
const run = async (nowIso, cfg) => { CFG = cfg; globalThis.fetch = stub(); const log = console.log; const lines = []; console.log = (...a) => lines.push(a.join(' '));
  try { const r = await M.main({now: Date.parse(nowIso)}); return {r, lines}; } catch (e) { return {err: e.message, lines}; } finally { console.log = log; } };
const read = () => JSON.parse(fs.readFileSync(F, 'utf8'));
const A = (etf, btc, fred, btcLive) => ({etf, btc, btcLive: btcLive || btc, fred: {DEXUSAL: fred[0], DTB3: fred[1], IR3TIB01AUM156N: fred[2]}});

// (1) normal append: Mon 2026-11-02 23:00 UTC… now 2026-11-03 00:50 UTC → days 10-26..11-02 complete (BTC 11-02 closed)
W = world(); W.div.TLT['2026-11-02'] = 0.318; W.div.VT['2026-10-21'] = 0.41;   // a new dividend and a late-posted one for a stored day
reset();
let x = await run('2026-11-03T00:50:00Z', {asof: A('2026-11-02', '2026-11-02', ['2026-10-23', '2026-10-30', '2026-09-01'])});
let P = read();
const exp = ['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-11-02'];
ok(!x.err && JSON.stringify(P.dates.slice(N0)) === JSON.stringify(exp), 'appends the 6 complete US days 10-26..11-02 ' + (x.err || JSON.stringify(P.dates.slice(N0))));
ok(M.validateShape(P, S0).length === 0, 'append-only: every stored date, close, src, dividend, BTCd and SPY row unchanged (validateShape vs seed)');
ok(JSON.stringify(P.VT.P.slice(0, N0)) === JSON.stringify(S0.VT.P) && JSON.stringify(P.BTCd.P.slice(0, S0.BTCd.P.length)) === JSON.stringify(S0.BTCd.P), 'stored VT and BTCd arrays are byte-identical prefixes');
ok(P.TLT.D[N0 + 5] === 0.318 && Object.keys(P.TLT.D).length === Object.keys(S0.TLT.D).length + 1, 'TLT dividend on 2026-11-02 stored at row index ' + (N0 + 5));
ok(P.VT.D[S0.dates.indexOf('2026-10-21')] === 0.41 && P.meta.warnings.some(w => /VT 2026-10-21: dividend 0.41 added/.test(w)), 'late-posted VT dividend for a stored day is added (and flagged), nothing else changes');
ok(exp.every((d, j) => P.VT.P[N0 + j] === W.px.VT[d] && P.MACRO.SPY.P[P.MACRO.SPY.d.indexOf(d)] === W.px.SPY[d] && P.VT.src[N0 + j] === 0), 'closes from Yahoo, src = 0 (the ETF itself), SPY appended on the same days');
ok(addDays(P.BTCd.start, P.BTCd.P.length - 1) === '2026-11-02' && exp.every((d, j) => P.BTC.P[N0 + j] === P.BTCd.P[(ms(d) - ms(P.BTCd.start)) / DAY]), 'BTCd extended through every calendar day to 11-02 (weekends too); BTC.P = BTCd of the same date');
ok(P.BTCd.P[(ms('2026-10-31') - ms(P.BTCd.start)) / DAY] === +(+W.btc['2026-10-31']).toPrecision(6), 'BTCd weekend day 10-31 present (Coin Metrics, 6 significant digits)');
const iA = S0.dates.indexOf('2026-10-19');
ok(P.dates.slice(iA, N0 + 6).every((d, k) => { const t = iA + k; return d <= '2026-10-23' ? P.AUDUSD[t] === +W.fx[d].toFixed(4) : P.AUDUSD[t] === W.fx[d]; }), 'AUDUSD: provisional seed days 10-19..10-23 upgraded to FRED (4 dp); 10-26+ provisional from Yahoo AUDUSD=X (5 dp)');
ok(P.meta.provisional.AUDUSD === '2026-10-26' && P.meta.provisional.rfUSD === '2026-11-02' && P.meta.provisional.rfAUD === '2026-10-01', 'meta.provisional: AUDUSD 10-26, rfUSD 11-02, rfAUD 10-01 (' + JSON.stringify(P.meta.provisional) + ')');
ok(P.rfAUD[S0.dates.indexOf('2026-09-01')] === 4.59 && P.rfAUD[N0] === 4.59 && P.rfUSD[N0 + 4] === W.fred.DTB3.find(r => r[0] === '2026-10-30')[1] && P.rfUSD[N0 + 5] === P.rfUSD[N0 + 4], 'rfAUD Sep value applied from 09-01 and carried into Oct; rfUSD 11-02 carried forward (DTB3 not out)');
ok(P.AUDUSD.slice(0, iA).every((v, i) => v === S0.AUDUSD[i]) && P.rfAUD.slice(0, S0.dates.indexOf('2026-09-01')).every((v, i) => v === S0.rfAUD[i]), 'final FX/rate values before the provisional range untouched');
ok(P.meta.lastDate === '2026-11-02' && P.meta.last === '2026-11-02' && /^2026-11-03T00:50/.test(P.meta.built) && P.meta.update.appended === 6, 'meta: last = lastDate = 2026-11-02, built = run time, update.appended = 6');
const after1 = fs.readFileSync(F, 'utf8');
// (2) identical rerun → nothing written
x = await run('2026-11-03T00:55:00Z', {asof: A('2026-11-02', '2026-11-02', ['2026-10-23', '2026-10-30', '2026-09-01'])});
ok(!x.err && x.r.changed === false && fs.readFileSync(F, 'utf8') === after1, 'identical rerun: no change, file untouched (no commit)');
// session not closed yet / BTC day not closed yet
x = await run('2026-11-03T20:30:00Z', {asof: A('2026-11-03', '2026-11-02', ['2026-10-23', '2026-10-30', '2026-09-01'], '2026-11-03')});
ok(!x.err && x.r.changed === false && read().dates.length === N0 + 6, '20:30 UTC: the US session of 11-03 is not closed → not appended even though Yahoo shows a bar');
x = await run('2026-11-03T22:41:00Z', {asof: A('2026-11-03', '2026-11-02', ['2026-10-23', '2026-10-30', '2026-09-01'], '2026-11-02')});
ok(!x.err && read().dates.length === N0 + 6 && x.lines.some(l => /11-03: waiting for the BTC close/.test(l)), '22:41 UTC run: 11-03 waits for its BTC (UTC) close');
x = await run('2026-11-04T00:41:00Z', {asof: A('2026-11-03', '2026-11-03', ['2026-10-30', '2026-11-02', '2026-10-01'])});
P = read();
ok(!x.err && P.dates[P.dates.length - 1] === '2026-11-03' && P.meta.provisional.AUDUSD === '2026-11-02' && P.meta.provisional.rfAUD === '2026-11-02', '00:41 UTC run appends 11-03; FRED caught up → AUDUSD final through 10-30, rfAUD Oct published (provisional from Nov)');
ok(M.validateShape(P, JSON.parse(after1)).length === 0 && P.AUDUSD[N0] === +W.fx['2026-10-26'].toFixed(4) && P.rfAUD[N0] === 4.6, 'upgrade replaced only provisional values (AUDUSD 10-26 now FRED, rfAUD Oct now 4.60); prices untouched');
// (3) Thanksgiving + unscheduled closure
W = world({closed: ['2026-11-20']}); reset();
x = await run('2026-11-28T01:00:00Z', {asof: A('2026-11-27', '2026-11-27', ['2026-11-20', '2026-11-25', '2026-10-01'])});
P = read();
ok(!x.err && !P.dates.includes('2026-11-26') && P.dates.includes('2026-11-25') && P.dates.includes('2026-11-27'), 'Thanksgiving 11-26 skipped, 11-25 and 11-27 (half day) appended');
ok(!P.dates.includes('2026-11-20') && P.meta.warnings.some(w => /2026-11-20: no ETF traded/.test(w)), 'a day no ETF traded while later days exist → skipped as an unscheduled closure, with a warning');
ok(P.dates.slice(N0).every(d => M.isTradingDay(d) || d === '2026-11-20') && P.dates.slice(N0).length === 23, 'every appended day is an NYSE trading day (23 days 10-26..11-27 less the closure)');
// (4) fail-safes: file kept byte for byte
const failCase = async (label, mutate, cfg) => { W = world(); W.div.TLT['2026-11-02'] = 0.318; mutate(W); reset(after1);
  const r = await run('2026-11-05T00:50:00Z', Object.assign({asof: A('2026-11-04', '2026-11-04', ['2026-10-30', '2026-11-03', '2026-10-01'])}, cfg || {}));
  ok(r.err && fs.readFileSync(F, 'utf8') === after1, label + ' → fails, file kept: ' + (r.err || 'NO ERROR')); };
await failCase('VT +30% in a day', w => { w.px.VT['2026-11-04'] = +(w.px.VT['2026-11-03'] * 1.3).toFixed(2); });
await failCase('dividend 10% of the price', w => { w.div.REET['2026-11-04'] = 2.9; });
await failCase('2:1 split (Yahoo history re-based)', w => { for (const d of Object.keys(w.px.GLDM)) w.px.GLDM[d] = +(w.px.GLDM[d] / 2).toFixed(2); w.split.GLDM['2026-11-04'] = 1; });
await failCase('a close on Saturday 2026-11-07', w => { w.px.TLT['2026-11-07'] = 80; }, {asof: A('2026-11-07', '2026-11-04', ['2026-10-30', '2026-11-03', '2026-10-01'])});
await failCase('Coin Metrics 5% away from Binance', () => {}, {cmSkew: true});
await failCase('AUD/USD 2.0', w => { w.fx['2026-11-04'] = 2.0; w.fred.DEXUSAL = w.fred.DEXUSAL.filter(r => r[0] < '2026-11-04'); });
await failCase('no data for SPY from Yahoo or Stooq', () => {}, {yahooDown: ['SPY'], stooqDown: true});
await failCase('Stooq fallback with a dividend-adjusted history', () => {}, {yahooDown: ['VT'], stooqAdj: 0.98});
// (5) partial data and fallbacks
W = world(); reset(after1); delete W.px.GLDM['2026-11-04'];
x = await run('2026-11-05T00:50:00Z', {asof: A('2026-11-04', '2026-11-04', ['2026-10-30', '2026-11-03', '2026-10-01'])});
P = read(); ok(!x.err && P.dates[P.dates.length - 1] === '2026-11-03' && P.GLDM.P.length === P.dates.length, 'GLDM missing on 11-04 → stops at 11-03 (no partial row)');
W = world(); reset(after1);
x = await run('2026-11-05T00:50:00Z', {asof: A('2026-11-04', '2026-11-04', ['2026-10-30', '2026-11-03', '2026-10-01']), yahooDown: ['VNQ']});
P = read(); ok(!x.err && P.dates[P.dates.length - 1] === '2026-11-04' && P.meta.update.sources.VNQ === 'Stooq' && P.meta.warnings.some(w => /VNQ 2026-11-04: close from Stooq/.test(w)), 'Yahoo down for VNQ → Stooq closes used, dividends flagged as unchecked');
W = world(); reset(after1);
x = await run('2026-11-05T00:50:00Z', {asof: A('2026-11-04', '2026-11-04', ['2026-10-30', '2026-11-03', '2026-10-01']), cmDown: true});
P = read(); ok(!x.err && P.BTC.srcNames.length === 2 && P.BTC.src[P.dates.length - 1] === 1 && P.BTC.P[P.dates.length - 1] === +(+W.bin['2026-11-04']).toPrecision(6), 'Coin Metrics down → Binance BTCUSDT close, marked via BTC.src/srcNames');
W = world(); reset(after1);
x = await run('2026-11-05T00:50:00Z', {asof: A('2026-11-04', '2026-11-04', ['2026-10-30', '2026-11-03', '2026-10-01']), fredDown: ['DEXUSAL', 'DTB3', 'IR3TIB01AUM156N']});
P = read(); const pr0 = JSON.parse(after1).meta.provisional;
ok(!x.err && P.dates[P.dates.length - 1] === '2026-11-04' && P.meta.provisional.AUDUSD === pr0.AUDUSD && P.AUDUSD[P.dates.length - 1] === W.fx['2026-11-04'] && P.meta.warnings.some(w => /FRED DEXUSAL unavailable/.test(w)), 'FRED down → days still appended, FX from Yahoo, rates carried forward, provisional ranges kept');
// round 2: Coin Metrics has not published the new day yet → Binance is used for that day only (2% cross-check kept)
W = world(); reset(after1);
x = await run('2026-11-05T00:50:00Z', {asof: A('2026-11-04', '2026-11-03', ['2026-10-30', '2026-11-03', '2026-10-01'], '2026-11-04')});
P = read(); { const i = P.dates.length - 1; const bi = Math.round((ms('2026-11-04') - ms(P.BTCd.start)) / DAY), bh = Math.round((ms('2026-11-03') - ms(P.BTCd.start)) / DAY);
  ok(!x.err && P.dates[i] === '2026-11-04' && P.BTC.src[i] === 1 && P.BTCd.P[bi] === +(+W.bin['2026-11-04']).toPrecision(6) && P.BTCd.P[bh] === +(+W.btc['2026-11-03']).toPrecision(6) && P.meta.warnings.some(w => /BTC 2026-11-04 from Binance/.test(w)), 'Coin Metrics lacks 11-04 → Binance used for 11-04 only (11-03 stays Coin Metrics)'); }
// round 2: a preliminary Yahoo bar (session not finished per regularMarketTime) is never stored
{ const r = M.parseYahoo({chart: {result: [{meta: {gmtoffset: -18000, regularMarketTime: ms('2026-11-04') / 1000 + 19 * 3600, currentTradingPeriod: {regular: {start: ms('2026-11-04') / 1000 + 14.5 * 3600, end: ms('2026-11-04') / 1000 + 21 * 3600}}},
    timestamp: [ms('2026-11-03') / 1000 + 14.5 * 3600, ms('2026-11-04') / 1000 + 14.5 * 3600], indicators: {quote: [{close: [100, 101]}]}}]}});
  ok(r.closes['2026-11-03'] === 100 && r.closes['2026-11-04'] === undefined, 'Yahoo bar of an unfinished session (regularMarketTime < regular.end) dropped');
  const r2 = M.parseYahoo({chart: {result: [{meta: {gmtoffset: -18000, regularMarketTime: ms('2026-11-04') / 1000 + 21 * 3600, currentTradingPeriod: {regular: {start: ms('2026-11-04') / 1000 + 14.5 * 3600, end: ms('2026-11-04') / 1000 + 21 * 3600}}},
    timestamp: [ms('2026-11-04') / 1000 + 14.5 * 3600], indicators: {quote: [{close: [101]}]}}]}});
  ok(r2.closes['2026-11-04'] === 101, 'finished session kept'); }
// first run without pm_data.json: seeds from index.html, then appends
fs.rmSync(F); W = world(); process.env.PM_SEED_HTML = path.join(ROOT, 'index.html');
x = await run('2026-10-28T01:00:00Z', {asof: A('2026-10-27', '2026-10-27', ['2026-10-23', '2026-10-27', '2026-09-01'])});
P = read(); ok(!x.err && P.dates.length === N0 + 2 && M.validateShape(P, S0).length === 0, 'no pm_data.json yet → seeded from the PM_DATA embedded in index.html, then 10-26/10-27 appended');
done('test_pm_append');
