// L3: in Dynamic mode every universe coin is priced from Binance spot only (HYPE excepted), so a coin delisted on Binance
// stops on its last Binance close in the backtest instead of continuing on Bybit / CryptoCompare. Static mode keeps the
// original chains (XMR from the Bybit perp, as before).
const {makeEnv, synth} = require('../rsps/lib/load.js'); const {ok, done} = require('../rsps/lib/assert.js');
const DAY = 864e5, iso = t => new Date(t).toISOString().slice(0, 10), today = Math.floor(Date.now()/DAY)*DAY;
const qs = q => { const d = new Date(q); const y = d.getUTCFullYear(), m = d.getUTCMonth(); return y + '-' + String(m - m % 3 + 1).padStart(2, '0') + '-01'; };
const asof = qs(today);
const CUR = {majors: ['BTC','ETH','SOL','PAXG'], alts: ['ZEC','XRP','HYPE','BNB','DOGE','AAVE','NEAR'], highBeta: ['SUI','UNI','LINK','ENA','TAO','AVAX','ONDO','ZRO','INJ','RENDER','PUMP','TIA','JUP','PENDLE']};
const OLD = Object.assign({}, CUR, {highBeta: CUR.highBeta.slice(0, -1).concat(['XMR'])});
async function env(mode){
  const U = Object.assign({v: 1, asof, nextReconstitution: '2099-01-01', entered: [], exited: [], ranks: {}, metrics: {}, excluded: {}}, CUR);
  const H = {v: 1, quarters: [Object.assign({q: iso(today - 600*DAY)}, OLD), Object.assign({q: iso(today - 200*DAY)}, CUR)]};
  const g = makeEnv({quiet: true, store: {rsps_universe_v1: JSON.stringify({mode})}}); synth(g, {stale: {XMR: 300}});
  const f0 = g.fetch, log = []; g.fetch = async (url, init) => { log.push(url); if(!/^https?:/.test(url)){ const f = url.split('?')[0]; const b = f === 'universe.json' ? U : f === 'universe_history.json' ? H : null; return b ? {ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(b))} : {ok: false, status: 404, json: async () => ({})}; } return f0(url, init); };
  await g.RSPS.run(); return {g, P: g.RSPS._internals.getPrices(), log};
}
(async () => {
  const d = await env('Dynamic'); const x = d.P.XMR;
  ok(d.g.RSPS.univ.state().eff === 'Dynamic' && d.g.RSPS.univ.state().btCoins.includes('XMR'), 'Dynamic: XMR (a member 600 days ago) is in the backtest universe');
  ok(x && !x.perpUntil && x[x.length-1].date <= iso(today - 299*DAY) && d.log.some(u => /binance/.test(u) && /symbol=XMRUSDT/.test(u)) && !d.log.some(u => /bybit/.test(u) && /XMRUSDT/.test(u)), 'Dynamic: XMR from Binance spot only, ending on its last Binance close (' + (x && x[x.length-1].date) + '), no Bybit request');
  ok(!d.log.some(u => /bybit|cryptocompare/.test(u) && /kline|histoday|funding/.test(u) && !/HYPE/.test(u)), 'Dynamic: no Bybit / CryptoCompare price-history request for any coin except HYPE');
  ok(d.P.HYPE && d.log.some(u => /bybit/.test(u) && /HYPEUSDT/.test(u)), 'Dynamic: HYPE keeps its Bybit route');
  const s = await env('Static'); const y = s.P.XMR;
  ok(y && y.perpUntil && s.log.some(u => /bybit/.test(u) && /kline/.test(u) && /XMRUSDT/.test(u)), 'Static: XMR unchanged — Bybit perp, as on main');
  done('Dynamic: Binance-only prices (L3)');
})().catch(e => { console.error(e); process.exitCode = 1; });
