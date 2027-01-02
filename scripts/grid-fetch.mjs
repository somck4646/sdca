// GRID proxy — data fetch. Downloads the full free history of every input the GRID proxy uses (FRED + Yahoo) and returns
// {series:{ID:{src, d:[YYYY-MM-DD], v:[number]}}, log:[...]}. A failed series is logged and left out (the model drops it).
// Used by scripts/grid.mjs (daily job). `node scripts/grid-fetch.mjs out.json` writes the raw download (for research).
import fs from 'node:fs';
import {parseFred, parseYahoo} from './pm-data.mjs';

const UA = {'User-Agent': 'Mozilla/5.0 (GRID proxy; github.com/somck4646/sdca)'};
// macro (Bottom-Up GRID)
export const FRED_MACRO = ['GDPC1', 'PCEPILFE', 'CPIAUCSL', 'GDPNOW', 'WEI'];
// daily markets on FRED (long histories)
export const FRED_DAILY = ['VIXCLS', 'DGS2', 'DGS10', 'DGS30', 'DFII10', 'T10YIE', 'BAMLH0A0HYM2', 'BAMLC0A0CM', 'DTWEXBGS',
  'DCOILBRENTEU', 'DEXUSAL', 'DEXUSEU', 'DEXUSUK', 'DEXSZUS', 'DEXCHUS', 'DEXJPUS', 'NASDAQCOM'];
// daily markets on Yahoo
export const YAHOO = ['^GSPC', '^NDX', '^RUT', '^N225', '^STOXX50E', '000001.SS', 'EEM', '^MOVE', 'DX-Y.NYB', 'GC=F', 'HG=F',
  'DBA', 'DBB', 'DBP', 'HYG', 'LQD', 'IEF', 'BTC-USD'];

async function get(url, json) {
  let err;
  for (let k = 0; k < 3; k++) {
    try { const r = await fetch(url, {headers: UA, signal: AbortSignal.timeout(60000)});
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return json ? await r.json() : await r.text(); }
    catch (e) { err = e; await new Promise(r => setTimeout(r, 3000 * (k + 1))); }
  }
  throw err;
}
const pack = (src, pairs) => ({src, d: pairs.map(p => p[0]), v: pairs.map(p => p[1])});

export async function fetchAll() {
  const series = {}, log = [];
  for (const id of [...FRED_MACRO, ...FRED_DAILY]) {
    try { const p = parseFred(await get(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}`));
      if (p.length < 20) throw new Error('only ' + p.length + ' observations'); series[id] = pack('FRED', p); }
    catch (e) { log.push('FRED ' + id + ' failed: ' + e.message); }
  }
  const p2 = Math.floor(Date.now() / 1000) + 86400;
  for (const t of YAHOO) {
    let done = false;
    for (const h of ['query1', 'query2']) {
      if (done) break;
      try { const {closes} = parseYahoo(await get(`https://${h}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(t)}?interval=1d&includePrePost=false&period1=315532800&period2=${p2}`, true));
        const p = Object.entries(closes).sort((a, b) => (a[0] < b[0] ? -1 : 1));
        if (p.length < 20) throw new Error('only ' + p.length + ' closes');
        series[t] = pack('Yahoo', p); done = true; }
      catch (e) { if (h === 'query2') log.push('Yahoo ' + t + ' failed: ' + e.message); }
    }
  }
  return {fetched: new Date().toISOString(), series, log};
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = await fetchAll();
  fs.writeFileSync(process.argv[2] || 'grid_raw.json', JSON.stringify(out));
  console.log(Object.entries(out.series).map(([k, s]) => `${k} ${s.src} ${s.d[0]}..${s.d.at(-1)} n=${s.d.length}`).join('\n'));
  console.log(out.log.join('\n') || 'no failures');
}
