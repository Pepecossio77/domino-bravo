/* Copia el motor del juego (primer <script> de index.html) a functions/engine.js.
   Así el servidor usa exactamente las mismas reglas que el juego. Se corre antes de cada despliegue. */
'use strict';
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
const a = html.indexOf('<script>'), b = html.indexOf('</script>', a);
if (a < 0 || b < 0) throw new Error('No encontré el motor en index.html');
const code = html.slice(a + 8, b);
if (!/module\.exports\s*=\s*E/.test(code)) throw new Error('El motor no exporta E');
const out = '/* ARCHIVO GENERADO por tools/sync-engine.js desde index.html. No editar a mano. */\n' + code.trim() + '\n';
fs.writeFileSync(path.join(__dirname, '..', 'engine.js'), out);
console.log('engine.js actualizado (' + out.length + ' bytes)');
