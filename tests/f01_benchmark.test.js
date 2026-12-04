// F1: benchmark never inherits the trend filter; 100% BTC benchmark is pure buy-and-hold (never rebalanced).
const assert = require('assert'); const {E, RAW} = require('./load.js');
const D = E.prep(RAW);
for(const tax of [false, true]) for(const tf of ['W','D']){
  const cfg = E.cfgWith({start:'2014-01-02', tax:{on:tax, rate:0.32}, trend:{on:true, tf, lag:1, len:14}});
  const bc = E.benchCfg(cfg, {BTC:1});
  assert.strictEqual(bc.trend.on, false, 'benchmark trend must be off'); assert.strictEqual(bc.rebal, 'N');
  assert.strictEqual(cfg.trend.on, true, 'portfolio cfg must not be mutated');
  const b = E.simulate(D, bc);
  assert.strictEqual(b.signalTrades, 0); assert.strictEqual(b.rebals, 1, 'bought once, never rebalanced (got '+b.rebals+')');
  // pure buy-and-hold: equity ratio == BTC price ratio in AUD (tolerance covers the cents of cash left by the entry-cost iteration)
  const k = t => 1/D.AUDUSD[t]; const t0 = b.t0; let maxErr = 0;
  for(let i=0;i<b.eq.length;i++){ const t = t0+i; const bh = D.A.BTC.P[t]*k(t)/(D.A.BTC.P[t0]*k(t0)); maxErr = Math.max(maxErr, Math.abs(b.eq[i]/b.eq[0]/bh-1)); }
  assert(maxErr < 1e-5, 'benchmark deviates from buy-and-hold by '+maxErr);
  console.log('ok tax='+tax+' tf='+tf+' final '+b.final.toFixed(0)+' maxErr '+maxErr.toExponential(1));
}
// multi-asset benchmark keeps its own rebalancing but still no trend filter
{ const cfg = E.cfgWith({start:'2014-01-02', trend:{on:true, tf:'D'}}); const bc = E.benchCfg(cfg, {VT:0.6, TLT:0.4}); assert.strictEqual(bc.rebal, 'M'); assert.strictEqual(bc.trend.on, false); assert.strictEqual(E.simulate(D, bc).signalTrades, 0); }
// UI wiring: every benchmark simulation in the PM UI goes through benchCfg
const fs = require('fs'); const ui = fs.readFileSync(require('./extract.js').find('PORTFOLIO MANAGEMENT — UI'), 'utf8');
assert(!/Object\.assign\(\{\}, *\w+, *\{w: *(bw|BENCH)/.test(ui), 'a benchmark is still built from the portfolio cfg');
assert((ui.match(/E\.benchCfg\(/g)||[]).length >= 3);
console.log('F1 PASS');
