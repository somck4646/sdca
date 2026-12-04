// D: pm_data.json replaces the embedded PM_DATA when valid and at least as new; re-init on a newer file; as-of dates shown
const {full, F, t, settle, end} = require('./lib.js');
(async () => {
  const real = F.pmData();
  // build a 'newer' file from the embedded snapshot (+1 synthetic US session) so the test does not depend on the seed's date
  const g0 = await full({files: {'pm_data.json': null}});
  const emb = JSON.parse(g0.run('JSON.stringify(window.PM_DATA)'));
  t('missing file: embedded kept', g0.run('LIVE.state().pm.src') === 'embedded' && /404/.test(g0.run('LIVE.state().pm.err')));
  t('validator accepts the embedded schema', g0.run(`LIVE.pmValid(${JSON.stringify(emb)}, window.PM_DATA)`) === null);
  if(real) t('validator accepts the Team DATA seed', g0.run(`LIVE.pmValid(${JSON.stringify(real)}, window.PM_DATA)`) === null, g0.run(`LIVE.pmValid(${JSON.stringify(real)}, window.PM_DATA)`));
  const bad = JSON.parse(JSON.stringify(emb)); bad.VT.P.pop();
  t('validator rejects a misaligned series', /VT\.P not aligned/.test(g0.run(`LIVE.pmValid(${JSON.stringify(bad)}, window.PM_DATA)`)));
  const newer = JSON.parse(JSON.stringify(emb)), add = '2026-10-26';
  newer.dates.push(add); for(const k of ['GLDM', 'VT', 'REET', 'VNQ', 'TLT', 'BTC']){ newer[k].P.push(newer[k].P.at(-1)*1.01); newer[k].src.push(0); }
  for(const k of ['AUDUSD', 'rfUSD', 'rfAUD']) newer[k].push(newer[k].at(-1)); newer.meta = Object.assign({}, newer.meta, {last: add, lastDate: add, built: '2026-10-27T00:45:00Z'});
  const g = await full({files: {'pm_data.json': newer}});
  t('newer file used', g.run('LIVE.state().pm.src') === 'pm_data.json' && g.run('PM_DATA.meta.lastDate') === add);
  g.run("showPage('pm'); PM.show()"); await g.tick(300);
  t('PM engine on the file', g.run('PM._state().D && PM._state().D.dates ? PM._state().D.dates.at(-1) : null') === add, g.run('PM._state().D && PM._state().D.dates && PM._state().D.dates.at(-1)'));
  t('as-of shown', new RegExp(add).test(g.__els['pm-asof'].innerHTML), g.__els['pm-asof'].innerHTML);
  // a newer file arriving later re-initialises the PM engine
  const newer2 = JSON.parse(JSON.stringify(newer)), add2 = '2026-10-27'; newer2.dates.push(add2); for(const k of ['GLDM', 'VT', 'REET', 'VNQ', 'TLT', 'BTC']){ newer2[k].P.push(newer2[k].P.at(-1)); newer2[k].src.push(0); }
  for(const k of ['AUDUSD', 'rfUSD', 'rfAUD']) newer2[k].push(newer2[k].at(-1)); newer2.meta.lastDate = newer2.meta.last = add2;
  g.run(`globalThis.__f2 = ${JSON.stringify(newer2)}; const _f = fetch; fetch = async (u, o) => /pm_data\\.json/.test(String(u)) ? {ok: true, status: 200, json: async () => __f2} : _f(u, o);`);
  await settle(g, g.run('LIVE.pmLoad(true)')); await g.tick(200);
  t('re-init on a newer file', g.run('PM._state().D.dates.at(-1)') === add2 && g.run('PM_DATA.meta.lastDate') === add2);
  // an older file never replaces newer data
  const older = JSON.parse(JSON.stringify(emb)); older.dates.pop(); for(const k of ['GLDM', 'VT', 'REET', 'VNQ', 'TLT', 'BTC']){ older[k].P.pop(); older[k].src.pop(); } for(const k of ['AUDUSD', 'rfUSD', 'rfAUD']) older[k].pop(); older.meta.lastDate = older.meta.last = older.dates.at(-1);
  const g2 = await full({files: {'pm_data.json': older}});
  t('older file ignored', g2.run('LIVE.state().pm.src') === 'embedded');
  t('no errors', !g.__errs.length && !g2.__errs.length, g.__errs.concat(g2.__errs));
  end('pm_data.json (D)');
})();
