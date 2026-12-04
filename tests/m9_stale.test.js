// M9: when the live MTPI fails, the old log is NOT presented as today's signal: STATE.mtpiStale + last valid date.
const assert = require('assert'); const L = require('./_load_mtpi.js'); const MF = require('./_mockfetch.js');
(async () => {
  const yday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  // network down: init shows the log, live extension fails -> stale
  let c = L({});   // runs init(); fetch rejects
  await new Promise(r => setTimeout(r, 400));
  assert.strictEqual(c.run('STATE.mtpiStale'), true, 'stale when live failed');
  assert.strictEqual(c.run('STATE.mtpiLastValidDate'), '2026-07-05');
  assert.strictEqual(c.run('mtpiLatestDate()'), '2026-07-05');
  assert.ok(c.run('STATE.mtpiSignals.length') > 800, 'log kept for history');
  assert.ok(/MTPI STALE: last valid reading 2026-07-05/.test(c.run('mtpiDataWarnings().join()')), c.run('mtpiDataWarnings().join()'));
  assert.ok(/live MTPI failed/.test(c.run('mtpiDataWarnings().join()')));
  // composeMTPI without live signals -> stale, no rows fabricated
  c.run('STATE.liveSignals = null'); const rows = c.run('composeMTPI()');
  assert.strictEqual(rows[rows.length - 1].date, '2026-07-05'); assert.strictEqual(c.run('STATE.mtpiStale'), true);
  // network up: live extension reaches yesterday -> not stale
  c = L({ fetch: MF({ days: 1500 }) });
  await new Promise(r => setTimeout(r, 1500));
  for (let k = 0; k < 40 && c.run('STATE.mtpiStale') !== false; k++) await new Promise(r => setTimeout(r, 250));
  assert.strictEqual(c.run('STATE.mtpiMode'), 'hybrid');
  assert.strictEqual(c.run('mtpiLatestDate()'), yday, 'hybrid series reaches the last confirmed close');
  assert.strictEqual(c.run('STATE.mtpiStale'), false);
  assert.strictEqual(c.run('mtpiDataWarnings().length'), 0);
  console.log('m9_stale: PASS');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
