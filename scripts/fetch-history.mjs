// Research data feed: downloads full daily history for backtesting and walk-forward tests.
// Runs on GitHub's servers (GitHub Actions) and commits the files to the `data` branch, never to the live site.
// Output (all gzip CSV, UTC dates):
//   binance_1d/<SYMBOL>.csv.gz   date,open,high,low,close,quote_volume   — every Binance USDT spot pair, live or delisted, that returns history
//   bybit_1d/<SPOT|LINEAR>_<SYMBOL>.csv.gz  same columns, for coins the dashboard prices from Bybit (HYPE, XMR)
//   bybit_funding/<SYMBOL>.csv.gz date,funding_rate_sum   — daily sum of 8-hourly funding rates (perps the dashboard uses)
//   checkonchain/<id>.csv.gz     date,value,price         — the 9 SDCA charts AS PUBLISHED TODAY (refitted on all history: hindsight)
//   manifest.json                what was fetched, row counts, first/last dates, failures
import fs from 'node:fs';
import zlib from 'node:zlib';

const OUT = process.env.OUT || 'out';
const START = Date.parse(process.env.START || '2017-08-01T00:00:00Z');
const UA = {'User-Agent': 'Mozilla/5.0 (sdca research feed)'};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const manifest = {built: new Date().toISOString(), binance: {}, bybit: {}, funding: {}, checkonchain: {}, failures: []};

async function getJSON(url, tries = 4) {
  let err;
  for (let k = 0; k < tries; k++) {
    try {
      const r = await fetch(url, {headers: UA, signal: AbortSignal.timeout(60000)});
      if (r.status === 429 || r.status === 418) { await sleep(60000); continue; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) { err = e; await sleep(3000 * (k + 1)); }
  }
  throw err;
}
async function getText(url, tries = 3) {
  let err;
  for (let k = 0; k < tries; k++) {
    try { const r = await fetch(url, {headers: UA, signal: AbortSignal.timeout(90000)}); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.text(); }
    catch (e) { err = e; await sleep(5000 * (k + 1)); }
  }
  throw err;
}
const day = ms => new Date(ms).toISOString().slice(0, 10);
const num = x => { const v = +x; return Number.isFinite(v) ? +v.toPrecision(8) : ''; };
function writeCSV(path, header, rows) {
  fs.mkdirSync(path.slice(0, path.lastIndexOf('/')), {recursive: true});
  fs.writeFileSync(path, zlib.gzipSync(header + '\n' + rows.map(r => r.join(',')).join('\n') + '\n', {level: 9}));
}
const todayStart = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());

// ── Binance spot: every USDT pair (TRADING and BREAK = delisted/halted), excluding stablecoins and leveraged tokens ──
const STABLE = /^(USDC|BUSD|TUSD|USDP|DAI|FDUSD|PAX|USDS|USDSB|SUSD|EUR|GBP|AUD|TRY|BRL|UST|USTC|AEUR|EURI|XUSD|USD1|BFUSD|RLUSD|USDE)USDT$/;
const LEVER = /(UP|DOWN|BULL|BEAR)USDT$/;
async function binanceAll() {
  const info = await getJSON('https://data-api.binance.vision/api/v3/exchangeInfo?permissions=SPOT');
  const syms = info.symbols.filter(s => s.quoteAsset === 'USDT' && !STABLE.test(s.symbol) && !LEVER.test(s.symbol)).map(s => ({sym: s.symbol, status: s.status}));
  manifest.binanceSymbolsListed = syms.length;
  for (const {sym, status} of syms) {
    const rows = []; let t = START;
    try {
      for (let guard = 0; guard < 20; guard++) {
        const k = await getJSON(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=1d&startTime=${t}&limit=1000`);
        if (!Array.isArray(k) || !k.length) break;
        for (const b of k) if (b[0] < todayStart) rows.push([day(b[0]), num(b[1]), num(b[2]), num(b[3]), num(b[4]), num(b[7])]);   // drop the unfinished UTC candle
        const last = k[k.length - 1][0]; if (k.length < 1000 || last >= todayStart) break; t = last + 864e5;
        await sleep(120);
      }
      if (rows.length) { writeCSV(`${OUT}/binance_1d/${sym}.csv.gz`, 'date,open,high,low,close,quote_volume', rows); manifest.binance[sym] = {status, rows: rows.length, first: rows[0][0], last: rows[rows.length - 1][0]}; }
      else manifest.binance[sym] = {status, rows: 0};
    } catch (e) { manifest.failures.push('binance ' + sym + ': ' + e.message); }
    await sleep(120);
  }
}

// ── Bybit: HYPE (spot + perp) and XMR (perp), plus funding history ──
async function bybitKlines(category, sym) {
  const rows = new Map(); let end = todayStart - 1;
  for (let guard = 0; guard < 40; guard++) {
    const j = await getJSON(`https://api.bybit.com/v5/market/kline?category=${category}&symbol=${sym}&interval=D&end=${end}&limit=1000`);
    const L = (j.result && j.result.list) || []; if (!L.length) break;
    for (const b of L) { const t = +b[0]; if (t < todayStart && t >= START) rows.set(t, [day(t), num(b[1]), num(b[2]), num(b[3]), num(b[4]), num(b[6])]); }
    const oldest = Math.min(...L.map(b => +b[0])); if (L.length < 1000 || oldest <= START) break; end = oldest - 1; await sleep(200);
  }
  return [...rows.keys()].sort((a, b) => a - b).map(k => rows.get(k));
}
async function bybitFunding(sym) {
  const byDay = new Map(); let end = Date.now();
  for (let guard = 0; guard < 60; guard++) {
    const j = await getJSON(`https://api.bybit.com/v5/market/funding/history?category=linear&symbol=${sym}&endTime=${end}&limit=200`);
    const L = (j.result && j.result.list) || []; if (!L.length) break;
    for (const f of L) { const t = +f.fundingRateTimestamp, d = day(t); byDay.set(d, (byDay.get(d) || 0) + (+f.fundingRate)); }
    const oldest = Math.min(...L.map(f => +f.fundingRateTimestamp)); if (L.length < 200) break; end = oldest - 1; await sleep(200);
  }
  return [...byDay.keys()].sort().map(d => [d, +byDay.get(d).toPrecision(8)]);
}
async function bybitAll() {
  for (const [cat, sym] of [['spot', 'HYPEUSDT'], ['linear', 'HYPEUSDT'], ['linear', 'XMRUSDT']]) {
    try { const r = await bybitKlines(cat, sym); writeCSV(`${OUT}/bybit_1d/${cat.toUpperCase()}_${sym}.csv.gz`, 'date,open,high,low,close,turnover', r); manifest.bybit[cat + ':' + sym] = {rows: r.length, first: r[0] && r[0][0], last: r.length ? r[r.length - 1][0] : null}; }
    catch (e) { manifest.failures.push('bybit ' + cat + ' ' + sym + ': ' + e.message); }
  }
  for (const sym of ['HYPEUSDT', 'XMRUSDT']) {
    try { const r = await bybitFunding(sym); writeCSV(`${OUT}/bybit_funding/${sym}.csv.gz`, 'date,funding_rate_sum', r); manifest.funding[sym] = {rows: r.length, first: r[0] && r[0][0]}; }
    catch (e) { manifest.failures.push('funding ' + sym + ': ' + e.message); }
  }
}

// ── checkonchain: the 9 SDCA charts, full traces (same parsing as scripts/update.mjs) ──
const IND = [
  ['mri', 'meanreversion_index/meanreversion_index', 'Index'],
  ['rp', 'quantiles_realizedprice/quantiles_realizedprice', 'Quantile Oscillator'],
  ['sth', 'quantiles_realizedprice_sth/quantiles_realizedprice_sth', 'Quantile Oscillator'],
  ['d200', 'quantiles_200dma/quantiles_200dma', 'Quantile Oscillator'],
  ['w200', 'quantiles_200wma/quantiles_200wma', 'Quantile Oscillator'],
  ['pl', 'pricing_powerlaw_porkopolis/pricing_powerlaw_porkopolis', 'Power Law Oscillator'],
  ['ism', 'ism_pmi_bitcoin/ism_pmi_bitcoin', 'Bitcoin vs Trend Index'],
  ['plq', 'quantiles_powerlaw/quantiles_powerlaw', 'Quantile Oscillator'],
  ['tmm', 'quantiles_pricetruemean/quantiles_pricetruemean', 'Quantile Oscillator']];
const decode = v => {
  if (Array.isArray(v)) return v;
  if (v && typeof v === 'object' && v.bdata != null) {
    const T = {f8: Float64Array, f4: Float32Array, i4: Int32Array, i2: Int16Array, i1: Int8Array, u4: Uint32Array, u2: Uint16Array, u1: Uint8Array}[v.dtype];
    const b = Buffer.from(v.bdata, 'base64'); return Array.from(new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
  }
  return [];
};
const traces = html => {
  const p = html.indexOf('Plotly.newPlot('); if (p < 0) throw new Error('no chart');
  const a = html.indexOf('[', p); let depth = 0, inStr = false, esc = false, b = -1;
  for (let i = a; i < html.length; i++) { const c = html[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true; else if (c === '[') depth++; else if (c === ']') { depth--; if (depth === 0) { b = i; break; } } }
  return JSON.parse(html.slice(a, b + 1)).map(t => ({name: t.name, x: decode(t.x), y: decode(t.y)}));
};
async function checkonchainAll() {
  const BASE = 'https://charts-cdn.checkonchain.com/btconchain/pricing/';
  for (const [id, path, trace] of IND) {
    try {
      const T = traces(await getText(BASE + path + '_light.html?t=' + Date.now()));
      const t = T.find(q => q.name === trace), pt = T.find(q => q.name === 'Price' || q.name === 'Bitcoin Price');
      const pm = {}; if (pt) pt.x.forEach((x, i) => { pm[String(x).slice(0, 10)] = pt.y[i]; });
      const rows = t.x.map((x, i) => [String(x).slice(0, 10), num(t.y[i]), pm[String(x).slice(0, 10)] != null ? num(pm[String(x).slice(0, 10)]) : '']).filter(r => r[1] !== '');
      writeCSV(`${OUT}/checkonchain/${id}.csv.gz`, 'date,value,price', rows);
      manifest.checkonchain[id] = {rows: rows.length, first: rows[0][0], last: rows[rows.length - 1][0], note: 'as published ' + day(Date.now()) + ' (refitted on all history)'};
    } catch (e) { manifest.failures.push('checkonchain ' + id + ': ' + e.message); }
  }
}

// ── Sources reachable from GitHub's US servers for coins Bybit/Binance can't serve there ──
// Hyperliquid (HYPE's home exchange): perp + spot daily candles and hourly funding, public API.
async function hlPost(body) {
  for (let k = 0; k < 4; k++) {
    try {
      const r = await fetch('https://api.hyperliquid.xyz/info', {method: 'POST', headers: {'Content-Type': 'application/json', ...UA}, body: JSON.stringify(body), signal: AbortSignal.timeout(60000)});
      if (r.status === 429) { await sleep(30000); continue; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) { if (k === 3) throw e; await sleep(3000 * (k + 1)); }
  }
}
async function hyperliquidAll() {
  manifest.hyperliquid = {};
  for (const [name, coin] of [['PERP_HYPE', 'HYPE'], ['SPOT_HYPE', '@107']]) {     // @107 = HYPE/USDC spot pair
    try {
      const L = await hlPost({type: 'candleSnapshot', req: {coin, interval: '1d', startTime: START, endTime: todayStart - 1}});
      const rows = (L || []).filter(c => c.t < todayStart).map(c => [day(c.t), num(c.o), num(c.h), num(c.l), num(c.c), num(+c.v * +c.c)]);
      writeCSV(`${OUT}/hyperliquid_1d/${name}.csv.gz`, 'date,open,high,low,close,usd_volume_approx', rows);
      manifest.hyperliquid[name] = {rows: rows.length, first: rows[0] && rows[0][0], last: rows.length ? rows[rows.length - 1][0] : null};
    } catch (e) { manifest.failures.push('hyperliquid ' + name + ': ' + e.message); }
  }
  try {     // hourly funding -> daily sum
    const byDay = new Map(); let t = START;
    for (let guard = 0; guard < 400; guard++) {
      const L = await hlPost({type: 'fundingHistory', coin: 'HYPE', startTime: t, endTime: Date.now()});
      if (!Array.isArray(L) || !L.length) break;
      for (const f of L) { const d = day(f.time); byDay.set(d, (byDay.get(d) || 0) + (+f.fundingRate)); }
      const last = L[L.length - 1].time; if (L.length < 500 || last <= t) break; t = last + 1; await sleep(250);
    }
    const rows = [...byDay.keys()].sort().map(d => [d, +byDay.get(d).toPrecision(8)]);
    writeCSV(`${OUT}/hyperliquid_funding/HYPE.csv.gz`, 'date,funding_rate_sum', rows);
    manifest.hyperliquid.funding_HYPE = {rows: rows.length, first: rows[0] && rows[0][0]};
  } catch (e) { manifest.failures.push('hyperliquid funding HYPE: ' + e.message); }
}
// CryptoCompare aggregate daily (USD) for coins with no usable exchange series from here (XMR after its Binance delisting, JUP).
async function cryptocompareAll() {
  manifest.cryptocompare = {};
  for (const sym of ['XMR', 'JUP', 'HYPE']) {
    try {
      const rows = new Map(); let toTs = Math.floor((todayStart - 1) / 1000);
      for (let guard = 0; guard < 10; guard++) {
        const j = await getJSON(`https://min-api.cryptocompare.com/data/v2/histoday?fsym=${sym}&tsym=USD&limit=2000&toTs=${toTs}`);
        const L = (j && j.Data && j.Data.Data) || []; if (!L.length) break;
        for (const b of L) { const t = b.time * 1000; if (t >= START && t < todayStart && b.close > 0) rows.set(t, [day(t), num(b.open), num(b.high), num(b.low), num(b.close), num(b.volumeto)]); }
        const first = L[0].time; if (L.length < 2000 || first * 1000 <= START || L.every(b => !b.close)) break; toTs = first - 86400; await sleep(500);
      }
      const r = [...rows.keys()].sort((a, b) => a - b).map(k => rows.get(k));
      writeCSV(`${OUT}/cryptocompare_1d/${sym}.csv.gz`, 'date,open,high,low,close,usd_volume', r);
      manifest.cryptocompare[sym] = {rows: r.length, first: r[0] && r[0][0], last: r.length ? r[r.length - 1][0] : null};
    } catch (e) { manifest.failures.push('cryptocompare ' + sym + ': ' + e.message); }
  }
}
// Binance pairs the exchangeInfo listing can miss (e.g. JUP): try them directly.
async function binanceExtra() {
  for (const sym of ['JUPUSDT', 'ZROUSDT', 'XMRUSDT', 'TIAUSDT']) {
    if (manifest.binance[sym] && manifest.binance[sym].rows) continue;
    const rows = []; let t = START;
    try {
      for (let guard = 0; guard < 20; guard++) {
        const k = await getJSON(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=1d&startTime=${t}&limit=1000`);
        if (!Array.isArray(k) || !k.length) break;
        for (const b of k) if (b[0] < todayStart) rows.push([day(b[0]), num(b[1]), num(b[2]), num(b[3]), num(b[4]), num(b[7])]);
        const last = k[k.length - 1][0]; if (k.length < 1000 || last >= todayStart) break; t = last + 864e5; await sleep(150);
      }
      if (rows.length) { writeCSV(`${OUT}/binance_1d/${sym}.csv.gz`, 'date,open,high,low,close,quote_volume', rows); manifest.binance[sym] = {status: 'direct', rows: rows.length, first: rows[0][0], last: rows[rows.length - 1][0]}; }
    } catch (e) { manifest.failures.push('binance direct ' + sym + ': ' + e.message); }
  }
}

const parts = (process.env.PARTS || 'binance,bybit,hyperliquid,cryptocompare,checkonchain').split(',');
if (parts.includes('checkonchain')) await checkonchainAll();
if (parts.includes('hyperliquid')) await hyperliquidAll();
if (parts.includes('cryptocompare')) await cryptocompareAll();
if (parts.includes('bybit')) await bybitAll();
if (parts.includes('binance')) { await binanceAll(); await binanceExtra(); }
fs.mkdirSync(OUT, {recursive: true});
fs.writeFileSync(`${OUT}/manifest.json`, JSON.stringify(manifest, null, 1));
console.log('binance pairs with data:', Object.values(manifest.binance).filter(x => x.rows).length, '| failures:', manifest.failures.length);
if (!Object.keys(manifest.binance).length && parts.includes('binance')) process.exit(1);
