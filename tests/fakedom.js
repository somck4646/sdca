// Minimal fake browser for running the PM UI / Trend page blocks in node (no deps). Elements are persistent per id.
const vm = require('vm'), fs = require('fs');
function makeEl(id){
  const kids = [];
  const e = {id, tagName:'DIV', value:'', textContent:'', innerHTML:'', checked:false, disabled:false, min:'', max:'', title:'', clientWidth:600, offsetWidth:100, offsetHeight:20,
    style:{}, dataset:{}, children:kids,
    classList:{_s:new Set(), toggle(c,v){ if(v===undefined) v=!this._s.has(c); v?this._s.add(c):this._s.delete(c); return v; }, add(c){this._s.add(c);}, remove(c){this._s.delete(c);}, contains(c){return this._s.has(c);}},
    querySelectorAll(){ return []; }, querySelector(){ return makeEl(); }, appendChild(c){ kids.push(c); return c; }, insertAdjacentElement(p, c){ e._adj = c; return c; },
    addEventListener(){}, removeEventListener(){}, setAttribute(k,v){ e[k]=v; }, getAttribute(k){ return e[k]; }, remove(){}, scrollIntoView(){}, getBoundingClientRect(){ return {left:0,top:0,width:600,height:200}; } };
  return e;
}
function chartStub(){ const series = () => new Proxy({}, {get:()=>()=>{}}); const ts = {fitContent(){}, setVisibleRange(){}, setVisibleLogicalRange(){}, subscribeVisibleLogicalRangeChange(){}, subscribeVisibleTimeRangeChange(){}, getVisibleRange(){return null;}, applyOptions(){}, timeToCoordinate(){return 0;}, coordinateToTime(){return null;}};
  return {addLineSeries:series, addAreaSeries:series, addHistogramSeries:series, addBaselineSeries:series, addCandlestickSeries:series, priceScale:()=>({applyOptions(){}}), timeScale:()=>ts, applyOptions(){}, remove(){}, subscribeCrosshairMove(){}, subscribeClick(){}, resize(){}}; }
function make(){
  const els = {}; const store = {};
  const g = {console, Math, Date, JSON, Promise, Map, Set, Array, Object, Number, String, Int8Array, Float64Array, Uint8Array, isFinite, isNaN, parseFloat, parseInt, Error, TypeError, RegExp, Symbol, Infinity, NaN, Intl,
    setTimeout:(f)=>{ g.__timers.push(f); return g.__timers.length; }, clearTimeout(){}, setInterval:()=>0, clearInterval(){}, performance:{now:()=>Date.now()}, requestAnimationFrame:(f)=>{ g.__timers.push(f); },
    document:{getElementById:id => els[id] || (els[id] = makeEl(id)), querySelectorAll:()=>[], querySelector:()=>makeEl(), createElement:()=>makeEl(), readyState:'complete', addEventListener(){}, body:makeEl('body')},
    localStorage:{getItem:k=>store[k]||null, setItem:(k,v)=>{store[k]=v;}}, innerWidth:1400, innerHeight:900, addEventListener(){},
    IntersectionObserver: class{ observe(){} unobserve(){} disconnect(){} }, ResizeObserver: class{ observe(){} disconnect(){} },
    LightweightCharts:{createChart:chartStub, CrosshairMode:{Normal:0}}, __timers: [], __els: els};
  g.window = g; g.globalThis = g; g.flush = () => { let k = 0; while(g.__timers.length && k++ < 1000){ const f = g.__timers.shift(); f(); } };
  vm.createContext(g);
  g.load = file => vm.runInContext(fs.readFileSync(file,'utf8'), g, {filename: file});
  return g;
}
module.exports = {make};
