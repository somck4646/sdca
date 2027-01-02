// The GRID page renders grid.json without errors (stub DOM; synthetic build from test_grid's generator is not reused —
// a small build from scripts/grid.mjs on generated data is enough to exercise every section).
import fs from 'node:fs'; import vm from 'node:vm'; import assert from 'node:assert/strict';
const html = fs.readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const i0 = html.indexOf('<div class="page" id="page-grid">'); assert.ok(i0 > 0, 'GRID page present');
assert.ok(html.includes(`onclick="showPage('grid'); GRIDP.show();">GRID</button>`), 'nav button present');
const js = html.slice(html.indexOf('<script>', i0) + 8, html.indexOf('</script>', i0));
const els = {}; const document = {getElementById: id => (els[id] = els[id] || {innerHTML: '', textContent: ''})};
const ctx = vm.createContext({document, fetch: async () => ({ok: true, json: async () => out}), console});
const {build} = await import('../../scripts/grid.mjs');
// tiny synthetic dataset
const S = {}; const iso = t => new Date(t).toISOString().slice(0, 10); let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5);
const q = {d: [], v: []}; let l = 100; for (let y = 1990; y <= 2026; y++) for (let k = 0; k < 4; k++) { if (y === 2026 && k > 2) break; l *= 1.005 + 0.004 * Math.sin(y + k); q.d.push(`${y}-${String(k * 3 + 1).padStart(2, '0')}-01`); q.v.push(l); }
const p = {d: [], v: []}; let x = 50; for (let y = 1990; y <= 2026; y++) for (let m = 1; m <= 12; m++) { if (y === 2026 && m > 10) break; x *= 1.002 + 0.001 * Math.sin(y * 3 + m / 2); p.d.push(`${y}-${String(m).padStart(2, '0')}-01`); p.v.push(x); }
S.GDPC1 = q; S.PCEPILFE = p; S.CPIAUCSL = p;
const {MARKETS} = await import('../../scripts/grid.mjs');
for (const M of MARKETS) { const d = [], v = []; let y = M.k === 'diff' ? 3 : 100; for (let t = Date.parse('1995-01-02'); t <= Date.parse('2026-12-18'); t += 864e5) { const w = new Date(t).getUTCDay(); if (!w || w === 6) continue; y = M.k === 'diff' ? y + rnd() * 0.05 : y * Math.exp(rnd() * 0.02); d.push(iso(t)); v.push(y); } S[M.id] = {d, v}; }
const out = build({series: S, log: ['test note']}, Date.parse('2026-12-20'));
vm.runInContext(js + ';globalThis.GRIDP = GRIDP;', ctx);
await ctx.GRIDP.show();
const body = els['grd-body'].innerHTML;
for (const frag of ['RISK MATRIX VOTES TODAY', 'MARKET REGIME HISTORY', 'BOTTOM-UP MACRO REGIME', 'RISK MATRIX · MARKETS', 'CONTEXT-ONLY BACKTESTS', 'Days to recover max DD', 'Upside capture', '<svg']) assert.ok(body.includes(frag), 'missing: ' + frag);
assert.ok(els['grd-asof'].textContent.startsWith('Market data to'));
console.log('GRID page test: ok (' + Math.round(body.length / 1024) + ' KB rendered)');
