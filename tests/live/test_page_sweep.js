// E6: open every page in both universe modes on a full synthetic boot; no console error / warning from the page code
const {full, F, t, settle, end} = require('./lib.js');
const PAGES = [['today', "RSPS.autorun(); RSPS.hld.renderToday()"], ['rsps', 'RSPS.autorun()'], ['holdings', 'RSPS.hld.render()'], ['lists', 'RSPS.lists.render()'], ['sdca', 'SDCA.show()'], ['trend', 'TM.show()'], ['signals', ''], ['pm', 'PM.show()'], ['settings', ''], ['notes', '']];
// known harness limitation (the fake fetch has no Binance 24h-ticker endpoint used by the monthly list screen)
const HARNESS = w => /^screen Error: Binance ticker not available/.test(w);
(async () => {
  for(const mode of ['Static', 'Dynamic']){
    const g = await full({files: {'sdca_history.json': F.history()}, store: mode === 'Dynamic' ? {rsps_universe_v1: JSON.stringify({mode: 'Dynamic'})} : {}});
    for(const [p, fn] of PAGES){ g.run(`showPage('${p}'); ${fn}`); await g.tick(300); }
    await settle(g, g.run('SDLAB.ensure()'), 1500);
    await settle(g, g.run('RSPS.backtest()'), 1500);
    t(mode + ': no console errors', g.__errs.length === 0, g.__errs);
    const w = g.__warns.filter(x => !HARNESS(x));
    t(mode + ': no console warnings', w.length === 0, w);
    t(mode + ': deep-dive computed', !!g.run('SDB.current().meta'));
  }
  end('page sweep, both universe modes (E6)');
})();
