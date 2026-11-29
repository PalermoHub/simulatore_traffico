'use strict';
/* I tratti disegnati a mano: funzioni pure. Un disegno: {id, tipo, nome, linea: [[lon, lat], …], periodi}.
   Sta in evento.disegni, mai fra gli interventi. Nel calcolo e nei posti auto contano le sole strade confermate,
   in `aggancio`: {scoperto_m, voci: [{via, lunghezza_m, archi, posti}]}. */
const SCOPERTO_DA_DIRE_M = 10;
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

const agganciato = (d) => Boolean(d.aggancio?.voci?.length);

/* Il disegno nella forma che elenchi, schede e stampa si aspettano da un intervento. */
const comeVoce = (d) => ({ ...d, via: d.nome, senso: 'entrambi', lunghezza_m: lunghezzaLinea(d.linea), tratto: [], disegno: true,
  ...(agganciato(d) ? { posti: d.aggancio.voci.flatMap((v) => v.posti || []) } : {}) });

/* Gli interventi che il disegno porta nel calcolo: uno per pezzo. È nucleo.interventi_di_calcolo in Python. */
const interventiDaDisegno = (d) => (d.aggancio?.voci || []).map((v, n) => ({ id: `${d.id}~${n}`, tipo: d.tipo, senso: 'entrambi',
  via: v.via, lunghezza_m: v.lunghezza_m, tratto: v.archi, posti: v.posti, periodi: d.periodi,
  ...(d.motivo ? { motivo: d.motivo } : {}),
  ...(d.capacita_residua != null ? { capacita_residua: d.capacita_residua } : {}),
  ...(d.velocita != null ? { velocita: d.velocita } : {}) }));

function notaDisegno(d) {
  if (!agganciato(d)) return 'Disegnato a mano: non entra nel calcolo.';
  const vie = [...new Set(d.aggancio.voci.map((v) => v.via))].join(', ');
  const fuori = d.aggancio.scoperto_m >= SCOPERTO_DA_DIRE_M
    ? ` Circa ${d.aggancio.scoperto_m} m della linea non hanno una strada confermata: lì il calcolo non cambia.` : '';
  return `Disegnato a mano. Nel calcolo contano: ${vie}.${fuori}`;
}

/* Vero se un periodo attraversa la fetta {data, inizio, fine}; `intervalliDi` è quella di interventi-mappa.js. */
function attivoNellaFetta(d, fetta, intervalliDi) {
  const giorno = Date.parse(`${fetta.data}T00:00Z`);
  const istante = (ora) => giorno + (Number(ora.slice(0, 2)) * 60 + Number(ora.slice(3, 5))) * 6e4;  // anche «24:00»
  const [da, a] = [istante(fetta.inizio), istante(fetta.fine)];
  return d.periodi.flatMap(intervalliDi).some(([x, y]) => x < a && y > da);
}

if (typeof module !== 'undefined') {
  module.exports = { PUNTI_MASSIMI, lunghezzaLinea, aggiungiPunto, comeVoce, attivoNellaFetta, agganciato, interventiDaDisegno, notaDisegno };
}
