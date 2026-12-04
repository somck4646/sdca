// Round-2 issue 7: a page left open across 00:00 UTC shows one clear message (not a list of every coin) and re-runs the
// RSPS by itself (debounced); after the re-run the new close is loaded. Reviewer scenario gate.js ("page open across midnight").
const full = require('./run3.js'), A = require('./assert.js');
(async () => { const g = await full({now: Date.parse('2026-12-03T23:58:00Z')});
  const d0 = g.run('RSPS._internals.getPrices().BTC.at(-1).date');
  g.__vt += 5*60e3; g.__FDate._off = g.__vt;   // now 00:03 UTC, data still to the previous close
  const fetchN = g.__fetchLog.length;
  const bl = g.run('RSPS.hld.blockers(RSPS.hld.book())');
  console.log('   before:', JSON.stringify(bl));
  A.ok(bl.length === 1 && /refreshing automatically/.test(bl[0]), 'one clear "new close — refreshing" message instead of every coin');
  g.run('RSPS.hld.blockers(RSPS.hld.book())');   // second call inside the debounce window
  await g.tick(6000);
  const d1 = g.run('RSPS._internals.getPrices().BTC.at(-1).date'), bl2 = g.run('RSPS.hld.blockers(RSPS.hld.book())');
  console.log('   data', d0, '→', d1, '| fetches', g.__fetchLog.length - fetchN, '| after:', JSON.stringify(bl2).slice(0, 200));
  A.ok(d1 > d0, 'RSPS re-ran by itself and loaded the new close (' + d1 + ')');
  A.ok(!bl2.some(b => /refreshing automatically|older than the latest/.test(b)), 'no stale-close block after the re-run');
  A.done('test_r2_midnight');
})().catch(e => { console.error(e); process.exit(1); });
