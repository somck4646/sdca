// pm_data.json (seed) has exactly window.PM_DATA's schema and content; only meta gains built (ISO) / lastDate /
// provisional / warnings / update. The NYSE calendar in scripts/pm-data.mjs reproduces every PM_DATA date 2004–2026.
import fs from 'node:fs'; import path from 'node:path';
import {ROOT, ok, done, schema, ms, iso} from './lib.mjs';
const M = await import(path.join(ROOT, 'scripts/pm-data.mjs'));
const E = M.extractEmbedded(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'));
const F = JSON.parse(fs.readFileSync(path.join(ROOT, 'pm_data.json'), 'utf8'));
const NEW_META = ['lastDate', 'provisional', 'warnings', 'update'];
const sE = schema(E), sF = schema(F);
const extra = Object.keys(sF).filter(k => !(k in sE)), missing = Object.keys(sE).filter(k => !(k in sF)), diffT = Object.keys(sE).filter(k => k in sF && sE[k] !== sF[k]);
ok(!missing.length, 'every PM_DATA key is in pm_data.json' + (missing.length ? ' — missing ' + missing.join(', ') : ''));
ok(extra.every(k => NEW_META.some(m => k === '.meta.' + m || k.startsWith('.meta.' + m + '.'))), 'only meta.lastDate/provisional/warnings/update added (' + extra.join(', ') + ')');
ok(!diffT.length, 'same value kinds everywhere' + (diffT.length ? ': ' + diffT.map(k => k + ' ' + sE[k] + '≠' + sF[k]).join(', ') : ''));
ok(JSON.stringify(Object.keys(F)) === JSON.stringify(Object.keys(E)), 'top-level key order identical: ' + Object.keys(E).join(','));
const strip = o => JSON.stringify({...o, meta: {...o.meta, built: 0, ...Object.fromEntries(NEW_META.map(k => [k, undefined]))}});
ok(strip(F) === strip(E), 'seed content equals the embedded PM_DATA (all arrays, dividends, proxyReport, sources)');
ok(/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(F.meta.built) && F.meta.lastDate === E.dates[E.dates.length - 1] && F.meta.last === F.meta.lastDate, 'meta.built is ISO; meta.lastDate = meta.last = ' + F.meta.lastDate);
ok(F.meta.provisional.AUDUSD === '2026-10-19' && F.meta.provisional.rfAUD === '2026-09-01' && F.meta.provisional.rfUSD === '2026-10-19',
  'provisional tails detected: AUDUSD from 2026-10-19 (5-dp Yahoo values), rfAUD from 2026-09-01 (Aug last published), rfUSD last 5 days');
ok(M.validateShape(F).length === 0, 'seed passes the shape check');
// calendar
const S = new Set(E.dates); const exp = [];
for (let t = ms(E.dates[0]); t <= ms(E.dates[E.dates.length - 1]); t += 864e5) { const d = iso(t); if (M.isTradingDay(d)) exp.push(d); }
const miss = exp.filter(d => !S.has(d)), xtra = E.dates.filter(d => !M.isTradingDay(d));
ok(!miss.length && !xtra.length && exp.length === E.dates.length, 'NYSE calendar = PM_DATA dates exactly (' + exp.length + ' days 2004-11-18..2026-10-23)' + (miss.length + xtra.length ? ' missing ' + miss.slice(0, 5) + ' extra ' + xtra.slice(0, 5) : ''));
ok(!M.isTradingDay('2026-11-26') && M.isTradingDay('2026-11-27') && !M.isTradingDay('2026-12-25') && !M.isTradingDay('2027-01-01') && !M.isTradingDay('2027-06-18') && !M.isTradingDay('2027-12-24') && M.isTradingDay('2027-12-31'),
  'future holidays: Thanksgiving 2026, Christmas 2026, New Year 2027, Juneteenth 2027 (observed Fri 18th), Christmas 2027 (observed Fri 24th); 2027-12-31 trades (2028-01-01 is a Saturday)');
// BTC alignment rules the job mirrors
const add = (s, n) => iso(ms(s) + n * 864e5); const bd = {}; E.BTCd.P.forEach((v, i) => { bd[add(E.BTCd.start, i)] = v; });
ok(E.dates.every((d, i) => E.BTC.P[i] == null || E.BTC.P[i] === bd[d]), 'PM_DATA.BTC.P[t] = BTCd of the same calendar date (rule the job uses)');
done('test_pm_seed_schema');
