// R17: gaps are carried flat for at most 3 days (flagged); a coin whose data stops is exited at its last price, flagged,
// and never silently carried at a frozen price.
const {makeEnv, synth} = require('./lib/load.js'); const {ok, near, done} = require('./lib/assert.js');
(async()=>{
  const g = makeEnv({quiet:true}); const S = synth(g); const R = g.RSPS, I = R._internals, A = g.RSPS_AUDIT;
  await R.run(); const P = I.getPrices(); const caps = {majors:0.4, alts:0.7, hb:0.15};
  const prep0 = I.btPrepare(P, S.rows), pc0 = I.btPrecompute(prep0), T = prep0.axis.length-1;
  const opt = {startDate: prep0.axis[150], capital:1000, feeRate:0.001, rebalanceEvery:3, caps, trackW:true, cashYield:0, lag:0};
  const r0 = I.btRun(prep0, pc0, opt);
  // a non-BTC coin held 12 days before the end
  const k = r0.W.length-12; const coin = Object.keys(r0.W[k]).find(a => a !== 'BTC' && r0.W[k][a] > 0.01);
  ok(!!coin, 'found a coin held near the end: '+coin);
  // its data stops 11 days before the end
  const cut = prep0.axis[T-10]; const P2 = Object.assign({}, P); P2[coin] = P[coin].filter(d => d.date < cut); P2[coin].listing = P[coin].listing;
  // and another coin has a 2-day hole (carried flat, flagged)
  const hole = ['ETH','SOL'].find(a => a !== coin); const h1 = prep0.axis[T-100], h2 = prep0.axis[T-99]; P2[hole] = P[hole].filter(d => d.date !== h1 && d.date !== h2);
  const prep = I.btPrepare(P2, S.rows), pc = I.btPrecompute(prep);
  const gS = prep.gaps.find(x => x.a === coin), gH = prep.gaps.find(x => x.a === hole);
  ok(gS && !gS.resumed && gS.days === 11, 'data stop flagged ('+coin+' '+gS.from+' → '+gS.to+', '+gS.days+' days)');
  ok(gH && gH.resumed && gH.days === 2 && prep.px[hole][T-99] === prep.px[hole][T-101], 'a 2-day hole is carried flat and flagged');
  ok(prep.px[coin][T-10+2] != null && prep.px[coin][T-10+3] == null && prep.px[coin][T] == null, 'carried flat for 3 days only, then no tradable price');
  ok(prep.pxSig[coin][T] === prep.px[coin][T-8], 'indicator series still carried (no NaN in RSI/EMA)');
  const r = I.btRun(prep, pc, opt);
  const ex = r.gapExits.find(x => x.a === coin);
  ok(!!ex && ex.lastDate === prep.axis[T-8], coin+' exited at its last available price ('+(ex && ex.lastDate)+')');
  ok(r.W.slice(-6).every(w => !(w[coin] > 0)), 'not held after the exit');
  ok(isFinite(r.eq[r.eq.length-1].value) && r.eq.every(p => p.value > 0), 'equity stays finite (no -100% from a missing price)');
  const e = I.btScoresAt(T, prep, pc, null); ok(!e.order.includes(coin) && !e.hbSel.includes(coin), 'stopped coin is not ranked');
  done('R17');
})().catch(e => { console.error(e); process.exitCode = 1; });
