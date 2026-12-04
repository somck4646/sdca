// Synthetic market + MTPI fixture (adapted from /home/claude/harness/synth.js + exp1.js) running the worktree's index.html
const L = require('./load.js');
const DAY = 864e5;
function rng(seed){ let s=seed|0; return ()=>{ s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const SRCS = ['BTC','ETH','SOL','SUI','HYPE','BNB','LINK','ZEC','DOGE','XRP','PAXG','INJ','JUP','NEAR','ENA','TAO','ZROL','PENDLE','XMR','ONDO','AAVE','UNI','PUMP','AVAX','RENDER','TIA'];
function build(opts){
  opts = opts || {};
  const g = L.make(opts);
  const N = 900, today = Math.floor(Date.now()/DAY), series = {};
  const make = (sym, seed) => { const r = rng(seed); let p = 100; const out = []; let mu = 0;
    for(let i=N; i>=0; i--){ if(i%60===0) mu = (r()-0.5)*0.01; const z = Math.sqrt(-2*Math.log(r()||1e-9))*Math.cos(2*Math.PI*r()); p *= Math.exp(mu + 0.035*z); out.push([(today-i)*DAY, p]); }
    series[sym] = out; };
  let seed = 1; for(const a of SRCS) make(a === 'ZROL' ? 'ZROUSDT' : a+'USDT', seed++);
  const SKIP = new Set(opts.skip || []), STALE = Object.assign({}, opts.stale || {});
  g.fetch = async (url) => {
    const u = new URL(url); const sym = u.searchParams.get('symbol');
    if(/bybit/.test(u.hostname) && /kline/.test(u.pathname)){ const base=sym.replace(/USDT$/,''); if(SKIP.has(base)||!series[sym]) return {ok:true, json: async()=>({retCode:10001,retMsg:'bad'})};
      let k=series[sym]; if(STALE[base]) k=k.slice(0,k.length-STALE[base]); const end=+u.searchParams.get('end'); const lim=+u.searchParams.get('limit');
      return {ok:true, json: async()=>({retCode:0, result:{list: k.filter(c=>c[0]<=end).slice(-lim).reverse().map(c=>[String(c[0]),String(c[1]),String(c[1]*1.02),String(c[1]*0.98),String(c[1]),'1000'])}})}; }
    if(!/klines/.test(u.pathname)) throw new Error('unsupported');
    const base = sym.replace(/USDT$/,''); if(SKIP.has(base) || !series[sym]) return {ok:false, status:400, json: async()=>({msg:'bad'})};
    let k = series[sym]; if(STALE[base]) k = k.slice(0, k.length - STALE[base]);
    const end = u.searchParams.has('endTime') ? +u.searchParams.get('endTime') : Infinity; const lim = +(u.searchParams.get('limit')||500);
    if(u.searchParams.has('startTime')) return {ok:true, json: async()=> k.slice(0,1).map(c=>[c[0],'0','0','0',String(c[1]),'0'])};
    const rows = k.filter(c=>c[0]<=end).slice(-lim).map(c=>[c[0], String(c[1]), String(c[1]*1.02), String(c[1]*0.98), String(c[1]), '1000']);
    return {ok:true, json: async()=>rows};
  };
  const rows = []; const mt = opts.mtpi || (i => Math.sin(i/40)*0.8);
  for(let i=N-1;i>=(opts.mtpiLag||1);i--){ const d = new Date((today-i)*DAY).toISOString().slice(0,10); const m = mt(i); rows.push({date:d, mtpi:m, signal: m>0?1:m<0?-1:0}); }
  g.STATE = {mtpiSignals: rows, btcWeight: 0.9};
  return {g, T: g.__T, R: g.RSPS, rows, today, series};
}
module.exports = {build, DAY};
