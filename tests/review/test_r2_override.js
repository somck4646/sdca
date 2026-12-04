// Round-2 issue 6: an undated/old manual price for a coin the dashboard cannot price (no live source) is kept, with its
// age shown as a WARNING (not a block); coins with a live source still expire after 24 h. Reviewer scenario gate.js.
const full = require('./run3.js'), A = require('./assert.js');
(async () => { const g = await full({now: Date.parse('2026-12-04T00:02:00Z'), skip: ['FOO']});
  g.run('RSPS.hld._set')({positions: [{id: 'a', asset: 'FOO', qty: 10, priceOverride: 2}, {id: 'b', asset: 'BTC', qty: 0.1, priceOverride: 1}], cashUSD: 1000, exits: []});
  const book = g.run('RSPS.hld.book()'), bl = g.run('RSPS.hld.blockers(RSPS.hld.book())'), w = g.run('RSPS.hld.warnings(RSPS.hld.book())');
  const foo = book.pos.find(x => x.a === 'FOO'), btc = book.pos.find(x => x.a === 'BTC');
  console.log('   FOO', foo.pr.usd, foo.pr.src, '| BTC', btc.pr.usd, btc.pr.src, '| blockers', JSON.stringify(bl), '| warn', JSON.stringify(w));
  A.ok(foo.pr.usd === 2 && /date unknown/.test(foo.pr.src), 'FOO (no live source): undated override kept, age shown');
  A.ok(!bl.some(b => /FOO/.test(b)), 'FOO no longer blocks trading');
  A.ok(w.some(x => /FOO/.test(x) && /no live source/.test(x)), 'FOO override shown as a WARNING');
  A.ok(btc.pr.usd !== 1 && /expired/.test(btc.pr.src), 'BTC (live source): undated override still expires');
  A.done('test_r2_override');
})().catch(e => { console.error(e); process.exit(1); });
