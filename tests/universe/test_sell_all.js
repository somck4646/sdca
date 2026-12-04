// A coin you hold that is no longer in the Dynamic universe (PENDLE left at the 2026-10-01 reconstitution) gets a 0%
// target: the trade plan shows it as "not in system" and SELL ALL at the next rebalance, with the reason. In Static mode
// the same holding is an ordinary High Beta coin. The DO NOT TRADE gate checks the dynamic members (a member without
// price data blocks trading, a coin outside the universe does not).
const {page} = require('./lib.js'); const A = require('../review/assert.js');
const HOLD = {positions: [{id: '1', asset: 'BTC', qty: 0.05}, {id: '2', asset: 'PENDLE', qty: 300}, {id: '3', asset: 'ZRO', qty: 100}], cashUSD: 4000, exits: []};
const lineOf = (html, coin) => { const i = html.indexOf('</em> ' + coin + '<'); const j = html.lastIndexOf('<tr', html.indexOf('>' + coin + '<')); return j >= 0 ? html.slice(j, html.indexOf('</tr>', j)) : ''; };
(async () => {
  const g = await page({mode: 'Dynamic'});
  g.run('RSPS.hld._set')(HOLD); g.run('RSPS.hld.render()'); await g.tick(20);
  const bl = g.run('RSPS.hld.blockers(RSPS.hld.book())'); A.ok(bl.length === 0, 'not blocked (' + JSON.stringify(bl) + ')');
  const tg = g.run('RSPS.hld.targets()'); A.ok(!tg.t.PENDLE, 'PENDLE target 0 in Dynamic mode');
  const html = (g.__els['hp-body'] || {}).innerHTML || '';
  const row = lineOf(html, 'PENDLE');
  A.ok(/SELL ALL/.test(row), 'trade plan: PENDLE → SELL ALL');
  A.ok(/not in system/.test(row), 'trade plan: PENDLE tagged "not in system"');
  A.ok(/left the Dynamic universe at the 2026-10-01 reconstitution/.test(row), 'reason shown: left the Dynamic universe at the 2026-10-01 reconstitution');
  const zr = lineOf(html, 'ZROL'); A.ok(zr && !/not in system/.test(zr), 'ZRO holding maps to the ZROL member (not "not in system")');
  const td = g.run('RSPS.hld.today()'); A.ok(td && ['full', 'hold', 'flip', 'resize', 'trend'].includes(td.mode), 'today mode ' + td.mode + (td.mode === 'hold' ? ' — sold at the next rebalance ' + td.nextReb : ''));
  // Static mode: PENDLE is a static High Beta coin
  const s = await page({mode: 'Static'});
  s.run('RSPS.hld._set')(HOLD); s.run('RSPS.hld.render()'); await s.tick(20);
  const r2 = lineOf((s.__els['hp-body'] || {}).innerHTML || '', 'PENDLE');
  A.ok(r2 && !/not in system/.test(r2) && /HB/.test(r2), 'Static mode: PENDLE is a High Beta coin, not "not in system"');
  // DO NOT TRADE gate on the dynamic list
  const b = await page({mode: 'Dynamic', boot: {skip: ['TRX']}});
  b.run('RSPS.hld._set')(HOLD);
  const bl2 = b.run('RSPS.hld.blockers(RSPS.hld.book())');
  A.ok(bl2.length && bl2.coins.includes('TRX'), 'a dynamic member without prices (TRX) blocks trading: ' + bl2[0]);
  b.run('RSPS.hld.render()'); await b.tick(20);
  A.ok(/DO NOT TRADE/.test((b.__els['hp-head'] || {}).innerHTML || ''), 'DO NOT TRADE banner shown');
  const c = await page({mode: 'Dynamic', boot: {skip: ['PENDLE']}});   // PENDLE: held, outside the universe, no daily data
  c.run('RSPS.hld._set')({positions: [{id: '1', asset: 'BTC', qty: 0.05}], cashUSD: 4000, exits: []});
  A.ok(c.run('RSPS.hld.blockers(RSPS.hld.book())').length === 0, 'a coin outside the universe without daily data does not block trading');
  A.done('test_sell_all');
})().catch(e => { console.error(e); process.exit(1); });
