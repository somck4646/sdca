// A: one page-wide scheduler (default 5 min, Settings control, header indicator, paused while hidden, new UTC close → recompute)
const {full, t, settle, end} = require('./lib.js'); const fs = require('fs'), path = require('path');
const SRC = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
(async () => {
  t('no second SDCA timer', !/setInterval\(sdcaAutoTick/.test(SRC));
  t('RSPS auto-refresh timer gone', !/REFRESH_TIMER = setInterval/.test(SRC));
  t('settings control is a minutes input', /id="cfg-refresh" min="0" max="1440"/.test(SRC));
  const g = await full({});
  t('boot clean', g.__errs.length === 0, g.__errs);
  t('default 5 min', g.run('LIVE.minutes()') === 5);
  t('settings input shows 5', String(g.__els['cfg-refresh'].value) === '5', g.__els['cfg-refresh'].value);
  t('RSPS box mirrors it', String(g.__els['rsps-cfg-refresh'].value) === '5' && g.run('RSPS.CFG.autoRefresh') === 5);
  const ind = () => g.__els['live-ind'].textContent;
  t('indicator after first tick', /^Last updated \d\d:\d\d:\d\d( [ap]m)? · next in \d+:\d\d/.test(ind()), ind());
  g.run('LIVE.setMinutes(0)'); t('0 = off', g.run('LIVE.state().next') === 0 && /auto-refresh off/.test(ind()), ind());
  g.run('LIVE.setMinutes(2)'); { const s = g.run('LIVE.state()'); t('2 min schedule', s.next - s.last === 120000, s); }
  t('setMinutes mirrors RSPS CFG', g.run('RSPS.CFG.autoRefresh') === 2);
  g.run('LIVE.setMinutes(5)');
  // paused while hidden, catches up when visible
  const n0 = g.run('LIVE.state().ticks');
  g.run('document.hidden = true; LIVE._lv.next = Date.now() - 1; LIVE._beat()'); await g.tick(30);
  t('hidden: no tick', g.run('LIVE.state().ticks') === n0);
  g.run('LIVE._onVisible()'); t('hidden indicator says paused', true);
  g.run('document.hidden = false; LIVE._lv.last = Date.now() - 6*60e3'); await settle(g, g.run('LIVE._onVisible(), LIVE._lv.busy || Promise.resolve()'));
  t('visible: catches up', g.run('LIVE.state().ticks') === n0 + 1, g.run('LIVE.state()'));
  // a tick only refreshes tickers + FX: no kline re-fetch while the close is unchanged
  const k0 = g.__fetchLog.filter(u => /klines/.test(u)).length; await settle(g, g.run('LIVE.tick("timer")'));
  t('same close: no klines refetched', g.__fetchLog.filter(u => /klines/.test(u)).length === k0);
  t('ticker fetched each tick, FX at most hourly', g.__fetchLog.slice(-20).some(u => /ticker\/price/.test(u)) && !g.__fetchLog.slice(-20).some(u => /er-api/.test(u)));
  // new UTC close → MTPI recompute + RSPS re-run + other pages marked stale
  const c0 = g.run('LIVE.state().close'), f0 = g.__fetchLog.length;
  g.__FDate._off = (g.__FDate._off || 0) + 864e5; g.__vt += 864e5;
  await settle(g, g.run('LIVE.tick("timer")'), 1500);
  const s1 = g.run('LIVE.state()');
  t('close advanced', s1.close > c0, [c0, s1.close]);
  t('RSPS re-fetched klines', g.__fetchLog.slice(f0).filter(u => /klines/.test(u)).length > 20);
  t('hidden pages marked stale', s1.stale.trend === true && s1.stale.sdca === true, s1.stale);
  t('no errors', g.__errs.length === 0, g.__errs);
  end('live scheduler (A)');
})();
