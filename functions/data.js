/* Datos del juego que el servidor necesita. Son copia de index.html: test/check-data.js revisa que coincidan. */
'use strict';

const META = 75;
const PMAX = 2500, NLAPS = 8;
const RANGOS = [['Soldado', [0, 10, 20]], ['Jinete', [30, 45, 60]], ['Guerrero', [75, 100, 125]],
  ['Comandante', [150, 185, 220]], ['General', [255, 305, 355]], ['Lord', [405, 470, 535]],
  ['Rey', [600, 685, 770]], ['Héroe', [855, 960, 1065]], ['Inmortal', [1170, 1295, 1420]],
  ['Titán', [1545, 1705, 1865, 2020, 2180, 2340, 2500]]];
const RANKS = [];
RANGOS.forEach(function (r, ri) { r[1].forEach(function (t, li) { RANKS.push([t, ri, li]); }); });

const BOT_ELO = { facil: 900, medio: 1150, experto: 1400, leyenda: 1700 }, ELO_K = 24;
const LV_COINS = { facil: 50, medio: 100, experto: 200, leyenda: 500 };
const LV_BOTS = {
  facil: ['henry', 'daniel', 'chela', 'rafa', 'yadi'],
  medio: ['berta', 'gabo', 'yeya', 'cheo', 'nino'],
  experto: ['micaela', 'gollo', 'tito', 'lucho', 'mari'],
  leyenda: ['pepe', 'amed', 'matu', 'dmica', 'tgollo', 'rangu', 'chalao']
};
/* Nivel y carácter de cada bot (style), igual que BOTS en index.html. */
const BOTS = {
  micaela: { level: 'experto', style: { callShift: 0.04, betShift: 0.03, trap: 0.65 } },
  gollo: { level: 'experto', style: { callShift: -0.04, betShift: -0.03, trap: 0.4, lam: 0.6 } },
  tito: { level: 'experto', style: { callShift: -0.04, betShift: -0.03, trap: 0.4 } },
  berta: { level: 'medio' },
  gabo: { level: 'medio', style: { talk: 0.6 } },
  henry: { level: 'facil' },
  daniel: { level: 'facil' },
  pepe: { level: 'leyenda', style: { callShift: 0.08, betShift: 0.05, trap: 0.75 } },
  amed: { level: 'leyenda', style: { callShift: 0.08, betShift: 0.05, trap: 0.8, lam: 1.2 } },
  matu: { level: 'leyenda', style: { trap: 0.5 } },
  dmica: { level: 'leyenda', style: { callShift: -0.04, betShift: -0.03, trap: 0.4 } },
  tgollo: { level: 'leyenda', style: { callShift: -0.04, betShift: -0.03, trap: 0.4, lam: 0.6 } },
  rangu: { level: 'leyenda', style: { callShift: -0.06, betShift: -0.05, trap: 0.35 } },
  chalao: { level: 'leyenda', style: { callShift: 0.06, betShift: 0.06, trap: 0.75 } },
  chela: { level: 'facil', style: { talk: 3 } },
  rafa: { level: 'facil', style: { sloppy: 0.2 } },
  yadi: { level: 'facil', style: { talk: 0.5 } },
  yeya: { level: 'medio', style: { sure: true } },
  cheo: { level: 'medio', style: { talk: 0.6, trap: 0.15 } },
  nino: { level: 'medio', style: { trap: 0.3 } },
  lucho: { level: 'experto', style: { callShift: -0.04, betShift: -0.04, trap: 0.38 } },
  mari: { level: 'experto', style: { callShift: 0.06, betShift: 0.05, trap: 0.65 } }
};
/* Precios de los estilos de avatar (MYLOOKS). */
const LOOK_PRICE = { me: 0, bob: 0, long: 0, curly: 0, bald: 0, blond: 150, black: 200, stache: 200, grey: 250,
  glasses: 300, bun: 350, bunglasses: 350, matu: 400, wrap: 400, cap: 500, hat: 600 };

/* Mesas en línea (OL en index.html). */
const OL = [
  { e: 50, r: 0, lvl: 'medio' }, { e: 100, r: 1050, lvl: 'medio' }, { e: 200, r: 1150, lvl: 'experto' },
  { e: 400, r: 1300, lvl: 'experto' }, { e: 800, r: 1500, lvl: 'leyenda' }, { e: 1500, r: 1800, lvl: 'leyenda' }
];
const OL_WAIT = 20000, OL_CLOCK = 15, OL_NEXT = 5000;
const START_COINS = 500;
const DAILY = [50, 60, 70, 80, 85, 90, 100];

/* Ritmo de la mesa en línea (milisegundos). */
const PACE = {
  bot: 1900,        // pausa antes de que juegue un bot (o un humano que se fue / con bot)
  off: 5000,        // pausa para alguien desconectado
  clock: OL_CLOCK * 1000,
  grace: 2500,      // margen por demora de la red antes de que el reloj juegue por la persona
  endHand: 1900,    // la mesa espera esto antes de mostrar el resultado de la mano
  next: OL_NEXT     // y esto con el resultado en pantalla antes de repartir
};

/* Límites de las partidas con bots (decididos el 15 dic, se pueden cambiar). */
const BOT_LIMITS = { minGapMs: 60000, coinsPerDay: 5000, prPerGame: 25 };

module.exports = { META, PMAX, NLAPS, RANGOS, RANKS, BOT_ELO, ELO_K, LV_COINS, LV_BOTS, BOTS, LOOK_PRICE, OL, OL_WAIT, OL_CLOCK, OL_NEXT, START_COINS, DAILY, PACE, BOT_LIMITS };
