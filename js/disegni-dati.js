'use strict';
/* I tratti disegnati a mano: funzioni pure. Un disegno: {id, tipo, nome, linea: [[lon, lat], …], periodi}.
   Sta in evento.disegni, mai fra gli interventi: non ha archi e il calcolo non lo vede. */
const PUNTI_MASSIMI = 200;  // come in js/strade/file-evento.js
const PIXEL_MINIMI = 6;

/* Metri fra due punti lon/lat vicini, su un piano locale. */
function metriFra([x1, y1], [x2, y2]) {
  const grado = 111195;
  return Math.hypot((x2 - x1) * grado * Math.cos((y1 + y2) * Math.PI / 360), (y2 - y1) * grado);
}

const lunghezzaLinea = (linea) => Math.round(linea.slice(1).reduce((s, p, i) => s + metriFra(linea[i], p), 0));

/* La linea con un punto in più. Troppo vicino all'ultimo (il secondo clic di un doppio clic) o oltre il limite,
   la linea resta com'è. */
function aggiungiPunto(linea, punto, metriPerPixel = 0) {
  if (linea.length >= PUNTI_MASSIMI) return linea;
  if (linea.length && metriFra(linea.at(-1), punto) < Math.max(1, PIXEL_MINIMI * metriPerPixel)) return linea;
  return [...linea, punto];
}

/* Il disegno nella forma che elenchi, schede e stampa si aspettano da un intervento. */
const comeVoce = (d) => ({ ...d, via: d.nome, senso: 'entrambi', lunghezza_m: lunghezzaLinea(d.linea), tratto: [], disegno: true });

/* Vero se un periodo attraversa la fetta {data, inizio, fine}; `intervalliDi` è quella di interventi-mappa.js. */
function attivoNellaFetta(d, fetta, intervalliDi) {
  const giorno = Date.parse(`${fetta.data}T00:00Z`);
  const istante = (ora) => giorno + (Number(ora.slice(0, 2)) * 60 + Number(ora.slice(3, 5))) * 6e4;  // anche «24:00»
  const [da, a] = [istante(fetta.inizio), istante(fetta.fine)];
  return d.periodi.flatMap(intervalliDi).some(([x, y]) => x < a && y > da);
}

if (typeof module !== 'undefined') {
  module.exports = { PUNTI_MASSIMI, lunghezzaLinea, aggiungiPunto, comeVoce, attivoNellaFetta };
}
