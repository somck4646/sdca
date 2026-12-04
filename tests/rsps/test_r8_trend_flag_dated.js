// R8: the trend-flag ×1.2 boost applies only from the date the flag was set (no rewriting of history); live == backtest.
const {makeEnv, synth} = require('./lib/load.js'); const {ok, done} = require('./lib/assert.js');
(async()=>{
  const g = makeEnv({quiet:true, store:{rsps_model_cfg_v4: JSON.stringify({cfgVer:7, preset:'Balanced', trendFlags:{ETH:1}})}});
  const S = synth(g); const R = g.RSPS, I = R._internals, A = g.RSPS_AUDIT;
  const y = new Date(Date.now()-864e5).toISOString().slice(0,10);
  ok(R.CFG.trendFlags.ETH === y, 'legacy undated flag migrated to start at the last confirmed close ('+R.CFG.trendFlags.ETH+')');
  ok(A.trendFlagOn('ETH', y) && !A.trendFlagOn('ETH', '2025-01-01'), 'boost on from the flag date, off before it');
  await R.run(); const P = I.getPrices(); const prep = I.btPrepare(P, S.rows), pc = I.btPrecompute(prep);
  const T = prep.axis.length-1, t0 = T-300, caps = {majors:R.CFG.capMajors, alts:R.CFG.capAlts, hb:R.CFG.capHB};
  const e1 = I.btScoresAt(t0, prep, pc, null); R.CFG.trendFlags = {}; const e0 = I.btScoresAt(t0, prep, pc, null);
  ok(e1.kMap.ETH === e0.kMap.ETH, 'a flag set now does not change scores 300 days ago');
  const c = Object.keys(e0.kMap).find(a => e0.kMap[a] > 0); R.CFG.trendFlags = {[c]: prep.axis[t0]}; const e2 = I.btScoresAt(t0, prep, pc, null);
  ok(Math.abs(e2.kMap[c] - e0.kMap[c]*1.2) < 1e-12, 'flag dated on that day boosts '+c+' ×1.2 ('+e0.kMap[c]+' → '+e2.kMap[c]+')');
  R.CFG.trendFlags = {[c]: prep.axis[t0+1]}; ok(I.btScoresAt(t0, prep, pc, null).kMap[c] === e0.kMap[c], 'flag dated the next day: no boost yet');
  R.CFG.trendFlags = {ETH: prep.axis[T]}; const res = I.compute(P); const bt = I.btAllocAt(T, prep, pc, caps, {});
  const live = {}; for(const r of res.rows) if(r.alloc > 1e-6) live[r.asset] = r.alloc;
  const ks = [...new Set([...Object.keys(bt), ...Object.keys(live)])]; ok(Math.max(0, ...ks.map(k => Math.abs((bt[k]||0)-(live[k]||0)))) < 1e-9, 'live == backtest on the last close with a flag dated on it');
  done('R8');
})().catch(e => { console.error(e); process.exitCode = 1; });
