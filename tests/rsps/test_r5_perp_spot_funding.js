// R5: HYPE uses Bybit spot where it exists and the perp only before spot started; perp segments pay funding (Bybit
// funding history, else a labelled 10%/yr drag); XMR flagged perp-only.
const {makeEnv, synth} = require('./lib/load.js'); const {ok, near, done} = require('./lib/assert.js');
(async()=>{
  const DAY = 864e5, today = Math.floor(Date.now()/DAY);
  const spotStart = (today-300)*DAY;
  const funding = []; for(let i=899;i>=0;i--) for(const h of [0,8,16]) funding.push([(today-i)*DAY + h*3600e3, 0.0001]);   // 0.01% per 8h
  funding.reverse();   // Bybit returns newest first
  const g = makeEnv({quiet:true}); const S = synth(g, {bybitStart: {'HYPEUSDT|spot': spotStart}, funding});
  const R = g.RSPS, I = R._internals, A = g.RSPS_AUDIT;
  await R.run(); const P = I.getPrices(); const H = P.HYPE, X = P.XMR;
  const sd = new Date(spotStart).toISOString().slice(0,10);
  ok(H && H.perpUntil === sd, 'HYPE: perp only before spot started ('+H.perpUntil+')');
  ok(H.filter(d => d.date >= sd).every(d => !d.perp) && H.filter(d => d.date < sd).every(d => d.perp), 'HYPE: spot rows from the spot start, perp rows before');
  // spot prices are the spot series (mock linear closes are 0.1% above spot)
  const sp = S.series.HYPEUSDT.find(c => new Date(c[0]).toISOString().slice(0,10) === H[H.length-1].date);
  near(H[H.length-1].close, sp[1], 1e-9, 'latest HYPE close = spot close');
  ok(H.fundingSrc === 'Bybit funding history' && Math.abs(H.funding[H[5].date] - 0.0003) < 1e-12 && !(sd in H.funding), 'HYPE perp days carry Bybit funding (3 × 0.01%/day), spot days none');
  ok(X.perpUntil > '9000' && X.every(d => d.perp) && X.fundingSrc === 'Bybit funding history', 'XMR: perp throughout with funding');
  // fallback when funding history is unavailable
  const g2 = makeEnv({quiet:true}); synth(g2, {bybitStart: {'HYPEUSDT|spot': spotStart}}); const f0 = g2.fetch; g2.fetch = async u => /funding/.test(u) ? {ok:false, status:500, json: async()=>({})} : f0(u);
  await g2.RSPS.run(); const H2 = g2.RSPS._internals.getPrices().HYPE;
  ok(/assumed 10%\/yr/.test(H2.fundingSrc) && Math.abs(H2.funding[H2[0].date] - 0.10/365) < 1e-12, 'no funding data → labelled 10%/yr drag');
  // backtest charges funding while holding a perp
  const prep = I.btPrepare(P, S.rows), pc = I.btPrecompute(prep); ok(prep.fund && prep.fund.XMR && prep.fund.XMR[prep.axis.length-1] > 0, 'btPrepare carries funding arrays');
  const r = I.btRun(prep, pc, Object.assign({startDate: prep.axis[200], capital:1000, feeRate:0.001, rebalanceEvery:3, caps:{majors:0.4, alts:0.7, hb:0.15}}, I.btRealism()));
  const held = r.eq.length; ok(r.fundingPaid > 0, 'funding paid in the backtest: $'+r.fundingPaid.toFixed(2));
  // UI flag
  const res = I.compute(P); R.CFG; ok(/PERP ONLY/.test(require('./lib/extract.js').rsps()), 'XMR flagged "PERP ONLY — not spot tradable" in the UI');
  done('R5');
})().catch(e => { console.error(e); process.exitCode = 1; });
