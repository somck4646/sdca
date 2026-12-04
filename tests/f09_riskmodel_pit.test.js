// F9: ERC / inverse-vol presets are point-in-time (re-estimated at each rebalance from past data only); sweeper default split 2022.
const assert = require('assert'); const {E, RAW} = require('./load.js'); const fs = require('fs');
const D = E.prep(RAW);
const rm = kind => ({kind, win:756, minObs:52, keys:['VT','BTC','TLT','GLDM','REIT'], wKey: E.wKey({})});
const r = E.simulate(D, {start:'2018-01-01', w:{}, riskModel: rm('erc')});
assert(!r.error); assert(r.rmW.length > 50, 'should re-estimate at every monthly rebalance: '+r.rmW.length);
const w0 = r.rmW[0].w, wN = r.rmW.at(-1).w; assert(Math.abs(w0.BTC - wN.BTC) > 1e-4, 'weights must change over time');
for(const x of r.rmW){ const s = ['VT','BTC','TLT','GLDM','REIT'].reduce((a,k)=>a+(x.w[k]||0),0); assert(Math.abs(s-1) < 1e-9); }
// no look-ahead: weights at a date must not change when the FUTURE is perturbed
function perturbAfter(cut){ const R = JSON.parse(JSON.stringify(RAW)); for(const a of ['VT','BTC','TLT','GLDM','REET','VNQ']) R[a].P = R[a].P.map((x,i)=> i>cut && x!=null ? x*(1+0.3*Math.sin(i)) : x); R.AUDUSD = R.AUDUSD.map((x,i)=> i>cut ? x*(1+0.05*Math.cos(i)) : x); return E.prep(R); }
const cut = RAW.dates.indexOf('2022-06-15'); const D2 = perturbAfter(cut);
for(const kind of ['erc','iv']){
  const a = E.simulate(D, {start:'2018-01-01', w:{}, riskModel: rm(kind)}), b = E.simulate(D2, {start:'2018-01-01', w:{}, riskModel: rm(kind)});
  let checked = 0; for(let j=0;j<a.rmW.length;j++){ if(a.rmW[j].date > RAW.dates[cut]) break; for(const k in a.rmW[j].w) assert(Math.abs(a.rmW[j].w[k]-b.rmW[j].w[k]) < 1e-12, kind+' weights on '+a.rmW[j].date+' used future data'); checked++; }
  // weights on the first date after the cut use data only up to the day before -> also unchanged if the rebalance is the day after the cut+1
  assert(checked > 40); console.log(kind, 'PIT ok on', checked, 'rebalances; first', JSON.stringify(Object.fromEntries(Object.entries(a.rmW[0].w).map(([k,v])=>[k,+v.toFixed(3)]))), 'last', JSON.stringify(Object.fromEntries(Object.entries(a.rmW.at(-1).w).map(([k,v])=>[k,+v.toFixed(3)]))));
}
// direct check: riskWeightsAt(t) ignores data at t and later
{ const t = cut + 1; const tick = {VT:'VT',BTC:'BTC',TLT:'TLT',GLDM:'GLDM',REIT:'REET'}; const a = E.riskWeightsAt(D, t, rm('erc'), true, tick), b = E.riskWeightsAt(D2, t, rm('erc'), true, tick); for(const k in a) assert(Math.abs(a[k]-b[k]) < 1e-12); }
// overriding the weights (benchmark / sweep / manual edit) disables the model
{ const cfg = {start:'2018-01-01', w:{VT:0.6, TLT:0.4}, riskModel: Object.assign(rm('erc'), {wKey: E.wKey({VT:0.5})})}; assert.strictEqual(E.simulate(D, cfg).rmW.length, 0); }
// UI: preset sets a risk model, weights show the latest estimate, run uses re-estimation; manual preset clears it
const g = require('./pm_ui_smoke.js')(); const ui = fs.readFileSync(require('./extract.js').find('PORTFOLIO MANAGEMENT — UI'),'utf8');
assert(!/end - 756/.test(ui), 'old hindsight preset code still present');
const btn = l => g.document.getElementById('pm-presets').children.find(b => b.textContent === l);
btn('Risk parity (ERC)').onclick(); g.flush(); let st = g.PM._state();
assert(st.S.cfg.riskModel && st.S.cfg.riskModel.kind === 'erc'); assert(st.R.res.rmW.length > 50, 'UI run must re-estimate'); assert(/re-estimated \d+× from trailing 3y/.test(g.document.getElementById('pm-status').textContent));
const lastW = st.R.res.rmW.at(-1).w; for(const k in st.S.cfg.w) assert(Math.abs(st.S.cfg.w[k] - lastW[k]) < 1e-12, 'boxes must show the latest estimate');
assert(st.R.bench && st.R.bench.rmW.length === 0, 'benchmark must not use the risk model');
btn('60/40').onclick(); g.flush(); st = g.PM._state(); assert.strictEqual(st.S.cfg.riskModel, null); assert.strictEqual(st.R.res.rmW.length, 0);
const html = fs.readFileSync(__dirname+'/../index.html','utf8'); assert(/<option value="2022-01-01" selected>Pick before 2022, test after<\/option>/.test(html));
console.log('F9 PASS');
