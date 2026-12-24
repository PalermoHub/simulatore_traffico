'use strict';
/* Interventi in mappa e tooltip. Legge l'evento, non i risultati: funziona prima del calcolo e in sola lettura. */
/* Grafica ripresa dalla mappa «Chiusure stradali Capodanno 2026»: linea piena con alone. */
const ROSSO = '#E63946', ARANCIO = '#ff9900';
const LIVELLI_INTERVENTI = ['int-chiusura', 'int-restringimento', 'int-divieto'];
let suggerimento = null;
const tipiNascosti = new Set();
let arcoSuggerito = null;

/* Secondo App.modo: l'evento in programmazione, oppure quello calcolato (nel momento scelto). */
function interventiMostrati() {
  if (App.modo === 'evento') return evento.interventi;
  const r = App.risultato;
  if (!r) return [];
  const f = $('fetta').value === '' ? null : r.fette[Number($('fetta').value)];
  return r.evento.interventi.filter((iv) => !f || f.attivi.includes(iv.id));
}

/* I disegni secondo App.modo: quelli dell'evento in programmazione, o quelli attivi nel momento calcolato. */
function disegniMostrati() {
  if (App.modo === 'evento') return evento.disegni || [];
  const r = App.risultato;
  if (!r) return [];
  const f = $('fetta').value === '' ? null : r.fette[Number($('fetta').value)];
  return (r.evento.disegni || []).filter((d) => !f || attivoNellaFetta(d, f, intervalliDi));
}

/* ---------- luoghi dell'evento: solo segnaposto, non entrano nel calcolo ---------- */
const ICONE_PUNTO = { palco: '🎤', 'area tecnica': '🎛️', set: '🎬', festa: '🎉', ritrovo: '🚩', ingresso: '🚪', 'ingresso disabili': '♿', pullman: '🚌', altro: '📍' };
/* Ingressi e area tecnica hanno un cartello quadrato, non l'emoji: verde con la freccia nella porta, blu con la carrozzina,
   grigio con i cursori del mixer.
   `disegno` è un tracciato 24×24, usato sia in mappa (svg) sia in stampa (Path2D). */
const CARTELLI = {
  'area tecnica': { colore: '#475569', testo: 'area tecnica', etichetta: 'AREA TECNICA',
    disegno: 'M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z' },
  ingresso: { colore: '#15803d', testo: 'ingresso con biglietto',
    disegno: 'M11 7 9.6 8.4l2.6 2.6H2v2h10.2l-2.6 2.6L11 17l5-5zM20 19h-8v2h8c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2h-8v2h8z' },
  'ingresso disabili': { colore: '#0057b8', testo: 'ingresso per persone con disabilità', etichetta: 'INGRESSO DISABILI',
    disegno: 'M12 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM19 13v-2c-1.54.02-3.09-.75-4.07-1.83l-1.29-1.43c-.17-.19-.38-.34-.61-.45H13c-.35-.2-.75-.3-1.19-.26C10.76 7.11 10 8.04 10 9.09V15c0 1.1.9 2 2 2h5v5h2v-5.5c0-1.1-.9-2-2-2h-3v-3.45c1.29 1.07 3.25 1.94 5 1.95zM12.83 18c-.41 1.16-1.52 2-2.83 2-1.66 0-3-1.34-3-3 0-1.31.84-2.41 2-2.83V12.1c-2.28.46-4 2.48-4 4.9 0 2.76 2.24 5 5 5 2.42 0 4.44-1.72 4.9-4z' },
};

function simboloCartello({ colore, disegno }, lato) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  Object.entries({ viewBox: '0 0 24 24', width: lato, height: lato, 'aria-hidden': 'true' }).forEach(([k, v]) => svg.setAttribute(k, v));
  svg.style.background = colore;
  const p = document.createElementNS(ns, 'path');
  p.setAttribute('d', disegno);
  p.setAttribute('fill', '#fff');
  svg.append(p);
  return svg;
}

let marcatoriPunti = [];

/* Un punto può avere `area` (sagoma reale in pianta, anello di [lon, lat]) e `logo` (immagine in img/ al posto dell'emoji).
   Stanno nel punto e non nel tipo: il palco di un altro evento non deve prendere il logo di questo. */
const COLORE_SAGOMA = '#16264a';
const loghiPunto = new Map();
function immagineLogo(src) {
  if (!loghiPunto.has(src)) {
    const img = new Image();
    img.src = src;
    img.decode().catch(() => {});  // senza immagine la stampa torna all'emoji
    loghiPunto.set(src, img);
  }
  return loghiPunto.get(src);
}

const disegnaSagome = (punti) => App.mappa.getSource('sagome').setData({ type: 'FeatureCollection', features: punti.filter((p) => p.area)
  .map((p) => ({ type: 'Feature', properties: { tipo: p.tipo }, geometry: { type: 'Polygon', coordinates: [[...p.area, p.area[0]]] } })) });

const titoloPunto = (p) => (p.nome ? `${p.tipo}: ${p.nome}` : p.tipo);

function disegnaPunti() {
  marcatoriPunti.forEach((m) => m.remove());
  const inModifica = App.modo === 'evento';
  // gli eventi salvati prima di questa funzione non hanno «punti»
  const punti = (inModifica ? evento.punti : App.risultato && App.risultato.evento.punti) || [];
  disegnaSagome(punti);
  marcatoriPunti = punti.map((p) => {
    const cartello = CARTELLI[p.tipo];
    const e = nuovo('div', cartello || p.logo ? undefined : ICONE_PUNTO[p.tipo],
      cartello ? 'punto-cartello' : p.logo ? 'punto-logo' : 'punto-evento');
    if (p.logo && !cartello) {
      immagineLogo(p.logo);
      e.append(Object.assign(new Image(), { src: p.logo, alt: titoloPunto(p) }));
    }
    if (cartello) {
      e.append(simboloCartello(cartello, cartello.etichetta ? 36 : 28));
      if (cartello.etichetta) {
        const targa = nuovo('span', cartello.etichetta);
        targa.style.background = cartello.colore;
        e.append(targa);
      }
    }
    e.title = `${titoloPunto(p)} (segnaposto, non genera traffico)`;
    const scheda_ = nuovo('div', undefined, 'popup');
    scheda_.append(nuovo('strong', p.nome || p.tipo), nuovo('div', `${ICONE_PUNTO[p.tipo]} ${p.tipo} dell’evento`, 'stato-luogo'),
      nuovo('div', 'Segnaposto: non genera traffico.'));
    const m = new maplibregl.Marker({ element: e, draggable: inModifica }).setLngLat([p.lon, p.lat])
      .setPopup(new maplibregl.Popup({ offset: 20 }).setDOMContent(scheda_)).addTo(App.mappa);
    m.on('dragend', () => {
      const { lng, lat } = m.getLngLat();
      if (p.area) p.area = p.area.map(([x, y]) => [x + lng - p.lon, y + lat - p.lat]);
      Object.assign(p, { lon: lng, lat });
      disegnaSagome(punti);
      modificato();
    });
    return m;
  });
  $('info-cartelli').replaceChildren(...Object.keys(CARTELLI).filter((t) => punti.some((p) => p.tipo === t)).map((t) => {
    const riga = nuovo('p');
    riga.append(simboloCartello(CARTELLI[t], 20), nuovo('span', CARTELLI[t].testo));
    return riga;
  }));
}

/* Cambi temporanei della circolazione dettati dall'ordinanza: sensi invertiti (la linea è disegnata nel
   NUOVO verso) e svolte obbligate. Si mostrano soltanto: il calcolo del traffico non li considera. */
const VIOLA = '#6d28d9';
const ICONE_CIRCOLAZIONE = { senso_invertito: '⇄', svolta_sx: '↰', svolta_dx: '↱' };
let marcatoriCircolazione = [];

const circolazioneMostrata = () => (App.modo === 'evento' ? evento : App.risultato?.evento)?.circolazione || [];

const rigaCircolazione = (c) => {
  const quando = riepilogo([{ periodi: c.periodi }]);
  return `${c.testo}${quando ? ` Dal ${quando.inizio} al ${quando.fine}.` : ''}`;
};

/* Di una linea il cartello va a metà del suo tratto centrale. */
function posizioneCambio({ linea, punto }) {
  if (!linea) return punto;
  const k = Math.floor((linea.length - 1) / 2);
  return [(linea[k][0] + linea[k + 1][0]) / 2, (linea[k][1] + linea[k + 1][1]) / 2];
}

function disegnaCircolazione() {
  const voci = circolazioneMostrata();
  App.mappa.getSource('circolazione').setData({ type: 'FeatureCollection', features: voci.filter((c) => c.linea)
    .map((c) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c.linea } })) });
  // sopra le frecce del senso abituale (js/sensi.js), che qui direbbero il contrario
  ['circolazione', 'circolazione-frecce'].forEach((id) => App.mappa.moveLayer(id, 'confini'));
  marcatoriCircolazione.forEach((m) => m.remove());
  marcatoriCircolazione = voci.map((c) => {
    const e = nuovo('div', ICONE_CIRCOLAZIONE[c.tipo], 'punto-circolazione');
    e.title = rigaCircolazione(c);
    const scheda_ = nuovo('div', undefined, 'popup');
    scheda_.append(nuovo('strong', c.tipo === 'senso_invertito' ? 'Senso di marcia invertito' : 'Svolta obbligata'),
      nuovo('div', rigaCircolazione(c)));
    return new maplibregl.Marker({ element: e }).setLngLat(posizioneCambio(c))
      .setPopup(new maplibregl.Popup({ offset: 16 }).setDOMContent(scheda_)).addTo(App.mappa);
  });
  $('info-circolazione').hidden = !voci.length;
  disegnaAlcol();
}

/* Divieto di vendita di alcol (evento.alcol, da un'ordinanza sindacale): tratteggio verde sopra le strade, così
   sotto restano visibili chiusura e sosta. Si mostra soltanto: il calcolo del traffico non lo considera. */
const VERDE_ALCOL = '#047857';
let marcatoreAlcol = null;
const alcolMostrato = () => (App.modo === 'evento' ? evento : App.risultato?.evento)?.alcol || null;

function disegnaAlcol() {
  const alcol = alcolMostrato();
  App.mappa.getSource('alcol').setData({ type: 'FeatureCollection', features: (alcol?.linee || [])
    .map((c) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c } })) });
  App.mappa.moveLayer('alcol', 'confini');
  marcatoreAlcol?.remove();
  marcatoreAlcol = null;
  $('info-alcol').hidden = !alcol;
  if (!alcol) return;
  const e = nuovo('div', '🍷', 'punto-alcol');
  e.title = alcol.testo;
  const scheda_ = nuovo('div', undefined, 'popup');
  scheda_.append(nuovo('strong', 'Vietata la vendita di alcol'), nuovo('div', alcol.testo));
  marcatoreAlcol = new maplibregl.Marker({ element: e }).setLngLat(alcol.punto)
    .setPopup(new maplibregl.Popup({ offset: 16 }).setDOMContent(scheda_)).addTo(App.mappa);
}

/* Freccia bianca che MapLibre ripete lungo la linea, nel verso delle coordinate. */
function frecciaCircolazione() {
  const tela_ = document.createElement('canvas');
  tela_.width = tela_.height = 24;
  const g = tela_.getContext('2d');
  g.strokeStyle = '#fff'; g.lineWidth = 4; g.lineCap = g.lineJoin = 'round';
  g.beginPath(); g.moveTo(8, 5); g.lineTo(16, 12); g.lineTo(8, 19); g.stroke();
  return g.getImageData(0, 0, 24, 24);
}

/* Lunghezza ed estremi dei civici di un tratto (o di una voce di «Strade vicine»). */
const misura = (v) => (v.disegno ? `${numero(v.lunghezza_m)} m` : `${numero(v.lunghezza_m)} m · ${v.civici || 'civici non disponibili'}`);

/* I posti si dicono per chiusure e divieti: un restringimento non li tocca. */
const contaPosti = (iv) => iv.tipo === 'chiusura_transito' || iv.tipo === 'divieto_sosta_rimozione';

/* Cartello stradale dell'intervento: solo disegno (in CSS), il nome del tipo è sempre scritto accanto. */
const segnale = (tipo) => {
  const e = nuovo('b', undefined, `segnale ${tipo}`);
  e.setAttribute('aria-hidden', 'true');
  return e;
};

/* Un periodo come coppie di istanti, con le stesse regole di nucleo.intervalli. Le date sono lette
   come UTC solo per contare le ore senza i salti dell'ora legale. */
function intervalliDi(p) {
  const istante = (s) => Date.parse(`${s}Z`);
  if (p.tipo === 'continuo') return [[istante(p.inizio), istante(p.fine)]];
  const out = [];
  const [dalle, alle] = [p.dalle, p.alle].map((x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5)));
  const fine = alle <= dalle ? alle + 24 * 60 : alle;  // 00:00–00:00 = giornata intera
  for (let g = istante(`${p.dal}T00:00`); g <= istante(`${p.al}T00:00`); g += 864e5) {
    if (p.giorni.includes((new Date(g).getUTCDay() + 6) % 7)) out.push([g + dalle * 6e4, g + fine * 6e4]);
  }
  return out;
}

/* Inizio, fine e ore effettive dell'evento (le sovrapposizioni contano una volta); null senza periodi. */
function riepilogo(interventi) {
  const unione = [];
  interventi.flatMap((iv) => iv.periodi.flatMap(intervalliDi)).sort((a, b) => a[0] - b[0]).forEach(([a, b]) => {
    const ultimo = unione[unione.length - 1];
    if (ultimo && a <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], b); else unione.push([a, b]);
  });
  if (!unione.length) return null;
  const quando = (t) => {
    const s = new Date(t).toISOString();
    return `${s.slice(0, 10).split('-').reverse().join('/')} ore ${s.slice(11, 16)}`;
  };
  return { inizio: quando(unione[0][0]), fine: quando(unione[unione.length - 1][1]),
    ore: unione.reduce((s, [a, b]) => s + (b - a), 0) / 36e5, continuo: unione.length === 1,
    diversi: new Set(interventi.map((iv) => JSON.stringify(iv.periodi))).size > 1 };
}

/* Oltre tre giorni le ore diventano illeggibili: si passa ai giorni di 24 ore. */
function durataLeggibile(ore) {
  return ore > 72 ? { valore: decimale(Math.round(ore / 2.4) / 10), unita: 'giorni' }
    : { valore: decimale(ore), unita: 'ore' };
}

/* Numero e didascalia del riquadro «Durata», comuni a legenda e stampa. */
function riquadroDurata(r) {
  const { valore, unita } = durataLeggibile(r.ore);
  if (unita === 'ore') return { numero: `${valore}H`, nome: r.continuo ? 'durata' : 'ore in tutto' };
  return { numero: valore, nome: r.continuo ? 'giorni di durata' : 'giorni in tutto' };
}

/* Righe «quando» e riquadro della durata. Se chiusure, divieti o restringimenti hanno date diverse, un
   solo inizio e una sola fine farebbero sembrare tutto in vigore per l'intero periodo: si dicono per tipo. */
const NOMI_QUANDO = { chiusura_transito: 'chiusura al transito', divieto_sosta_rimozione: 'divieto di sosta', restringimento: 'restringimento' };

function quandoEvento(interventi) {
  const tutto = riepilogo(interventi);
  if (!tutto) return null;
  const tipi = Object.keys(NOMI_QUANDO)
    .map((tipo) => ({ tipo, r: riepilogo(interventi.filter((iv) => iv.tipo === tipo)) })).filter((x) => x.r);
  if (new Set(tipi.map(({ r }) => `${r.inizio} ${r.fine}`)).size < 2) {
    return { perTipo: false, blocchi: [['Inizio Chiusura/Divieto', tutto.inizio], ['Fine Chiusura/Divieto', tutto.fine]],
      durata: riquadroDurata(tutto) };
  }
  const primo = tipi[0];
  return { perTipo: true,
    blocchi: tipi.flatMap(({ tipo, r }) => [[`Inizio ${NOMI_QUANDO[tipo]}`, r.inizio], [`Fine ${NOMI_QUANDO[tipo]}`, r.fine]]),
    durata: { numero: riquadroDurata(primo.r).numero,
      nome: `${riquadroDurata(primo.r).nome.replace('giorni di durata', 'giorni di')} ${NOMI_QUANDO[primo.tipo].split(' ')[0]}` } };
}

/* La causa dell'evento mostrato: quello in preparazione o quello calcolato. */
const causaMostrata = () => (App.modo === 'evento' ? evento : App.risultato?.evento)?.causa;

/* Il titolo dell'evento mostrato, lo stesso del menu «Evento pubblicato»; vuoto se non ha ancora un nome. */
const titoloMostrato = () => (App.modo === 'evento' ? evento : App.risultato?.evento)?.nome?.trim() || '';

function disegnaTitoloInfo() {
  $('info-titolo').textContent = titoloMostrato();
  $('info-titolo').hidden = !titoloMostrato();
}

/* In testa a tooltip e popup: nessun elemento se l'evento non ha nome. */
const rigaTitolo = () => (titoloMostrato() ? [nuovo('div', titoloMostrato(), 'titolo-evento')] : []);

/* Riquadro informazioni in cima alla legenda: riguarda l'evento intero, non il momento o i filtri. */
function disegnaInformazioni(interventi) {
  const r = riepilogo(interventi);
  const causa = motivoCausa(causaMostrata());
  disegnaTitoloInfo();
  $('info-motivo').hidden = !causa;
  $('info-motivo').textContent = causa ? `Motivo: ${causa}` : '';
  $('info-quando').hidden = !r;
  $('info-durata-box').hidden = !r;
  const vie = new Set(interventi.map((iv) => iv.via)).size;
  $('info-strade').textContent = vie;
  $('info-strade-nome').textContent = vie === 1 ? 'strada' : 'strade';
  if (!r) { $('info-nota').textContent = ''; return; }
  const quando = quandoEvento(interventi);
  $('info-quando').replaceChildren(...quando.blocchi.map(([etichetta, valore]) => {
    const riga = nuovo('div');
    riga.append(nuovo('dt', etichetta), nuovo('dd', valore));
    return riga;
  }));
  $('info-durata').textContent = quando.durata.numero;
  $('info-durata-nome').textContent = quando.durata.nome;
  $('info-nota').textContent = [r.continuo ? '' : 'Non continuativo.',
    r.diversi ? 'Orari diversi tra le strade: ognuna ha il suo nell’elenco.' : ''].filter(Boolean).join(' ');
}

/* Interventi e disegni dell'evento mostrato, senza i filtri del momento e della legenda. */
function eventoIntero() {
  const e = App.modo === 'evento' ? evento : App.risultato && App.risultato.evento;
  return e ? [...e.interventi, ...(e.disegni || []).map(comeVoce)] : [];
}

function tipiConSegnale(tipi) {
  const blocco = nuovo('span');
  blocco.append(...tipi.map((t) => {
    const riga = nuovo('span', undefined, 'tipo');
    riga.append(segnale(t), TIPI[t]);
    return riga;
  }));
  return blocco;
}

/* La linea in mappa di una voce di tratto: la sola parte scelta, nel verso in cui è disegnato l'arco. */
const lineaVoce = (voce) => ({ type: 'LineString',
  coordinates: geometriaParte(App.rete.features[App.perArco.get(voce.arco_id)].geometry.coordinates, { ...voce, verso: 1 }) });

/* Le vie con un intervento, ciascuna coi suoi tratti: la usano l'elenco in mappa e la stampa.
   In cima la via `oggetto`, quella dell'evento, poi le altre in ordine alfabetico. */
function raggruppaVie(interventi, oggetto) {
  const vie = new Map();
  interventi.forEach((iv) => {
    // un disegno con il nome di una via di rete resta una voce a sé
    const nomeChiave = JSON.stringify([iv.via, Boolean(iv.disegno)]);
    const v = vie.get(nomeChiave) || { nome: iv.via, tipi: new Set(), archi: [], parti: [], linee: [], tratti: new Map(), posti: [] };
    v.tipi.add(iv.tipo);
    if (iv.disegno) v.linee.push(iv.linea);
    // di un disegno i posti ci sono solo se ha strade confermate
    if (contaPosti(iv) && (!iv.disegno || iv.posti)) v.posti.push(iv.posti);
    // lo stesso tratto con più interventi si misura una volta sola; tratti diversi non si sommano
    const chiave = iv.disegno ? iv.id : chiaveRiga({ archi: iv.tratto });
    const t = v.tratti.get(chiave) || { tipi: new Set(), periodi: new Map(), motivi: new Set(), misura: misura(iv) };
    t.tipi.add(iv.tipo);
    t.periodi.set(iv.tipo, [...(t.periodi.get(iv.tipo) || []), ...iv.periodi]);
    const proprio = motivoProprio(iv, causaMostrata());
    if (proprio) t.motivi.add(proprio);
    v.tratti.set(chiave, t);
    // `archi` serve a inquadrare, `parti` a evidenziare solo quanto è interessato
    const note = iv.tratto.filter((a) => App.perArco.has(a.arco_id));
    v.archi.push(...note.map((a) => App.perArco.get(a.arco_id)));
    v.parti.push(...note);
    vie.set(nomeChiave, v);
  });
  const ordine = (a, b) => (b.nome === oggetto) - (a.nome === oggetto) || a.nome.localeCompare(b.nome, 'it');
  // il motivo scritto a mano segue la misura, in mappa e in stampa
  vie.forEach((v) => v.tratti.forEach((t) => { t.misura = [t.misura, ...t.motivi].join(' · '); }));
  return [...vie.values()].sort(ordine);
}

/* Elenco delle vie con un intervento, una riga per via; il bordo ripete i colori in mappa.
   In cima la via oggetto dell'evento, cioè quella del primo intervento inserito: si legge dall'evento
   intero, così filtri della legenda e momento scelto non la fanno cambiare. */
function disegnaElenco(interventi) {
  const vie = raggruppaVie(interventi, (eventoIntero()[0] || {}).via);
  $('elenco-strade').hidden = !vie.length;
  $('conta-strade').textContent = vie.length;
  const diversi = Boolean(riepilogo(eventoIntero())?.diversi);
  $('lista-strade').replaceChildren(...vie.map((v) => {
    const li = nuovo('li');
    const b = nuovo('button');
    b.type = 'button';
    b.className = [...v.tipi].join(' ');
    b.append(nuovo('strong', v.nome), ...[...v.tratti.values()].flatMap((t) => [
      ...[...t.tipi].flatMap((tipo) => {
        // con orari diversi ogni tipo porta il suo: il riquadro non basta a dirli
        const r = diversi && riepilogo([{ periodi: t.periodi.get(tipo) }]);
        return [tipiConSegnale([tipo]), ...(r ? [nuovo('span', `dal ${r.inizio} al ${r.fine}`, 'quando')] : [])];
      }), nuovo('span', t.misura, 'misura')]));
    if (v.posti.length) b.append(nuovo('span', testoPosti(unisciPosti(v.posti)), 'posti'));
    b.addEventListener('click', () => {
      App.mappa.getSource('ramo').setData({ type: 'FeatureCollection',
        features: [...v.parti.map(lineaVoce), ...v.linee.map((coordinates) => ({ type: 'LineString', coordinates }))]
          .filter((g) => g.coordinates.length > 1).map((geometry) => ({ type: 'Feature', properties: {}, geometry })) });
      inquadraTutto(v.archi, v.linee);
    });
    li.append(b);
    return li;
  }));
}

/* Ciò che si colora sulle strade: gli interventi del momento e le strade confermate sotto i disegni.
   Elenco, riquadro e stampa contano invece il disegno come una voce sola. */
const vociSulleStrade = () => [...interventiMostrati(), ...disegniMostrati().flatMap(interventiDaDisegno)];

/* Totale dei posti: tutti gli interventi del momento, anche quelli spenti in legenda. */
function disegnaTotalePosti() {
  const disegni = disegniMostrati();
  const esclusi = disegni.some((d) => contaPosti(d) && !agganciato(d))
    ? ['Il totale non comprende piazze e tratti senza posti censiti.'] : [];
  $('totale-posti').replaceChildren(...[...testiTotale(totaliEvento(vociSulleStrade())), ...esclusi].map((t) => nuovo('div', t)));
}

function aggiornaInterventi() {
  const sorgente = App.mappa && App.mappa.getSource('interventi');
  if (!sorgente) return;
  disegnaPunti();
  disegnaCircolazione();
  const tutti = interventiMostrati();
  const mostrati = tutti.filter((iv) => !tipiNascosti.has(iv.tipo));
  const inMappa = vociSulleStrade().filter((iv) => !tipiNascosti.has(iv.tipo));
  const chiusure = new Map();  // arco → parti chiuse
  inMappa.filter((iv) => iv.tipo === 'chiusura_transito').flatMap((iv) => iv.tratto)
    .forEach((c) => chiusure.set(c.arco_id, [...(chiusure.get(c.arco_id) || []), ...intervalliVoce(c)]));
  // «chiuso» solo se una chiusura tocca proprio questa parte: lo stesso arco non basta
  const chiusa = (voce) => siSovrappongono(intervalliVoce(voce), chiusure.get(voce.arco_id) || []);
  const features = inMappa.flatMap((iv) => iv.tratto.flatMap((voce) => {
    const i = App.perArco.get(voce.arco_id);
    if (i === undefined) return [];
    const geometry = lineaVoce(voce);
    if (geometry.coordinates.length < 2) return [];
    const [[da, a]] = intervalliVoce(voce);
    return [{ type: 'Feature', properties: { i, tipo: iv.tipo, chiuso: chiusa(voce), da, a }, geometry }];
  }));
  const disegni = disegniMostrati();
  const visibili = disegni.filter((d) => !tipiNascosti.has(d.tipo));
  const disegnate = visibili.map((d) => ({ type: 'Feature', properties: { disegno: d.id, tipo: d.tipo, chiuso: false },
    geometry: { type: 'LineString', coordinates: d.linea } }));
  sorgente.setData({ type: 'FeatureCollection', features: [...features, ...disegnate] });
  // le voci in legenda restano anche da spente, altrimenti non si potrebbero riaccendere
  const presenti = new Set([...tutti, ...disegni].map((iv) => iv.tipo));
  document.querySelectorAll('#legenda-interventi [data-tipo]').forEach((x) => { x.hidden = !presenti.has(x.dataset.tipo); });
  $('legenda-interventi').hidden = !tutti.length && !disegni.length;
  $('legenda-traffico').hidden = !(App.modo === 'risultato' && App.mostrato);
  disegnaInformazioni(eventoIntero());
  disegnaElenco([...mostrati, ...visibili.map(comeVoce)]);
  disegnaTotalePosti();
  chiudiSuggerimento();
}

/* La scheda di un intervento in tooltip e popup; `comandi`, solo nel popup, va in fondo. */
function schedaIntervento(iv, comandi) {
  const box = nuovo('div', undefined, `voce-intervento ${iv.tipo}`);
  const titolo = nuovo('strong');
  titolo.append(segnale(iv.tipo), TIPI[iv.tipo]);
  const perche = motivoDi(iv, causaMostrata());
  box.append(titolo, ...(perche ? [nuovo('div', `Motivo: ${perche}`)] : []),
    ...iv.periodi.map((p) => nuovo('div', descriviPeriodo(p))));
  if (contaPosti(iv)) box.append(nuovo('div', testoPosti(iv.posti), 'posti'));
  if (iv.senso !== 'entrambi') box.append(nuovo('div', `Senso: ${SENSI[iv.senso]}`));
  if (comandi) box.append(comandi);
  return box;
}

/* Per l'arco i: via e civici una volta sola, poi un blocco per ogni intervento che ne comprende la `parte`. */
function schedeInterventi(i, parte = [[0, 1]]) {
  let intestazione = '';
  const schede = vociSulleStrade()
    .filter((iv) => !tipiNascosti.has(iv.tipo))
    .filter((iv) => iv.tratto.some((a) => App.perArco.get(a.arco_id) === i && siSovrappongono(intervalliVoce(a), parte)))
    .flatMap((iv) => {
      // i civici scelti a mano non sono indicativi
      const dove = `${iv.via}: ${misura(iv)}${iv.civici && !iv.estremi_civici && !iv.esatto ? ' (indicativi)' : ''}`;
      const box = schedaIntervento(iv);
      if (dove === intestazione) return [box];
      intestazione = dove;
      return [nuovo('div', dove), box];
    });
  return schede.length ? [...rigaTitolo(), ...schede] : [];
}

function chiudiSuggerimento() {
  if (suggerimento) suggerimento.remove();
  suggerimento = null;
  arcoSuggerito = null;
}

/* L'intervento disegnato sotto il puntatore: arco e parte si leggono dalla stessa linea. */
function lineaIntervento(punto) {
  const q = [[punto.x - 5, punto.y - 5], [punto.x + 5, punto.y + 5]];
  return App.mappa.queryRenderedFeatures(q, { layers: LIVELLI_INTERVENTI })[0];
}

function arcoConIntervento(punto) {
  const f = lineaIntervento(punto);
  return f && !f.properties.disegno ? f.properties.i : null;
}

/* Il disegno sotto il puntatore, se è la linea in cima. */
function disegnoNelPunto(punto) {
  const id = lineaIntervento(punto)?.properties.disegno;
  return id ? disegniMostrati().find((d) => d.id === id) || null : null;
}

/* La parte dell'arco coperta da quella linea; senza linea è vuota, e nessun intervento la tocca. */
function parteConIntervento(punto) {
  const f = lineaIntervento(punto);
  return f && !f.properties.disegno ? [[f.properties.da, f.properties.a]] : [];
}

/* La via colorata dal traffico sotto il mouse; le voci spente in legenda non rispondono. */
function arcoConTraffico(punto) {
  if (App.modo !== 'risultato' || !App.mostrato) return null;
  const q = [[punto.x - 4, punto.y - 4], [punto.x + 4, punto.y + 4]];
  const f = App.mappa.queryRenderedFeatures(q, { layers: ['esito', 'ingorghi'] })[0];
  return f ? f.properties.i : null;
}

/* Traffico dell'arco nel momento mostrato. Come per gli interventi: un blocco per ogni cosa disegnata
   in mappa, con la barra del suo colore (la strada; l'alone dell'ingorgo). */
function schedeTraffico(i) {
  if (App.modo !== 'risultato' || !App.mostrato) return [];
  const { archi, soglia, ingorghi } = App.mostrato;
  const blocco = (classe, colore, titolo) => {
    const b = nuovo('div', undefined, classe);
    b.style.borderLeftColor = colore;
    b.append(nuovo('strong', titolo));
    return b;
  };
  const v = archi[i];
  const box = blocco('voce-traffico', coloreStrada(v, soglia), 'Traffico (stima del modello)');
  let dove = box;
  const righe = (...testi) => dove.append(...testi.map((x) => nuovo('div', x)));
  if (v) {
    const [prima, dopo] = v;
    righe(`Prima: ${numero(prima)} veic/h`, `Con l’evento: ${numero(dopo)} veic/h`,
      `Differenza: ${segnato(dopo - prima)} veic/h${Math.abs(dopo - prima) < soglia ? ` (sotto la soglia di ${soglia}: non leggibile)` : ''}`);
  } else {
    righe(`Variazione sotto la soglia di ${soglia} veic/h: non leggibile.`);
  }
  const g = (ingorghi || []).find((x) => x.archi.includes(i));
  if (!g) return [box];
  dove = blocco('voce-ingorgo', `${COL.piuForte}66`, `Ingorgo dovuto all’evento${g.nuovo ? ' (nuovo)' : ''}`);
  // sull'intero evento si contano le ore, nel singolo momento si confronta prima e dopo
  righe(g.ore === undefined ? `flusso/capacità ${decimale(g.vc_prima)} → ${decimale(g.vc_dopo)}`
    : `per ${decimale(g.ore)} h, flusso/capacità fino a ${decimale(g.vc_dopo)}`);
  return [box, dove];
}

function muoviSuggerimento(e) {
  if (App.stileInArrivo) return;
  if (!tooltipAttivi()) { chiudiSuggerimento(); return; }
  const disegnato = App.scelta ? null : disegnoNelPunto(e.point);
  if (disegnato) { suggerisciDisegno(e.lngLat, disegnato); return; }
  let i = App.scelta ? null : arcoConIntervento(e.point);
  const parte = i === null ? [] : parteConIntervento(e.point);
  if (i === null && !App.scelta) i = arcoConTraffico(e.point);
  if (i === null) { chiudiSuggerimento(); return; }
  // due parti dello stesso arco hanno tooltip diversi
  const chiave = `${i}:${parte}`;
  if (chiave === arcoSuggerito) { suggerimento.setLngLat(e.lngLat); return; }
  chiudiSuggerimento();
  // col popup del clic aperto il tooltip lo coprirebbe
  if (document.querySelector('.maplibregl-popup')) return;
  const schede = schedeInterventi(i, parte);
  const traffico = schedeTraffico(i);
  if (!schede.length && !traffico.length) return;
  const box = nuovo('div', undefined, 'popup');
  // senza intervento serve il nome della via, che altrimenti è nella prima riga della scheda
  if (!schede.length) box.append(nuovo('strong', App.rete.features[i].properties.n || 'strada senza nome'));
  box.append(...schede, ...traffico);
  suggerimento = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'suggerimento', maxWidth: '300px', offset: 12 })
    .setLngLat(e.lngLat).setDOMContent(box).addTo(App.mappa);
  arcoSuggerito = chiave;
}

function suggerisciDisegno(lngLat, d) {
  const chiave = `disegno:${d.id}`;
  if (chiave === arcoSuggerito) { suggerimento.setLngLat(lngLat); return; }
  chiudiSuggerimento();
  if (document.querySelector('.maplibregl-popup')) return;
  suggerimento = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'suggerimento', maxWidth: '300px', offset: 12 })
    .setLngLat(lngLat).setDOMContent(schedaDisegno(d)).addTo(App.mappa);
  arcoSuggerito = chiave;
}

function creaInterventi() {
  const m = App.mappa;
  const voci = [...document.querySelectorAll('#legenda-interventi [data-tipo]')];
  voci.forEach((b) => b.addEventListener('click', () => {
    // contano solo le voci in vista: un tipo che l'evento non ha ancora non va spento in anticipo
    isola(tipiNascosti, b.dataset.tipo, voci.filter((x) => !x.hidden).map((x) => x.dataset.tipo));
    voci.forEach((x) => x.setAttribute('aria-pressed', String(!tipiNascosti.has(x.dataset.tipo))));
    aggiornaInterventi();
  }));
  m.addSource('sagome', { type: 'geojson', data: vuota() });
  m.addLayer({ id: 'sagome', type: 'fill', source: 'sagome',
    paint: { 'fill-color': ['match', ['get', 'tipo'], 'area tecnica', '#64748b', COLORE_SAGOMA], 'fill-opacity': 0.92 } }, 'tratto');
  m.addLayer({ id: 'sagome-bordo', type: 'line', source: 'sagome', paint: { 'line-color': '#fff', 'line-width': 1.5 } }, 'tratto');
  m.addSource('interventi', { type: 'geojson', data: vuota() });
  const livello = (id, tipo, paint, cap = 'round') => m.addLayer({ id, type: 'line', source: 'interventi',
    filter: ['==', ['get', 'tipo'], tipo], layout: { 'line-cap': cap, 'line-join': 'round' }, paint }, 'tratto');
  const alone = (id, tipo, colore) => livello(id, tipo, { 'line-color': colore, 'line-width': 14, 'line-opacity': 0.25 });
  const linea = (colore, spessore) => ({ 'line-color': colore, 'line-width': spessore, 'line-opacity': 0.9 });
  alone('alone-chiusura', 'chiusura_transito', ROSSO);
  alone('alone-restringimento', 'restringimento', ROSSO);
  alone('alone-divieto', 'divieto_sosta_rimozione', ARANCIO);
  livello('int-chiusura', 'chiusura_transito', linea(ROSSO, 6));
  livello('int-restringimento', 'restringimento', { ...linea(ROSSO, 5), 'line-dasharray': [2, 1.2] }, 'butt');
  // il divieto sta sopra: dove la strada è anche chiusa si assottiglia, così si vedono entrambi
  livello('int-divieto', 'divieto_sosta_rimozione', linea(ARANCIO, ['case', ['get', 'chiuso'], 2.5, 6]));
  // il puntinato bianco distingue i tratti a mano, solo mentre si compone l'evento (js/pannelli.js)
  m.addLayer({ id: 'int-disegno', type: 'line', source: 'interventi', filter: ['has', 'disegno'], layout: { 'line-cap': 'round' },
    paint: { 'line-color': '#fff', 'line-width': 2, 'line-dasharray': [0.1, 2.5] } }, 'tratto');
  m.addSource('circolazione', { type: 'geojson', data: vuota() });
  m.addImage('freccia-circolazione', frecciaCircolazione());
  m.addLayer({ id: 'circolazione', type: 'line', source: 'circolazione', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': VIOLA, 'line-width': 12 } }, 'tratto');
  m.addLayer({ id: 'circolazione-frecce', type: 'symbol', source: 'circolazione', layout: { 'symbol-placement': 'line',
    'symbol-spacing': 28, 'icon-image': 'freccia-circolazione', 'icon-size': 0.7, 'icon-allow-overlap': true,
    'icon-ignore-placement': true } }, 'tratto');
  m.addSource('alcol', { type: 'geojson', data: vuota() });
  m.addLayer({ id: 'alcol', type: 'line', source: 'alcol', paint: { 'line-color': VERDE_ALCOL, 'line-width': 4,
    'line-dasharray': [1.4, 1.4] } }, 'tratto');
  // le strade scelte in mappa da «Strade vicine»: sotto le linee, l'alone le circonda senza coprirne i colori
  m.addSource('selezione', { type: 'geojson', data: vuota() });
  m.addLayer({ id: 'selezione', type: 'line', source: 'selezione', layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: { 'line-color': '#00b8d9', 'line-width': 18, 'line-opacity': 0.7 } }, 'alone-chiusura');
  m.on('mousemove', muoviSuggerimento);
  m.getCanvas().addEventListener('mouseleave', chiudiSuggerimento);
}
