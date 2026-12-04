// B: provisional 'live' points on every price / equity chart — labelled, display only, never fed into signals or backtests
const {full, F, t, settle, end} = require('./lib.js'); const fs = require('fs'), path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
(async () => {
  const g = await full({files: {'sdca_history.json': F.history()}});
  t('boot clean', g.__errs.length === 0, g.__errs);
  const L = g.run('LIVE.livePoint("BTC")');
  t('live BTC point', L && L.px > 0 && L.date === new Date(g.run('Date.now()')).toISOString().slice(0, 10) && /^\d\d:\d\d/.test(L.hhmm), L);
  // generic LightweightCharts tail: a dashed 2-point series from the last close to today, titled 'not a close'
  g.run(`globalThis.__fc = {s: [], addLineSeries(o){ const s = {o, d: null, setData(x){ this.d = x; }, applyOptions(x){ Object.assign(this.o, x); }}; this.s.push(s); return s; }};
    globalThis.__val = 123; LIVE.tail('t1', __fc, () => __val ? {from: {time: '2026-01-01', value: 100}, value: __val, label: 'live 10:00 (not a close)'} : null);`);
  const s = g.run('__fc.s[0]');
  t('tail series dashed', s && s.o.lineStyle === 2 && /not a close/.test(s.o.title), s && s.o);
  t('tail = last close → today', s.d.length === 2 && s.d[0].time === '2026-01-01' && s.d[1].value === 123 && s.d[1].time > '2026-01-01', s.d);
  g.run('__val = 0; LIVE.redrawTails()'); t('tail cleared when no live price', g.run('__fc.s[0].d.length') === 0);
  t('MTPI charts carry a tail', ['mtpi-eq', 'mtpi-bah'].every(id => g.run('LIVE.state().tails').includes(id)), g.run('LIVE.state().tails'));
  // RSPS backtest equity
  await settle(g, g.run('RSPS.backtest()'), 1500);
  t('RSPS backtest tails', ['rsps-bt-eq', 'rsps-bt-btc'].every(id => g.run('LIVE.state().tails').includes(id)), g.run('LIVE.state().tails'));
  const lastEq = g.run('RSPS._live.lastBt().res.eq.at(-1)');
  t('backtest ends at the last confirmed close', lastEq.time < new Date(g.run('Date.now()')).toISOString().slice(0, 10), lastEq);
  const tl = g.run(`(() => { const b = RSPS._live.lastBt(); return RSPS._live.liveEquityTail(b.res, 'eqH'); })()`);
  t('RSPS BTC tail from the live ticker', tl && tl.from.time === lastEq.time && /not a close/.test(tl.label) && tl.value > 0, tl);
  // SDCA valuation chart + deep-dive chart
  g.run("showPage('sdca'); SDCA.show()"); await settle(g, g.run('SDLAB.ensure()'), 1500);
  const ch = g.__els['sdv-chart'].innerHTML;
  t('valuation chart: dashed live point labelled', /stroke-dasharray="3 2"/.test(ch) && /live · \d\d:\d\d.*not a close/.test(ch), ch.slice(-400));
  t('valuation tiles: BTC live (not a close)', /BTC live · .*not a close/.test(g.__els['sdv-now'].innerHTML));
  t('deep-dive chart legend: live BTC provisional', /live BTC .*not a close/.test(g.__els['sdb-chart'].innerHTML));
  // never feeds a signal / backtest / history: the computed series end at the history's last close
  const V = g.run('SDV.current()'), H = g.run('SDLAB._S.hist');
  t('valuation data ends at the last close', V.end === H.asof && V.px.at(-1) === H.px.BTC.at(-1));
  t('the compute path never reads live prices', !/livePoint|livePx/.test(SRC.slice(SRC.indexOf('function stageLong'), SRC.indexOf('function ensure(force)'))));
  // Trend + Portfolio hooks exist
  t('trend card hook', /LIVE\.tail\('tm-' \+ id/.test(SRC)); t('portfolio BTC hook', /LIVE\.tail\('pm-btc'/.test(SRC));
  t('no errors', g.__errs.length === 0, g.__errs);
  end('live points (B)');
})();
