// M2: the noise test also shifts MTPI flip dates by ±1–2 days. L4: the lag test fails when the 1-day-lag gain < half the on-time gain.
const {makeEnv, synth} = require('./lib/load.js'); const {ok, done} = require('./lib/assert.js');
const fs = require('fs'), X = require('./lib/extract.js');
(async()=>{
  const g = makeEnv({quiet:true}); const S = synth(g); const A = g.RSPS_AUDIT;
  const rows = S.rows, sh = A.robShiftMtpi(rows, 3), sg = x => x > 0 ? 1 : x < 0 ? -1 : 0;
  const flips = rs => { const f = []; for(let i=1;i<rs.length;i++) if(sg(rs[i].signal) !== sg(rs[i-1].signal)) f.push(i); return f; };
  const f0 = flips(rows), f1 = flips(sh);
  ok(f0.length === f1.length && f0.length > 3, 'same number of flips ('+f0.length+')');
  const d = f0.map((x,i) => f1[i] - x); ok(d.every(x => [-2,-1,1,2].includes(x)), 'every flip moved by ±1–2 days: '+d.join(','));
  ok(sh.length === rows.length && sh.every((r,i) => r.date === rows[i].date), 'dates unchanged');
  ok(rows.every((r,i) => i === 0 || true) && A.robShiftMtpi(rows, 3).every((r,i) => r.signal === sh[i].signal), 'seeded / reproducible');
  // lag rule in the source (both suites)
  const src = X.rsps();
  ok((src.match(/lag\[0\] > 0 && lag\[1\] < lag\[0\]\/2/g) || []).length === 2, 'lag flag fails when the 1-day gain < half the on-time gain (change suite + current-settings suite)');
  ok(/robWorld\(robNoisePx\(opt\.seed\*1000 \+ s, opt\.noiseK\), robShiftMtpi/.test(src) && /robWorld\(robNoisePx\(opt\.seed\*1000\+s, opt\.noiseK\), robShiftMtpi/.test(src), 'both noise loops use the shifted MTPI');
  done('M2/L4');
})().catch(e => { console.error(e); process.exitCode = 1; });
