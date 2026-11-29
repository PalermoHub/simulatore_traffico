'use strict';
/* Mappe di base. Chiara e scura sono gli stili di CARTO (li carica js/tema.js, unico a chiamare setStyle);
   le altre sono raster stese sopra lo stile di CARTO e sotto i livelli dell'app. */
const CHIAVE_BASE = 'simulatore-traffico-base';
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const GRUPPI_BASI = [['stradali', 'Mappe stradali'], ['aeree', 'Immagini aeree'], ['tecniche', 'Cartografia tecnica']];
/* Indirizzi, zoom e attribuzioni delle raster come in studio_geologico. */
const BASI = [
  { id: 'chiara', gruppo: 'stradali', etichetta: 'Chiara', nome: 'Chiara (CARTO Positron)', stile: 'light', miniatura: 'grigio', attr: '© CARTO, © contributori OpenStreetMap' },
  { id: 'scura', gruppo: 'stradali', etichetta: 'Scura', nome: 'Scura (CARTO Dark Matter)', stile: 'dark', miniatura: 'scuro', attr: '© CARTO, © contributori OpenStreetMap' },
  { id: 'osm', gruppo: 'stradali', etichetta: 'OSM', nome: 'OpenStreetMap', url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', max: 19, attr: '© contributori OpenStreetMap' },
  { id: 'satellite', gruppo: 'aeree', etichetta: 'Satellite', nome: 'Satellite (Esri)', url: `${ESRI}/World_Imagery/MapServer/tile/{z}/{y}/{x}`, max: 19, attr: '© Esri, Maxar, Earthstar Geographics' },
  { id: 'ctc-2k', gruppo: 'tecniche', etichetta: 'CTC 2k', nome: 'CTC 1:2.000 (volo 2007)', url: 'https://siciliahub.github.io/Tiles/ctr_pa_2k/{z}/{x}/{y}.png', min: 12, max: 19, attr: '© Carta Tecnica Comunale, Comune di Palermo' },
  { id: 'cs-05k', gruppo: 'tecniche', etichetta: 'CTC 500', nome: 'CTC 1:500 Centro storico', url: 'https://siciliahub.github.io/Tiles/cs_05k/{z}/{x}/{y}.png', min: 15, max: 18, attr: '© Carta Tecnica Comunale 1:500, Comune di Palermo' },
  { id: 'csg-1989', gruppo: 'tecniche', etichetta: 'CSG 1989', nome: 'CTC CSG 1:2.000 (1989/91)', url: 'https://palermohub.github.io/PRG2004/CSG/{z}/{x}/{y}.png', min: 13, max: 18, attr: '© Carta Tecnica Comunale CSG, Comune di Palermo' },
  { id: 'ctr-10k', gruppo: 'tecniche', etichetta: 'CTR 10k', nome: 'CTR 1:10.000 (2012/13)', url: 'https://siciliahub.github.io/Tiles/ctr_pa_10k/{z}/{x}/{y}.png', min: 13, max: 18, attr: '© Carta Tecnica Regionale, Regione Siciliana' },
];
const base = (id) => BASI.find((b) => b.id === id);
const gemella = (t) => (t === 'dark' ? 'scura' : 'chiara');

function baseSalvata() {
  try { const id = localStorage.getItem(CHIAVE_BASE); return base(id) ? id : null; } catch (e) { return null; }  // memoria non disponibile
}

function salvaBase() {
  if (App.ripristino) return;  // la base di un link ricevuto non diventa una preferenza
  try { localStorage.setItem(CHIAVE_BASE, baseCorrente); } catch (e) { /* vale per la sessione */ }
}

let baseCorrente = baseSalvata() || gemella(tema);
let baseRiuscita = baseCorrente;  // l'ultima disegnata davvero: ci si torna se uno stile non arriva
const stileVoluto = () => base(baseCorrente).stile || temaMappa;  // sotto una raster resta lo stile già caricato
temaMappa = base(baseCorrente).stile || tema;  // quello con cui nasce la mappa

function segnaBasi() {
  const scelta = $(`base-${baseCorrente}`);
  if (scelta) scelta.checked = true;
}

/* Crea al primo uso la raster scelta e lascia visibile solo quella. */
function disegnaBase() {
  const m = App.mappa;
  if (!m || App.stileInArrivo || !m.getLayer('aree')) return;
  const b = base(baseCorrente);
  const id = `base-${b.id}`;
  if (b.url && !m.getLayer(id)) {
    m.addSource(id, { type: 'raster', tiles: [b.url], tileSize: 256, minzoom: b.min || 0, maxzoom: b.max, attribution: b.attr });
    m.addLayer({ id, type: 'raster', source: id }, 'aree');
  }
  BASI.filter((x) => x.url && m.getLayer(`base-${x.id}`))
    .forEach((x) => m.setLayoutProperty(`base-${x.id}`, 'visibility', x.id === b.id ? 'visible' : 'none'));
  baseRiuscita = baseCorrente;
}

function impostaBase(id) {
  if (!base(id) || id === baseCorrente) return;
  baseCorrente = id;
  salvaBase();
  segnaBasi();
  allineaMappa();
}

/* Cambiando tema, solo la chiara e la scura passano alla gemella: una raster resta com'è. */
function seguiTemaBase(t) {
  if (!base(baseCorrente).stile) return;
  baseCorrente = gemella(t);
  salvaBase();
  segnaBasi();
}

function creaBasi() {
  const nota = nuovo('p', 'Scegli la cartografia sotto le strade. Le carte tecniche si vedono avvicinando la mappa.', 'tenue');
  $('corpo-basi').replaceChildren(nota, ...GRUPPI_BASI.flatMap(([gruppo, titolo]) => {
    const griglia = nuovo('div', undefined, 'base-griglia');
    griglia.setAttribute('role', 'group');
    griglia.setAttribute('aria-label', titolo);
    griglia.append(...BASI.filter((b) => b.gruppo === gruppo).map((b) => {
      const voce = nuovo('label', undefined, 'base-scelta');
      voce.title = b.nome;
      const r = nuovo('input');
      r.type = 'radio'; r.name = 'base'; r.id = `base-${b.id}`; r.value = b.id;
      r.checked = b.id === baseCorrente;
      r.setAttribute('aria-label', b.nome);
      r.addEventListener('change', () => impostaBase(b.id));
      const cerchio = nuovo('span', undefined, 'base-cerchio');
      cerchio.style.backgroundImage = `url(img/basi/${b.miniatura || b.id}.jpg)`;
      voce.append(r, cerchio, nuovo('span', b.etichetta, 'base-et'));
      return voce;
    }));
    return [nuovo('h3', titolo), griglia];
  }));
  disegnaBase();
}
