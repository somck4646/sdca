// network stub for scripts/update.mjs and scripts/sdca-history.mjs: serves checkonchain Plotly pages built from a
// fixture file (env SDCA_FIXTURE: {cutoff, ind:{id:{name, d:[], v:[], bdata?}}, price:{d:v}, px:{SYM:{d:v}}}) and
// Binance klines (1d closes; 1h bars bracketing the checkonchain price so update.mjs treats the day as finalised).
import fs from 'node:fs';
const PATHS = {mri: 'meanreversion_index', rp: 'quantiles_realizedprice', sth: 'quantiles_realizedprice_sth', d200: 'quantiles_200dma', w200: 'quantiles_200wma', pl: 'pricing_powerlaw_porkopolis', ism: 'ism_pmi_bitcoin', plq: 'quantiles_powerlaw', tmm: 'quantiles_pricetruemean'};
const iso = ms => new Date(ms).toISOString().slice(0, 10);
globalThis.fetch = async (url) => {
  const F = JSON.parse(fs.readFileSync(process.env.SDCA_FIXTURE, 'utf8')); const u = new URL(url);
  const J = o => ({ok: true, status: 200, json: async () => o, text: async () => JSON.stringify(o)});
  if (/checkonchain/.test(u.hostname)) {
    const id = Object.keys(PATHS).find(k => u.pathname.endsWith('/' + PATHS[k] + '_light.html')); const s = F.ind[id];
    if (!s || F.down === id) return {ok: false, status: 503, text: async () => ''};
    const keep = s.d.map((d, i) => i).filter(i => s.d[i] <= F.cutoff); const x = keep.map(i => s.d[i]), y = keep.map(i => s.v[i]);
    const tr = {name: s.name, x, y: s.bdata ? {dtype: 'f8', bdata: Buffer.from(new Float64Array(y).buffer).toString('base64')} : y};
    const pr = {name: 'Price', x, y: x.map(d => F.price[d])};
    return {ok: true, status: 200, text: async () => '<html><script>Plotly.newPlot("c", ' + JSON.stringify([pr, tr]) + ', {"title":"x [1]"}, {})</script></html>'};
  }
  if (/binance/.test(u.hostname)) {
    if (F.binDown) return {ok: false, status: 500, json: async () => ({})};
    const sym = u.searchParams.get('symbol'), iv = u.searchParams.get('interval'), st = +u.searchParams.get('startTime');
    if (iv === '1h') { const d = iso(st), p = F.price[d]; return J([0, 1, 2].map(k => [st + k * 3600e3, String(p), String(p * 1.01), String(p * 0.99), String(p), '1', 0, '1'])); }
    const m = F.px[sym] || {}; return J(Object.keys(m).filter(d => Date.parse(d + 'T00:00:00Z') >= st && d <= F.cutoff).sort().slice(0, +u.searchParams.get('limit') || 1000).map(d => [Date.parse(d + 'T00:00:00Z'), '1', '1', '1', String(m[d]), '1', 0, '1']));
  }
  return {ok: false, status: 404, text: async () => '', json: async () => ({})};
};
