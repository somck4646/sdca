// Port equivalence: scripts/universe.mjs's pure builder, run on the research data (/home/claude/data), reproduces the
// research harness wf-universe/univ.js build() quarter by quarter — for the CONFIG spec and for a few other settings
// (so changing CONFIG later keeps the tested rules). Skips (exit 0) when the research data / harness are not on this machine.
import fs from 'node:fs'; import zlib from 'node:zlib'; import path from 'node:path'; import {createRequire} from 'node:module';
import * as U from '../../scripts/universe.mjs';
const require = createRequire(import.meta.url);
const DATA = '/home/claude/data', UNIV = '/home/claude/wf-universe/univ.js';
if(!fs.existsSync(DATA + '/manifest.json') || !fs.existsSync(UNIV)){ console.log('SKIPPED port equivalence: research data / harness not on this machine'); process.exit(0); }
let pass = 0, fail = 0; const ok = (c, m) => { if(c){ pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
function rows(f){ if(!fs.existsSync(f)) return null; const L = zlib.gunzipSync(fs.readFileSync(f)).toString('utf8').trim().split('\n'); L.shift();
  return L.map(l => { const [d,, h, lo, c, qv] = l.split(','); return {t: Date.parse(d + 'T00:00:00Z'), h: +h, l: +lo, c: +c, qv: +qv}; }); }
const man = JSON.parse(fs.readFileSync(DATA + '/manifest.json', 'utf8')).binance;
const bases = Object.keys(man).filter(s => /^[A-Z0-9]+USDT$/.test(s)).map(s => s.slice(0, -4));
const series = {}; for(const b of bases){ const r = rows(path.join(DATA, 'binance_1d', b + 'USDT.csv.gz')); const s = r && U.makeSeries(r); if(s) series[b] = s; }
const hl = U.makeSeries(rows(path.join(DATA, 'hyperliquid_1d', 'SPOT_HYPE.csv.gz')));
const listed = new Set(bases);
const univ = require(UNIV);
// the task's spec
const SPEC = {cad:'Q', N:21, look:90, stat:'median', minAge:90, buf:1.5, majors:'T3P', alts:7, pegVol:0.12, dupCorr:0.98, dupTE:0.15};
for(const k in SPEC) ok(JSON.stringify(U.CONFIG[k]) === JSON.stringify(SPEC[k]), 'CONFIG.' + k + ' = ' + JSON.stringify(SPEC[k]));
function compare(label, cfg, ref){
  const b = U.buildHistory(series, cfg, {listed, to: ref.to, from: ref.from, hype: {hl, bin: series.HYPE}});
  const R = univ.build(Object.assign({}, ref.spec, {from: ref.from, to: ref.to}));
  ok(b.length === R.length && b.length > 0, label + ': same number of reconstitutions (' + b.length + ' vs ' + R.length + ')');
  let diff = 0, first = null;
  for(let i = 0; i < Math.min(b.length, R.length); i++){
    const x = b[i], y = R[i]; const xa = x.alts.map(U.nameOf), xh = x.hb.map(U.nameOf), xm = x.majors.map(U.nameOf);
    const same = x.q === y.q && xa.join() === y.alts.join() && xh.join() === y.hb.join() && (y.majors === null || xm.join() === y.majors.join());
    if(!same){ diff++; if(!first) first = {q: x.q, port: [xm, xa, xh], univ: [y.majors, y.alts, y.hb]}; }
  }
  ok(diff === 0, label + ': every reconstitution identical (Majors, Alts, High Beta, in order)' + (first ? ' — first difference ' + JSON.stringify(first) : ''));
  return b;
}
// univ.js has no relisting rule: compare with relistGap = Infinity (the only intentional difference, tested below)
const NOGAP = Object.assign({}, U.CONFIG, {relistGap: Infinity});
const b0 = compare('CONFIG spec (relistGap ∞) 2018-01 → 2026-12', NOGAP, {from: '2018-01-01', to: '2026-12-01', spec: {cad:'Q', N:21, look:90, stat:'median', minAge:90, buf:1.5, majors:'T3P'}});
compare('mean, age 180, no buffer, Majors BTC/ETH/SOL/PAXG', Object.assign({}, NOGAP, {stat:'mean', minAge:180, buf:0, majors:'cur'}), {from: '2021-01-01', to: '2026-12-01', spec: {cad:'Q', N:21, look:90, stat:'mean', minAge:180, buf:0, majors:'cur'}});
compare('monthly, 30-day median, N 15, Majors T3', Object.assign({}, NOGAP, {cad:'M', look:30, N:15, alts:5, majors:'T3'}), {from: '2024-01-01', to: '2026-12-01', spec: {cad:'M', N:15, look:30, stat:'median', minAge:90, buf:1.5, majors:'T3'}});
// L2 relisting rule (CONFIG.relistGap = 7): a gap > 7 days in a ticker's data starts a new listing. Every quarter that
// differs from univ.js must involve a coin whose data has such a gap before that quarter; LUNA (Terra) is the known case.
const bG = U.buildHistory(series, U.CONFIG, {listed, to: '2026-12-01', from: '2018-01-01', hype: {hl, bin: series.HYPE}});
const gapBefore = (b, q) => { const s = series[b]; if(!s) return false; const tq = Date.parse(q + 'T00:00:00Z'); for(let k = 1; k < s.n && s.t[k] < tq; k++) if(s.t[k] - s.t[k-1] > 7*864e5) return true; return false; };
let nd = 0, unexplained = [];
for(let i = 0; i < bG.length; i++){ const x = bG[i], y = b0[i]; const A = new Set(x.majors.concat(x.members)), B = new Set(y.majors.concat(y.members));
  const sym = [...A].filter(a => !B.has(a)).concat([...B].filter(a => !A.has(a)));
  if(!sym.length && x.alts.join() === y.alts.join()) continue; nd++; console.log('    differs', x.q, 'symdiff', sym.join(','));
  // a differing quarter is explained if a relisted coin is in the symmetric difference, or (buffer / ranking knock-on)
  // a relisted coin appears in either list of this or the previous quarter
  const near = new Set([...A, ...B, ...(bG[i-1] ? bG[i-1].members : []), ...(b0[i-1] ? b0[i-1].members : [])]);
  if(![...near].some(a => gapBefore(a, x.q)) && !sym.some(a => gapBefore(a, x.q))) unexplained.push(x.q); }
ok(unexplained.length === 0, 'relisting rule: ' + nd + ' quarter(s) differ from univ.js, all involve a coin with a > 7-day data gap' + (unexplained.length ? ' — unexplained: ' + unexplained.join(',') : ''));
const lunaQ = '2022-07-01', iL = bG.findIndex(x => x.q === lunaQ), mL = U.metricsAt(series.LUNA, 'LUNA', lunaQ, 7), mL0 = U.metricsAt(series.LUNA, 'LUNA', lunaQ, Infinity);
ok(mL && mL0 && mL.age < 60 && mL0.age > 600, 'LUNA at ' + lunaQ + ': age ' + (mL && mL.age) + ' d after the May-2022 relaunch (univ.js would see ' + (mL0 && mL0.age) + ' d)');
ok(iL >= 0 && !bG[iL].members.includes('LUNA'), 'relaunched LUNA is not a member at ' + lunaQ + ' (too young)');
// file shapes
const hist = U.historyRows(bG), cur = U.currentFile(bG, hist, U.CONFIG, {dataThrough: '2026-11-30'});
ok(hist[0].q === '2018-01-01' && hist[hist.length-1].q === '2026-10-01', 'history covers every quarter 2018-01 → 2026-10 (' + hist.length + ')');
ok(cur.asof === '2026-10-01' && cur.nextReconstitution === '2027-01-01', 'current file: asof ' + cur.asof + ', next ' + cur.nextReconstitution);
ok(U.memberCount(cur) >= 15 && cur.alts.length === 7, 'current universe has ' + U.memberCount(cur) + ' members, 7 Alts');
ok(cur.majors[0] === 'BTC' && cur.majors.includes('PAXG'), 'Majors ' + cur.majors.join(','));
ok(Object.keys(cur.excluded).length > 0 && Object.values(cur.excluded).every(x => typeof x === 'string' && x.length), 'exclusions carry reasons (' + Object.keys(cur.excluded).length + ')');
ok(Object.keys(cur.metrics).every(a => cur.metrics[a] && cur.metrics[a].age > 0), 'metrics per member');
ok(!JSON.stringify(Object.assign({}, cur, {alias: null})).includes('"ZRO"') && cur.alias.ZROL === 'ZRO' && !hist.some(h => h.alts.concat(h.highBeta).includes('ZRO')), 'LayerZero always named ZROL (alias), never ZRO');
const ent = hist.map(h => h.entered.length).reduce((a, b) => a + b, 0); ok(ent > 0 && hist.slice(1).every((h, i) => h.entered.every(a => !new Set(hist[i].majors.concat(hist[i].alts, hist[i].highBeta)).has(a))), 'entered = new vs the previous quarter');
console.log((fail ? 'FAILED' : 'PASSED') + ' port equivalence: ' + pass + ' ok, ' + fail + ' fail'); if(fail) process.exitCode = 1;
