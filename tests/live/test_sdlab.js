// C: SDCA valuation zones (V) and deep-dive backtest (D) computed in the browser from sdca_history.json; snapshot fallback
const {full, F, t, settle, end} = require('./lib.js');
(async () => {
  const H = F.history();
  // fallback: no file → embedded snapshots, labelled with their date
  { const g = await full({files: {'sdca_history.json': null}});
    g.run("showPage('sdca'); SDCA.show()"); await settle(g, g.run('SDLAB.ensure()'), 600);
    t('fallback: V snapshot', !g.run('SDV.current().raw') && /Embedded snapshot of 2026-11-25/.test(g.__els['sdv-src'].innerHTML), g.__els['sdv-src'].innerHTML);
    t('fallback: D snapshot', !g.run('SDB.current().meta') && /Embedded snapshot of 2026-11-25/.test(g.__els['sdb-src'].innerHTML));
    t('fallback: no errors', g.__errs.length === 0, g.__errs); }
  const g = await full({files: {'sdca_history.json': H}});
  t('not computed before the SDCA page opens', g.run('SDLAB._S.hist') === null && g.run('SDLAB._S.D') === null);
  t('validHist rejects gaps', /not daily/.test(g.run(`SDLAB.validHist(Object.assign({}, ${JSON.stringify({v: 1, score9: [1, 1], px: {BTC: [1, 1]}, pit: {score9: [1, 1]}})}, {dates: Array.from({length: 600}, (_, i) => new Date(Date.UTC(2020, 0, 1 + i*2)).toISOString().slice(0, 10))}))`)));
  // responsiveness: count yields
  g.run("showPage('sdca'); SDCA.show()");
  g.run('globalThis.__st = 0; const _st = setTimeout; globalThis.__stw = (f, ms) => { if(!ms) __st++; return _st(f, ms); }; setTimeout = __stw;');
  await settle(g, g.run('SDLAB.ensure(true)'), 2000);
  t('heavy compute yields to the browser', g.run('__st') >= 8, g.run('__st'));
  const V = g.run('SDV.current()'), D = g.run('SDB.current()');
  t('V computed from the file', V.raw && V.end === H.asof && V.fw.length === 6 && V.b.length === 7 && V.b[0].length === V.px.length, {end: V.end});
  t('V today = last close', V.today.px === H.px.BTC.at(-1) && Math.abs(V.today.H - H.score9.filter(x => x != null).at(-1)) < 1e-9);
  t('bands ordered', V.today.bands.every((x, k, a) => k === 0 || x >= a[k-1]), V.today.bands);
  t('fw shares sum to 100', Math.abs(V.fw.reduce((s, r) => s + r[2], 0) - 100) < 0.6);
  t('D computed', D.meta && D.asof === H.asof, D.meta);
  const keys = ['HY_H', 'HY_P', 'HY_R', 'HY_H0', 'HY_P0', 'RS_H', 'RS_N', 'SD_H', 'SD_P', 'SDA_H', 'BTC', 'B633'];
  t('A rows: 13 metrics + yearly', keys.every(k => D.A[k] && D.A[k][0].length === 13 && D.A[k][1].length === D.meta.yearsA.length), keys.filter(k => !D.A[k]));
  t('B rows', ['SD_H', 'SD_R', 'SD_P', 'SD_Hb', 'SDA_H', 'SD_H100', 'BTC'].every(k => D.B[k] && D.B[k][1].length === D.meta.yearsB.length));
  t('samples aligned', D.AdDates.length === D.Av.HY_H.length && D.Aex.length === D.AdDates.length && D.AdDates.at(-1) === D.meta.to);
  t('monthly long run aligned', D.Bv.SD_H.length === D.Bd[1] && D.Bsc.H.length === D.Bd[1] && D.Bex.length === D.Bd[1]);
  t('phases cover the window', D.ph[0][0] === D.meta.from && D.ph.at(-1)[1] === D.meta.to && D.ph.reduce((s, p) => s + p[3], 0) === Math.round(D.meta.years*365));
  t('risk-on: hybrid = RSPS', D.ph.filter(p => p[2] === 1).every(p => Math.abs(p[5] - p[6]) < 0.15), D.ph.filter(p => p[2] === 1 && Math.abs(p[5] - p[6]) >= 0.15).slice(0, 3));
  t('phase aggregates', D.phAgg.H[0].n + D.phAgg.H[1].n === D.ph.length);
  t('sensitivity tables', D.sHY.length === 18 && D.sSD.length === 26 && D.sHY.every(r => r[1].length === 8 && r[2].length === 8));
  t('start-date tables', D.stSD.length >= 3 && D.stHY.length >= 1);
  t('verdict + how are data-driven', D.verdict.length === 5 && D.how.length === 8 && D.verdict[0].includes(D.meta.from));
  t('hindsight vs no hindsight kept', /With hindsight/.test(g.run("document.getElementById('sdb-ctabs') ? 'With hindsight' : ''")) && D.A.HY_H[0][0] !== null && D.A.HY_P[0][0] !== null);
  t('tables rendered', /Hybrid — as you run it/.test(g.__els['sdb-main'].innerHTML) && /Bottom Score zone/.test(g.__els['sdv-fw'].innerHTML) && /Live rules \(base\)/.test(g.__els['sdb-sens-hy'].innerHTML));
  t('headings updated', /→/.test(g.__els['sdb-h1'].textContent) && !/25 Nov 2026/.test(g.__els['sdb-h1'].textContent) && /phases\)/.test(g.__els['sdb-phsum'].textContent));
  t('source line', /Computed in this browser/.test(g.__els['sdb-src'].innerHTML) && /Computed in this browser/.test(g.__els['sdv-src'].innerHTML));
  // the dashboard's own SDCA rules: a hand-checked campaign
  const sim = g.run(`(() => { const n = 200, dates = Array.from({length: n}, (_, i) => new Date(Date.UTC(2020, 0, 1 + i)).toISOString().slice(0, 10)), one = new Array(n).fill(100), ok = new Array(n).fill(true);
    const sc = new Array(n).fill(0.6); for(let i = 10; i < 40; i++) sc[i] = 0.80; for(let i = 40; i < 50; i++) sc[i] = 0.92;
    const C = {dates, n, px: {B: one, E: one, S: one}, ok: {B: ok, E: ok, S: ok}};
    const tab = SDLAB.rules().mult; return SDLAB.sim(C, {sc, i0: 0, i1: n - 1, start: 0.75, sw: 0.90, swOn: true, swBucket: 0.75, pct: 0.5, win: 61, mult: true, w: {B: 1, E: 0, S: 0}, cost: {B: 0, E: 0, S: 0}, y: 0, tab, reset: 0.5, sell: null}); })()`);
  const c = sim.camps[0];
  t('sim: buys only in the zone', sim.buy.length === 40 && sim.buy[0] === 10, sim.buy.length);
  t('sim: 1.25× at 0.80, then the 0.90 switch → 75% bucket', c.sw === '2020-02-10' && Math.abs(c.dep - (30*0.5/61*1.25 + 10*0.75/61*2)) < 1e-9, c);
  t('no errors', g.__errs.length === 0, g.__errs);
  end('SDCA in-browser V / D (C)');
})();
