// R10/L3/R14: owner priority metrics — geometric monthly capture (Morningstar), daily secondary, Sharpe vs cash yield,
// Calmar, days to recover the max drawdown (own episode; open → days so far), annualised return vs volatility.
const {makeEnv, synth} = require('./lib/load.js'); const {ok, near, done} = require('./lib/assert.js');
const g = makeEnv({quiet:true}); const R = g.RSPS, I = R._internals, A = g.RSPS_AUDIT;
ok(!!A && typeof A.ownerMetrics === 'function', 'ownerMetrics exported for tests');
// hand-built series: 4 months, strategy & BTC month-end values
const dates = ['2024-01-01','2024-01-31','2024-02-29','2024-03-31','2024-04-30'];
const v  = [100, 105, 94.5, 103.95, 124.74];   // +5%, -10%, +10%, +20%
const bv = [100, 120, 96, 105.6, 116.16];   // +20%, -20%, +10%, +10%
const o = A.ownerMetrics(dates, v, bv, 0);
// up months (bench>0): Jan, Mar, Apr: strat 0.10, 0.10, 0.20; bench 0.20, 0.10, 0.10
const geo = xs => Math.pow(xs.reduce((p,x)=>p*(1+x),1), 1/xs.length)-1;
near(o.upM, geo([0.05,0.10,0.20])/geo([0.20,0.10,0.10]), 1e-12, 'monthly upside capture = geometric ratio (Morningstar)');
near(o.downM, (-0.10)/(-0.20), 1e-12, 'monthly downside capture = 50%');
// max DD: peak 105 (Jan 31) → trough 94.5 (Feb 29) → recovered when >= 105: Apr 30. Mar 31 = 103.95 < 105.
ok(o.rec.peak === '2024-01-31' && o.rec.trough === '2024-02-29' && o.rec.recovered === '2024-04-30', 'max DD episode dates');
ok(o.rec.days === 61 && !o.rec.open, 'days to recover = trough → recovery calendar days (61)');
near(o.mdd, 94.5/105-1, 1e-12, 'max drawdown (close)');
const span = 120; near(o.cagr, Math.pow(1.2474, 365/span)-1, 1e-9, 'annualised return over the calendar span');
near(o.calmar, o.cagr/Math.abs(o.mdd), 1e-12, 'Calmar = CAGR / |max DD|');
near(o.retVol, o.cagr/o.vol, 1e-12, 'return ÷ volatility');
// open drawdown
const o2 = A.ownerMetrics(['2024-01-01','2024-01-02','2024-01-03','2024-01-10'], [100, 120, 90, 95], null, 0);
ok(o2.rec.open && o2.rec.days === 7 && A.omRecText(o2.rec) === 'not recovered, 7 days so far', 'open drawdown reported as "not recovered, N days so far"');
// daily capture is geometric, not the ratio of mean daily returns
const rp = [0.02, -0.01, 0.03, -0.02], rb = [0.01, -0.02, 0.04, -0.01];
const c = A.omCapture(rp, rb); near(c.up, geo([0.02,0.03])/geo([0.01,0.04]), 1e-12, 'daily capture geometric');
// tsStats now uses the geometric capture and exposes om
const eq = v.map((x,i)=>({time:dates[i], value:x})), be = bv.map((x,i)=>({time:dates[i], value:x}));
const S = I.tsStats(eq, 0, be, null);
ok(S.om && Math.abs(S.om.upM - o.upM) < 1e-12, 'tear-sheet stats carry the owner metrics');
const ra = [], rbb = []; for(let i=1;i<v.length;i++){ ra.push(v[i]/v[i-1]-1); rbb.push(bv[i]/bv[i-1]-1); }
near(S.upCap, A.omCapture(ra, rbb).up, 1e-12, 'tsStats upside capture (daily) is geometric (R14)');
// median aggregation over schedules
const agg = A.omAgg([{sharpe:1, upM:1, rec:{days:10, open:false}}, {sharpe:3, upM:2, rec:{days:30, open:true}}, {sharpe:2, upM:3, rec:{days:20, open:false}}]);
ok(agg.sharpe === 2 && agg.rec.days === 20 && !agg.rec.open, 'omAgg = median of each metric');
// smoke: full backtest UI path renders the tear sheet without throwing
(async()=>{
  const errs = []; g.console.error = (...a) => errs.push(a.join(' ')); g.console.warn = (...a) => { const m = a.map(x => x && x.stack || x).join(' '); if(!/^screen|^lists/.test(m)) errs.push('warn: '+m); }; synth(g);
  await R.run(); await R.backtest(); await new Promise(r => setTimeout(r, 300));
  ok(A.lab().ctx && A.lab().ctx.S.om && isFinite(A.lab().ctx.S.om.sharpe), 'lab tear sheet computed priority metrics');
  for(const f of ['labStarts','labRebalStudy','labExposureStudy','labProfileStudy']) A[f]();
  A.labTrendRun(); await new Promise(r => setTimeout(r, 4000)); for(let k=0;k<600 && g.__els['lab-pf-run'].textContent !== 'Re-run profile study';k++) await new Promise(r => setTimeout(r, 100));
  for(const id of ['ts-kpis','ts-metrics','lab-ts','lab-starts','lab-rb-tab','lab-ex-tab','lab-pf-tab','lab-tr-tab','lab-ro-tab']){ const h = String(g.__els[id] && g.__els[id].innerHTML || ''); ok(/[Uu]p(side)? capture/.test(h), id+' shows upside capture'); }
  const pf = String(g.__els['lab-pf-tab'].innerHTML); ok(pf.indexOf('Up capture (mo)') < pf.indexOf('Sharpe (avg)'), 'profile study: priority columns come first');
  ok(String(g.__els['ts-kpis'].innerHTML).indexOf('Up capture') < String(g.__els['ts-kpis'].innerHTML).indexOf('Total return'), 'tear sheet KPIs: priority metrics first');
  ok(errs.length === 0, 'backtest + tear sheet render without errors'+(errs.length ? ': '+errs[0] : ''));
  done('R10/R14');
})();
