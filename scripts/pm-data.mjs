// Portfolio / Trend market data — runs on GitHub's servers (GitHub Actions, US). Writes pm_data.json: the same object
// as the snapshot embedded in index.html (window.PM_DATA), extended with newer US trading days.
//
// APPEND-ONLY. It starts from the previous pm_data.json (on the very first run: the PM_DATA object embedded in
// index.html) and only appends complete new US trading days. Stored prices, dividends and BTC closes are never
// rewritten. The single, documented exception: FX/rate values that were filled provisionally (FRED had not published
// that day yet) are listed in meta.provisional and replaced by FRED's official value once it is published.
//
// Row for US trading day d (NYSE calendar, holidays + special closures; identical to PM_DATA's dates 2004–2026):
//   VT GLDM REET VNQ TLT  .P[t] = Yahoo daily close (split-adjusted, NOT dividend-adjusted), .D[t] = cash dividend
//                         with ex-date d (sparse object keyed by the row index as a string), .src[t] = 0 (the ETF itself)
//   MACRO.SPY             .d/.P  appended with the same day (SPY close)
//   BTC.P[t]              = BTCd value of the same calendar date d (Coin Metrics PriceUSD = close of UTC day d)
//   BTCd.P                every calendar day (7-day series from BTCd.start), Coin Metrics; Binance BTCUSDT close if
//                         Coin Metrics is down (BTC.src[t] then points to an added srcNames entry)
//   AUDUSD[t]             FRED DEXUSAL (USD per AUD, Fed H.10 noon NY), as-of join (holidays carry forward);
//                         provisional: Yahoo AUDUSD=X close, else previous value
//   rfUSD[t]              FRED DTB3 (3-month T-bill, %), as-of join; provisional: previous value
//   rfAUD[t]              FRED IR3TIB01AUM156N (OECD AU 3-month bank bill, monthly; month M applies from the 1st of
//                         M); provisional (month not published yet): previous value
// A day is appended only when every ETF + SPY has its close and the BTC close of that UTC day exists, so a run at
// 23:41 UTC appends up to the previous US day and the 00:41 UTC run (after the UTC close) adds the day just ended.
// Checks (any failure: old file kept, exit 1): Yahoo's close on the last stored days must match the stored close
// within 0.5% (catches splits / adjusted feeds / wrong tickers); no split after the stored history; new closes within
// 25% of the previous close (BTC 40%); dividends > 0 and < 5% of the price; Coin Metrics vs Binance BTC within 2%;
// FX 0.3–1.5 and ≤ 10% day move; rates −2..25%; no close on a non-trading day.
// Env: OUT_DIR (default .), PM_SEED_HTML (default index.html) · PM_NOW (ISO, tests) · FORCE=1 write even if unchanged.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

export const ETFS = ['GLDM', 'VT', 'REET', 'VNQ', 'TLT'];
export const TICKERS = [...ETFS, 'SPY'];
export const WAIT = {retry: 4000};
const DAY = 864e5;
const UA = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'Accept': '*/*'};
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const ms = d => Date.parse(d + 'T00:00:00Z');
const addDays = (d, n) => iso(ms(d) + n * DAY);
const ok = v => typeof v === 'number' && isFinite(v);
const r4 = x => +(+x).toFixed(4), r5 = x => +(+x).toFixed(5), p6 = x => +(+x).toPrecision(6);
const BIN_SRC = 'Binance BTCUSDT daily close (Coin Metrics unavailable)';

// ── NYSE calendar ──
const U = (y, m, d) => Date.UTC(y, m, d);
function easter(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
  h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), x = h + l - 7 * m + 114;
  return U(y, Math.floor(x / 31) - 1, (x % 31) + 1); }
const nth = (y, m, wd, n) => { let t = U(y, m, 1); while (new Date(t).getUTCDay() !== wd) t += DAY; return t + (n - 1) * 7 * DAY; };
const lastWd = (y, m, wd) => { let t = U(y, m + 1, 0); while (new Date(t).getUTCDay() !== wd) t -= DAY; return t; };
const observed = t => { const w = new Date(t).getUTCDay(); return w === 6 ? t - DAY : w === 0 ? t + DAY : t; };
// unscheduled closures (Reagan, Ford, Sandy ×2, G.H.W. Bush, Carter). A future one is detected at run time (no ETF has
// the day while later days exist) and skipped with a warning.
export const SPECIAL_CLOSURES = ['2004-06-11', '2007-01-02', '2012-10-29', '2012-10-30', '2018-12-05', '2025-01-09'];
const HOL = {};
export function holidays(y) {
  if (HOL[y]) return HOL[y]; const H = new Set();
  const ny = U(y, 0, 1); if (new Date(ny).getUTCDay() !== 6) H.add(iso(observed(ny)));   // Saturday New Year: no Friday holiday
  H.add(iso(nth(y, 0, 1, 3))); H.add(iso(nth(y, 1, 1, 3))); H.add(iso(easter(y) - 2 * DAY)); H.add(iso(lastWd(y, 4, 1)));
  if (y >= 2022) H.add(iso(observed(U(y, 5, 19))));
  H.add(iso(observed(U(y, 6, 4)))); H.add(iso(nth(y, 8, 1, 1))); H.add(iso(nth(y, 10, 4, 4))); H.add(iso(observed(U(y, 11, 25))));
  for (const s of SPECIAL_CLOSURES) if (s.startsWith(y + '-')) H.add(s);
  return (HOL[y] = H);
}
export function isTradingDay(d) { const w = new Date(ms(d)).getUTCDay(); return w !== 0 && w !== 6 && !holidays(+d.slice(0, 4)).has(d); }
// a US session counts as closed from 21:15 UTC (16:00 New York + 15 min in winter; 1h15 margin in summer)
export const sessionClosed = (d, now) => now >= ms(d) + (21 * 60 + 15) * 60e3;

// ── embedded snapshot ──
export function extractEmbedded(html) {
  const k = html.indexOf('window.PM_DATA='); if (k < 0) throw new Error('window.PM_DATA not found in index.html');
  const e = html.indexOf('</script>', k); let body = html.slice(k + 'window.PM_DATA='.length, e).trim();
  if (body.endsWith(';')) body = body.slice(0, -1);
  return JSON.parse(body);
}
// first run: which embedded values were provisional fills (see header). AUDUSD: the trailing run of 5-decimal values
// (Yahoo AUDUSD=X; FRED DEXUSAL has 4); rfAUD: every day after the month of its last change (that month's FRED value
// is the last one published); rfUSD: the last 5 days (DTB3 is published a day or more late).
export function seedProvisional(P) {
  const n = P.dates.length; let a = n; while (a > 0 && /\.\d{5,}$/.test(String(P.AUDUSD[a - 1]))) a--;
  let c = n - 1; while (c > 0 && P.rfAUD[c] === P.rfAUD[c - 1]) c--;
  const nextMonth = (() => { const [y, m] = P.dates[c].split('-').map(Number); return iso(U(y, m, 1)); })();
  const r = P.dates.findIndex(d => d >= nextMonth);
  return {AUDUSD: a < n ? P.dates[a] : null, rfUSD: P.dates[Math.max(0, n - 5)], rfAUD: r >= 0 ? P.dates[r] : null};
}
export function seedFromEmbedded(P, now) {
  const out = JSON.parse(JSON.stringify(P)); const last = out.dates[out.dates.length - 1];
  Object.assign(out.meta, {built: new Date(now).toISOString(), last, lastDate: last, provisional: seedProvisional(out), warnings: [],
    update: {appended: 0, note: 'seeded from the PM_DATA snapshot embedded in index.html (built ' + P.meta.built + ')'}});
  return out;
}

// ── parsers ──
export function parseYahoo(j) {
  const r = j && j.chart && j.chart.result && j.chart.result[0]; if (!r) throw new Error('Yahoo: ' + JSON.stringify(j && j.chart && j.chart.error || 'no result').slice(0, 120));
  const off = (r.meta && r.meta.gmtoffset) || 0, day = t => iso((t + off) * 1000);
  const q = (r.indicators && r.indicators.quote && r.indicators.quote[0]) || {}, closes = {};
  (r.timestamp || []).forEach((t, i) => { const c = q.close && q.close[i]; if (ok(c) && c > 0) closes[day(t)] = r4(c); });
  // never store a preliminary close: if Yahoo says the current regular session has not ended (regularMarketTime before
  // currentTradingPeriod.regular.end), that session's bar is dropped (round 2 review)
  const reg = r.meta && r.meta.currentTradingPeriod && r.meta.currentTradingPeriod.regular, rmt = r.meta && r.meta.regularMarketTime;
  if (reg && ok(reg.start) && ok(reg.end) && ok(rmt) && rmt < reg.end) delete closes[day(reg.start)];
  const divs = {}, splits = {}, ev = r.events || {};
  for (const v of Object.values(ev.dividends || {})) if (ok(v.amount)) divs[day(v.date)] = r5(v.amount);
  for (const v of Object.values(ev.splits || {})) splits[day(v.date)] = (v.numerator || '?') + ':' + (v.denominator || '?');
  return {closes, divs, splits};
}
export function parseStooq(text) {
  const L = text.trim().split('\n'); if (!/^Date,/i.test(L[0] || '')) throw new Error('Stooq: unexpected reply ' + (L[0] || '').slice(0, 60));
  const closes = {}; for (const l of L.slice(1)) { const c = l.split(','); if (/^\d{4}-\d{2}-\d{2}$/.test(c[0]) && +c[4] > 0) closes[c[0]] = r4(c[4]); }
  return {closes, divs: {}, splits: {}, noDivs: true};
}
export function parseFred(text) {
  const L = text.trim().split('\n'); if (!/^(observation_date|DATE),/i.test(L[0] || '')) throw new Error('FRED: unexpected reply ' + (L[0] || '').slice(0, 60));
  const out = []; for (const l of L.slice(1)) { const [d, v] = l.split(','); const x = v == null || v.trim() === '' || v.trim() === '.' ? NaN : +v; if (/^\d{4}-\d{2}-\d{2}$/.test(d) && ok(x)) out.push([d, x]); }
  return out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
}
export function parseCoinMetrics(j) {
  const out = {}; for (const r of (j && j.data) || []) { const v = +r.PriceUSD; if (r.time && ok(v) && v > 0) out[String(r.time).slice(0, 10)] = v; }
  return out;
}
export const parseBinance = k => Object.fromEntries((Array.isArray(k) ? k : []).map(b => [iso(b[0]), +b[4]]).filter(([, v]) => v > 0));

// ── pure append step ──
// prev: current PM_DATA-shaped object. inp: {etf:{T:{closes,divs,splits,noDivs?,src}}, btc:{cm:{d:v}|null, bin:{d:v}|null},
// fred:{DEXUSAL:[[d,v]]|null, DTB3:..|null, IR3TIB01AUM156N:..|null}, fxYahoo:{d:v}|null}. Throws on bad data.
export function appendDays(prev, inp, now) {
  const P = JSON.parse(JSON.stringify(prev)), warn = [], n0 = P.dates.length, last = P.dates[n0 - 1];
  const today = iso(now), yday = addDays(today, -1);
  const spy = P.MACRO.SPY; const stored = (T, d) => { if (T === 'SPY') { const i = spy.d.lastIndexOf(d); return i >= 0 ? spy.P[i] : null; } const i = P.dates.lastIndexOf(d); return i >= 0 ? P[T].P[i] : null; };
  // 1. every source must agree with what is stored (catches splits, adjusted series, wrong tickers)
  for (const T of TICKERS) {
    const s = inp.etf[T]; if (!s) throw new Error(T + ': no data from Yahoo or Stooq');
    const recent = P.dates.slice(-5).filter(d => s.closes[d] != null);
    if (!recent.length) throw new Error(T + ': source has none of the last 5 stored days (' + P.dates.slice(-5).join(', ') + ')');
    for (const d of recent) { const a = stored(T, d); if (a != null && Math.abs(s.closes[d] / a - 1) > 0.005) throw new Error(T + ': ' + s.src + ' close on ' + d + ' is ' + s.closes[d] + ' but ' + a + ' is stored (split or adjusted series?)'); }
    const sp = Object.keys(s.splits || {}).filter(d => d > P.dates[Math.max(0, n0 - 30)]);
    if (sp.length) throw new Error(T + ': split ' + sp.map(d => d + ' ' + s.splits[d]).join(', ') + ' — stored prices would need re-basing; fix by hand');
    for (const d of Object.keys(s.closes)) if (d > last && !isTradingDay(d)) throw new Error(T + ': close on ' + d + ', which is not an NYSE trading day');
  }
  // 2. BTC daily closes (calendar days) → BTCd
  const cm = inp.btc && inp.btc.cm, bin = inp.btc && inp.btc.bin, B = P.BTCd, btcAt = {}, btcSrc = {};
  const bLast = addDays(B.start, B.P.length - 1);
  if (cm && bin) for (const d of Object.keys(cm)) if (bin[d] != null && d > addDays(bLast, -10) && Math.abs(cm[d] / bin[d] - 1) > 0.02) throw new Error('BTC ' + d + ': Coin Metrics ' + cm[d] + ' vs Binance ' + bin[d] + ' differ by more than 2%');
  for (const d of [addDays(bLast, -3), addDays(bLast, -2), addDays(bLast, -1), bLast]) {   // overlap: stored closes must match
    const s = cm && cm[d] != null ? cm[d] : null; const i = Math.round((ms(d) - ms(B.start)) / DAY);
    if (s != null && i >= 0 && Math.abs(s / B.P[i] - 1) > 0.005) throw new Error('BTC ' + d + ': Coin Metrics ' + s + ' but ' + B.P[i] + ' is stored');
  }
  for (let d = addDays(bLast, 1); d <= yday; d = addDays(d, 1)) {
    const v = cm && cm[d] != null ? cm[d] : bin && bin[d] != null ? bin[d] : null; if (v == null) break;
    const pv = B.P[B.P.length - 1]; const x = p6(v);
    if (Math.abs(x / pv - 1) > 0.4) throw new Error('BTC ' + d + ': close ' + x + ' is more than 40% from ' + pv);
    B.P.push(x); if (!(cm && cm[d] != null)) { btcSrc[d] = 1; warn.push('BTC ' + d + ' from Binance (Coin Metrics had no value)'); }
  }
  B.P.forEach((v, i) => { btcAt[addDays(B.start, i)] = v; });
  // 3. new US trading days, in order; stop at the first incomplete one
  const appended = [];
  for (let d = addDays(last, 1); d <= today; d = addDays(d, 1)) {
    if (!isTradingDay(d)) continue;
    if (!sessionClosed(d, now)) break;
    const have = TICKERS.filter(T => inp.etf[T].closes[d] != null);
    if (!have.length && ETFS.every(T => Object.keys(inp.etf[T].closes).some(x => x > d))) { warn.push(d + ': no ETF traded although later days exist — treated as an unscheduled market closure'); continue; }
    if (have.length < TICKERS.length) { if (have.length) warn.push(d + ': waiting for ' + TICKERS.filter(T => !have.includes(T)).join(', ')); break; }
    if (btcAt[d] == null) { warn.push(d + ': waiting for the BTC close of that UTC day'); break; }
    const t = P.dates.length;
    for (const T of ETFS) {
      const s = inp.etf[T], c = s.closes[d], pc = P[T].P[t - 1];
      if (Math.abs(c / pc - 1) > 0.25) throw new Error(T + ' ' + d + ': close ' + c + ' is more than 25% from the previous ' + pc);
      P[T].P.push(c); P[T].src.push(0);
      const dv = s.divs[d]; if (dv != null) { if (!(dv > 0 && dv < 0.05 * c)) throw new Error(T + ' ' + d + ': dividend ' + dv + ' is not between 0 and 5% of the price ' + c); (P[T].D = P[T].D || {})[t] = dv; }
      if (s.noDivs) warn.push(T + ' ' + d + ': close from Stooq; dividends for this day not checked (added later from Yahoo if any)');
    }
    { const c = inp.etf.SPY.closes[d], pc = spy.P[spy.P.length - 1]; if (Math.abs(c / pc - 1) > 0.25) throw new Error('SPY ' + d + ': close ' + c + ' is more than 25% from the previous ' + pc); spy.d.push(d); spy.P.push(c); }
    let si = 0; if (btcSrc[d]) { si = P.BTC.srcNames.indexOf(BIN_SRC); if (si < 0) { P.BTC.srcNames.push(BIN_SRC); si = P.BTC.srcNames.length - 1; } }
    P.BTC.P.push(btcAt[d]); P.BTC.src.push(si);
    P.dates.push(d); P.AUDUSD.push(null); P.rfUSD.push(null); P.rfAUD.push(null);
    appended.push(d);
  }
  // 4. dividends posted late by Yahoo for recent stored days (adding a missing one is not a rewrite)
  for (const T of ETFS) { const s = inp.etf[T]; if (s.noDivs) continue;
    for (let t = Math.max(1, n0 - 25); t < n0; t++) { const d = P.dates[t], dv = s.divs[d]; if (dv == null) continue; const have = P[T].D && P[T].D[t];
      if (have == null) { if (!(dv > 0 && dv < 0.05 * P[T].P[t])) throw new Error(T + ' ' + d + ': late dividend ' + dv + ' fails the sanity check'); (P[T].D = P[T].D || {})[t] = dv; warn.push(T + ' ' + d + ': dividend ' + dv + ' added (Yahoo posted it after the day was stored)'); }
      else if (Math.abs(dv / have - 1) > 0.02) warn.push(T + ' ' + d + ': Yahoo now shows dividend ' + dv + ', stored ' + have + ' (kept)'); } }
  // 5. FX and rates: official FRED values (as-of join); provisional fills listed in meta.provisional and upgraded later
  const prov = Object.assign({AUDUSD: null, rfUSD: null, rfAUD: null}, P.meta.provisional || {}), newProv = {};
  const fill = (key, obs, {monthly, yahoo, round}) => {
    const arr = P[key], n = P.dates.length; let from = n0;
    if (prov[key]) { const i = P.dates.indexOf(prov[key]); if (i >= 0) from = Math.min(from, i); }
    if (n0 - from > 130) warn.push(key + ' has been provisional since ' + P.dates[from] + ' (FRED not updated?)');
    const fmax = obs && obs.length ? obs[obs.length - 1][0] : null; let j = -1, first = null;
    for (let t = from; t < n; t++) {
      const d = P.dates[t], key2 = monthly ? d.slice(0, 7) + '-01' : d;
      if (obs) while (j + 1 < obs.length && obs[j + 1][0] <= key2) j++;
      let v, fin = false;
      if (obs && fmax >= key2 && j >= 0) { v = round(obs[j][1]); fin = true; }
      else if (yahoo && yahoo[d] != null) v = r5(yahoo[d]);
      else v = arr[t - 1];
      if (!fin && first == null) first = d;
      const old = arr[t];
      if (old != null && v !== old && t < n0 && key === 'AUDUSD' && Math.abs(v / old - 1) > 0.03) warn.push(key + ' ' + d + ': provisional ' + old + ' → official ' + v + ' (big revision)');
      arr[t] = v;
    }
    newProv[key] = first;
  };
  if (!inp.fred.DEXUSAL) warn.push('FRED DEXUSAL unavailable this run; AUDUSD filled provisionally');
  if (!inp.fred.DTB3) warn.push('FRED DTB3 unavailable this run; rfUSD carried forward provisionally');
  if (!inp.fred.IR3TIB01AUM156N) warn.push('FRED IR3TIB01AUM156N unavailable this run; rfAUD carried forward provisionally');
  for (const [key, sid, o] of [['AUDUSD', 'DEXUSAL', {yahoo: inp.fxYahoo, round: x => x}], ['rfUSD', 'DTB3', {round: x => x}], ['rfAUD', 'IR3TIB01AUM156N', {monthly: true, round: x => x}]]) {
    const obs = inp.fred[sid];
    if (obs) { fill(key, obs, o); continue; }
    // no FRED reply this run: stored provisional values stay as they are; new rows are filled provisionally
    const arr = P[key]; for (let t = n0; t < P.dates.length; t++) arr[t] = o.yahoo && o.yahoo[P.dates[t]] != null ? r5(o.yahoo[P.dates[t]]) : arr[t - 1];
    newProv[key] = prov[key] || (P.dates.length > n0 ? P.dates[n0] : null);
  }
  for (const key of ['AUDUSD', 'rfUSD', 'rfAUD']) for (let t = Math.max(1, n0 - 140); t < P.dates.length; t++) {
    const v = P[key][t]; if (!ok(v)) throw new Error(key + ' missing on ' + P.dates[t]);
    if (key === 'AUDUSD' && (!(v > 0.3 && v < 1.5) || Math.abs(v / P[key][t - 1] - 1) > 0.1)) throw new Error('AUDUSD ' + P.dates[t] + ': ' + v + ' fails the sanity check');
    if (key !== 'AUDUSD' && !(v > -2 && v < 25)) throw new Error(key + ' ' + P.dates[t] + ': ' + v + ' is not a plausible rate');
  }
  // 6. meta
  const L = P.dates[P.dates.length - 1];
  Object.assign(P.meta, {last: L, lastDate: L, provisional: newProv, warnings: warn});
  return {next: P, appended, warn};
}

// what decides whether the file changed: everything except the run-log fields
export const stableView = P => JSON.stringify({...P, meta: {...P.meta, built: 0, warnings: 0, update: 0}});
export function validateShape(P, ref) {
  const n = P.dates.length, probs = [];
  for (let i = 1; i < n; i++) if (!(P.dates[i] > P.dates[i - 1])) { probs.push('dates not increasing at ' + P.dates[i]); break; }
  for (const k of [...ETFS, 'BTC']) { if (P[k].P.length !== n || P[k].src.length !== n) probs.push(k + ' length'); if (P[k].D) for (const i of Object.keys(P[k].D)) if (!(+i >= 0 && +i < n)) probs.push(k + ' dividend index ' + i); }
  for (const k of ['AUDUSD', 'rfUSD', 'rfAUD']) if (P[k].length !== n) probs.push(k + ' length');
  if (P.MACRO.SPY.d.length !== P.MACRO.SPY.P.length) probs.push('SPY length');
  if (ref) { // append-only against the previous file
    const m = ref.dates.length; if (n < m) probs.push('fewer days than before');
    for (let i = 0; i < m; i++) if (P.dates[i] !== ref.dates[i]) { probs.push('date ' + i + ' changed'); break; }
    for (const k of [...ETFS, 'BTC']) { for (let i = 0; i < m; i++) if (P[k].P[i] !== ref[k].P[i] || P[k].src[i] !== ref[k].src[i]) { probs.push(k + ' row ' + ref.dates[i] + ' changed'); break; }
      for (const i of Object.keys(ref[k].D || {})) if (P[k].D[i] !== ref[k].D[i]) probs.push(k + ' dividend ' + i + ' changed'); }
    for (let i = 0; i < ref.BTCd.P.length; i++) if (P.BTCd.P[i] !== ref.BTCd.P[i]) { probs.push('BTCd ' + i + ' changed'); break; }
    for (let i = 0; i < ref.MACRO.SPY.d.length; i++) if (P.MACRO.SPY.d[i] !== ref.MACRO.SPY.d[i] || P.MACRO.SPY.P[i] !== ref.MACRO.SPY.P[i]) { probs.push('SPY row changed'); break; }
    for (const k of ['AUDUSD', 'rfUSD', 'rfAUD']) { const pv = ref.meta.provisional && ref.meta.provisional[k]; const lim = pv ? ref.dates.indexOf(pv) : m; const L = lim < 0 ? m : lim;
      for (let i = 0; i < L; i++) if (P[k][i] !== ref[k][i]) { probs.push(k + ' final value on ' + ref.dates[i] + ' changed'); break; } }
  }
  return probs;
}

// ── network ──
async function get(url, {tries = 3, json = false} = {}) {
  let err;
  for (let k = 0; k < tries; k++) {
    try { const r = await fetch(url, {headers: UA, signal: AbortSignal.timeout(45000)});
      if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url.split('?')[0]);
      return json ? await r.json() : await r.text(); }
    catch (e) { err = e; if (k < tries - 1) await new Promise(r => setTimeout(r, WAIT.retry * (k + 1))); }
  }
  throw err;
}
export async function fetchInputs(P, now) {
  const last = P.dates[P.dates.length - 1], log = [];
  const p1 = Math.floor(ms(addDays(P.dates[Math.max(0, P.dates.length - 30)], -3)) / 1000), p2 = Math.floor(now / 1000) + 86400;
  const yahoo = async T => { let e1;
    for (const h of ['query1', 'query2']) { try { return {...parseYahoo(await get(`https://${h}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(T)}?interval=1d&events=div%2Csplit&includePrePost=false&period1=${p1}&period2=${p2}`, {json: true})), src: 'Yahoo'}; } catch (e) { e1 = e; } }
    throw e1; };
  const etf = {};
  for (const T of TICKERS) {
    try { etf[T] = await yahoo(T); }
    catch (e) { log.push(T + ' Yahoo failed: ' + e.message + '; trying Stooq');
      try { etf[T] = {...parseStooq(await get(`https://stooq.com/q/d/l/?s=${T.toLowerCase()}.us&i=d&d1=${iso(p1 * 1000).replace(/-/g, '')}&d2=${iso(now).replace(/-/g, '')}`)), src: 'Stooq'}; }
      catch (e2) { log.push(T + ' Stooq failed: ' + e2.message); } }
  }
  let fxYahoo = null; try { fxYahoo = (await yahoo('AUDUSD=X')).closes; } catch (e) { log.push('AUDUSD=X Yahoo failed: ' + e.message); }
  const bLast = addDays(P.BTCd.start, P.BTCd.P.length - 1), bFrom = addDays(bLast, -5);
  let cm = null, bin = null;
  try { cm = parseCoinMetrics(await get(`https://community-api.coinmetrics.io/v4/timeseries/asset-metrics?assets=btc&metrics=PriceUSD&frequency=1d&start_time=${bFrom}&page_size=1000`, {json: true})); } catch (e) { log.push('Coin Metrics failed: ' + e.message); }
  try { bin = parseBinance(await get(`https://data-api.binance.vision/api/v3/klines?symbol=BTCUSDT&interval=1d&startTime=${ms(bFrom)}&limit=1000`, {json: true})); } catch (e) { log.push('Binance failed: ' + e.message); }
  const today = iso(now); for (const m of [cm, bin]) if (m) for (const d of Object.keys(m)) if (d >= today) delete m[d];   // unfinished UTC day
  const fred = {}; const pv = P.meta.provisional || {};
  const since = [pv.AUDUSD, pv.rfUSD, pv.rfAUD, last].filter(Boolean).sort()[0];
  for (const [sid, back] of [['DEXUSAL', 30], ['DTB3', 30], ['IR3TIB01AUM156N', 400]]) {
    try { fred[sid] = parseFred(await get(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${sid}&cosd=${addDays(since, -back)}`)); if (!fred[sid].length) throw new Error('no observations'); }
    catch (e) { fred[sid] = null; log.push('FRED ' + sid + ' failed: ' + e.message); }
  }
  return {etf, btc: {cm, bin}, fred, fxYahoo, log};
}

function readJSON(f) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } }
export async function main({now = process.env.PM_NOW ? Date.parse(process.env.PM_NOW) : Date.now(), inputs} = {}) {
  const OUT = process.env.OUT_DIR || '.', file = path.join(OUT, 'pm_data.json');
  let prev = readJSON(file), seeded = false;
  if (!prev || !Array.isArray(prev.dates)) {
    const html = fs.readFileSync(process.env.PM_SEED_HTML || path.join(OUT, 'index.html'), 'utf8');
    prev = seedFromEmbedded(extractEmbedded(html), now); seeded = true;
  }
  const pre = validateShape(prev); if (pre.length) throw new Error('stored pm_data.json is inconsistent: ' + pre.join('; '));
  const inp = inputs || await fetchInputs(prev, now);
  for (const l of inp.log || []) console.log('  ' + l);
  const {next, appended, warn} = appendDays(prev, inp, now);
  const probs = validateShape(next, prev); if (probs.length) throw new Error('NOT saved: ' + probs.join('; '));
  for (const w of warn) console.log('  warning: ' + w);
  const changed = seeded || stableView(next) !== stableView(prev) || !!process.env.FORCE;
  console.log(JSON.stringify({last: next.meta.lastDate, appended, provisional: next.meta.provisional, changed}));
  if (!changed) { console.log('no change'); return {changed: false, appended}; }
  next.meta.built = new Date(now).toISOString();
  next.meta.update = {appended: appended.length, from: appended[0] || null, to: appended[appended.length - 1] || null,
    sources: Object.fromEntries(TICKERS.map(T => [T, inp.etf[T] && inp.etf[T].src])), log: (inp.log || []).slice(0, 20)};
  fs.writeFileSync(file, JSON.stringify(next));
  console.log('saved pm_data.json through ' + next.meta.lastDate + ' (+' + appended.length + ' days)');
  return {changed: true, appended, next};
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  if (process.argv[2] === '--seed') {   // write pm_data.json from the snapshot embedded in index.html (no network)
    const OUT = process.env.OUT_DIR || '.'; const P = seedFromEmbedded(extractEmbedded(fs.readFileSync(process.env.PM_SEED_HTML || path.join(OUT, 'index.html'), 'utf8')), Date.now());
    const pr = validateShape(P); if (pr.length) { console.error(pr.join('; ')); process.exit(1); }
    fs.writeFileSync(path.join(OUT, 'pm_data.json'), JSON.stringify(P)); console.log('seeded pm_data.json through ' + P.meta.lastDate, JSON.stringify(P.meta.provisional));
  } else main().catch(e => { console.error(e.message); process.exit(1); });
}
