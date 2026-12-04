// The pairwise RSI precompute is now built lazily (first use) in typed arrays, so a large Dynamic universe fits in memory.
// Proof that nothing changed: the base version of index.html (origin/main, eager precompute) and this version give
// bit-identical backtests (equity, weights) and identical line values on the same synthetic data, in Static mode.
const cp = require('child_process'), path = require('path');
const X = require('../rsps/lib/extract.js'); const {makeEnv, synth} = require('../rsps/lib/load.js'); const {ok, done} = require('../rsps/lib/assert.js');
let old = null; try{ old = cp.execSync('git show origin/main:index.html', {cwd: path.join(__dirname, '..', '..'), maxBuffer: 1 << 26}).toString(); }catch(e){}
if(!old || !old.includes('LUT[key].tf[n] = {closes, states, s0};')){ console.log('SKIPPED: base version with the eager precompute not available'); process.exit(0); }
const blk = src => { const i = src.indexOf('window.RSPS = (function(){'); return src.slice(i, src.indexOf('</script>', i)); };
async function runWith(src){
  const keep = X.rsps; if(src) X.rsps = () => src;
  try{ const g = makeEnv({quiet: true}); const S = synth(g); const R = g.RSPS, I = R._internals; await R.run(); const P = I.getPrices();
    const prep = I.btPrepare(P, S.rows), pc = I.btPrecompute(prep); const caps = {majors: R.CFG.capMajors, alts: R.CFG.capAlts, hb: R.CFG.capHB};
    const r = I.btRun(prep, pc, Object.assign({startDate: prep.axis[150], capital: 1000, feeRate: 0.001, rebalanceEvery: 3, caps, trackW: true}, I.btRealism()));
    const t = prep.axis.length - 1, L = I.btScoresAt(t, prep, pc, null), L2 = I.btScoresAt(t - 7, prep, pc, null);
    return {eq: r.eq.map(p => p.value), W: JSON.stringify(r.W), k: JSON.stringify([L.kMap, L2.kMap]), live: pc.live.join(), n: pc.live.length, lut: Object.keys(pc.LUT).length};
  } finally { X.rsps = keep; }
}
(async () => {
  const a = await runWith(blk(old)), b = await runWith(null);
  ok(a.live === b.live, 'same backtest universe (' + b.n + ' coins)');
  const d = Math.max(...a.eq.map((x, i) => Math.abs(x - b.eq[i]))); ok(a.eq.length === b.eq.length && d === 0, 'equity curves bit-identical (' + a.eq.length + ' days, max diff ' + d + ')');
  ok(a.W === b.W, 'daily weights identical');
  ok(a.k === b.k, 'tournament scores identical at the last two rebalance checks');
  ok(b.lut < a.lut, 'pairs built: ' + b.lut + ' (lazy) vs ' + a.lut + ' (eager)');
  done('lazy precompute == eager precompute');
})().catch(e => { console.error(e); process.exitCode = 1; });
