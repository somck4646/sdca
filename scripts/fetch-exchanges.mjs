// Exchange-robustness data: daily candles for every coin that has ever been in the dynamic RSPS universe,
// from exchanges other than Binance (all free public APIs). Writes exchanges_1d/<EXCHANGE>/<BASE>.csv.gz
// (date,open,high,low,close,quote_volume) plus exchanges_manifest.json. Runs on GitHub's servers via
// .github/workflows/history.yml (PARTS=exchanges) and is published to the `data` branch, never the live site.
import fs from 'node:fs';
import zlib from 'node:zlib';

const OUT = process.env.OUT || 'out';
const START = Date.parse(process.env.START || '2017-08-01T00:00:00Z');
const DAY = 864e5;
const todayStart = Math.floor(Date.now() / DAY) * DAY;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const UA = {'User-Agent': 'Mozilla/5.0 (sdca research feed)'};
const num = x => { const v = +x; return Number.isFinite(v) ? +v.toPrecision(8) : ''; };
const day = ms => new Date(ms).toISOString().slice(0, 10);

// every coin that has appeared in the point-in-time universe since 2018 (rule output, not a hand pick)
const COINS = (process.env.COINS || '1000SATS,1INCH,AAVE,ADA,ALGO,ALICE,APE,APT,ARB,ASTER,ATOM,AVAX,AXS,BAND,BAT,BCH,BNB,BOME,BONK,BTC,BTT,CAKE,CELR,CFX,CHZ,CRV,DASH,DOGE,DOT,DYDX,ENA,EOS,ETC,ETH,ETHFI,FET,FIL,FLOKI,FTM,GALA,GMT,GRT,HBAR,HOOK,HOT,HYPE,ICP,ICX,ID,INJ,IOST,IOTA,JASMY,KAVA,LDO,LINA,LINK,LTC,LUNA,LUNC,MAGIC,MANA,MASK,MATIC,MKR,NEAR,NEIRO,NEO,NOT,NULS,OMG,ONDO,ONE,ONT,OP,ORDI,PAXG,PENGU,PEOPLE,PEPE,PNUT,PUMP,QTUM,RENDER,RNDR,ROSE,RUNE,SAND,SEI,SHIB,SOL,SUI,SUSHI,SXP,TAO,THETA,TIA,TLM,TON,TRUMP,TRX,UNI,VET,WAVES,WIF,WIN,WLD,XLM,XMR,XPL,XRP,XTZ,YFI,YFII,ZEC,ZIL,ZRO,PENDLE,JUP,POL,S').split(',');

async function getJSON(url, tries = 3) {
  let err;
  for (let k = 0; k < tries; k++) {
    try {
      const r = await fetch(url, {headers: UA, signal: AbortSignal.timeout(30000)});
      if (r.status === 429) { await sleep(15000); continue; }
      if (r.status === 404 || r.status === 400) return {__missing: r.status};
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) { err = e; await sleep(1500 * (k + 1)); }
  }
  throw err;
}

// Each adapter returns rows [ms, o, h, l, c, quoteVolume] for completed UTC days, oldest first, or null if not listed.
const ADAPTERS = {
  coinbase: async b => {          // BASE-USD, 300 candles per call, newest first
    const sym = (b === 'MATIC' ? 'MATIC' : b) + '-USD'; const rows = new Map(); let end = todayStart;
    for (let g = 0; g < 20; g++) {
      const start = Math.max(START, end - 299 * DAY);
      const j = await getJSON(`https://api.exchange.coinbase.com/products/${sym}/candles?granularity=86400&start=${new Date(start).toISOString()}&end=${new Date(end).toISOString()}`);
      if (j && j.__missing) return rows.size ? finish(rows) : null;
      if (!Array.isArray(j) || !j.length) break;
      for (const c of j) { const t = c[0] * 1000; if (t < todayStart) rows.set(t, [t, c[3], c[2], c[1], c[4], c[5] * c[4]]); }
      if (start <= START) break; end = start; await sleep(250);
    }
    return rows.size ? finish(rows) : null;
  },
  okx: async b => {               // BASE-USDT, 100 per call, paginate backwards with `after`
    const rows = new Map(); let after = '';
    for (let g = 0; g < 40; g++) {
      const j = await getJSON(`https://www.okx.com/api/v5/market/history-candles?instId=${b}-USDT&bar=1Dutc&limit=100${after ? '&after=' + after : ''}`);
      if (!j || j.code !== '0') return rows.size ? finish(rows) : null;
      const L = j.data || []; if (!L.length) break;
      for (const c of L) { const t = +c[0]; if (t < todayStart && c[8] === '1') rows.set(t, [t, c[1], c[2], c[3], c[4], c[7]]); }
      const oldest = Math.min(...L.map(c => +c[0])); if (oldest <= START || L.length < 100) break; after = oldest; await sleep(150);
    }
    return rows.size ? finish(rows) : null;
  },
  gate: async b => {              // BASE_USDT, up to 1000 points per call
    const rows = new Map(); let to = Math.floor(todayStart / 1000) - 1;
    for (let g = 0; g < 10; g++) {
      const from = Math.max(Math.floor(START / 1000), to - 999 * 86400);
      const j = await getJSON(`https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${b}_USDT&interval=1d&from=${from}&to=${to}`);
      if (j && (j.__missing || j.label)) return rows.size ? finish(rows) : null;
      if (!Array.isArray(j) || !j.length) break;
      for (const c of j) { const t = +c[0] * 1000; if (t < todayStart) rows.set(t, [t, c[5], c[3], c[4], c[2], c[1]]); }
      if (from <= Math.floor(START / 1000)) break; to = from - 1; await sleep(200);
    }
    return rows.size ? finish(rows) : null;
  },
  kucoin: async b => {            // BASE-USDT, up to 1500 per call, newest first
    const rows = new Map(); let end = Math.floor(todayStart / 1000) - 1;
    for (let g = 0; g < 10; g++) {
      const start = Math.max(Math.floor(START / 1000), end - 1499 * 86400);
      const j = await getJSON(`https://api.kucoin.com/api/v1/market/candles?type=1day&symbol=${b}-USDT&startAt=${start}&endAt=${end}`);
      if (!j || j.code !== '200000') return rows.size ? finish(rows) : null;
      const L = j.data || []; if (!L.length) break;
      for (const c of L) { const t = +c[0] * 1000; if (t < todayStart) rows.set(t, [t, c[1], c[3], c[4], c[2], c[6]]); }
      if (start <= Math.floor(START / 1000)) break; end = start - 1; await sleep(250);
    }
    return rows.size ? finish(rows) : null;
  },
  bitget: async b => {            // BASEUSDT, 200 per call, paginate with endTime
    const rows = new Map(); let endTime = todayStart;
    for (let g = 0; g < 40; g++) {
      const j = await getJSON(`https://api.bitget.com/api/v2/spot/market/history-candles?symbol=${b}USDT&granularity=1Dutc&endTime=${endTime}&limit=200`);
      if (!j || j.code !== '00000') return rows.size ? finish(rows) : null;
      const L = j.data || []; if (!L.length) break;
      for (const c of L) { const t = +c[0]; if (t < todayStart) rows.set(t, [t, c[1], c[2], c[3], c[4], c[6]]); }
      const oldest = Math.min(...L.map(c => +c[0])); if (oldest <= START || L.length < 200) break; endTime = oldest; await sleep(150);
    }
    return rows.size ? finish(rows) : null;
  },
  mexc: async b => {              // BASEUSDT, Binance-style klines
    const rows = new Map(); let t0 = START;
    for (let g = 0; g < 20; g++) {
      const j = await getJSON(`https://api.mexc.com/api/v3/klines?symbol=${b}USDT&interval=1d&startTime=${t0}&endTime=${todayStart - 1}&limit=1000`);
      if (!Array.isArray(j)) return rows.size ? finish(rows) : null;
      if (!j.length) break;
      for (const c of j) { const t = +c[0]; if (t < todayStart) rows.set(t, [t, c[1], c[2], c[3], c[4], c[7]]); }
      const last = +j[j.length - 1][0]; if (j.length < 1000 || last >= todayStart - DAY) break; t0 = last + DAY; await sleep(200);
    }
    return rows.size ? finish(rows) : null;
  },
  kraken: async b => {            // BASE+USD, the API returns only the most recent 720 daily candles
    const pair = (b === 'BTC' ? 'XBT' : b === 'DOGE' ? 'XDG' : b) + 'USD';
    const j = await getJSON(`https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=1440`);
    if (!j || (j.error && j.error.length) || !j.result) return null;
    const key = Object.keys(j.result).find(k => k !== 'last'); if (!key) return null;
    const rows = new Map(); for (const c of j.result[key]) { const t = c[0] * 1000; if (t < todayStart) rows.set(t, [t, c[1], c[2], c[3], c[4], c[6] * c[5]]); }
    return rows.size ? finish(rows) : null;
  },
};
function finish(map) { return [...map.keys()].sort((a, b) => a - b).map(k => map.get(k)); }
function writeCSV(path, rows) {
  fs.mkdirSync(path.slice(0, path.lastIndexOf('/')), {recursive: true});
  const body = 'date,open,high,low,close,quote_volume\n' + rows.map(r => [day(r[0]), num(r[1]), num(r[2]), num(r[3]), num(r[4]), num(r[5])].join(',')).join('\n') + '\n';
  fs.writeFileSync(path, zlib.gzipSync(body, {level: 9}));
}

const manifest = {built: new Date().toISOString(), coins: COINS.length, exchanges: {}, failures: []};
const only = (process.env.EXCHANGES || Object.keys(ADAPTERS).join(',')).split(',');
await Promise.all(only.map(async ex => {        // exchanges in parallel, coins sequential per exchange
  const m = manifest.exchanges[ex] = {listed: 0, coins: {}};
  let consecutiveErrors = 0;
  for (const b of COINS) {
    try {
      const rows = await ADAPTERS[ex](b); consecutiveErrors = 0;
      if (rows && rows.length) { writeCSV(`${OUT}/exchanges_1d/${ex}/${b}.csv.gz`, rows); m.listed++; m.coins[b] = {rows: rows.length, first: day(rows[0][0]), last: day(rows[rows.length - 1][0])}; }
    } catch (e) {
      manifest.failures.push(`${ex} ${b}: ${e.message}`);
      if (++consecutiveErrors >= 8) { manifest.failures.push(`${ex}: stopped after 8 consecutive errors (blocked?)`); break; }
    }
    await sleep(120);
  }
}));
fs.mkdirSync(OUT, {recursive: true});
fs.writeFileSync(`${OUT}/exchanges_manifest.json`, JSON.stringify(manifest, null, 1));
console.log(Object.entries(manifest.exchanges).map(([k, v]) => k + ':' + v.listed).join(' '), '| failures', manifest.failures.length);
