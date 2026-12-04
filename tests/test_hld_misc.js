// L2: exits under 0.5pp still show SELL ALL; L3: manual price overrides expire after 24 h, more stablecoins, real price age.
const F = require('./lib/fixture.js'), A = require('./lib/assert.js');
(async () => {
  const f = F.build({capture: ['hp-head','hp-body','td-root']}); await f.R.run(); const {T, g} = f;
  T.get('hldLoad()');
  const tg = T.get('hldTargets()'); const px = a => T.get('PRICES')[a].slice(-1)[0].close;
  // a dust position in a coin with no target: 0.2% of the book
  const dust = ['DOGE','XRP','LINK','BNB'].find(a => !(tg.t[a] > 0));
  T.run("HLD.s.positions = [{id:'d', asset:'" + dust + "', qty: " + (20/px(dust)) + "}]; HLD.s.cashUSD = 9980;");
  T.get('hldRenderPlan')();
  const h = g.__nodes['hp-body'].innerHTML;
  const row = h.split('<tr').find(r => r.includes('<b>' + dust + '</b>')) || '';
  A.ok(/SELL ALL/.test(row), 'exit of a ' + dust + ' position worth 0.2% (< 0.5pp) shows SELL ALL, not HOLD');
  // L3 overrides
  const hp = T.get('hldPrice');
  const fresh = hp({asset: 'BTC', priceOverride: 123, priceOverrideAt: new Date().toISOString()});
  const old = hp({asset: 'BTC', priceOverride: 123, priceOverrideAt: new Date(Date.now() - 25*3600e3).toISOString()});
  const legacy = hp({asset: 'BTC', priceOverride: 123});
  A.ok(fresh.usd === 123 && /manual/.test(fresh.src), 'override used while < 24 h old');
  A.ok(old.usd !== 123 && /expired/.test(old.src) && legacy.usd !== 123, 'override older than 24 h (or undated) expires: ' + old.src);
  for(const s of ['USDE','PYUSD','USDS','TUSD']) A.ok(hp({asset: s}).src === 'stablecoin', s + ' counted as a stablecoin');
  T.run("HLD.px.ETH = {usd: 2000, src: 'Binance live', t: Date.now() - 3*3600e3}");
  A.ok(/3\.0 h old/.test(hp({asset: 'ETH'}).src), 'a live price from a failed refresh is labelled with its real age: ' + hp({asset: 'ETH'}).src);
  A.ok(/daily close \d{4}-/.test(hp({asset: 'SOL'}).src), 'daily-close fallback is dated');
  A.done('test_hld_misc');
})().catch(e => { console.error(e); process.exit(1); });
