// M2: Static mode on this branch behaves EXACTLY like main (origin/main, before the dynamic universe):
//  - case 1: HYPE's Bybit spot fails (HYPE|spot) → same source chain (Bybit perp fallback, no Hyperliquid / Binance step),
//    same prices, same live allocation, same targets; the exchange requests main makes are made in the same order
//  - case 2: universe.json / universe_history.json reads never answer (stalled) → the run is not held up and the result
//    is identical to main
//  - the background shadow comparison writes nothing to the global PRICES / SRC
const cp = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const {dir, ROOT} = require('./lib.js'); const A = require('../review/assert.js');
let old = null; try{ old = cp.execSync('git show origin/main:index.html', {cwd: ROOT, maxBuffer: 1 << 26}).toString(); }catch(e){}
if(!old || old.includes('UNIV_KEY')){ console.log('SKIPPED: origin/main (pre-universe) index.html not available'); process.exit(0); }
const oldDir = fs.mkdtempSync(path.join(os.tmpdir(), 'univmain-')); fs.writeFileSync(path.join(oldDir, 'index.html'), old);
for(const f of ['sdca_data.js', 'sdca_data.json']) if(fs.existsSync(path.join(ROOT, f))) fs.symlinkSync(path.join(ROOT, f), path.join(oldDir, f));
async function boot(html, opt){
  process.env.HTML = html; delete require.cache[require.resolve('../review/boot.js')]; const b = require('../review/boot.js');
  const g = b(Object.assign({now: Date.parse('2026-12-04T00:02:00Z'), store: {rsps_universe_v1: '{"mode":"Static"}'}}, opt.boot || {}));
  if(opt.stall){ const f0 = g.fetch; g.fetch = (u, ...r) => (typeof u === 'string' && /universe/.test(u) && !/^https?:/.test(u)) ? new Promise(() => {}) : f0(u, ...r); }
  const t0 = g.__vt; await g.tick(2000); g.run('RSPS.autorun()'); await g.tick(8000);
  const I = 'RSPS._internals', P = g.run(I + '.getPrices()');
  const res = g.run(I + '.compute(' + I + '.getPrices())');
  g.run('RSPS.hld._set')({positions: [{id: '1', asset: 'BTC', qty: 0.05}, {id: '2', asset: 'HYPE', qty: 10}], cashUSD: 4000, exits: []});
  const tg = g.run('RSPS.hld.targets()'), bl = g.run('RSPS.hld.blockers(RSPS.hld.book())');
  const hy = P.HYPE || [];
  return {g, keys: Object.keys(P).sort().join(), hype: JSON.stringify([hy.length, hy.perpUntil, hy.slice(-3)]), rows: JSON.stringify(res.rows.map(r => [r.asset, r.rank, r.alloc])), hb: res.hbSel.join(),
    tg: JSON.stringify(tg && tg.t), bl: JSON.stringify(bl), log: g.__fetchLog.filter(u => /^https?:/.test(u)), status: (g.__els['rsps-status'] || {}).textContent, vt: g.__vt - t0};
}
(async () => {
  const branchHtml = dir();   // fixture universe files next to the branch page
  for(const [name, opt] of [['HYPE|spot failure', {boot: {skip: ['HYPE|spot']}}], ['universe.json stalled', {stall: true}], ['plain', {}]]){
    const a = await boot(path.join(oldDir, 'index.html'), opt), b = await boot(branchHtml, opt);
    A.ok(b.g.run('RSPS.univ.state()').eff === 'Static', name + ': branch in Static mode');
    A.ok(a.keys === b.keys, name + ': same coins priced (' + a.keys.split(',').length + ')');
    A.ok(a.hype === b.hype, name + ': identical HYPE series (' + JSON.parse(b.hype)[0] + ' days' + (JSON.parse(b.hype)[1] ? ', perp before ' + JSON.parse(b.hype)[1] : '') + ')');
    A.ok(a.rows === b.rows && a.hb === b.hb, name + ': identical live ranking / allocation (HB slots ' + b.hb + ')');
    A.ok(a.tg === b.tg && a.bl === b.bl, name + ': identical targets and blockers');
    const oldSyms = new Set(a.log), sub = b.log.filter(u => oldSyms.has(u) || /hyperliquid/.test(u));
    A.ok(JSON.stringify(sub) === JSON.stringify(a.log), name + ': the exchange requests main makes are made in the same order (' + a.log.length + '), no Hyperliquid / Binance-HYPE step');
    A.ok(/done/.test(b.status || '') === /done/.test(a.status || '') && b.status.replace(/[\d:]+(\s?[AP]M)?$/, '') === a.status.replace(/[\d:]+(\s?[AP]M)?$/, ''), name + ': run finished the same way ("' + b.status + '")');
    if(name === 'plain'){
      const extra = b.log.filter(u => !oldSyms.has(u)).map(u => (new URL(u)).searchParams.get('symbol')).filter(Boolean);
      const sh = b.g.run('RSPS.univ.state()').shadow;
      A.ok(sh && sh.dyn && sh.stat, 'plain: shadow comparison computed in the background (' + new Set(extra).size + ' extra coins fetched for it)');
      A.ok(b.g.run('Object.keys(RSPS._internals.getPrices()).sort().join()') === a.keys && !b.g.run("Object.keys(RSPS._internals.LISTING)").some(k => extra.includes(k + 'USDT')), 'plain: shadow coins kept out of PRICES and LISTING');
      A.ok(!b.g.run("RSPS.univ.srcHas('ADA') || RSPS.univ.srcHas('PEPE')"), 'plain: no SRC entries added for shadow-only coins (ADA, PEPE)');
    }
  }
  A.done('test_static_equals_main');
})().catch(e => { console.error(e); process.exit(1); });
