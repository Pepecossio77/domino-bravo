// Puente común de los módulos falsos de Firebase: habla con Node por window.__fbcall y recibe cambios por window.__fbpush.
const subs = new Map(); let nid = 1;
window.__fbpush = function (id, v) { const f = subs.get(id); if (f) f(v); };
export function call(op, a) { return window.__fbcall(op, JSON.stringify(a || {})).then(function (r) { return r == null ? null : JSON.parse(r); }); }
export function sub(kind, path, cb) {
  const id = nid++; subs.set(id, cb);
  call('sub', { id: id, kind: kind, path: path }).then(function (r) { if (r && r.err) { const f = subs.get(id); subs.delete(id); if (cb.err) cb.err(new Error(r.err)); } });
  return function () { subs.delete(id); call('unsub', { id: id }); };
}
