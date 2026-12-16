/* Mesa en línea con servidor (16 dic 2026). Funciones puras sobre el nodo og/{código} de la base:
   { meta, players, log, hands, srv }. Nadie aparte del servidor conoce las fichas de los demás.
   - srv.j (texto JSON, privado): mano completa, puntaje, asientos, quién se fue, etc.
   - log/{n} (texto JSON, lo leen todos): lo que pasa en la mesa, con la hora "at" en que cada aparato debe mostrarlo.
     Los bots y los pases se calculan de una vez con su hora futura; así el servidor no tiene que esperar.
   - hands/{uid} (texto JSON, solo lo lee su dueño): sus fichas de la mano actual.
   Devuelven una lista de efectos (cobros, premios, prestigio) que index.js aplica después en la billetera. */
'use strict';
const E = require('./engine');
const D = require('./data');
const W = require('./wallet');

function shuffle(a, rnd) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
function olPrize(e) { return Math.round(e * 2 * 0.9); }
function srvGet(room) { return room.srv && room.srv.j ? JSON.parse(room.srv.j) : null; }
function srvPut(room, s) { room.srv = { j: JSON.stringify(s) }; }
function count(room) { return Object.keys(room.players || {}).length; }

function mkRoom(i, now) {
  const t = D.OL[i];
  return { meta: { i: i, entry: t.e, lvl: t.lvl, status: 'lobby', t: now, clock: D.OL_CLOCK }, players: {} };
}
function addPlayer(room, uid, info, now) {
  if (!room || !room.meta || room.meta.status !== 'lobby') return false;
  room.players = room.players || {};
  if (room.players[uid]) return true;
  if (count(room) >= 4) return false;
  room.players[uid] = { alias: String(info.alias || 'Jugador').slice(0, 16), av: info.av || null, pr: info.pr || 0, or: info.or || 1000, t: now, on: true };
  return true;
}
function removePlayer(room, uid) {
  if (!room || !room.meta || room.meta.status !== 'lobby' || !room.players || !room.players[uid]) return false;
  delete room.players[uid];
  if (!count(room)) room.meta.status = 'closed';
  return true;
}
function canStart(room, now) {
  return room && room.meta && room.meta.status === 'lobby' && count(room) > 0 && (count(room) >= 4 || now - room.meta.t >= D.OL_WAIT);
}

/* ---------- Empezar ---------- */
function start(room, now, rnd) {
  rnd = rnd || Math.random;
  const fx = [], m = room.meta, pl = room.players || {};
  let list = Object.keys(pl).sort(function (a, b) { return (pl[a].t || 0) - (pl[b].t || 0) || (a < b ? -1 : 1); }).slice(0, 4);
  /* Quien cerró la página antes de empezar no se sienta: se le devuelve la entrada. */
  list.filter(function (u) { return pl[u].on === false; }).forEach(function (u) { fx.push({ uid: u, coins: m.entry, why: 'devolucion' }); delete pl[u]; });
  list = list.filter(function (u) { return pl[u]; });
  if (!list.length) { m.status = 'closed'; return fx; }
  shuffle(list, rnd);
  const pool = shuffle(D.LV_BOTS[m.lvl].slice(), rnd), seats = {}, hum = {};
  for (let s = 0; s < 4; s++) {
    if (list[s]) { seats[s] = { u: list[s] }; hum[list[s]] = { s: s, or0: pl[list[s]].or || 1000, pr: pl[list[s]].pr || 0, prd: 0, strikes: 0, auto: false, left: false }; }
    else seats[s] = { b: pool.shift() };
  }
  m.status = 'play'; m.seats = seats; m.match = 1;
  const S = { seats: seats, hum: hum, scores: [0, 0], hn: 0, H: null, n: 0, turnAt: now };
  room.log = room.log || {}; room.hands = room.hands || {};
  deal(room, S, now, true, rnd);
  advance(room, S, now, fx, rnd);
  srvPut(room, S);
  return fx;
}

/* ---------- Piezas ---------- */
function push(room, S, entry) { room.log[S.n] = JSON.stringify(entry); S.n++; }
function pubSt(H) { return { turn: H.turn, over: H.over || null, calls: H.calls || [], waits: H.waits || [], waitUsed: H.waitUsed || {} }; }
function humAt(S, p) { const st = S.seats[p]; return st && st.u ? S.hum[st.u] : null; }
function deal(room, S, at, first, rnd) {
  const prev = S.H;
  S.hn++;
  const H = E.newHand(first ? 0 : (prev.starter + 1) % 4, first, rnd);
  S.H = H; S.turnAt = at;
  push(room, S, { k: 'deal', at: at, hn: S.hn, st: H.starter, six: !!first, sc: S.scores.slice() });
  Object.keys(S.hum).forEach(function (u) { room.hands[u] = JSON.stringify({ hn: S.hn, t: H.hands[S.hum[u].s] }); });
}
/* Prestigio de los cantos (mismas cuentas que applyEvents del juego). Solo para personas que siguen en la mesa. */
function prEvents(room, S, ev) {
  ev.forEach(function (e) {
    const d = {};
    if (e.type === 'call') { if (e.hit) d[e.caller] = 1; else { d[e.caller] = -1; d[e.target] = 1; } }
    else if (e.type === 'wait') d[e.caller] = e.hit ? 3 : -1;
    else if (e.type === 'bet') { if (!e.waived) d[e.caller] = e.hit ? (e.kind === 'tranque' ? 3 : 2) : -2; }
    Object.keys(d).forEach(function (p) {
      const h = humAt(S, +p);
      if (!h || h.left) return;
      const v = W.prStep(h.pr, d[p]);
      h.prd += v - h.pr; h.pr = v;
      const u = S.seats[p].u;
      if (room.players[u]) room.players[u].pr = v;
    });
  });
}
function prFlush(S, fx) {
  Object.keys(S.hum).forEach(function (u) { const h = S.hum[u]; if (h.prd) { fx.push({ uid: u, pr: h.prd, why: 'cantos' }); h.prd = 0; } });
}
function doPlay(room, S, p, m, at, fx, rnd) {
  const H = S.H, t = H.hands[p][m.i].slice();
  let bet = null;
  if (m.bet && E.declareBet(H, p, m.bet)) bet = m.bet;
  const ev = E.playTile(H, p, m.i, m.side, m.call == null ? null : m.call, !!m.wait);
  const wait = ev.some(function (e) { return (e.type === 'waitset' || e.type === 'waitvoid') && e.caller === p; });
  const entry = { k: 'play', at: at, s: p, t: t, side: m.side, call: m.call == null ? null : m.call, wait: wait, bet: bet, ev: ev, st: pubSt(H) };
  prEvents(room, S, ev);
  S.turnAt = at;
  if (H.over) handOver(room, S, entry, at, fx, rnd);
  else push(room, S, entry);
}
function doPass(room, S, p, at) {
  const ev = E.passTurn(S.H, p);
  prEvents(room, S, ev);
  S.turnAt = at;
  push(room, S, { k: 'pass', at: at, s: p, ev: ev, st: pubSt(S.H) });
}
/* Fin de mano: se muestran todas las fichas, se suman los puntos y se resuelven los cantos de mano. */
function handOver(room, S, entry, at, fx, rnd) {
  const H = S.H, r = E.scoreHand(H), bev = E.resolveBets(H);
  const endsGame = S.scores[r.team] + r.points >= D.META;
  bev.forEach(function (e) { if (!e.hit && endsGame && e.caller % 2 === r.team) e.waived = true; });
  prEvents(room, S, bev);
  S.scores[r.team] += r.points;
  entry.rev = H.hands.map(function (h) { return h.map(function (t) { return t.slice(); }); });
  entry.sc = S.scores.slice();
  push(room, S, entry);
  prFlush(S, fx);
  if (S.scores[0] >= D.META || S.scores[1] >= D.META) finish(room, S, at + D.PACE.endHand, fx);
  else deal(room, S, at + D.PACE.endHand + D.PACE.next, false, rnd);
}
function oppRating(room, S, team) {
  const lvl = room.meta.lvl, v = [0, 1, 2, 3].filter(function (p) { return p % 2 !== team; }).map(function (p) {
    const h = humAt(S, p); return h ? h.or0 : (D.BOT_ELO[lvl] || 1150);
  });
  return Math.round((v[0] + v[1]) / 2);
}
function finish(room, S, at, fx) {
  const m = room.meta, win = S.scores[0] >= D.META ? 0 : 1, res = {};
  Object.keys(S.hum).forEach(function (u) {
    const h = S.hum[u], won = !h.left && h.s % 2 === win, prize = won ? olPrize(m.entry) : 0;
    const od = W.elo(h.or0, oppRating(room, S, h.s % 2), won);
    res[u] = { won: won, prize: prize, od: od };
    fx.push({ uid: u, coins: prize, orating: od, ow: won ? 1 : 0, ol: won ? 0 : 1, daily: !h.left, pr: h.prd, why: 'final', code: true });
    h.prd = 0;
  });
  push(room, S, { k: 'fin', at: at, sc: S.scores.slice(), win: win, res: res });
  m.status = 'done'; m.dl = null; m.turn = null;
}
function activeHumans(S) { return Object.keys(S.hum).filter(function (u) { return !S.hum[u].left; }); }

/* Juega todo lo automático (bots, pases, quien se fue o tiene bot) hasta que le toque a una persona. */
function advance(room, S, now, fx, rnd) {
  const pl = room.players || {};
  let guard = 0;
  while (room.meta.status === 'play' && guard++ < 400) {
    if (!activeHumans(S).length) { abandon(room, S, now, fx); return; }
    const H = S.H, p = H.turn, h = humAt(S, p), base = Math.max(S.turnAt, now);
    if (!E.canPlay(H, p)) { doPass(room, S, p, base + D.PACE.bot); continue; }
    if (!h) {
      const b = D.BOTS[S.seats[p].b] || { level: room.meta.lvl };
      doPlay(room, S, p, E.botMove(H, p, rnd, b.level, b.style), base + D.PACE.bot, fx, rnd);
      continue;
    }
    if (h.left) { doPlay(room, S, p, strip(E.botMove(H, p, rnd, 'medio')), base + D.PACE.bot, fx, rnd); continue; }
    /* Persona en la mesa: se espera su jugada. Si tiene bot o está desconectada, la espera es corta y la jugada
       la hace el servidor cuando algún aparato avisa (poke); así puede volver a jugar cuando quiera. */
    const u = S.seats[p].u, off = pl[u] && pl[u].on === false;
    room.meta.turn = p; room.meta.n = S.n;
    room.meta.dl = S.turnAt + (h.auto ? D.PACE.bot : off ? D.PACE.off : D.PACE.clock + D.PACE.grace);
    return;
  }
  room.meta.turn = null; room.meta.dl = null; room.meta.n = S.n;
}
function strip(m) { return { i: m.i, side: m.side, call: null, wait: false, bet: null }; }
/* Si ya no queda ninguna persona en la mesa, se cierra: todos cuentan como partida perdida. */
function abandon(room, S, now, fx) {
  Object.keys(S.hum).forEach(function (u) {
    const h = S.hum[u];
    fx.push({ uid: u, orating: W.elo(h.or0, oppRating(room, S, h.s % 2), false), ol: 1, pr: h.prd, why: 'abandono' });
    h.prd = 0;
  });
  push(room, S, { k: 'fin', at: now, sc: S.scores.slice(), win: null, res: {}, gone: true });
  room.meta.status = 'done'; room.meta.dl = null; room.meta.turn = null; room.meta.n = S.n;
}

/* ---------- Acciones ---------- */
function sameTile(a, b) { return a && b && ((a[0] === b[0] && a[1] === b[1]) || (a[0] === b[1] && a[1] === b[0])); }
/* Jugada de una persona. a = { n, t:[x,y], side:'L'|'R'|'F', call, wait, bet }. */
function humanMove(room, uid, a, now, rnd) {
  rnd = rnd || Math.random;
  if (!room || !room.meta || room.meta.status !== 'play') return { err: 'mesa' };
  const S = srvGet(room), h = S.hum[uid];
  if (!h || h.left) return { err: 'asiento' };
  if (h.auto) return { err: 'auto' };
  const H = S.H, p = h.s;
  if (H.over || H.turn !== p) return { err: 'turno' };
  if (a.n != null && a.n !== S.n) return { err: 'vieja' };
  const i = H.hands[p].findIndex(function (t) { return sameTile(t, a.t); });
  if (i < 0 || !E.legalMoves(H, p).some(function (m) { return m.i === i && m.side === a.side; })) return { err: 'jugada' };
  let call = a.call == null ? null : +a.call;
  if (call != null && (call !== (p + 1) % 4 && call !== (p + 3) % 4)) call = null;
  const bet = a.bet === 'domino' || a.bet === 'tranque' ? a.bet : null;
  const fx = [];
  h.strikes = 0;
  doPlay(room, S, p, { i: i, side: a.side, call: call, wait: !!a.wait, bet: bet }, Math.max(now, S.turnAt + 300), fx, rnd);
  advance(room, S, now, fx, rnd);
  srvPut(room, S);
  return { ok: true, fx: fx };
}
/* Cualquier aparato avisa "ya debió pasar algo": empezar la mesa a los 20 s o jugar por quien dejó pasar el reloj. */
function poke(room, now, rnd) {
  rnd = rnd || Math.random;
  if (!room || !room.meta) return { err: 'mesa' };
  if (room.meta.status === 'lobby') return canStart(room, now) ? { ok: true, fx: start(room, now, rnd), started: true } : { ok: true, fx: [] };
  if (room.meta.status !== 'play' || !room.meta.dl || now < room.meta.dl) return { ok: true, fx: [] };
  const S = srvGet(room), H = S.H, p = H.turn, h = humAt(S, p), fx = [];
  if (!h || H.over) return { ok: true, fx: [] };
  const u = S.seats[p].u, pl = room.players[u] || {};
  /* Más de 90 s sin que nadie juegue ese turno (la persona cerró y nadie más avisó): se cuenta como que se fue. */
  if (now - room.meta.dl > 90000) { h.left = true; pl.left = true; advance(room, S, now, fx, rnd); srvPut(room, S); return { ok: true, fx: fx, gone: true }; }
  if (!h.auto && pl.on !== false) {
    h.strikes++;
    if (h.strikes >= 3) { h.auto = true; pl.bot = true; }
  }
  doPlay(room, S, p, strip(E.botMove(H, p, rnd, 'medio')), now, fx, rnd);
  advance(room, S, now, fx, rnd);
  srvPut(room, S);
  return { ok: true, fx: fx, timeout: true };
}
function back(room, uid, now) {
  if (!room || !room.meta || room.meta.status !== 'play') return { err: 'mesa' };
  const S = srvGet(room), h = S.hum[uid];
  if (!h || h.left) return { err: 'asiento' };
  h.auto = false; h.strikes = 0;
  if (room.players[uid]) room.players[uid].bot = false;
  /* Si vuelve justo en su turno, el reloj arranca de nuevo con los 10 s completos. */
  if (room.meta.turn === h.s && now) room.meta.dl = Math.max(room.meta.dl || 0, now + D.PACE.clock + D.PACE.grace);
  srvPut(room, S);
  return { ok: true, fx: [] };
}
function leave(room, uid, now, rnd) {
  rnd = rnd || Math.random;
  if (!room || !room.meta) return { err: 'mesa' };
  if (room.meta.status === 'lobby') return removePlayer(room, uid) ? { ok: true, fx: [{ uid: uid, coins: room.meta.entry, why: 'devolucion' }] } : { ok: true, fx: [] };
  if (room.meta.status !== 'play') return { ok: true, fx: [] };
  const S = srvGet(room), h = S.hum[uid], fx = [];
  if (!h || h.left) return { ok: true, fx: [] };
  h.left = true;
  if (room.players[uid]) room.players[uid].left = true;
  if (room.meta.turn === h.s) S.turnAt = Math.max(S.turnAt, now);
  if (room.meta.turn === h.s || !activeHumans(S).length) advance(room, S, now, fx, rnd);
  srvPut(room, S);
  return { ok: true, fx: fx };
}

module.exports = { mkRoom, addPlayer, removePlayer, canStart, start, humanMove, poke, back, leave, olPrize, srvGet };
