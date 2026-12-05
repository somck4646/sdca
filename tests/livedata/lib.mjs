// shared helpers for the live-data job tests (plain node, no deps)
import fs from 'node:fs'; import path from 'node:path'; import {fileURLToPath} from 'node:url';
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
let pass = 0, fail = 0;
export const ok = (c, m) => { if (c) { pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
export const done = name => { console.log((fail ? 'FAIL ' : 'PASS ') + name + ' (' + pass + ' ok, ' + fail + ' failed)'); if (fail) process.exit(1); };
export const DAY = 864e5, iso = ms => new Date(ms).toISOString().slice(0, 10), ms = d => Date.parse(d + 'T00:00:00Z');
export const addDays = (d, n) => iso(ms(d) + n * DAY);
export const tmpdir = p => fs.mkdtempSync(path.join('/tmp', p));
// structural schema: same keys at every level, same value kinds; arrays compared by element kind (number|null|string)
export function schema(o, p = '') {
  if (Array.isArray(o)) { const k = new Set(o.map(x => x === null ? 'null' : typeof x)); return {[p]: 'array<' + [...k].sort().join('|') + '>'}; }
  if (o && typeof o === 'object') { const out = {}; for (const k of Object.keys(o)) Object.assign(out, schema(o[k], p + '.' + (/^\d+$/.test(k) ? '#' : k))); out[p] = 'object'; return out; }
  return {[p]: o === null ? 'null' : typeof o};
}
