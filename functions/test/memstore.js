/* Base en memoria que imita la base en tiempo real y la billetera de Firestore (para pruebas). */
'use strict';
const W = require('../wallet');
function norm(v) {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v)) v = Object.assign({}, v);
  if (typeof v !== 'object') return v;
  const o = {};
  Object.keys(v).forEach(function (k) { const x = norm(v[k]); if (x !== null) o[k] = x; });
  const ks = Object.keys(o);
  if (!ks.length) return null;
  /* Como Firebase: un objeto con llaves 0..n se lee como lista. */
  if (ks.every(function (k) { return /^\d+$/.test(k); })) {
    const max = Math.max.apply(null, ks.map(Number));
    if (max < 2 * ks.length) { const a = []; ks.forEach(function (k) { a[+k] = o[k]; }); for (let i = 0; i < a.length; i++) if (a[i] === undefined) a[i] = null; return a; }
  }
  return o;
}
function mk() {
  const root = {}, wallets = {}, users = {}, listeners = [];
  function parts(p) { return p.split('/').filter(Boolean); }
  function get(p) { let n = root; for (const k of parts(p)) { if (n == null || typeof n !== 'object') return null; n = n[k]; } return n === undefined ? null : JSON.parse(JSON.stringify(n)); }
  function set(p, v) {
    const ks = parts(p); let n = root;
    for (let i = 0; i < ks.length - 1; i++) { if (n[ks[i]] == null || typeof n[ks[i]] !== 'object') n[ks[i]] = {}; n = n[ks[i]]; }
    const x = norm(JSON.parse(JSON.stringify(v === undefined ? null : v)));
    if (x === null) delete n[ks[ks.length - 1]]; else n[ks[ks.length - 1]] = x;
    listeners.forEach(function (f) { f(p); });
  }
  const st = {
    root: root, wallets: wallets, users: users, listeners: listeners, get: get, set: set,
    log: function () { console.warn.apply(console, arguments); },
    rtGet: async function (p) { return get(p); },
    rtSet: async function (p, v) { set(p, v); },
    rtTx: async function (p, fn) {
      const cur = get(p);
      /* Como el SDK de servidor: la primera vez puede llamar con null aunque haya datos. */
      if (cur !== null) { const first = fn(null); if (first === undefined) return { committed: false, value: cur }; }
      const nv = fn(cur === null ? null : get(p));
      if (nv === undefined) return { committed: false, value: get(p) };
      set(p, nv);
      return { committed: true, value: get(p) };
    },
    walletTx: async function (uid, fn) {
      let w, fresh = false;
      if (wallets[uid]) w = Object.assign(W.defWallet(), JSON.parse(JSON.stringify(wallets[uid])));
      else { w = W.fromSaved(users[uid] || null); fresh = true; }
      const r = fn(w) || {};
      if (!r.keep || fresh) wallets[uid] = JSON.parse(JSON.stringify(w));
      return r.out;
    }
  };
  return st;
}
module.exports = { mk: mk, norm: norm };
