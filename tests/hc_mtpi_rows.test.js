// Health check (RSPS block) MTPI rows: weighting FAIL on mismatch / PASS at 65/35; inputs row FAILs when stale/degraded.
// Loads the MTPI block, TrendMath and the RSPS block into one context and runs labHealthCheck() with stubs.
const assert = require('assert'), fs = require('fs'), vm = require('vm'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const blocks = [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const trend = blocks.find(s => /TREND MATH/.test(s.slice(0, 400))), rsps = blocks.find(s => /RSPS ENGINE/.test(s.slice(0, 400)));
async function runHC(storage, setup) {
  const c = require('./_load_mtpi.js')({ noInit: true, storage });
  let captured = '';
  const orig = c.document.getElementById;
  c.document.getElementById = (id) => id === 'lab-hc-tab' ? { set innerHTML(v) { captured = v; }, get innerHTML() { return captured; } } : orig(id);
  vm.runInContext(trend, c); vm.runInContext(rsps.replace('async function labHealthCheck(){', 'globalThis.__labHC = labHealthCheck; async function labHealthCheck(){'), c);   // test-only hook (function is inside the RSPS closure)
  if (setup) c.run(setup);
  await c.run('__labHC()');
  return captured.replace(/<[^>]+>/g, ' | ');
}
(async () => {
  let t = await runHC({}, "STATE.mtpiSignals = fillMTIPGaps(parseActualMTPI()); mtpiRefreshStale();");
  assert.ok(/BTC \/ TOTALES weighting \|[\s|]*PASS/.test(t), 'PASS at 65/35: ' + t.slice(0, 2000));
  assert.ok(/MTPI inputs[^|]*\|[\s|]*FAIL[\s|]*MTPI STALE: last valid reading 2026-07-05/.test(t), 'stale -> FAIL');
  t = await runHC({ mtpi_btc_weight: '0.9', mtpi_w_v3: '1' }, "STATE.mtpiSignals = [{date: new Date(Date.now()-864e5).toISOString().slice(0,10), mtpi: 0.2}]; mtpiRefreshStale(); mtpiSetDataSource('btc','Binance daily'); mtpiSetDataSource('tot','Binance daily basket (6/6 coins)');");
  assert.ok(/BTC \/ TOTALES weighting \|[\s|]*FAIL[\s|]*90 \/ 10/.test(t), 'FAIL at 90/10');
  assert.ok(/MTPI inputs[^|]*\|[\s|]*PASS/.test(t), 'inputs PASS when fresh + Binance');
  t = await runHC({ mtpi_btc_weight: '0' , mtpi_w_v3: '1'}, "");
  assert.ok(/BTC \/ TOTALES weighting \|[\s|]*FAIL[\s|]*0 \/ 100/.test(t), 'weight 0 displayed as 0, not 65');
  console.log('hc_mtpi_rows: PASS'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
