// M4/M10: VIDYA alpha capped at 1 → the VIDYA line always lies between the previous VIDYA and the current source.
const assert = require('assert'); const c = require('./_load_mtpi.js')({ noInit: true });
const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
assert.ok(!/vidya\[i\] = k\*sc\*close\[i\] \+ \(1-k\*sc\)/.test(src) && !/vidya\[i\]=k\*sc\*gSmooth/.test(src), 'uncapped VIDYA update still present');
assert.strictEqual((src.match(/Math\.min\(1, ?k\*sc\)/g) || []).length, 2, 'both VIDYA variants capped');
// behavioural: calcVIDYAForLoop on a series where the short sd >> long sd (per=2 vs histPer=5 with a spike) still returns +/-1 and does not blow up
const rows = []; let p = 100; for (let i = 0; i < 400; i++) { p = i % 50 === 0 ? p * 1.5 : p * 0.999; rows.push({ date: 'd' + i, open: p, high: p, low: p, close: p, volume: 1 }); }
const v = c.run('calcVIDYAForLoop')(rows), g = c.run('calcGaussianVIDYA')(rows);
assert.ok(v.every(x => x === 1 || x === -1) && g.every(x => x === 1 || x === -1));
console.log('m4_vidya_cap: PASS');
