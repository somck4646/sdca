// RSPS asset-selection universe: rule-based, point-in-time, survivorship-free. Runs on GitHub's servers (GitHub Actions,
// node 22, no dependencies) and writes two files to the repository root for the dashboard:
//   universe.json          the current quarter: Majors / Alts / High Beta, ranks, metrics, who entered / left, exclusions
//   universe_history.json  every quarter since 2018-01, computed with the same code from full daily history
//
// Rules (a port of the research harness wf-universe/univ.js build(), Dec 2026 walk-forward study):
//   candidates   every Binance USDT spot pair in exchangeInfo (TRADING and BREAK = delisted / halted, so coins that later
//                died are included), plus HYPE from Hyperliquid spot (@107) until Binance has 90 days of HYPE history.
//                Pairs named like stablecoins / fiat are skipped before download, exactly like the research data feed
//                (scripts/fetch-history.mjs); everything else is decided by the rules below.
//   alive        the coin traded on the day before the reconstitution date and has >= minObs daily closes in the last 90
//   excluded     leveraged tokens (<listed coin> + UP/DOWN/BULL/BEAR), pegged assets (90-day volatility < pegVol),
//                tokenised TradFi (weekend moves < half of weekday moves and thin weekend volume or low volatility),
//                duplicates (90-day return correlation > dupCorr and tracking error < dupTE vs a more liquid coin)
//   Majors       T3P: the 3 most liquid coins by 180-day median quote volume (BTC always included) + PAXG
//   ranking      the rest by `look`-day `stat` (median) daily quote volume, coins with age >= minAge
//   members      the top N; a coin already in stays while ranked within floor(N x buf) (buffer)
//   tiers        ranks 1..alts = Alts, the rest = High Beta pool
// Everything uses data dated BEFORE the reconstitution date (closes up to the day before), so it is point-in-time.
//
// Fail safe: universe.json is never overwritten with an empty / shrunken (< minMembers) universe or from incomplete data;
// the previous files are kept and the run exits non-zero (GitHub then emails the owner).
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

// ── every parameter in one place (the robustness study may change these values later) ──
export const CONFIG = {
  cad: 'Q',          // reconstitution cadence: 'Q' quarterly (1 Jan / Apr / Jul / Oct) or 'M' monthly
  N: 21,             // members (Alts + High Beta) before the buffer
  look: 90,          // liquidity look-back in days (90 or 30)
  stat: 'median',    // liquidity statistic of daily quote volume: 'median' or 'mean'
  minAge: 90,        // minimum history (days since the first daily candle)
  buf: 1.5,          // incumbents stay while ranked within floor(N x buf); 0 = no buffer
  majors: 'T3P',     // 'T3P' top-3 by 180-day median volume + PAXG, 'T3' without PAXG, or a fixed set: 'cur' | 'BE' | 'BEP' | 'BES'
  alts: 7,           // ranks 1..alts are Alts, the rest High Beta
  pegVol: 0.12,      // pegged if 90-day annualised volatility < 12%
  dupCorr: 0.98,     // duplicate if 90-day daily-return correlation > 0.98 ...
  dupTE: 0.15,       // ... and annualised tracking error < 15% vs a more liquid coin
  tradfiWeRet: 0.5,  // tokenised TradFi: median weekend |return| < 50% of the weekday median AND
  tradfiWeVol: 0.35, //   (median weekend volume < 35% of weekday volume OR
  tradfiVol: 0.30,   //    90-day volatility < 30%)
  minObs: 60,        // daily closes required in the last 90 days
  relistGap: 7,      // a data gap longer than this many days = a new listing (re-used ticker, e.g. LUNA in May 2022): age and
                     // every window restart after it. Infinity reproduces the research harness (univ.js) exactly.
  hype: true,        // add HYPE from Hyperliquid spot (@107) ...
  hypeBinDays: 90,   // ... until Binance has this many daily closes of HYPE
  from: '2018-01-01',// first quarter of universe_history.json
  minMembers: 15,    // fail safe: never publish a current universe with fewer members (majors + alts + high beta)
};
const MAJ_SETS = {cur: ['BTC','ETH','SOL','PAXG'], BE: ['BTC','ETH'], BEP: ['BTC','ETH','PAXG'], BES: ['BTC','ETH','SOL']};
export const ALIAS = {ZRO: 'ZROL'};                 // dashboard name for LayerZero (the RSPS universe has always called it ZROL)
export const SYMBOL_OF = {ZROL: 'ZROUSDT'};         // dashboard name → Binance pair where it differs from <name>USDT
const DAY = 864e5;
// the research data feed skipped these pair names before download (scripts/fetch-history.mjs) — kept identical so the
// candidate set is the one the walk-forward study measured (a depegged stablecoin such as UST would otherwise look "volatile")
export const STABLE_PAIR = /^(USDC|BUSD|TUSD|USDP|DAI|FDUSD|PAX|USDS|USDSB|SUSD|EUR|GBP|AUD|TRY|BRL|UST|USTC|AEUR|EURI|XUSD|USD1|BFUSD|RLUSD|USDE)USDT$/;
export const SHRINK_LIMIT = 0.7;   // a new universe with fewer than 70% of the previous members needs FORCE
const DIRECT = ['JUPUSDT', 'ZROUSDT', 'XMRUSDT', 'TIAUSDT'];   // pairs exchangeInfo has been seen to miss (as in the research feed)

// ════════════════ pure builder (no I/O; unit-tested against univ.js on the research data) ════════════════
// series: {t: Float64Array (UTC ms of each daily open), c, h, l, v (quote volume), first, n}
export function makeSeries(rows){
  rows = rows.filter(r => r.c > 0); const n = rows.length; if(n < 30) return null;
  const t = new Float64Array(n), c = new Float64Array(n), h = new Float64Array(n), l = new Float64Array(n), v = new Float64Array(n), wd = new Uint8Array(n);
  for(let i=0;i<n;i++){ const r = rows[i]; t[i] = r.t; c[i] = r.c; h[i] = r.h; l[i] = r.l; v[i] = r.qv; wd[i] = new Date(r.t).getUTCDay(); }
  return {n, t, c, h, l, v, wd};
}
function lastBefore(s, tq){ let lo = 0, hi = s.n - 1, ans = -1; while(lo <= hi){ const m = (lo+hi) >> 1; if(s.t[m] < tq){ ans = m; lo = m+1; } else hi = m-1; } return ans; }
const median = a => { if(!a.length) return NaN; const x = Float64Array.from(a).sort(); const m = x.length >> 1; return x.length % 2 ? x[m] : (x[m-1]+x[m])/2; };
const mean = a => a.length ? a.reduce((p,q)=>p+q,0)/a.length : NaN;
function logrets(s, i, n, lo){ const out = []; for(let k=Math.max((lo||0)+1, i-n+1); k<=i; k++) if(s.c[k] > 0 && s.c[k-1] > 0) out.push(Math.log(s.c[k]/s.c[k-1])); return out; }
const sdAnn = r => { if(r.length < 20) return NaN; const m = mean(r); return Math.sqrt(r.reduce((p,q)=>p+(q-m)**2,0)/(r.length-1)*365); };
function corr(a, b){ const n = Math.min(a.length, b.length); if(n < 30) return 0; const x = a.slice(-n), y = b.slice(-n); const mx = mean(x), my = mean(y); let sxy = 0, sxx = 0, syy = 0; for(let i=0;i<n;i++){ sxy += (x[i]-mx)*(y[i]-my); sxx += (x[i]-mx)**2; syy += (y[i]-my)**2; } return sxx > 0 && syy > 0 ? sxy/Math.sqrt(sxx*syy) : 0; }
function trackErr(a, b){ const n = Math.min(a.length, b.length); if(n < 30) return 9; const x = a.slice(-n), y = b.slice(-n); const d = x.map((v,i) => v - y[i]); return sdAnn(d); }

// metrics of one coin at reconstitution date q (only rows dated < q); null if it did not trade on q-1
// first row of the listing that row i belongs to: rows after a gap > gapDays start a new listing (L2)
export function listingStart(s, i, gapDays){
  if(!(gapDays < Infinity)) return 0;
  const key = 'gaps' + gapDays; if(!s[key]){ const g = []; for(let k=1;k<s.n;k++) if(s.t[k] - s.t[k-1] > gapDays*DAY) g.push(k); s[key] = g; }
  const g = s[key]; let lo = 0; for(const k of g){ if(k <= i) lo = k; else break; } return lo;
}
export function metricsAt(s, b, q, gapDays){
  if(!s) return null; const tq = Date.parse(q+'T00:00:00Z'); const i = lastBefore(s, tq);
  if(i < 0 || s.t[i] < tq - DAY - 1) return null;
  const lo = listingStart(s, i, gapDays);
  const age = Math.round((tq - s.t[lo])/DAY);
  const vs = (a, z) => { const o = []; for(let k=Math.max(lo, i-z+1); k<=i-a; k++) o.push(s.v[k]); return o; };
  const v30 = vs(0, 30), v90 = vs(0, 90), v180 = vs(0, 180);
  const r90 = logrets(s, i, 90, lo);
  const we = [], wk = []; for(let k=Math.max(lo, i-89); k<=i; k++) (s.wd[k] === 0 || s.wd[k] === 6 ? we : wk).push(s.v[k]);
  const awe = [], awk = []; for(let k=Math.max(lo+1, i-89); k<=i; k++) if(s.c[k] > 0 && s.c[k-1] > 0){ const a = Math.abs(Math.log(s.c[k]/s.c[k-1])); (s.wd[k] === 0 || s.wd[k] === 6 ? awe : awk).push(a); }
  return {b, age, n90: v90.length, close: s.c[i], med30: median(v30), med90: median(v90), mean30: mean(v30), mean90: mean(v90), med180: median(v180),
    vol90: sdAnn(r90), r90, weRatio: median(we)/median(wk), weRet: median(awe)/median(awk)};
}
export const isLeveraged = (b, listed) => { const m = b.match(/^(.+?)(UP|DOWN|BULL|BEAR)$/); return !!(m && listed.has(m[1])); };
export const isPegged = (M, cfg) => !(M.vol90 >= cfg.pegVol);
export const isTradFi = (M, cfg) => M.b !== 'BTC' && M.weRet < cfg.tradfiWeRet && (M.weRatio < cfg.tradfiWeVol || M.vol90 < cfg.tradfiVol);
export function quarterDates(from, to, cad){ const out = []; for(let y = +from.slice(0,4), m = +from.slice(5,7);;){ const q = y+'-'+String(m).padStart(2,'0')+'-01'; if(q > to) break; if(cad === 'M' || (m-1) % 3 === 0) out.push(q); m++; if(m > 12){ m = 1; y++; } } return out; }
export const volKeyOf = cfg => cfg.look === 30 ? (cfg.stat === 'mean' ? 'mean30' : 'med30') : (cfg.stat === 'mean' ? 'mean90' : 'med90');
export const nameOf = b => ALIAS[b] || b;
// HYPE: Hyperliquid spot until Binance has `minDays` daily closes before q; from then on Hyperliquid rows before Binance's first
// day + Binance rows (age keeps the true history, the liquidity window is all Binance)
export function hypeSeriesAt(hl, bin, q, minDays){
  if(!bin) return hl; const tq = Date.parse(q+'T00:00:00Z'); const nb = lastBefore(bin, tq) + 1;
  if(nb < minDays) return hl; if(!hl) return bin;
  const cut = bin.t[0], k = lastBefore(hl, cut) + 1, n = k + bin.n;
  const o = {n, t: new Float64Array(n), c: new Float64Array(n), h: new Float64Array(n), l: new Float64Array(n), v: new Float64Array(n), wd: new Uint8Array(n)};
  for(const f of ['t','c','h','l','v','wd']){ o[f].set(hl[f].subarray(0, k), 0); o[f].set(bin[f], k); }
  return o;
}

// One reconstitution. get(b) → series of candidate b at q (or null). cands: candidate names (leveraged already removed).
// incumbents: members of the previous reconstitution. Returns the tiers plus everything the dashboard panel shows.
export function buildAt(q, cands, get, incumbents, cfg){
  const M = {}, excluded = {}, all = {};
  for(const b of cands){ const x = metricsAt(get(b), b, q, cfg.relistGap); if(!x) continue; all[b] = x; if(x.n90 < cfg.minObs){ excluded[b] = 'only '+x.n90+' trading days in the last 90'; continue; }
    if(isPegged(x, cfg)){ excluded[b] = 'pegged (90-day volatility '+(isFinite(x.vol90) ? Math.round(x.vol90*100)+'%' : 'n/a')+' < '+Math.round(cfg.pegVol*100)+'%)'; continue; }
    if(isTradFi(x, cfg)){ excluded[b] = 'tokenised TradFi (weekend moves '+Math.round(x.weRet*100)+'% of weekday)'; continue; }
    M[b] = x; }
  const volKey = volKeyOf(cfg);
  let elig = Object.keys(M).filter(b => M[b].age >= cfg.minAge);
  for(const b of Object.keys(M)) if(M[b].age < cfg.minAge) excluded[b] = 'too young ('+M[b].age+' days < '+cfg.minAge+')';
  // duplicates (wrapped / staked / renamed copies) vs a more liquid coin
  elig.sort((a, b) => M[b][volKey] - M[a][volKey]);
  const depth = 4*cfg.N + 20, kept = [];
  for(const b of elig){ if(kept.length >= depth){ kept.push(b); continue; }
    const dup = kept.slice(0, depth).find(k => trackErr(M[b].r90, M[k].r90) < cfg.dupTE && corr(M[b].r90, M[k].r90) > cfg.dupCorr);
    if(dup){ excluded[b] = 'duplicate of '+nameOf(dup)+' (90-day correlation '+corr(M[b].r90, M[dup].r90).toFixed(3)+')'; continue; } kept.push(b); }
  elig = kept;
  let majors;
  if(cfg.majors === 'T3' || cfg.majors === 'T3P'){ const r180 = elig.slice().sort((a, b) => M[b].med180 - M[a].med180); majors = r180.slice(0, 3); if(!majors.includes('BTC')) majors = ['BTC'].concat(majors.slice(0, 2)); if(cfg.majors === 'T3P') majors = majors.concat(['PAXG']); }
  else majors = (Array.isArray(cfg.majors) ? cfg.majors : MAJ_SETS[cfg.majors]).slice();
  const cur = cfg.majors === 'cur';
  const majSet = new Set(majors.concat(cur ? [] : ['BTC','ETH']));
  const pool = elig.filter(b => !majSet.has(b) && !(cur && MAJ_SETS.cur.includes(b)));
  for(const b of elig) if(majSet.has(b) && !majors.includes(b)) excluded[b] = 'reserved major (BTC / ETH never enter Alts or High Beta)';
  const score = b => M[b][volKey];
  pool.sort((a, b) => score(b) - score(a));
  const rank = {}; pool.forEach((b, i) => rank[b] = i+1);
  let members = pool.slice(0, cfg.N);
  if(cfg.buf){ const lim = Math.floor(cfg.N*cfg.buf); for(const b of incumbents) if(rank[b] && rank[b] <= lim && !members.includes(b)) members.push(b); members.sort((a, b) => rank[a] - rank[b]); }
  const lim = cfg.buf ? Math.floor(cfg.N*cfg.buf) : cfg.N;
  for(const b of pool) if(!members.includes(b)) excluded[b] = 'liquidity rank #'+rank[b]+' (needs top '+cfg.N+(cfg.buf ? ', or top '+lim+' if already in' : '')+')';
  const alts = members.slice(0, cfg.alts), hb = members.slice(cfg.alts);
  return {q, majors, alts, hb, members, rank, M, all, excluded, volKey};
}

// Every reconstitution from cfg.from to `to` (inclusive), point-in-time, carrying the buffer's incumbents forward.
// series: {name: series}; hype: {hl, bin} (optional). listed: Set of every Binance USDT base (for the leveraged rule).
export function buildHistory(series, cfg, o){
  o = o || {}; const listed = o.listed || new Set(Object.keys(series)); const to = o.to;
  const cands = Object.keys(series).filter(b => !isLeveraged(b, listed) && b !== 'HYPE').concat(cfg.hype && o.hype ? ['HYPE'] : []);
  const hcache = {};
  const out = []; let inc = [];
  for(const q of quarterDates(o.from || cfg.from, to, cfg.cad)){
    const get = b => b === 'HYPE' ? (hcache[q] || (hcache[q] = hypeSeriesAt(o.hype.hl, o.hype.bin, q, cfg.hypeBinDays))) : series[b];
    const r = buildAt(q, cands, get, inc, cfg); inc = r.members.slice(); out.push(r);
  }
  return out;
}
// file shapes
const nm = a => a.map(nameOf);
export function historyRows(builds){
  const out = []; let prev = null;
  for(const r of builds){ const now = new Set(nm(r.majors.concat(r.members)));
    const entered = prev ? [...now].filter(a => !prev.has(a)) : [...now], exited = prev ? [...prev].filter(a => !now.has(a)) : [];
    out.push({q: r.q, majors: nm(r.majors), alts: nm(r.alts), highBeta: nm(r.hb), entered, exited}); prev = now; }
  return out;
}
export function nextQuarter(q, cad){ let y = +q.slice(0,4), m = +q.slice(5,7) + (cad === 'M' ? 1 : 3); if(m > 12){ m -= 12; y++; } return y+'-'+String(m).padStart(2,'0')+'-01'; }
export function currentFile(builds, hist, cfg, extra){
  const r = builds[builds.length-1], h = hist[hist.length-1]; extra = extra || {};
  const ranks = {}, metrics = {}, majorsRank = {};
  const fin = x => isFinite(x) ? +(+x).toPrecision(6) : null;
  for(const b of r.members) ranks[nameOf(b)] = r.rank[b];
  const r180 = Object.keys(r.M).filter(b => r.M[b].age >= cfg.minAge).sort((a, b) => r.M[b].med180 - r.M[a].med180); r180.forEach((b, i) => { if(r.majors.includes(b)) majorsRank[nameOf(b)] = i+1; });
  for(const b of r.majors.concat(r.members)){ const x = r.all[b]; metrics[nameOf(b)] = x ? {med90: fin(x.med90), mean90: fin(x.mean90), med180: fin(x.med180), age: x.age, vol90: fin(x.vol90)} : null; }
  // exclusions with reasons for the 60 most traded candidates (by the ranking statistic) that are not members
  const top = Object.keys(r.all).concat(Object.keys(extra.leveraged || {})).map(b => [b, (r.all[b] || extra.leveraged[b])[r.volKey]]).filter(x => isFinite(x[1])).sort((a, b) => b[1] - a[1]).slice(0, 60);
  const memb = new Set(r.majors.concat(r.members)), excluded = {};
  for(const [b] of top) if(!memb.has(b)) excluded[nameOf(b)] = extra.leveraged && extra.leveraged[b] ? 'leveraged token' : (r.excluded[b] || 'not ranked');
  const symbols = {}; for(const b of r.majors.concat(r.members)){ const n = nameOf(b); symbols[n] = b === 'HYPE' ? (extra.hypeSrc || 'hyperliquid:@107') : (SYMBOL_OF[n] || b+'USDT'); }
  return {v: 1, asof: r.q, nextReconstitution: nextQuarter(r.q, cfg.cad), dataThrough: extra.dataThrough || null, config: cfg,
    majors: h.majors, alts: h.alts, highBeta: h.highBeta, ranks, majorsRank, metrics, entered: h.entered, exited: h.exited, excluded, symbols, alias: {ZROL: 'ZRO'},
    rule: 'Top '+cfg.N+' Binance USDT coins by '+cfg.look+'-day '+cfg.stat+' quote volume (age >= '+cfg.minAge+' d, incumbents kept to #'+Math.floor(cfg.N*(cfg.buf||1))+'), ranks 1-'+cfg.alts+' Alts, rest High Beta; Majors '+cfg.majors+'; delisted coins included; leveraged / pegged / tokenised / duplicate coins excluded'};
}
export const memberCount = u => new Set([].concat(u.majors || [], u.alts || [], u.highBeta || [])).size;

// ════════════════ I/O (GitHub Actions) ════════════════
const UA = {'User-Agent': 'Mozilla/5.0 (rsps universe job)'};
const sleep = ms => new Promise(r => setTimeout(r, ms));
export const WAIT = {rateLimit: 60000, retry: 3000, pace: 100};   // ms; tests shorten them
export async function getJSON(url, tries = 4, init){
  let err;
  for(let k = 0; k < tries; k++){
    try{ const r = await fetch(url, Object.assign({headers: UA, signal: AbortSignal.timeout(60000)}, init || {}));
      if(r.status === 429 || r.status === 418){ err = new Error('HTTP ' + r.status + ' (rate limited)'); await sleep(WAIT.rateLimit); continue; }   // L1: a run that ends rate-limited reports why
      if(r.status === 400){ const j = await r.json().catch(() => ({})); const e = new Error('HTTP 400 ' + (j.msg || '')); e.fatal = true; throw e; }
      if(!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    }catch(e){ err = e; if(e.fatal) throw e; await sleep(WAIT.retry * (k + 1)); }
  }
  throw err;
}
const num = x => { const v = +x; return Number.isFinite(v) ? +v.toPrecision(8) : 0; };   // same rounding as the research data feed
async function binanceRows(sym, start, todayStart){
  const rows = []; let t = start;
  for(let guard = 0; guard < 20; guard++){
    const k = await getJSON(`https://data-api.binance.vision/api/v3/klines?symbol=${sym}&interval=1d&startTime=${t}&limit=1000`);
    if(!Array.isArray(k) || !k.length) break;
    for(const b of k) if(b[0] < todayStart) rows.push({t: b[0], h: num(b[2]), l: num(b[3]), c: num(b[4]), qv: num(b[7])});
    const last = k[k.length - 1][0]; if(k.length < 1000 || last >= todayStart) break; t = last + DAY; await sleep(100);
  }
  return rows;
}
async function hyperliquidRows(coin, start, todayStart){
  const L = await getJSON('https://api.hyperliquid.xyz/info', 4, {method: 'POST', headers: Object.assign({'Content-Type': 'application/json'}, UA), body: JSON.stringify({type: 'candleSnapshot', req: {coin, interval: '1d', startTime: start, endTime: todayStart - 1}})});
  return (L || []).filter(c => c.t < todayStart).map(c => ({t: c.t, h: num(c.h), l: num(c.l), c: num(c.c), qv: num(+c.v * +c.c)}));
}
const day = ms => new Date(ms).toISOString().slice(0, 10);
const stripGen = o => { const x = Object.assign({}, o); delete x.generated; return JSON.stringify(x); };
export function configHash(cfg){ const s = JSON.stringify(cfg); let h = 0x811c9dc5; for(let i=0;i<s.length;i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); }

export async function main(){
  const ROOT = process.env.OUT_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const FU = path.join(ROOT, 'universe.json'), FH = path.join(ROOT, 'universe_history.json');
  const now = Date.now(), todayStart = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate());
  const qNow = quarterDates('2000-01-01', day(todayStart), CONFIG.cad).pop();   // the reconstitution in force today
  let prev = null; try{ prev = JSON.parse(fs.readFileSync(FU, 'utf8')); }catch(e){}
  const hash = configHash(CONFIG);
  if(prev && prev.asof === qNow && prev.configHash === hash && fs.existsSync(FH) && !process.env.FORCE){ console.log('universe for', qNow, 'already built with this config — nothing to do (set FORCE=1 to rebuild)'); return 0; }
  const START = Date.parse('2017-08-01T00:00:00Z');
  console.log('building universe for', qNow, 'config', hash);
  const info = await getJSON('https://data-api.binance.vision/api/v3/exchangeInfo?permissions=SPOT');
  const usdt = info.symbols.filter(s => s.quoteAsset === 'USDT' && /^[A-Z0-9]+USDT$/.test(s.symbol));
  const syms = new Set(usdt.map(s => s.symbol)), status = {}; for(const s of usdt) status[s.symbol] = s.status;
  const listed = new Set([...syms].map(s => s.slice(0, -4)));
  // leveraged tokens are never candidates: not downloaded, not counted (M1a)
  const want = [...syms].filter(s => !STABLE_PAIR.test(s) && !isLeveraged(s.slice(0, -4), listed)); for(const s of DIRECT) if(!syms.has(s)) want.push(s);
  console.log('Binance USDT pairs', syms.size, '→ candidates', want.length);
  // M1a: coins that matter must all download — every TRADING pair and every coin that was ever a member of the published
  // history; only other delisted (BREAK) pairs get a small tolerance
  let prevHist = null; try{ prevHist = JSON.parse(fs.readFileSync(FH, 'utf8')); }catch(e){}
  const everMember = new Set(); for(const x of (prevHist && prevHist.quarters) || []) for(const a of [].concat(x.majors || [], x.alts || [], x.highBeta || [])) everMember.add((SYMBOL_OF[a] || a + 'USDT'));
  const series = {}, failures = [], critical = []; let i = 0;
  await Promise.all(Array.from({length: 4}, async () => { while(i < want.length){ const s = want[i++];
    try{ const rows = await binanceRows(s, START, todayStart); const ser = makeSeries(rows); if(ser) series[s.slice(0, -4)] = ser; }
    catch(e){ if(!(e.fatal && DIRECT.includes(s))){ failures.push(s + ': ' + e.message); if(status[s] === 'TRADING' || everMember.has(s)) critical.push(s); } }
    await sleep(WAIT.pace); } }));
  console.log('series', Object.keys(series).length, 'failures', failures.length, '(critical', critical.length + ')');
  if(failures.length) console.log(failures.slice(0, 20).join('\n'));
  if(!series.BTC || !series.ETH) throw new Error('BTC / ETH history missing');
  if(critical.length) throw new Error('download failed for ' + critical.length + ' trading / former-member pair(s): ' + critical.slice(0, 10).join(', '));
  if(failures.length > 0.03 * want.length) throw new Error('too many download failures (' + failures.length + ' of ' + want.length + ')');
  const btcLast = day(series.BTC.t[series.BTC.n - 1]); const qPrev = day(Date.parse(qNow + 'T00:00:00Z') - DAY);
  if(btcLast < qPrev) throw new Error('BTC data ends ' + btcLast + ', before ' + qPrev);
  let hype = null;
  if(CONFIG.hype){ try{ const hl = makeSeries(await hyperliquidRows('@107', START, todayStart)); hype = {hl, bin: series.HYPE || null}; }catch(e){ console.log('Hyperliquid HYPE failed:', e.message); if(!series.HYPE) throw new Error('HYPE: neither Hyperliquid nor Binance history'); hype = {hl: null, bin: series.HYPE}; } }
  const builds = buildHistory(series, CONFIG, {listed, to: qNow, hype});
  const hist = historyRows(builds);
  const hypeBin = hype && hype.bin && hypeSeriesAt(hype.hl, hype.bin, qNow, CONFIG.hypeBinDays) !== hype.hl;
  const uni = currentFile(builds, hist, CONFIG, {dataThrough: qPrev, hypeSrc: hypeBin ? 'HYPEUSDT' : 'hyperliquid:@107'});
  // L5: every CONFIG change is logged with its date (the dashboard shows "settings changed on <date>")
  const configLog = (prev && Array.isArray(prev.configLog)) ? prev.configLog.slice() : [];
  if(!configLog.length || configLog[configLog.length - 1].configHash !== hash) configLog.push({date: day(todayStart), configHash: hash, previous: configLog.length ? configLog[configLog.length - 1].configHash : (prev && prev.configHash) || null, config: CONFIG});
  uni.configLog = configLog;
  uni.configHash = hash; uni.candidates = want.length; uni.series = Object.keys(series).length + (hype && hype.hl ? 1 : 0); uni.failures = failures.length;
  const FORCE = !!process.env.FORCE, seeded = !!(prev && prev.seed);   // the committed seed (research snapshot) may be replaced once without FORCE
  const n = memberCount(uni);
  if(n < CONFIG.minMembers) throw new Error('only ' + n + ' members (< ' + CONFIG.minMembers + ') — previous universe kept');
  // M1c: a big shrink against the previous published universe (any quarter) needs FORCE
  if(prev && !FORCE && n < Math.floor(SHRINK_LIMIT * memberCount(prev))) throw new Error('universe shrank from ' + memberCount(prev) + ' to ' + n + ' members (limit ' + Math.round(SHRINK_LIMIT*100) + '%) — previous universe kept; set FORCE=1 if this is real');
  const setOf = u => JSON.stringify([u.majors, u.alts, u.highBeta].map(a => (a || []).slice().sort()));
  // M1b: history is append-only — published past quarters are kept; a recomputed past quarter that differs fails unless forced
  let quarters = hist;
  if(prevHist && Array.isArray(prevHist.quarters) && !seeded){
    const byQ = {}; for(const x of hist) byQ[x.q] = x;
    const diff = prevHist.quarters.filter(x => x.q < uni.asof && (!byQ[x.q] || setOf(x) !== setOf(byQ[x.q]))).map(x => x.q);
    if(diff.length && !FORCE) throw new Error('recomputed past quarter(s) differ from the published history: ' + diff.slice(0, 8).join(', ') + ' — history kept; set FORCE=1 to rewrite it');
    if(!FORCE){ const pub = {}; for(const x of prevHist.quarters) if(x.q < uni.asof) pub[x.q] = x; quarters = hist.map(x => pub[x.q] || x); }
  }
  // M1c: the current quarter, once published, does not change membership on a rebuild unless forced
  if(prev && prev.asof === uni.asof && !FORCE && !seeded && setOf(prev) !== setOf(uni)) throw new Error('rebuilt ' + uni.asof + ' has a different membership than the published one — previous universe kept; set FORCE=1 to replace it');
  const histFile = {v: 1, config: CONFIG, configHash: hash, built: qNow, quarters};
  uni.generated = new Date(now).toISOString();
  const writeIf = (f, obj) => { let old = null; try{ old = JSON.parse(fs.readFileSync(f, 'utf8')); }catch(e){}
    if(old && stripGen(old) === stripGen(obj)) return false;   // unchanged apart from the timestamp: keep the file (no commit)
    const tmp = f + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(obj, null, 1) + '\n'); fs.renameSync(tmp, f); return true; };
  const w1 = writeIf(FH, histFile), w2 = writeIf(FU, uni);
  console.log('quarter', uni.asof, 'majors', uni.majors.join(','), '| alts', uni.alts.join(','), '| high beta', uni.highBeta.join(','));
  console.log('entered', uni.entered.join(',') || '—', '| exited', uni.exited.join(',') || '—', '| wrote', w2 ? 'universe.json' : '', w1 ? 'universe_history.json' : '', !w1 && !w2 ? 'nothing (unchanged)' : '');
  return 0;
}
if(process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])){
  main().then(c => process.exit(c || 0)).catch(e => { console.error('UNIVERSE JOB FAILED:', e.message); process.exit(1); });
}
