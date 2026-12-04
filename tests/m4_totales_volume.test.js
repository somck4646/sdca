// M4: TOTALES basket carries summed USD volume; with no volume the Vol-WMA-HMA is excluded (renormalised), not -1.
const assert = require('assert'); const L = require('./_load_mtpi.js'); const MF = require('./_mockfetch.js');
(async () => {
  const mf = MF(); const c = L({ noInit: true, fetch: mf });
  c.run('STATE.btcPrices = []');
  const tot = await c.run('fetchTOTALESData()');
  assert.ok(tot.length > 1000, 'basket rows');
  const syms = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT', 'BNBUSDT', 'XRPUSDT', 'DOGEUSDT'];
  const row = tot[tot.length - 1]; let want = 0;
  for (const s of syms) { const k = mf.gen(s).find(k => new Date(k[0]).toISOString().slice(0, 10) === row.date); want += +k[7]; }
  assert.ok(Math.abs(row.volume - want) / want < 1e-12, 'basket volume = sum of USD quote volumes');
  assert.ok(c.run('seriesHasVolume')(tot), 'basket has volume');
  // computeAllSignals with the basket: VolWHMA is a real +/-1 signal that changes
  const btc = await c.run("fetchBinanceDaily('BTCUSDT', 2000)");
  const sig = c.run('computeAllSignals')(btc, tot);
  assert.deepStrictEqual([...sig.totExcluded], []);
  const v = sig.tot[3].slice(400); assert.ok(v.includes(1) && v.includes(-1), 'TOT VolWHMA must not be stuck');
  // zero-volume TOTALES: excluded and renormalised
  const tot0 = tot.map(p => Object.assign({}, p, { volume: 0 }));
  const s0 = c.run('computeAllSignals')(btc, tot0);
  assert.deepStrictEqual([...s0.totExcluded], ['Vol WMA HMA']);
  const rows = c.run('computeMTPI')(s0, 0.65, true); const i = rows.length - 1, ti = tot0.length - 1;
  const others = s0.tot.filter((_, k) => k !== 3).map(a => a[ti]); const avg = others.reduce((a, b) => a + b, 0) / 9;
  assert.ok(Math.abs(rows[i].totScore - avg) < 1e-12, 'TOT score = mean of the 9 non-volume indicators');
  console.log('m4_totales_volume: PASS');
})().catch(e => { console.error(e); process.exit(1); });
