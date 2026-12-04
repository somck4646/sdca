// Round-2 issue 2 (owner decision b): after the hand-over the floor holds the SDCA coins until the RSPS invested share
// reaches it OR 14 calendar days have passed since the hand-over row; Today shows "hand-over day N of 14".
// Reviewer scenario sdhand.js (40% of the book in SDCA coins, RSPS invests only ~30% even at MTPI 1.0).
const full = require('./run3.js'), A = require('./assert.js');
(async () => { const g = await full({now: Date.parse('2026-12-04T00:02:00Z')}); const ST = g.run('STATE');
  const P = g.run('RSPS._internals.getPrices()'); const bp = P.BTC.at(-1).close, ep = P.ETH.at(-1).close, sp = P.SOL.at(-1).close;
  g.__store['sdca_v1'] = JSON.stringify({log: [{d: '2026-11-20', type: 'buy', legs: {B: {usd: 24000, price: bp}, E: {usd: 12000, price: ep}, S: {usd: 4000, price: sp}}}], start: '2026-11-01', mig37: true, mig35: true});
  g.run('RSPS.hld._set')({positions: [{id: '1', asset: 'BTC', qty: 24000/bp}, {id: '2', asset: 'ETH', qty: 12000/ep}, {id: '3', asset: 'SOL', qty: 4000/sp}], cashUSD: 60000, exits: []});
  const setM = async m => { ST.mtpiSignals = ST.mtpiSignals.map((r, i, a) => i >= a.length-3 ? Object.assign({}, r, {mtpi: m, signal: m > 0 ? 1 : m < 0 ? -1 : 0}) : r); g.run('RSPS.invalidate()'); await g.tick(20); };
  const out = {};
  for(const m of [-0.2, 0.05, 0.3, 1.0]){ await setM(m); const tg = g.run('RSPS.hld.targets()'); out[m] = tg;
    console.log('   mtpi', m, 'held', !!tg.g.held, 'rspsInv', (tg.g.rspsInv||0).toFixed(3), 'targetInv', tg.inv.toFixed(3), 'sdca', Object.keys(tg.sd).join(',')); }
  A.ok(out[0.3].g.held && out[1].g.held, 'within 14 days the floor holds the SDCA coins (RSPS share below the floor)');
  const sm = g.run('RSPS.hld.summary()');
  A.ok(sm.handover && sm.handover.day === 1 && sm.handover.of === 14, 'summary: hand-over day 1 of 14');
  g.run('RSPS.hld.renderToday()'); await g.tick(5);
  A.ok(/hand-over day 1 of 14/.test((g.__els['td-root']||{}).innerHTML || ''), 'Today shows "hand-over day 1 of 14"');
  // move the hand-over row 14 days back → day 15: floor released, targets follow the RSPS fully
  const S = JSON.parse(g.__store['sdca_v1']); const h = S.log.find(r => r.type === 'handover'); h.d = '2026-11-20'; g.__store['sdca_v1'] = JSON.stringify(S);
  g.run('RSPS.invalidate()'); await g.tick(20);
  const tg = g.run('RSPS.hld.targets()'), sm2 = g.run('RSPS.hld.summary()');
  console.log('   after 14 days: held', !!tg.g.held, 'targetInv', tg.inv.toFixed(3), 'day', sm2.handover && sm2.handover.day);
  A.ok(!tg.g.held && Object.keys(tg.sd).length === 0 && tg.rotating !== undefined, 'after 14 calendar days the floor no longer holds the SDCA coins');
  A.ok(Math.abs(tg.inv - out[1].g.rspsInv) < 0.02 || tg.inv <= out[1].inv, 'targets follow the RSPS (surplus to cash) — target invested ' + tg.inv.toFixed(3));
  A.ok(sm2.handover && sm2.handover.expired, 'summary marks the hand-over limit as passed');
  A.ok(g.__errs.length === 0, 'no page errors ' + g.__errs.slice(0, 2).join(' | '));
  A.done('test_r2_sdhand');
})().catch(e => { console.error(e); process.exit(1); });
