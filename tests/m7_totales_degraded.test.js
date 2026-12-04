// M7: TOTALES proxy sets a visible 'degraded' flag when a basket coin fails or it falls back to ETH/BTC.
const assert = require('assert'); const L = require('./_load_mtpi.js'); const MF = require('./_mockfetch.js');
(async () => {
  let c = L({ noInit: true, fetch: MF() }); c.run('STATE.btcPrices=[]');
  await c.run('fetchTOTALESData()');
  assert.strictEqual(c.run('STATE.totalesDegraded'), null, 'full basket: not degraded');
  assert.ok(/^Binance daily basket \(6\/6/.test(c.run('STATE.mtpiDataSource.tot')));
  assert.strictEqual(c.run('mtpiDataWarnings().length'), 0);
  // one coin fails on every source -> partial
  c = L({ noInit: true, fetch: MF({ fail: ['SOLUSDT'] }) }); c.run('STATE.btcPrices=[]');
  await c.run('fetchTOTALESData()');
  assert.strictEqual(c.run('STATE.totalesDegraded.mode'), 'partial'); assert.deepStrictEqual([...c.run('STATE.totalesDegraded.missing')], ['SOL']);
  assert.ok(/TOTALES proxy degraded: basket missing SOL/.test(c.run("STATE.mtpiSignals=[{date:'2026-01-01'}]; STATE.mtpiMode='recorded'; mtpiModeLabel()")));
  // everything but ETH fails -> ETH-only
  c = L({ noInit: true, fetch: MF({ fail: ['BTCUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'DOGEUSDT'] }) }); c.run('STATE.btcPrices=[]');
  await c.run('fetchTOTALESData()');
  assert.strictEqual(c.run('STATE.totalesDegraded.mode'), 'eth'); assert.strictEqual(c.run('STATE.mtpiDataSource.degraded'), true);
  // everything fails -> BTC fallback
  c = L({ noInit: true, fetch: MF({ fail: ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'DOGEUSDT'] }) });
  c.run("STATE.btcPrices=[{date:'2026-01-01',close:1,open:1,high:1,low:1,volume:1}]");
  await c.run('fetchTOTALESData()');
  assert.strictEqual(c.run('STATE.totalesDegraded.mode'), 'btc');
  assert.ok(c.run('mtpiDataWarnings()').some(s => /TOTALES replaced by BTC/.test(s)));
  // health check reads it
  const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
  assert.ok(/'MTPI inputs \(data source, TOTALES proxy, freshness\)', dw\.length \? 'FAIL'/.test(html));
  console.log('m7_totales_degraded: PASS');
})().catch(e => { console.error(e); process.exit(1); });
