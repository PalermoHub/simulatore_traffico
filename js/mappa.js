'use strict';
/* Vista della mappa: Palermo al centro, area massima visibile calcolata sul riquadro, ritorno a Palermo. */
const PALERMO = [[13.27, 38.08], [13.42, 38.21]];        // area urbana
// area massima visibile: la vista #11.46/38.1305/13.3387 a 1920×1080 (da Cinisi ad Altavilla)
const LIMITE = [[13.0991, 38.0244], [13.5783, 38.2364]];

// coordinate Web Mercator tra 0 e 1
const mercX = (lon) => (lon + 180) / 360;
const mercY = (lat) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;
const lonDa = (x) => x * 360 - 180;
const latDa = (y) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

/* Un limite fisso taglierebbe l'area sugli schermi con altre proporzioni: lo zoom minimo è quello
   a cui ci sta tutta, e il rettangolo si allarga solo quanto chiede la forma del riquadro. */
function limitiPer(larghezza, altezza) {
  const [[ovest, sud], [est, nord]] = LIMITE;
  const dx = mercX(est) - mercX(ovest), dy = mercY(sud) - mercY(nord);
  const lato = 512 * Math.min(larghezza / (dx * 512), altezza / (dy * 512));  // pixel del mondo intero
  const x = mercX(ovest) + dx / 2, y = mercY(nord) + dy / 2;
  const mx = (larghezza / lato / 2) * 1.002, my = (altezza / lato / 2) * 1.002;
  return { zoom: Math.log2(lato / 512), limiti: [[lonDa(x - mx), latDa(y + my)], [lonDa(x + mx), latDa(y - my)]] };
}

function ridimensionaMappa() {
  if (App.catturando) return;  // durante lo scatto della stampa la mappa ha le misure del foglio
  const m = App.mappa, c = m.getContainer();
  if (!c.clientWidth || !c.clientHeight) return;
  // il limite vecchio, se restasse, sposterebbe il centro mentre il riquadro cambia
  m.setMaxBounds(null);
  m.setMinZoom(0);
  m.resize();
  const { zoom, limiti } = limitiPer(c.clientWidth, c.clientHeight);
  // 0,001 di zoom è lo 0,07%: meno del margine 0,2% del rettangolo, che così contiene sempre la vista
  m.setMinZoom(Math.max(0, zoom - 0.001));
  m.setMaxBounds(limiti);
}

const vaiAPalermo = () => App.mappa.fitBounds(PALERMO, { padding: 20, bearing: 0, pitch: 0 });
