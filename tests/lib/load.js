// Loads the RSPS/holdings/SDCA script block (and TrendMath helpers) of ../../index.html in a stubbed browser global.
// Adapted from /home/claude/harness/load.js, but reads the worktree's index.html directly.
const fs = require('fs'), vm = require('vm'), path = require('path');
const HTML = process.env.WT_HTML || path.join(__dirname, '..', '..', 'index.html');
function blocks(){
  const s = fs.readFileSync(HTML, 'utf8'); const out = [];
  const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/g; let m;
  while((m = re.exec(s))){ if(m[1] && /src=/.test(m[1])) continue; out.push(m[2]); }
  return out;
}
function make(opts){
  opts = opts || {};
  const el = () => new Proxy(function(){}, {get:(t,k)=> k==='style'||k==='dataset'||k==='classList'? new Proxy({}, {get:()=>()=>{} , set:()=>true}) : k==='querySelectorAll'? ()=>[] : k==='options'? [] : k==='value'?'' : k==='checked'?false : k==='childElementCount'?1 : k==='clientWidth'?600 : (typeof k==='string' && /^(appendChild|insertBefore|addEventListener|querySelector|remove|setAttribute|getContext|closest|click|focus)$/.test(k)) ? ()=>el() : undefined, set:()=>true});
  const store = Object.assign({}, opts.store || {});
  const nodes = {};
  const g = {console: opts.quiet === false ? console : {log(){}, warn(){}, error(){}, info(){}}, Math, Date, JSON, Promise, setTimeout:(f,ms)=>{ if(opts.timers === false) return 0; return setTimeout(()=>{try{f()}catch(e){}},Math.min(ms||0,5)); }, clearTimeout(){}, setInterval:()=>0, clearInterval(){}, performance:{now:()=>Date.now()},
    document:{getElementById:id => { if(opts.capture && opts.capture.includes(id)){ return nodes[id] = nodes[id] || {innerHTML:'', textContent:'', style:{}, dataset:{}, value:'', classList:{contains:()=>false, add(){}, remove(){}}, appendChild(){}, querySelector:()=>null, querySelectorAll:()=>[], parentNode:{insertBefore(){}}}; } return el(); }, querySelectorAll:()=>[], querySelector:()=>null, createElement:()=>el(), readyState:'loading', addEventListener(){}, activeElement:null, head:{appendChild(){}}, body:{appendChild(){}}, hidden:false},
    localStorage:{getItem:k=> (k in store ? store[k] : null), setItem:(k,v)=>{store[k]=String(v);}, removeItem:k=>{delete store[k];}}, navigator:{clipboard:{writeText:()=>Promise.resolve()}},
    location:{protocol:'https:'}, fetch:()=>Promise.reject(new Error('no net')), AbortController: class{constructor(){this.signal={}} abort(){}},
    Map, Set, Array, Object, Number, String, Int8Array, Float64Array, Float32Array, Int32Array, Uint8Array, isFinite, isNaN, parseFloat, parseInt, Error, TypeError, Infinity, NaN, URL, Blob: class{}, alert(){}, confirm:()=>true, prompt:()=>null, atob:s=>Buffer.from(s,'base64').toString('binary')};
  g.window = g; g.addEventListener=()=>{}; g.globalThis = g; g.__store = store; g.__nodes = nodes;
  vm.createContext(g);
  const B = blocks();
  const trend = B.find(b => /TREND MATH/.test(b.slice(0, 400)));
  const main = B.find(b => /function hldTargets\(/.test(b));
  if(trend) vm.runInContext(trend, g, {filename: 'trendmath.js'});
  // test hook: expose the IIFE's private scope (test-only text transform; index.html is not changed)
  const k = main.lastIndexOf('\nreturn {lists:');
  if(k < 0) throw new Error('RSPS module return not found');
  const hooked = main.slice(0, k) + '\nglobalThis.__T = {get: n => eval(n), run: c => eval(c)};' + main.slice(k);
  vm.runInContext(hooked + '\n;globalThis.__R = window.RSPS;', g, {filename: 'rsps.js'});
  return g;
}
module.exports = {make, blocks, HTML};
