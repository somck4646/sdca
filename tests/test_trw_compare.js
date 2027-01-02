// TRW vs RSPS page (owner 2027-01-01): signal history → daily equity on the RSPS bucket; RSPS engine over the same days.
const F = require('./lib/fixture.js'), A = require('./lib/assert.js');
(async () => {
  const f = F.build({mtpi: i => -0.4}); await f.R.run(); const {T} = f;
  const day = k => new Date(Date.now() - k*864e5).toISOString().slice(0, 10);
  // prices: BTC +1%/day, xyz:CL −2%/day, over the last 10 days
  T.run(`globalThis.__px = {BTC: {}, 'xyz:CL': {}}; for(let k = 12; k >= 0; k--){ const d = new Date(Date.now() - k*864e5).toISOString().slice(0,10); __px.BTC[d] = 100 * Math.pow(1.01, 12-k); __px['xyz:CL'][d] = 80 * Math.pow(0.98, 12-k); }
    HL.up['XYZ:CL'] = 'xyz:CL'; HL.up['BTC'] = 'BTC';
    hlPost = async b => b.type === 'candleSnapshot' ? Object.entries(__px[b.req.coin] || {}).map(([d, c]) => ({t: Date.parse(d + 'T00:00:00Z'), c: String(c)})) : [];`);
  const at = new Date(Date.parse(day(5) + 'T00:15:00Z')).toISOString();
  T.run("localStorage.setItem('trw_v1', JSON.stringify({follow: true, signal: null, shorts: {}, hist: [{at: '" + at + "', longs: [{asset: 'BTC', pct: 0.5}], shorts: [{asset: 'WTI OIL', pct: 0.25}]}]}));");
  const R = await T.get('trwcCompute')();
  A.ok(!R.err, 'computes: ' + (R.err || ''));
  A.ok(R.days[0] === day(5) && R.days[R.days.length-1] === day(1), 'tracks from the first signal day to the last completed close: ' + R.days[0] + ' → ' + R.days.at(-1));
  A.ok(R.mk['WTI OIL'] === 'xyz:CL', 'WTI OIL priced from Hyperliquid xyz:CL');
  const day1 = 0.5*0.01 + 0.25*0.02 - 0.75*0.001, dayN = 0.5*0.01 + 0.25*0.02;
  A.ok(Math.abs(R.rows[0].r - day1) < 1e-9, 'day 1: 50% long BTC +1%, 25% short oil (oil −2%), 0.10% on 75% turnover: ' + R.rows[0].r);
  A.ok(Math.abs(R.rows[1].r - dayN) < 1e-9, 'later days: no turnover cost');
  A.ok(Math.abs(R.trw.at(-1) - 100 * (1 + day1) * Math.pow(1 + dayN, R.days.length - 1)) < 1e-6, 'equity compounds from 100');
  if(!Array.isArray(R.rsps)) console.log('rspsErr', R.rspsErr);
  A.ok(Array.isArray(R.rsps) && R.rsps.length === R.trw.length && R.rsps[0] === 100, 'RSPS line over the same days, starting at 100');
  const m = T.get('trwcMetrics')([100, 110, 99, 120]); A.ok(Math.abs(m.mdd + 0.1) < 1e-9 && Math.abs(m.tot - 0.2) < 1e-9, 'metrics: total and max drawdown');
  // monthly review: fake a two-month history
  const R2 = {days: ['2026-12-30','2026-12-31','2027-01-01'], trw: [100, 101, 102, 101], rsps: [100, 100, 99, 100], rows: [{turn: 0.5}, {turn: 0}, {turn: 0.2}]};
  const M = T.get('trwcMonths')(R2);
  A.ok(M.length === 2 && M[0].m === '2026-12' && M[0].complete && !M[1].complete, 'months split, December complete, January to date');
  A.ok(Math.abs(M[0].trw.ret - 0.02) < 1e-9 && Math.abs(M[1].trw.ret - (101/102 - 1)) < 1e-9 && Math.abs(M[0].rsps.ret + 0.01) < 1e-9, 'monthly returns chain from the month-end index');
  A.ok(M[0].changes === 1 && M[1].changes === 1, 'signal changes counted per month');
  const html = T.get('trwcReviewHtml')(R2); A.ok(/MONTHLY REVIEW DUE/.test(html) && /December 2026/.test(html), 'review banner for the finished month');
  T.run("(() => { const s = JSON.parse(localStorage.getItem('trw_v1')); s.reviewed = '2026-12'; localStorage.setItem('trw_v1', JSON.stringify(s)); })()");
  A.ok(!/MONTHLY REVIEW DUE/.test(T.get('trwcReviewHtml')(R2)), 'banner gone once reviewed');
  A.done('test_trw_compare');
})().catch(e => { console.error(e); process.exit(1); });
