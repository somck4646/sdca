// D1/S2/T6 (+ S1 hand-over): target invested must never fall as the MTPI score rises, and the SDCA coins are never
// "SELL ALL"-ed to cash at the flip. Live (hldTargets) sweep -1 → +1 in 0.01 steps with fixed prices / RSPS scores,
// plus a btRun check that the backtest keeps the residual through the band 0 < MTPI <= expLo.
const F = require('./lib/fixture.js'), A = require('./lib/assert.js');
(async () => {
  const {g, T, R, rows} = F.build({});
  await R.run();
  const CFG = T.get('CFG'), res = T.get('LAST_RES');
  A.ok(res && res.lastDate === rows[rows.length-1].date, 'live rankings computed for ' + (res && res.lastDate));
  A.ok(CFG.expLo === 0.10 && CFG.roTrendOn === true, 'settings unchanged (expLo 0.10, residual on)');
  // make sure some RSPS coins are trend-bullish so the residual is non-empty
  T.run("holdTrend = (a, back) => ({state: ['BTC','ETH','SOL','XMR','AAVE','LINK','BNB','ZEC','SUI','HYPE','DOGE','XRP','PAXG'].includes(a) ? 1 : -1, avg: 0})");
  // holdings: cash + the SDCA coins; SDCA log with one 60/30/10 buy
  const px = a => T.get('PRICES')[a].slice(-1)[0].close;
  const S = T.get('sdcaLoad()'); S.log = [{d: '2026-11-20', type: 'buy', score: 0.85, legs: {B: {usd: 600, price: px('BTC')}, E: {usd: 300, price: px('ETH')}, S: {usd: 100, price: px('SOL')}}}]; S.start = '2026-11-15'; T.get('sdcaSave')(S, true);
  T.get('hldLoad()'); T.run("HLD.s.positions = [{id:'b', asset:'BTC', qty: 600/" + px('BTC') + "}, {id:'e', asset:'ETH', qty: 300/" + px('ETH') + "}, {id:'s', asset:'SOL', qty: 100/" + px('SOL') + "}]; HLD.s.cashUSD = 9000;");
  const last = rows[rows.length-1];
  let floorInv = null; const rotations = new Set();
  let prev = -1, mono = true, worst = null, sellAllSd = [], first = true, sdKept = true;
  const inv = [];
  for(let k = -100; k <= 100; k++){
    const m = k/100; last.mtpi = m; last.signal = m > 0 ? 1 : m < 0 ? -1 : 0;
    const tg = T.get('hldTargets()'); inv.push([m, tg.inv]); if(k === -5) floorInv = tg.inv;
    if(tg.inv < prev - 1e-9){ mono = false; worst = worst || [m, prev, tg.inv]; }
    prev = tg.inv;
    // SDCA coins stay in the target through the band 0 < MTPI <= expLo
    if(m <= CFG.expLo + 1e-9) for(const a of ['BTC','ETH','SOL']) if(!((tg.t[a] || 0) > 0)) sdKept = false;
    // no SELL ALL of an SDCA coin (target 0 while held) at any MTPI level
    const book = T.get('hldBook()'); const plan = T.get('hldPlanRows')(book, tg, 'full');
    // an SDCA coin may only leave the target as a ROTATION into the RSPS (RSPS sleeve worth at least the floor), never to cash
    for(const r of plan.rows) if(['BTC','ETH','SOL'].includes(r.a) && r.c > 1e-6 && r.t < 1e-6){ if(m <= CFG.expLo + 1e-9 || !tg.rotating || tg.inv < floorInv - 1e-9) sellAllSd.push(m + ':' + r.a); else rotations.add(m); }
  }
  const at = x => inv.find(r => Math.abs(r[0] - x) < 1e-9)[1];
  console.log('  invested at -0.05 / +0.05 / +0.10 / +0.11 / +0.30 / +1.00 =', [-0.05, 0.05, 0.10, 0.11, 0.30, 1].map(x => (at(x)*100).toFixed(2) + '%').join(' / '));
  A.ok(mono, 'target invested is non-decreasing over MTPI -1 → +1' + (worst ? ' (first drop at ' + worst[0] + ': ' + worst[1] + ' → ' + worst[2] + ')' : ''));
  A.ok(sdKept, 'SDCA coins stay in the target for every MTPI <= expLo');
  A.ok(sellAllSd.length === 0, 'no SELL ALL of SDCA coins to cash at the flip or anywhere else' + (sellAllSd.length ? ' — ' + sellAllSd.slice(0, 6).join(', ') : ''));
  A.ok(!rotations.size || Math.min(...rotations) > CFG.expLo, 'SDCA coins rotate into the RSPS only once its sleeve is worth as much (first rotation at MTPI ' + (rotations.size ? Math.min(...rotations).toFixed(2) : 'n/a') + ')');
  A.ok(at(0.05) >= at(-0.05) - 1e-9 && at(0.05) > 0, 'band 0 < MTPI <= expLo keeps the risk-off residual + SDCA coins (not 100% cash)');
  const S2 = T.get('sdcaLoad()');
  A.ok(S2.log.filter(r => r.type === 'handover').length === 1, 'the flip wrote exactly one hand-over row');
  // ── backtest: btRun keeps the residual through the band ──
  const I = T.get('RSPS')._internals || g.RSPS._internals;
  const P = T.get('PRICES');
  const mk = (score) => rows.map((r, i) => ({date: r.date, mtpi: score(i, rows.length), signal: Math.sign(score(i, rows.length))}));
  // long risk-off, then 20 days in the band (+0.05), then strong risk-on
  const path = (i, n) => i < n - 140 ? -0.4 : i < n - 120 ? 0.05 : 0.6;
  const mrows = mk(path);
  const prep = T.get('btPrepare')(P, mrows), pc = T.get('btPrecompute')(prep);
  const startDate = mrows[mrows.length - 300].date;
  const out = T.get('btRun')(prep, pc, {startDate, capital: 10000, feeRate: 0.001, rebalanceEvery: 3, detail: true});
  const idx = d => prep.axis.indexOf(d) - out.startIdx;
  const bandStart = mrows[mrows.length - 140].date, bandEnd = mrows[mrows.length - 121].date;
  const before = out.hist.inv[idx(mrows[mrows.length - 141].date)];
  const band = []; for(let t = idx(bandStart); t <= idx(bandEnd); t++) band.push(out.hist.inv[t]);
  console.log('  backtest invested day before band', (before*100).toFixed(2) + '%', '· band min', (Math.min(...band)*100).toFixed(2) + '%');
  A.ok(before > 0, 'backtest holds a risk-off residual before the band');
  A.ok(Math.min(...band) > 0, 'backtest keeps the residual through the band 0 < MTPI <= expLo (no flip to 100% cash)');
  A.done('test_monotone_exposure');
})().catch(e => { console.error(e); process.exit(1); });
