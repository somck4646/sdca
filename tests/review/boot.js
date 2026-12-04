// Full synthetic page boot: all script blocks in one vm, fake DOM, mock exchanges.
const vm=require('vm'),fs=require('fs'),path=require('path');
const HTML=process.env.HTML||path.join(__dirname,'..','..','index.html');
const DAY=864e5;
function blocks(){const s=fs.readFileSync(HTML,'utf8');const out=[];const re=/<script(\s[^>]*)?>([\s\S]*?)<\/script>/g;let m;while((m=re.exec(s))){if(m[1]&&/src=/.test(m[1]))continue;out.push(m[2]);}return out;}
function hash(s){let h=2166136261;for(const c of s)h=Math.imul(h^c.charCodeAt(0),16777619)>>>0;return h;}
function rng(seed){let s=seed|0;return()=>{s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
module.exports=function boot(opts){
  opts=opts||{};const now=opts.now||Date.now();const RealDate=Date;
  class FDate extends RealDate{constructor(...a){if(a.length)super(...a);else super(now+(FDate._off||0));} static now(){return now+(FDate._off||0);}}
  const today=Math.floor(now/DAY);const N=opts.N||1500;const series={};
  const SKIP=new Set(opts.skip||[]),STALE=opts.stale||{};
  const ser=sym=>{if(series[sym])return series[sym];const r=rng(hash(sym));let p=sym.startsWith('BTC')?30000:100;const out=[];let mu=0;
    for(let i=N;i>=0;i--){if(i%60===0)mu=(r()-0.5)*0.01+(opts.drift||0);const z=Math.sqrt(-2*Math.log(r()||1e-9))*Math.cos(2*Math.PI*r());p*=Math.exp(mu+0.035*z);out.push([(today-i)*DAY,p]);}
    return series[sym]=out;};
  const cut=(base,k)=>STALE[base]?k.slice(0,k.length-STALE[base]):k;
  const log=[];const J=(o,ok=true,st=200)=>({ok,status:st,json:async()=>o,text:async()=>JSON.stringify(o)});
  const fetch=async(input)=>{const url=typeof input==='string'?input:input.url;log.push(url);
    if(!/^https?:/.test(url)){const nm=url.split('?')[0];if(opts.files&&nm in opts.files){const o=opts.files[nm];if(o==null)return J({},false,404);const t=typeof o==='string'?o:JSON.stringify(o);return {ok:true,status:200,json:async()=>JSON.parse(t),text:async()=>t};}const f=path.join(path.dirname(HTML),nm);if(fs.existsSync(f)&&!/data\.json$/.test(url)){const t=fs.readFileSync(f,'utf8');return {ok:true,status:200,json:async()=>JSON.parse(t),text:async()=>t};}return J({},false,404);}
    const u=new URL(url);const q=u.searchParams;const sym=q.get('symbol')||'';const base=sym.replace(/USDT$/,'');
    if(/binance/.test(u.hostname)){
      if(u.pathname.endsWith('/ticker/price')){if(q.has('symbols')){return J(JSON.parse(q.get('symbols')).map(s=>({symbol:s,price:String(ser(s).at(-1)[1])})));}return J({symbol:sym,price:String(ser(sym).at(-1)[1])});}
      if(!/klines/.test(u.pathname))return J({},false,400);
      if(SKIP.has(base))return J({msg:'bad'},false,400);
      const k=cut(base,ser(sym)).concat(opts.inProgress?[[today*DAY,ser(sym).at(-1)[1]]]:[]);
      if(q.has('startTime')){const st=+q.get('startTime');return J(k.filter(c=>c[0]>=st).slice(0,+(q.get('limit')||500)).map(c=>[c[0],String(c[1]),String(c[1]*1.02),String(c[1]*0.98),String(c[1]),'1000',c[0]+DAY-1,String(1000*c[1])]));}
      const end=q.has('endTime')?+q.get('endTime'):Infinity;const lim=+(q.get('limit')||500);
      return J(k.filter(c=>c[0]<=end).slice(-lim).map(c=>[c[0],String(c[1]),String(c[1]*1.02),String(c[1]*0.98),String(c[1]),'1000',c[0]+DAY-1,String(1000*c[1])]));}
    if(/bybit/.test(u.hostname)){
      if(/funding/.test(u.pathname))return J({retCode:0,result:{list:[]}});
      if(/tickers/.test(u.pathname))return J({retCode:0,result:{list:[{lastPrice:String(ser(sym).at(-1)[1])}]}});
      if(SKIP.has(base)||SKIP.has(base+'|'+q.get('category')))return J({retCode:10001,retMsg:'bad'});
      const k=cut(base,ser(sym)).concat(opts.inProgress?[[today*DAY,ser(sym).at(-1)[1]]]:[]);const end=q.has('end')?+q.get('end'):Infinity;const lim=+(q.get('limit')||200);
      return J({retCode:0,result:{list:k.filter(c=>c[0]<=end).slice(-lim).reverse().map(c=>[String(c[0]),String(c[1]),String(c[1]*1.02),String(c[1]*0.98),String(c[1]),'1000','100000'])}});}
    if(/er-api/.test(u.hostname))return opts.noFx?J({},false,500):J({rates:{AUD:1.52},time_last_update_utc:'x'});
    if(/frankfurter/.test(u.hostname))return opts.noFx?J({},false,500):J({rates:{AUD:1.53},date:'2026-12-04'});
    return J({},false,404);};
  // DOM
  const els={};
  const mk=(id)=>{const mem={id,innerHTML:'',textContent:'',value:'',checked:false,style:{setProperty(){},removeProperty(){},getPropertyValue:()=>''},dataset:{},children:[]};
    return new Proxy(mem,{get:(t,k)=>{if(k in t)return t[k];if(k==='classList')return t.classList={_s:new Set(),add(c){this._s.add(c)},remove(c){this._s.delete(c)},toggle(c,v){v===undefined?(this._s.has(c)?this._s.delete(c):this._s.add(c)):(v?this._s.add(c):this._s.delete(c))},contains(c){return this._s.has(c)}};
      if(k==='querySelectorAll'||k==='getElementsByTagName'||k==='getElementsByClassName')return()=>[];if(k==='querySelector'||k==='closest')return()=>mk();if(k==='options')return[];if(k==='parentNode'||k==='parentElement')return mk();
      if(k==='getContext')return()=>anyF();if(k==='getBoundingClientRect')return()=>({left:0,top:0,width:600,height:300});
      if(['clientWidth','offsetWidth','width'].includes(k))return 600;if(['clientHeight','offsetHeight','height'].includes(k))return 300;
      if(typeof k==='string'&&/^(appendChild|insertBefore|addEventListener|removeEventListener|setAttribute|removeAttribute|remove|click|focus|blur|scrollIntoView|insertAdjacentHTML|insertAdjacentElement|replaceChildren|prepend|append|select|after|before)$/.test(k))return(...a)=>a[0]&&typeof a[0]==='object'?a[0]:undefined;
      if(k==='getAttribute')return()=>null;return undefined;},set:(t,k,v)=>{t[k]=v;return true;}});};
  const anyF=()=>new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?(()=>0):k==='then'?undefined:anyF(),apply:()=>anyF(),set:()=>true});
  const byId=id=>els[id]||(els[id]=mk(id));
  const store=Object.assign({},opts.store||{});
  const timers=[];let tid=0;
  const any=()=>new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?(()=>0):k==='then'?undefined:any(),apply:()=>any(),set:()=>true});
  const g={__vt:0,console:opts.verbose?console:{log(){},warn:(...a)=>g.__warns.push(a.map(x=>x&&x.stack?x.stack.split('\n').slice(0,2).join(' | '):String(x)).join(' ')),error:(...a)=>g.__errs.push(a.map(String).join(' ')),info(){}},__errs:[],__warns:[],Math,Date:FDate,JSON,Promise,Map,Set,WeakMap,Array,Object,Number,String,Boolean,Symbol,RegExp,Intl,Int8Array,Uint8Array,Int32Array,Uint32Array,Float32Array,Float64Array,ArrayBuffer,DataView,isFinite,isNaN,parseFloat,parseInt,Error,TypeError,RangeError,Infinity,NaN,URL,URLSearchParams,encodeURIComponent,decodeURIComponent,
    setTimeout:(f,ms)=>{const id=++tid;timers.push({f,at:g.__vt+(ms||0),id});return id;},clearTimeout:(id)=>{const i=timers.findIndex(x=>x.id===id);if(i>=0)timers.splice(i,1);},setInterval:()=>0,clearInterval(){},requestAnimationFrame:f=>timers.push({f,at:g.__vt}),performance:{now:()=>RealDate.now()},
    document:{getElementById:byId,querySelectorAll:()=>[],querySelector:()=>null,createElement:()=>mk(),createTextNode:()=>mk(),readyState:'complete',addEventListener(){},body:mk('body'),head:mk('head'),documentElement:mk('html'),hidden:false,activeElement:null},
    localStorage:{getItem:k=>k in store?store[k]:null,setItem:(k,v)=>{store[k]=String(v)},removeItem:k=>{delete store[k]}},sessionStorage:{getItem:()=>null,setItem(){}},
    navigator:{clipboard:{writeText:()=>Promise.resolve()},userAgent:'node',maxTouchPoints:0},location:{protocol:'https:',href:'https://x.github.io/sdca/',search:'',hash:'',reload(){}},history:{replaceState(){}},
    fetch,AbortController:class{constructor(){this.signal={}}abort(){}},Response:class{constructor(b,i){this._b=b;this.ok=true;this.status=(i&&i.status)||200}async json(){return JSON.parse(this._b)}},
    Blob:class{},alert(){},confirm:()=>true,prompt:()=>null,atob:s=>Buffer.from(s,'base64').toString('binary'),btoa:s=>Buffer.from(s,'binary').toString('base64'),
    innerWidth:1400,innerHeight:900,matchMedia:()=>({matches:false,addEventListener(){}}),IntersectionObserver:class{observe(){}disconnect(){}},ResizeObserver:class{observe(){}disconnect(){}},MutationObserver:class{observe(){}disconnect(){}},getComputedStyle:()=>({getPropertyValue:()=>''}),
    LightweightCharts:{createChart:()=>any(),CrosshairMode:{Normal:0},LineStyle:{},PriceScaleMode:{}}};
  g.window=g;g.self=g;g.globalThis=g;g.addEventListener=()=>{};g.removeEventListener=()=>{};g.__els=els;g.__store=store;g.__fetchLog=log;g.__series=series;
  vm.createContext(g);
  const B=blocks();const times=[];
  B.forEach((src,i)=>{if(i===1||!src.trim())return;const t=RealDate.now();try{vm.runInContext(src,g,{filename:'b'+i+'.js'});}catch(e){g.__errs.push('block '+i+': '+e.stack.split('\n').slice(0,3).join(' | '));}times.push([i,RealDate.now()-t]);});
  g.__times=times;
  g.tick=async(rounds=50)=>{for(let r=0;r<rounds;r++){for(let k=0;k<5;k++)await new Promise(res=>setImmediate(res));if(!timers.length)continue;timers.sort((a,b)=>a.at-b.at);const x=timers.shift();g.__vt=Math.max(g.__vt,x.at);FDate._off=g.__vt;try{x.f();}catch(e){g.__errs.push('timer: '+(e&&e.stack||e).toString().split('\n').slice(0,2).join(' | '));}}};
  g.__timers=timers;g.run=c=>vm.runInContext(c,g);g.__FDate=FDate;
  return g;};
