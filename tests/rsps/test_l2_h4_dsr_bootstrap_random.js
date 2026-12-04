// L2/H4: deflated Sharpe ratio (checked against a hand computation of the Bailey & López de Prado 2014 worked example),
// circular-block bootstrap of the Sharpe, random-selection test.
const {makeEnv, synth} = require('./lib/load.js'); const {ok, near, done} = require('./lib/assert.js');
(async()=>{
  const g = makeEnv({quiet:true}); synth(g); const R = g.RSPS, A = g.RSPS_AUDIT;
  // normal CDF / inverse sanity
  near(A.statPhi(1.959963985), 0.975, 2e-7, 'Phi(1.96) = 0.975'); near(A.statPhiInv(0.99), 2.326347874, 1e-7, 'PhiInv(0.99) = 2.3263');
  // Worked example (paper, sec. "numerical example"): N = 100 trials, annualised trial-Sharpe variance 1/2, T = 1250 daily
  // returns (5 years × 250), annualised Sharpe 2.5, skew −3, kurtosis 10 → DSR ≈ 0.90.
  // Hand computation:  γ = 0.5772156649;  Φ⁻¹(1−1/100) = 2.326347874;  Φ⁻¹(1−1/(100e)) = Φ⁻¹(0.996321206) = 2.68021
  const zA = 2.326347874, zB = A.statPhiInv(1 - 1/(100*Math.E)); near(zB, 2.68021, 2e-4, 'Φ⁻¹(1−1/(Ne)) ≈ 2.6802');
  const g0 = 0.5772156649, sr0Ann = Math.sqrt(0.5)*((1-g0)*zA + g0*zB);           // ≈ 1.7891 annualised
  const sr0 = sr0Ann/Math.sqrt(250), sr = 2.5/Math.sqrt(250);                       // per day: 0.11315 and 0.15811
  const z = (sr - sr0)*Math.sqrt(1249)/Math.sqrt(1 + 3*sr + (10-1)/4*sr*sr);        // ≈ 1.283
  const hand = A.statPhi(z);
  near(sr0Ann, 1.7891, 2e-3, 'hand: expected max Sharpe of 100 skill-less trials ≈ 1.789 (annualised)');
  near(hand, 0.9004, 2e-3, 'hand: DSR ≈ 0.9004 (paper value)');
  const D = A.deflatedSharpe({sr, T:1250, skew:-3, kurt:10, N:100, varSR: 0.5/250});
  near(D.dsr, hand, 1e-9, 'deflatedSharpe() == hand computation');
  near(D.sr0*Math.sqrt(250), sr0Ann, 1e-9, 'SR0 matches');
  ok(A.deflatedSharpe({sr, T:1250, skew:-3, kurt:10, N:2600, varSR: 0.5/250}).dsr < D.dsr, 'more trials → lower DSR');
  // moments: kurtosis is raw (normal ≈ 3)
  const rr = []; const rnd = A.robRng(5); for(let i=0;i<20000;i++){ let u = 0; while(!u) u = rnd(); rr.push(Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*rnd())*0.01); }
  const M = A.statMoments(rr, 0); near(M.kurt, 3, 0.15, 'raw kurtosis of normal returns ≈ 3'); near(M.skew, 0, 0.1, 'skew ≈ 0');
  const B = A.statBootSharpe(rr.map(x => x + 0.001), {n: 200}); ok(B.p5 < B.p50 && B.p50 < B.p95, 'bootstrap percentiles ordered ('+B.p5.toFixed(2)+' / '+B.p50.toFixed(2)+' / '+B.p95.toFixed(2)+')');
  near(B.p50, A.statMoments(rr.map(x => x + 0.001), 0).sr*Math.sqrt(365), 1.0, 'bootstrap median near the point Sharpe');
  // random-selection test on the synthetic universe
  await R.run(); await R.backtest(); await new Promise(r => setTimeout(r, 300));
  const RS = await A.statRandomSelection(20);
  ok(RS.n === 20 && RS.pct >= 0 && RS.pct <= 1 && isFinite(RS.med), 'random-selection runs (real Sharpe '+RS.real.sharpe.toFixed(2)+' at percentile '+(RS.pct*100).toFixed(0)+'%, random median '+RS.med.toFixed(2)+')');
  const RS2 = await A.statRandomSelection(20); ok(RS2.med === RS.med, 'random runs are seeded / reproducible');
  A.statRunDSR(); ok(/Deflated Sharpe ratio: \d/.test(String(g.__els['lab-rob-stat'].innerHTML)), 'DSR button renders');
  A.statRunBoot(); ok(/Bootstrap Sharpe/.test(String(g.__els['lab-rob-stat'].innerHTML)), 'bootstrap button renders');
  done('L2/H4');
})().catch(e => { console.error(e); process.exitCode = 1; });
