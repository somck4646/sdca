// The GitHub job's I/O path with a stubbed network: (1) builds and writes both files from synthetic Binance data,
// (2) a second run in the same quarter does nothing, (3) a run whose data would give a shrunken universe (< 15 members)
// fails (non-zero) and keeps the previous universe.json byte for byte, (4) BTC data that stops early fails safe too.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
let pass = 0, fail = 0; const ok = (c, m) => { if(c){ pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
const DAY = 864e5, today = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
function rng(seed){ let s = seed|0; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function world(n, opt){ opt = opt || {}; const K = {}; const names = ['BTC','ETH','SOL','PAXG'].concat(Array.from({length: n}, (_, i) => 'C' + String.fromCharCode(65 + (i % 26)) + String.fromCharCode(65 + Math.floor(i / 26))));
  names.forEach((b, j) => { const r = rng(j + 1); let p = 100; const out = []; const start = today - 900*DAY; const end = b === 'BTC' && opt.btcStops ? today - 200*DAY : today;
    for(let t = start; t < end; t += DAY){ p *= Math.exp(0.04*(r() - 0.5)*(b === 'PAXG' ? 0.1 : 1)); out.push([t, String(p), String(p*1.02), String(p*0.98), String(p), '1', t + DAY - 1, String((1e9/(j+1))*(0.5 + r()))]); }
    K[b + 'USDT'] = out; });
  return K; }
function stub(K){ return async (url, init) => { const u = new URL(url); const J = o => ({ok: true, status: 200, json: async () => o});
  if(/hyperliquid/.test(u.hostname)) return J([]);
  if(u.pathname.endsWith('exchangeInfo')) return J({symbols: Object.keys(K).map(s => ({symbol: s, quoteAsset: 'USDT', status: 'TRADING'}))});
  const s = u.searchParams.get('symbol'); if(!K[s]) return {ok: false, status: 400, json: async () => ({msg: 'Invalid symbol.'})};
  const st = +u.searchParams.get('startTime'); return J(K[s].filter(k => k[0] >= st).slice(0, 1000)); }; }
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'univ-')); process.env.OUT_DIR = dir;
const {main, memberCount} = await import('../../scripts/universe.mjs');
const runMain = async () => { try{ await main(); return 0; }catch(e){ return e.message; } };
globalThis.fetch = stub(world(40));
let r = await runMain(); const U1 = fs.readFileSync(path.join(dir, 'universe.json'), 'utf8'), H1 = fs.readFileSync(path.join(dir, 'universe_history.json'), 'utf8');
const u1 = JSON.parse(U1), h1 = JSON.parse(H1);
ok(r === 0 && memberCount(u1) >= 15, 'run 1 builds a universe (' + memberCount(u1) + ' members, asof ' + u1.asof + ')');
ok(h1.quarters.length > 0 && h1.quarters[h1.quarters.length-1].q === u1.asof && h1.quarters[0].q === '2018-01-01', 'history ends at the current quarter (' + h1.quarters.length + ' quarters from 2018-01)');
ok(u1.generated && u1.configHash && u1.dataThrough, 'generated / configHash / dataThrough recorded');
r = await runMain(); ok(r === 0 && fs.readFileSync(path.join(dir, 'universe.json'), 'utf8') === U1, 'run 2 in the same quarter: nothing to do, file untouched');
process.env.FORCE = '1'; r = await runMain(); ok(r === 0 && fs.readFileSync(path.join(dir, 'universe.json'), 'utf8') === U1, 'forced rebuild with identical data: file untouched (no commit)');
globalThis.fetch = stub(world(6)); r = await runMain();
ok(typeof r === 'string' && /members/.test(r), 'shrunken universe → job fails: ' + r);
ok(fs.readFileSync(path.join(dir, 'universe.json'), 'utf8') === U1 && fs.readFileSync(path.join(dir, 'universe_history.json'), 'utf8') === H1, 'previous universe.json / universe_history.json kept byte for byte');
globalThis.fetch = stub(world(40, {btcStops: true})); r = await runMain();
ok(typeof r === 'string' && /BTC data ends/.test(r) && fs.readFileSync(path.join(dir, 'universe.json'), 'utf8') === U1, 'BTC history that stops early → fails, file kept: ' + r);
fs.rmSync(dir, {recursive: true, force: true});
console.log((fail ? 'FAILED' : 'PASSED') + ' job fail-safe: ' + pass + ' ok, ' + fail + ' fail'); if(fail) process.exitCode = 1;
