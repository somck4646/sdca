// F10: FY rollover happens at the top of the day (1-July income goes to the new FY); CGT discount needs > 12 calendar months.
const assert = require('assert'); const {E, RAW} = require('./load.js');
const D = E.prep(RAW); const dn = s => Math.round(Date.parse(s+'T00:00:00Z')/864e5); const iso = n => new Date(n*864e5).toISOString().slice(0,10);
assert.strictEqual(iso(E.anniv12(dn('2023-03-01'))), '2024-03-01'); assert.strictEqual(iso(E.anniv12(dn('2024-02-29'))), '2025-02-28'); assert.strictEqual(iso(E.anniv12(dn('2023-12-31'))), '2024-12-31');
// (a) TLT ex-dividend on 2019-07-01 (first day of FY2020) must be FY2020 income, not FY2019
{ const r = E.simulate(D, {start:'2019-06-03', end:'2019-07-15', w:{TLT:1}, tax:{on:true, rate:0.32}, costsOn:false});
  const fy19 = r.fyRows.find(x => x.fy === 2019); assert(fy19, 'FY2019 row'); const t = RAW.dates.indexOf('2019-07-01'); assert(RAW.TLT.D[t] > 0);
  // June 2019 TLT ex-div dates inside FY2019 window
  const juneDiv = Object.keys(RAW.TLT.D).map(Number).filter(i => RAW.dates[i] >= '2019-06-04' && RAW.dates[i] <= '2019-06-30');
  console.log('FY2019 div', fy19.div.toFixed(2), '| open FY2020 div', r.openFY.div.toFixed(2), '| June ex-dates', juneDiv.map(i=>RAW.dates[i]).join(','));
  assert(r.openFY.div > 0, '1-July dividend must be in FY2020'); if(!juneDiv.length) assert.strictEqual(fy19.div, 0, 'FY2019 must not contain the 1-July dividend'); }
// (b) CGT: bought 2023-03-01, sold exactly 12 months later (2024-03-01, 366 days in a leap year) -> NO discount; a trading day later -> discount
for(const [end, disc] of [['2024-03-01', false], ['2024-03-04', true]]){
  const r = E.simulate(D, {start:'2023-03-01', end, w:{BTC:1}, tax:{on:true, rate:0.32}}); assert.strictEqual(r.dates.at(-1), end);
  const f = r.openFY; console.log('sold', end, 'held', dn(end)-dn('2023-03-01'), 'days → discount gain', f.cgDisc.toFixed(0), 'non-discount', f.cgNon.toFixed(0));
  if(disc){ assert(f.cgDisc > 0 && f.cgNon === 0); } else { assert(f.cgNon > 0 && f.cgDisc === 0, 'exactly 12 months must not get the discount'); } }
console.log('F10 PASS');
