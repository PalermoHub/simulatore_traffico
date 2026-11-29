'use strict';
/* Il motivo di una chiusura: quello scritto per l'intervento, altrimenti la causa dell'evento. Funzioni pure. */
const MOTIVO_MASSIMO = 120;  // come in js/strade/file-evento.js e scripts/importa.py

/* «altro evento» non spiega niente: da solo non si mostra. */
const motivoCausa = (causa) => (causa && causa !== 'altro evento' ? causa : '');

const motivoDi = (voce, causa) => voce.motivo?.trim() || motivoCausa(causa);

/* Quello da ripetere via per via: solo se scritto e diverso dalla causa, che la legenda dice già. */
function motivoProprio(voce, causa) {
  const scritto = voce.motivo?.trim() || '';
  return scritto.toLowerCase() === (causa || '').toLowerCase() ? '' : scritto;
}

if (typeof module !== 'undefined') module.exports = { MOTIVO_MASSIMO, motivoCausa, motivoDi, motivoProprio };
