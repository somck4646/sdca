// F7: impact table has an in-sample / out-of-sample selector (default split 2022-01-01); 'Same close' renamed; PM trend default weekly.
const assert = require('assert'); const {E, RAW} = require('./load.js'); const fs = require('fs');
const D = E.prep(RAW);
assert.strictEqual(E.DEFAULT_CFG.trend.tf, 'W', 'default PM trend timeframe must be weekly');
// sliceResult: returns/costs partition exactly
const r = E.simulate(D, {start:'2018-01-02', trend:{on:true, tf:'D'}}); const i = r.dates.findIndex(d => d >= '2022-01-01');
const a = E.sliceResult(r, 0, i), b = E.sliceResult(r, i, r.eq.length-1);
assert.strictEqual(a.dates.at(-1), b.dates[0]); assert.strictEqual(b.dates[0] >= '2022-01-01', true);
assert(Math.abs(r.dayCost.reduce((s,x)=>s+x,0) - r.costs) < 1e-6, 'per-day costs must sum to total');
assert(Math.abs((r.dayCost[0] + a.costs + b.costs) - r.costs) < 1e-6);
assert(Math.abs((1+E.stats(a,null).totRet)*(1+E.stats(b,null).totRet) - (1+E.stats(r,null).totRet)) < 1e-9, 'segment returns must chain to the full return');
assert.strictEqual(b.rfD.length, b.eq.length-1);
// UI: default split 2022-01-01, OOS view scores only post-split data, ★ chosen in-sample
const g = require('./pm_ui_smoke.js')(); const st = g.PM._state();
assert.strictEqual(st.S.tiSplit, '2022-01-01'); assert.strictEqual(st.S.tiSeg, 'full');
st.S.cfg.trend.on = true; st.S.cfg.start = '2018-01-02'; g.document.getElementById('pm-start').value = '2018-01-02'; st.S.tiSeg = 'oos'; g.PM.run(); g.flush();
const X = g.PM._state().R.ti; assert.strictEqual(X.seg, 'oos'); assert(X.segOn.dates[0] >= '2022-01-01' && X.sOn.start >= '2022-01-01');
assert(/OUT-OF-SAMPLE: 2022-01-03/.test(g.document.getElementById('pm-ti-hint').textContent), g.document.getElementById('pm-ti-hint').textContent);
assert(X.sweep.every(s => s.shIS != null && s.shOOS != null)); const sw = g.document.getElementById('pm-ti-sweep').innerHTML; assert(/Sharpe OOS/.test(sw) && /best Sharpe before 2022-01-03/.test(sw));
const best = X.sweep.reduce((p,c)=> c.shIS > p.shIS ? c : p); console.log('★ (picked in-sample):', best.l, 'IS', best.shIS.toFixed(2), 'OOS', best.shOOS.toFixed(2));
st.S.tiSeg = 'is'; g.PM.run(); g.flush(); assert(g.PM._state().R.ti.segOn.dates.at(-1) <= '2022-01-03');
const html = fs.readFileSync(__dirname+'/../index.html','utf8'); assert(!html.includes('Same close (optimistic)')); assert(html.includes('Same close (look-ahead, unachievable)'));
assert(/id="pm-ti-seg"/.test(html) && /id="pm-ti-split" value="2022-01-01"/.test(html));
console.log('F7 PASS');
