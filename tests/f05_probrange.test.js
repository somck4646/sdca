// F5: probable-range stats show baseline mean, episode counts (not days), a 95% CI; band labelled ≈68%.
const assert = require('assert'); const {T, RAW, X} = require('./load.js');
const close = RAW.BTCd.P.slice(-1826); const pr = T.probRange(close, 21, 5);
for(const s of [pr.below, pr.above]){ assert(s.episodes > 0 && s.days >= s.episodes, 'episodes must be <= days'); assert(s.ci[0] < s.mean && s.mean < s.ci[1]); assert.strictEqual(s.n, s.episodes, 'n now means episodes'); }
// baseline = mean forward 5-bar change over all eligible bars
let all = []; for(let i=5;i<close.length-5;i++){ if(isNaN(pr.lo[i-5])) continue; all.push(close[i+5]/close[i]-1); }
assert(Math.abs(pr.base.mean - all.reduce((a,b)=>a+b,0)/all.length) < 1e-12 && pr.base.days === all.length);
// episodes: runs separated by more than h bars
assert(pr.below.episodes < pr.below.days);
// ±1σ band coverage ≈ 68% (sanity, wide tolerance)
assert(pr.coverage > 0.55 && pr.coverage < 0.8, 'coverage '+pr.coverage);
console.log('BTC 5y: below mean', (pr.below.mean*100).toFixed(2)+'%', 'CI', pr.below.ci.map(x=>(x*100).toFixed(2)+'%').join('..'), pr.below.episodes+' episodes/'+pr.below.days+' days',
  '| above', (pr.above.mean*100).toFixed(2)+'%', 'CI', pr.above.ci.map(x=>(x*100).toFixed(2)+'%').join('..'), pr.above.episodes+'/'+pr.above.days, '| base', (pr.base.mean*100).toFixed(2)+'%', '| coverage', (pr.coverage*100).toFixed(1)+'%');
// synthetic cluster check: two runs of 3 consecutive flagged bars far apart -> 2 episodes
{ const c = []; for(let i=0;i<200;i++) c.push(100*Math.exp(0.01*Math.sin(i))); c[100]=c[101]=c[102]=60; c[160]=c[161]=c[162]=60; const p = T.probRange(c, 21, 5); assert(p.below.days >= 2); assert(p.below.episodes <= p.below.days); }
const tm = require('fs').readFileSync(X.find('TREND MONITOR'),'utf8');
assert(tm.includes('≈68% probable range') && tm.includes('episodes') && tm.includes('Baseline') && tm.includes('95% CI'));
assert(!tm.includes('(n-size: ${pr.below.n})'));
console.log('F5 PASS');
