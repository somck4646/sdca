// M3: Sharpe/Sortino on ALL daily returns (flat days = 0), same basis as B&H; Calmar, DD recovery, capture, vol.
const assert = require('assert'); const c = require('./_load_mtpi.js')({ noInit: true });
const near = (a, b, t = 1e-9) => Math.abs(a - b) < t;
const P = c.run('mtpiPerfStats');
// hand-checked toy: equity flat then up/down
const dates = []; for (let i = 0; i < 6; i++) dates.push(new Date(Date.UTC(2024, 0, 1) + i * 864e5).toISOString().slice(0, 10));
const eq = [100, 100, 110, 99, 99, 108.9]; const bah = [100, 105, 110, 99, 95, 104.5];
const s = P(eq, bah, dates);
const r = [0, 0.1, -0.1, 0, 0.1]; const m = r.reduce((a, b) => a + b) / 5, sd = Math.sqrt(r.reduce((a, b) => a + (b - m) ** 2, 0) / 5);
assert.ok(near(s.sharpe, m / sd * Math.sqrt(365)), 'sharpe over all days incl. flat days');
const dd = Math.sqrt(r.map(x => Math.min(x, 0) ** 2).reduce((a, b) => a + b) / 5);
assert.ok(near(s.sortino, m / dd * Math.sqrt(365)), 'sortino downside over all days');
assert.ok(near(s.maxDD, -10), 'maxDD');
assert.strictEqual(s.ddRecovered, false); assert.strictEqual(s.ddRecoverDays, 2, 'not recovered: trough(day3)->last(day5)');
assert.strictEqual(c.run('mtpiRecoverText')(s), 'not recovered, 2 d');
const cagr = (Math.pow(1.089, 365 / 5) - 1) * 100; assert.ok(near(s.cagr, cagr, 1e-6) && near(s.calmar, cagr / 10, 1e-6));
// recovered case
const s2 = P([100, 120, 90, 100, 125], [100, 100, 100, 100, 100], dates.slice(0, 5));
assert.strictEqual(s2.ddRecovered, true); assert.strictEqual(s2.ddRecoverDays, 2); assert.strictEqual(s2.ddUnderwaterDays, 3);
// capture: strategy = B&H -> 100/100; strategy flat -> 0 up capture, 0 down capture
const D = [], B = []; let p = 100, seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let i = 0; i < 800; i++) { D.push(new Date(Date.UTC(2023, 0, 1) + i * 864e5).toISOString().slice(0, 10)); p *= Math.exp((rnd() - 0.5) * 0.08); B.push(p); }
const same = P(B, B, D); assert.ok(near(same.upCapture, 100, 1e-9) && near(same.downCapture, 100, 1e-9));
const flat = P(B.map(() => 1), B, D); assert.ok(near(flat.upCapture, 0) && near(flat.downCapture, 0));
// half-exposure: daily returns halved -> capture < 100 both ways
const half = [1]; for (let i = 1; i < B.length; i++) half.push(half[i - 1] * (1 + 0.5 * (B[i] / B[i - 1] - 1)));
const h = P(half, B, D); assert.ok(h.upCapture > 30 && h.upCapture < 70 && h.downCapture > 30 && h.downCapture < 70);
assert.ok(near(same.annVol, same.bahAnnVol) && same.annVol > 0);
// Backtest engines: Sharpe equals the all-days figure, and exit-day returns are included
const rows = D.map((d, i) => ({ date: d, btcClose: B[i], mtpi: Math.sin(i / 25), signal: Math.sin(i / 25) > 0 ? 1 : -1 }));
c.run('STATE.feeBps = 0'); c.run('STATE.btcPrices = ' + JSON.stringify(D.map((d, i) => ({ date: d, close: B[i] }))));   // true daily closes for runBacktestFromActual (M2)
for (const fn of ['runBacktestEngine', 'runBacktestFromActual']) {
  const bt = c.run(fn)(rows, D[0], 10000); const st = bt.stats;
  const v = bt.equityCurve.map(x => x.value); const rr = []; for (let i = 1; i < v.length; i++) rr.push(v[i] / v[i - 1] - 1);
  const mm = rr.reduce((a, b) => a + b) / rr.length, ss = Math.sqrt(rr.reduce((a, b) => a + (b - mm) ** 2, 0) / rr.length);
  assert.ok(near(st.sharpe, mm / ss * Math.sqrt(365), 1e-3), fn + ' sharpe on all days: ' + st.sharpe + ' vs ' + mm / ss * Math.sqrt(365));
  for (const k of ['calmar', 'annVol', 'upCapture', 'downCapture', 'ddRecoverDays', 'bahCalmar', 'bahAnnVol', 'bahSortino']) assert.ok(isFinite(st[k]), fn + ' missing ' + k);
  // old (signal>0 days only) figure would be much higher on this series
  const old = (() => { const vr = []; for (let i = 1; i < rows.length; i++) if (rows[i].signal > 0) vr.push(rr[i - 1]); const m2 = vr.reduce((a, b) => a + b) / vr.length, s2 = Math.sqrt(vr.reduce((a, b) => a + (b - m2) ** 2, 0) / vr.length); return m2 / s2 * Math.sqrt(365); })();
  assert.ok(Math.abs(old - st.sharpe) > 0.01, fn + ' sharpe must differ from the old held-days-only figure');
}
console.log('m3_stats: PASS');
