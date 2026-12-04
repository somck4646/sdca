// Round 2 (#10): the "previous close" targets on the Holdings page apply the same hand-over floor as live and btRun.
const F = require('./lib/fixture.js'), A = require('./lib/assert.js');
(async () => {
  const f = F.build({mtpi: i => i <= 2 ? 0.15 : -0.3}); await f.R.run(); const {T} = f;
  T.run("holdTrend = (a, back) => ({state: 1, avg: 0}); HOLD_PREV = null;");
  const res = T.get('LAST_RES'); T.get('holdComputePrev')(res); const hp = T.get('HOLD_PREV');
  const g = T.get('gatedTargets')(res, 1), sum = o => Object.values(o).reduce((a,b) => a+b, 0);
  console.log('   prev-close targets inv', sum(hp.targets).toFixed(4), '| live today inv', sum(g.targets).toFixed(4), 'held', !!g.held);
  A.ok(g.held, 'scenario: MTPI 0.15 (sleeve 0.056) → floor held today');
  A.ok(sum(hp.targets) > 0.05 && sum(hp.targets) >= sum(g.targets) - 0.05, 'previous close (MTPI 0.15) also holds the residual floor, not the tiny RSPS sleeve');
  A.done('test_holdprev_floor');
})().catch(e => { console.error(e); process.exit(1); });
