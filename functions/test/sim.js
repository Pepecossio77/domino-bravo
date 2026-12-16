/* Prueba la mesa en línea del servidor sin Firebase: partidas completas con 1 a 4 personas.
   Cada "persona" reconstruye la mesa solo con lo público + sus fichas (como lo hará el juego) y se compara con el servidor. */
'use strict';
const G = require('../game'), E = require('../engine'), D = require('../data');
let seed = 12345; function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
const PH = [-9, -9];
function clientView(room, uid) {
  // Reconstruye la mano actual desde el registro, como el juego: placeholders para lo que no se ve.
  const n = Object.keys(room.log).length, me = JSON.parse(room.hands[uid]);
  let H = null, sc = [0, 0], hn = 0, fin = null;
  for (let k = 0; k < n; k++) {
    const a = JSON.parse(room.log[k]);
    if (a.k === 'deal') {
      hn = a.hn; sc = a.sc;
      const seat = room.meta.seats ? +Object.keys(room.meta.seats).find(s => room.meta.seats[s].u === uid) : -1;
      H = E.newHand(0, false, () => 0.5);
      H.hands = [0, 1, 2, 3].map(p => p === seat ? (a.hn === me.hn ? me.t.map(t => t.slice()) : Array(7).fill(PH)) : Array(7).fill(0).map(() => PH.slice()));
      H.turn = H.starter = a.st; H.needSix = a.six; H.seat = seat;
    } else if (a.k === 'play') {
      const p = a.s; let i;
      if (p === H.seat && hn === me.hn) i = H.hands[p].findIndex(t => (t[0] === a.t[0] && t[1] === a.t[1]) || (t[0] === a.t[1] && t[1] === a.t[0]));
      else { i = 0; H.hands[p][0] = a.t.slice(); }
      if (i < 0) throw new Error('mi ficha no está');
      if (a.bet) E.declareBet(H, p, a.bet);
      E.playTile(H, p, i, a.side, a.call == null ? null : a.call, a.wait);
      Object.assign(H, { turn: a.st.turn, over: a.st.over, calls: a.st.calls, waits: a.st.waits, waitUsed: a.st.waitUsed });
      if (a.rev) { H.hands = a.rev; sc = a.sc; }
    } else if (a.k === 'pass') {
      E.passTurn(H, a.s);
      Object.assign(H, { turn: a.st.turn, over: a.st.over, calls: a.st.calls, waits: a.st.waits, waitUsed: a.st.waitUsed });
    } else if (a.k === 'fin') fin = a;
  }
  return { H, sc, hn, fin };
}
function check(room, uid) {
  const S = G.srvGet(room), v = clientView(room, uid);
  if (room.meta.status === 'done') return v;
  const H = S.H;
  if (v.H.turn !== H.turn || JSON.stringify(v.H.ends) !== JSON.stringify(H.ends) || v.H.left.length !== H.left.length || v.H.right.length !== H.right.length)
    throw new Error('vista distinta ' + uid);
  const seat = S.hum[uid].s;
  if (JSON.stringify(v.H.hands[seat]) !== JSON.stringify(H.hands[seat])) throw new Error('mis fichas distintas');
  for (let p = 0; p < 4; p++) if (v.H.hands[p].length !== H.hands[p].length) throw new Error('cantidad distinta');
  return v;
}
function game(nh, lvlI, opts) {
  opts = opts || {};
  let now = 1e12; const room = G.mkRoom(lvlI, now), fxAll = [];
  for (let k = 0; k < nh; k++) G.addPlayer(room, 'u' + k, { alias: 'J' + k, pr: 100 * k, or: 1000 + 50 * k }, now + k);
  now += nh >= 4 ? 10 : D.OL_WAIT;
  let r = G.poke(room, now, rnd); fxAll.push(...r.fx);
  if (room.meta.status !== 'play') throw new Error('no empezó');
  let moves = 0, tos = 0;
  while (room.meta.status === 'play' && moves < 2000) {
    const p = room.meta.turn, u = room.meta.seats[p].u;
    // el tiempo avanza hasta la hora de la última jugada
    const last = JSON.parse(room.log[Object.keys(room.log).length - 1]); now = Math.max(now, last.at) + 200;
    Object.keys(room.players).forEach(x => check(room, x));
    if (opts.leaveAt && moves === opts.leaveAt) { r = G.leave(room, 'u0', now, rnd); fxAll.push(...r.fx); moves++; continue; }
    if (opts.sleepy === u && rnd() < 0.5 || room.players[u].bot) { now = room.meta.dl + 10; r = G.poke(room, now, rnd); fxAll.push(...r.fx); tos++; if (room.players[u].bot && rnd() < 0.2) G.back(room, u); moves++; continue; }
    const S = G.srvGet(room), H = S.H, lm = E.legalMoves(H, p), m = lm[Math.floor(rnd() * lm.length)];
    const call = rnd() < 0.2 ? (p + 1) % 4 : null, bet = rnd() < 0.05 ? 'domino' : null, wait = rnd() < 0.05;
    r = G.humanMove(room, u, { n: S.n, t: H.hands[p][m.i], side: m.side, call, bet, wait }, now, rnd);
    if (r.err) throw new Error('rechazada ' + r.err);
    fxAll.push(...r.fx); moves++;
  }
  if (room.meta.status !== 'done') throw new Error('no terminó');
  // la hora de cada entrada nunca va hacia atrás
  let prev = 0; Object.keys(room.log).forEach(k => { const a = JSON.parse(room.log[k]); if (a.at < prev) throw new Error('hora hacia atrás en ' + k); prev = a.at; });
  // rechazos
  return { room, fxAll, moves, tos, n: Object.keys(room.log).length };
}
const t0 = Date.now();
for (let g = 0; g < 30; g++) {
  const nh = 1 + (g % 4), r = game(nh, g % 6, { sleepy: g % 5 === 0 ? 'u0' : null, leaveAt: g % 7 === 3 ? 15 : 0 });
  const fin = JSON.parse(r.room.log[r.n - 1]);
  if (g < 6) console.log('partida', g, 'personas', nh, 'mesa', D.OL[g % 6].e, 'jugadas', r.moves, 'registro', r.n, 'marcador', fin.sc, 'resultado', JSON.stringify(fin.res), 'efectos', r.fxAll.length);
}
// jugada inválida y fuera de turno
{
  let now = 1e12; const room = G.mkRoom(0, now); ['a', 'b'].forEach((u, i) => G.addPlayer(room, u, { alias: u }, now));
  G.poke(room, now + D.OL_WAIT, rnd);
  const S = G.srvGet(room), p = room.meta.turn, u = room.meta.seats[p].u, o = u === 'a' ? 'b' : 'a';
  const other = G.humanMove(room, o, { t: [0, 0], side: 'L' }, now + 25000);
  const bad = G.humanMove(room, u, { t: [9, 9], side: 'L' }, now + 25000);
  console.log('fuera de turno:', other.err, '| ficha falsa:', bad.err, '| ¿se ven fichas ajenas en lo público?', JSON.stringify(room.log).includes('"hands"'));
}
console.log('30 partidas OK en', Date.now() - t0, 'ms');
