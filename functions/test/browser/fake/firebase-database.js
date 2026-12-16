import { call, sub } from './bridge.js';
export function getDatabase() { return {}; }
export function ref(db, path) { return { path: path || '' }; }
function snap(v, k) { return { key: k, val: function () { return v; }, exists: function () { return v != null; } }; }
export function onValue(r, cb, err) {
  if (r.path === '.info/serverTimeOffset') { setTimeout(function () { cb(snap(window.__OFFSET || 0)); }, 5); return function () {}; }
  if (r.path === '.info/connected') { setTimeout(function () { cb(snap(true)); }, 5); return function () {}; }
  const f = function (v) { cb(snap(v)); }; f.err = err; return sub('rt', r.path, f);
}
export function onChildAdded(r, cb) {
  const seen = new Set();
  return sub('rt', r.path, function (v) {
    if (!v) return;
    Object.keys(v).sort(function (a, b) { return a - b; }).forEach(function (k) { if (v[k] != null && !seen.has(k)) { seen.add(k); cb(snap(v[k], k)); } });
  });
}
export async function get(r) { const x = await call('rtGet', { path: r.path }); if (x && x.err) throw new Error(x.err); return snap(x && x.v); }
export async function set(r, v) { const x = await call('rtSet', { path: r.path, v: v }); if (x && x.err) throw new Error(x.err); }
export async function update(r, o) { for (const k of Object.keys(o)) await set({ path: r.path + '/' + k }, o[k]); }
export function onDisconnect(r) { return { set: function (v) { return call('onDisc', { path: r.path, v: v }); } }; }
export async function runTransaction() { throw new Error('no usado en la prueba'); }
