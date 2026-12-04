// H2/D3 + Red Team A: no BUY/SELL instructions on Today / Holdings / Your Rebalance when a universe coin failed to load or
// is stale, the MTPI is older than the price date or flagged stale, or a holding has no price. Today shows MTPI + date.
const F = require('./lib/fixture.js'), A = require('./lib/assert.js');
const CAP = ['hp-head','hp-body','td-root','hl-auto','hl-kpis','hl-pos','hl-hb','hl-exits','hl-updated','hl-status'];
async function scen(name, opts, setup){
  const f = F.build(Object.assign({capture: CAP}, opts)); await f.R.run();
  const T = f.T; T.get('hldLoad()');
  T.run("HLD.s.positions = [{id:'b', asset:'BTC', qty: 0.1}, {id:'x', asset:'ETH', qty: 1}]; HLD.s.cashUSD = 5000;");
  if(setup) setup(f);
  T.get('hldRenderAll')();
  const N = f.g.__nodes, td = T.get('(() => { const b = hldBook(), t = hldTargets(); return t ? hldToday(b, t) : null; })()');
  return {f, T, td, plan: (N['hp-head']||{}).innerHTML + (N['hp-body']||{}).innerHTML, today: (N['td-root']||{}).innerHTML, auto: (N['hl-auto']||{}).innerHTML};
}
const noTrades = h => !/>(BUY|SELL|SELL ALL)</.test(h) && !/hp-buy|hp-sell|<em class="[bs]">/.test(h);
(async () => {
  let r = await scen('clean', {});
  A.ok(r.td.mode !== 'blocked', 'clean data: not blocked (mode ' + r.td.mode + ')');
  A.ok(/close \d{4}-\d\d-\d\d UTC/.test(r.today), 'Today shows the MTPI value with its date');
  A.ok(/RSPS target/.test(r.plan) && /Mark rebalance done/.test(r.plan), 'clean data: Your Rebalance renders its table and the Mark rebalance done action');
  r = await scen('missing coin', {skip: ['ZEC']});
  A.ok(r.td.mode === 'blocked' && r.td.blockers.some(b => /ZEC/.test(b)), 'failed coin (ZEC) blocks: ' + (r.td.blockers||[]).join(' | '));
  A.ok(/DO NOT TRADE/.test(r.plan) && noTrades(r.plan), 'Your Rebalance: red banner, no BUY/SELL list');
  A.ok(/DO NOT TRADE/.test(r.today) && noTrades(r.today), 'Today: red banner, no BUY/SELL list');
  A.ok(/DO NOT TRADE/.test(r.auto) && !/Units to sell/.test(r.auto), 'Holdings: exit list replaced by the banner');
  r = await scen('stale coin', {stale: {LINK: 3}});
  A.ok(r.td.mode === 'blocked' && r.td.blockers.some(b => /LINK/.test(b)), 'stale coin (LINK 3 days old) blocks');
  r = await scen('stale mtpi', {mtpiLag: 3});
  A.ok(r.td.mode === 'blocked' && r.td.blockers.some(b => /MTPI ends/.test(b)), 'MTPI older than the price date blocks');
  r = await scen('flag', {}, f => { f.g.STATE.mtpiStale = true; });
  A.ok(r.td.mode === 'blocked' && r.td.blockers.some(b => /flagged stale/.test(b)), 'STATE.mtpiStale blocks');
  r = await scen('mtpiLatestDate', {}, f => { f.g.mtpiLatestDate = () => '2020-01-01'; });
  A.ok(r.td.mode === 'blocked', 'mtpiLatestDate() older than the price date blocks (used when present)');
  r = await scen('no price', {}, f => { f.T.run("HLD.s.positions.push({id:'q', asset:'FOOBAR', qty: 5})"); });
  A.ok(r.td.mode === 'blocked' && r.td.blockers.some(b => /FOOBAR/.test(b)), 'holding with no price blocks');
  A.done('test_trade_gate');
})().catch(e => { console.error(e); process.exit(1); });
