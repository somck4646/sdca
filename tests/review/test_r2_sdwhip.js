// Round-2 issue 1 (owner decision a): a one-day MTPI blip ends the campaign, but the coins already bought keep counting
// as deployed until the hand-over parcel is rotated, and the 0.90 latch stays until then. Reviewer scenario sdwhip.js.
const full = require('./run3.js'), A = require('./assert.js');
(async () => { const g = await full({now: Date.parse('2026-12-04T00:02:00Z')}); const ST = g.run('STATE');
  const P = g.run('RSPS._internals.getPrices()'); const bp = P.BTC.at(-1).close, ep = P.ETH.at(-1).close, sp = P.SOL.at(-1).close;
  g.__store['sdca_v1'] = JSON.stringify({log: [{d: '2026-11-20', type: 'buy', legs: {B: {usd: 24000, price: bp}, E: {usd: 12000, price: ep}, S: {usd: 4000, price: sp}}}], start: '2026-11-01', switchedOn: '2026-11-19', mig37: true, mig35: true});
  g.run('RSPS.hld._set')({positions: [{id: '1', asset: 'BTC', qty: 24000/bp}, {id: '2', asset: 'ETH', qty: 12000/ep}, {id: '3', asset: 'SOL', qty: 4000/sp}], cashUSD: 60000, exits: []});
  const setM = async m => { ST.mtpiSignals = ST.mtpiSignals.map((r, i, a) => i >= a.length-1 ? Object.assign({}, r, {mtpi: m, signal: m > 0 ? 1 : m < 0 ? -1 : 0}) : r); g.run('RSPS.invalidate()'); await g.tick(20); };
  const M = () => g.run('SDCA.model()');
  await setM(-0.2); const m0 = M();
  await setM(0.03); const m1 = M();
  await setM(-0.02); const m2 = M();
  for(const [l, m] of [['neg', m0], ['blip +0.03', m1], ['neg again', m2]]) console.log('  ', l, 'bucket', Math.round(m.bucket), 'deployed', Math.round(m.deployed), 'remaining', Math.round(m.remaining), 'latch', m.S.switchedOn, 'closed', JSON.stringify(m.S.closed));
  A.ok(m1.S.closed && m1.bk.parcel && !m1.bk.parcel.done, 'blip closes the campaign (owner rule) and writes the parcel');
  A.ok(Math.abs(m1.deployed - m0.deployed) < 1 && Math.abs(m2.deployed - m0.deployed) < 1, 'parcel still counts as deployed after the blip and in the new campaign (' + Math.round(m2.deployed) + ')');
  A.ok(m2.remaining <= m0.remaining + 1, 'new campaign cannot exceed the bucket (remaining ' + Math.round(m2.remaining) + ', was ' + Math.round(m0.remaining) + ')');
  A.ok(m1.S.switchedOn === '2026-11-19' && m2.S.switchedOn === '2026-11-19', '0.90 latch kept until the parcel is done');
  A.ok(g.__errs.length === 0, 'no page errors ' + g.__errs.slice(0, 2).join(' | '));
  A.done('test_r2_sdwhip');
})().catch(e => { console.error(e); process.exit(1); });
