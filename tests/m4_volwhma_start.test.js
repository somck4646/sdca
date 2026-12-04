// M4: calcVolWHMA must not depend on the fetch start. Changing the start by 500 bars changes no output in the last 300 bars.
const assert = require('assert'); const c = require('./_load_mtpi.js')({ noInit: true });
const k = require('./_mockfetch.js')({ days: 2000 }).gen('BTCUSDT');
const px = k.map(r => ({ date: new Date(r[0]).toISOString().slice(0, 10), open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] }));
for (const len of [88, 92]) {
  const a = c.run('calcVolWHMA')(px, { len }), b = c.run('calcVolWHMA')(px.slice(500), { len });
  let diff = 0; for (let i = 1; i <= 300; i++) if (a[a.length - i] !== b[b.length - i]) diff++;
  assert.strictEqual(diff, 0, 'len ' + len + ': ' + diff + ' of the last 300 outputs changed with the start');
  // every warm bar of the later-start series (all but its first 250) must match too
  let d2 = 0; for (let i = 1; i <= b.length - 250; i++) if (a[a.length - i] !== b[b.length - i]) d2++;
  assert.strictEqual(d2, 0, 'len ' + len + ': ' + d2 + ' warm outputs changed with the start');
  // short history: 1300 vs 800 bars (start moved by 500), last 300 identical
  const s1 = c.run('calcVolWHMA')(px.slice(-1300), { len }), s2 = c.run('calcVolWHMA')(px.slice(-800), { len });
  let d3 = 0; for (let i = 1; i <= 300; i++) if (s1[s1.length - i] !== s2[s2.length - i]) d3++;
  assert.strictEqual(d3, 0, 'len ' + len + ' short history: ' + d3 + ' of last 300 changed');
  const t = a.slice(-1000); assert.ok(t.includes(1) && t.includes(-1), 'signal still flips');
}
// also the whole TOTALES+BTC MTPI composite: last 300 days identical for a 500-bar later start
const tot = px.map(p => Object.assign({}, p, { volume: p.volume * p.close }));
const f = (s) => c.run('computeMTPI')(c.run('computeAllSignals')(px.slice(s), tot.slice(s)), 0.65, true);
const A = f(0), B = f(500); let d = 0, flips = 0; for (let i = 1; i <= 300; i++) { if (Math.abs(A[A.length - i].mtpi - B[B.length - i].mtpi) > 1e-12) d++; }
assert.strictEqual(d, 0, 'composite MTPI differs in last 300 rows: ' + d);
console.log('m4_volwhma_start: PASS');
