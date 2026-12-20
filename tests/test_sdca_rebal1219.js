// 19 Dec 2026 rebalance: SDCA cut to one third of crypto capital by selling the same share of each coin.
// Checks the one-off log entry, average-cost booking (average entry unchanged, realised P&L), the bucket cap and the Holdings update.
const L = require('./lib/load.js'), A = require('./lib/assert.js');
const g = L.make({timers: false}); const T = g.__T;
const load = T.get('sdcaLoad'), save = T.get('sdcaSave'), book = T.get('sdcaBook'), mig = T.get('sdcaMigrateRebal1219');
const U = {B: 0.3367806102, E: 5.84770377, S: 46.75936197}, COST = {B: 18874.97, E: 9443.19, S: 3152.38};
const S = load(); S.log = []; S.start = '2026-11-15'; S.switchedOn = '2026-11-20'; S.dcaPct = 0.5;
S.log.push({d: '2026-12-01', type: 'buy', score: 0.9, legs: {B: {usd: COST.B, price: COST.B / U.B}, E: {usd: COST.E, price: COST.E / U.E}, S: {usd: COST.S, price: COST.S / U.S}}});
save(S, true);
const b0 = book(load(), null), avg0 = {B: b0.c.B / b0.u.B, E: b0.c.E / b0.u.E, S: b0.c.S / b0.u.S};
A.ok(mig() === true, 'the one-off sale is applied to a log holding this campaign');
A.ok(mig() === false, 'it is applied only once');
const S1 = load(), b1 = book(S1, null), sell = S1.log.find(r => r.type === 'sell');
console.log('  units', JSON.stringify(b1.u), 'realised', b1.realised.toFixed(2), 'proceeds', b1.proceeds.toFixed(2), 'cost', b1.cost.toFixed(2));
A.ok(sell && sell.d === '2026-12-19', 'sell row dated 19 Dec 2026');
A.ok(Math.abs(b1.u.B - 0.2244906102) < 1e-8 && Math.abs(b1.u.E - 3.89470377) < 1e-8 && Math.abs(b1.u.S - 31.12636197) < 1e-8, 'units left match the exchange');
A.ok(Math.abs(b1.proceeds - 9178.00) < 0.01, 'proceeds = US$9,178.00 received');
for(const k of ['B','E','S']) A.ok(Math.abs(b1.c[k] / b1.u[k] - avg0[k]) < 1e-6, 'average entry unchanged for ' + k);
const costOut = (COST.B + COST.E + COST.S) - b1.cost;
A.ok(Math.abs(b1.realised - (9178.00 - costOut)) < 0.01 && b1.realised < 0, 'realised P&L = proceeds − cost of the coins sold (a loss): ' + b1.realised.toFixed(2));
A.ok(Math.abs(S1.dcaPct - 1/3) < 1e-12 && Math.abs(S1.swPct - 1/3) < 1e-12, 'bucket capped at one third, before and after the 0.90 switch');
// a different log (someone else's) is left alone
const S2 = load(); S2.log = [{d: '2026-12-01', type: 'buy', score: 0.9, legs: {B: {usd: 1000, price: 60000}}}]; delete S2.migRebal1219; save(S2, true);
A.ok(mig() === false && !load().log.some(r => r.type === 'sell'), 'a log that is not this campaign is not touched');
// holdings migration
const hl = T.get('hldLoad'), hmig = T.get('hldMigrateRebal1219'); const H = hl();
H.positions = [{id: 1, asset: 'USDC', qty: 27893.57}, {id: 2, asset: 'BTC', qty: 0.3367806102}, {id: 3, asset: 'ETH', qty: 5.84770377}, {id: 4, asset: 'SOL', qty: 46.75936197}];
A.ok(hmig() === true && hmig() === false, 'holdings updated once');
const q = a => hl().positions.find(p => p.asset === a).qty;
A.ok(q('BTC') === 0.2244906102 && q('ETH') === 3.89470377 && q('SOL') === 31.12636197 && Math.abs(q('USDC') - 37071.57) < 1e-9, 'holdings show the post-sale balances');
// model: bucket = 1/3 of the holdings total and nothing left to buy
const S3 = load(); S3.log = S1.log; S3.dcaPct = 1/3; S3.swPct = 1/3; S3.switchedOn = '2026-11-20'; S3.migRebal1219 = 'x'; save(S3, true);
const today = new Date(Date.now() - 864e5).toISOString().slice(0,10);
g.STATE = {mtpiSignals: [{date: today, mtpi: -1, signal: -1}]}; T.run("LAST_RES = {lastDate: '" + today + "', rows: [], hbSel: []}");
const M = T.get('sdcaModel()');
console.log('  capital', M.capital, 'bucket', M.bucket && M.bucket.toFixed(2), 'deployed', M.deployed.toFixed(2), 'remaining', M.remaining);
A.ok(M.remaining === 0, 'no further buying is suggested (deployed ≥ the one-third bucket)');
A.ok(M.bucket > 0 ? Math.abs(M.bucket / M.capital - 1/3) < 1e-9 : true, 'bucket is one third of capital');
A.done('test_sdca_rebal1219');
