'use strict';
/* Indice delle vie del comune e ricerca per suggerimenti. Funzioni pure. */
const STACCO_M = 500;  // oltre questa distanza due pezzi con lo stesso nome sono vie omonime
const LETTERE_MINIME = 3;

const piano = (testo) => testo.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim();

/* La stessa via scritta in due modi: [nome in rete (OpenStreetMap), nome ANNCSU]. Servono entrambi: per cercare e per
   agganciare i civici. Coppie scelte il 2026-11-29 fra le vie con i civici lungo il tratto; fuori i casi dubbi (cambia il
   nome di battesimo, una preposizione o un numero) e i nomi solo abbreviati. Il nome in rete resta quello di OpenStreetMap. */
const COPPIE_GRAFIE = [
  // questa via del centro non è nella rete: la prima grafia è quella d'uso, i civici sono di ANNCSU
  ['Via Ruggero Settimo', 'VIA RUGGIERO SETTIMO'],
  ['Arco a Santa Sofia', 'ARCO SANTA SOFIA'],
  ['Cortile Judaica', 'CORTILE JUDICA'],
  ['Discesa di Candelai', 'DISCESA DEI CANDELAI'],
  ['Largo Alessandro il Grande', 'LARGO ALESSANDRO GRANDE'],
  ['Largo Canonico Francia', 'LARGO CANONICO DI FRANCIA'],
  ['Largo Castellermini', 'LARGO CASTELTERMINI'],
  ['Largo Marcello Caparezza', 'LARGO MARCELLO CARAPEZZA'],
  ['Largo Sigmondo D\'India', 'LARGO SIGISMONDO D\' INDIA'],
  ['Piazza Capitaneria di Porto', 'PIAZZA CAPITANERIA DEL PORTO'],
  ['Piazza Julio Cesare', 'PIAZZA GIULIO CESARE'],
  ['Piazza Monsignor Filippo Pottino', 'PIAZZA MONSIGNORE FILIPPO POTTINO'],
  ['Piazza Ruggero Settimo', 'PIAZZA RUGGIERO SETTIMO'],
  ['Piazza di Vergine Maria', 'PIAZZA VERGINE MARIA'],
  ['Salita Francesco Spinnato', 'SALITA FRANCESCO SPIANATO'],
  ['Salita della Intendenza', 'SALITA DELL\' INTENDENZA'],
  ['Via  Cammillo Ausiello Orlando', 'VIA CAMILLO AUSIELLO ORLANDO'],
  ['Via Andrea Guarnieri', 'VIA ANDREA GUARNERI'],
  ['Via Angelo Polizzano', 'VIA ANGELO POLIZIANO'],
  ['Via Arcangelo Coreli', 'VIA ARCANGELO CORELLI'],
  ['Via Artemisia Gentilischi', 'VIA ARTEMISIA GENTILESCHI'],
  ['Via Baldassarre Zamparrone', 'VIA BALDASSARE ZAMPARRONE'],
  ['Via Bartololmeo Ferraro', 'VIA BARTOLOMEO FERRARO'],
  ['Via Bellavista', 'VIA BELLA VISTA'],
  ['Via Belsito', 'VIA BEL SITO'],
  ['Via Calogero Angelo Sachelli', 'VIA CALOGERO ANGELO SACHELI'],
  ['Via Cappelani', 'VIA CAPPELLANI'],
  ['Via Carlo Citarella', 'VIA CARLO CITARRELLA'],
  ['Via Ciluffo', 'VIA CILLUFFO'],
  ['Via Clemente Cornella', 'VIA CLEMENTE COMELLA'],
  ['Via Crocifisso Pietratagliata', 'VIA CROCIFISSO A PIETRATAGLIATA'],
  ['Via Daneru da Palermo', 'VIA DARENU DA PALERMO'],
  ['Via Daniel De Foe', 'VIA DANIEL DEFOE'],
  ['Via Dionisio', 'VIA DIONISO'],
  ['Via Elisabetta Aiutami Cristo', 'VIA ELISABETTA AIUTAMICRISTO'],
  ['Via Enzo ed Elvira Selerio', 'VIA ENZO ED ELVIRA SELLERIO'],
  ['Via Epicarno', 'VIA EPICARMO'],
  ['Via Ettori Li Gotti', 'VIA ETTORE LI GOTTI'],
  ['Via Fiume Disi', 'VIA FIUME NISI'],
  ['Via Francesco Pizzaro', 'VIA FRANCESCO PIZZARRO'],
  ['Via Francesco Salamone', 'VIA FRANCESCO SALOMONE'],
  ['Via Franz Lear', 'VIA FRANZ LEHAR'],
  ['Via Franz Listz', 'VIA FRANZ LISZT'],
  ['Via Fratelli Alotta', 'VIA FRATELLI ALLOTTA'],
  ['Via Fulcieri Paulucci de\' Calboli', 'VIA FULCERI PAOLUCCI DE CALBOLI'],
  ['Via Generale A. Bergonzoli', 'VIA GENERALE BERGONZOLI'],
  ['Via Generale Carlo Prestiani', 'VIA GENERALE CARLO PRESTINARI'],
  ['Via Generale U. De Carolis', 'VIA GENERALE UGO DE CAROLIS'],
  ['Via Gian Luca Barberi', 'VIA GIAN LUCA BARBIERI'],
  ['Via Gianbattista Ragusa', 'VIA GIAMBATTISTA RAGUSA'],
  ['Via Giardino dell Concordia', 'VIA GIARDINO DELLA CONCORDIA'],
  ['Via Giorgio Gemellaro', 'VIA GIORGIO GEMMELLARO'],
  ['Via Giovan Battista Ughetti', 'VIA GIOVANBATTISTA UGHETTI'],
  ['Via Giovanni Battista Pagano', 'VIA GIOVAN BATTISTA PAGANO'],
  ['Via Giovanni Battista Palumbo', 'VIA GIOVAN BATTISTA PALUMBO'],
  ['Via Giovanni Battista Siragusa', 'VIA GIOVAN BATTISTA SIRAGUSA'],
  ['Via Giovanni Francesco Langer', 'VIA GIOVAN FRANCESCO LANGER'],
  ['Via Giuseppe Inzega', 'VIA GIUSEPPE INZENGA'],
  ['Via Giuseppe Maielli', 'VIA GIUSEPPE MAJELLI'],
  ['Via Giuseppe Savioli', 'VIA GIUSEPPE SALVIOLI'],
  ['Via Gualterio Offamilio', 'VIA GUALTIERO OFFAMILIO'],
  ['Via Ingazio Gioè', 'VIA IGNAZIO GIOE\''],
  ['Via Ingazio Occhipinti', 'VIA IGNAZIO OCCHIPINTI'],
  ['Via Jacopo Lentini', 'VIA JACOPO DA LENTINI'],
  ['Via Lewis Carrol', 'VIA LEWIS CARROLL'],
  ['Via Matthias Stomer', 'VIA MATTIA STOMER'],
  ['Via Mattotta', 'VIA MATOTTA'],
  ['Via Monsignor Giovanni Bacile', 'VIA MONSIGNORE GIOVANNI BACILE'],
  ['Via Nicolò Spedaleri', 'VIA NICOLO\' SPEDALIERI'],
  ['Via O.S.1', 'VIA OS 1'],
  ['Via Ospizio Di Beneficienza', 'VIA OSPIZIO DI BENEFICENZA'],
  ['Via Padre Guseppe Puglisi', 'VIA PADRE GIUSEPPE PUGLISI'],
  ['Via Pierluigi da Palestrina', 'VIA PIER LUIGI DA PALESTRINA'],
  ['Via Raffaele Starabba', 'VIA RAFFAELE STARRABBA'],
  ['Via Requisez', 'VIA REQUISENZ'],
  ['Via Riccardo Da S. Germano', 'VIA RICCARDO DA SAN GERMANO'],
  ['Via Rocca Di Badia', 'VIA ROCCA DI BAIDA'],
  ['Via Rodigro Pantaleone', 'VIA RODRIGO PANTALEONE'],
  ['Via Ruggero Leoncavallo', 'VIA RUGGIERO LEONCAVALLO'],
  ['Via Salvatore Ricco Bono', 'VIA SALVATORE RICCOBONO'],
  ['Via U.D. 193', 'VIA UD 193'],
  ['Via V.F. 35', 'VIA VF 35'],
  ['Via Val di Noto', 'VIA VALDINOTO'],
  ['Via Vasco da Gama', 'VIA VASCO DE GAMA'],
  ['Via Villa Gregorio', 'VIA VILLA DE GREGORIO'],
  ['Via Vincenzo Branciforti', 'VIA VINCENZO BRANCIFORTE'],
  ['Via Vito Cocco', 'VIA VITO COCO'],
  ['Via Wilhelm Konrad Roentger', 'VIA WILHELM KONRAD ROENTGEN'],
  ['Via ai Villini a Sant\'Isidoro', 'VIA AI VILLINI SANT\'ISIDORO'],
  ['Via dei Nassiuoli', 'VIA DEI NASSAIUOLI'],
  ['Viale Cavaretta', 'VIALE CAVARRETTA'],
  ['Vicolo Infermeria dei Cappucini', 'VICOLO INFERMERIA DEI CAPPUCCINI'],
  ['Vicolo Pietà a S.Onofrio', 'VICOLO PIETA\' A SANT\'ONOFRIO'],
  ['Vicolo Salici', 'VICOLO SCALICI'],
  ['Vicolo San Gilberto', 'VICOLO SAN GILIBERTO'],
  ['Vicolo del Crocifissari', 'VICOLO DEI CROCIFISSARI'],
  ['Vicolo di Vernagallo', 'VICOLO VERNAGALLO'],
];

const ALTRE_GRAFIE = new Map(COPPIE_GRAFIE.flatMap(([a, b]) => [[piano(a), piano(b)], [piano(b), piano(a)]]));

/* Le altre grafie (semplificate) di un nome, qualunque delle due si dia. */
const altreGrafie = (nome) => (ALTRE_GRAFIE.has(piano(nome)) ? [ALTRE_GRAFIE.get(piano(nome))] : []);

const stessaGrafia = (a, b) => piano(a) === piano(b) || altreGrafie(a).includes(piano(b));

function metri(a, b) {
  const k = Math.PI / 180;
  return Math.hypot((a[0] - b[0]) * k * Math.cos(a[1] * k), (a[1] - b[1]) * k) * 6371000;
}

const vicini = (a, b) => a.capi.some((p) => b.capi.some((q) => metri(p, q) <= STACCO_M));

/* Raggruppa i segmenti di uno stesso nome: un segmento può saldare gruppi nati separati. */
function pezzi(segmenti) {
  let gruppi = [];
  segmenti.forEach((s) => {
    const toccati = gruppi.filter((g) => g.some((x) => vicini(x, s)));
    if (!toccati.length) { gruppi.push([s]); return; }
    toccati[0].push(s, ...toccati.slice(1).flat());
    gruppi = gruppi.filter((g) => !toccati.slice(1).includes(g));
  });
  return gruppi;
}

function piuFrequente(valori) {
  const conta = new Map();
  valori.forEach((v) => conta.set(v, (conta.get(v) || 0) + 1));
  return [...conta].sort((a, b) => b[1] - a[1])[0][0];
}

function indiceVie(features) {
  const perNome = new Map();
  features.forEach((f) => {
    const { n, a, u, q } = f.properties;
    if (!n || !u || !f.geometry.coordinates.length) return;  // in rete c'è qualche segmento senza geometria
    const c = f.geometry.coordinates;
    if (!perNome.has(n)) perNome.set(n, []);
    perNome.get(n).push({ a, q: q || '', capi: [c[0], c[c.length - 1]] });
  });
  return [...perNome].flatMap(([nome, segmenti]) => {
    const parole = piano(nome).split(' ');
    return pezzi(segmenti).map((g) => ({ nome, parole, quartiere: piuFrequente(g.map((x) => x.q)), archi: g.map((x) => x.a) }));
  });
}

/* Per i filtri degli elenchi: ogni parola scritta apre una parola del nome, in una delle sue grafie. */
function corrisponde(nome, scritto) {
  const cercate = piano(scritto).split(' ');
  return [piano(nome), ...altreGrafie(nome)].some((g) => {
    const parole = g.split(' ');
    return cercate.every((c) => parole.some((p) => p.startsWith(c)));
  });
}

/* Tutte le parole scritte devono comparire; prima le vie in cui ognuna è l'inizio di una parola. */
function cercaVie(indice, testo, massimo = 10) {
  const cercate = piano(testo).split(' ').filter(Boolean);
  if (cercate.join('').length < LETTERE_MINIME) return [];
  const trovate = [];
  // per ogni parola cercata: quanto avanza della parola che inizia così (0 = parola intera)
  const avanzoDi = (parole) => cercate.reduce((s, c) => s + Math.min(...parole.map((p) => (p.startsWith(c) ? p.length - c.length : Infinity))), 0);
  indice.forEach((v) => {
    // ogni grafia vale per conto suo: le parole di due grafie non si mescolano
    const grafie = [v.parole, ...altreGrafie(v.parole.join(' ')).map((g) => g.split(' '))]
      .filter((parole) => { const intero = parole.join(' '); return cercate.every((c) => intero.includes(c)); });
    if (grafie.length) trovate.push({ v, avanzo: Math.min(...grafie.map(avanzoDi)) });
  });
  const dentro = (x) => (x === Infinity ? 1 : 0);
  const confronta = (a, b) => (a === b ? 0 : a - b);
  return trovate.sort((a, b) => dentro(a.avanzo) - dentro(b.avanzo) || confronta(a.avanzo, b.avanzo) || a.v.nome.localeCompare(b.v.nome, 'it'))
    .slice(0, massimo).map((x) => x.v);
}

if (typeof module !== 'undefined') module.exports = { indiceVie, cercaVie, piano, COPPIE_GRAFIE, altreGrafie, stessaGrafia, corrisponde };
