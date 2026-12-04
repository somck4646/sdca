// R11: cash yield default 0, risk-free = cash yield everywhere; R13: btMetrics Sortino uses standard downside deviation.
const {makeEnv} = require('./lib/load.js'); const {ok, near, done} = require('./lib/assert.js');
const g = makeEnv({quiet:true}); const R = g.RSPS, I = R._internals;
ok(R.CFG.cashYield === 0, 'cash yield default is 0%');
ok(I.btRealism().cashYield === 0, 'btRealism carries 0% cash yield by default');
// synthetic equity: alternating returns
const rets = []; for(let i=0;i<400;i++) rets.push(i%3===0 ? -0.02 : 0.012);
const eq = [{time:'2024-01-01', value:1}]; rets.forEach((r,i)=>eq.push({time:'d'+i, value: eq[eq.length-1].value*(1+r)}));
const rf = 0.05, rfD = rf/365;
const m = I.btMetrics(eq, null, null, rf);
const mean = rets.reduce((a,b)=>a+b,0)/rets.length, sd = Math.sqrt(rets.reduce((a,b)=>a+(b-mean)**2,0)/(rets.length-1));
near(m.sharpe, (mean-rfD)/sd*Math.sqrt(365), 1e-9, 'btMetrics Sharpe subtracts the risk-free rate');
const dd = Math.sqrt(rets.reduce((a,r)=>a+Math.min(0,r-rfD)**2,0)/rets.length);
near(m.sortino, (mean-rfD)/dd*Math.sqrt(365), 1e-9, 'btMetrics Sortino = standard downside deviation over ALL days');
const old = Math.sqrt(rets.filter(r=>r<0).reduce((a,b)=>a+b*b,0)/rets.filter(r=>r<0).length);
ok(Math.abs(m.sortino - mean/old*Math.sqrt(365)) > 0.1, 'differs from the old losing-days-only formula');
// btMetrics default rf follows cash yield
R.CFG.cashYield = 3; const m3 = I.btMetrics(eq); near(m3.sharpe, (mean-0.03/365)/sd*Math.sqrt(365), 1e-9, 'btMetrics default rf = CFG.cashYield'); 
// tsStats with the same rf gives the same Sharpe (tear sheet consistent)
const S = I.tsStats(eq, 0.03, null, null); near(S.sharpe, m3.sharpe, 1e-9, 'tear sheet Sharpe == btMetrics Sharpe at rf = cash yield');
// robustness metrics use the same rf
const rm = R.rob.metR(rets); near(rm.sharpe, m3.sharpe, 1e-9, 'robustness-lab Sharpe uses the same rf');
R.CFG.cashYield = 0;
// a stored 4% (the old default) migrates to 0 once; an explicit later choice is kept
const g2 = makeEnv({quiet:true, store:{rsps_model_cfg_v4: JSON.stringify({cfgVer:7, preset:'Balanced', cashYield:4})}});
ok(g2.RSPS.CFG.cashYield === 0, 'saved 4% cash yield migrated to 0%');
const g3 = makeEnv({quiet:true, store:{rsps_cy0_v1:'1', rsps_model_cfg_v4: JSON.stringify({cfgVer:7, preset:'Balanced', cashYield:4})}});
ok(g3.RSPS.CFG.cashYield === 4, 'after migration, a user-chosen 4% is respected');
// MTPI-only recorded benchmark earns the cash yield when out of the market
const rows = []; for(let i=0;i<10;i++) rows.push({date:'2024-01-'+String(i+1).padStart(2,'0'), btcClose:100, signal:-1});
const b = I.btMtpiOnlyRecorded(rows, '2024-01-01', 1000, 0.001, 0.365);
near(b.curve[9].value, 1000*Math.pow(1.001, 9), 1e-6, 'MTPI-only benchmark cash earns the same yield');
done('R11/R13');
