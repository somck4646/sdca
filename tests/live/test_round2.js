// Round 2 review: stalled fetches / watchdog, file re-reads, main-thread slices, request budget, cross-tab lock,
// close detection at 0 min, run mutex, one deep-dive recompute per close, labels, pmLoad equal file, sell phases
const {full, F, t, settle, end} = require('./lib.js'); const {monitorEventLoopDelay} = require('perf_hooks');
(async () => {
  const H = F.history();
  const g = await full({files: {'sdca_history.json': H}});
  t('boot clean', g.__errs.length === 0, g.__errs);
  // 1 — a fetch that never settles cannot freeze the scheduler
  g.run(`globalThis.__realFetch = fetch; fetch = (u, o) => /ticker|er-api|frankfurter|sdca_history|pm_data/.test(String(u)) ? new Promise(() => {}) : __realFetch(u, o);`);
  g.run('LIVE._lv.last = 0');
  const n0 = g.run('LIVE.state().ticks'); await settle(g, g.run('LIVE.tick("manual")'), 3000);
  t('1 stalled fetches: the tick still ends', g.run('LIVE.state().ticks') === n0 + 1 && !g.run('LIVE._lv.busy'), g.run('LIVE.state()'));
  g.run('LIVE._lv.busy = new Promise(() => {}); LIVE._lv.busyAt = Date.now() - 181e3; LIVE._beat()');
  t('1 watchdog clears a busy tick after 180 s', !g.run('LIVE._lv.busy') && g.run('LIVE.state().err') === 'update timed out');
  g.run('fetch = __realFetch');
  // 2 — sdca_history.json only when the daily feed is newer than the loaded history; revalidated, not cache-busted
  g.run("showPage('sdca')"); await settle(g, g.run('SDLAB.ensure()'), 3000);
  const hl = () => g.__fetchLog.filter(u => /^sdca_history\.json/.test(u));
  t('2 history fetched without a cache-buster', hl().length >= 1 && hl().every(u => u === 'sdca_history.json'), hl());
  const c0 = hl().length; g.run(`SDLAB._S.hist.asof = '2020-01-01'; SDLAB._S.tried = 0; globalThis.__fa = SDCA.feedAsof; SDCA.feedAsof = () => '2019-12-31';`);
  await settle(g, g.run('SDLAB.maybeReload()'));
  t('2 feed not newer → no re-download', hl().length === c0);
  g.run(`SDCA.feedAsof = () => '2020-01-02'`); await settle(g, g.run('SDLAB.maybeReload()'));
  t('2 feed newer → re-read', hl().length === c0 + 1);
  g.run('SDCA.feedAsof = __fa');
  t('2 pm_data expected session skips Thanksgiving', g.run(`LIVE.pmExpected(Date.parse('2026-11-27T03:00:00Z'))`) === '2026-11-25');
  t('2 … and the observed July 4th', g.run(`LIVE.pmExpected(Date.parse('2026-07-06T03:00:00Z'))`) === '2026-07-02');
  t('2 … and waits for publication', g.run(`LIVE.pmExpected(Date.parse('2026-11-25T00:30:00Z'))`) === '2026-11-23' && g.run(`LIVE.pmExpected(Date.parse('2026-11-25T02:00:00Z'))`) === '2026-11-24');
  t('2 pm_data.json without a cache-buster', g.__fetchLog.filter(u => /^pm_data\.json/.test(u)).every(u => u === 'pm_data.json'));
  // 3 — the sliced engine gives exactly the synchronous numbers
  const eq = g.run(`(() => { const P = RSPS._internals.getPrices(), m = RSPS._internals.mtpiRowsSync(), W = {prep: RSPS._live.btPrepare(P, m), pcs: {}, caches: {}}; globalThis.__W = W; return RSPS._live.robBook(W, {}, {start: '2023-01-01', offsets: [0]}).v; })()`);
  const eqA = await settle(g, g.run(`RSPS._live.robBookAsync(__W, {}, {start: '2023-01-01', offsets: [0]}, 5).then(b => b.v)`), 4000);
  t('3 robBookAsync == robBook (every day)', eq.length === eqA.length && eq.every((v, i) => v === eqA[i]), [eq.length, eqA && eqA.length]);
  const dy = g.run(`RSPS._live.robBook(__W, {_dyn: RSPS._live.dynRule()}, {start: '2023-01-01', offsets: [0]}).v`);
  const dyA = await settle(g, g.run(`RSPS._live.robBookAsync(__W, {_dyn: RSPS._live.dynRule()}, {start: '2023-01-01', offsets: [0]}, 5).then(b => b.v)`), 4000);
  t('3 … also with the dynamic-list rule', dy.every((v, i) => v === dyA[i]));
  t('3 lists restored after the sliced study', g.run('RSPS.univ.state().btCoins.length') > 10 && g.__errs.length === 0);
  let h = monitorEventLoopDelay({resolution: 5}); h.enable(); await settle(g, g.run('SDLAB.ensure(true)'), 4000); h.disable();
  const worst = h.max/1e6; console.log('  worst main-thread block during the deep-dive (Static): ' + worst.toFixed(0) + ' ms');
  t('3 deep-dive: no long main-thread block', worst < 400, worst);
  // 4 — one Binance ticker batch per tick; FX at most hourly
  const tk0 = g.__fetchLog.length; await settle(g, g.run('LIVE.tick("timer")'));
  const reqs = g.__fetchLog.slice(tk0);
  t('4 one Binance ticker batch per tick', reqs.filter(u => /binance.*ticker\/price/.test(u)).length === 1, reqs);
  t('4 FX not refetched within the hour', !reqs.some(u => /er-api|frankfurter/.test(u)));
  t('4 FX cached for other tabs', /"r":1.52/.test(g.__store.live_fx_v1 || ''));
  // 5 — 0 minutes: no periodic ticks, but a new close is still picked up
  g.run('LIVE.setMinutes(0)'); const cl0 = g.run('LIVE.state().close'); g.__FDate._off = (g.__FDate._off || 0) + 864e5; g.__vt += 864e5;
  g.run('LIVE._beat()'); await settle(g, g.run('LIVE._lv.busy || Promise.resolve()'), 3000);
  t('5 auto-refresh 0: new close still detected', g.run('LIVE.state().close') > cl0, [cl0, g.run('LIVE.state().close')]);
  g.run('LIVE.setMinutes(5)');
  // 6 — run mutex
  await settle(g, g.run('RSPS.run()'), 3000);   // warm (an MTPI extension fetch may happen on the first run after a close)
  const kk = () => g.__fetchLog.filter(u => /klines/.test(u)).length, k0 = kk();
  g.run('globalThis.__r1 = RSPS.run(); globalThis.__r2 = RSPS.run();'); t('6 concurrent runs share one run', g.run('__r1 === __r2'));
  await settle(g, g.run('__r1'), 3000); const kPair = kk() - k0;
  await settle(g, g.run('RSPS.run()'), 3000); const kOne = kk() - k0 - kPair;
  t('6 two concurrent calls fetch like one run', kPair > 0 && kPair <= kOne, [kPair, kOne]);
  // 4b — cross-tab lock: another tab is loading the new close → this tab waits, then runs
  g.__FDate._off += 864e5; g.__vt += 864e5; const close = new Date(g.run('Date.now()') - 864e5).toISOString().slice(0, 10);
  g.__store.live_close_lock_v1 = JSON.stringify({close, id: 'other-tab', at: g.run('Date.now()'), done: false});
  const kl = () => g.__fetchLog.filter(u => /klines/.test(u)).length, kb = kl();
  g.run(`globalThis.__nc = LIVE.onNewClose('${close}')`); await g.tick(5);
  t('4 lock held by another tab: this tab waits', kl() === kb && /Another tab/.test(g.__els['live-ind'].textContent), g.__els['live-ind'].textContent);
  g.__store.live_close_lock_v1 = JSON.stringify({close, id: 'other-tab', at: g.run('Date.now()'), done: true});
  await settle(g, g.run('__nc'), 3000);
  t('4 … then recomputes once the other tab is done', kl() > kb);
  // 7 — one deep-dive recompute per new close
  g.run("showPage('sdca')"); await g.tick(50); await settle(g, g.run('SDLAB.ensure()'), 4000); await g.tick(100); await settle(g, g.run('SDLAB._S.busy || Promise.resolve()'), 4000);
  g.run("globalThis.__sets = 0; { const s0 = SDB.set; SDB.set = d => { __sets++; return s0(d); }; }");
  g.__FDate._off += 864e5; g.__vt += 864e5;
  await settle(g, g.run('LIVE.tick("timer")'), 4000); await settle(g, g.run('SDLAB.ensure()'), 4000); await g.tick(200);
  t('7 one deep-dive recompute per new close', g.run('__sets') === 1, g.run('__sets'));
  g.run('globalThis.__p = SDLAB.ensure(true); SDLAB.ensure(true);'); await settle(g, g.run('__p'), 4000); await g.tick(100); await settle(g, g.run('SDLAB._S.busy || Promise.resolve()'), 4000);
  t('7 a request during a compute reruns once after it', g.run('__sets') === 3, g.run('__sets'));
  // 8 — labels
  t('8 Static labels', /as you run it: Static lists/.test(g.__els['sdb-main'].innerHTML) && /reduced hindsight: lists re-rated monthly from today/.test(g.__els['sdb-main'].innerHTML));
  t('8 no plain "no hindsight" claims in computed text', !/No hindsight|no hindsight/.test(g.__els['sdb-main'].innerHTML + g.__els['sdb-verdict'].innerHTML + g.__els['sdb-how'].innerHTML));
  // 10 — sell phases end where the phase ends; c[6] = share scheduled for sale
  const D = g.run('SDB.current()'), sells = D.cH.filter(c => c[0] === 's');
  t('10 sell phase "to" = phase end (≥ from) and c[6] set', sells.length > 0 && sells.every(c => c[2] >= c[1] && (c[3] === 0 ? c[6] === 0 : c[6] > 0)), sells.slice(0, 3));
  t('10 pm_data.json equal to the embedded snapshot is not adopted', g.run('LIVE.state().pm.src') === 'embedded' || g.run('LIVE.state().pm.fileLast') > '2026-10-23');
  t('no errors', g.__errs.length === 0, g.__errs);
  // Dynamic: labels + worst block
  const gd = await full({files: {'sdca_history.json': H}, store: {rsps_universe_v1: JSON.stringify({mode: 'Dynamic'})}});
  gd.run("showPage('sdca')"); h = monitorEventLoopDelay({resolution: 5}); h.enable(); await settle(gd, gd.run('SDLAB.ensure(true)'), 5000); h.disable();
  console.log('  worst main-thread block during the deep-dive (Dynamic): ' + (h.max/1e6).toFixed(0) + ' ms');
  t('8 Dynamic: the hybrid you run is the Dynamic-lists one', /as you run it: Dynamic lists/.test(gd.__els['sdb-main'].innerHTML) && /not what you run/.test(gd.__els['sdb-main'].innerHTML));
  t('Dynamic clean', gd.__errs.length === 0, gd.__errs);
  end('round 2 review fixes');
})();
