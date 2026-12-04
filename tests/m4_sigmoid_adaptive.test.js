// M4: calcSigmoidZ adaptive steepness must vary with volatility (was a constant 5).
const assert = require('assert'); const c = require('./_load_mtpi.js')({ noInit: true });
let p = 100, seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const rows = [];
for (let i = 0; i < 900; i++) { const vol = i < 450 ? 0.005 : 0.05; const o = p; p *= Math.exp((rnd() - 0.5) * vol * 2); rows.push({ date: 'd' + i, open: o, close: p, high: Math.max(o, p) * (1 + vol * rnd()), low: Math.min(o, p) * (1 - vol * rnd()), volume: 1 }); }
const st = c.run('sigmoidAdaptiveSteepness')(rows, 41).slice(100).filter(isFinite);
const uniq = new Set(st.map(x => x.toFixed(6)));
assert.ok(uniq.size > 50, 'steepness must vary, got ' + uniq.size + ' distinct values');
assert.ok(Math.max(...st) <= 10 + 1e-12 && Math.min(...st) > 0, 'steepness bounded by 5/0.5');
// right after the vol jump ATR >> its average -> flatter (lower) steepness
const s = c.run('sigmoidAdaptiveSteepness')(rows, 41);
assert.ok(s[470] < 3, 'steepness drops when ATR jumps above its average: ' + s[470]);
// the indicator still runs and produces +/-1
const z = c.run('calcSigmoidZ')(rows); assert.ok(z.every(v => v === 1 || v === -1));
console.log('m4_sigmoid_adaptive: PASS');
