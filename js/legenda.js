'use strict';
/* Le legende fanno da filtro: il clic isola la voce scelta, un secondo clic le riaccende tutte. */

/* `nascoste` è modificato sul posto; `tutte` sono le voci della legenda mostrata. */
function isola(nascoste, chiave, tutte) {
  const sola = !nascoste.has(chiave) && tutte.every((k) => k === chiave || nascoste.has(k));
  tutte.forEach((k) => { if (sola || k === chiave) nascoste.delete(k); else nascoste.add(k); });
}

if (typeof module !== 'undefined') module.exports = { isola };
