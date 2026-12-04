// F2: per-asset (hindsight) RSI lengths cannot leak into RSPS backtests / the lab; only the Trend display uses them.
const assert = require('assert'); const {T, X} = require('./load.js'); const fs = require('fs');
const C = {tf:'D', pa:'1', assetL: Object.assign({}, T.ASSET_BEST), params: Object.assign({}, T.DEFAULTS)};
// backtest-style call (as in RSPS btRODefault / labTrendStates: paramsFor(a, c))
for(const a of Object.keys(T.ASSET_BEST)){ const p = T.paramsFor(a, C); assert.strictEqual(p.rsiLen, T.DEFAULTS.rsiLen, a+' leaked per-asset length into a backtest'); assert.strictEqual(p.sdRsiLen, T.DEFAULTS.sdRsiLen); assert.strictEqual(p.momRsiLen, T.DEFAULTS.momRsiLen); }
// Trend page display: per-asset allowed
assert.strictEqual(T.paramsFor('BTC', C, {display:true}).rsiLen, T.ASSET_BEST.BTC);
// explicit out-of-sample flag re-enables them for backtests
assert.strictEqual(T.paramsFor('BTC', Object.assign({paOOS:true}, C)).rsiLen, T.ASSET_BEST.BTC);
// pa off: always the single length
assert.strictEqual(T.paramsFor('BTC', Object.assign({}, C, {pa:'0'}), {display:true}).rsiLen, T.DEFAULTS.rsiLen);
// custom single params are respected
assert.strictEqual(T.paramsFor('ETH', Object.assign({}, C, {params: Object.assign({}, T.DEFAULTS, {rsiLen: 30})})).rsiLen, 30);
// the RSPS code still calls paramsFor(a, c) with two args (guard lives in paramsFor) and the Trend page passes display:true
const rsps = fs.readFileSync(X.find('RSPS ENGINE'), 'utf8'), tm = fs.readFileSync(X.find('TREND MONITOR'), 'utf8');
assert(/paramsFor\(a, c\)/.test(rsps)); assert(/paramsFor\(id, C, \{display: true\}\)/.test(tm));
assert(/PER-ASSET RSI LENGTHS ARE ON/.test(tm), 'lab warning missing');
const html = fs.readFileSync(__dirname+'/../index.html','utf8');
assert(!/The trend model is shown for information only: it does not change the RSPS weights\.<\/li>\s*<li>Crypto trend/.test(html), 'Notes still claim trend never changes RSPS');
console.log('F2 PASS');
