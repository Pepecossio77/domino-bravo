import { call, sub } from './bridge.js';
export function getFirestore() { return {}; }
export function doc(db, col, id) { return { path: col + '/' + id }; }
function snap(v) { return { exists: function () { return v != null; }, data: function () { return v; } }; }
export async function getDoc(r) { return snap(await call('fsGet', { path: r.path })); }
export async function setDoc(r, v) { const x = await call('fsSet', { path: r.path, v: v }); if (x && x.err) throw new Error(x.err); }
export function serverTimestamp() { return Date.now(); }
export function onSnapshot(r, cb, err) { const f = function (v) { cb(snap(v)); }; f.err = err; return sub('fs', r.path, f); }
