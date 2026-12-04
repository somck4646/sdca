// Live gated targets (Today/Rebalance) vs btRun holdings after trading on the last close, across MTPI values.
// Reviewer regression (round 2): live gated targets (Today/Rebalance) == btRun holdings after trading on the last close,
// across MTPI values. Adapted from /home/claude/review/h/eqgate.js (repo-relative paths, assertions).
const full=require('./run3.js'), A=require('./assert.js');
(async()=>{const g=await full({});const I=g.run('RSPS._internals');
 console.log('cfg',JSON.stringify(g.run('({em:RSPS.CFG.exposureMode,lo:RSPS.CFG.expLo,hi:RSPS.CFG.expHi,ro:RSPS.CFG.roTrendOn,frac:RSPS.CFG.roTrendFrac,ms:RSPS.CFG.msRegime,pvt:RSPS.CFG.portVolTarget,step:RSPS.CFG.expTrigStep,reb:RSPS.CFG.rebalDays})')));
 const base=g.run('STATE').mtpiSignals.map(r=>Object.assign({},r));
 let worst=0;
 for(const m of [-0.6,-0.05,0,0.04,0.1,0.12,0.15,0.2,0.3,0.45,0.6,0.9]){
  const rows=base.map(r=>Object.assign({},r));const L=rows[rows.length-1];L.mtpi=m;L.signal=m>0?1:m<0?-1:0;
  // keep previous row same sign so no flip on the last day
  g.run('STATE').mtpiSignals=rows; g.run('RSPS.invalidate()'); await g.tick(20);
  const tg=g.run('RSPS.hld.targets()'); const live=tg.t;
  const P=I.getPrices(); const P2={}; for(const a in P){ const arr=P[a].slice(); const l=arr[arr.length-1]; const nd=new Date(Date.parse(l.date+'T00:00:00Z')+864e5).toISOString().slice(0,10); arr.push(Object.assign({},l,{date:nd})); Object.assign(arr,{listing:P[a].listing}); P2[a]=arr; }
  const rows2=rows.concat([Object.assign({},L,{date:P2.BTC[P2.BTC.length-1].date})]);
  const prep=I.btPrepare(P2,rows2), pc=I.btPrecompute(prep);
  const caps={majors:g.RSPS.CFG.capMajors,alts:g.RSPS.CFG.capAlts,hb:g.RSPS.CFG.capHB};
  // start so that the previous day had same sign -> rebal daily
  const r=I.btRun(prep,pc,Object.assign({startDate:prep.axis[prep.axis.length-40],capital:1e6,feeRate:0,rebalanceEvery:1,caps,trackW:true},I.btRealism(),{costOf:null,slip:0,lag:0}));
  const W=r.W[r.W.length-1]; const keys=[...new Set([...Object.keys(W),...Object.keys(live)])];
  const mx=Math.max(0,...keys.map(k=>Math.abs((W[k]||0)-(live[k]||0))));worst=Math.max(worst,mx);
  console.log('mtpi',m.toFixed(2),'sleeve',tg.g.sleeve.toFixed(3),'held',!!tg.g.held,'res',!!tg.g.residual,'liveInv',tg.inv.toFixed(4),'btInv',Object.values(W).reduce((a,b)=>a+b,0).toFixed(4),'maxdiff',mx.toExponential(2), mx>1e-3?JSON.stringify({live,W}):'');
 }
 console.log('WORST',worst, g.__errs.slice(0,5));
 A.ok(worst<1e-3,'live targets == btRun holdings at every MTPI level (worst '+worst.toExponential(2)+')');
 A.ok(g.__errs.length===0,'no page errors');
 A.done('test_r2_eqgate');
})().catch(e=>{console.error(e);process.exit(1);});
