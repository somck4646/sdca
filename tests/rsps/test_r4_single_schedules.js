// R4/M4: robBook keeps every single rebalance schedule; decisions use the median single schedule; the live offset is reported.
const {makeEnv, synth} = require('./lib/load.js'); const {ok, near, done} = require('./lib/assert.js');
(async()=>{
  const g = makeEnv({quiet:true}); synth(g); const R = g.RSPS, A = g.RSPS_AUDIT;
  await R.run(); R.CFG.rebalDays = 3;
  const W = A.robBase(), cfg = R.rob.curCfg(); const bk = A.robBook(W, cfg);
  ok(bk.runs.length === 3 && bk.liveOff === 0, 'book keeps 3 single schedules; live offset 0 (dayNum % N === 0)');
  const ms = bk.runs.map(r => A.robMetR(A.robRets(r.v)).martin).sort((a,b)=>a-b);
  near(A.robM(bk).martin, ms[1], 1e-12, 'robM = median single schedule Martin');
  const avg = A.robMAvg(bk).martin; ok(Math.abs(avg - ms[1]) > 1e-6, 'averaged curve differs from the median schedule ('+avg.toFixed(3)+' vs '+ms[1].toFixed(3)+')');
  const sp = A.robSched(bk, 'martin'); near(sp.min, ms[0], 1e-12, 'min'); near(sp.max, ms[2], 1e-12, 'max');
  near(sp.live, A.robMetR(A.robRets(bk.runs[0].v)).martin, 1e-12, 'live schedule reported');
  const o = A.robOM(bk); ok(o && isFinite(o.med.upM) && isFinite(o.live.sharpe), 'priority metrics for the book (median + live)');
  // robSuite decision uses medians
  const arm = Object.assign({}, cfg, {capHB: 0.05}); const S = await R.rob.suite(cfg, arm, {full:false});
  near(S.dM, A.robM(S.A).martin - A.robM(S.B).martin, 1e-12, 'ΔMartin in the suite = difference of median single schedules');
  R.rob.render(S, 'test'); ok(/median single rebalance schedule/.test(String(g.__els['lab-rob-out'].innerHTML)) && /Up capture/.test(String(g.__els['lab-rob-out'].innerHTML)), 'robustness card shows schedule spread + priority metrics');
  done('R4');
})().catch(e => { console.error(e); process.exitCode = 1; });
