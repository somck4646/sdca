// L1/H3: rolling walk-forward (choose on train, score on the next unseen window, stitch OOS only); TIME halves in the suite;
// scan reports N changes tried; a gain must exceed its circular-block-bootstrap SE to be "robust".
const {makeEnv, synth} = require('./lib/load.js'); const {ok, near, done} = require('./lib/assert.js');
(async()=>{
  const g = makeEnv({quiet:true}); synth(g); const R = g.RSPS, A = g.RSPS_AUDIT;
  // circular block bootstrap indices
  const rnd = A.robRng(3), ix = A.robCBB(100, 20, rnd);
  ok(ix.length === 100 && ix.every(i => i >= 0 && i < 100), 'CBB: 100 indices in range');
  let contiguous = true; for(let k=0;k<100;k++) if(k % 20 && ix[k] !== (ix[k-1]+1) % 100) contiguous = false;
  ok(contiguous, 'CBB: blocks of 20 consecutive days, wrapping around');
  await R.run(); R.CFG.rebalDays = 3; const W = A.robBase(), base = R.rob.curCfg();
  const B = A.robBook(W, base);
  const same = A.robDMse(B, B, {n: 100}); ok(same.se === 0 && same.d === 0, 'identical books: ΔMartin 0, bootstrap SE 0');
  const arm = Object.assign({}, base, {capHB: 0.05}); const S = await R.rob.suite(base, arm, {full:false});
  ok(S.F.thalves && isFinite(S.F.thalves.d1) && isFinite(S.F.thalves.d2), 'suite has a TIME-halves flag (first/second half of the dates)');
  const n = S.B.d.length, mid = Math.floor((n-1)/2); near(S.F.thalves.d1, A.robM(S.A, 0, mid).martin - A.robM(S.B, 0, mid).martin, 1e-12, 'time half 1 = ΔMartin on the first half of the dates');
  ok(S.F.boot && isFinite(S.F.boot.se) && S.F.boot.se > 0 && S.F.boot.fail === !(S.dM > S.F.boot.se), 'bootstrap SE flag: fails unless ΔMartin > SE (SE '+S.F.boot.se.toFixed(3)+')');
  ok(S.verdict !== 'robust' || (S.dM > S.F.boot.se && !S.F.thalves.fail), 'verdict cannot be robust without beating the SE and both time halves');
  // walk-forward
  const cands = [{l:'cur', cfg: base}, {l:'hb5', cfg: Object.assign({}, base, {capHB: 0.05})}, {l:'ms3', cfg: Object.assign({}, base, {minScore: 3})}];
  const WF = await A.robWalkForward({train: 120, test: 60, cands});
  ok(WF.folds.length >= 3, WF.folds.length+' folds');
  let contig = true, noPeek = true; WF.folds.forEach((f,i) => { if(i && f.testFrom !== WF.folds[i-1].testTo) contig = false; if(!(f.trainTo <= f.testFrom)) noPeek = false; });
  ok(contig && noPeek, 'test windows follow each other; each training window ends where its test starts');
  // the pick is the best on the training window only
  const d = cands[0].d; let picksOk = true;
  for(const f of WF.folds){ const a = d.indexOf(f.trainFrom), s = d.indexOf(f.trainTo); let b = -1e9, l = ''; for(const c of cands){ const m = A.robMetR(A.robRets(c.v, a, s)).martin; if(m > b){ b = m; l = c.l; } } if(l !== f.pick) picksOk = false; }
  ok(picksOk, 'each pick = best Martin on its training window only');
  near(WF.chosen[WF.chosen.length-1], WF.folds.reduce((p,f)=>p*(1+f.ret),1), 1e-9, 'stitched OOS curve = product of the out-of-sample fold returns');
  ok(WF.d[0] === WF.folds[0].testFrom, 'stitched curve starts at the first out-of-sample day');
  A.robWFRender(WF); ok(/Walk-forward choice/.test(String(g.__els['lab-rob-wf'].innerHTML)), 'walk-forward table renders');
  ok(A.robTrials() >= 2600, 'trial counter starts at the ~2,600 recorded variants');
  done('L1/H3');
})().catch(e => { console.error(e); process.exitCode = 1; });
