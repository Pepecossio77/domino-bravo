/* Prueba de punta a punta del servidor con la base en memoria: billetera, mesas, cobros, premios, bots y límites. */
'use strict';
const C = require('../core'), M = require('./memstore'), E = require('../engine'), D = require('../data'), G = require('../game');
const assert = require('assert');
async function main() {
  const st = M.mk();
  let now = Date.UTC(2026, 11, 16, 15, 0, 0);
  // Migración: u0 ya tenía progreso guardado; u1 es nuevo; u2 trae monedas infladas.
  st.users.u0 = { coins: 800, prestige: 140, rating: 1100, orating: 1000, dayStreak: 3, lastDay: String(Math.floor((now - 5 * 3600e3) / 864e5) - 1) };
  st.users.u2 = { coins: 999999, prestige: 99999, lapDone: true, laps: 1 };
  const w0 = await C.walletGet(st, 'u0'); const w2 = await C.walletGet(st, 'u2');
  assert.strictEqual(w0.coins, 800); assert.strictEqual(w2.coins, 20000); assert.strictEqual(w2.prestige, 2500);
  console.log('Migración OK (topes aplicados: 999999 → 20000 monedas)');
  // Sin monedas suficientes
  st.wallets.u3 = Object.assign(require('../wallet').defWallet(), { coins: 20 });
  await assert.rejects(C.olJoin(st, 'u3', { i: 0, alias: 'Pobre' }, now), /monedas/);
  await assert.rejects(C.olJoin(st, 'u2', { i: 5, alias: 'Rico' }, now), /rating/);
  // Tres personas a la Mesa de 50: se cobra al sentarse
  const r0 = await C.olJoin(st, 'u0', { i: 0, alias: 'Pepe', av: { skin: '#fff', look: 'me', shirt: '#000' } }, now);
  const r1 = await C.olJoin(st, 'u1', { i: 0, alias: 'Ana' }, now + 1000);
  const r2 = await C.olJoin(st, 'u2', { i: 0, alias: 'Beto' }, now + 2000);
  assert.strictEqual(r0.code, r1.code); assert.strictEqual(r1.code, r2.code);
  assert.strictEqual(st.wallets.u0.coins, 750);
  // u2 cancela antes de empezar: se le devuelve
  await C.olLeave(st, 'u2', { code: r2.code }, now + 3000);
  assert.strictEqual(st.wallets.u2.coins, 20000);
  const code = r0.code;
  // Aún no pasan 20 s: no empieza
  await C.olPoke(st, 'u0', { code }, now + 5000);
  assert.strictEqual(st.get('og/' + code + '/meta/status'), 'lobby');
  await C.olPoke(st, 'u1', { code }, now + D.OL_WAIT + 10);
  assert.strictEqual(st.get('og/' + code + '/meta/status'), 'play');
  console.log('Sala de espera OK: cobro, devolución al cancelar, empieza a los 20 s');
  // Nadie puede leer srv; las manos privadas solo traen las fichas propias
  const h0 = JSON.parse(st.get('og/' + code + '/hands/u0')); assert.strictEqual(h0.t.length, 7);
  // Jugar hasta el final con jugadas al azar; a veces alguien deja pasar el reloj
  let guard = 0;
  while (st.get('og/' + code + '/meta/status') === 'play' && guard++ < 3000) {
    const m = st.get('og/' + code + '/meta'), log = st.get('og/' + code + '/log');
    const last = JSON.parse(log[log.length - 1]); now = Math.max(now, last.at) + 300;
    const u = m.seats[m.turn].u;
    if (Math.random() < 0.08) { now = m.dl + 10; await C.olPoke(st, 'u0', { code }, now); if (st.get('og/' + code + '/players/' + u + '/bot')) await C.olBack(st, u, { code }, now); continue; }
    const hand = JSON.parse(st.get('og/' + code + '/hands/' + u)).t;
    // reconstruir extremos desde lo público
    const room = st.get('og/' + code), S = G.srvGet(room), H = S.H; // (solo para elegir una jugada válida en la prueba)
    const lm = E.legalMoves(H, m.turn), mv = lm[Math.floor(Math.random() * lm.length)];
    assert.ok(H.hands[m.turn].every(t => hand.some(x => x[0] === t[0] && x[1] === t[1])));
    // una jugada repetida (n viejo) se rechaza
    const res = await C.olMove(st, u, { code, n: m.n, t: H.hands[m.turn][mv.i], side: mv.side, call: Math.random() < 0.3 ? (m.turn + 1) % 4 : null }, now);
    assert.ok(res.ok, JSON.stringify(res));
    const dup = await C.olMove(st, u, { code, n: m.n, t: H.hands[m.turn][mv.i], side: mv.side }, now);
    assert.ok(dup.err);
  }
  const meta = st.get('og/' + code + '/meta'), log = st.get('og/' + code + '/log'), fin = JSON.parse(log[log.length - 1]);
  assert.strictEqual(meta.status, 'done'); assert.strictEqual(fin.k, 'fin');
  ['u0', 'u1'].forEach(function (u) {
    const r = fin.res[u], w = st.wallets[u];
    console.log(u, 'ganó:', r.won, 'premio:', r.prize, 'rating en línea:', w.orating, '(' + (r.od > 0 ? '+' : '') + r.od + ')', 'monedas:', w.coins, 'prestigio:', w.prestige, 'premio diario:', (st.get('og/' + code + '/res/' + u) || {}).daily);
    assert.strictEqual(w.orating, 1000 + r.od);
  });
  assert.strictEqual(st.wallets.u0.dayStreak, 4); // racha seguida
  console.log('Partida en línea completa OK (' + log.length + ' entradas)');
  // Bots: límite de 1 resultado por minuto y 5,000 monedas al día
  const b1 = await C.botEnd(st, 'u1', { lvl: 'leyenda', sc: [80, 0], prd: 999 }, now);
  assert.ok(b1.ok); assert.strictEqual(b1.coins, 550); assert.strictEqual(b1.pr, D.BOT_LIMITS.prPerGame);
  const b2 = await C.botEnd(st, 'u1', { lvl: 'leyenda', sc: [80, 10] }, now + 1000);
  assert.strictEqual(b2.err, 'pronto');
  const bad = await C.botEnd(st, 'u1', { lvl: 'leyenda', sc: [10, 20] }, now + 70000);
  assert.strictEqual(bad.err, 'marcador');
  let tot = 550;
  for (let k = 1; k < 15; k++) { const b = await C.botEnd(st, 'u1', { lvl: 'leyenda', sc: [80, 10] }, now + k * 61000); tot += b.coins; }
  assert.strictEqual(tot, 5000);
  console.log('Partidas con bots OK: 1 por minuto, tope 5,000 monedas al día, prestigio máximo ' + D.BOT_LIMITS.prPerGame + ' por partida');
  // Estilos y vueltas
  const c0 = st.wallets.u0.coins;
  const bl = await C.buyLook(st, 'u0', { look: 'hat' }); assert.ok(bl.ok); assert.strictEqual(st.wallets.u0.coins, c0 - 600);
  const again = await C.buyLook(st, 'u0', { look: 'hat' }); assert.strictEqual(st.wallets.u0.coins, c0 - 600);
  const lr = await C.lapReset(st, 'u2'); assert.ok(lr.ok); assert.strictEqual(st.wallets.u2.prestige, 0);
  const lr2 = await C.lapReset(st, 'u2'); assert.ok(lr2.err);
  const dc = await C.dailyClaim(st, 'u2', {}, now); const dc2 = await C.dailyClaim(st, 'u2', {}, now + 1000);
  assert.ok(dc.daily > 0); assert.strictEqual(dc2.daily, 0);
  console.log('Estilos, vuelta de prestigio y premio diario OK');
  // Limpieza: mesa abandonada (la única persona cerró sin avisar)
  const j = await C.olJoin(st, 'u2', { i: 0, alias: 'Solo' }, now);
  await C.sweep(st, now + D.OL_WAIT + 61000);
  assert.strictEqual(st.get('og/' + j.code + '/meta/status'), 'play');
  let t = now + D.OL_WAIT + 61000;
  for (let k = 0; k < 30 && st.get('og/' + j.code + '/meta/status') === 'play'; k++) { t += 400000; await C.sweep(st, t); }
  assert.strictEqual(st.get('og/' + j.code + '/meta/status'), 'done');
  assert.strictEqual(st.get('olAct/' + j.code), null);
  console.log('Limpieza cada 5 min OK: la mesa olvidada se cerró');
  console.log('TODO OK');
}
main().catch(function (e) { console.error(e); process.exit(1); });
