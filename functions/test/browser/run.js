/* Prueba de punta a punta en Chrome: 3 personas en la misma Mesa de 50 con un Firebase simulado en memoria.
   El "servidor" es el mismo core.js de functions/. Uso: node functions/test/browser/run.js  (tarda ~6 minutos). */
'use strict';
const path = require('path'), fs = require('fs');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..', '..', '..'), FAKE = path.join(__dirname, 'fake');
const C = require('../../core'), M = require('../memstore');

const st = M.mk(), fsdocs = {}, pages = [];
const LAT = 60;
const walletTx = st.walletTx;
st.walletTx = function (uid, fn) {
  const d = fsdocs['users/' + uid];
  if (!st.wallets[uid]) st.users[uid] = d && d.data ? JSON.parse(d.data) : null;
  return walletTx(uid, fn).then(function (r) { flushSoon(); return r; });
};
st.listeners.push(function () { flushSoon(); });
const stats = { calls: {}, denied: [] };

function canRead(uid, p) {
  const k = p.split('/');
  if (k[0] === 'rooms') return true;
  if (k[0] !== 'og') return false;
  if (k.length < 3) return false;
  if (['meta', 'players', 'log'].indexOf(k[2]) >= 0) return true;
  if ((k[2] === 'hands' || k[2] === 'res') && k[3] === uid) return true;
  return false;
}
function canWrite(uid, p, v) {
  const k = p.split('/');
  if (k[0] === 'rooms') return true;
  return k[0] === 'og' && k[2] === 'players' && k[3] === uid && k[4] === 'on' && typeof v === 'boolean' && st.get('og/' + k[1] + '/players/' + uid + '/t') != null;
}
function fsVal(p) {
  const k = p.split('/');
  if (k[0] === 'wallet') return st.wallets[k[1]] ? JSON.parse(JSON.stringify(st.wallets[k[1]])) : null;
  return fsdocs[p] || null;
}
let flushT = null;
function flushSoon() { if (!flushT) flushT = setTimeout(flush, LAT); }
function flush() {
  flushT = null;
  pages.forEach(function (pg) {
    if (pg.closed) return;
    pg.subs.forEach(function (s, id) {
      const v = s.kind === 'fs' ? fsVal(s.path) : st.get(s.path), j = JSON.stringify(v);
      if (j === s.last) return;
      s.last = j;
      pg.page.evaluate(function (a) { window.__fbpush(a[0], a[1]); }, [id, v]).catch(function () {});
    });
  });
}
async function handle(pg, op, a) {
  const uid = pg.uid;
  await new Promise(function (r) { setTimeout(r, LAT); });
  if (op === 'sub') {
    if (a.kind === 'rt' && !canRead(uid, a.path)) { stats.denied.push(uid + ' leer ' + a.path); return { err: 'permission_denied' }; }
    if (a.kind === 'fs' && a.path.split('/')[1] !== uid) { stats.denied.push(uid + ' leer ' + a.path); return { err: 'permission_denied' }; }
    pg.subs.set(a.id, { kind: a.kind, path: a.path, last: undefined }); flushSoon(); return { ok: true };
  }
  if (op === 'unsub') { pg.subs.delete(a.id); return { ok: true }; }
  if (op === 'rtGet') { if (!canRead(uid, a.path)) { stats.denied.push(uid + ' leer ' + a.path); return { err: 'permission_denied' }; } return { v: st.get(a.path) }; }
  if (op === 'rtSet') { if (!canWrite(uid, a.path, a.v)) { stats.denied.push(uid + ' escribir ' + a.path); return { err: 'permission_denied' }; } st.set(a.path, a.v); return { ok: true }; }
  if (op === 'onDisc') { pg.disc.push(a); return { ok: true }; }
  if (op === 'fsGet') return a.path.split('/')[1] === uid ? fsVal(a.path) : null;
  if (op === 'fsSet') {
    if (a.path !== 'users/' + uid) { stats.denied.push(uid + ' escribir ' + a.path); return { err: 'permission_denied' }; }
    fsdocs[a.path] = a.v; flushSoon(); return { ok: true };
  }
  if (op === 'fn') {
    stats.calls[a.name] = (stats.calls[a.name] || 0) + 1;
    try { return await C[a.name](st, uid, a.data || {}, Date.now()); }
    catch (e) { return { __err: e.mp || e.message, code: e.code || 'internal' }; }
  }
  return { err: 'op' };
}

async function mkPage(browser, uid, local) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 760 }, serviceWorkers: 'block' });
  const pg = { uid: uid, subs: new Map(), disc: [], closed: false, errors: [] };
  await ctx.exposeBinding('__fbcall', function (src, op, j) { return handle(pg, op, JSON.parse(j)).then(function (r) { return JSON.stringify(r === undefined ? null : r); }); });
  await ctx.addInitScript(function (a) {
    window.__FAKEUSER = a.uid;
    if (!localStorage.getItem('domino-proto-1')) localStorage.setItem('domino-proto-1', JSON.stringify(a.local));
  }, { uid: uid, local: local });
  await ctx.route('**/*', function (route) {
    const u = new URL(route.request().url());
    if (u.hostname === 'www.gstatic.com' && u.pathname.indexOf('/firebasejs/') === 0) {
      const f = path.join(FAKE, path.basename(u.pathname));
      return fs.existsSync(f) ? route.fulfill({ path: f, contentType: 'text/javascript' }) : route.abort();
    }
    if (u.hostname === 'domino.test') {
      let f = path.join(ROOT, u.pathname === '/' ? 'index.html' : u.pathname);
      if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: '' });
      if (/index\.html$/.test(f)) {
        let h = fs.readFileSync(f, 'utf8');
        h = h.replace('  function humanPlay(i, side) {', '  window.__T = { G: function () { return G; }, MP: function () { return MP; }, P: function () { return P; }, join: function (i) { olJoin(i); }, play: function (i, s) { humanPlay(i, s); },' +
          ' call: function (t) { callTarget = t; }, walBot: function (r) { walBot(r); }, FB: function () { return FB; } };\n' +
          '  var __toast = toast; toast = function (m, k) { (window.__toasts = window.__toasts || []).push(m); return __toast(m, k); };\n  function humanPlay(i, side) {');
        return route.fulfill({ body: h, contentType: 'text/html' });
      }
      return route.fulfill({ path: f });
    }
    return route.abort();
  });
  const page = await ctx.newPage();
  page.on('pageerror', function (e) { pg.errors.push(String(e && e.message)); });
  page.on('console', function (m) { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) pg.errors.push(m.text()); });
  pg.page = page; pg.ctx = ctx;
  pages.push(pg);
  await page.goto('https://domino.test/index.html');
  return pg;
}
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function log() { console.log.apply(console, ['[' + new Date().toISOString().slice(11, 19) + ']'].concat([].slice.call(arguments))); }

(async function main() {
  const t0 = Date.now();
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const base = { gift: true, v: 99, seen: true, wins: 3, losses: 2 };
  // A ya tenía progreso en la nube (migración). B es nuevo. C tiene pocas monedas y deja pasar el reloj.
  fsdocs['users/A'] = { data: JSON.stringify(Object.assign({}, base, { alias: 'Ana', coins: 1200, prestige: 150, orating: 1000, wins: 30, losses: 10 })), games: 40 };
  fsdocs['users/C'] = { data: JSON.stringify(Object.assign({}, base, { alias: 'Ceci', coins: 300, prestige: 40, wins: 6, losses: 2 })), games: 8 };
  const A = await mkPage(browser, 'A', Object.assign({}, base, { alias: 'Ana', coins: 9999 }));
  const B = await mkPage(browser, 'B', Object.assign({}, base, { alias: 'Beto', coins: 700, prestige: 20 }));
  const Cc = await mkPage(browser, 'C', Object.assign({}, base, { alias: 'Ceci', coins: 300 }));
  await sleep(2500);
  const coins0 = {};
  for (const pg of pages) { const w = st.wallets[pg.uid]; coins0[pg.uid] = w && w.coins; log(pg.uid, 'billetera inicial', w ? JSON.stringify({ coins: w.coins, prestige: w.prestige, orating: w.orating }) : 'NO HAY', '| en pantalla:', await pg.page.evaluate(function () { return window.__T.P().coins; })); }
  if (coins0.A !== 1200) throw new Error('La migración de A debía dar 1200 monedas (no las 9999 del aparato)');
  // Los tres entran a la Mesa de 50
  for (const pg of pages) { await pg.page.evaluate(function () { window.__T.join(0); }); await sleep(400); }
  await sleep(1500);
  const code = await A.page.evaluate(function () { var m = window.__T.MP(); return m && m.code; });
  log('Mesa', code, 'personas en sala:', Object.keys(st.get('og/' + code + '/players') || {}).length, '| monedas A tras pagar:', st.wallets.A.coins);
  const shot = path.join(__dirname, 'shots'); fs.mkdirSync(shot, { recursive: true });
  await A.page.screenshot({ path: path.join(shot, '1-sala.png') });
  // Esperar a que empiece (20 s)
  for (let k = 0; k < 60 && st.get('og/' + code + '/meta/status') !== 'play'; k++) await sleep(500);
  log('Estado:', st.get('og/' + code + '/meta/status'), '| asientos:', JSON.stringify(st.get('og/' + code + '/meta/seats')));
  let reloaded = false, leaks = 0, plays = 0, sleepyWaits = 0, backs = 0, lastLog = 0;
  const deadline = Date.now() + 9 * 60000;
  while (Date.now() < deadline) {
    const m = st.get('og/' + code + '/meta');
    if (!m || m.status === 'done') break;
    for (const pg of pages) {
      const s = await pg.page.evaluate(function () {
        var T = window.__T, G = T.G(), MP = T.MP();
        if (!G || !G.mp || !G.H) return { none: true };
        var H = G.H, leak = false;
        if (!H.over) for (var p = 1; p < 4; p++) H.hands[p].forEach(function (t) { if (t[0] !== -9) leak = true; });
        if (MP.auto) { document.getElementById('modal').hidden || document.querySelector('#modalCard [data-act="mp-back"]') ? 0 : 0; var bs = document.getElementById('btnSing'); return { back: bs && bs.textContent === 'Volver a jugar' && !bs.disabled && !bs.hidden, leak: leak }; }
        if (H.over || H.turn !== 0 || MP.pending || MP.auto) return { leak: leak };
        var lm = E.legalMoves(H, 0);
        return { lm: lm, leak: leak, n: H.hands[0].length };
      }).catch(function () { return { none: true }; });
      if (s.leak) leaks++;
      if (s.back) { backs++; await pg.page.evaluate(function () { var m = document.querySelector('#modalCard [data-act="mp-back"]'); if (m) document.getElementById('modal').hidden = true; document.getElementById('btnSing').click(); }); continue; }
      if (!s.lm || !s.lm.length) continue;
      if (pg.uid === 'C') { // C deja pasar el reloj en sus 3 primeros turnos: el servidor juega por ella y luego pone un bot
        pg.slept = pg.slept || new Set();
        const key = await pg.page.evaluate(function () { var G = window.__T.G(); return G.handNo + ':' + G.H.played.length; });
        if (pg.slept.size < 3 || pg.slept.has(key)) { if (!pg.slept.has(key) && pg.slept.size < 3) { pg.slept.add(key); sleepyWaits++; } if (pg.slept.has(key)) continue; }
      }
      const mv = s.lm[Math.floor(Math.random() * s.lm.length)];
      await pg.page.evaluate(function (a) {
        var T = window.__T, G = T.G();
        if (Math.random() < 0.25) T.call(1);
        if (Math.random() < 0.15 && E.canBet(G.H, 0)) E.declareBet(G.H, 0, 'domino');
        T.play(a.i, a.side);
      }, mv).catch(function (e) { pg.errors.push('play ' + e.message); });
      plays++;
      if (!reloaded && plays === 14) {
        reloaded = true; log('B recarga la página a mitad de partida');
        await B.page.reload(); B.subs.clear();
      }
    }
    if (Date.now() - lastLog > 30000) { lastLog = Date.now(); log('Marcador servidor', JSON.stringify(st.get('og/' + code + '/log') ? JSON.parse(st.get('og/' + code + '/log').slice(-1)[0]).sc || '' : ''), 'jugadas humanas:', plays); }
    await sleep(350);
  }
  await sleep(4000);
  const log2 = st.get('og/' + code + '/log'), fin = JSON.parse(log2[log2.length - 1]);
  log('Fin en servidor:', JSON.stringify({ sc: fin.sc, res: fin.res }));
  await sleep(3000);
  let ok = true;
  for (const pg of pages) {
    const v = await pg.page.evaluate(function () {
      var T = window.__T, G = T.G(), P = T.P();
      var card = document.querySelector('#modalCard'), txt = card ? card.innerText : '';
      return { sc: G && G.scores, done: G && G.done, final: /Partida (ganada|perdida)/.test(txt), coins: P.coins, orating: P.orating, prestige: P.prestige, toasts: (window.__toasts || []).filter(function (t) { return /Reacomodando|No pude|No se pudo/.test(t); }), txt: txt.slice(0, 300) };
    });
    const w = st.wallets[pg.uid];
    log(pg.uid, 'marcador en pantalla', JSON.stringify(v.sc), '| final visible:', v.final, '| monedas pantalla/servidor:', v.coins, '/', w.coins, '| rating en línea:', v.orating, '/', w.orating, '| prestigio:', v.prestige, '/', w.prestige);
    if (v.toasts.length) log('  avisos raros:', JSON.stringify(v.toasts));
    if (pg.errors.length) log('  errores:', JSON.stringify(pg.errors.slice(0, 5)));
    const mySc = (await pg.page.evaluate(function () { return window.__T.MP() ? window.__T.MP().k : null; }));
    const want = (st.get('og/' + code + '/meta/seats') || []).findIndex(function (x) { return x && x.u === pg.uid; }) % 2 ? [fin.sc[1], fin.sc[0]] : fin.sc;
    void mySc;
    if (!v.final || JSON.stringify(v.sc) !== JSON.stringify(want) || v.coins !== w.coins || v.prestige !== w.prestige || v.orating !== w.orating) ok = false;
    await pg.page.screenshot({ path: path.join(shot, '2-final-' + pg.uid + '.png') });
  }
  log('Fichas ajenas vistas en algún aparato:', leaks, '| lecturas o escrituras prohibidas:', stats.denied.length, JSON.stringify(stats.denied.slice(0, 5)));
  log('Llamadas al servidor:', JSON.stringify(stats.calls), '| turnos que C dejó pasar:', sleepyWaits, '| C volvió de "bot juega por ti":', backs);
  if (!backs) ok = false;
  // Partida con bots: el resultado lo guarda el servidor
  const before = st.wallets.B.coins;
  await B.page.evaluate(function () { window.__T.walBot({ lvl: 'facil', sc: [80, 0], prd: 4 }); });
  await sleep(1500);
  log('Bots: B ganó en Fácil con zapatero → monedas', before, '→', st.wallets.B.coins, '| en pantalla:', await B.page.evaluate(function () { return window.__T.P().coins; }));
  if (st.wallets.B.coins < before + 100) ok = false;
  if (leaks || stats.denied.length) ok = false;
  log(ok ? 'PRUEBA OK' : 'PRUEBA CON PROBLEMAS', 'en', Math.round((Date.now() - t0) / 1000), 's');
  await browser.close();
  process.exit(ok ? 0 : 1);
})().catch(function (e) { console.error(e); process.exit(1); });
