// E1–E6: FX live + stale warning, SDCA box redraw while hidden, lab buttons before a backtest, fresh profile numbers,
// no data.json request on GitHub Pages, smaller fixes (cost line, list reminder in Dynamic, rules text)
const {full, F, t, settle, end} = require('./lib.js'); const fs = require('fs'), path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
(async () => {
  const g = await full({});
  // E1
  const fx = g.run('RSPS._live.fx()');
  t('E1 live FX on load', /open\.er-api\.com/.test(fx.src) && !fx.stale && fx.r === 1.52, fx);
  t('E1 FX fetched before Holdings opened', g.__fetchLog.some(u => /er-api/.test(u)));
  { const g2 = await full({noFx: true});
    const f2 = g2.run('RSPS._live.fx()');
    t('E1 no silent snapshot: stale FX flagged', f2.stale && /stale FX/.test(f2.src) && /2026-10-23/.test(f2.src), f2);
    t('E1 warning banner', g2.run('RSPS.hld.warnings(null)').some(w => /AUD\/USD/.test(w)));
    t('E1 Frankfurter fallback tried', g2.__fetchLog.some(u => /frankfurter/.test(u))); }
  // E2: the SDCA box is drawn while the SDCA tab is hidden, and knows the MTPI
  t('E2 SDCA box rendered while hidden', g.__els['sd-root'].innerHTML.length > 500 && !g.__els['page-sdca'].classList.contains('active'));
  t('E2 no "MTPI not loaded yet" once loaded', g.run('SDCA.model().reason') !== 'MTPI not loaded yet' && g.run('SDCA.model().mt') !== null, g.run('SDCA.model().reason'));
  { const g3 = require('../review/boot.js')({}); await g3.tick(300);   // before the RSPS has run
    t('E2 MTPI read before the first RSPS run', g3.run('RSPS._live.lastRes()') === null ? g3.run('SDCA.model().mt') !== null : true, g3.run('SDCA.model().reason')); }
  // E3: health check (and the other lab buttons) before any backtest
  t('E3 lab visible before a backtest', g.__els['lab'].style.display === '' && g.__els['lab-nobt'].style.display === '');
  t('E3 no backtest yet', g.run('RSPS._live.lastBt()') === null);
  await settle(g, g.__els['lab-hc-run'].onclick(), 3000);
  t('E3 health check ran the backtest first', g.run('RSPS._live.lastBt()') !== null);
  const hc = g.__els['lab-hc-tab'].innerHTML;
  t('E3 health check table', /Backtest costs are realistic/.test(hc) && /current settings #/i.test(hc), hc.slice(0, 200));
  t('E3 other lab buttons wired', ['lab-pf-run', 'lab-mc-run', 'lab-ex-run', 'lab-rb-run', 'lab-start-run', 'lab-tr-run'].every(id => typeof g.__els[id].onclick === 'function'));
  // E6: cost line describes the per-coin model
  t('E6 cost line per-coin', /per-coin cost model: 7\.5 bp fee \+ liquidity-tier price impact = [\d.]+–[\d.]+ bp/.test(hc) && !/fee 10 bp \+ slippage/.test(hc), (hc.match(/Backtest costs are realistic.{0,300}/) || [''])[0]);
  // E4: fresh in-browser profile measurement, cached with date + settings hash
  g.run("showPage('rsps')"); for(let k = 0; k < 80 && !g.__store.rsps_profile_fresh_v1; k++) await g.tick(200);
  const pf = JSON.parse(g.__store.rsps_profile_fresh_v1 || 'null');
  t('E4 fresh profile numbers cached', pf && /^[0-9a-f]{8}$/.test(pf.hash) && pf.measured && pf.stats.Balanced && isFinite(pf.stats.Balanced.sh), pf && Object.keys(pf));
  t('E4 card shows them, still in-sample', /In-sample<\/b>, measured \d{4}-\d\d-\d\d in this browser/.test(g.__els['prof-meta'].innerHTML), g.__els['prof-meta'].innerHTML.slice(0, 200));
  t('E4 table uses the fresh Sharpe', g.__els['prof-tab'].innerHTML.includes(pf.stats.Balanced.sh.toFixed(2)));
  { const h0 = pf.hash; g.run('RSPS.CFG.cashYield = 3; RSPS.invalidate()'); await g.tick(40);
    for(let k = 0; k < 60 && JSON.parse(g.__store.rsps_profile_fresh_v1).hash === h0; k++) await g.tick(200);
    const p2 = JSON.parse(g.__store.rsps_profile_fresh_v1);
    t('E4 recomputed for the new settings', p2.hash !== h0 && p2.cfg.cashYield === 3, p2.cfg); }
  // E5: no data.json request on GitHub Pages
  t('E5 no data.json request', !g.__fetchLog.some(u => /^data\.json/.test(u)), g.__fetchLog.filter(u => /data\.json/.test(u)));
  // E6: rules text
  const rules = g.__els['rsps-rules'].innerHTML;
  t('E6 rules: minimum score in force today', /at least [\d.]+ \(today; the minimum is/.test(rules), (rules.match(/Eligibility.{0,200}/) || [''])[0]);
  t('E6 rules: universe from the lists in force', /Static lists: BTC, ETH/.test(rules) && /2 highest-scoring coins from the separate High Beta tournament \(\d+ coins\)/.test(rules));
  t('no errors', g.__errs.length === 0, g.__errs);
  // E6: Dynamic mode — no monthly list-review nag, no list screen
  { const gd = await full({store: {rsps_universe_v1: JSON.stringify({mode: 'Dynamic'})}});
    t('E6 Dynamic: no list screen fetch', !gd.__fetchLog.some(u => /coingecko/.test(u)));
    gd.run(`RSPS.lists && 0`); const html = ['lst-due-today', 'lst-due-rsps', 'lst-due-page'].map(id => (gd.__els[id] || {}).innerHTML || '').join('');
    t('E6 Dynamic: no review reminder', !/Monthly list review due/.test(html));
    t('E6 Dynamic: rules name the Dynamic universe', /Dynamic universe \(universe\.json/.test(gd.__els['rsps-rules'].innerHTML));
    t('Dynamic boot clean', gd.__errs.length === 0, gd.__errs); }
  end('fixes (E1–E6)');
})();
