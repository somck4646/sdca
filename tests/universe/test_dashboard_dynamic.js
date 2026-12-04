// Dashboard in Dynamic mode with a universe.json fixture (synthetic prices): tiers come from the file, every member is
// fetched (TRX / ARB / WLD included although they already have SRC entries), ZRO is aliased to ZROL, the backtest
// replays older quarters point-in-time and live == backtest at the last close, and the Universe panel + shadow
// comparison render. Then the same page in Static mode keeps the static lists.
const {page, CUR} = require('./lib.js'); const A = require('../review/assert.js');
(async () => {
  const g = await page({mode: 'Dynamic'});
  const st = g.run('RSPS.univ.state()'), errs = g.__errs.filter(e => !/hyperliquid|cryptocompare/i.test(e));
  A.ok(errs.length === 0, 'Dynamic boot without errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' || ') : ''));
  A.ok(st.mode === 'Dynamic' && st.eff === 'Dynamic' && !st.err, 'Dynamic in force (as of ' + st.asof + ')');
  const lists = g.run('RSPS.univ.state()').lists;
  A.ok(JSON.stringify(lists.majors) === JSON.stringify(CUR.majors) && JSON.stringify(lists.alts) === JSON.stringify(CUR.alts), 'Majors / Alts = universe.json');
  A.ok(lists.hb.length === CUR.highBeta.length && lists.hb.includes('ZROL') && !lists.hb.includes('ZRO'), 'High Beta pool = universe.json, ZRO aliased to ZROL');
  const P = g.run('RSPS._internals.getPrices()'), log = g.__fetchLog;
  const sym = s => log.some(u => u.includes('symbol=' + s + '&') || u.endsWith('symbol=' + s));
  A.ok(['TRX','ARB','WLD','ADA','PEPE','LTC','XLM'].every(a => P[a] && P[a].length > 300), 'new members fetched via the default Binance route (TRX, ARB, WLD, ADA, PEPE, LTC, XLM)');
  A.ok(sym('TRXUSDT') && sym('ARBUSDT') && sym('WLDUSDT'), 'TRX / ARB / WLD requested from Binance (SRC keying bug fixed)');
  A.ok(P.ZROL && !P.ZRO && sym('ZROUSDT') && !sym('ZROLUSDT'), 'LayerZero stored once, as ZROL, priced from ZROUSDT');
  A.ok(['INJ','FIL','DOT','PENDLE','TIA'].every(a => st.btCoins.includes(a) && P[a]), 'coins of replayed quarters (INJ, FIL, DOT, PENDLE, TIA) fetched for the backtest');
  // live tiers
  const I = 'RSPS._internals';
  const res = g.run(I + '.compute(' + I + '.getPrices())');
  const main = CUR.majors.filter(a => a !== 'PAXG').concat(CUR.alts);
  A.ok(res.rows.every(r => main.includes(r.asset) || r.asset === 'PAXG' || res.hbSel.includes(r.asset)), 'main ranking = Majors + Alts + High Beta slots + PAXG');
  A.ok(res.hbRows.length === CUR.highBeta.length && res.hbSel.length === 2, 'High Beta tournament over the dynamic pool (' + res.hbRows.length + '), 2 slots: ' + res.hbSel.join(','));
  A.ok(res.rows.find(r => r.asset === 'SOL').baseCap === g.run('RSPS.CFG.capMajors') && res.rows.find(r => r.asset === 'TRX').baseCap === g.run('RSPS.CFG.capAlts'), 'caps: SOL Majors cap, TRX Alts cap');
  // backtest replay
  const out = g.run(`(() => { const I = RSPS._internals, P = I.getPrices(); const rows = STATE.mtpiSignals; const prep = I.btPrepare(P, rows), pc = I.btPrecompute(prep); const T = prep.axis.length - 1;
    const tOld = prep.axis.indexOf('2025-11-15'); const eOld = I.btScoresAt(tOld, prep, pc, null); const eCur = I.btScoresAt(T, prep, pc, null);
    const res = I.compute(P); const caps = {majors: RSPS.CFG.capMajors, alts: RSPS.CFG.capAlts, hb: RSPS.CFG.capHB};
    const bt = I.btAllocAt(T, prep, pc, caps, {}); const live = {}; for(const r of res.rows) if(r.alloc > 1e-6) live[r.asset] = r.alloc;
    const keys = [...new Set(Object.keys(bt).concat(Object.keys(live)))]; const mx = Math.max(0, ...keys.map(k => Math.abs((bt[k]||0) - (live[k]||0))));
    const r = I.btRun(prep, pc, Object.assign({startDate: prep.axis[T-500], capital: 1000, feeRate: 0.001, rebalanceEvery: 3, caps}, I.btRealism()));
    const after = RSPS.univ.state().lists; return {live: pc.live.length, oldOrder: eOld.order, curOrder: eCur.order, mx, n: Object.keys(live).length, eq: r.eq.length, fin: r.eq[r.eq.length-1].value, afterOk: JSON.stringify(after.alts) === JSON.stringify(${JSON.stringify(CUR.alts)}), T: prep.axis[T]}; })()`);
  A.ok(out.oldOrder.includes('INJ') && out.oldOrder.includes('FIL') && !out.oldOrder.includes('TRX'), 'backtest at 2025-11-15 uses that quarter\'s list (INJ, FIL in; TRX not yet)');
  A.ok(out.curOrder.includes('TRX') && !out.curOrder.includes('INJ'), 'backtest at the last close uses today\'s list');
  A.ok(out.mx < 1e-9, 'Dynamic mode: backtest allocation == live allocation at ' + out.T + ' (max diff ' + out.mx + ', ' + out.n + ' holdings)');
  A.ok(out.eq > 400 && isFinite(out.fin) && out.afterOk, 'btRun over the replayed quarters is finite; today\'s lists back in force afterwards');
  // panel + shadow
  await g.tick(4000);
  const body = (g.__els['univ-body'] || {}).innerHTML || '';
  A.ok(/Majors/.test(body) && /TRX/.test(body) && /Entered this quarter/.test(body) && /Exclusions among the 60/.test(body) && /next reconstitution/.test(body), 'Universe panel: tiers, entered / exited, exclusions, next reconstitution');
  A.ok(/SHADOW COMPARISON/.test(body) && /Invested/.test(body) && /Dynamic <span[^>]*>\(in force\)/.test(body), 'shadow comparison Static vs Dynamic rendered (Dynamic in force)');
  const sh = g.run('RSPS.univ.state()').shadow; A.ok(sh && sh.stat && sh.dyn && sh.stat.res.hbRows.length === 14, 'shadow Static book uses the 14 static High Beta coins');
  A.ok(!(g.__els['univ-alert'] || {}).innerHTML, 'no red fallback warning');
  // Static mode on the same files
  const s = await page({mode: 'Static'});
  const ss = s.run('RSPS.univ.state()'), A2 = s.run('RSPS._internals.compute(RSPS._internals.getPrices())');
  A.ok(ss.eff === 'Static' && ss.lists === null, 'Static mode: static lists in force');
  A.ok(A2.hbRows.length === 14 && A2.rows.some(r => r.asset === 'SUI') && !A2.rows.some(r => r.asset === 'TRX'), 'Static ranking unchanged (SUI in Alts, TRX not ranked)');
  await s.tick(4000); const sb = (s.__els['univ-body'] || {}).innerHTML || '';
  A.ok(/for comparison only/.test(sb) && /Static <span[^>]*>\(in force\)/.test(sb), 'Static mode panel shows the Dynamic universe for comparison + shadow book');
  // L5: a logged settings change is shown with its date
  const cfgA = {N: 21, buf: 1.5}, cfgB = {N: 21, buf: 1.3};
  const c = await page({mode: 'Dynamic', extra: {configHash: 'bbbb2222', configLog: [{date: '2026-12-04', configHash: 'aaaa1111', config: cfgA}, {date: '2027-01-15', configHash: 'bbbb2222', previous: 'aaaa1111', config: cfgB}]}});
  c.run('RSPS.univ.render()'); const cb = (c.__els['univ-body'] || {}).innerHTML || '';
  A.ok(/Universe settings changed on 2027-01-15/.test(cb) && /buf 1\.5 → 1\.3/.test(cb) && /#aaaa1111 → #bbbb2222/.test(cb), 'Universe panel: "settings changed on 2027-01-15 (#aaaa1111 → #bbbb2222: buf 1.5 → 1.3)"');
  A.ok(!/settings changed/.test(body), 'no change notice with a single-entry / missing config log');
  A.done('test_dashboard_dynamic');
})().catch(e => { console.error(e); process.exit(1); });
