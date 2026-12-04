// S5/M2/M3/M4: buy amount only from the GitHub feed (relay = compare only); day-over-day plausibility (≤ 0.08, else HOLD);
// out-of-range readings clipped with a warning; missing cross-check = failure; 0.90 latch only on GitHub-feed dates;
// SDCA capital = Holdings book total; empty-log warning.
const L = require('./lib/load.js'), A = require('./lib/assert.js');
const g = L.make({timers: false, capture: ['sd-root']}); const T = g.__T;
const hash = T.get('sdcaHash'), check = T.get('sdcaCheckFeed');
const yday = new Date(Date.now() - 864e5).toISOString().slice(0,10), d2 = new Date(Date.now() - 2*864e5).toISOString().slice(0,10);
const IDS = ['mri','rp','sth','d200','w200','pl','ism','plq','tmm'], OSC = ['mri','rp','sth','d200','w200','plq','tmm'];
function feed(src, score, over){ const ind = {}; for(const id of IDS){ const s = (over && over[id] != null) ? over[id] : score; ind[id] = [yday, OSC.includes(id) ? +(100*(1-s)).toFixed(4) : 0.5, s, 60000]; }
  const data = Object.assign({v:1, fetched: yday + 'T23:30Z', ind, errors: [], asof: yday, hist: [[yday, score]], binClose: 60100, src}, over && over._data || {});
  if(over && over.rawFix) over.rawFix(data);
  return {data, sum: hash(JSON.stringify(data))}; }
g.STATE = {mtpiSignals: [{date: yday, mtpi: -0.3, signal: -1}]};
T.run("LAST_RES = {lastDate: '" + yday + "', rows: [], hbSel: []}");
const save = S => T.get('sdcaSave')(S, true), load = T.get('sdcaLoad');
let S = load(); S.capital = 1000; S.start = d2; S.indHist = {}; S.indHist[d2] = Object.fromEntries(IDS.map(id => [id, 0.80])); save(S);
// GitHub feed 0.80, relay read newer/different 0.95
g.localStorage.setItem('sdca_gh_v1', JSON.stringify(feed('GitHub daily job', 0.80)));
g.localStorage.setItem('sdca_live_v1', JSON.stringify(feed('live (cors.eu.org)', 0.95)));
let M = T.get('sdcaModel()');
A.ok(M.ghOk && Math.abs(M.score - 0.80) < 1e-9, 'buy score comes from the GitHub feed (0.80), not the relay read (0.95)');
A.ok(M.ind.every(x => x.src === 'GitHub') && M.ind[0].cmp === 0.95, 'relay values shown as compare only');
A.ok(M.active && M.today > 0, 'normal day: buy $' + M.today);
// only a relay feed → no buy
g.localStorage.removeItem('sdca_gh_v1');
M = T.get('sdcaModel()');
A.ok(!M.useable && M.today === 0, 'relay-only data never sizes a buy');
// plausibility: one indicator jumps 0.80 → 0.95 in a day → WARN and HOLD
g.localStorage.setItem('sdca_gh_v1', JSON.stringify(feed('GitHub daily job', 0.80, {mri: 0.95})));
M = T.get('sdcaModel()');
A.ok(M.fc.ok && M.fc.hold && !M.active && M.today === 0 && /implausibl/.test(M.reason), 'jump > 0.08 → HOLD, no buy (' + M.fc.chk.filter(c => c.warn).map(c => c.m.slice(0, 60)).join(' | ') + ')');
// M3: raw oscillator 104 / −3 → clipped scores with a warning, feed still used
g.localStorage.setItem('sdca_gh_v1', JSON.stringify(feed('GitHub daily job', 0.80, {rawFix: D => { D.ind.rp[1] = -3; D.ind.rp[2] = 1.03; }})));
let fc = check(JSON.parse(g.localStorage.getItem('sdca_gh_v1')), {});
A.ok(fc.ok && fc.chk.some(c => c.warn && /clipped/.test(c.m)), 'out-of-range raw reading → warning (not rejected)');
M = T.get('sdcaModel()'); A.ok(M.ind.find(x => x.id === 'rp').score === 1, 'score clipped to 1');
// M2: missing Binance cross-check = failure
fc = check(feed('GitHub daily job', 0.80, {_data: {binClose: null}}), {});
A.ok(!fc.ok && fc.chk.some(c => !c.ok && /cross-check missing/.test(c.m)), 'missing cross-check fails the feed');
// latch: S.hist 0.95 from a relay is ignored; a GitHub-history close >= 0.90 latches
g.localStorage.setItem('sdca_gh_v1', JSON.stringify(feed('GitHub daily job', 0.80)));
S = load(); S.switchedOn = null; S.hist = {}; S.hist[yday] = 0.95; S.ghHist = {}; save(S);
M = T.get('sdcaModel()'); A.ok(!M.switched, 'no latch from a non-GitHub stored value');
S = load(); S.switchedOn = null; S.ghHist = {}; S.ghHist[d2] = 0.91; save(S);
M = T.get('sdcaModel()'); A.ok(M.switched && M.S.switchedOn === d2, 'latch on a close in the GitHub feed history');
// M4: capital base = holdings total; empty log + held coins warning
T.get('hldLoad()'); T.run("PRICES = {BTC: [{date: '" + yday + "', close: 60000}], ETH: [{date: '" + yday + "', close: 2000}], SOL: [{date: '" + yday + "', close: 100}]}; HLD.s.positions = [{id:'b', asset:'BTC', qty: 0.05}]; HLD.s.cashUSD = 7000;");
S = load(); S.log = []; S.mig37 = true; S.mig35 = true; S.switchedOn = null; S.ghHist = {}; save(S);
M = T.get('sdcaModel()');
A.ok(M.capSrc === 'holdings' && M.capital === 10000 && Math.abs(M.bucket - 5000) < 1e-9, 'SDCA capital = Holdings book total incl. cash (US$' + M.capital + '), not the typed 1000');
T.run("SD.px = {B: 60000, E: 2000, S: 100}; sdcaPrices = async () => SD.px;");
(async () => { await T.get('sdcaRender')();
  const h = g.__nodes['sd-root'].innerHTML;
  A.ok(/SDCA log is empty but Holdings has BTC/.test(h), 'empty-log warning when SDCA coins are held');
  A.ok(/cash actually held: \$7,000/.test(h), 'reserve shown against the cash actually held');
  A.ok(/Never exported/.test(h), 'export reminder');
  A.done('test_sdca_feed'); })().catch(e => { console.error(e); process.exit(1); });
