// F12: BTC cost default for AU retail = 50 bp per side, configurable, labelled.
const assert = require('assert'); const {E, RAW} = require('./load.js'); const fs = require('fs');
assert.strictEqual(E.DEFAULT_CFG.btcCost, 50); assert.strictEqual(E.btcCostBps(E.cfgWith({}), '2024-01-01'), 50);
assert.strictEqual(E.btcCostBps(E.cfgWith({btcCost:'auto'}), '2024-01-01'), 15); assert.strictEqual(E.btcCostBps(E.cfgWith({btcCost:25}), '2012-01-01'), 25);
const D = E.prep(RAW); const a = E.simulate(D, {start:'2020-01-02', w:{BTC:0.5, VT:0.5}}), b = E.simulate(D, {start:'2020-01-02', w:{BTC:0.5, VT:0.5}, btcCost:'auto'});
assert(a.costsByType.btc > b.costsByType.btc * 2.5, 'BTC costs should be ~3.3x the 15bp auto figure'); console.log('BTC cost from 2020, 50/50 BTC/VT: 50bp', a.costsByType.btc.toFixed(0), 'vs auto', b.costsByType.btc.toFixed(0));
const html = fs.readFileSync(__dirname+'/../index.html','utf8'); assert(/<option value="50" selected>50 · AU retail \(default\)<\/option>/.test(html) && /BTC trade cost per side \(bps\)/.test(html));
const g = require('./pm_ui_smoke.js')(); assert.strictEqual(g.PM._state().S.cfg.btcCost, 50); assert.strictEqual(g.document.getElementById('pm-btccost').value, '50');
// old saved default 'auto' migrates once to 50; a hand-picked value is kept
{ const {make} = require('./fakedom.js'); const X = require('./extract.js');
  for(const [saved, want] of [[{cfg:{btcCost:'auto'}}, 50], [{cfg:{btcCost:25}}, 25], [{cfg:{btcCost:'auto'}, mig2:true}, 'auto']]){
    const h = make(); h.localStorage.setItem('pm_cfg_v1', JSON.stringify(saved)); for(const m of ['window.PM_DATA=','PORTFOLIO MANAGEMENT ENGINE','PORTFOLIO MANAGEMENT — UI']) h.load(X.find(m));
    h.PM.init(); assert.strictEqual(h.PM._state().S.cfg.btcCost, want, JSON.stringify(saved)); } }
console.log('F12 PASS');
