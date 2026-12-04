// H1/D2 early resize uses the backtest definition (MTPI sleeve now vs sleeve at the LAST EXECUTED rebalance);
// Red Team C: sizing and flip label read the same MTPI row; M6/D4: a flip stays pending until "Mark rebalance done";
// M5: residual coins are traded live on a trend flip (same daily rule as btRun).
const F = require('./lib/fixture.js'), A = require('./lib/assert.js');
(async () => {
  const f = F.build({}); await f.R.run();
  const {T, g, rows} = f, CFG = T.get('CFG'), res = T.get('LAST_RES');
  const dn = T.get('dayNum')(res.lastDate);
  CFG.rebalDays = [3,4,5,7,11].find(n => dn % n !== 0);   // scenario needs a non-scheduled day (test-only, in memory)
  const set = (fn) => rows.forEach((r, i) => { const m = fn(i, rows.length); r.mtpi = m; r.signal = m > 0 ? 1 : m < 0 ? -1 : 0; });
  const today = () => T.get('(() => { const b = hldBook(), t = hldTargets(); return hldToday(b, t); })()');
  T.get('hldLoad()');
  // ── H1: MTPI 1.0 on both days, holdings at twice the target (as if the caps shrank) → no early resize
  set(() => 1.0);
  let tg = T.get('hldTargets()');
  const px = a => T.get('PRICES')[a].slice(-1)[0].close;
  const pos = Object.entries(tg.t).map(([a, w], i) => "{id:'p" + i + "', asset:'" + (a === 'ZROL' ? 'ZRO' : a) + "', qty:" + (2*w*10000/px(a)) + "}");
  T.run("HLD.s.positions = [" + pos.join(',') + "]; HLD.s.cashUSD = " + (10000*(1 - 2*tg.inv)) + "; HLD.s.lastReb = {date: '" + rows[rows.length-2].date + "', sl: 1, held: false};");
  let td = today();
  console.log('  target', (tg.inv*100).toFixed(1) + '%', 'held', (td.curInv*100).toFixed(1) + '%', 'mode', td.mode);
  A.ok(td.mode === 'hold', 'MTPI 1.0 both days, caps shrank: NO early resize (old live rule would resize on |target − invested| ≥ step)');
  // sleeve moved since the executed rebalance → resize by sleeve ratio, as btRun
  T.run("HLD.s.lastReb.sl = 0.5");
  td = today();
  A.ok(td.mode === 'resize' && Math.abs(td.ratio - Math.min(1/0.5, 1/td.curInv)) < 1e-9, 'sleeve 0.5 → 1.0 since the last executed rebalance: resize ×' + (td.ratio||0).toFixed(3) + ' (backtest ratio)');
  // ── Red Team C: an MTPI row newer than the price date is not used for sizing or the label
  rows.push({date: new Date(Date.parse(res.lastDate) + 864e5).toISOString().slice(0,10), mtpi: -0.9, signal: -1});
  const m = T.get('getMTPILatest()'), sm = T.get('hldSummary()');
  A.ok(m.date === res.lastDate && sm.mtpiDate === res.lastDate && sm.mtpi === 1.0, 'sizing row = label row = last row on/before the price date (' + m.date + ')');
  rows.pop();
  // ── M6: a flip two days ago stays pending until a rebalance is marked done
  set((i, n) => i < n - 2 ? -0.3 : 0.6);
  T.run("HLD.s.lastReb = {date: '" + rows[rows.length-4].date + "', sl: 0, held: false}");
  td = today();
  A.ok(td.mode === 'flip' && td.late && td.flipDate === rows[rows.length-2].date, 'flip on ' + rows[rows.length-2].date + ' not yet actioned → still TRADE (flip) today');
  T.run("confirm = () => true"); g.confirm = () => true;
  T.get('hldMarkRebalanced')();
  const lr = T.get('hldLoad()').lastReb;
  A.ok(lr && lr.date === res.lastDate && Math.abs(lr.sl - T.get('scoreSleeve')(0.6)) < 1e-12, 'Mark rebalance done stores date + sleeve (' + lr.date + ', ' + lr.sl.toFixed(3) + ')');
  td = today();
  A.ok(td.mode !== 'flip', 'after marking, the flip is no longer pending (mode ' + td.mode + ')');
  // ── M5: residual trend flip → partial trade for that coin only
  set(() => -0.5);
  T.run("holdTrend = (a, back) => ({state: (a === 'BTC' ? (back ? -1 : 1) : 1), avg: 0})");
  const base = {}; for(const r of res.rows) if(r.alloc > 1e-6) base[r.asset] = r.alloc; base.BTC = base.BTC || 0.2;
  T.run("HLD.s.lastReb = {date: '" + rows[rows.length-2].date + "', sl: 0, held: false, residual: true, roBase: " + JSON.stringify(base) + "}");
  td = today();
  A.ok(td.mode === 'trend' && td.only.join() === 'BTC' && Math.abs(td.ttg.BTC - base.BTC*CFG.roTrendFrac*(res.volScale ?? 1)) < 1e-12, 'BTC trend turned up on the last close → trade BTC only, to ' + (td.ttg && (td.ttg.BTC*100).toFixed(2)) + '% (roBase × frac)');
  const plan = T.get('hldPlanRows')(T.get('hldBook()'), T.get('hldTargets()'), 'trend', td);
  A.ok(plan.rows.filter(r => Math.abs(r.d) > 1e-12).every(r => r.a === 'BTC'), 'trend trade moves only the flipped coin');
  A.done('test_rebalance_rules');
})().catch(e => { console.error(e); process.exit(1); });
