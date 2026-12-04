// Dynamic selected but universe.json missing / stale (> 100 days) / shrunken (< 15 members) / history missing:
// the dashboard falls back to the Static lists, says so in red (top of the RSPS page + Universe card) and in the
// Holdings warnings, and still computes the rankings on the static lists.
const {page, fixture, CUR} = require('./lib.js'); const A = require('../review/assert.js');
const STATIC_ASSETS = ['BTC','ETH','SOL','SUI','HYPE','BNB','LINK','ZEC','DOGE','XRP','PAXG','INJ','JUP','NEAR','ENA','TAO','ZROL','PENDLE','XMR','ONDO','AAVE','UNI','PUMP','AVAX','RENDER'];
(async () => {
  const cases = [
    ['file missing', {noFile: true}, /could not be loaded/],
    ['stale (as of 2026-07-01, 156 days)', {asof: '2026-07-01', quarters: [['2026-04-01', CUR]]}, /stale/],
    ['only 12 members', {cur: {alts: ['ZEC','XRP','BNB'], highBeta: ['ADA','SUI','UNI','PEPE','WLD']}}, /only 12 members/],
    ['history missing', {noHist: true}, /universe_history\.json/],
  ];
  for(const [name, o, re] of cases){
    const g = await page(Object.assign({mode: 'Dynamic', ticks: 6000}, o));
    const st = g.run('RSPS.univ.state()');
    A.ok(st.mode === 'Dynamic' && st.eff === 'Static' && re.test(st.err || ''), name + ': falls back to Static — ' + st.err);
    const assets = g.run('RSPS._internals.compute(RSPS._internals.getPrices())').hbRows.map(r => r.asset);
    A.ok(assets.length === 14 && assets.includes('PENDLE'), name + ': rankings use the static High Beta pool');
    const alert = (g.__els['univ-alert'] || {}).innerHTML || '';
    A.ok(/#b3261e/.test(alert) && /STATIC lists are in force/.test(alert), name + ': red warning at the top of the RSPS page');
    const body = (g.__els['univ-body'] || {}).innerHTML || '';
    A.ok(/Fallback to the Static lists/.test(body), name + ': red warning in the Universe card');
    const w = g.run('RSPS.hld.warnings(RSPS.hld.book())');
    A.ok(w.some(x => /STATIC lists are in force/.test(x)), name + ': Holdings / trade plan warning');
    // H2: the fallback BLOCKS trading until you accept the Static lists for today's close
    g.run('RSPS.hld._set')({positions: [{id: '1', asset: 'BTC', qty: 0.05}], cashUSD: 4000, exits: []});
    const bl = g.run('RSPS.hld.blockers(RSPS.hld.book())');
    A.ok(bl.univ && bl.some(x => /STATIC lists are in force/.test(x)), name + ': DO NOT TRADE (blocker, not just a warning)');
    g.run('RSPS.hld.render()'); await g.tick(5);
    const head = (g.__els['hp-head'] || {}).innerHTML || '';
    A.ok(/DO NOT TRADE/.test(head) && /RSPS\.hld\.acceptStatic\(\)/.test(head), name + ': block banner offers "Use the Static lists today"');
    g.run('RSPS.hld.acceptStatic()');
    const bl2 = g.run('RSPS.hld.blockers(RSPS.hld.book())'), w2 = g.run('RSPS.hld.warnings(RSPS.hld.book())');
    A.ok(!bl2.univ && !bl2.some(x => /STATIC lists/.test(x)) && w2.some(x => /STATIC lists are in force/.test(x)), name + ': accepted for today → no longer blocked, still a warning');
    g.__FDate._off += 864e5;
    A.ok(g.run('RSPS.hld.blockers(RSPS.hld.book())').univ === true, name + ': the acceptance lapses at the next UTC close');
    g.__FDate._off -= 864e5;
  }
  // recovery: a valid file → Dynamic again on the next load
  const g = await page({mode: 'Dynamic', ticks: 6000});
  A.ok(g.run('RSPS.univ.state()').eff === 'Dynamic' && !(g.__els['univ-alert'] || {}).innerHTML, 'valid file: Dynamic, no warning');
  g.run('RSPS.hld._set')({positions: [{id: '1', asset: 'BTC', qty: 0.05}], cashUSD: 4000, exits: []}); A.ok(!g.run('RSPS.hld.blockers(RSPS.hld.book())').univ, 'valid file: no universe blocker');
  // switching modes from the selector
  let done = false; g.run('RSPS.univ.setMode("Static")').then(() => { done = true; }, () => { done = true; }); for(let k = 0; k < 40 && !done; k++) await g.tick(500);
  A.ok(done, 'setMode finished (re-run with the new lists)');
  const s2 = g.run('RSPS.univ.state()'); const a2 = g.run('RSPS._internals.compute(RSPS._internals.getPrices())');
  A.ok(s2.mode === 'Static' && s2.eff === 'Static' && a2.hbRows.length === 14 && g.__store.rsps_universe_v1 === '{"mode":"Static"}', 'selector → Static: saved, static lists restored');
  A.ok(JSON.stringify(g.run('RSPS.univ.state()').btCoins.slice(0, 25)) === JSON.stringify(STATIC_ASSETS), 'Static fetch list identical to the original lists');
  A.done('test_dashboard_fallback');
})().catch(e => { console.error(e); process.exit(1); });
