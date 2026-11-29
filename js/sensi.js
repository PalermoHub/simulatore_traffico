'use strict';
/* Frecce dei sensi unici, come risultano dalla rete (OpenStreetMap): non sono una verifica sul posto.
   «o» della rete: 1 = verso del disegno, -1 = inverso, 0 = doppio senso (nessuna freccia). */
const ZOOM_FRECCE = 14.5;
let frecceAccese = true;

function disegnoFreccia(scuro) {
  const lato = 40;
  const c = document.createElement('canvas');
  c.width = lato; c.height = lato;
  const x = c.getContext('2d');
  // punta verso destra: con symbol-placement «line» segue il verso del disegno della linea
  const forma = () => {
    x.beginPath();
    [[6, 16], [20, 16], [20, 9], [36, 20], [20, 31], [20, 24], [6, 24]].forEach(([a, b], n) => (n ? x.lineTo(a, b) : x.moveTo(a, b)));
    x.closePath();
  };
  forma();
  x.lineJoin = 'round';
  x.lineWidth = 5;
  x.strokeStyle = scuro ? '#11131a' : '#ffffff';  // contorno: si stacca anche sopra le strade colorate
  x.stroke();
  x.fillStyle = scuro ? '#ffffff' : '#1d2228';
  x.fill();
  return x.getImageData(0, 0, lato, lato);
}

/* La scelta resta nel browser: se la memoria non è disponibile, le frecce partono accese. */
const CHIAVE_SENSI = 'simulatore-traffico-sensi';

function avviaSensi() {
  try { frecceAccese = localStorage.getItem(CHIAVE_SENSI) !== 'no'; } catch (e) { /* memoria non disponibile */ }
  const interruttore = $('mostra-sensi');
  interruttore.checked = frecceAccese;
  interruttore.addEventListener('change', () => {
    applicaSensi(interruttore.checked);
    try { localStorage.setItem(CHIAVE_SENSI, frecceAccese ? 'si' : 'no'); } catch (e) { /* memoria non disponibile */ }
    messaggio(frecceAccese && App.mappa.getZoom() < ZOOM_FRECCE ? 'Avvicina la mappa per vedere le frecce dei sensi di marcia.' : '');
  });
}

/* Casella e mappa, senza salvare la scelta. */
function applicaSensi(accese) {
  frecceAccese = accese;
  $('mostra-sensi').checked = accese;
  App.mappa.setLayoutProperty('sensi', 'visibility', accese ? 'visible' : 'none');
}

/* Sopra le strade colorate e gli interventi, sotto i confini dei territori. */
function creaSensi() {
  const m = App.mappa;
  avviaSensi();
  m.addImage('freccia-senso', disegnoFreccia(temaMappa === 'dark'), { pixelRatio: 2 });
  m.addLayer({ id: 'sensi', type: 'symbol', source: 'rete', minzoom: ZOOM_FRECCE, filter: ['!=', ['get', 'o'], 0],
    layout: {
      visibility: frecceAccese ? 'visible' : 'none',
      'symbol-placement': 'line',
      'symbol-spacing': 80,
      'icon-image': 'freccia-senso',
      'icon-size': ['interpolate', ['linear'], ['zoom'], ZOOM_FRECCE, 0.38, 18, 0.65],
      'icon-rotate': ['case', ['==', ['get', 'o'], -1], 180, 0],
      'icon-rotation-alignment': 'map',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
    } }, 'confini');
}
