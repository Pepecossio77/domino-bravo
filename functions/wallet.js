/* Billetera del jugador en el servidor: monedas, prestigio, rating, premio diario y vueltas.
   Funciones puras (sin Firebase) para poder probarlas solas. */
'use strict';
const D = require('./data');

const WALLET_KEYS = ['coins', 'prestige', 'rating', 'orating', 'ow', 'ol', 'dayStreak', 'dayBest', 'lastDay', 'bonusDay', 'laps', 'lapDone', 'own'];

function defWallet() {
  return { coins: D.START_COINS, prestige: 0, rating: 1000, orating: 1000, ow: 0, ol: 0, dayStreak: 0, dayBest: 0,
    lastDay: '', bonusDay: '', laps: 0, lapDone: false, own: [], botLast: 0, botDay: '', botCoins: 0, v: 1 };
}
function num(x, d, lo, hi) { x = Number(x); if (!isFinite(x)) return d; return Math.max(lo, Math.min(hi, Math.round(x))); }
/* Primera vez: se arma la billetera con el progreso que el jugador ya tenía guardado en la nube (una sola vez, con topes). */
function fromSaved(p) {
  const w = defWallet();
  if (!p || typeof p !== 'object') return w;
  w.coins = num(p.coins, D.START_COINS, 0, 20000);
  w.prestige = num(p.prestige, 0, 0, D.PMAX);
  w.rating = num(p.rating, 1000, 0, 2000);
  w.orating = num(p.orating, 1000, 0, 2000);
  w.ow = num(p.ow, 0, 0, 100000); w.ol = num(p.ol, 0, 0, 100000);
  w.dayStreak = num(p.dayStreak, 0, 0, 10000); w.dayBest = num(p.dayBest, 0, 0, 10000);
  w.lastDay = typeof p.lastDay === 'string' ? p.lastDay.slice(0, 12) : '';
  w.bonusDay = typeof p.bonusDay === 'string' ? p.bonusDay.slice(0, 12) : '';
  w.laps = num(p.laps, 0, 0, D.NLAPS); w.lapDone = !!p.lapDone;
  w.own = Array.isArray(p.own) ? p.own.filter(function (k) { return D.LOOK_PRICE[k] != null; }).slice(0, 40) : [];
  return w;
}
/* Lo que el juego ve de la billetera. */
function pub(w) { const o = {}; WALLET_KEYS.forEach(function (k) { o[k] = w[k]; }); return o; }

/* Día de Panamá (UTC-5, sin horario de verano): igual que dayNo() del juego para quien juega en Panamá. */
function dayNo(ms) { return Math.floor((ms - 5 * 3600e3) / 864e5); }

function rankFloor(pr) {
  let ri = 0;
  D.RANKS.forEach(function (x) { if (pr >= x[0]) ri = x[1]; });
  return D.RANKS.filter(function (x) { return x[1] === ri; })[0][0];
}
/* Suma o resta prestigio como addPr() del juego: nunca baja del nivel I del rango alcanzado, tope 2,500, y al llegar
   al tope se gana la vuelta (emblema). Devuelve el cambio real. */
function prApply(w, d) {
  const cur = w.prestige || 0, v = Math.min(D.PMAX, Math.max(rankFloor(cur), cur + d));
  w.prestige = v;
  if (v >= D.PMAX && !w.lapDone) { w.lapDone = true; if (w.laps < D.NLAPS) w.laps++; }
  return v - cur;
}
/* Solo cambia el valor (para el prestigio que se ve en la mesa durante la partida). */
function prStep(cur, d) { return Math.min(D.PMAX, Math.max(rankFloor(cur), cur + d)); }

function elo(mine, opp, won) {
  const exp = 1 / (1 + Math.pow(10, (opp - mine) / 400)), d = Math.round(D.ELO_K * ((won ? 1 : 0) - exp));
  return won ? Math.max(1, d) : Math.min(-1, d);
}
/* Premio diario: una vez por día, por la primera partida terminada. Devuelve las monedas dadas (0 si ya se cobró hoy). */
function daily(w, now) {
  const t = dayNo(now), today = String(t);
  if (w.bonusDay === today) return 0;
  const last = w.lastDay ? Number(w.lastDay) : null;
  if (last !== t) {
    w.dayStreak = (last != null && t - last === 1) ? (w.dayStreak || 0) + 1 : 1;
    w.dayBest = Math.max(w.dayBest || 0, w.dayStreak); w.lastDay = today;
  }
  const bon = D.DAILY[Math.min(7, Math.max(1, w.dayStreak)) - 1];
  w.bonusDay = today; w.coins += bon;
  return bon;
}

/* Resultado de una partida contra bots (la partida se juega en el aparato; aquí se ponen los límites). */
function botResult(w, a, now) {
  const lvl = D.LV_COINS[a && a.lvl] != null ? a.lvl : null;
  if (!lvl) return { err: 'nivel' };
  const sc = Array.isArray(a.sc) ? a.sc.map(function (x) { return num(x, 0, 0, 500); }) : null;
  if (!sc || sc.length !== 2) return { err: 'marcador' };
  const won = sc[0] >= D.META && sc[0] > sc[1];
  if (!won && !(sc[1] >= D.META && sc[1] > sc[0])) return { err: 'marcador' };
  if (now - (w.botLast || 0) < D.BOT_LIMITS.minGapMs) return { err: 'pronto', wait: D.BOT_LIMITS.minGapMs - (now - (w.botLast || 0)) };
  w.botLast = now;
  const today = String(dayNo(now));
  if (w.botDay !== today) { w.botDay = today; w.botCoins = 0; }
  let coins = won ? D.LV_COINS[lvl] + (sc[1] === 0 ? 50 : 0) : 10;
  const room = Math.max(0, D.BOT_LIMITS.coinsPerDay - w.botCoins), capped = coins > room;
  coins = Math.min(coins, room);
  w.coins += coins; w.botCoins += coins;
  const oldR = w.rating;
  w.rating = Math.max(0, oldR + elo(oldR, D.BOT_ELO[lvl], won));
  const prd = num(a.prd, 0, -D.BOT_LIMITS.prPerGame, D.BOT_LIMITS.prPerGame);
  const prReal = prApply(w, prd);
  const bon = daily(w, now);
  return { ok: true, won: won, coins: coins, capped: capped, rating: [oldR, w.rating], pr: prReal, daily: bon };
}

module.exports = { WALLET_KEYS, defWallet, fromSaved, pub, dayNo, rankFloor, prApply, prStep, elo, daily, botResult };
