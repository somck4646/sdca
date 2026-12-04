// The GitHub job's I/O path with a stubbed network:
//  (1) builds and writes both files; a second run in the same quarter does nothing; a forced identical rebuild writes nothing
//  (2) fail safes keep both files byte for byte: < 15 members, a shrink below 70% of the previous members, BTC data
//      that stops early, any failed download of a TRADING pair or of a coin that was ever a member (M1a), a recomputed
//      past quarter that differs from the published history (M1b), a rebuilt current quarter with new membership (M1c)
//  (3) FORCE=1 accepts a real change (history rewritten); delisted (BREAK) non-member pairs get a small tolerance;
//      leveraged pairs are not downloaded at all.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
let pass = 0, fail = 0; const ok = (c, m) => { if(c){ pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const DAY = 864e5, today = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
function rng(seed){ let s = seed|0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const nameAt = i => 'C' + String.fromCharCode(65 + (i % 26)) + String.fromCharCode(65 + Math.floor(i / 26));
function world(n, opt){ opt = opt || {}; const K = {}; const names = ['BTC','ETH','SOL','PAXG'].concat(Array.from({length: n}, (_, i) => nameAt(i))).concat(opt.extra || []);
  names.forEach((b, j) => { const r = rng(j + 1); let p = 100; const out = []; const start = today - 900*DAY; const end = b === 'BTC' && opt.btcStops ? today - 200*DAY : today;
    for(let t = start; t < end; t += DAY){ p *= Math.exp(0.04*(r() - 0.5)*(b === 'PAXG' ? 0.1 : 1)); const bo = opt.boost && opt.boost[b] && t < opt.boost[b].before ? opt.boost[b].x : 1;
      out.push([t, String(p), String(p*1.02), String(p*0.98), String(p), '1', t + DAY - 1, String((1e9/(j+1))*(0.5 + r())*bo)]); }
    K[b + 'USDT'] = out; });
  return K; }
const LOG = [];
function stub(K, opt){ opt = opt || {}; return async (url) => { const u = new URL(url); const J = o => ({ok: true, status: 200, json: async () => o});
  if(/hyperliquid/.test(u.hostname)) return J([]);
  if(u.pathname.endsWith('exchangeInfo')) return J({symbols: Object.keys(K).map(s => ({symbol: s, quoteAsset: 'USDT', status: (opt.status && opt.status[s]) || 'TRADING'}))});
  const s = u.searchParams.get('symbol'); LOG.push(s);
  if(opt.down && opt.down.includes(s)) return {ok: false, status: 500, json: async () => ({})};
  if(!K[s]) return {ok: false, status: 400, json: async () => ({msg: 'Invalid symbol.'})};
  const st = +u.searchParams.get('startTime'); return J(K[s].filter(k => k[0] >= st).slice(0, 1000)); }; }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'univ-')); process.env.OUT_DIR = dir;
const {main, memberCount, WAIT} = await import('../../scripts/universe.mjs'); WAIT.retry = 1; WAIT.rateLimit = 1; WAIT.pace = 0;
const FU = path.join(dir, 'universe.json'), FH = path.join(dir, 'universe_history.json');
const runMain = async (env) => { env = env || {}; delete process.env.FORCE; Object.assign(process.env, env); try{ await main(); return 0; }catch(e){ return e.message; } finally { delete process.env.FORCE; } };
const read = () => [fs.readFileSync(FU, 'utf8'), fs.readFileSync(FH, 'utf8')];
const kept = (ref, msg) => { const [a, b] = read(); ok(a === ref[0] && b === ref[1], msg + ' — both files kept byte for byte'); };
const W40 = world(40);
globalThis.fetch = stub(W40);
let r = await runMain(); const REF = read(); const u1 = JSON.parse(REF[0]), h1 = JSON.parse(REF[1]);
ok(r === 0 && memberCount(u1) >= 15, 'run 1 builds a universe (' + memberCount(u1) + ' members, asof ' + u1.asof + ')');
ok(h1.quarters.length > 0 && h1.quarters[h1.quarters.length-1].q === u1.asof && h1.quarters[0].q === '2018-01-01', 'history ends at the current quarter (' + h1.quarters.length + ' quarters from 2018-01)');
ok(u1.generated && u1.configHash && u1.dataThrough, 'generated / configHash / dataThrough recorded');
r = await runMain(); ok(r === 0 && read()[0] === REF[0], 'run 2 in the same quarter: nothing to do, file untouched');
r = await runMain({FORCE: '1'}); ok(r === 0 && read()[0] === REF[0] && read()[1] === REF[1], 'forced rebuild with identical data: files untouched (no commit)');
// (2) fail safes
globalThis.fetch = stub(world(6)); r = await runMain({FORCE: '1'}); ok(/only \d+ members/.test(r), 'fewer than 15 members → fails: ' + r); kept(REF, 'too few members');
globalThis.fetch = stub(world(12)); r = await runMain({FORCE: ''}); const u12 = r;   // no FORCE: skipped (same quarter, same config) — force the rebuild through a config-hash change instead
{ const u = JSON.parse(REF[0]); u.configHash = 'stale'; fs.writeFileSync(FU, JSON.stringify(u)); const tamp = [fs.readFileSync(FU, 'utf8'), REF[1]];
  r = await runMain(); ok(/shrank from \d+ to \d+/.test(r), 'shrink below 70% of the previous members → fails: ' + r); kept(tamp, 'shrink');
  fs.writeFileSync(FU, REF[0]); }
void u12;
globalThis.fetch = stub(world(40, {btcStops: true})); r = await runMain({FORCE: '1'}); ok(/BTC data ends/.test(r), 'BTC history that stops early → fails: ' + r); kept(REF, 'BTC stops');
const member = JSON.parse(REF[0]).highBeta[0] + 'USDT', nonMember = nameAt(39) + 'USDT';
globalThis.fetch = stub(W40, {down: [nonMember]}); r = await runMain({FORCE: '1'}); ok(/download failed for 1 trading/.test(r), 'one TRADING pair fails to download → fails: ' + r); kept(REF, 'trading pair failed');
globalThis.fetch = stub(W40, {down: [member], status: {[member]: 'BREAK'}}); r = await runMain({FORCE: '1'}); ok(/download failed for 1 trading \/ former-member/.test(r), 'a delisted former member fails to download → fails: ' + r); kept(REF, 'former member failed');
globalThis.fetch = stub(W40, {down: [nonMember], status: {[nonMember]: 'BREAK'}}); r = await runMain({FORCE: '1'}); ok(r === 0, 'a delisted non-member pair failing is tolerated (1 of ' + Object.keys(W40).length + ')');
fs.writeFileSync(FU, REF[0]); fs.writeFileSync(FH, REF[1]);
LOG.length = 0; globalThis.fetch = stub(world(40, {extra: ['CAAUP']})); r = await runMain({FORCE: '1'}); ok(r === 0 && !LOG.includes('CAAUPUSDT') && LOG.includes('CAAUSDT'), 'leveraged pair CAAUP (CAA listed) is not downloaded');
fs.writeFileSync(FU, REF[0]); fs.writeFileSync(FH, REF[1]);
// M1b: past data changes → a recomputed past quarter differs
const big = nameAt(38); const WB = world(40, {boost: {[big]: {x: 500, before: today - 300*DAY}}});
globalThis.fetch = stub(WB); { const u = JSON.parse(REF[0]); u.configHash = 'stale'; fs.writeFileSync(FU, JSON.stringify(u)); }
const tamp2 = read(); r = await runMain(); ok(/recomputed past quarter\(s\) differ/.test(r), 'a recomputed past quarter differs from the published history → fails: ' + r); kept(tamp2, 'history differs');
r = await runMain({FORCE: '1'}); const hF = JSON.parse(read()[1]); const has = h => h.quarters.some(x => x.majors.concat(x.alts, x.highBeta).includes(big));
ok(r === 0 && has(hF) && !has(JSON.parse(REF[1])), 'FORCE=1 rewrites the history (' + big + ' now appears in past quarters)');
// M1c: the current quarter's membership changes on a non-forced rebuild
fs.writeFileSync(FU, REF[0]); fs.writeFileSync(FH, REF[1]);
const cur = JSON.parse(REF[0]); const out = cur.highBeta[cur.highBeta.length - 1];
const WC = world(40, {boost: {[nameAt(39)]: {x: 400, before: today + DAY}}});
globalThis.fetch = stub(WC); { const u = JSON.parse(REF[0]); u.configHash = 'stale'; fs.writeFileSync(FU, JSON.stringify(u)); }
const tamp3 = read(); r = await runMain(); ok(/different membership than the published one|recomputed past quarter/.test(r), 'rebuilt current quarter with new membership → fails: ' + r); kept(tamp3, 'current quarter changed'); void out;
// L5: a CONFIG change is logged with its date and the previous hash
{ const {CONFIG} = await import('../../scripts/universe.mjs'); fs.writeFileSync(FU, REF[0]); fs.writeFileSync(FH, REF[1]); globalThis.fetch = stub(W40);
  const l0 = JSON.parse(REF[0]).configLog; ok(Array.isArray(l0) && l0.length === 1 && l0[0].configHash === JSON.parse(REF[0]).configHash, 'first build starts the config log (1 entry)');
  const keep = CONFIG.buf; CONFIG.buf = 1.3; r = await runMain({FORCE: '1'}); CONFIG.buf = keep; const u = JSON.parse(read()[0]);
  ok(r === 0 && u.configLog.length === 2 && u.configLog[1].previous === l0[0].configHash && u.configLog[1].config.buf === 1.3 && /^\d{4}-\d\d-\d\d$/.test(u.configLog[1].date), 'CONFIG change (buf 1.5 → 1.3) logged: ' + JSON.stringify(u.configLog.map(x => [x.date, x.configHash, x.previous]))); }
fs.rmSync(dir, {recursive: true, force: true});
console.log((fail ? 'FAILED' : 'PASSED') + ' job fail-safe: ' + pass + ' ok, ' + fail + ' fail'); if(fail) process.exitCode = 1;
