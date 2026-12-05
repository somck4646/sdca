// Round-2 issue 8: live (an owner who follows Today / Your Rebalance every day and presses "Mark rebalance done") must
// hold exactly what btRun holds, day by day, through risk-off → band → hand-over floor → risk-on → flip back,
// including scheduled rebalances, early resizes and residual trend trades. Extends the reviewer's eqgate.js (last day only).
const F = require('./lib/fixture.js'), A = require('./lib/assert.js');
const SCEN0 = [
  ['risk-off → band → floor → risk-on → flip back', 45, j => j < 8 ? -0.3 : j < 13 ? 0.05 : j < 18 ? 0.2 : j < 26 ? 0.45 : j < 34 ? 0.9 : j < 38 ? 0.3 : -0.2],
  ['long risk-off + band (real trend model)', 70, j => j < 55 ? -0.3 : 0.06],
  ['risk-off with forced trend flips every few days', 40, j => j < 30 ? -0.3 : 0.05, true]];
const SCEN = process.env.ONLY ? SCEN0.filter((x, i) => String(i) === process.env.ONLY) : SCEN0;
const allModes = new Set();
// Every sequence runs at all 3 alignments of the 3-day UTC rebalance calendar (end date shifted by 0/1/2 days), so the
// result no longer depends on the day the test is run (round 3).
(async () => { for(const [name, K, path, forced] of SCEN) for(const shift of (process.env.SHIFT ? [+process.env.SHIFT] : [0, 1, 2])) await scen(name + ' [calendar shift ' + shift + ']', K, path, forced, shift);
  A.ok(allModes.has('trend') && allModes.has('resize') && allModes.has('flip'), 'sequences exercised flip, scheduled, early resize and residual trend trades: ' + [...allModes].join(', '));
  A.done('test_eqgate_multiday');
})().catch(e => { console.error(e); process.exit(1); });
async function scen(name, K, path, forced, shift){
  shift = shift || 0;
  const f = F.build({mtpi: i => { const j = i - shift; return j < 1 ? path(K - 1) : j <= K ? path(K - j) : Math.sin(i/40)*0.8; }}); await f.R.run();
  const {T, g} = f, CFG = T.get('CFG');
  const ALL = T.get('PRICES'), dates = ALL.BTC.map(d => d.date).slice(0, ALL.BTC.length - shift), lastIdx = dates.length - 1, i0 = lastIdx - K + 1;
  const FULL = {}; for(const a in ALL){ const arr = ALL[a].filter(x => x.date <= dates[lastIdx]); if(arr.length){ FULL[a] = arr; FULL[a].listing = ALL[a].listing; } }
  const rows = f.rows.filter(r => r.date <= dates[lastIdx]);
  console.log('  ' + name + ': ends ' + dates[lastIdx] + ' (dayNum % ' + CFG.rebalDays + ' = ' + (T.get('dayNum')(dates[lastIdx]) % CFG.rebalDays) + ')');
  T.run("hldBlockers = () => Object.assign([], {coins: []}); confirm = () => true;");
  g.confirm = () => true;
  const allRows = rows.slice();
  const setDay = k => {   // the page as it would look after the close of dates[k]
    const d = dates[k], P = {};
    for(const a in FULL){ const arr = FULL[a].filter(x => x.date <= d); if(arr.length){ P[a] = arr; P[a].listing = FULL[a].listing; } }
    g.STATE.mtpiSignals = allRows.filter(r => r.date <= d);
    g.__PX = P; T.run('PRICES = globalThis.__PX; RLOG_MUTE = true; LAST_RES = compute(PRICES); RLOG_MUTE = false;');
  };
  const pos = {}; let cash = 1e6;
  const px = (a, k) => { const arr = FULL[a]; const x = arr.filter(r => r.date <= dates[k]); return x.length ? x[x.length-1].close : null; };
  const writeBook = k => { const ps = Object.entries(pos).filter(([, q]) => q > 0).map(([a, q], i) => "{id:'p" + i + "', asset:'" + (a === 'ZROL' ? 'ZRO' : a) + "', qty:" + q + "}");
    T.run("HLD.s = Object.assign(hldDefault(), HLD.s || {}, {positions: [" + ps.join(',') + "], cashUSD: " + cash + ", countAud: false});"); };
  T.get('hldLoad()');
  // forced trend: deterministic per-coin up/down pattern that flips every 3–6 days (same states for live and btRun)
  const fst = (a, k) => { k += shift; let h = 0; for(const c of a) h = (h*31 + c.charCodeAt(0)) >>> 0; const per = 3 + (h % 4); return Math.floor((k + h % 7) / per) % 2 ? 1 : -1; };
  if(forced){ g.__fst = fst; g.__dates = dates; T.run("holdTrend = (a, back) => { const arr = PRICES[a]; if(!arr) return null; const d = arr[arr.length-1-(back||0)].date; return {state: globalThis.__fst(a, globalThis.__dates.indexOf(d)), avg: 0}; }"); }
  const liveW = [], modes = [];
  for(let k = i0; k <= lastIdx; k++){
    setDay(k); writeBook(k);
    const book = T.get('hldBook()'), tg = T.get('hldTargets()');
    let td = k === i0 ? {mode: 'full'} : T.get('hldToday')(book, tg); modes.push(dates[k].slice(5) + ':' + td.mode);
    if(process.env.DBG === dates[k] && forced) console.log('DBG', dates[k], td.mode, JSON.stringify(tg.t), 'AAVE fst', fst('AAVE', k), fst('AAVE', k-1), 'alloc', JSON.stringify(T.get('LAST_RES').rows.filter(r => r.alloc > 1e-6).map(r => [r.asset, +r.alloc.toFixed(3)])), 'g', JSON.stringify({sl: tg.g.sleeve, res: tg.g.residual, held: tg.g.held}), 'lr', JSON.stringify(T.get('hldLoad()').lastReb && T.get('hldLoad()').lastReb.roBase));
    // weights held now (before trading) — compare with btRun's W for this day
    const w = {}; for(const a in book.byAsset){ const v = book.byAsset[a].usd / book.total; if(v > 1e-4) w[a] = v; } liveW.push(w);
    if(['full','flip','resize','trend'].includes(td.mode)){
      const plan = T.get('hldPlanRows')(book, tg, td.mode === 'resize' ? 'resize' : td.mode === 'trend' ? 'trend' : 'full', td);
      const tot = book.total; let inv = 0;
      for(const a in pos) delete pos[a];
      for(const r of plan.rows){ if(r.t > 1e-9){ pos[r.a] = r.t * tot / px(r.a, k); inv += r.t; } }
      cash = tot * (1 - inv); writeBook(k);
      T.get('hldMarkRebalanced')();
    }
  }
  // btRun over the same window, no costs, signal-close execution
  setDay(lastIdx);
  const prep = T.get('btPrepare')(FULL, allRows), pc = T.get('btPrecompute')(prep);
  const caps = {majors: CFG.capMajors, alts: CFG.capAlts, hb: CFG.capHB};
  let ro; if(forced){ const st = {}; for(const a in prep.px){ const arr = new Int8Array(prep.axis.length); prep.axis.forEach((d, t) => { const k = dates.indexOf(d); arr[t] = k >= 0 ? fst(a, k) : 0; }); st[a] = arr; } ro = {state: st, frac: CFG.roTrendFrac || 0.25}; }
  const r = T.get('btRun')(prep, pc, Object.assign({startDate: dates[i0], capital: 1e6, feeRate: 0, rebalanceEvery: CFG.rebalDays, caps, trackW: true}, T.get('btRealism')(), {costOf: null, slip: 0, lag: 0, cashYield: 0}, forced ? {riskOffTrend: ro} : {}));
  let worst = 0, worstDay = null; const bad = [];
  for(let j = 1; j < liveW.length; j++){
    const L = liveW[j], B = r.W[j] || {}; const keys = [...new Set([...Object.keys(L), ...Object.keys(B)])];
    const mx = Math.max(0, ...keys.map(a => Math.abs((L[a]||0) - (B[a]||0))));
    if(mx > worst){ worst = mx; worstDay = dates[i0 + j]; }
    if(mx > 1e-3) bad.push(dates[i0 + j].slice(5) + ' ' + mx.toFixed(4) + ' live ' + JSON.stringify(Object.fromEntries(Object.entries(L).map(([a, v]) => [a, +v.toFixed(4)]))) + ' bt ' + JSON.stringify(Object.fromEntries(Object.entries(B).map(([a, v]) => [a, +v.toFixed(4)]))));
  }
  if(!forced){ const RO = T.get('btRODefault')(prep), t = prep.axis.length - 1; const diff = Object.keys(RO.state).filter(a => FULL[a] && T.get('holdTrend')(a, 0) && (T.get('holdTrend')(a, 0).state > 0) !== (RO.state[a][t] > 0));
    A.ok(diff.length === 0, name + ': live trend state (holdTrend) == btRun residual trend state for every coin' + (diff.length ? ' — differs: ' + diff.join(',') : '')); }
  console.log('   live modes:', modes.join(' ').slice(0, 400));
  console.log('   worst |live − btRun| weight', worst.toExponential(2), 'on', worstDay);
  for(const b of bad.slice(0, 6)) console.log('   DIFF', b);
  for(const m of modes) allModes.add(m.split(':')[1]);
  A.ok(worst < 1e-3, name + ': live holdings == btRun holdings on every day of the ' + K + '-day sequence (worst ' + worst.toExponential(2) + ')');
}
