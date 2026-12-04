// The Universe card shows the Robustness Factory results for the current spec from universe_robustness.json: verdict,
// summary (score / class / strict pass) with green / yellow / red marks, top-coin dependence, deflated Sharpe, and the
// stress / exchange / timeframe / parameter tables. The committed JSON matches the factory's own output files.
const fs = require('fs'), path = require('path'); const {page, ROOT} = require('./lib.js'); const A = require('../review/assert.js');
const J = JSON.parse(fs.readFileSync(path.join(ROOT, 'universe_robustness.json'), 'utf8'));
(async () => {
  A.ok(J.verdict === 'FAIL (strict) — 1st class C of V on 3/4 tests' && J.date === '2026-12-04' && /^[0-9a-f]{8}$/.test(J.specHash), 'JSON: verdict, date, spec hash');
  A.ok(J.summary.length === 5 && J.stress.length === 6 && J.parameters.length === 13 && J.exchange.cols.length === 6 && J.timeframe.cols.length === 6, 'JSON: summary 5, stress 6, parameters 13, exchange 6 venues, timeframe 6 starts');
  A.ok(J.withoutTop.coins.join() === 'ZEC,DOGE' && J.deflatedSharpe.dsr > 0 && J.deflatedSharpe.trials > 0, 'JSON: without ZEC / ZEC+DOGE, deflated Sharpe ' + J.deflatedSharpe.dsr + ' (' + J.deflatedSharpe.trials + ' trials)');
  const ev = '/home/claude/factory/results/evaluation.csv';
  if(fs.existsSync(ev)){ const rows = fs.readFileSync(ev, 'utf8').trim().split('\n').slice(1).map(l => l.split(','));
    A.ok(rows.every((r, i) => J.summary[i].score === r[1] && J.summary[i].cls === r[2]), 'JSON summary scores / classes = factory evaluation.csv'); }
  const g = await page({mode: 'Dynamic'}); g.run('RSPS.univ.render()');
  const b = (g.__els['univ-body'] || {}).innerHTML || '';
  A.ok(/ROBUSTNESS FACTORY/.test(b) && /Verdict: FAIL \(strict\) — 1st class C of V on 3\/4 tests/.test(b), 'card: title and red verdict');
  A.ok(J.summary.every(x => b.includes(x.test.replace(/&/g, '&amp;')) && b.includes(x.score)), 'card: every summary test with its score');
  A.ok(/var\(--green\)/.test(b) && /var\(--gold\)/.test(b) && /var\(--red\)/.test(b), 'card: green / yellow / red marks');
  A.ok(/without ZEC \+ DOGE/.test(b) && /Deflated Sharpe ratio/.test(b) && /Stress test/.test(b) && /Exchange test/.test(b) && /Timeframe test/.test(b) && /Parameter test/.test(b), 'card: top-coin dependence, DSR, stress / exchange / timeframe / parameter tables');
  A.ok(!/measured on a different spec/.test(b), 'card: spec matches the universe config (no mismatch note)');
  const c = await page({mode: 'Dynamic', extra: {config: {N: 25}}}); c.run('RSPS.univ.render()');
  A.ok(/measured on a different spec/.test((c.__els['univ-body'] || {}).innerHTML || ''), 'card: a different universe spec is flagged');
  const d = await page({mode: 'Dynamic', noRob: true}); d.run('RSPS.univ.render()');
  A.ok(!/ROBUSTNESS FACTORY/.test((d.__els['univ-body'] || {}).innerHTML || '') && d.run('RSPS.univ.state()').eff === 'Dynamic', 'no robustness file: card omitted, nothing else affected');
  A.done('test_robustness_card');
})().catch(e => { console.error(e); process.exit(1); });
