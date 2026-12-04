// T1/M1: default weighting = recorded weighting (65/35), migration to 90/10 removed and undone once,
// health-check FAILs on mismatch, 0 weight displayed as 0 (not 65).
const assert = require('assert'); const L = require('./_load_mtpi.js');
let c = L({ noInit: true });
assert.strictEqual(c.run('STATE.btcWeight'), 0.65, 'default btcWeight must be 0.65');
assert.strictEqual(c.run('STATE.recordedWeight'), 0.65);
assert.strictEqual(c.run('mtpiWeightMismatch()'), false, 'default must use the recorded log');
// old migration must not force a stored 0.65 to 0.90
c = L({ noInit: true, storage: { mtpi_btc_weight: '0.65' } });
assert.strictEqual(c.run('STATE.btcWeight'), 0.65, 'stored 0.65 must stay 0.65');
// a 0.9 written by the old migration is undone once
c = L({ noInit: true, storage: { mtpi_btc_weight: '0.9', mtpi_w_v2: '1' } });
assert.strictEqual(c.run('STATE.btcWeight'), 0.65, 'migration-written 0.9 must be restored to 0.65');
assert.strictEqual(c.__store.mtpi_w_v3, '1');
// ... but only once: a later deliberate 0.9 is kept
c = L({ noInit: true, storage: { mtpi_btc_weight: '0.9', mtpi_w_v2: '1', mtpi_w_v3: '1' } });
assert.strictEqual(c.run('STATE.btcWeight'), 0.9);
assert.strictEqual(c.run('mtpiWeightMismatch()'), true);
assert.ok(/WARNING: not your TradingView MTPI/.test(c.run("STATE.mtpiMode='live'; STATE.mtpiSignals=[{date:'2026-01-01'}]; mtpiModeLabel()")));
// recordedWeight 0 is honoured (no `|| 0.65`)
c = L({ noInit: true, storage: { mtpi_rec_weight: '0' } });
assert.strictEqual(c.run('mtpiRecordedWeight()'), 0);
// no `btcWeight || 0.65` left anywhere in index.html
const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
assert.ok(!/btcWeight\s*\|\|\s*0\.65/.test(html), 'btcWeight || 0.65 display bug still present');
assert.ok(!/recordedWeight\s*\|\|\s*0\.65/.test(html));
assert.ok(/'BTC \/ TOTALES weighting', mis \? 'FAIL'/.test(html), 'health check must FAIL on mismatch');
console.log('t1_weight_default: PASS');
