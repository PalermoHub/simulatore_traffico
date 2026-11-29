'use strict';
/* La rete disegnata come nello stile OSM standard: bordo sotto, riempimento sopra.
   Colori e larghezze da openstreetmap-carto (CC0): style/road-colors-generated.mss, style/roads.mss e line-widths.yaml.
   Di nostro: le residential in grigio azzurrato (più chiaro si confondeva con gli edifici dello sfondo) e le vie principali di Palermo (VIE_PRINCIPALI) disegnate come primarie.
   OSM standard non ha una versione scura: col tema scuro la rete resta il filo grigio. */

/* Gli zoom di carto sono per tile da 256 px: in MapLibre la stessa scala è uno zoom in meno. */
const ZOOM_CARTO = [12, 13, 14, 15, 16, 17, 18, 19, 20];

/* Larghezze totali (bordo compreso) e del bordo, per zoom di carto: un valore vale fino alla soglia successiva.
   Dove carto non disegna ancora la classe c'è un filo sottile: la rete si deve vedere a ogni zoom. */
const BORDO_PRINCIPALE = { 12: 0.5, 15: 0.7, 17: 1 };
const BORDO_SECONDARIA = { 12: 0.3, 13: 0.35, 15: 0.7, 17: 1 };
const BORDO_RACCORDO = { 12: 0.3, 13: 0.5, 15: 0.6, 17: 0.8 };
const BORDO_MINORE = { 12: 0.3, 13: 0.5, 14: 0.55, 15: 0.6, 17: 0.8 };
const BORDO_SERVIZIO = { 12: 0.2, 14: 0.55, 16: 0.6, 17: 0.8 };
const MINORE = { 12: 0.5, 13: 2.5, 14: 3, 15: 5, 16: 6, 17: 12, 18: 13, 19: 17 };
const RACCORDO = { 12: 1.5, 13: 4, 15: 7.8, 17: 12, 18: 13, 19: 16 };

/* In ordine di importanza: le ultime si disegnano sopra. */
const CLASSI_RETE = [
  { k: 'service', fondo: '#ffffff', bordo: '#969ca5', largo: { 12: 0.4, 13: 0.8, 14: 2, 16: 3.5, 17: 7, 18: 8.5, 19: 11, 20: 12 }, spesso: BORDO_SERVIZIO },
  { k: 'living_street', fondo: '#ededed', bordo: '#969ca5', largo: { ...MINORE, 13: 2 }, spesso: BORDO_MINORE },
  { k: 'residential', fondo: '#c5ccd6', bordo: '#848d9a', largo: MINORE, spesso: BORDO_MINORE },
  { k: 'unclassified', fondo: '#ffffff', bordo: '#bbbbbb', largo: { ...MINORE, 12: 0.8 }, spesso: BORDO_MINORE },
  { k: 'tertiary_link', fondo: '#ffffff', bordo: '#8f8f8f', largo: { ...RACCORDO, 13: 3, 15: 7 }, spesso: BORDO_RACCORDO },
  { k: 'tertiary', fondo: '#ffffff', bordo: '#8f8f8f', largo: { 12: 2.5, 13: 4, 14: 5, 15: 9, 16: 10, 17: 18, 18: 21, 19: 27 }, spesso: BORDO_MINORE },
  { k: 'secondary_link', fondo: '#f7fabf', bordo: '#707d05', largo: { ...RACCORDO, 15: 7 }, spesso: BORDO_RACCORDO },
  { k: 'secondary', fondo: '#f7fabf', bordo: '#707d05', largo: { 12: 3.5, 13: 5, 15: 9, 16: 10, 17: 18, 18: 21, 19: 27 }, spesso: BORDO_SECONDARIA },
  { k: 'primary_link', fondo: '#fcd6a4', bordo: '#a06b00', largo: RACCORDO, spesso: BORDO_RACCORDO },
  { k: 'primary', fondo: '#fcd6a4', bordo: '#a06b00', largo: { 12: 3.5, 13: 5, 15: 10, 17: 18, 18: 21, 19: 27 }, spesso: BORDO_PRINCIPALE },
  { k: 'motorway_link', fondo: '#e892a2', bordo: '#dc2a67', largo: { ...RACCORDO, 20: 17 }, spesso: BORDO_RACCORDO },
  { k: 'motorway', fondo: '#e892a2', bordo: '#dc2a67', largo: { 12: 3.5, 13: 6, 15: 10, 17: 18, 18: 21, 19: 27, 20: 33 }, spesso: BORDO_PRINCIPALE },
];
const CLASSE_IGNOTA = CLASSI_RETE.find((c) => c.k === 'residential');

/* Le vie più larghe e conosciute, scelte da noi: non è una classificazione ufficiale, e in OSM molte sono tertiary.
   Si scelgono per nome, come è scritto nella rete (Via Cavour in città ha il nome per esteso). */
const VIE_PRINCIPALI = [
  'Viale Regione Siciliana Nord Ovest', 'Viale Regione Siciliana Sud Est', 'Via Ernesto Basile', 'Via Ugo La Malfa',
  'Viale dell\'Olimpo', 'Via Giuseppe Lanza di Scalea',
  'Via della Libertà', 'Via Roma', 'Corso Vittorio Emanuele', 'Via Vittorio Emanuele', 'Via Camillo Benso Conte di Cavour',
  'Via Camillo Conte Benso di Cavour', 'Foro Italico Umberto I', 'Via Francesco Crispi', 'Corso Tukory',
  'Via Emanuele Notarbartolo', 'Via Dante', 'Via Giuseppe Sciuti', 'Via Marchese di Villabianca', 'Viale Strasburgo',
  'Viale Lazio', 'Viale Michelangelo', 'Viale Leonardo da Vinci', 'Via Alcide De Gasperi', 'Viale Croce Rossa',
  'Corso Calatafimi', 'Via Giuseppe Pitrè', 'Via Perpignano', 'Corso dei Mille', 'Via Oreto', 'Via Messina Marine',
];
/* Oltre alle vie in elenco, in città sono principali tutte le tertiary: a Palermo sono le strade larghe di scorrimento.
   Solo i tratti nel comune (q = quartiere, vuoto fuori): nei paesi vicini ci sono vie con gli stessi nomi. */
const CLASSI_PRINCIPALI = ['tertiary', 'tertiary_link'];
const E_PRINCIPALE = ['all', ['!=', ['get', 'q'], ''],
  ['any', ['in', ['get', 'k'], ['literal', CLASSI_PRINCIPALI]], ['in', ['get', 'n'], ['literal', VIE_PRINCIPALI]]]];
const PRINCIPALE = CLASSI_RETE.find((c) => c.k === 'primary');

function aZoom(tabella, z) {
  const soglie = Object.keys(tabella).map(Number).sort((a, b) => a - b);
  return tabella[soglie.filter((s) => s <= z).pop() ?? soglie[0]];
}

const perClasse = (valore) => ['case', E_PRINCIPALE, valore(PRINCIPALE),
  ['match', ['get', 'k'], ...CLASSI_RETE.flatMap((c) => [c.k, valore(c)]), valore(CLASSE_IGNOTA)]];

/* «dentro» = solo il riempimento, cioè la larghezza totale meno i due bordi. */
const larghezze = (dentro) => ['interpolate', ['linear'], ['zoom'],
  ...ZOOM_CARTO.flatMap((z) => [z - 1, perClasse((c) => {
    const tutta = aZoom(c.largo, z);
    return dentro ? Math.max(0, Math.round((tutta - 2 * aZoom(c.spesso, z)) * 100) / 100) : tutta;
  })])];

/* Le principali stanno sopra tutte le classi, tranne autostrada e suoi raccordi. */
const ORDINE_RETE = ['case', E_PRINCIPALE, CLASSI_RETE.indexOf(PRINCIPALE) + 0.5,
  ['match', ['get', 'k'], ...CLASSI_RETE.flatMap((c, n) => [c.k, n]), CLASSI_RETE.indexOf(CLASSE_IGNOTA)]];

/* Proprietà dei due livelli. «attenuata» = sopra ci sono i risultati, che devono restare leggibili. */
function stileRete({ scuro, attenuata, neutro }) {
  if (scuro) {
    return {
      'rete-bordo': { 'line-color': neutro, 'line-width': 0, 'line-opacity': 0 },
      rete: { 'line-color': neutro, 'line-opacity': 0.55, 'line-width': ['interpolate', ['linear'], ['zoom'], 11, 0.4, 16, 2.5] },
    };
  }
  return {
    'rete-bordo': { 'line-color': perClasse((c) => c.bordo), 'line-width': larghezze(false), 'line-opacity': attenuata ? 0.25 : 1 },
    rete: { 'line-color': perClasse((c) => c.fondo), 'line-width': larghezze(true), 'line-opacity': attenuata ? 0.35 : 1 },
  };
}

/* Il bordo va aggiunto per primo, così sta sotto tutti i riempimenti. */
function creaLivelliRete(m) {
  ['rete-bordo', 'rete'].forEach((id) => m.addLayer({ id, type: 'line', source: 'rete',
    layout: { 'line-cap': 'round', 'line-join': 'round', 'line-sort-key': ORDINE_RETE } }));
}

/* Da richiamare quando cambiano il tema o il modo della mappa. */
function coloraRete() {
  const stile = stileRete({ scuro: coloriMappa === 'dark', attenuata: App.modo === 'risultato' && !!App.risultato, neutro: COL.neutro });
  if (App.mappa.getLayer('rete-nomi')) {
    stile['rete-nomi'] = coloriNomi();
    // col tema scuro la rete è un filo: i nomi dello sfondo si leggono già, i nostri sarebbero doppioni
    App.mappa.setLayoutProperty('rete-nomi', 'visibility', coloriMappa === 'dark' ? 'none' : 'visible');
  }
  Object.entries(stile).forEach(([livello, proprieta]) => Object.entries(proprieta)
    .forEach(([nome, valore]) => App.mappa.setPaintProperty(livello, nome, valore)));
}

/* ---------- nomi delle vie ----------
   Quelli dello sfondo stanno sotto la rete e le strade piene li coprono: si riscrivono sopra, su qualsiasi base. */
const CLASSI_NOME_SUBITO = ['motorway', 'primary', 'secondary'];

/* La rete è spezzata a ogni incrocio e un nome si scrive solo se la linea lo contiene:
   i tratti contigui con lo stesso nome si cuciono capo a capo. «p» = si legge già da lontano. */
function lineeDeiNomi(features) {
  const inCitta = new Set(VIE_PRINCIPALI);
  const gruppi = new Map();
  features.forEach(({ properties: v, geometry }) => {
    if (!v.n || geometry.coordinates.length < 2) return;  // qualche tratto ha la geometria vuota
    const p = (v.q !== '' && inCitta.has(v.n)) || CLASSI_NOME_SUBITO.includes(v.k) ? 1 : 0;
    const chiave = `${p}|${v.n}`;
    if (!gruppi.has(chiave)) gruppi.set(chiave, { n: v.n, p, linee: [] });
    gruppi.get(chiave).linee.push(geometry.coordinates);
  });
  const capo = (c) => c.join(',');
  const uscite = [];
  gruppi.forEach(({ n, p, linee }) => {
    const ai = new Map();  // capo → tratti che ci arrivano
    linee.forEach((l, i) => [l[0], l[l.length - 1]].forEach((c) => {
      if (!ai.has(capo(c))) ai.set(capo(c), []);
      ai.get(capo(c)).push(i);
    }));
    const usati = new Set();
    const allunga = (catena) => {
      for (;;) {
        const fine = capo(catena[catena.length - 1]);
        const i = (ai.get(fine) || []).find((j) => !usati.has(j));
        if (i === undefined) return catena;
        usati.add(i);
        const l = capo(linee[i][0]) === fine ? linee[i] : [...linee[i]].reverse();
        catena = catena.concat(l.slice(1));
      }
    };
    linee.forEach((l, i) => {
      if (usati.has(i)) return;
      usati.add(i);
      const avanti = allunga([...l]);
      const tutta = allunga(avanti.reverse()).reverse();  // poi dall'altro capo
      uscite.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: tutta }, properties: { n, p } });
    });
  });
  return { type: 'FeatureCollection', features: uscite };
}

/* Da lontano solo le vie principali, da vicino tutte. Il font è quello dei nomi dello sfondo CARTO. */
function creaNomiRete(m, features) {
  m.addSource('rete-nomi', { type: 'geojson', data: lineeDeiNomi(features) });
  m.addLayer({ id: 'rete-nomi', type: 'symbol', source: 'rete-nomi', minzoom: 12.5,
    filter: ['step', ['zoom'], ['==', ['get', 'p'], 1], 15, true],
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 300,
      'text-field': ['get', 'n'],
      'text-font': ['Montserrat Medium', 'Open Sans Regular', 'Noto Sans Regular', 'Noto Sans CJK JP Regular'],
      'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10, 18, 14],
      'symbol-sort-key': ['-', 1, ['get', 'p']],
    } });
}

const coloriNomi = () => ({ 'text-color': '#33373d', 'text-halo-color': '#ffffff', 'text-halo-width': 1.4 });

if (typeof module !== 'undefined') module.exports = { CLASSI_RETE, VIE_PRINCIPALI, aZoom, stileRete, lineeDeiNomi };
