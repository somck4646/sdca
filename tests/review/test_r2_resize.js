// Round-2 issue 3: early resize with an ESTIMATED base (no "Mark rebalance done" yet) must be a full rebalance, never a
// pro-rata scale (the estimate assumes held:false and gave a ×4 scale of floor coins). Reviewer scenario resize.js.
const full = require('./run3.js'), A = require('./assert.js');
(async () => { const g = await full({now: Date.parse('2026-12-03T00:02:00Z')}); const ST = g.run('STATE');
  const set = fn => { ST.mtpiSignals = ST.mtpiSignals.map(r => { const o = Object.assign({}, r); const m = fn(o.date); if(m !== undefined){ o.mtpi = m; o.signal = m > 0 ? 1 : m < 0 ? -1 : 0; } return o; }); g.run('RSPS.invalidate()'); };
  const last = ST.mtpiSignals.at(-1).date;
  set(d => d >= '2026-10-01' ? 0.2 : undefined); await g.tick(20);
  const tg0 = g.run('RSPS.hld.targets()'); const px = a => g.run('RSPS._internals.getPrices()')[a].at(-1).close;
  g.run('RSPS.hld._set')({positions: Object.entries(tg0.t).map(([a, w], i) => ({id: 'p'+i, asset: a, qty: w*100000/px(a)})), cashUSD: 100000*(1 - tg0.inv), exits: []});
  set(d => d >= '2026-10-01' ? (d === last ? 0.5 : 0.2) : undefined); await g.tick(20);
  const td = g.run('RSPS.hld.today()');
  console.log('   floor@0.2 held', !!tg0.g.held, '| today', JSON.stringify({mode: td.mode, ratio: td.ratio, lr: td.lr}));
  A.ok(tg0.g.held, 'scenario: holdings are the hand-over floor at MTPI 0.2');
  A.ok(td.mode !== 'resize', 'estimated base → no pro-rata ×' + (td.ratio || '') + ' scale (mode ' + td.mode + ')');
  A.ok(td.mode === 'full' || td.mode === 'flip', 'full rebalance to the real targets instead');
  // with a STORED base the backtest resize rule still applies
  g.run('RSPS.hld._set')(Object.assign({}, g.run('RSPS.hld.state()'), {lastReb: {date: ST.mtpiSignals.at(-2).date, sl: 0.1111111111111111, held: false}}));
  const td2 = g.run('RSPS.hld.today()');
  A.ok(td2.mode === 'resize', 'stored base (RSPS-scaled holdings, held:false): backtest resize rule applies (mode ' + td2.mode + ')');
  g.run('RSPS.hld._set')(Object.assign({}, g.run('RSPS.hld.state()'), {lastReb: {date: ST.mtpiSignals.at(-2).date, sl: 0.1111111111111111, held: true}}));
  const td3 = g.run('RSPS.hld.today()');
  A.ok(td3.mode === 'full', 'stored base with the floor held: full re-check, as btRun rmLast.held (mode ' + td3.mode + ')');
  A.done('test_r2_resize');
})().catch(e => { console.error(e); process.exit(1); });
