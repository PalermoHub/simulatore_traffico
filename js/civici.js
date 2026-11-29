'use strict';
/* Numeri civici (ANNCSU, posizione indicativa) in mappa, dallo zoom 16.
   data/civici.json (scripts/civici_mappa.py) pesa qualche MB: si scarica solo la prima volta che servono. */
const ZOOM_CIVICI = 16;
let civiciChiesti = false;
let civiciAccesi = true;
/* La scelta resta nel browser: se la memoria non è disponibile, i civici partono accesi. */
const CHIAVE_CIVICI = 'simulatore-traffico-civici';

/* Nel file vie e zone stanno in due elenchi: ogni civico ne porta la posizione. */
const civiciInPunti = ({ vie, zone, civici }) => ({ type: 'FeatureCollection', features: civici.map(([lon, lat, n, v, z]) => {
  const [circoscrizione, quartiere, upl] = zone[z];
  return { type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] },
    properties: { n, via: vie[v], circoscrizione, quartiere, upl } };
}) });

const coloriCivici = () => (coloriMappa === 'dark'
  ? { 'text-color': '#d5d9df', 'text-halo-color': '#11131a', 'text-halo-width': 1.2 }
  : { 'text-color': '#5a4a3a', 'text-halo-color': '#ffffff', 'text-halo-width': 1.2 });

function coloraCivici() {
  Object.entries(coloriCivici()).forEach(([nome, valore]) => App.mappa.setPaintProperty('civici', nome, valore));
}

/* Si scarica un livello di zoom prima, così allo zoom 16 sono già pronti.
   Se fallisce non si ritenta a ogni movimento: solo dopo essersi allontanati. */
let civiciFalliti = false;

/* Una sola lettura, condivisa con la ricerca; dopo un errore si può ritentare. */
let civiciLetti = null;
const leggiCivici = () => {
  civiciLetti = civiciLetti || carica('data/civici.json').catch((e) => { civiciLetti = null; throw e; });
  return civiciLetti;
};

async function caricaCivici() {
  if (App.mappa.getZoom() < ZOOM_CIVICI - 1) {
    if (civiciFalliti) { civiciFalliti = false; civiciChiesti = false; }
    return;
  }
  if (!civiciAccesi || civiciChiesti) return;  // da spenti non si scarica nulla
  civiciChiesti = true;
  try {
    const dati = await leggiCivici();
    App.mappa.getSource('civici').setData(civiciInPunti(dati));
  } catch (e) {
    civiciFalliti = true;
    messaggio(`Numeri civici non caricati: ${e.message}`, true);
  }
}

/* Il civico disegnato sotto il puntatore. Quelli nascosti perché troppo fitti, o spenti, non si trovano. */
function civicoNelPunto(punto) {
  const f = App.mappa.queryRenderedFeatures(punto, { layers: ['civici'] })[0];
  return f ? f.properties : null;
}

/* In testa via e numero, sotto il territorio a due colonne. */
function popupCivico(lngLat, p) {
  const territorio = nuovo('dl');
  [['Circoscrizione', p.circoscrizione], ['Quartiere', p.quartiere], ['UPL', p.upl]]
    .forEach(([nome, valore]) => territorio.append(nuovo('dt', nome), nuovo('dd', valore || 'non disponibile')));
  const box = nuovo('div', undefined, 'popup popup-civico');
  box.append(nuovo('strong', p.via), nuovo('span', `Civico ${p.n}`, 'numero-civico'), territorio);
  chiudiSuggerimento();
  new maplibregl.Popup({ maxWidth: '300px' }).setLngLat(lngLat).setDOMContent(box).addTo(App.mappa);
}

function avviaCivici() {
  try { civiciAccesi = localStorage.getItem(CHIAVE_CIVICI) !== 'no'; } catch (e) { /* memoria non disponibile */ }
  const interruttore = $('mostra-civici');
  interruttore.checked = civiciAccesi;
  interruttore.addEventListener('change', () => {
    applicaCivici(interruttore.checked);
    try { localStorage.setItem(CHIAVE_CIVICI, civiciAccesi ? 'si' : 'no'); } catch (e) { /* memoria non disponibile */ }
    messaggio(civiciAccesi && App.mappa.getZoom() < ZOOM_CIVICI ? 'Avvicina la mappa per vedere i numeri civici.' : '');
  });
}

/* Casella e mappa, senza salvare la scelta. */
function applicaCivici(accesi) {
  civiciAccesi = accesi;
  $('mostra-civici').checked = accesi;
  App.mappa.setLayoutProperty('civici', 'visibility', accesi ? 'visible' : 'none');
  caricaCivici();
}

/* Sotto i nomi delle vie: se si sovrappongono, resta il nome. */
function creaCivici() {
  const m = App.mappa;
  avviaCivici();
  m.addSource('civici', { type: 'geojson', data: vuota() });
  m.addLayer({ id: 'civici', type: 'symbol', source: 'civici', minzoom: ZOOM_CIVICI,
    layout: {
      visibility: civiciAccesi ? 'visible' : 'none',
      'text-field': ['get', 'n'],
      'text-font': ['Montserrat Medium', 'Open Sans Regular', 'Noto Sans Regular', 'Noto Sans CJK JP Regular'],
      'text-size': ['interpolate', ['linear'], ['zoom'], ZOOM_CIVICI, 10, 19, 13],
      'text-padding': 1,
    },
    paint: coloriCivici() }, 'rete-nomi');
  m.on('zoomend', caricaCivici);
  m.on('mouseenter', 'civici', () => { if (!App.scelta) m.getCanvas().style.cursor = 'pointer'; });
  m.on('mouseleave', 'civici', () => { if (!App.scelta) m.getCanvas().style.cursor = ''; });
  caricaCivici();  // l'indirizzo (#zoom/lat/lon) può aprire la pagina già da vicino
}
