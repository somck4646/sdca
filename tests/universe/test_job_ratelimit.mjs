// L1: a request that is rate-limited (HTTP 429 / 418) on every try fails with a real error ("rate limited"), not
// `throw undefined`, so the job's log says why it failed.
const {getJSON, WAIT} = await import('../../scripts/universe.mjs');
WAIT.rateLimit = 1; WAIT.retry = 1;
let pass = 0, fail = 0; const ok = (c, m) => { if(c){ pass++; console.log('  ok   ' + m); } else { fail++; console.log('  FAIL ' + m); } };
for(const st of [429, 418]){
  let n = 0; globalThis.fetch = async () => { n++; return {ok: false, status: st, json: async () => ({})}; };
  let e = null; try{ await getJSON('https://example.invalid/x'); }catch(x){ e = x; }
  ok(e instanceof Error && /HTTP \d+ \(rate limited\)/.test(e.message) && n === 4, st + ' on every try → Error "' + (e && e.message) + '" after ' + n + ' tries');
}
let k = 0; globalThis.fetch = async () => (++k < 3 ? {ok: false, status: 429, json: async () => ({})} : {ok: true, status: 200, json: async () => ({fine: 1})});
ok((await getJSON('https://example.invalid/y')).fine === 1, 'recovers when the limit lifts');
console.log((fail ? 'FAILED' : 'PASSED') + ' job rate limit: ' + pass + ' ok, ' + fail + ' fail'); if(fail) process.exitCode = 1;
