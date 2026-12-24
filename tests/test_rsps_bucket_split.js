// Owner rule 2026-12-24: while the MTPI is negative the RSPS risk-off residual is a share of the RSPS bucket (1 - SDCA bucket),
// not of the whole portfolio. Browsers without an SDCA log keep the old full-portfolio residual.
const F = require('./lib/fixture.js'), A = require('./lib/assert.js');
(async () => {
  const f = F.build({mtpi: i => -0.3}); await f.R.run(); const {T} = f;
  T.run("holdTrend = (a, back) => ({state: 1, avg: 0});");
  const res = T.get('LAST_RES'), sum = o => Object.values(o).reduce((a,b) => a+b, 0);
  T.run("localStorage.removeItem(SDCA_KEY);");
  const g0 = T.get('gatedTargets')(res, -1);
  A.ok(g0.residual && sum(g0.targets) > 0, 'no SDCA log: residual active, full-portfolio weights');
  A.ok(T.get('rspsBucketInfo')() === null, 'no SDCA log: no bucket split');
  T.run("localStorage.setItem(SDCA_KEY, JSON.stringify({dcaPct: 1/3, swPct: 1/3, switchedOn: '2026-12-01', log: [{d:'2026-12-01', type:'buy', legs:{B:{usd:100, units:0.001, price:100000}}}]}));");
  const bi = T.get('rspsBucketInfo')();
  A.ok(bi && Math.abs(bi.rs - 2/3) < 1e-9, 'SDCA ⅓ → RSPS bucket ⅔');
  const g1 = T.get('gatedTargets')(res, -1);
  for(const a in g0.targets) A.ok(Math.abs(g1.targets[a] - g0.targets[a] * 2/3) < 1e-9, a + ': residual weight is ⅔ of the full-portfolio weight');
  T.run("localStorage.setItem(SDCA_KEY, JSON.stringify({dcaPct: 0.5, swPct: 0.75, switchedOn: '2026-12-01', log: [{d:'2026-12-01', type:'buy', legs:{}}]}));");
  A.ok(Math.abs(T.get('rspsBucketInfo')().rs - 0.25) < 1e-9, 'after the 0.90 switch the larger bucket applies');
  A.done('test_rsps_bucket_split');
})().catch(e => { console.error(e); process.exit(1); });
