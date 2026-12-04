// H1: on reconstitution day the live list switches on the same bar as the backtest replay. universe.json for a new
// quarter can land before the first close of that quarter: until that close, live keeps the previous quarter (= what the
// backtest holds at its last bar), so live == backtest still holds. And once the prices reach the next reconstitution
// date while universe.json is still the old quarter, trading is BLOCKED ('universe for <q> not published yet').
const {makeEnv, synth} = require('../rsps/lib/load.js'); const {ok, done} = require('../rsps/lib/assert.js');
const DAY = 864e5, iso = t => new Date(t).toISOString().slice(0, 10), today = Math.floor(Date.now()/DAY)*DAY;
const OLD = {majors: ['BTC','ETH','BNB','PAXG'], alts: ['SOL','ZEC','XRP','SUI','DOGE','LINK','INJ'], highBeta: ['HYPE','UNI','ENA','TAO','AVAX','ONDO','ZROL','RENDER','PUMP','TIA','JUP','PENDLE','XMR','AAVE']};
const NEW = {majors: ['BTC','ETH','SOL','PAXG'], alts: ['ZEC','XRP','HYPE','BNB','DOGE','AAVE','NEAR'], highBeta: ['SUI','UNI','LINK','ENA','TAO','AVAX','ONDO','ZRO','INJ','RENDER','PUMP','TIA','JUP','PENDLE']};
async function env(asof, prevQ, next){
  const quarters = [Object.assign({q: iso(today - 400*DAY), entered: [], exited: []}, OLD), Object.assign({q: prevQ, entered: [], exited: []}, OLD)];
  const U = Object.assign({v: 1, asof, nextReconstitution: next, entered: ['SOL'], exited: ['XMR'], ranks: {}, metrics: {}, excluded: {}}, NEW);
  const g = makeEnv({quiet: true, store: {rsps_universe_v1: '{"mode":"Dynamic"}'}}); const S = synth(g); const R = g.RSPS;
  const f0 = g.fetch; g.fetch = async (url, init) => { if(!/^https?:/.test(url)){ const f = url.split('?')[0]; const b = f === 'universe.json' ? U : f === 'universe_history.json' ? {v: 1, quarters} : null; return b ? {ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(b))} : {ok: false, status: 404, json: async () => ({})}; } return f0(url, init); };
  await R.run(); return {g, S, R, I: R._internals};
}
function eq(e){ const {S, R, I} = e; const P = I.getPrices(); const res = I.compute(P); const prep = I.btPrepare(P, S.rows), pc = I.btPrecompute(prep); const T = prep.axis.length - 1;
  const caps = {majors: R.CFG.capMajors, alts: R.CFG.capAlts, hb: R.CFG.capHB}; const bt = I.btAllocAt(T, prep, pc, caps, {}); const live = {}; for(const r of I.compute(P).rows) if(r.alloc > 1e-6) live[r.asset] = r.alloc;
  const ks = [...new Set(Object.keys(bt).concat(Object.keys(live)))]; return {mx: Math.max(0, ...ks.map(k => Math.abs((bt[k]||0) - (live[k]||0)))), last: prep.axis[T], res}; }
(async () => {
  // (a) the new quarter's file has landed (asof = today) but the last close is yesterday → live keeps the old quarter
  const a = await env(iso(today), iso(today - 80*DAY), iso(today + 91*DAY)); const sa = a.R.univ.state(); const ea = eq(a);
  ok(sa.eff === 'Dynamic' && sa.liveQ === iso(today - 80*DAY), 'file for ' + iso(today) + ' published, last close ' + ea.last + ': live uses the ' + sa.liveQ + ' quarter');
  ok(ea.res.rows.some(r => r.asset === 'BNB') && ea.res.rows.find(r => r.asset === 'BNB').baseCap === a.R.CFG.capMajors, 'live ranking = old quarter (BNB a Major)');
  ok(ea.mx < 1e-9, 'live == backtest on reconstitution day (max diff ' + ea.mx + ')');
  ok(a.R.hld.blockers(a.R.hld.book()).every(x => !/not published/.test(x)), 'no "not published" block (the new quarter is in the file)');
  // (b) the new quarter took over at an earlier close → live and backtest both on it
  const b = await env(iso(today - 10*DAY), iso(today - 100*DAY), iso(today + 80*DAY)); const eb = eq(b);
  ok(b.R.univ.state().liveQ === iso(today - 10*DAY) && eb.res.rows.find(r => r.asset === 'SOL').baseCap === b.R.CFG.capMajors && eb.mx < 1e-9, 'after its first close the new quarter is live (SOL a Major) and live == backtest');
  // (c) prices reached the next reconstitution, file still the old quarter → blocked
  const c = await env(iso(today - 95*DAY), iso(today - 190*DAY), iso(today - 3*DAY)); eq(c);
  const bl = c.R.hld.blockers(c.R.hld.book());
  ok(bl.some(x => new RegExp('Universe for ' + iso(today - 3*DAY) + ' not published yet').test(x)), 'next reconstitution due (' + iso(today - 3*DAY) + ') but not published → BLOCK: ' + (bl.find(x => /not published/.test(x)) || 'none'));
  done('reconstitution day (H1)');
})().catch(e => { console.error(e); process.exitCode = 1; });
