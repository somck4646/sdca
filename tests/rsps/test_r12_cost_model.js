// R12: the per-coin cost model (robCostR2: 0.075% fee + liquidity-tier impact) is the default in the main backtest.
const {makeEnv, synth} = require('./lib/load.js'); const {ok, near, done} = require('./lib/assert.js');
(async()=>{
  const g = makeEnv({quiet:true}); const S = synth(g); const R = g.RSPS, I = R._internals;
  ok(R.CFG.costModel === 'Per-coin', 'default cost model = per coin');
  const c = I.btRealism().costOf; near(c.BTC, 0.00075+0.0002, 1e-12, 'BTC 0.095%'); near(c.PENDLE, 0.00075+0.0025, 1e-12, 'thin coin 0.325%'); ok(c.TIA > 0, 'history coins costed too');
  await R.run(); const P = I.getPrices(); const prep = I.btPrepare(P, S.rows), pc = I.btPrecompute(prep);
  const base = {startDate: prep.axis[200], capital:1000, feeRate:0.001, rebalanceEvery:3, caps:{majors:0.4, alts:0.7, hb:0.15}};
  const a = I.btRun(prep, pc, Object.assign({}, base, I.btRealism()));
  const b = I.btRun(prep, pc, Object.assign({}, base, I.btRealism(), {costOf: null}));
  ok(Math.abs(a.feesPaid - b.feesPaid) > 1e-6, 'per-coin fees differ from the flat model ($'+a.feesPaid.toFixed(2)+' vs $'+b.feesPaid.toFixed(2)+')');
  R.CFG.costModel = 'Flat'; ok(I.btRealism().costOf === null, 'Flat switches back to fee + slippage');
  R.CFG.costModel = 'Per-coin'; await R.backtest(); await new Promise(r => setTimeout(r, 200));
  ok(/costs per coin/.test(String(g.__els['ts-config'].innerHTML)), 'tear sheet states the cost model');
  done('R12');
})().catch(e => { console.error(e); process.exitCode = 1; });
