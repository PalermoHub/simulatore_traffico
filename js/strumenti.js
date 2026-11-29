'use strict';
/* Barra strumenti in alto a destra, scala metrica e coordinate del cursore.
   Le icone sono tracciati su griglia 24, tutti con lo stesso tratto. */
const ICONE_STRUMENTI = {
  home: 'M3 11 12 3l9 8M5.5 9.5V20h5v-6h3v6h5V9.5',
  posizione: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM12 2v3M12 19v3M2 12h3M19 12h3',
  piu: 'M12 5v14M5 12h14',
  meno: 'M5 12h14',
  condividi: 'M18 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7.5h.01',
  schermo: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
};

const formatoCoordinate = (lng, lat) => `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

function icona(tracciato) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', tracciato);
  svg.append(p);
  return svg;
}

function strumento(id, nome, tracciato, azione, classe) {
  const b = nuovo('button', undefined, classe);
  b.type = 'button';
  b.id = id;
  b.title = nome;
  b.setAttribute('aria-label', nome);
  b.append(icona(tracciato));
  if (azione) b.addEventListener('click', azione);
  return b;
}

let segnaPosizione = null;
let cercoPosizione = false;

function miaPosizione() {
  const b = $('btn-posizione');
  if (segnaPosizione) {
    segnaPosizione.remove();
    segnaPosizione = null;
    b.setAttribute('aria-pressed', 'false');
    return;
  }
  if (cercoPosizione) return;
  if (!navigator.geolocation) { messaggio('Questo browser non sa dire dove sei.', true); return; }
  cercoPosizione = true;
  b.setAttribute('aria-busy', 'true');
  const finito = () => { cercoPosizione = false; b.removeAttribute('aria-busy'); };
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    finito();
    const punto = [coords.longitude, coords.latitude];
    const [[ovest, sud], [est, nord]] = LIMITE;
    if (punto[0] < ovest || punto[0] > est || punto[1] < sud || punto[1] > nord) {
      messaggio('La tua posizione è fuori dall’area della mappa.', true);
      return;
    }
    segnaPosizione = new maplibregl.Marker({ element: nuovo('div', undefined, 'mia-posizione') }).setLngLat(punto).addTo(App.mappa);
    b.setAttribute('aria-pressed', 'true');
    App.mappa.easeTo({ center: punto, zoom: Math.max(App.mappa.getZoom(), 15), duration: 600 });
    messaggio('');
  }, (e) => {
    finito();
    messaggio(e.code === 1 ? 'Posizione non consentita: abilitala nelle impostazioni del browser per questo sito.'
      : 'Posizione non disponibile: riprova all’aperto o controlla i servizi di localizzazione.', true);
  }, { enableHighAccuracy: true, timeout: 15000 });
}

function schermoIntero() {
  const azione = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  azione.catch((e) => messaggio(`Schermo intero non disponibile: ${e.message}`, true));
}

function creaStrumenti() {
  const barra = nuovo('div', undefined, 'strumenti');
  barra.id = 'barra-strumenti';
  barra.setAttribute('role', 'toolbar');
  barra.setAttribute('aria-label', 'Strumenti della mappa');
  const info = strumento('apri-info', 'Guida, fonti, metodo e credits', ICONE_STRUMENTI.info);
  info.setAttribute('aria-haspopup', 'dialog');
  const posizione = strumento('btn-posizione', 'La mia posizione', ICONE_STRUMENTI.posizione, miaPosizione);
  posizione.setAttribute('aria-pressed', 'false');
  const schermo = strumento('btn-fs', 'Schermo intero', ICONE_STRUMENTI.schermo, schermoIntero);
  schermo.hidden = !document.documentElement.requestFullscreen;
  barra.append(
    strumento('btn-home', 'Torna a Palermo', ICONE_STRUMENTI.home, vaiAPalermo, 'maplibregl-ctrl-home'),
    posizione,
    strumento('btn-zoom-in', 'Ingrandisci la mappa', ICONE_STRUMENTI.piu, () => App.mappa.zoomIn(), 'maplibregl-ctrl-zoom-in'),
    strumento('btn-zoom-out', 'Riduci la mappa', ICONE_STRUMENTI.meno, () => App.mappa.zoomOut(), 'maplibregl-ctrl-zoom-out'),
    strumento('btn-condividi', 'Condividi quello che vedi', ICONE_STRUMENTI.condividi, condividiVista),
    info,
    strumento('cambia-tema', 'Cambia tema', '', null, 'maplibregl-ctrl-tema'),
    schermo,
  );
  controllo(barra, 'top-right');
}

/* In basso a sinistra l'ultimo aggiunto sta più in alto: si chiama prima della legenda del traffico. */
function creaMisure() {
  const coordinate = nuovo('div', '', 'coordinate');
  coordinate.id = 'coordinate';
  coordinate.setAttribute('aria-hidden', 'true');
  coordinate.hidden = true;
  controllo(coordinate, 'bottom-left');
  App.mappa.addControl(new maplibregl.ScaleControl({ unit: 'metric', maxWidth: 120 }), 'bottom-left');
  App.mappa.on('mousemove', (e) => {
    coordinate.hidden = false;
    coordinate.textContent = formatoCoordinate(e.lngLat.lng, e.lngLat.lat);
  });
  App.mappa.getContainer().addEventListener('mouseleave', () => { coordinate.hidden = true; });
}
