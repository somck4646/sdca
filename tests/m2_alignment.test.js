// M2: runBacktestFromActual must not trade at the logged price of the same row. Signal of row D is known at the
// close of D, position held close D -> close D+1, valued with true daily closes.
const assert = require('assert'); const c = require('./_load_mtpi.js')({ noInit: true });
c.run('STATE.feeBps = 0');
let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const N = 700, dates = [], close = []; let p = 50000;
for (let i = 0; i < N; i++) { dates.push(new Date(Date.UTC(2024, 2, 1) + i * 864e5).toISOString().slice(0, 10)); p *= Math.exp((rnd() - 0.5) * 0.08); close.push(p); }
// log like the recorded one: price column = snapshot at 00:00 UTC of D (= close of D-1); score reacts to day D's move
const log = dates.map((d, i) => { const r = i ? close[i] / close[i - 1] - 1 : 0; const s = r > 0 ? 1 : -1; return { date: d, mtpi: s, signal: s, btcClose: i ? close[i - 1] : close[0] }; });
// 1) with true daily closes available (Binance) -> no edge from same-day information
c.run('STATE.btcPrices = ' + JSON.stringify(dates.map((d, i) => ({ date: d, close: close[i] }))));
const bt = c.run('runBacktestFromActual')(log, dates[0], 10000);
// expected: position from row i-1 earns close[i]/close[i-1]
let e = 10000; for (let i = 1; i < N; i++) if (log[i - 1].signal > 0) e *= close[i] / close[i - 1];
assert.ok(Math.abs(bt.stats.equity - e) / e < 1e-9, 'held D->D+1 at true closes: ' + bt.stats.equity + ' vs ' + e);
assert.strictEqual(bt.stats.priceSources.ref, N);
// the old same-row logic would have earned the very move the signal reacted to (huge fake edge)
let old = 10000; for (let i = 1; i < N; i++) if (log[i - 1].signal > 0) old *= log[i].btcClose / log[i - 1].btcClose;
assert.ok(old / 10000 > 50 && bt.stats.equity / 10000 < 5, 'old same-row edge gone (old x' + (old / 1e4).toFixed(1) + ', new x' + (bt.stats.equity / 1e4).toFixed(2) + ')');
// 2) no reference closes: fall back to the NEXT row's logged snapshot (= close of D) -> same result
c.run('STATE.btcPrices = []');
const bt2 = c.run('runBacktestFromActual')(log, dates[0], 10000);
let e2 = 10000; for (let i = 1; i < N - 1; i++) if (log[i - 1].signal > 0) e2 *= close[i] / close[i - 1];
assert.ok(Math.abs(bt2.stats.equity - e2) / e2 < 1e-9, 'next-row snapshot fallback');
assert.strictEqual(bt2.stats.priceSources.nextLog, N - 1);
// 3) live rows keep their own Binance close
const live = dates.slice(0, 5).map((d, i) => ({ date: d, mtpi: 1, signal: 1, btcClose: close[i], isLive: true }));
const bt3 = c.run('runBacktestFromActual')(live, dates[0], 10000);
assert.strictEqual(bt3.stats.priceSources.live, 5); assert.ok(Math.abs(bt3.stats.equity - 10000 * close[4] / close[0]) < 1e-6);
console.log('m2_alignment: PASS');
