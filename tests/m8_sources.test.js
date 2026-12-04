// M8: every source drops the in-progress UTC candle; STATE.mtpiDataSource flags non-Binance data; CoinCap v2 removed.
const assert = require('assert'); const L = require('./_load_mtpi.js'); const MF = require('./_mockfetch.js');
const today = new Date().toISOString().slice(0, 10);
(async () => {
  // Binance (mock includes today's in-progress bar) -> dropped even without RSPS loaded
  let c = L({ noInit: true, fetch: MF() });
  let rows = await c.run('fetchBTCData()');
  assert.ok(rows[rows.length - 1].date < today, 'Binance: in-progress candle dropped');
  assert.strictEqual(c.run('STATE.mtpiDataSource.btc'), 'Binance daily'); assert.strictEqual(c.run('STATE.mtpiDataSource.degraded'), false);
  // Binance down -> CryptoCompare: dropped + flagged, volume in coin units
  const mf = MF(); const base = mf; const ccOnly = (url) => /binance/.test(url) ? Promise.resolve({ ok: false, status: 451, json: () => ({}) }) : base(url);
  c = L({ noInit: true, fetch: ccOnly });
  rows = await c.run('fetchBTCData()');
  assert.ok(rows[rows.length - 1].date < today, 'CryptoCompare: in-progress candle dropped');
  assert.strictEqual(c.run('STATE.mtpiDataSource.btc'), 'CryptoCompare daily'); assert.strictEqual(c.run('STATE.mtpiDataSource.degraded'), true);
  const k = mf.gen('BTCUSDT').find(r => new Date(r[0]).toISOString().slice(0, 10) === rows[5].date);
  assert.ok(Math.abs(rows[5].volume - +k[5]) < 1e-9 && Math.abs(rows[5].quoteVolume - +k[7]) < 1e-6, 'CC volume = coin units, quoteVolume = USD');
  // Blockchain.info fallback: dropped + flagged
  const DAY = 864e5, t0 = Math.floor(Date.now() / DAY) * DAY;
  const bci = (url) => /blockchain\.info/.test(url) ? Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ values: Array.from({ length: 300 }, (_, i) => ({ x: (t0 - (299 - i) * DAY) / 1000, y: 100 + i })) }) }) : Promise.resolve({ ok: false, status: 500, json: () => ({}) });
  c = L({ noInit: true, fetch: bci });
  rows = await c.run('fetchBTCData()');
  assert.ok(rows[rows.length - 1].date < today, 'Blockchain.info: in-progress day dropped');
  assert.ok(/^Blockchain\.info/.test(c.run('STATE.mtpiDataSource.btc')) && c.run('STATE.mtpiDataSource.degraded'));
  // Coinpaprika: dropped
  const cp = (url) => /coinpaprika/.test(url) ? Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(Array.from({ length: 300 }, (_, i) => ({ time_open: new Date(t0 - (299 - i) * DAY).toISOString(), open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 }))) }) : Promise.resolve({ ok: false, status: 500, json: () => ({}) });
  c = L({ noInit: true, fetch: cp });
  rows = await c.run('fetchBTCData()');
  assert.ok(rows[rows.length - 1].date < today && /^Coinpaprika/.test(c.run('STATE.mtpiDataSource.btc')));
  // CoinCap v2 gone
  const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(!/api\.coincap\.io\/v2/.test(html) && !/function fetchFromCoinCap/.test(html), 'dead CoinCap v2 call removed');
  console.log('m8_sources: PASS');
})().catch(e => { console.error(e); process.exit(1); });
