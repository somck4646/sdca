// F3: trend board backtest charges 0.2% per switch, reports switches/yr and a 1st/2nd half split.
const assert = require('assert'); const {T, RAW} = require('./load.js');
// synthetic: price doubles each bar; state alternates every 2 bars -> exact switch count & cost arithmetic
const n = 41, dates = Array.from({length:n}, (_,i)=> new Date(Date.UTC(2020,0,1)+i*864e5).toISOString().slice(0,10));
const close = Array.from({length:n}, (_,i)=> 100*Math.pow(1.01, i)); const state = Array.from({length:n}, (_,i)=> Math.floor(i/2)%2===0 ? 1 : -1);
const a = T.trendBacktest(dates, close, state, 1, 365, {cost:0}), b = T.trendBacktest(dates, close, state, 1, 365, {cost:0.002}), d = T.trendBacktest(dates, close, state, 1, 365);
assert.strictEqual(a.switches, b.switches); assert.strictEqual(b.cost, 0.002); assert.strictEqual(d.cost, 0.002, 'default must be 0.2%');
let sw = 0, prev = 0; for(let i=1;i<n;i++){ const on = state[i-1]>0?1:0; if(on!==prev) sw++; prev = on; } assert.strictEqual(b.switches, sw);
// equity ratio with/without cost = (1-0.002)^switches
const yrs = (Date.parse(dates[n-1])-Date.parse(dates[0]))/864e5/365.25;
const ratio = Math.pow((1+b.cagrS)/(1+a.cagrS), yrs); assert(Math.abs(ratio - Math.pow(0.998, sw)) < 1e-9, 'cost not charged per switch: '+ratio);
assert(Math.abs(b.switchesPerYr - sw/yrs) < 1e-9);
assert(b.h1 && b.h2 && b.h1.to === b.h2.from && b.h1.from === dates[0] && b.h2.to === dates[n-1]);
// real BTC (5y daily): switches/yr and cost drag are reported
const B = RAW.BTCd; const cl = B.P.slice(-1826); const dt = Array.from({length:cl.length},(_,i)=>new Date(Date.parse(B.start)+(B.P.length-cl.length+i)*864e5).toISOString().slice(0,10));
const m = T.models(cl, T.DEFAULTS); const r0 = T.trendBacktest(dt, cl, m.state, 61, 365, {cost:0}), r1 = T.trendBacktest(dt, cl, m.state, 61, 365);
console.log('BTC 5y daily: switches/yr', r1.switchesPerYr.toFixed(1), '| CAGR no-cost', (r0.cagrS*100).toFixed(1)+'%', 'after 0.2%', (r1.cagrS*100).toFixed(1)+'%', '| Sharpe', r0.shS.toFixed(2), '->', r1.shS.toFixed(2), '| halves', r1.h1.shS.toFixed(2), r1.h2.shS.toFixed(2), '(B&H', r1.h1.shB.toFixed(2), r1.h2.shB.toFixed(2)+')');
assert(r1.cagrS < r0.cagrS && r1.switchesPerYr > 0);
const tm = require('fs').readFileSync(require('./extract.js').find('TREND MONITOR'),'utf8');
assert(/cost: \(isFinite\(\+C\.cost\)/.test(tm) && /Switches \/ yr/.test(tm) && /Sharpe 1st \/ 2nd half/.test(tm));
console.log('F3 PASS');
