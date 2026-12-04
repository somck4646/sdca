// Loads the worktree's RSPS block (+ TrendMath helpers) in a stubbed browser-like VM, with a synthetic
// exchange (fetch mock) and synthetic MTPI rows. Adapted from /home/claude/harness/{load,synth,exp1}.js.
const vm = require('vm'), X = require('./extract.js');
function makeEnv(opts){
  opts = opts || {};
  // DOM stub: elements remember what is written to them (innerHTML, textContent, value, onclick…) so tests can read it back
  const el = () => { const mem = {}; return new Proxy(function(){}, {get:(t,k)=> (k in mem) ? mem[k] : k==='style'||k==='dataset'||k==='classList'? new Proxy({}, {get:()=>()=>{} , set:()=>true}) : k==='querySelectorAll'? ()=>[] : k==='options'? [] : k==='value'?'' : k==='checked'?false : k==='childElementCount'?1 : k==='clientWidth'?600 : (typeof k==='string' && /^(appendChild|insertBefore|addEventListener|querySelector|remove|setAttribute|getContext)$/.test(k)) ? ()=>el() : undefined, set:(t,k,v)=>{ mem[k] = v; return true; }}); };
  const els = {}; const byId = id => els[id] || (els[id] = el());
  const store = Object.assign({}, opts.store||{});
  const g = {console: opts.quiet ? {log(){}, warn(){}, error(){}} : console, Math, Date, JSON, Promise, setTimeout:(f,ms)=>setTimeout(()=>{try{f()}catch(e){}},Math.min(ms||0,5)), clearTimeout(){}, setInterval:()=>0, clearInterval(){}, performance:{now:()=>Date.now()},
    document:{querySelector:()=>el(), getElementById:id=>(opts.values && id in opts.values) ? Object.assign(byId(id), {value: opts.values[id]}) && byId(id) : byId(id), querySelectorAll:()=>[], createElement:()=>el(), readyState:'complete', addEventListener(){}, activeElement:null},
    localStorage:{getItem:k=>store[k]||null, setItem:(k,v)=>{store[k]=v;}}, navigator:{clipboard:{writeText:()=>Promise.resolve()}},
    location:{protocol:'file:'}, fetch:()=>Promise.reject(new Error('no net')), AbortController: class{constructor(){this.signal={}} abort(){}},
    Map, Set, Array, Object, Number, String, Int8Array, Float64Array, Uint32Array, isFinite, isNaN, parseFloat, parseInt, Error, TypeError, Infinity, NaN, URL, Blob: class{}, alert(){}, confirm:()=>true};
  const any = () => new Proxy(function(){}, {get:(t,k)=> k === Symbol.toPrimitive ? (()=>0) : k === 'then' ? undefined : any(), apply:()=>any(), set:()=>true});
  g.LightweightCharts = {createChart: () => any()};   // chart library stub
  g.__els = els;
  g.window = g; g.addEventListener=()=>{}; g.globalThis = g;
  vm.createContext(g);
  vm.runInContext(X.trend(), g, {filename:'trend.js'});
  if(opts.pm !== false) vm.runInContext(X.pm(), g, {filename:'pm.js'});   // PMEngine (lab statistics)
  vm.runInContext(X.rsps(), g, {filename:'rsps.js'});
  return g;
}
// synthetic exchange
const DAY = 864e5;
function rng(seed){ let s=seed|0; return ()=>{ s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function synth(g, o){
  o = o || {}; const N = o.N || 900, today = Math.floor(Date.now()/DAY); const series = {}, SKIP = new Set(o.skip||[]), STALE = Object.assign({}, o.stale||{}), START = Object.assign({}, o.start||{});
  const make = (sym, seed) => { const r = rng(seed); let p = 100; const out=[]; let mu = 0;
    for(let i=N; i>=0; i--){ if(i%60===0) mu = (r()-0.5)*0.01; const z = Math.sqrt(-2*Math.log(r()||1e-9))*Math.cos(2*Math.PI*r()); p *= Math.exp(mu + 0.035*z); out.push([ (today-i)*DAY, p ]); }
    series[sym] = out; };
  const SRCS = ['BTC','ETH','SOL','SUI','HYPE','BNB','LINK','ZEC','DOGE','XRP','PAXG','INJ','JUP','NEAR','ENA','TAO','ZROL','PENDLE','XMR','ONDO','AAVE','UNI','PUMP','AVAX','RENDER','TIA'];
  const symOf = {ZROL:'ZROUSDT'}; let seed = 1; for(const a of SRCS) make(symOf[a]||a+'USDT', seed++);
  const cut = (base, k) => { let x = k; if(STALE[base]) x = x.slice(0, x.length-STALE[base]); if(START[base]) x = x.filter(c => c[0] >= START[base]); return x; };
  g.fetch = async (url) => {
    const u = new URL(url); const sym = u.searchParams.get('symbol'); const base = (sym||'').replace(/USDT$/,'');
    if(/bybit/.test(u.hostname)){
      if(/funding/.test(u.pathname)) return {ok:true, json: async()=>({retCode:0, result:{list: (o.funding||[]).filter(f=>!u.searchParams.get('endTime') || f[0] <= +u.searchParams.get('endTime')).slice(0, +(u.searchParams.get('limit')||200)).map(f=>({symbol:sym, fundingRate:String(f[1]), fundingRateTimestamp:String(f[0])}))}})};
      const cat = u.searchParams.get('category'); const key = sym+'|'+cat;
      if(SKIP.has(base)||SKIP.has(base+'|'+cat)||!series[sym]) return {ok:true, json: async()=>({retCode:10001,retMsg:'bad'})};
      let k = cut(base, series[sym]); if(o.bybitStart && o.bybitStart[key]) k = k.filter(c => c[0] >= o.bybitStart[key]);
      const end=+u.searchParams.get('end'); const lim=+u.searchParams.get('limit');
      return {ok:true, json: async()=>({retCode:0, result:{list: k.filter(c=>c[0]<=end).slice(-lim).reverse().map(c=>[String(c[0]),String(c[1]),String(c[1]*1.02),String(c[1]*0.98),String(c[1]*(cat==='linear'?1.001:1)),'1000'])}})}; }
    if(!/klines/.test(u.pathname)) throw new Error('unsupported');
    if(SKIP.has(base) || !series[sym]) return {ok:false, status:400, json: async()=>({msg:'bad'})};
    const k = cut(base, series[sym]);
    const end = u.searchParams.has('endTime') ? +u.searchParams.get('endTime') : Infinity; const lim = +(u.searchParams.get('limit')||500);
    if(u.searchParams.has('startTime')) return {ok:true, json: async()=> k.slice(0,1).map(c=>[c[0],'0','0','0',String(c[1]),'0'])};
    const rows = k.filter(c=>c[0]<=end).slice(-lim).map(c=>[c[0], String(c[1]), String(c[1]*1.02), String(c[1]*0.98), String(c[1]), String(1000*(o.volMult&&o.volMult[base]||1))]);
    return {ok:true, json: async()=>rows};
  };
  const rows = []; for(let i=N-1;i>=1;i--){ const d = new Date((today-i)*DAY).toISOString().slice(0,10); const m = Math.sin(i/40)*0.8; rows.push({date:d, mtpi:m, signal: m>0?1:m<0?-1:0}); }
  g.STATE = {mtpiSignals: rows, btcWeight: 0.9};
  return {series, rows, today, SKIP, STALE};
}
module.exports = {makeEnv, synth, rng};
