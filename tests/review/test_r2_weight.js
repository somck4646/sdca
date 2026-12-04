// Round-2 issue 4: moving the MTPI weight slider (what-if) must not close the SDCA campaign or allow trading.
const full = require('./run3.js'), A = require('./assert.js');
(async () => { const g = await full({now: Date.parse('2026-12-04T00:02:00Z')}); const ST = g.run('STATE');
  g.__store['sdca_v1'] = JSON.stringify({log: [{d: '2026-11-20', type: 'buy', legs: {B: {usd: 600, price: 60000}}}], start: '2026-11-01', mig37: true, mig35: true});
  g.run('RSPS.hld._set')({positions: [{id: '1', asset: 'BTC', qty: 0.01}], cashUSD: 1000, exits: []});
  A.ok(g.run('mtpiWeightMismatch()') === false, 'default weight = recorded weight');
  const w0 = ST.btcWeight; ST.btcWeight = 0.9;
  ST.mtpiSignals = ST.mtpiSignals.map((r, i, a) => i === a.length-1 ? Object.assign({}, r, {mtpi: 0.2, signal: 1}) : r); g.run('RSPS.invalidate()'); await g.tick(20);
  const bl = g.run('RSPS.hld.blockers(RSPS.hld.book())'), M = g.run('SDCA.model()');
  console.log('   blockers', JSON.stringify(bl).slice(0, 200));
  A.ok(bl.some(b => /what-if/.test(b)), 'weight mismatch blocks trade instructions');
  A.ok(!M.S.closed && !M.S.log.some(r => r.type === 'handover'), 'weight mismatch does not close the SDCA campaign');
  A.ok(!M.active, 'no SDCA buy instruction under a what-if weight');
  ST.btcWeight = w0; g.run('RSPS.invalidate()'); await g.tick(20);
  const M2 = g.run('SDCA.model()');
  A.ok(!g.run('RSPS.hld.blockers(RSPS.hld.book())').some(b => /what-if/.test(b)) && M2.S.closed, 'weight back to 65/35: no block, and the real MTPI print > 0 closes the campaign');
  A.done('test_r2_weight');
})().catch(e => { console.error(e); process.exit(1); });
