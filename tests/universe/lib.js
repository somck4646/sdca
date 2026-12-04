// Shared helpers for the dashboard universe tests: a temp folder holding index.html (symlink) plus fixture
// universe.json / universe_history.json, served same-origin by tests/review/boot.js's fetch mock.
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const CUR = {majors: ['BTC','ETH','SOL','PAXG'], alts: ['ZEC','XRP','HYPE','BNB','DOGE','TRX','NEAR'],
  highBeta: ['ADA','SUI','UNI','PEPE','WLD','ARB','LINK','ENA','AAVE','LTC','TAO','XLM','AVAX','ONDO','ZRO']};   // ZRO on purpose: the dashboard must alias it to ZROL
const OLD = {majors: ['BTC','ETH','BNB','PAXG'], alts: ['SOL','XRP','DOGE','ADA','INJ','LINK','FIL'], highBeta: ['HBAR','LTC','AVAX','NEAR','UNI','SUI','DOT','ATOM','APT','OP','ARB','PENDLE','TIA','SEI']};
function fixture(o){
  o = o || {}; const asof = o.asof || '2026-10-01'; const cur = Object.assign({}, CUR, o.cur || {});
  const quarters = (o.quarters || [['2024-07-01', OLD], ['2024-10-01', OLD], ['2025-01-01', OLD], ['2025-04-01', OLD], ['2025-07-01', OLD], ['2025-10-01', OLD], ['2026-01-01', OLD], ['2026-04-01', OLD], ['2026-07-01', OLD]])
    .map(([q, L]) => Object.assign({q, entered: [], exited: []}, L)).concat([Object.assign({q: asof, entered: ['TRX','ARB','WLD'], exited: ['PENDLE','TIA','SEI']}, cur)]);
  const metrics = {}; cur.majors.concat(cur.alts, cur.highBeta).forEach((a, i) => { metrics[a === 'ZRO' ? 'ZROL' : a] = {med90: 2e9/(i+1), age: 400 + i*10, vol90: 0.5 + i/100}; });
  const ranks = {}; cur.alts.concat(cur.highBeta).forEach((a, i) => ranks[a === 'ZRO' ? 'ZROL' : a] = i + 1);
  const u = Object.assign({v: 1, asof, nextReconstitution: '2027-01-01', dataThrough: '2026-09-30', majors: cur.majors, alts: cur.alts, highBeta: cur.highBeta,
    ranks, majorsRank: {BTC: 1, ETH: 2, SOL: 3}, metrics, entered: ['TRX','ARB','WLD'], exited: ['PENDLE','TIA','SEI'], excluded: {USDC: 'pegged (90-day volatility 0% < 12%)', XAUT: 'tokenised TradFi', WBETH: 'duplicate of ETH'},
    symbols: {ZROL: 'ZROUSDT'}, rule: 'test fixture', generated: '2026-12-03T00:40:00Z'}, o.extra || {});
  const h = {v: 1, quarters};
  return {u, h};
}
function dir(o){
  o = o || {}; const d = fs.mkdtempSync(path.join(os.tmpdir(), 'univdash-')); fs.symlinkSync(path.join(ROOT, 'index.html'), path.join(d, 'index.html'));
  for(const f of ['sdca_data.js', 'sdca_data.json'].concat(o.noRob ? [] : ['universe_robustness.json'])) if(fs.existsSync(path.join(ROOT, f))) fs.symlinkSync(path.join(ROOT, f), path.join(d, f));
  const fx = fixture(o);
  if(o.noFile !== true) fs.writeFileSync(path.join(d, 'universe.json'), JSON.stringify(o.u || fx.u));
  if(o.noHist !== true) fs.writeFileSync(path.join(d, 'universe_history.json'), JSON.stringify(o.h || fx.h));
  return path.join(d, 'index.html');
}
// full page boot (like tests/review/run3.js) against a fixture folder
async function page(o){
  process.env.HTML = dir(o); delete require.cache[require.resolve('../review/boot.js')];
  const boot = require('../review/boot.js');
  const store = Object.assign({}, o.store || {}); if(o.mode) store.rsps_universe_v1 = JSON.stringify({mode: o.mode});
  const g = boot(Object.assign({now: Date.parse('2026-12-04T00:02:00Z'), store}, o.boot || {}));
  await g.tick(2000); g.run('RSPS.autorun()'); await g.tick(o.ticks || 8000);
  return g;
}
module.exports = {fixture, dir, page, CUR, OLD, ROOT};
