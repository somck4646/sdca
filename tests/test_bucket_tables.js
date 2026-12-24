// Owner 2026-12-24: the RSPS page table shows only the RSPS bucket; the SDCA page shows the SDCA bucket; a hand-over moves
// the SDCA coins into the RSPS bucket ("from SDCA") so the two pages agree.
const F = require('./lib/fixture.js'), A = require('./lib/assert.js');
(async () => {
  const f = F.build({mtpi: i => -0.4}); await f.R.run(); const {T} = f;
  T.run("holdTrend = (a, back) => ({state: 1, avg: 0});");
  const res = T.get('LAST_RES'); const px = a => { const r = T.get('PRICES')[a]; return r[r.length-1].close; };
  const pB = px('BTC'), pE = px('ETH'), pS = px('SOL');
  T.run("localStorage.setItem(SDCA_KEY, JSON.stringify({dcaPct: 1/3, swPct: 1/3, start: '2026-11-15', switchedOn: '2026-11-20', split: 's603010', log: [{d:'2026-12-01', type:'buy', score:0.9, legs:{B:{usd:" + (0.2*pB) + ", price:" + pB + "}, E:{usd:" + (3*pE) + ", price:" + pE + "}, S:{usd:" + (30*pS) + ", price:" + pS + "}}}]}));");
  T.run("localStorage.setItem(HLD_KEY, JSON.stringify({positions:[{id:'a',asset:'USDC',qty:" + (0.2*pB + 3*pE + 30*pS) * 2 + "},{id:'b',asset:'BTC',qty:0.2,priceOverride:" + pB + "},{id:'c',asset:'ETH',qty:3,priceOverride:" + pE + "},{id:'d',asset:'SOL',qty:30,priceOverride:" + pS + "}],cashUSD:0,cashAUD:0,countAud:false,exits:[],flagLog:{}})); HLD.s = null;");
  const book = T.get('hldBook')(), tg = T.get('hldTargets')();
  A.ok(tg && tg.g.residual, 'scenario: MTPI negative, risk-off residual');
  const B = T.get('hldBuckets')(book, tg);
  const coins = 0.2*pB + 3*pE + 30*pS;
  console.log('   total', book.total.toFixed(0), 'SDCA', B.SDv.toFixed(0), 'RSPS', B.R.toFixed(0), 'wR', JSON.stringify(B.wR));
  A.ok(B.keep && Math.abs(B.SDv - coins) < 1, 'SDCA bucket = its coins (no unspent cash: deployed ≥ bucket)');
  A.ok(Math.abs(B.R + B.SDv - book.total) < 1e-6, 'RSPS bucket + SDCA bucket = whole book');
  A.ok(!(B.rHold.BTC > 1) && !(B.rHold.ETH > 1) && !(B.rHold.SOL > 1), 'SDCA coins are not RSPS holdings');
  const vs = res.volScale !== undefined ? res.volScale : 1;
  for(const r of res.rows) if(r.alloc > 1e-6) A.ok(Math.abs((B.wR[r.asset]||0) - (r.alloc*0.25*vs > 0.0005 ? r.alloc*0.25*vs : 0)) < 1e-9, r.asset + ': RSPS weight = 25% of its RSPS target, as a share of the RSPS bucket');
  T.run("globalThis.__EL = {'hp-body': {innerHTML: ''}, 'hp-head': {innerHTML: ''}}; globalThis.__gid = document.getElementById; document.getElementById = id => __EL[id] || __gid.call(document, id);");
  T.get('hldRenderPlan')();
  const hp = String(T.run("__EL['hp-body'].innerHTML + __EL['hp-head'].innerHTML"));
  if(!/RSPS bucket/.test(hp)) console.log(hp.slice(0,600));
  A.ok(/RSPS bucket/.test(hp) && /Your RSPS holdings/.test(hp), 'RSPS table labelled as the RSPS bucket');
  const M = T.get('sdcaModel')(); const html = T.get('sdcaAllocHtml')(M, null);
  A.ok(/SDCA Allocation vs Your Holdings/.test(html) && /SDCA HOLDS|SDCA BUY TODAY/.test(html), 'SDCA page table: holds while the MTPI is negative');
  // hand-over: pretend the floor is no longer held
  const tg2 = Object.assign({}, tg, {g: Object.assign({}, tg.g, {sleeve: 0.8, residual: false, held: false}), rotating: true, sd: {}});
  const B2 = T.get('hldBuckets')(book, tg2);
  A.ok(!B2.keep && Math.abs(B2.handUsd - coins) < 1 && Math.abs(B2.R - book.total) < 1e-6, 'hand-over: the SDCA coins join the RSPS bucket (whole book)');
  A.ok(Math.abs(B2.rHold.BTC - 0.2*pB) < 1, 'hand-over: BTC counts as an RSPS holding');
  A.done('test_bucket_tables');
})().catch(e => { console.error(e); process.exit(1); });
