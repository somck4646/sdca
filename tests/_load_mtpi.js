// Loads the MTPI script block of ../index.html (the block containing `const ACTUAL_MTPI_DATA`)
// into a stubbed browser-like vm context. No network. Returns the context; use ctx.run(expr) to
// evaluate expressions against the block's top-level (const/let/function) bindings.
const fs = require('fs'), vm = require('vm'), path = require('path');
module.exports = function load(opts = {}) {
  const html = fs.readFileSync(opts.html || process.env.MTPI_HTML || path.join(__dirname, '..', 'index.html'), 'utf8');
  const re = /<script[^>]*>([\s\S]*?)<\/script>/g; let m, src = null;
  while ((m = re.exec(html))) if (m[1].includes('const ACTUAL_MTPI_DATA')) { src = m[1]; break; }
  if (!src) throw new Error('MTPI block not found');
  const el = () => new Proxy(function () {}, { get: (t, k) => k === 'style' || k === 'dataset' || k === 'classList' ? new Proxy({}, { get: () => () => {}, set: () => true }) : k === 'querySelectorAll' ? () => [] : k === 'value' ? '' : k === 'parentElement' ? null : k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : typeof k === 'string' ? el() : undefined, set: () => true, apply: () => el() });
  const store = Object.assign({}, opts.storage || {});
  const g = { console: opts.quiet === false ? console : { log() {}, warn() {}, error() {} }, Math, Date, JSON, Promise,
    setTimeout: (f, ms) => setTimeout(() => { try { f(); } catch (e) {} }, Math.min(ms || 0, 5)), clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    document: { getElementById: () => el(), querySelectorAll: () => [], querySelector: () => el(), createElement: () => el(), readyState: 'complete', addEventListener() {} },
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } },
    fetch: opts.fetch || (() => Promise.reject(new Error('no net'))), AbortController: class { constructor() { this.signal = {}; } abort() {} },
    Map, Set, Array, Object, Number, String, isFinite, isNaN, parseFloat, parseInt, Error, Infinity, NaN, Event: class { constructor(t) { this.type = t; } },
    LightweightCharts: { createChart: () => el(), CrosshairMode: {} } };
  g.window = g; g.addEventListener = () => {}; g.globalThis = g; g.__store = store;
  vm.createContext(g);
  const body = opts.noInit ? src.replace(/\ninit\(\);\s*$/, '\n') : src;
  vm.runInContext(body, g, { filename: 'mtpi_block.js' });
  g.run = (code) => vm.runInContext(code, g);
  return g;
};
