/* Servidor de Domino Bravo (Cloud Functions de Firebase, plan Blaze). Ver core.js y game.js. */
'use strict';
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { onSchedule } = require('firebase-functions/v2/scheduler');
const { setGlobalOptions, logger } = require('firebase-functions/v2');
const admin = require('firebase-admin');
const C = require('./core');
const W = require('./wallet');

admin.initializeApp({ databaseURL: 'https://domino-bravo-default-rtdb.firebaseio.com' });
/* maxInstances pone un techo al gasto: nunca habrá más de 10 copias del servidor a la vez. */
setGlobalOptions({ region: 'us-central1', maxInstances: 10, memory: '512MiB', timeoutSeconds: 30 });

const rt = admin.database(), fs = admin.firestore();

/* "Store" real: base en tiempo real (mesas) y Firestore (billetera). */
const st = {
  log: function () { logger.warn.apply(logger, arguments); },
  rtGet: async function (path) { return (await rt.ref(path).once('value')).val(); },
  rtSet: function (path, v) { return rt.ref(path).set(v); },
  rtTx: async function (path, fn) {
    const r = await rt.ref(path).transaction(fn, undefined, false);
    return { committed: r.committed, value: r.snapshot.val() };
  },
  walletTx: function (uid, fn) {
    const wref = fs.collection('wallet').doc(uid), uref = fs.collection('users').doc(uid);
    return fs.runTransaction(async function (tx) {
      const snap = await tx.get(wref);
      let w, fresh = false;
      if (snap.exists) w = Object.assign(W.defWallet(), snap.data());
      else {
        /* Primera vez: se pasa el progreso guardado en la nube (una sola vez y con topes). */
        const us = await tx.get(uref);
        let saved = null;
        try { saved = us.exists && us.data().data ? JSON.parse(us.data().data) : null; } catch (e) { saved = null; }
        w = W.fromSaved(saved); fresh = true;
      }
      const r = fn(w) || {};
      if (!r.keep || fresh) tx.set(wref, Object.assign({}, w, { updatedAt: admin.firestore.FieldValue.serverTimestamp() }));
      return r.out;
    });
  }
};

function call(handler) {
  return onCall({ cors: true }, async function (req) {
    if (!req.auth) throw new HttpsError('unauthenticated', 'cuenta');
    try { return await handler(st, req.auth.uid, req.data || {}, Date.now()); }
    catch (e) {
      if (e instanceof HttpsError) throw e;
      if (e && e.code && e.mp) throw new HttpsError(e.code, e.mp);
      logger.error(e);
      throw new HttpsError('internal', 'error');
    }
  });
}

exports.walletGet = call(C.walletGet);
exports.olJoin = call(C.olJoin);
exports.olMove = call(C.olMove);
exports.olPoke = call(C.olPoke);
exports.olBack = call(C.olBack);
exports.olLeave = call(C.olLeave);
exports.botEnd = call(C.botEnd);
exports.dailyClaim = call(C.dailyClaim);
exports.buyLook = call(C.buyLook);
exports.lapReset = call(C.lapReset);
exports.olSweep = onSchedule({ schedule: 'every 5 minutes', timeoutSeconds: 120 }, async function () {
  const n = await C.sweep(st, Date.now());
  if (n) logger.info('Limpieza de mesas: ' + n + ' avisos');
});
