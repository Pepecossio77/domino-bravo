/* Manejo de cada pedido del juego. No depende de Firebase directamente: recibe un "store" (index.js usa la base real;
   las pruebas usan una base en memoria). Cada función recibe (st, uid, datos, ahora) y devuelve lo que ve el juego. */
'use strict';
const D = require('./data');
const W = require('./wallet');
const G = require('./game');

const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function fail(code, msg) { const e = new Error(msg || code); e.code = code; e.mp = msg || code; throw e; }
function newCode() { let c = ''; for (let i = 0; i < 6; i++) c += ABC[Math.floor(Math.random() * ABC.length)]; return c; }
function cleanCode(c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); }
function cleanAv(av) {
  if (!av || typeof av !== 'object') return null;
  const s = function (x) { return typeof x === 'string' ? x.slice(0, 24) : ''; };
  return { skin: s(av.skin), look: s(av.look), shirt: s(av.shirt) };
}
function cleanAlias(a) { a = String(a || '').trim().slice(0, 16); return a || 'Jugador'; }

/* ---------- Billetera ---------- */
async function walletGet(st, uid) {
  return st.walletTx(uid, function (w) { return { out: W.pub(w) }; });
}
async function applyFx(st, fx, now, code) {
  for (const f of fx) {
    try {
      const out = await st.walletTx(f.uid, function (w) {
        if (f.coins) w.coins = Math.max(0, w.coins + f.coins);
        if (f.pr) W.prApply(w, f.pr);
        if (f.orating) w.orating = Math.max(0, (w.orating == null ? 1000 : w.orating) + f.orating);
        if (f.ow) w.ow = (w.ow || 0) + f.ow;
        if (f.ol) w.ol = (w.ol || 0) + f.ol;
        const daily = f.daily ? W.daily(w, now) : 0;
        return { out: { daily: daily, w: W.pub(w) } };
      });
      if (f.code && code) await st.rtSet('og/' + code + '/res/' + f.uid, { daily: out.daily || 0 });
    } catch (e) { st.log('No pude aplicar un efecto', f, e && e.message); }
  }
}

/* ---------- Mesas en línea ---------- */
/* Corre una función sobre la mesa dentro de una transacción. fn devuelve { err } o { ok, fx }. */
async function runRoom(st, code, now, fn) {
  let res = null;
  const r = await st.rtTx('og/' + code, function (room) {
    if (room === null) { res = { err: 'mesa' }; return null; }
    room.players = room.players || {}; room.log = room.log || {}; room.hands = room.hands || {};
    res = fn(room);
    return res && res.err ? undefined : room;
  });
  if (!res) res = { err: 'mesa' };
  if (res.err || !r.committed) return res.err ? res : { err: 'ocupada' };
  const room = r.value, m = room.meta || {};
  if (res.fx && res.fx.length) await applyFx(st, res.fx, now, code);
  /* Índice de mesas activas para la limpieza cada 5 minutos. */
  const due = m.status === 'lobby' ? m.t + D.OL_WAIT : m.status === 'play' ? m.dl : null;
  await st.rtSet('olAct/' + code, due || null);
  if (m.status !== 'lobby') {
    const ptr = await st.rtGet('lobby/' + m.i);
    if (ptr && ptr.code === code) await st.rtTx('lobby/' + m.i, function (c) { if (c === null) return null; return c.code === code ? null : undefined; });
  }
  res.room = room;
  return res;
}
function fresh(ptr, now) { return !!(ptr && ptr.code && now - (ptr.t || 0) < D.OL_WAIT - 3000); }

async function olJoin(st, uid, d, now) {
  const i = Number(d && d.i), t = D.OL[i];
  if (!t) fail('invalid-argument', 'mesa');
  const info = { alias: cleanAlias(d.alias), av: cleanAv(d.av) };
  /* Se cobra la entrada al sentarse en la sala de espera; si cancela antes de empezar, se devuelve. */
  const ch = await st.walletTx(uid, function (w) {
    if (w.coins < t.e) return { out: { err: 'monedas' }, keep: true };
    if ((w.orating == null ? 1000 : w.orating) < t.r) return { out: { err: 'rating' }, keep: true };
    w.coins -= t.e;
    return { out: { pr: w.prestige || 0, or: w.orating == null ? 1000 : w.orating, coins: w.coins } };
  });
  if (ch.err) fail('failed-precondition', ch.err);
  info.pr = ch.pr; info.or = ch.or;
  for (let k = 0; k < 6; k++) {
    const ptr = await st.rtGet('lobby/' + i);
    if (fresh(ptr, now)) {
      const r = await runRoom(st, ptr.code, now, function (room) {
        if (!G.addPlayer(room, uid, info, now)) return { err: 'llena' };
        return { ok: true, fx: G.canStart(room, now) && Object.keys(room.players).length >= 4 ? G.start(room, now) : [] };
      });
      if (!r.err) return { code: ptr.code, coins: ch.coins };
      await st.rtTx('lobby/' + i, function (c) { if (c === null) return null; return c.code === ptr.code ? null : undefined; });
      continue;
    }
    const code = newCode();
    const made = await st.rtTx('og/' + code, function (cur) {
      if (cur !== null) return undefined;
      const room = G.mkRoom(i, now); G.addPlayer(room, uid, info, now); return room;
    });
    if (!made.committed) continue;
    const pt = await st.rtTx('lobby/' + i, function (c) { return fresh(c, now) ? undefined : { code: code, t: now }; });
    if (pt.committed) { await st.rtSet('olAct/' + code, now + D.OL_WAIT); return { code: code, coins: ch.coins }; }
    await st.rtSet('og/' + code, null); /* otro creó una mesa al mismo tiempo: me paso a esa */
  }
  await applyFx(st, [{ uid: uid, coins: t.e, why: 'devolucion' }], now);
  fail('unavailable', 'llena');
}
function needCode(d) { const c = cleanCode(d && d.code); if (c.length < 5) fail('invalid-argument', 'mesa'); return c; }
async function olMove(st, uid, d, now) {
  const code = needCode(d);
  const a = { n: d.n == null ? null : Number(d.n), t: Array.isArray(d.t) ? [Number(d.t[0]), Number(d.t[1])] : null, side: d.side, call: d.call, wait: !!d.wait, bet: d.bet };
  if (!a.t || ['L', 'R', 'F'].indexOf(a.side) < 0) fail('invalid-argument', 'jugada');
  const r = await runRoom(st, code, now, function (room) { return G.humanMove(room, uid, a, now); });
  if (r.err) return { err: r.err };
  return { ok: true };
}
async function olPoke(st, uid, d, now) {
  const code = needCode(d);
  const r = await runRoom(st, code, now, function (room) { return G.poke(room, now); });
  return r.err ? { err: r.err } : { ok: true };
}
async function olBack(st, uid, d, now) {
  const r = await runRoom(st, needCode(d), now, function (room) { return G.back(room, uid, now); });
  return r.err ? { err: r.err } : { ok: true };
}
async function olLeave(st, uid, d, now) {
  const r = await runRoom(st, needCode(d), now, function (room) { return G.leave(room, uid, now); });
  return r.err ? { err: r.err } : { ok: true };
}
/* Cada 5 minutos: empieza salas olvidadas y destraba partidas donde nadie avisa. */
async function sweep(st, now) {
  const act = (await st.rtGet('olAct')) || {};
  let n = 0;
  for (const code of Object.keys(act)) {
    const due = act[code];
    if (typeof due !== 'number' || due > now - 60000) continue;
    for (let k = 0; k < 8; k++) {
      const r = await runRoom(st, code, now, function (room) { return G.poke(room, now); });
      n++;
      if (r.err || !r.room || r.room.meta.status !== 'play' || !r.room.meta.dl || r.room.meta.dl > now - 60000) break;
    }
    const m = await st.rtGet('og/' + code + '/meta');
    if (!m || m.status === 'done' || m.status === 'closed') await st.rtSet('olAct/' + code, null);
  }
  return n;
}

/* ---------- Partidas con bots, premio diario, estilos y vueltas ---------- */
async function botEnd(st, uid, d, now) {
  return st.walletTx(uid, function (w) {
    const r = W.botResult(w, d || {}, now);
    if (r.err) return { out: { err: r.err, wait: r.wait, w: W.pub(w) }, keep: true };
    r.w = W.pub(w);
    return { out: r };
  });
}
async function dailyClaim(st, uid, d, now) {
  return st.walletTx(uid, function (w) { const b = W.daily(w, now); return { out: { daily: b, w: W.pub(w) }, keep: !b }; });
}
async function buyLook(st, uid, d) {
  const look = d && d.look, price = D.LOOK_PRICE[look];
  if (price == null) fail('invalid-argument', 'estilo');
  return st.walletTx(uid, function (w) {
    w.own = Array.isArray(w.own) ? w.own : [];
    if (price === 0 || w.own.indexOf(look) >= 0) return { out: { ok: true, w: W.pub(w) }, keep: true };
    if (w.coins < price) return { out: { err: 'monedas', w: W.pub(w) }, keep: true };
    w.coins -= price; w.own.push(look);
    return { out: { ok: true, w: W.pub(w) } };
  });
}
async function lapReset(st, uid) {
  return st.walletTx(uid, function (w) {
    if (!w.lapDone || w.laps >= D.NLAPS) return { out: { err: 'vuelta', w: W.pub(w) }, keep: true };
    w.prestige = 0; w.lapDone = false;
    return { out: { ok: true, w: W.pub(w) } };
  });
}

module.exports = { walletGet, olJoin, olMove, olPoke, olBack, olLeave, sweep, botEnd, dailyClaim, buyLook, lapReset, applyFx, runRoom };
