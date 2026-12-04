// S1 + Red Team B: the SDCA campaign auto-closes on the first MTPI print > 0 (hand-over row zeroes the units, clears the
// 0.90 latch); the next campaign starts fresh when the MTPI is <= 0 again. Replays a sequence of MTPI signs.
const L = require('./lib/load.js'), A = require('./lib/assert.js');
const g = L.make({timers: false}); const T = g.__T;
const step = T.get('sdcaCampaignStep'), book = T.get('sdcaBook'), load = T.get('sdcaLoad');
const S = load(); S.start = '2026-11-01'; S.switchedOn = '2026-11-19';
const buy = (d, usd) => S.log.push({d, type: 'buy', score: 0.8, legs: {B: {usd: usd*0.6, price: 60000}, E: {usd: usd*0.3, price: 2000}, S: {usd: usd*0.1, price: 100}}});
const seq = [['2026-11-20', -0.30, 1000], ['2026-11-21', -0.10, 1000], ['2026-11-22', 0.05, 0], ['2026-11-23', 0.40, 0], ['2026-11-24', 0.10, 0], ['2026-11-25', -0.02, 500], ['2026-11-26', -0.20, 500], ['2026-11-27', 0.30, 0]];
const log = [];
for(const [d, v, usd] of seq){
  const ch = step(S, {v, date: d});
  if(usd > 0 && !S.closed) buy(d, usd);
  const b = book(S, null);
  log.push({d, v, ch, closed: !!S.closed, hand: S.log.filter(r => r.type === 'handover').length, u: b.u.B, bought: b.bought, latch: S.switchedOn, start: S.start, parcel: b.parcel && b.parcel.units.B});
}
for(const r of log) console.log('  ', JSON.stringify(r));
A.ok(log[1].u > 0 && log[1].bought === 2000, 'campaign 1 accumulates while MTPI <= 0');
A.ok(log[2].ch && log[2].closed && log[2].hand === 1 && log[2].u === 0 && log[2].bought === 0, 'first print > 0 writes ONE hand-over row and zeroes the SDCA units / deployed');
A.ok(log[2].latch === '2026-11-19', 'the 0.90 latch is kept at the hand-over until the parcel is done (owner decision a)');
A.ok(Math.abs(log[2].parcel - 2000*0.6/60000) < 1e-12, 'the hand-over row records the units that rotate into the RSPS (parcel)');
A.ok(!log[3].ch && log[3].hand === 1 && !log[4].ch && log[4].hand === 1, 'later positive prints do not write more rows');
A.ok(log[5].ch && !log[5].closed && log[5].start === '2026-11-26', 'next print <= 0 starts a fresh campaign (start = local day of the first buy on that close)');
A.ok(log[6].bought === 1000 && Math.abs(log[6].u - 1000*0.6/60000) < 1e-12, 'campaign 2 counts only its own units (the undone parcel is added to deployed in sdcaModel)');
A.ok(log[7].hand === 2 && log[7].u === 0 && Math.abs(log[7].parcel - 3000*0.6/60000) < 1e-12, 'second positive print closes campaign 2; the never-rotated first parcel is carried into the new parcel');
// manual button still exists
A.ok(typeof T.get('sdcaNewCampaign') === 'function' && typeof g.sdcaNewCampaign === 'function', 'manual "Start a new campaign" button kept');
// integration: sdcaModel runs the step from the MTPI row on/before the price date and needs a current MTPI
const today = new Date(Date.now() - 864e5).toISOString().slice(0,10);
g.STATE = {mtpiSignals: [{date: today, mtpi: -0.2, signal: -1}]};
T.run("LAST_RES = {lastDate: '" + today + "', rows: [], hbSel: []}");
const S2 = load(); S2.log = []; S2.start = '2026-11-01'; S2.closed = null; T.get('sdcaSave')(S2, true);
const S3 = load(); S3.log.push({d: '2026-11-30', type: 'buy', score: 0.8, legs: {B: {usd: 600, price: 60000}}}); T.get('sdcaSave')(S3, true);
let M = T.get('sdcaModel()');
A.ok(M.mtpiPos === false && !M.S.closed && M.bk.u.B > 0, 'model: MTPI -0.2 → campaign open');
g.STATE.mtpiSignals[0].mtpi = 0.03; g.STATE.mtpiSignals[0].signal = 1;
M = T.get('sdcaModel()');
A.ok(M.S.closed && M.bk.u.B === 0 && M.bk.parcel && M.bk.parcel.units.B > 0, 'model: first print > 0 (0.03, inside the 0..expLo band) auto-closes the campaign');
A.ok(/campaign closed/.test(M.reason), 'model reason explains the hand-over: ' + M.reason);
g.STATE.mtpiSignals[0].date = '2026-11-01';
const S4 = load(); S4.closed = null; S4.log = S4.log.filter(r => r.type !== 'handover'); T.get('sdcaSave')(S4, true);
M = T.get('sdcaModel()');
A.ok(M.mtStale && !M.S.closed && !M.active, 'model: a stale MTPI row never closes a campaign or sizes a buy');
A.done('test_sdca_campaign');
