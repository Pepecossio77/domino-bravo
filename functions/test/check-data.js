/* Revisa que data.js del servidor coincida con index.html (bots, mesas, precios, rangos). */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), D = require('../data');
const html = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
function grab(re) { const m = html.match(re); if (!m) throw new Error('No encontré ' + re); return m[0]; }
const ctx = {};
vm.createContext(ctx);
vm.runInContext(grab(/var BOTS = \{[\s\S]*?\n  \};/) + '\n' + grab(/  BOTS\.micaela\.style[\s\S]*?BOTS\.rangu\.style = [^\n]*/) + '\nthis.BOTS = BOTS;', ctx);
vm.runInContext(grab(/var OL = \[[\s\S]*?\];/) + '\nthis.OL = OL;', ctx);
vm.runInContext(grab(/var MYLOOKS = \[[\s\S]*?\];/) + '\nthis.MYLOOKS = MYLOOKS;', ctx);
vm.runInContext(grab(/var RANGOS = \[[\s\S]*?\]\]\];/) + '\nthis.RANGOS = RANGOS;', ctx);
vm.runInContext(grab(/var LV = \[[\s\S]*?\n  \];/) + '\nthis.LV = LV;', ctx);
const bad = [];
function eq(a, b, what) { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(what + ': ' + JSON.stringify(a) + ' vs ' + JSON.stringify(b)); }
Object.keys(ctx.BOTS).forEach(function (k) { const b = ctx.BOTS[k]; eq(D.BOTS[k] && D.BOTS[k].level, b.level, 'nivel ' + k); eq((D.BOTS[k] && D.BOTS[k].style) || null, b.style || null, 'estilo ' + k); });
eq(Object.keys(D.BOTS).sort(), Object.keys(ctx.BOTS).sort(), 'lista de bots');
eq(D.OL, ctx.OL, 'mesas en línea');
const price = {}; ctx.MYLOOKS.forEach(function (l) { price[l[0]] = l[2]; }); eq(D.LOOK_PRICE, price, 'precios');
eq(D.RANGOS, ctx.RANGOS, 'rangos');
ctx.LV.forEach(function (lv) { eq(D.LV_COINS[lv.id], lv.coins, 'monedas ' + lv.id); eq(D.LV_BOTS[lv.id], lv.bots, 'bots ' + lv.id); });
[['META', /var META = (\d+)/], ['PMAX', /var PMAX = (\d+)/], ['START_COINS', /var START_COINS = (\d+)/]].forEach(function (x) { eq(D[x[0]], +html.match(x[1])[1], x[0]); });
eq(D.BOT_ELO, JSON.parse(html.match(/var BOT_ELO = (\{[^}]*\})/)[1].replace(/(\w+):/g, '"$1":')), 'BOT_ELO');
if (bad.length) { console.error('DIFERENCIAS:\n' + bad.join('\n')); process.exit(1); }
console.log('data.js coincide con index.html');
