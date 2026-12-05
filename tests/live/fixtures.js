// Fixtures for the live-data tests. The real seed files come from the live-data branch (repo root after the merge); before
// that they are read from the Team DATA worktree; otherwise a small schema-correct synthetic file is generated (seeded).
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', '..'), DATA_WT = '/home/claude/wt-live-data';
function readReal(name){ for(const d of [ROOT, DATA_WT]){ const f = path.join(d, name); if(fs.existsSync(f)) try{ return JSON.parse(fs.readFileSync(f, 'utf8')); }catch(e){} } return null; }
function rng(seed){ let s = seed|0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0)/4294967296; }; }
// synthetic sdca_history.json (v1 contract): BTC from 2013, scores from 2014-05-16, ETH from 2017-08, SOL from 2020-08
function synthHistory(endDate){
  const DAY = 864e5, end = Date.parse((endDate || new Date(Date.now() - DAY).toISOString().slice(0, 10)) + 'T00:00:00Z'), start = Date.parse('2013-01-01T00:00:00Z');
  const r = rng(7), dates = [], B = [], E = [], S = [], sc = [], pit = []; let p = 13, e = 300, so = 3, val = 0;
  for(let t = start; t <= end; t += DAY){ const d = new Date(t).toISOString().slice(0, 10); dates.push(d);
    const z = Math.sqrt(-2*Math.log(r() || 1e-9))*Math.cos(2*Math.PI*r()); const cyc = Math.sin((t - start)/(4*365*DAY)*2*Math.PI);
    p *= Math.exp(0.0012 + 0.035*z); val = 0.9*val + 0.1*z; B.push(+p.toFixed(2));
    e *= Math.exp(0.001 + 0.045*z); so *= Math.exp(0.001 + 0.06*z);
    E.push(d >= '2017-08-17' ? +e.toFixed(2) : null); S.push(d >= '2020-08-11' ? +so.toFixed(3) : null);
    const s = Math.min(1, Math.max(0, 0.5 - 0.45*cyc - 0.05*val)); sc.push(d >= '2014-05-16' ? +s.toFixed(4) : null); pit.push(d >= '2014-05-16' ? +Math.min(1, Math.max(0, s + 0.03*Math.sin(t/DAY/50))).toFixed(4) : null); }
  const n = dates.length, ind = {}; for(const k of ['mri','rp','sth','d200','w200','pl','ism','plq','tmm']) ind[k] = {raw: sc.map(x => x == null ? null : +(100*(1 - x)).toFixed(2)), score: sc.slice()};
  const ld = dates.slice(-10);
  return {v: 1, built: new Date().toISOString(), asof: dates[n-1], start: dates[0], dates, ind, score9: sc, px: {BTC: B, ETH: E, SOL: S}, pit: {score9: pit}, live: {dates: ld, score9: sc.slice(-10), ind: {}}, notes: 'synthetic fixture'};
}
module.exports = {readReal, synthHistory, history: () => readReal('sdca_history.json') || synthHistory(), pmData: () => readReal('pm_data.json')};
