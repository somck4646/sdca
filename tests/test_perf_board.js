// Performance & risk board (owner 2027-01-02): time-weighted NAV vs a 5.6%/month baseline, drawdown tiers, limits. Tracking only.
const F = require('./lib/fixture.js'), A = require('./lib/assert.js');
(async () => {
  const f = F.build({mtpi: i => -0.4}); await f.R.run(); const {T} = f;
  const hb = T.run("JSON.stringify(hldTargets({raw: true}) && Object.keys(hldTargets({raw: true}).t))");
  T.run(`localStorage.setItem('perf_v1', JSON.stringify({nav: [{d:'2026-12-29', v:100000}, {d:'2026-12-31', v:110000}, {d:'2027-01-01', v:99000}, {d:'2027-01-02', v:108900}],
    flows: [{d:'2026-12-31', v:5000, note:'savings'}]}));`);
  const s = T.get('PFB').load(), P = T.get('PFB').series(s);
  A.ok(Math.abs(P[1].r - 0.05) < 1e-12, 'deposit removed from the return: (110000 − 5000) / 100000 − 1 = 5%: ' + P[1].r);
  A.ok(Math.abs(P[2].r - (99000/110000 - 1)) < 1e-12 && Math.abs(P[3].r - 0.1) < 1e-12, 'later returns chain day to day');
  const g = Math.pow(1.056, 12/365.25) - 1;
  A.ok(Math.abs(P[1].base - (100000 * Math.pow(1+g, 2) + 5000)) < 1e-6, 'baseline compounds the goal daily and adds the same deposits');
  A.ok(Math.abs(P[2].dd - (99000/110000 - 1)) < 1e-9 && Math.abs(P[3].dd - (1.05*0.9*1.1/1.05 - 1)) < 1e-9, 'drawdown measured from the time-weighted peak');
  const St = T.get('PFB').stats(P); A.ok(Math.abs(St.mdd - (99000/110000 - 1)) < 1e-9 && St.days === 4, 'stats: max drawdown and days tracked');
  const M = T.get('PFB').months(s, P);
  A.ok(M.length === 2 && M[0].m === '2026-12' && Math.abs(M[0].ret - 0.05) < 1e-12 && M[0].flows === 5000 && Math.abs(M[0].pnl - 5000) < 1e-6, 'December: +5% and A$5k P&L after the A$5k deposit');
  A.ok(Math.abs(M[1].ret - (108900/110000 - 1)) < 1e-12 && M[1].open === 110000, 'January opens from the December close');
  A.ok(Math.abs(M[0].goal - (Math.pow(1+g, 2) - 1)) < 1e-12, 'goal pro-rated by the days covered');
  const tier = T.get('PFB').tier; A.ok(tier(-0.05, s).lab === 'NORMAL' && tier(-0.12, s).lab === 'WATCH' && tier(-0.16, s).lab === 'REVIEW' && tier(-0.26, s).lab === 'DE-RISK' && tier(-0.31, s).lab === 'STOP', 'drawdown tiers −10 / −15 / −25 / −30');
  const nd = T.get('PFB').need(100000, Object.assign({}, s, {target: 100000 + 4000*3, save: 4000}));
  A.ok(nd.n > 0 && nd.r >= 0, 'needed monthly rate solves');
  const html = T.get('PFB').html();
  A.ok(/Performance &amp; risk board/.test(html) && /DRAWDOWN PLAYBOOK/.test(html) && /MONTHLY P&amp;L AND SIGN-OFF/.test(html) && /tracking only/.test(html), 'board renders');
  // tracking only: holdings targets unchanged by the board
  T.get('PFB').addNav('2027-01-03', 120000); T.get('PFB').set('goalPct', '4');
  A.ok(T.get('PFB').load().goalPct === 4 && T.get('PFB').load().nav.length === 5, 'settings and manual values saved');
  A.ok(T.run("JSON.stringify(hldTargets({raw: true}) && Object.keys(hldTargets({raw: true}).t))") === hb, 'holdings targets unchanged');
  A.done('test_perf_board');
})().catch(e => { console.error(e); process.exit(1); });
