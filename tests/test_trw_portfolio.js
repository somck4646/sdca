// TRW Portfolio (owner 2026-12-29): a pasted outside signal sized on the RSPS bucket; SDCA untouched; Holdings targets follow.
const F = require('./lib/fixture.js'), A = require('./lib/assert.js');
const SIG = `———— ⋆⋅☆⋅⋆ ————
📈 RSPS Long Signal: 📈
• 6.0% BTC 🟠
• 2.0% ETH 🔷
• 2.0% ZEC 🛡
• Gross long: 10.0%

📉 RSPS Short Signal: 📉
• 2.7% BRENT OIL 🛢
• 2.7% WTI OIL 🛢
• Gross short: 5.4%`;
(async () => {
  const f = F.build({mtpi: i => -0.4}); await f.R.run(); const {T} = f;
  const p = T.get('trwParse')(SIG);
  A.ok(JSON.stringify(p.longs.map(x => x.asset + ':' + x.pct.toFixed(3))) === JSON.stringify(['BTC:0.060','ETH:0.020','ZEC:0.020']), 'longs parsed: ' + JSON.stringify(p.longs));
  A.ok(JSON.stringify(p.shorts.map(x => x.asset + ':' + x.pct.toFixed(3))) === JSON.stringify(['BRENT OIL:0.027','WTI OIL:0.027']), 'shorts parsed: ' + JSON.stringify(p.shorts));
  A.ok(Math.abs(p.grossLong - 0.10) < 1e-9 && Math.abs(p.statedShort - 0.054) < 1e-9, 'gross lines read as checks, not assets');
  A.ok(T.get('trwParse')('BTC: 5%\nSOL 3%\nshort: DOGE 1.5%').longs.length === 2 && T.get('trwParse')('BTC: 5%\nSOL 3%\nshort: DOGE 1.5%').shorts[0].asset === 'DOGE', 'other formats ("BTC: 5%", inline "short")');
  const px = a => { const r = T.get('PRICES')[a]; return r[r.length-1].close; }; const pB = px('BTC'), pE = px('ETH'), pS = px('SOL');
  T.run("localStorage.setItem(SDCA_KEY, JSON.stringify({dcaPct: 1/3, swPct: 1/3, start: '2026-11-15', switchedOn: '2026-11-20', log: [{d:'2026-12-01', type:'buy', score:0.9, legs:{B:{usd:" + (0.2*pB) + ", price:" + pB + "}, E:{usd:" + (3*pE) + ", price:" + pE + "}, S:{usd:" + (30*pS) + ", price:" + pS + "}}}]}));");
  const sdc = 0.2*pB + 3*pE + 30*pS, cash = sdc * 2;
  T.run("localStorage.setItem(HLD_KEY, JSON.stringify({positions:[{id:'a',asset:'USDC',qty:" + cash + "},{id:'b',asset:'BTC',qty:0.2},{id:'c',asset:'ETH',qty:3},{id:'d',asset:'SOL',qty:30},{id:'e',asset:'PUMP',qty:100000,priceOverride:0.01,priceOverrideAt:new Date().toISOString()}],cashUSD:0,cashAUD:0,countAud:false,exits:[],flagLog:{}})); HLD.s = null;");
  T.get('TRW').save(SIG);
  const P = T.get('trwPlan')();
  const R = cash + 1000 - P.B.sdCash; A.ok(Math.abs(P.R - R) < 1 && Math.abs(P.B.SDv - sdc - P.B.sdCash) < 1, 'RSPS bucket = USDC + PUMP minus the SDCA coins and its unspent cash: ' + P.R.toFixed(0));
  const row = a => P.rows.find(r => r.asset === a);
  A.ok(Math.abs(row('BTC').tgt - 0.06*R) < 1e-6 && row('BTC').held < 1, 'BTC target 6% of the RSPS bucket; SDCA BTC not counted as held');
  A.ok(Math.abs(row('ZEC').d - 0.02*R) < 1e-6, 'ZEC buy 2%');
  A.ok(row('PUMP').extra && Math.abs(row('PUMP').d + 1000) < 1e-6, 'PUMP (not in the signal) → sell all');
  A.ok(row('BRENT OIL').side === 'short' && Math.abs(row('BRENT OIL').d - 0.027*R) < 1e-6, 'Brent short 2.7% of the bucket');
  T.get('TRW').setShort('BRENT OIL', String(0.027*R)); A.ok(Math.abs(T.get('trwPlan')().rows.find(r => r.asset === 'BRENT OIL').d) < 1e-6, 'entered short size → no trade');
  const tg = T.get('hldTargets')(), book = T.get('hldBook')();
  A.ok(tg.trw && Math.abs(tg.t.BTC * book.total - (0.2*pB + 0.06*R)) < 1, 'Holdings target BTC = SDCA coins + TRW 6%');
  A.ok(!tg.t.PUMP && Math.abs(tg.t.SOL * book.total - 30*pS) < 1, 'SOL (SDCA) kept, PUMP out');
  T.get('TRW').setFollow(false); A.ok(!T.get('hldTargets')().trw, 'follow off → RSPS model targets again');
  A.done('test_trw_portfolio');
})().catch(e => { console.error(e); process.exit(1); });
