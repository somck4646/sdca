// R16: High Beta slot ties are broken by score, then by 90-day dollar volume, then list order.
const {makeEnv, synth} = require('./lib/load.js'); const {ok, done} = require('./lib/assert.js');
(async()=>{
  const g = makeEnv({quiet:true}); const R = g.RSPS, I = R._internals, A = g.RSPS_AUDIT;
  const list = ['INJ','JUP','NEAR','ENA'], K = {INJ: 2, JUP: 3, NEAR: 2, ENA: 2};
  ok(A.pickHB(K, list).join() === 'JUP,INJ', 'no volume data → list order (old behaviour)');
  ok(A.pickHB(K, list, a => ({INJ: 1e6, NEAR: 5e7, ENA: 2e6})[a]).join() === 'JUP,NEAR', 'tie at 2.0 → the most liquid (NEAR) wins the slot');
  const rows = []; for(let i=0;i<100;i++) rows.push({close: 2, vol: i < 10 ? 1000 : 10}); ok(A.liq90(rows, 99) === 20, 'liq90 = average of the last 90 closes × volume');
  // live == backtest still holds with volume-aware ties (volumes differ per coin)
  const S = synth(g, {volMult: {INJ: 3, NEAR: 7, ENA: 2, TAO: 5}}); await R.run(); const P = I.getPrices();
  const prep = I.btPrepare(P, S.rows), pc = I.btPrecompute(prep), T = prep.axis.length-1; ok(prep.dv && prep.dv.NEAR[T] > 0, 'backtest carries dollar volume');
  const res = I.compute(P), e = I.btScoresAt(T, prep, pc, null); ok(res.hbSel.join() === e.hbSel.join(), 'live and backtest pick the same High Beta coins ('+res.hbSel.join()+')');
  done('R16');
})().catch(e => { console.error(e); process.exitCode = 1; });
