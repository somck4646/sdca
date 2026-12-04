// R1: TIA fetched as a backtest-only "history" coin; History-list test & profile study put removed coins back; profile study
// shows without-ZEC and incl.-removed-coins variants. R3/M7: stored profile stats labelled in-sample with a settings hash;
// health check re-runs the CURRENT settings and warns when they differ from the settings behind the stored stats.
const {makeEnv, synth} = require('./lib/load.js'); const {ok, near, done} = require('./lib/assert.js');
(async()=>{
  const g = makeEnv({quiet:true}); const S = synth(g); const R = g.RSPS, I = R._internals, A = g.RSPS_AUDIT;
  await R.run(); const P = I.getPrices();
  ok(!!P.TIA, 'TIA is fetched (history coin)');
  const res = I.compute(P); ok(!res.rows.some(r => r.asset === 'TIA') && !res.hbRows.some(r => r.asset === 'TIA'), 'TIA is not ranked / traded live');
  const prep = I.btPrepare(P, S.rows), pc = I.btPrecompute(prep); ok(!!prep.px.TIA && pc.live.includes('TIA'), 'TIA is in the backtest universe');
  const cfg = R.rob.curCfg(), wh = A.robWithHist(cfg); ok(wh._hb.includes('TIA') && !cfg._hb, 'robWithHist puts TIA back in High Beta');
  // the history-list book with TIA can pick TIA
  const W = A.robBase(); const bk = A.robBook(W, wh, {excl: ['SUI','HYPE','JUP','ENA','TAO','ZROL','PENDLE','ONDO','PUMP','RENDER']});
  ok(bk.w.some(w => (w.TIA||0) > 0), 'History-list backtest can hold TIA');
  // profile study variants
  await R.backtest(); await new Promise(r => setTimeout(r, 300)); A.labProfileStudy(); for(let k=0;k<600 && g.__els['lab-pf-run'].textContent !== 'Re-run profile study';k++) await new Promise(r => setTimeout(r, 100));
  const pf = String(g.__els['lab-pf-tab'].innerHTML); ok(/Without ZEC/.test(pf) && /Incl\. removed coins \(TIA\)/.test(pf), 'profile study shows without-ZEC and incl.-TIA columns');
  ok(!/colspan="3" class="pm-hint">—/.test(pf), 'variant cells filled');
  // R3: hashes
  const sc = A.statsCfgOf('Balanced'), cur = A.curStatsCfg(); ok(sc.minScore === 2 && sc.msRegime === null && sc.cashYield === 4, 'stored Balanced stats recorded as min score 2, 4% cash');
  const dk = A.statsDiff(sc, cur); ok(dk.includes('msRegime') && dk.includes('cashYield') && A.settingsHash(sc) !== A.settingsHash(cur), 'current defaults differ from the stats settings: '+dk.join(','));
  ok(A.settingsHash(sc) === A.settingsHash(JSON.parse(JSON.stringify(sc))), 'hash deterministic');
  // profile card renders the in-sample label
  await R.applyProfile('Balanced'); const meta = String(g.__els['prof-meta'].innerHTML);
  // live-data E4: the card shows a fresh in-browser measurement on the current settings once it has run (stored numbers + settings-differ warning until then)
  ok(/In-sample/.test(meta) && ((/measured 2026-11-02/.test(meta) && /differ from those behind these numbers/.test(meta)) || (/in this browser/.test(meta) && /current settings #/.test(meta))), 'profile card: in-sample label + settings-differ warning (or fresh numbers on the current settings)');
  await A.labHealthCheck(); const hc = String(g.__els['lab-hc-tab'].innerHTML);
  ok(/current settings #/.test(hc) && (/Stored profile numbers describe your settings/.test(hc) && /WARN/.test(hc) || /Current settings close to their stored result/.test(hc) || /profile-table/.test(hc)), 'health check re-runs current settings and compares only like with like');
  done('R1/R3');
})().catch(e => { console.error(e); process.exitCode = 1; });
