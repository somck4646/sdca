// Deterministic Binance klines mock: N daily bars per symbol up to and INCLUDING today's in-progress bar.
// opts.fail = set of symbols that return HTTP errors on every host (and CryptoCompare).
module.exports = function mockFetch(opts = {}) {
  const N = opts.days || 1300, DAY = 864e5, today0 = Math.floor(Date.now() / DAY) * DAY;
  const fail = new Set(opts.fail || []);
  const series = {};
  const gen = (sym) => { if (series[sym]) return series[sym]; let seed = [...sym].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) % 2147483647 || 1;
    const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647; let p = 100 + 50 * r(); const rows = [];
    for (let i = N - 1; i >= 0; i--) { const t = today0 - i * DAY, o = p; p = p * Math.exp((r() - 0.5) * 0.06); const h = Math.max(o, p) * (1 + 0.01 * r()), l = Math.min(o, p) * (1 - 0.01 * r()), v = 1000 + 1000 * r();
      rows.push([t, String(o), String(h), String(l), String(p), String(v), t + DAY - 1, String(v * p), 1, '0', '0', '0']); }
    return (series[sym] = rows); };
  const f = (url) => {
    const m = /symbol=([A-Z]+)&.*endTime=(\d+)/.exec(url);
    const ok = (b) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(b) });
    const bad = () => Promise.resolve({ ok: false, status: 451, json: () => Promise.resolve({}) });
    if (m) { if (fail.has(m[1])) return bad(); const end = +m[2]; const rows = gen(m[1]).filter(k => k[0] <= end); return ok(rows.slice(-1000)); }
    if (/cryptocompare/.test(url)) { const s = /fsym=([A-Z]+)/.exec(url)[1] + 'USDT'; if (fail.has(s)) return ok({ Response: 'Error', Message: 'mock fail' });
      return ok({ Response: 'Success', Data: { Data: gen(s).map(k => ({ time: k[0] / 1000, open: +k[1], high: +k[2], low: +k[3], close: +k[4], volumefrom: +k[5], volumeto: +k[7] })) } }); }
    return bad();
  };
  f.series = series; f.gen = gen;
  return f;
};
