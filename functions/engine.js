/* ARCHIVO GENERADO por tools/sync-engine.js desde index.html. No editar a mano. */
'use strict';
/* Motor de reglas: dominó doble seis, 4 jugadores en parejas (0 y 2 contra 1 y 3).
   El turno corre hacia la derecha: 0 (abajo) -> 1 (derecha) -> 2 (arriba) -> 3 (izquierda). */
var E = (function () {
  var TEAM = function (p) { return p % 2; };

  function newDeck() {
    var d = [];
    for (var a = 0; a <= 6; a++) for (var b = a; b <= 6; b++) d.push([a, b]);
    return d;
  }
  function shuffle(a, rnd) {
    rnd = rnd || Math.random;
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function newHand(starter, isFirst, rnd) {
    var d = shuffle(newDeck(), rnd);
    var hands = [0, 1, 2, 3].map(function (i) { return d.slice(i * 7, i * 7 + 7); });
    var st = starter;
    if (isFirst) {
      st = hands.findIndex(function (h) {
        return h.some(function (t) { return t[0] === 6 && t[1] === 6; });
      });
    }
    return {
      hands: hands, first: null, left: [], right: [], ends: null,
      turn: st, starter: st, needSix: !!isFirst, last: null,
      lacks: [0, 1, 2, 3].map(function () { return {}; }),
      calls: [], bets: [], waits: [], waitUsed: {}, over: null, played: [], log: []
    };
  }
  function legalMoves(h, p) {
    var out = [], hand = h.hands[p];
    if (!h.first) {
      hand.forEach(function (t, i) {
        if (!h.needSix || (t[0] === 6 && t[1] === 6)) out.push({ i: i, side: 'F' });
      });
      return out;
    }
    var L = h.ends[0], R = h.ends[1];
    hand.forEach(function (t, i) {
      if (t[0] === L || t[1] === L) out.push({ i: i, side: 'L' });
      if (t[0] === R || t[1] === R) out.push({ i: i, side: 'R' });
    });
    return out;
  }
  function canPlay(h, p) { return legalMoves(h, p).length > 0; }
  function endsAfter(h, t, side) {
    if (side === 'F') return [t[0], t[1]];
    var L = h.ends[0], R = h.ends[1];
    if (side === 'L') return [t[0] === L ? t[1] : t[0], R];
    return [L, t[0] === R ? t[1] : t[0]];
  }
  function resolveCalls(h, p, passed) {
    var ev = [];
    h.calls = h.calls.filter(function (c) {
      if (c.target !== p) return true;
      ev.push({ type: 'call', caller: c.caller, target: p, hit: passed });
      return false;
    });
    return ev;
  }
  /* Juega la ficha i del jugador p. callTarget: a quién le canta el pase (o null). */
  function playTile(h, p, i, side, callTarget, wait) {
    var t = h.hands[p][i];
    var okWait = !!wait && side !== 'F' && canWait(h, p);
    h.waits = h.waits || []; h.waitUsed = h.waitUsed || {};
    var ev = resolveCalls(h, p, false);
    var ne = endsAfter(h, t, side);
    if (h.log) h.log.push({ p: p, t: t.slice(), m: side === 'F' ? null : h.ends[side === 'L' ? 0 : 1], six: !!h.needSix });
    h.hands[p].splice(i, 1);
    if (side === 'F') h.first = { a: t[0], b: t[1] };
    else if (side === 'L') h.left.push({ inner: h.ends[0], outer: ne[0] });
    else h.right.push({ inner: h.ends[1], outer: ne[1] });
    h.ends = ne; h.last = p; h.needSix = false; h.played.push(t);
    /* "Aquí te espero": primero se resuelven los que me apuntan a mí; después se anota el mío. */
    var Y = side === 'F' ? null : (side === 'L' ? ne[0] : ne[1]);
    h.waits = h.waits.filter(function (w) {
      if (w.target !== p) return true;
      ev.push({ type: 'wait', caller: w.caller, target: p, hit: waitHit(h, w, Y), X: w.X, Y: Y, passed: false });
      return false;
    });
    if (okWait) {
      var Xn = Y, holds = h.hands[p].some(function (q) { return q[0] === Xn || q[1] === Xn; });
      if (holds) { h.waits.push({ caller: p, target: (p + 3) % 4, X: Xn }); h.waitUsed[p] = true; ev.push({ type: 'waitset', caller: p, X: Xn, target: (p + 3) % 4 }); }
      else ev.push({ type: 'waitvoid', caller: p });
    }
    if (callTarget != null) h.calls.push({ caller: p, target: callTarget });
    if (h.hands[p].length === 0) {
      h.over = { type: 'domino', winner: p };
      h.calls = [];
    } else if (![0, 1, 2, 3].some(function (q) { return canPlay(h, q); })) {
      h.over = { type: 'tranque', blocker: p };
      h.calls.forEach(function (c) {
        ev.push({ type: 'call', caller: c.caller, target: c.target, hit: true });
      });
      h.calls = [];
    } else {
      h.turn = (p + 1) % 4;
    }
    return ev;
  }
  function passTurn(h, p) {
    h.lacks[p][h.ends[0]] = true;
    h.lacks[p][h.ends[1]] = true;
    var ev = resolveCalls(h, p, true);
    h.waits = (h.waits || []).filter(function (w) {
      if (w.target !== p) return true;
      ev.push({ type: 'wait', caller: w.caller, target: p, hit: false, X: w.X, Y: null, passed: true });
      return false;
    });
    h.turn = (p + 1) % 4;
    return ev;
  }
  /* Cantos de mano: "tranque" (la mano se tranca y la gana mi pareja o yo) o "domino"
     (mi pareja o yo ganamos la mano, sea dominando o con un tranque a favor: regla de Pepe, 25 nov). Uno por jugador y por mano, con 3 fichas o más en la mano.
     Domino: acertar +2, fallar −2. Tranque (más difícil): acertar +3, fallar −2 (decisión de Pepe, 25 nov). */
  /* Cantar "Aquí te espero" (idea de Pepe, 13 de noviembre): en tu turno, con 3 fichas o más, y una vez por mano.
     Tras jugar tu ficha, el número que dejas abierto es tu firme (debes tener otra ficha de ese número).
     Se apunta al rival que juega justo antes que tú. Aciertas si esa jugada abre un número nuevo, tu firme sigue
     abierto y tienes una ficha para golpear el número nuevo sin soltar el firme. +3 si aciertas, −1 si no. */
  function canWait(h, p) {
    h.waitUsed = h.waitUsed || {};
    return !!h.first && !h.over && h.hands[p].length >= 3 && !h.waitUsed[p];
  }
  function waitHit(h, w, Y) {
    if (Y === null || Y === w.X) return false;
    if (h.ends.indexOf(w.X) < 0 || h.ends.indexOf(Y) < 0) return false;
    var hand = h.hands[w.caller];
    return hand.some(function (a, i) {
      if (a[0] !== Y && a[1] !== Y) return false;
      return hand.some(function (b, j) { return j !== i && (b[0] === w.X || b[1] === w.X); });
    });
  }
  function canBet(h, p) {
    return !!h.first && !h.over && h.hands[p].length >= 3 && !(h.bets || []).some(function (b) { return b.caller === p; });
  }
  function declareBet(h, p, kind) {
    if (kind !== 'tranque' && kind !== 'domino') return false;
    if (!canBet(h, p)) return false;
    h.bets = h.bets || [];
    h.bets.push({ caller: p, kind: kind });
    return true;
  }
  function resolveBets(h) {
    var ev = [];
    if (!h.over || h.betsDone) return ev;
    h.betsDone = true;
    var s = scoreHand(h);
    (h.bets || []).forEach(function (b) {
      var hit = b.kind === 'domino'
        ? s.team === TEAM(b.caller)
        : (h.over.type === 'tranque' && s.team === TEAM(b.caller));
      ev.push({ type: 'bet', caller: b.caller, kind: b.kind, hit: hit });
    });
    return ev;
  }
  function pips(hand) { return hand.reduce(function (s, t) { return s + t[0] + t[1]; }, 0); }
  /* Gana la pareja con menos puntos y se lleva los puntos de los rivales.
     Si el tranque queda empatado, pierde la pareja que trancó. */
  function scoreHand(h) {
    var pts = h.hands.map(pips);
    var team = [pts[0] + pts[2], pts[1] + pts[3]];
    var w, tie = false;
    if (h.over.type === 'domino') w = TEAM(h.over.winner);
    else if (team[0] < team[1]) w = 0;
    else if (team[1] < team[0]) w = 1;
    else { tie = true; w = 1 - TEAM(h.over.blocker); }
    return { team: w, points: team[1 - w], teamPts: team, pts: pts, tie: tie };
  }

  /* ---------- Bots ---------- */
  function unseen(h, p, v) {
    var n = 0;
    h.played.forEach(function (t) { if (t[0] === v || t[1] === v) n++; });
    h.hands[p].forEach(function (t) { if (t[0] === v || t[1] === v) n++; });
    return 7 - n;
  }
  /* Jugada "de oficio": suelta peso y dobles, conserva variedad, ataca lo que el rival no lleva
     y cuida lo que la pareja no lleva. Es el nivel medio y también la política de las simulaciones. */
  function heuristicMove(h, p, rnd) {
    var moves = legalMoves(h, p);
    if (!moves.length) return null;
    var next = (p + 1) % 4, mate = (p + 2) % 4, prev = (p + 3) % 4;
    var best = null, bestS = -1e9, hand = h.hands[p];
    for (var k = 0; k < moves.length; k++) {
      var m = moves[k], t = hand[m.i], ne = endsAfter(h, t, m.side);
      var s = (t[0] + t[1]) + (t[0] === t[1] ? 4 : 0) + rnd() * 1.5;
      for (var j = 0; j < hand.length; j++) {
        var o = hand[j];
        if (j !== m.i && (o[0] === ne[0] || o[1] === ne[0] || o[0] === ne[1] || o[1] === ne[1])) s += 3;
      }
      for (var q = 0; q < 2; q++) {
        var v = ne[q];
        if (h.lacks[next][v]) s += 5;
        if (h.lacks[prev][v]) s += 2;
        if (h.lacks[mate][v]) s -= 4;
      }
      if (hand.length === 1) s += 1000;
      if (s > bestS) { bestS = s; best = { i: m.i, side: m.side, ne: ne }; }
    }
    return best;
  }
  /* ---------- Juego en pareja (Experto y Leyendas, 20 nov) ----------
     "Lectura" de la mesa: para cada jugador, qué tanto parece llevar cada número.
     La salida dice el número fuerte (el doble más todavía); cada número que alguien deja afuera
     por su lado es "su" número; con el que pasó, no lleva (-9). La salida forzada del 6-6 dice poco. */
  function reads(h) {
    var r = [0, 1, 2, 3].map(function () { return [0, 0, 0, 0, 0, 0, 0]; });
    (h.log || []).forEach(function (e) {
      var a = e.t[0], b = e.t[1], w = r[e.p];
      if (e.m === null) {
        if (e.six) { w[6] += 1; return; }
        if (a === b) w[a] += 4; else { w[a] += 2; w[b] += 2; }
        return;
      }
      var o = a === e.m ? b : a;
      if (o === e.m) w[o] += 1; else w[o] += 1.5;
    });
    for (var q = 0; q < 4; q++) for (var v = 0; v < 7; v++) if (h.lacks[q][v]) r[q][v] = -9;
    return r;
  }
  function pos(x) { return x > 0 ? x : 0; }
  /* Jugada de oficio pensando en la pareja: no tapar ni dejar morir el número del compañero,
     matar el número del rival, no hacer pasar al compañero. Si el compañero va por dominar
     (2 fichas o menos y menos que yo), se le cuida el doble. */
  function teamScore(h, p, m, R) {
    var next = (p + 1) % 4, mate = (p + 2) % 4, prev = (p + 3) % 4;
    var rm = R[mate], rn = R[next], rp = R[prev], hand = h.hands[p];
    var ml = h.hands[mate].length, urg = (ml <= 2 && ml < hand.length) ? 2 : 1;
    var t = hand[m.i], ne = endsAfter(h, t, m.side);
    var s = (t[0] + t[1]) + (t[0] === t[1] ? 4 : 0);
    for (var j = 0; j < hand.length; j++) {
      var o = hand[j];
      if (j !== m.i && (o[0] === ne[0] || o[1] === ne[0] || o[0] === ne[1] || o[1] === ne[1])) s += 3;
    }
    if (m.side !== 'F' && t[0] !== t[1]) {
      var cov = h.ends[m.side === 'L' ? 0 : 1];
      s -= 2.5 * urg * pos(rm[cov]);
      s += 1.5 * Math.max(pos(rn[cov]), pos(rp[cov]));
    }
    var vals = ne[0] === ne[1] ? [ne[0]] : ne;
    for (var q = 0; q < vals.length; q++) {
      var v = vals[q];
      if (h.lacks[next][v]) s += 5;
      if (h.lacks[prev][v]) s += 2;
      if (h.lacks[mate][v]) s -= KILL * urg;
      s += 1.2 * urg * pos(rm[v]) - 1.0 * pos(rn[v]) - 0.5 * pos(rp[v]);
    }
    if (hand.length === 1) s += 1000;
    return s;
  }
  function teamMove(h, p, rnd, R) {
    var moves = legalMoves(h, p);
    if (!moves.length) return null;
    var best = null, bestS = -1e9;
    for (var k = 0; k < moves.length; k++) {
      var s = teamScore(h, p, moves[k], R) + rnd() * 1.5;
      if (s > bestS) { bestS = s; best = { i: moves[k].i, side: moves[k].side, ne: endsAfter(h, h.hands[p][moves[k].i], moves[k].side) }; }
    }
    return best;
  }
  /* Fichas que el jugador p no ve: ni jugadas ni en su mano. */
  function hiddenTiles(h, p) {
    var seen = {};
    h.played.forEach(function (t) { seen[t[0] + '-' + t[1]] = 1; });
    h.hands[p].forEach(function (t) { seen[t[0] + '-' + t[1]] = 1; });
    return newDeck().filter(function (t) { return !seen[t[0] + '-' + t[1]]; });
  }
  function simCopy(h, hands) {
    return {
      hands: (hands || h.hands).map(function (x) { return x.slice(); }),
      first: h.first ? {} : null, left: [], right: [], ends: h.ends ? h.ends.slice() : null,
      turn: h.turn, starter: h.starter, needSix: h.needSix, last: h.last,
      lacks: h.lacks.map(function (o) { var c = {}; for (var k in o) c[k] = true; return c; }),
      calls: [], over: null, played: []
    };
  }
  /* Reparte las fichas ocultas entre los otros tres de una forma posible:
     nadie recibe un número con el que ya pasó. El bot no ve las manos reales. */
  function sampleWorld(h, p, rnd, R) {
    var pool = hiddenTiles(h, p);
    var others = [(p + 1) % 4, (p + 2) % 4, (p + 3) % 4];
    others.sort(function (a, b) { return Object.keys(h.lacks[b]).length - Object.keys(h.lacks[a]).length; });
    for (var attempt = 0; attempt < 30; attempt++) {
      var rest = shuffle(pool.slice(), rnd), hands = [null, null, null, null], ok = true;
      hands[p] = h.hands[p];
      for (var k = 0; k < 3 && ok; k++) {
        var q = others[k], need = h.hands[q].length, got = [], keep = [];
        var strict = attempt < 29;
        if (R && strict) {
          /* Reparto con lectura: a cada uno le tocan más fichas de "sus" números. */
          var el = [], wt = [], tot = 0;
          rest.forEach(function (t) {
            if (h.lacks[q][t[0]] || h.lacks[q][t[1]]) { keep.push(t); return; }
            var x = 1 + 0.6 * (pos(R[q][t[0]]) + (t[0] === t[1] ? 0 : pos(R[q][t[1]])));
            el.push(t); wt.push(x); tot += x;
          });
          while (got.length < need && el.length) {
            var u = rnd() * tot, z = 0;
            while (z < el.length - 1 && (u -= wt[z]) > 0) z++;
            got.push(el[z]); tot -= wt[z]; el.splice(z, 1); wt.splice(z, 1);
          }
          keep = keep.concat(el);
        } else for (var j = 0; j < rest.length; j++) {
          var t = rest[j];
          if (got.length < need && (!strict || (!h.lacks[q][t[0]] && !h.lacks[q][t[1]]))) got.push(t);
          else keep.push(t);
        }
        if (got.length < need) ok = false;
        hands[q] = got; rest = keep;
      }
      if (ok) return simCopy(h, hands);
    }
    return simCopy(h);
  }
  function playout(w, rnd, R) {
    var guard = 0;
    while (!w.over && guard++ < 120) {
      var q = w.turn, m = R ? teamMove(w, q, rnd, R) : heuristicMove(w, q, rnd);
      if (m) playTile(w, q, m.i, m.side, null); else passTurn(w, q);
    }
    return w.over ? scoreHand(w) : null;
  }
  /* Niveles experto y leyenda: imagina N repartos posibles, juega cada mano hasta el final
     con cada ficha candidata y se queda con la que mejor resultado promedia. */
  /* Aquí te espero para bots: imagina N repartos, juega la ficha con el canto puesto, deja que juegue el rival
     que va justo antes y cuenta en cuántos el golpe se da. Canta si la tasa pasa el umbral del bot (el pago es +3/−1,
     así que con 25% ya se empata). Seat 3 no lo usa: quien juega antes que él es su propia pareja. */
  function waitChance(h, p, m, rnd, worlds) {
    if (p === 3 || m.side === 'F' || !canWait(h, p)) return 0;
    var t = h.hands[p][m.i], ne = endsAfter(h, t, m.side), Y = m.side === 'L' ? ne[0] : ne[1];
    var holds = h.hands[p].some(function (q, j) { return j !== m.i && (q[0] === Y || q[1] === Y); });
    if (!holds) return 0;
    var hits = 0, n = worlds.length;
    for (var i = 0; i < n; i++) {
      var w = simCopy(worlds[i]), ev = playTile(w, p, m.i, m.side, null, true), done = false;
      for (var k = 0; k < 3 && !done && !w.over; k++) {
        var q = w.turn, mv = heuristicMove(w, q, rnd);
        ev = mv ? playTile(w, q, mv.i, mv.side, null) : passTurn(w, q);
        ev.forEach(function (e) { if (e.type === 'wait' && e.caller === p) { done = true; if (e.hit) hits++; } });
      }
    }
    return hits / n;
  }
  function searchMove(h, p, rnd, N, callAt, betAt, style) {
    style = style || {};
    var raw = legalMoves(h, p);
    if (!raw.length) return null;
    var seenKey = {}, moves = [];
    raw.forEach(function (m) {
      var ne = endsAfter(h, h.hands[p][m.i], m.side);
      var key = m.i + ':' + Math.min(ne[0], ne[1]) + ':' + Math.max(ne[0], ne[1]);
      if (!seenKey[key]) { seenKey[key] = 1; moves.push(m); }
    });
    var next = (p + 1) % 4, worlds = [], i, k, R = style.solo ? null : reads(h);
    for (i = 0; i < N; i++) worlds.push(sampleWorld(h, p, rnd, R));
    var best = null, bestV = -1e9, bestPass = 0, bestDom = 0, bestTr = 0;
    for (k = 0; k < moves.length; k++) {
      var m = moves[k], total = 0, passes = 0, dom = 0, tr = 0;
      for (i = 0; i < N; i++) {
        var w = simCopy(worlds[i]);
        playTile(w, p, m.i, m.side, null);
        if (!w.over && !canPlay(w, next)) passes++;
        var r = playout(w, rnd, R);
        if (r) {
          total += (r.team === p % 2 ? 1 : -1) * (r.points + 10);
          if (r.team === p % 2) { dom++; if (w.over.type === 'tranque') tr++; }
        }
      }
      /* Criterio de mesa: cuando la simulación duda, pesa la jugada de buen compañero. */
      var val = total / N + (R ? LAM * teamScore(h, p, m, R) : 0);
      if (val > bestV) { bestV = val; best = m; bestPass = passes / N; bestDom = dom / N; bestTr = tr / N; }
    }
    var call = (h.first && h.hands[p].length > 1 && bestPass >= callAt + (style.callShift || 0)) ? next : null;
    /* Canta mano solo si casi todos los repartos imaginados terminan como lo canta. */
    var bet = null, bAt = betAt ? Math.min(0.995, Math.max(0.6, betAt + (style.betShift || 0))) : 0;
    if (bAt && canBet(h, p)) {
      if (bestTr >= bAt) bet = 'tranque'; /* paga más: si lo ve, lo canta */
      else if (bestDom >= bAt) bet = 'domino';
    }
    var wait = false;
    if (style.trap != null && canWait(h, p)) wait = waitChance(h, p, best, rnd, worlds.slice(0, 16)) >= style.trap;
    return { i: best.i, side: best.side, call: call, bet: bet, wait: wait };
  }
  var LAM = 0.8, KILL = 10;
  var LEVELS = { facil: 1, medio: 1, experto: 1, leyenda: 1 };
  /* Pareja (20 nov): experto y leyenda leen la mesa (reads), imaginan repartos según esa lectura, simulan con jugadas
     de buen compañero (teamMove) y desempatan con el criterio de mesa (LAM). KILL = castigo por dejar un número que el
     compañero no lleva. style.solo = juego individual de antes (solo para pruebas). */
  /* style (opcional, por bot): talk = qué tanto canta pase (x veces lo normal); sure = solo canta pase si es seguro;
     sloppy = suma a la probabilidad de jugada al azar (fácil/medio); callShift y betShift = umbral de canto en
     experto y leyenda (negativo = canta más); trap = umbral de "Aquí te espero" (sin valor = no lo usa). */
  function botMove(h, p, rnd, level, style) {
    rnd = rnd || Math.random;
    level = LEVELS[level] ? level : 'medio';
    style = style || {};
    LAM = style.lam != null ? style.lam : 0.8; /* cada bot trae su criterio de mesa (Kuzco juega más para la pareja) */
    KILL = style.kill != null ? style.kill : 10;
    if (level === 'experto') return searchMove(h, p, rnd, 24, 0.86, 0.92, style);
    if (level === 'leyenda') return searchMove(h, p, rnd, 90, 0.72, 0.85, style);
    var best = style.team ? teamMove(h, p, rnd, reads(h)) : heuristicMove(h, p, rnd);
    if (!best) return null;
    if ((level === 'facil' ? 0.6 : 0) + (style.sloppy || 0) > rnd()) {
      var all = legalMoves(h, p), m = all[Math.floor(rnd() * all.length)];
      best = { i: m.i, side: m.side, ne: endsAfter(h, h.hands[p][m.i], m.side) };
    }
    var next = (p + 1) % 4, call = null;
    if (h.hands[p].length > 1) {
      var vals = best.ne[0] === best.ne[1] ? [best.ne[0]] : best.ne;
      var open = 0;
      vals.forEach(function (e) { if (!h.lacks[next][e]) open += unseen(h, p, e); });
      var tk = style.talk || 1;
      if (style.sure) { if (open === 0 && rnd() < 0.95) call = next; }
      else if (level === 'facil') { if (open === 0 ? rnd() < Math.min(0.9, 0.25 * tk) : (tk > 1 && open === 1 && rnd() < 0.12 * tk)) call = next; }
      else if (open === 0 ? rnd() < Math.min(0.95, 0.6 * tk) : (open === 1 ? rnd() < Math.min(0.5, 0.15 * tk) : (tk > 1 && open === 2 && rnd() < 0.08 * tk))) call = next;
    }
    var wait = false;
    if (style.trap != null && canWait(h, p)) {
      var ws = []; for (var wi = 0; wi < 10; wi++) ws.push(sampleWorld(h, p, rnd));
      wait = waitChance(h, p, best, rnd, ws) >= style.trap;
    }
    return { i: best.i, side: best.side, call: call, wait: wait };
  }

  /* ---------- Dibujo de la cadena ----------
     Cada ficha ocupa dos casillas de 1x1. La cadena crece desde el centro:
     el brazo derecho va a la derecha y dobla hacia abajo; el izquierdo va a la
     izquierda y dobla hacia arriba. L es el límite horizontal en casillas. */
  function layoutChain(h, L, extra) {
    var out = [], f = h.first, left = h.left, right = h.right;
    if (extra) {
      if (extra.side === 'F') f = extra.first;
      else if (extra.side === 'L') left = left.concat([extra.tile]);
      else right = right.concat([extra.tile]);
    }
    if (!f) return out;
    var within = function (x) { return Math.abs(x) <= L; };
    var eL, eR;
    if (f.a === f.b) {
      out.push({ cx: 0, cy: 0, ang: 90, v1: f.a, v2: f.b, key: 'F' });
      eL = { x: -0.5, y: 0, dbl: true }; eR = { x: 0.5, y: 0, dbl: true };
    } else {
      out.push({ cx: 0.5, cy: 0, ang: 0, v1: f.a, v2: f.b, key: 'F' });
      eL = { x: -0.5, y: 0 }; eR = { x: 1.5, y: 0 };
    }
    /* P es el punto donde se pega la siguiente ficha. Las dobles siempre van atravesadas.
       Al llegar al borde la cadena baja (o sube) una ficha y regresa en sentido contrario. */
    function arm(list, P, sx, vy, tag) {
      var x = P.x, y = P.y, mode = 'h', lastDbl = !!P.dbl;
      list.forEach(function (t, k) {
        var dbl = t.inner === t.outer, r;
        if (mode === 'h') {
          if (dbl) { r = { cx: x + 0.5 * sx, cy: y, ang: 90 }; x += sx; lastDbl = true; }
          else if (Math.abs(x + 2 * sx) <= L + 0.5) { r = { cx: x + sx, cy: y, ang: sx > 0 ? 0 : 180 }; x += 2 * sx; lastDbl = false; }
          else {
            var col = x - 0.5 * sx, y0 = y + (lastDbl ? 1 : 0.5) * vy;
            r = { cx: col, cy: y0 + vy, ang: vy > 0 ? 90 : -90 };
            x = col; y = y0 + 2 * vy; mode = 'v'; lastDbl = false;
          }
        } else {
          /* La fila nueva arranca al lado de la ficha que dobla, a su misma altura: filas más juntas y fichas más grandes. */
          var ap, yr2 = y - 0.5 * vy;
          sx = -sx; ap = x + 0.5 * sx;
          if (dbl) { yr2 = y + 0.5 * vy; r = { cx: x, cy: yr2, ang: 0 }; x = x + sx; lastDbl = false; }
          else { r = { cx: ap + sx, cy: yr2, ang: sx > 0 ? 0 : 180 }; x = ap + 2 * sx; lastDbl = false; }
          y = yr2; mode = 'h';
        }
        r.v1 = t.inner; r.v2 = t.outer; r.key = tag + k;
        out.push(r);
      });
    }
    arm(right, eR, 1, 1, 'R');
    arm(left, eL, -1, -1, 'L');
    return out;
  }
  function box(r) {
    var vert = Math.abs(r.ang) === 90;
    var w = vert ? 1 : 2, hh = vert ? 2 : 1;
    return { x0: r.cx - w / 2, x1: r.cx + w / 2, y0: r.cy - hh / 2, y1: r.cy + hh / 2 };
  }

  return {
    TEAM: TEAM, newHand: newHand, legalMoves: legalMoves, canPlay: canPlay, endsAfter: endsAfter,
    playTile: playTile, passTurn: passTurn, scoreHand: scoreHand, botMove: botMove,
    canBet: canBet, declareBet: declareBet, resolveBets: resolveBets, canWait: canWait,
    layoutChain: layoutChain, box: box, pips: pips
  };
})();
if (typeof module !== 'undefined') module.exports = E;
