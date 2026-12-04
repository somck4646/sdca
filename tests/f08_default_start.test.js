// F8: default start 2018-01-01; 2010 still selectable, with a warning.
const assert = require('assert'); const {E, RAW} = require('./load.js'); const fs = require('fs');
assert.strictEqual(E.DEFAULT_CFG.start, '2018-01-01'); assert.strictEqual(E.cfgWith({}).start, '2018-01-01');
const D = E.prep(RAW); const r = E.simulate(D, {}); assert.strictEqual(r.dates[0], '2018-01-02');
const g = require('./pm_ui_smoke.js')(); const st = g.PM._state(); assert.strictEqual(st.R.res.dates[0], '2018-01-02', 'UI default start');
assert(!/start before 2014/.test(g.document.getElementById('pm-status').textContent));
g.document.getElementById('pm-start').value = '2010-07-19'; g.PM.run(); g.flush();
assert.strictEqual(g.PM._state().R.res.dates[0], '2010-07-19'); assert(/start before 2014/.test(g.document.getElementById('pm-status').textContent));
// old saved default migrates once; a hand-picked start is kept
{ const {make} = require('./fakedom.js'); const X = require('./extract.js');
  for(const [saved, want] of [[{cfg:{start:'2010-07-19'}}, '2018-01-01'], [{cfg:{start:'2014-01-02'}}, '2014-01-02'], [{cfg:{start:'2010-07-19'}, mig2:true}, '2010-07-19']]){
    const h = make(); h.localStorage.setItem('pm_cfg_v1', JSON.stringify(saved)); for(const m of ['window.PM_DATA=','PORTFOLIO MANAGEMENT ENGINE','PORTFOLIO MANAGEMENT — UI']) h.load(X.find(m));
    h.PM.init(); assert.strictEqual(h.PM._state().S.cfg.start, want, JSON.stringify(saved)); } }
const ui = fs.readFileSync(require('./extract.js').find('PORTFOLIO MANAGEMENT — UI'),'utf8'); assert(/BTC era \(Jul-2010\)/.test(ui));
console.log('F8 PASS');
