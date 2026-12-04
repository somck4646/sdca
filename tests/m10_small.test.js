// M10: computeMTPI default weight 0.65, no stale 50/50 comment, Kalman RSI documented, real TOTALES badges in rows.
const assert = require('assert'); const c = require('./_load_mtpi.js')({ noInit: true });
const html = require('fs').readFileSync(require('path').join(__dirname, '..', 'index.html'), 'utf8');
assert.ok(/function computeMTPI\(signals, btcWeight=0\.65, useStrats\)/.test(html));
assert.ok(!/BTC strategies ON \+ 50\/50 weighting/.test(html), 'stale 50/50 comment');
assert.ok(/not an adaptive Kalman filter/.test(html));
const k = require('./_mockfetch.js')({ days: 900 }).gen('BTCUSDT');
const px = k.map(r => ({ date: new Date(r[0]).toISOString().slice(0, 10), open: +r[1], high: +r[2], low: +r[3], close: +r[4], volume: +r[5] }));
const sig = c.run('computeAllSignals')(px, px.map(p => Object.assign({}, p, { volume: p.volume * p.close })));
const a = c.run('computeMTPI')(sig), b = c.run('computeMTPI')(sig, 0.65, true);
assert.strictEqual(a[a.length - 1].mtpi, b[b.length - 1].mtpi, 'default weight is 0.65');
assert.strictEqual(a[a.length - 1].totSigs.length, 10);
console.log('m10_small: PASS');
