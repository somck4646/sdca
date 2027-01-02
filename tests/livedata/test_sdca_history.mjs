// scripts/sdca-history.mjs
//  (1) exact live maths: the real scripts/update.mjs is run (network stubbed) on synthetic checkonchain pages cut at
//      each of 15 consecutive closes; its per-indicator scores and 'bottom' equal sdca_history's scores and score9
//      on those days (pl/ism expanding percentile with ties, one trace in Plotly bdata form, staggered starts)
//  (2) the job path: sdca_data.json asof = cutoff, history.jsonl merged as `live`, idempotent rerun, a not-yet-final
//      trace day is patched from the live feed, fail-safes (short trace, Binance down) keep the file and fail
//  (3) the committed seed: contract shape, continuous dates, score9 null unless all 9, px null before listing,
//      live block = history.jsonl
//  (4) with the research data present: seed scores vs history.jsonl (last 15 days, restatement report) and pit
//      score9 = /home/claude/wf-sdca/score.js output; parser copies identical to update.mjs
import fs from 'node:fs'; import path from 'node:path'; import cp from 'node:child_process';
import {ROOT, ok, done, addDays, tmpdir} from './lib.mjs';
const H = await import(path.join(ROOT, 'scripts/sdca-history.mjs')); H.WAIT.retry = 1;
const IDS = H.IDS;
// ── synthetic world ──
let s = 7; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const END = '2026-12-03', N = 1100, d0 = addDays(END, -(N - 1));
const NAMES = Object.fromEntries(H.IND.map(r => [r[0], r[2]]));
const START = {mri: 0, rp: 120, sth: 10, d200: 30, w200: 400, pl: 0, ism: 0, plq: 0, tmm: 120};
const FX = {cutoff: END, ind: {}, price: {}, px: {BTCUSDT: {}, ETHUSDT: {}, SOLUSDT: {}}};
let p = 300; for (let i = 0; i < N; i++) { const d = addDays(d0, i); p *= Math.exp(0.03 * (rnd() - 0.5)); FX.price[d] = +p.toFixed(2);
  if (i >= 200) FX.px.BTCUSDT[d] = +(p * (1 + 0.001 * (rnd() - 0.5))).toFixed(2); if (i >= 500) FX.px.ETHUSDT[d] = +(p / 20).toFixed(2); if (i >= 900) FX.px.SOLUSDT[d] = +(p / 300).toFixed(3); }
for (const id of IDS) { const st = START[id], d = [], v = []; let x = 50;
  for (let i = st; i < N; i++) { x = Math.min(100, Math.max(0, x + 6 * (rnd() - 0.5))); d.push(addDays(d0, i));
    v.push(id === 'pl' ? +(x / 20).toFixed(1) : id === 'ism' ? 17 + x * 0.4 : +x.toFixed(1)); }   // pl rounded to 0.1 → many ties
  FX.ind[id] = {name: NAMES[id], d, v, bdata: id === 'ism'}; }
const W = tmpdir('sdcah-'); const FIX = path.join(W, 'fixture.json');
const stub = path.join(path.dirname(new URL(import.meta.url).pathname), '_sdca_stub.mjs');
const UPD = path.join(ROOT, 'scripts/update.mjs');
// (1) run update.mjs at 15 consecutive closes
const cut = Array.from({length: 15}, (_, k) => addDays(END, k - 14)), runs = [];
for (const c of cut) {
  const dir = fs.mkdtempSync(path.join(W, 'u-')); fs.writeFileSync(FIX, JSON.stringify({...FX, cutoff: c}));
  const r = cp.spawnSync(process.execPath, ['--import', stub, UPD], {cwd: dir, env: {...process.env, SDCA_FIXTURE: FIX, FORCE: ''}, encoding: 'utf8'});
  const feed = fs.existsSync(path.join(dir, 'sdca_data.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'sdca_data.json'), 'utf8')).data : null;
  const line = fs.existsSync(path.join(dir, 'history.jsonl')) ? JSON.parse(fs.readFileSync(path.join(dir, 'history.jsonl'), 'utf8').trim()) : null;
  runs.push({c, feed, line, dir, out: r.stdout + r.stderr});
}
ok(runs.every(r => r.feed && r.feed.asof === r.c && !r.feed.errors.length), 'update.mjs ran on all 15 cut-offs and saved each day' + (runs.find(r => !r.feed) ? ': ' + runs.find(r => !r.feed).out.slice(0, 300) : ''));
// build sdca_history through the job path (network: same stub, in-process)
const J = tmpdir('sdcaj-'); process.env.OUT_DIR = J; process.env.SDCA_FIXTURE = FIX; delete process.env.SDCA_SRC_DIR; delete process.env.FORCE;
await import(stub);
const last = runs[runs.length - 1]; fs.writeFileSync(FIX, JSON.stringify(FX));
fs.copyFileSync(path.join(last.dir, 'sdca_data.json'), path.join(J, 'sdca_data.json'));
fs.writeFileSync(path.join(J, 'history.jsonl'), runs.map(r => JSON.stringify(r.line)).join('\n') + '\n');
const quiet = async f => { const l = console.log; const L = []; console.log = (...a) => L.push(a.join(' ')); try { return await f(); } catch (e) { return {err: e.message}; } finally { console.log = l; } };
let R = await quiet(() => H.main());
const HF = path.join(J, 'sdca_history.json'); let h = JSON.parse(fs.readFileSync(HF, 'utf8')); const at = Object.fromEntries(h.dates.map((d, i) => [d, i]));
let bad = [];
for (const r of runs) for (const id of IDS) if (r.feed.ind[id][2] !== h.ind[id].score[at[r.c]]) bad.push(r.c + ' ' + id + ' job ' + r.feed.ind[id][2] + ' history ' + h.ind[id].score[at[r.c]]);
ok(!bad.length, 'per-indicator scores equal update.mjs exactly on all 15 days × 9 indicators' + (bad.length ? ': ' + bad.slice(0, 4).join('; ') : ''));
ok(runs.every(r => r.line.bottom === h.score9[at[r.c]]), 'score9 equals update.mjs "bottom" (history.jsonl) exactly on all 15 days');
const rawBad = runs.filter(r => IDS.some(id => Math.abs(r.feed.ind[id][1] - h.ind[id].raw[at[r.c]]) > 1e-4)); ok(!rawBad.length, 'raw values match the job’s (4 dp)');
const hd = last.feed.hist.map(([d, v]) => Math.abs(v - h.score9[at[d]])); ok(hd.length === 7 && Math.max(...hd) <= 1.0001e-4, 'update.mjs 7-day hist (mean of unrounded scores) within 0.0001 of score9 (mean of 4-dp scores): max ' + Math.max(...hd).toFixed(5));
ok(R.changed === true && h.asof === END && h.live.dates.length === 15 && h.live.score9.every((v, k) => v === runs[k].line.bottom), 'job path: asof = sdca_data.json asof, history.jsonl merged as live (15 days)');
ok(h.px.BTC[at[addDays(d0, 199)]] === FX.price[addDays(d0, 199)] && h.px.BTC[at[addDays(d0, 200)]] === FX.px.BTCUSDT[addDays(d0, 200)] && h.px.ETH[at[addDays(d0, 499)]] === null && h.px.ETH[at[addDays(d0, 500)]] === FX.px.ETHUSDT[addDays(d0, 500)], 'px: Binance closes, BTC before its Binance listing from the checkonchain price, ETH null before listing');
const expRank = V => { const out = []; for (let i = 0; i < V.length; i++) { let lb = 0; for (let j = 0; j <= i; j++) if (V[j] < V[i]) lb++; out.push(1 - lb / (i + 1)); } return out; };
{ const pit = Object.fromEntries(IDS.map(id => { const r = expRank(FX.ind[id].v); return [id, Object.fromEntries(FX.ind[id].d.map((d, i) => [d, r[i]]))]; }));
  const diffs = h.dates.filter((d, i) => h.pit.score9[i] != null).map(d => Math.abs(+(IDS.reduce((a, id) => a + pit[id][d], 0) / 9).toFixed(4) - h.pit.score9[at[d]]));
  ok(diffs.length > 500 && Math.max(...diffs) === 0, 'pit.score9 = mean of 9 brute-force expanding ranks (' + diffs.length + ' days)'); }
// (2) idempotence, patch, fail-safes
const ref = fs.readFileSync(HF, 'utf8');
R = await quiet(() => H.main()); ok(R.changed === false && fs.readFileSync(HF, 'utf8') === ref, 'rerun with the same asof and live record → nothing written');
process.env.FORCE = '1'; R = await quiet(() => H.main()); ok(R.changed === false && fs.readFileSync(HF, 'utf8') === ref, 'FORCE rebuild with identical data → content equal, nothing written'); delete process.env.FORCE;
{ const F2 = JSON.parse(JSON.stringify(FX)); F2.ind.mri.v[F2.ind.mri.v.length - 1] = 99; for (const id of IDS) F2.ind[id].d.length; fs.writeFileSync(FIX, JSON.stringify(F2));
  const P2 = JSON.parse(JSON.stringify(FX)); P2.price[END] = FX.price[END] * 1.05; P2.ind.mri.v[P2.ind.mri.v.length - 1] = 99; fs.writeFileSync(FIX, JSON.stringify(P2));
  process.env.FORCE = '1'; R = await quiet(() => H.main()); delete process.env.FORCE; const h2 = JSON.parse(fs.readFileSync(HF, 'utf8'));
  ok(!R.err && h2.ind.mri.raw[at[END]] === last.feed.ind.mri[1] && h2.score9[at[END]] === last.line.bottom && h2.patched.length === 9, 'trace day not finalised (price 5% off the confirmed one) → the live job’s raw values used for that day, listed in patched');
  fs.writeFileSync(HF, ref); fs.writeFileSync(FIX, JSON.stringify(FX)); }
for (const [label, mut] of [['a trace with < 500 values', F => { F.ind.w200.d = F.ind.w200.d.slice(-300); F.ind.w200.v = F.ind.w200.v.slice(-300); }], ['checkonchain page down', F => { F.down = 'plq'; }], ['Binance down', F => { F.binDown = true; }]]) {
  const F = JSON.parse(JSON.stringify(FX)); mut(F); fs.writeFileSync(FIX, JSON.stringify(F)); process.env.FORCE = '1';
  R = await quiet(() => H.main()); delete process.env.FORCE;
  ok(R.err && fs.readFileSync(HF, 'utf8') === ref, label + ' → fails, file kept: ' + (R.err || 'NO ERROR').slice(0, 120)); }
fs.writeFileSync(FIX, JSON.stringify(FX));
// (3) the committed seed
const SEED = JSON.parse(fs.readFileSync(path.join(ROOT, 'sdca_history.json'), 'utf8'));
const n = SEED.dates.length, A = Object.fromEntries(SEED.dates.map((d, i) => [d, i]));
ok(JSON.stringify(Object.keys(SEED).slice(0, 11)) === JSON.stringify(['v', 'built', 'asof', 'start', 'dates', 'ind', 'score9', 'px', 'pit', 'live', 'notes']) && SEED.v === 1, 'seed keys: v, built, asof, start, dates, ind, score9, px, pit, live, notes (+ sources, patched)');
ok(H.validate(SEED, {pxTail: true}).length === 0, 'seed passes the job’s validation (continuous dates, aligned arrays, scores 0–1)');
// the daily job rebuilds the seed, so its end date moves forward: check the start, the shape and that it ends on asof
ok(SEED.asof >= '2026-12-03' && SEED.start === '2010-07-17' && SEED.dates[0] === SEED.start && SEED.dates[n - 1] === SEED.asof, 'seed covers 2010-07-17..' + SEED.asof + ' (' + n + ' days)');
ok(SEED.score9.every((v, i) => (v == null) === IDS.some(id => SEED.ind[id].score[i] == null)), 'score9 is null exactly where an indicator is missing (first full day ' + SEED.dates[SEED.score9.findIndex(v => v != null)] + ')');
ok(SEED.px.ETH.findIndex(v => v != null) === A['2017-08-17'] && SEED.px.SOL.findIndex(v => v != null) === A['2020-08-11'] && SEED.px.BTC[0] != null, 'px: ETH from 2017-08-17, SOL from 2020-08-11, BTC from the start (checkonchain before Binance)');
// history.jsonl grows every day on main (sdca.yml); the committed seed is a snapshot that the same job rebuilds after the
// new line is written. Compare only the days the seed covers, so a newer history.jsonl line never fails this test.
const HL = fs.readFileSync(path.join(ROOT, 'history.jsonl'), 'utf8').trim().split('\n').map(l => JSON.parse(l)).filter(l => l.d <= SEED.asof);
ok(JSON.stringify(SEED.live.dates) === JSON.stringify(HL.map(l => l.d)) && SEED.live.score9.every((v, i) => v === HL[i].bottom), 'seed live block = history.jsonl (' + HL.length + ' days)');
// (4) research-data checks
const last15 = HL.slice(-15); const diffs = last15.map(l => ({d: l.d, s9: +(SEED.score9[A[l.d]] - l.bottom).toFixed(4), worst: Math.max(...IDS.map(id => Math.abs(SEED.ind[id].score[A[l.d]] - l.ind[id])))}));
console.log('  restatement (refitted history − live record), last 15 days: ' + diffs.map(x => x.d.slice(5) + ' ' + (x.s9 >= 0 ? '+' : '') + x.s9.toFixed(4)).join(', '));
ok(diffs.every(x => Math.abs(x.s9) <= 0.01 && x.worst <= 0.02), 'seed vs history.jsonl on the last 15 days within the restatement tolerance (score9 ≤ 0.01, each indicator ≤ 0.02); max |score9| ' + Math.max(...diffs.map(x => Math.abs(x.s9))).toFixed(4) + ', max indicator ' + Math.max(...diffs.map(x => x.worst)).toFixed(4));
ok(SEED.score9[n - 1] === HL[HL.length - 1].bottom, 'asof day (2026-12-03) score9 = live bottom exactly (' + SEED.score9[n - 1] + ')');
const CSV = '/home/claude/wf-sdca/scores.csv';
if (fs.existsSync(CSV)) { const rows = fs.readFileSync(CSV, 'utf8').trim().split('\n').slice(1).map(l => l.split(',')).filter(r => r[0] !== SEED.asof);
  const mp = Math.max(...rows.map(r => Math.abs(SEED.pit.score9[A[r[0]]] - +r[4]))), ml = Math.max(...rows.map(r => Math.abs(SEED.score9[A[r[0]]] - +r[2])));
  ok(rows.length > 4000 && mp <= 5.0001e-5, 'pit.score9 = wf-sdca/score.js pit9 on ' + rows.length + ' days (max diff ' + mp.toExponential(2) + ' = 4-dp rounding)');
  ok(ml <= 1.0001e-4, 'score9 = score.js live9 within 0.0001 (score9 averages 4-dp scores like the job) — max ' + ml.toExponential(2)); }
else console.log('  skip: ' + CSV + ' not present');
const src = f => fs.readFileSync(path.join(ROOT, 'scripts', f), 'utf8'); const blk = (t, name) => { const a = t.indexOf('const ' + name + ' = '); return t.slice(a, t.indexOf('\n};\n', a)); };
ok(['decode', 'traces'].every(k => blk(src('update.mjs'), k) === blk(src('sdca-history.mjs'), k) && blk(src('update.mjs'), k).length > 200), 'Plotly parsing (decode, traces) identical in update.mjs and sdca-history.mjs');
done('test_sdca_history');
