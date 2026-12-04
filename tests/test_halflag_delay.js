// btRun: half-day lag combined with delay > 0 applies the half/half split AFTER the delay (round-2 fix).
const F = require('./lib/fixture.js'), A = require('./lib/assert.js');
(async () => {
  const f = F.build({mtpi: () => 0.8}); await f.R.run(); const T = f.T;
  const P = T.get('PRICES'), prep = T.get('btPrepare')(P, f.rows), pc = T.get('btPrecompute')(prep);
  const startDate = f.rows[f.rows.length - 200].date, i0 = prep.axis.indexOf(startDate);
  const run = o => T.get('btRun')(prep, pc, Object.assign({startDate, capital: 1e6, feeRate: 0, rebalanceEvery: 3, detail: true}, o)).hist.turnover.slice(0, 2).map(x => [prep.axis.indexOf(x.time) - i0, +x.v.toFixed(3)]);
  const a = run({lag: 0.5}), b = run({lag: 0.5, delay: 3});
  console.log('  first executions [day, turnover] lag .5:', JSON.stringify(a), '| lag .5 + delay 3:', JSON.stringify(b));
  A.ok(a[0][0] === 0 && a[1][0] === 1 && Math.abs(a[0][1] - a[1][1]) < 0.02, 'no delay: half at the signal close, half at the next close');
  A.ok(b[0][0] === 3 && b[1][0] === 4, 'delay 3: first half at day 3, remainder at day 4 (was one full fill at day 4)');
  A.ok(Math.abs(b[0][1] - b[1][1]) < 0.02, 'delay 3: the two fills are halves');
  A.done('test_halflag_delay');
})().catch(e => { console.error(e); process.exit(1); });
