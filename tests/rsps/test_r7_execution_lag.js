// R7: "Next open" renamed "Signal close (no lag)"; new "Half-day lag" (half the move at the signal close, half next close);
// a stored "Next open" maps to "Signal close"; the health check shows signal close vs next close.
const {makeEnv, synth} = require('./lib/load.js'); const {ok, near, done} = require('./lib/assert.js');
(async()=>{
  const g = makeEnv({quiet:true, store:{rsps_model_cfg_v4: JSON.stringify({cfgVer:7, preset:'Balanced', execMode:'Next open'})}});
  const S = synth(g); const R = g.RSPS, I = R._internals;
  ok(R.CFG.execMode === 'Signal close', 'stored "Next open" migrated to "Signal close"');
  R.CFG.execMode = 'Half-day lag'; ok(I.btRealism().lag === 0.5, 'Half-day lag → lag 0.5');
  R.CFG.execMode = 'Next close'; ok(I.btRealism().lag === 1, 'Next close → lag 1');
  R.CFG.execMode = 'Signal close'; ok(I.btRealism().lag === 0, 'Signal close → lag 0');
  await R.run(); const P = I.getPrices(); const prep = I.btPrepare(P, S.rows), pc = I.btPrecompute(prep);
  // find a start day where the MTPI is positive so the first decision buys
  let st = 300; while(!(prep.score[st] > 0.5)) st++;
  const caps = {majors:R.CFG.capMajors, alts:R.CFG.capAlts, hb:R.CFG.capHB};
  const run = lag => I.btRun(prep, pc, {startDate: prep.axis[st], capital:1, feeRate:0, slip:0, rebalanceEvery:3, caps, lag, cashYield:0});
  const e0 = run(0).eq[1].value, e1 = run(1).eq[1].value, eh = run(0.5).eq[1].value;
  near(e1, 1, 1e-12, 'next close: no position on the first day');
  near(eh - 1, (e0 - 1)/2, 1e-9, 'half-day lag: first-day P&L is half of the no-lag P&L (half the position filled at the signal close)');
  const f0 = run(0), fh = run(0.5), f1 = run(1); const L = f0.eq.length-1;
  ok(isFinite(fh.eq[L].value) && fh.eq[L].value !== f0.eq[L].value && fh.eq[L].value !== f1.eq[L].value, 'half-day lag gives its own full-period result');
  // health check row
  await R.backtest(); await new Promise(r => setTimeout(r, 300));
  const A = g.RSPS_AUDIT; await A.labHealthCheck();
  const hc = String(g.__els['lab-hc-tab'].innerHTML);
  ok(/Execution: signal close vs next close/.test(hc) && /next close \(\+1 day\): Sharpe/.test(hc), 'health check shows signal close vs next close');
  ok(!/Next open/.test(String(g.__els['ts-config'].innerHTML)) && /signal close \(no lag\)/.test(String(g.__els['ts-config'].innerHTML)), 'tear sheet labels execution "signal close (no lag)"');
  done('R7');
})().catch(e => { console.error(e); process.exitCode = 1; });
