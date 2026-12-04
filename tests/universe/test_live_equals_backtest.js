// Regression for both universe modes (RSPS block alone, synthetic exchange): the backtest's allocation on the last close
// equals the live engine's. Dynamic mode replays a universe_history fixture whose older quarters differ (different Majors
// too), so the equality also proves the replay ends on today's lists and that today's lists are back in force afterwards.
const {makeEnv, synth} = require('../rsps/lib/load.js'); const {ok, done} = require('../rsps/lib/assert.js');
const qStart = d => { const y = d.getUTCFullYear(), m = d.getUTCMonth(); return y + '-' + String(m - m % 3 + 1).padStart(2, '0') + '-01'; };
const shiftQ = (q, k) => { let y = +q.slice(0, 4), m = +q.slice(5, 7) + 3*k; while(m < 1){ m += 12; y--; } while(m > 12){ m -= 12; y++; } return y + '-' + String(m).padStart(2, '0') + '-01'; };
const asof = qStart(new Date());
const CUR = {majors: ['BTC','ETH','SOL','PAXG'], alts: ['ZEC','XRP','HYPE','BNB','DOGE','AAVE','NEAR'], highBeta: ['SUI','UNI','LINK','ENA','TAO','AVAX','ONDO','ZRO','INJ','RENDER','PUMP','TIA','JUP','PENDLE']};
const OLD = {majors: ['BTC','ETH','BNB','PAXG'], alts: ['SOL','ZEC','XRP','SUI','DOGE','LINK','INJ'], highBeta: ['HYPE','UNI','ENA','TAO','AVAX','ONDO','ZROL','RENDER','PUMP','TIA','JUP','PENDLE','XMR','AAVE']};
const quarters = []; for(let k = 8; k >= 1; k--) quarters.push(Object.assign({q: shiftQ(asof, -k), entered: [], exited: []}, k >= 3 ? OLD : CUR)); quarters.push(Object.assign({q: asof, entered: [], exited: []}, CUR));
const U = Object.assign({v: 1, asof, nextReconstitution: shiftQ(asof, 1), entered: [], exited: [], ranks: {}, metrics: {}, excluded: {}}, CUR), H = {v: 1, quarters};
async function check(mode){
  const g = makeEnv({quiet: true, store: {rsps_universe_v1: JSON.stringify({mode})}}); const S = synth(g); const R = g.RSPS, I = R._internals;
  const f0 = g.fetch; g.fetch = async (url, init) => { if(!/^https?:/.test(url)){ const f = url.split('?')[0]; const body = f === 'universe.json' ? U : f === 'universe_history.json' ? H : null; return body ? {ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(body))} : {ok: false, status: 404, json: async () => ({})}; } return f0(url, init); };
  await R.run(); const P = I.getPrices(); const st = R.univ.state();
  ok(st.eff === mode, mode + ': in force (' + (st.err || 'ok') + ')');
  const res = I.compute(P); const prep = I.btPrepare(P, S.rows), pc = I.btPrecompute(prep); const T = prep.axis.length - 1;
  const caps = {majors: R.CFG.capMajors, alts: R.CFG.capAlts, hb: R.CFG.capHB};
  const r = I.btRun(prep, pc, Object.assign({startDate: prep.axis[200], capital: 1000, feeRate: 0.001, rebalanceEvery: 3, caps}, I.btRealism()));   // full replay first
  const bt = I.btAllocAt(T, prep, pc, caps, {}); const res2 = I.compute(P); const live = {}; for(const x of res2.rows) if(x.alloc > 1e-6) live[x.asset] = x.alloc;
  const keys = [...new Set([...Object.keys(bt), ...Object.keys(live)])]; const mx = Math.max(0, ...keys.map(k => Math.abs((bt[k]||0) - (live[k]||0))));
  ok(mx < 1e-9, mode + ': backtest allocation == live allocation (max diff ' + mx + ', ' + Object.keys(live).length + ' holdings)');
  ok(JSON.stringify(res.rows.map(x => [x.asset, x.alloc])) === JSON.stringify(res2.rows.map(x => [x.asset, x.alloc])), mode + ': live result identical before and after a backtest');
  ok(r.eq.length > 300 && isFinite(r.eq[r.eq.length-1].value), mode + ': btRun finite (' + r.eq.length + ' days)');
  if(mode === 'Dynamic'){
    const tOld = prep.axis.indexOf(shiftQ(asof, -5)) + 10; const e = I.btScoresAt(tOld, prep, pc, null);

    ok(e.order.includes('INJ') && e.order.includes('SOL') && !e.order.slice(0, 10).includes('AAVE') && e.order.indexOf('BNB') < e.order.indexOf('SOL'), 'Dynamic: an old quarter is replayed with its own lists (BNB a Major, SOL an Alt, INJ an Alt, AAVE back in High Beta)');
    const res3 = I.compute(P); ok(res3.rows.find(x => x.asset === 'SOL').baseCap === R.CFG.capMajors && res3.rows.find(x => x.asset === 'BNB').baseCap === R.CFG.capAlts, 'Dynamic: today\'s caps after the replay (SOL Majors, BNB Alts)');
    ok(pc.live.includes('XMR') && !R.univ.state().lists.hb.includes('XMR'), 'Dynamic: a coin of an old quarter only (XMR) is in the backtest universe but not live');
  }
}
(async () => { await check('Static'); await check('Dynamic'); done('universe live == backtest (both modes)'); })().catch(e => { console.error(e); process.exitCode = 1; });
