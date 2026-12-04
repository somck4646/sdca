// Round-2 issue 5: a coin that is genuinely unavailable can be excluded for the day ("I accept the ranking differs"):
// the RSPS is recomputed without it, the block becomes a WARN, and it resets at the next UTC close.
const full = require('./run3.js'), A = require('./assert.js');
(async () => {
  for(const [name, o] of [['XMR missing', {skip: ['XMR']}], ['XMR 1 day stale', {stale: {XMR: 2}}]]){
    const g = await full(Object.assign({now: Date.parse('2026-12-04T00:02:00Z')}, o));
    g.run('RSPS.hld._set')({positions: [{id: '1', asset: 'BTC', qty: 0.1}], cashUSD: 5000, exits: []});
    const bl = g.run('RSPS.hld.blockers(RSPS.hld.book())');
    A.ok(bl.length && bl.coins.includes('XMR'), name + ': blocked, XMR offered for exclusion');
    g.run('RSPS.hld.render()'); await g.tick(5);
    A.ok(/Exclude XMR today/.test((g.__els['hp-head']||{}).innerHTML || ''), name + ': banner offers "Exclude XMR today — I accept the ranking differs"');
    g.run('RSPS.hld.exclude')('XMR');
    const bl2 = g.run('RSPS.hld.blockers(RSPS.hld.book())'), td = g.run('RSPS.hld.today()'), w = g.run('RSPS.hld.warnings(RSPS.hld.book())');
    const res = g.run('RSPS._internals.getPrices()') && g.run('RSPS.hld.targets()');
    const rows = g.run('RSPS.hld.summary()');
    console.log('   ', name, '| blockers after', JSON.stringify(bl2), '| mode', td.mode, '| warn', w[0] && w[0].slice(0, 60));
    A.ok(bl2.length === 0 && td.mode !== 'blocked', name + ': no longer blocked after the acknowledgement');
    A.ok(w.some(x => /Excluded today/.test(x)), name + ': shown as a WARNING instead');
    A.ok(!Object.keys(res.t).includes('XMR') && rows.hb.indexOf('XMR') < 0, name + ': ranking recomputed without XMR');
    // next UTC day → exclusion lapses
    g.__FDate._off += 864e5;
    const ex = g.run('RSPS.hld.excluded()');
    A.ok(ex.length === 0, name + ': exclusion resets at the next UTC close');
  }
  A.done('test_r2_exclude');
})().catch(e => { console.error(e); process.exit(1); });
