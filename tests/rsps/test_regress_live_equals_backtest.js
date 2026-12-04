// Regression (from /home/claude/audit_tests/eq.js idea): the backtest's allocation on the last close equals the live engine's.
const {makeEnv, synth} = require('./lib/load.js'); const {ok, near, done} = require('./lib/assert.js');
(async()=>{
  const g = makeEnv({quiet:true}); const S = synth(g); const R = g.RSPS, I = R._internals;
  await R.run(); const P = I.getPrices();
  ok(Object.keys(P).length >= 25, 'synthetic universe loaded ('+Object.keys(P).length+')');
  const res = I.compute(P);
  const prep = I.btPrepare(P, S.rows), pc = I.btPrecompute(prep); const T = prep.axis.length-1;
  ok(prep.axis[T] === res.lastDate, 'same last date '+prep.axis[T]);
  const caps = {majors:R.CFG.capMajors, alts:R.CFG.capAlts, hb:R.CFG.capHB};
  const bt = I.btAllocAt(T, prep, pc, caps, {}); const live = {}; for(const r of res.rows) if(r.alloc > 1e-6) live[r.asset] = r.alloc;
  const keys = [...new Set([...Object.keys(bt), ...Object.keys(live)])]; const mx = Math.max(0, ...keys.map(k => Math.abs((bt[k]||0)-(live[k]||0))));
  ok(mx < 1e-9, 'backtest allocation == live allocation (max diff '+mx+')');
  // a full backtest runs
  const r = I.btRun(prep, pc, Object.assign({startDate: prep.axis[200], capital:1000, feeRate:0.001, rebalanceEvery:3, caps}, I.btRealism()));
  ok(r.eq.length > 300 && isFinite(r.eq[r.eq.length-1].value), 'btRun produces a finite equity curve ('+r.eq.length+' days)');
  done('regress live == backtest');
})().catch(e => { console.error(e); process.exitCode = 1; });
