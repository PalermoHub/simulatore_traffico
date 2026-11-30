'use strict';
/* Base comune: utilità, mappa, territori, fonti. */
// rosso e arancio sono riservati agli interventi: il traffico è viola (di più) e verde acqua (di meno)
const TAVOLOZZE = {
  dark: { piu: '#a78bfa', piuForte: '#e879f9', meno: '#2dd4bf', menoForte: '#99f6e4', neutro: '#4b5563', tratto: '#60a5fa', spento: '#9ca3af', area: '#a3adb9' },
  light: { piu: '#9f7aea', piuForte: '#6b21a8', meno: '#14b8a6', menoForte: '#0f766e', neutro: '#b6bcc4', tratto: '#1d4ed8', spento: '#6b7280', area: '#5b6470' },
};
const COL = { ...TAVOLOZZE[tema] };  // segue il tema della mappa (js/tema.js)
const NOMI_LIVELLO = { circoscrizione: 'Circoscrizione', quartiere: 'Quartiere', upl: 'UPL' };
const COLONNA = { circoscrizione: 'c', quartiere: 'q', upl: 'u' };

const $ = (id) => document.getElementById(id);
const nuovo = (tag, testo, classe) => {
  const e = document.createElement(tag);
  if (testo !== undefined) e.textContent = testo;
  if (classe) e.className = classe;
  return e;
};
const numero = (n) => Math.round(n).toLocaleString('it-IT');
const decimale = (n) => n.toLocaleString('it-IT', { maximumFractionDigits: 2 });
const segnato = (n) => (Math.round(n) > 0 ? '+' : '') + numero(n);
const vuota = () => ({ type: 'FeatureCollection', features: [] });

const App = {
  mappa: null, rete: null, perArco: new Map(), modello: null,
  completa: false,  // si può comporre un evento (col server o nel browser)
  calcolo: false,   // c'è il server: calcolo del traffico, ordinanze, eventi salvati sul computer
  apiLocale: null,  // senza server: risponde al posto suo (js/strade/)
  avvisoMemoria: null,  // gli eventi nel browser non si leggono o non si salvano
  territori: {}, risultato: null, mostrato: null, scelta: null, chiScegli: null, vistaDaIndirizzo: false, modo: 'evento', catturando: false,
  ripristino: false, schedaAperta: null,
};

function messaggio(testo, errore = false) {
  const m = $('messaggio');
  m.textContent = testo || '';
  m.classList.toggle('errore', errore);
}

async function carica(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}

async function api(percorso, metodo = 'GET', corpo) {
  if (App.apiLocale) return App.apiLocale(percorso, metodo, corpo);
  const r = await fetch(`api/${percorso}`, {
    method: metodo,
    headers: corpo ? { 'Content-Type': 'application/json' } : {},
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const dati = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(dati.errore || `HTTP ${r.status}`);
  return dati;
}

/* ---------- mappa ---------- */
function creaLivelli() {
  const m = App.mappa;
  m.addSource('territori', { type: 'geojson', data: vuota() });
  m.addSource('rete', { type: 'geojson', data: App.rete });
  m.addSource('esito', { type: 'geojson', data: vuota() });
  m.addSource('tratto', { type: 'geojson', data: vuota() });
  m.addSource('ingorghi', { type: 'geojson', data: vuota() });
  m.addSource('candidati', { type: 'geojson', data: vuota() });
  m.addSource('ramo', { type: 'geojson', data: vuota() });
  m.addSource('guide-civici', { type: 'geojson', data: vuota() });
  m.addSource('disegno-bozza', { type: 'geojson', data: vuota() });
  m.addLayer({ id: 'aree', type: 'fill', source: 'territori', paint: { 'fill-color': COL.area, 'fill-opacity': 0.04 } });
  creaLivelliRete(m);
  coloraRete();
  m.addLayer({ id: 'ingorghi', type: 'line', source: 'ingorghi', layout: { 'line-cap': 'round' },
    paint: { 'line-color': COL.piuForte, 'line-width': 16, 'line-opacity': 0.4 } });
  m.addLayer({ id: 'esito', type: 'line', source: 'esito', layout: { 'line-cap': 'round' }, paint: {} });
  // le vie spente dell'elenco, stessa sorgente: tratteggiate, senza estremi rotondi come i «candidati»
  m.addLayer({ id: 'tratto-spento', type: 'line', source: 'tratto', filter: ['==', ['get', 'acceso'], false],
    paint: { 'line-color': COL.spento, 'line-width': 5, 'line-dasharray': [1.2, 1.2] } });
  m.addLayer({ id: 'tratto', type: 'line', source: 'tratto', filter: ['!=', ['get', 'acceso'], false], layout: { 'line-cap': 'round' },
    paint: { 'line-color': COL.tratto, 'line-width': 8, 'line-opacity': 0.75 } });
  // pezzi dubbi di un'ordinanza: senza estremi rotondi, che chiuderebbero i vuoti del tratteggio
  m.addLayer({ id: 'candidati', type: 'line', source: 'candidati',
    paint: { 'line-color': COL.tratto, 'line-width': 5, 'line-dasharray': [1.2, 1.2],
      'line-opacity': ['case', ['get', 'acceso'], 0, 1] } });
  // le strade sotto la linea disegnata: larghe quando spuntate
  m.addLayer({ id: 'disegno-strade', type: 'line', source: 'disegno-bozza', filter: ['has', 'strada'], layout: { 'line-cap': 'round' },
    paint: { 'line-color': COL.tratto, 'line-width': ['case', ['get', 'spuntata'], 11, 4], 'line-opacity': ['case', ['get', 'spuntata'], 0.55, 0.4] } });
  m.addLayer({ id: 'disegno-bozza', type: 'line', source: 'disegno-bozza', filter: ['all', ['==', ['geometry-type'], 'LineString'], ['!', ['has', 'strada']]],
    layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': COL.tratto, 'line-width': 5, 'line-opacity': 0.9 } });
  m.addLayer({ id: 'disegno-bozza-punti', type: 'circle', source: 'disegno-bozza', filter: ['==', ['geometry-type'], 'Point'],
    paint: { 'circle-color': '#fff', 'circle-radius': 4, 'circle-stroke-color': COL.tratto, 'circle-stroke-width': 2 } });
  m.addLayer({ id: 'ramo', type: 'line', source: 'ramo', layout: { 'line-cap': 'round' },
    paint: { 'line-color': COL.tratto, 'line-width': 8, 'line-opacity': 0.85 } });
  // i civici scelti per un tratto: il cerchio sul civico e la linea sottile fino ad A o a B
  m.addLayer({ id: 'guide-civici', type: 'line', source: 'guide-civici', filter: ['==', ['geometry-type'], 'LineString'],
    paint: { 'line-color': COL.tratto, 'line-width': 1.5 } });
  m.addLayer({ id: 'guide-civici-punti', type: 'circle', source: 'guide-civici', filter: ['==', ['geometry-type'], 'Point'],
    paint: { 'circle-color': COL.tratto, 'circle-radius': 5, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 } });
  m.addLayer({ id: 'confini', type: 'line', source: 'territori',
    paint: { 'line-color': COL.area, 'line-width': 1.4, 'line-dasharray': [3, 2] } });
  creaNomiRete(m, App.rete.features);  // per ultimi: stanno sopra tutto
  coloraRete();
}

async function mostraTerritori(livello) {
  if (livello && !App.territori[livello]) App.territori[livello] = await carica(`data/territori_${livello}.geojson`);
  App.mappa.getSource('territori').setData(livello ? App.territori[livello] : vuota());
  if (App.mostrato) aree();
}

function contenutoPopup(righe, inCoda = []) {
  const box = nuovo('div', undefined, 'popup');
  box.append(nuovo('strong', righe[0]), ...inCoda, ...righe.slice(1).map((t) => nuovo('div', t)));
  return box;
}

function popup(lngLat, righe, inCoda = []) {
  const box = contenutoPopup(righe, inCoda);
  chiudiSuggerimento();
  return new maplibregl.Popup().setLngLat(lngLat).setDOMContent(box).addTo(App.mappa);
}

/* La scheda aperta entra nel link di condivisione. `lngLat` può essere un oggetto o una coppia. */
function ricordaScheda(finestra, a, lngLat) {
  const { lng, lat } = maplibregl.LngLat.convert(lngLat);
  const questa = { a, ll: [lng, lat] };
  App.schedaAperta = questa;
  finestra.on('close', () => { if (App.schedaAperta === questa) App.schedaAperta = null; });
}

/* Posti arco per arco (data/sosta_rete.json): si scarica al primo clic su una strada. */
let sostaRete = null;
const leggiSostaRete = () => {
  sostaRete = sostaRete || carica('data/sosta_rete.json').catch(() => { sostaRete = null; return {}; });
  return sostaRete;
};

/* `parte`: quella dell'intervento sotto il puntatore, per elencare solo gli interventi che la toccano;
   vuota se sotto il puntatore non ce n'è. Omessa (chiamata non dal puntatore): l'arco intero. */
async function popupArco(lngLat, i, parte) {
  const p = App.rete.features[i].properties;
  const righe = [p.n || p.k, `Punta mattina feriale, senza interventi: ${numero(p.f)} veic/h`];
  const record = (await leggiSostaRete())[p.a];
  righe.push(`Posti sul segmento: ${testoPosti(record && [record])}${p.z ? ' · in ZTL (non modellata)' : ''}`);
  // si guarda dopo l'attesa: nel frattempo si può essere passati ai risultati
  if (!(App.completa && App.modo === 'evento')) {
    ricordaScheda(popup(lngLat, righe, [...schedeInterventi(i, parte), ...schedeTraffico(i)]), p.a, lngLat);
    return;
  }
  const aperto = { evento };
  const schede = () => gruppiPopup(i, parte || [[0, 1]], aperto);
  const finestra = popup(lngLat, righe, schede());
  ricordaScheda(finestra, p.a, lngLat);
  aperto.chiudi = () => finestra.remove();
  // dopo una casella il popup si rifà sul posto, con il fuoco di nuovo su di lei
  aperto.ridisegna = (fuoco) => {
    const scorso = finestra.getElement().querySelector('.popup').scrollTop;
    const box = contenutoPopup(righe, schede());
    finestra.setDOMContent(box);  // MapLibre dà il fuoco al primo pulsante: lo si riporta sulla casella
    const c = [...box.querySelectorAll('input[data-casella]')].find((x) => x.dataset.casella === fuoco);
    if (c && !c.disabled) c.focus({ preventScroll: true });
    box.scrollTop = scorso;  // il contenuto nuovo ripartirebbe dall'alto
  };
}

function popupArea(lngLat, p) {
  const livello = $('livello').value;
  const righe = [`${NOMI_LIVELLO[livello]} ${p.nome}`, `Residenti 2021: ${numero(p.residenti)}`, `Strade nella rete: ${decimale(p.km_strade)} km`];
  if (p.parte_di) righe.push(`Fa parte di: ${p.parte_di}`);
  if (App.mostrato) {
    const a = App.mostrato.aree[livello][p.nome];
    righe.push(a ? `Differenza veicoli-km: ${segnato(a.delta_vkm)}` : 'Nessuna variazione sopra soglia',
      ...(a ? [`Strade con variazione sopra soglia: ${decimale(a.km_oltre)} km`] : []));
  }
  popup(lngLat, righe);
}

function clicMappa(e) {
  if (App.stileInArrivo) return;
  if (App.scelta) { App.scelta(e.lngLat); return; }
  // sul segnaposto non si apre la scheda della strada che sta sotto
  if (e.originalEvent.target.closest('.punto-evento')) return;
  if (clicCandidato(e)) return;
  const disegnato = disegnoNelPunto(e.point);
  if (disegnato) { popupDisegno(e.lngLat, disegnato); return; }
  if (clicSelezione(e)) return;
  // il numero è piccolo e preciso: un clic su di lui vale più della strada che gli sta accanto
  const civico = civicoNelPunto(e.point);
  if (civico) { popupCivico(e.lngLat, civico); return; }
  const q = [[e.point.x - 4, e.point.y - 4], [e.point.x + 4, e.point.y + 4]];
  const conIntervento = arcoConIntervento(e.point);
  if (conIntervento !== null) { popupArco(e.lngLat, conIntervento, parteConIntervento(e.point)); return; }
  const arco = App.mappa.queryRenderedFeatures(q, { layers: ['esito', 'rete'] })[0];
  if (arco) { popupArco(e.lngLat, arco.properties.i, []); return; }
  const area = App.mappa.queryRenderedFeatures(e.point, { layers: ['aree'] })[0];
  if (area) popupArea(e.lngLat, area.properties);
}

function inquadra(indici, margine = 100) {
  inquadraTutto(indici, [], margine);
}

/* Archi della rete e linee disegnate a mano. */
function inquadraTutto(indici, linee, margine = 100) {
  if (App.ripristino) return;  // vale la vista del link
  const punti = [...indici.flatMap((i) => App.rete.features[i].geometry.coordinates), ...linee.flat()];
  if (!punti.length) return;
  const b = new maplibregl.LngLatBounds();
  punti.forEach((c) => b.extend(c));
  App.mappa.fitBounds(b, { padding: margine, maxZoom: 15.5 });
}

function controllo(elemento, dove = 'bottom-right') {
  elemento.classList.add('maplibregl-ctrl');
  App.mappa.addControl({ onAdd: () => elemento, onRemove: () => elemento.remove() }, dove);
}

function logoOds() {
  const a = nuovo('a', undefined, 'logo-ods');
  a.href = 'https://opendatasicilia.it/'; a.target = '_blank'; a.rel = 'noopener';
  const img = nuovo('img');
  img.src = 'img/opendatasicilia.png'; img.alt = 'OpenDataSicilia';
  a.append(img);
  return a;
}

/* ---------- informazioni: fonti, metodo e limiti, credits, guida ---------- */
function schedaInfo(quale) {
  $('schede-info').querySelectorAll('button').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.info === quale));
    $(`info-${b.dataset.info}`).hidden = b.dataset.info !== quale;
  });
  $('corpo-info').scrollTop = 0;
  $('info-cima').hidden = true;
}

/* Prima si apre, poi si sceglie la scheda: a finestra chiusa lo scorrimento non si può riportare in cima. */
function apriInfo(scheda) {
  const info = $('info');
  if (info.open) info.close();
  delete info.dataset.altezza;  // come gli altri fogli, si riparte dalla bassa
  // sul telefono è un foglio come gli altri: non modale, così la barra in basso resta toccabile
  if (stretto.matches) { chiudiFogli(); info.show(); } else info.showModal();
  schedaInfo(scheda);
}

function avviaInfo() {
  $('apri-info').addEventListener('click', () => apriInfo('fonti'));
  $('corpo-info').addEventListener('scroll', () => { $('info-cima').hidden = $('corpo-info').scrollTop <= 120; }, { passive: true });
  $('info-cima').addEventListener('click', () => {
    $('corpo-info').scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
    // il bottone sta per sparire: il fuoco passa al contenuto, per chi usa la tastiera
    $('corpo-info').focus({ preventScroll: true });
  });
  // un clic sullo sfondo chiude; quello sul margine interno della finestra no
  $('info').addEventListener('click', (e) => {
    const r = $('info').getBoundingClientRect();
    if (e.target === $('info') && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) $('info').close();
  });
  $('schede-info').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-info]');
    if (b) schedaInfo(b.dataset.info);
  });
}

function disegnaFonti(f) {
  $('corpo-fonti').replaceChildren(nuovo('p', f.nota, 'tenue'), ...f.gruppi.flatMap((g) => {
    const ul = nuovo('ul');
    ul.append(...g.fonti.map((x) => {
      const li = nuovo('li');
      li.append(nuovo('strong', x.nome), nuovo('div', [x.ente, x.anno].filter(Boolean).join(' · ')), nuovo('div', x.uso, 'tenue'));
      const lic = nuovo('div', `Licenza: ${x.licenza}`);
      if (x.url) {
        const a = nuovo('a', 'sito della fonte');
        a.href = x.url; a.target = '_blank'; a.rel = 'noopener';
        lic.append(' · ', a);
      }
      li.append(lic);
      return li;
    }));
    return [nuovo('h3', g.titolo), ul];
  }));
}

function limiti() {
  const { domanda: d, confronto_pgtu: c, fasce, fattori_giorno: fg, fattore_divieto_sosta: fs } = App.modello;
  const ipotesi = fasce.map((f) => `${f.nome} ${f.inizio}–${f.fine}: andata ${decimale(f.andata)}, ritorno ${decimale(f.ritorno)}`).join('; ');
  $('limiti').replaceChildren(...[
    'Rete da OpenStreetMap. Divieti di svolta ignorati; velocità, corsie e capacità in gran parte predefinite per classe.',
    `Domanda: lavoro e studio (forma 2011, totali 2021), solo auto: ${numero(d.veicoli_ora)} veicoli/h nella punta 07:15–08:15.`,
    'Mancano: traffico da fuori dei 9 comuni, merci, altri motivi di viaggio, e il pubblico o i mezzi portati dall’evento.',
    `Fuori dalla punta del mattino la domanda è un’ipotesi non misurata, come multipli della matrice del mattino. ${ipotesi}.`,
    `Fine settimana: stessi valori moltiplicati per ${decimale(fg.sabato)} il sabato e ${decimale(fg.festivo)} domenica e festivi. Sono numeri inventati.`,
    `Confronto con ${c.punti} conteggi del 2009: rapporto mediano modello/osservato ${decimale(c.rapporto_mediano)}. I valori assoluti NON sono affidabili.`,
    `Divieto di sosta: nel modello vale solo un aumento di capacità (fattore ${decimale(fs)}, ipotizzato). L’effetto principale è sui posti persi: la pagina li conta (stima e ordinanze AMAT), ma il calcolo del traffico non ne tiene conto.`,
    'Ingorgo = flusso oltre la capacità nel modello statico: niente lunghezza delle code né semafori. Le capacità di rampe e strade laterali sono in buona parte predefinite.',
    'Il modello mostra dove si sposta il traffico a domanda invariata: non considera cambi di orario, di mezzo o rinunce, né l’adattamento nei giorni successivi.',
  ].map((t) => nuovo('li', t)));
}

/* Senza server si compone lo stesso: le richieste le serve il browser. Falso = resta la sola lettura. */
async function preparaSenzaServer() {
  try {
    const c = await fetch('data/strade.json', { method: 'HEAD' });
    if (!c.ok) return false;
    const [{ creaApiPigra }, { creaArchi }, { archivio }] = await Promise.all(
      ['./strade/api-browser.js', './strade/rete.js', './strade/eventi-locali.js'].map((m) => import(m)));
    let memoria = null;
    try { memoria = window.localStorage; } catch { /* dati del sito bloccati: lo dirà al salvataggio */ }
    const salvati = archivio(memoria);
    App.avvisoMemoria = salvati.problema();
    App.apiLocale = creaApiPigra({ archivio: salvati, caricaDati: async () => {
      const [strade, sostaRete] = await Promise.all([carica('data/strade.json'), leggiSostaRete()]);
      if (!Object.keys(sostaRete).length) throw new Error('posti auto non letti');
      return { rete: creaArchi(App.rete, strade), civici: strade.civici, sostaRete };
    } });
    return true;
  } catch { return false; }
}

async function avvia() {
  try {
    const [rete, modello, fonti] = await Promise.all(['data/rete.geojson', 'data/modello.json', 'data/fonti.json'].map(carica));
    App.rete = rete;
    App.modello = modello;
    rete.features.forEach((f) => App.perArco.set(f.properties.a, f.properties.i));
    disegnaFonti(fonti);
    limiti();
    // il server di calcolo esiste solo in locale: online non lo si cerca nemmeno
    const locale = ['localhost', '127.0.0.1'].includes(window.location.hostname);
    App.calcolo = locale && await api('stato').then((s) => s.ok === true, () => false);
    App.completa = App.calcolo || await preparaSenzaServer();

    // un indirizzo con #zoom/lat/lon vince sulla vista iniziale, anche sull'inquadratura del primo risultato
    const condiviso = await leggiStatoIniziale();
    App.vistaDaIndirizzo = Boolean(condiviso) && /^#\d/.test(window.location.hash);
    // letto qui: più avanti l'indirizzo viene ripulito
    const benvenutoForzato = new URLSearchParams(window.location.search).get('benvenuto') === '1';
    // mappa sempre piatta e col nord in alto: niente rotazione né inclinazione, da mouse, dita, tastiera o indirizzo
    App.mappa = new maplibregl.Map({ container: 'mappa', style: stileBase(temaMappa), center: [13.3515, 38.1235], zoom: 12.6, hash: true,
      dragRotate: false, pitchWithRotate: false, touchPitch: false, maxPitch: 0 });
    App.mappa.touchZoomRotate.disableRotation();  // lo zoom con due dita resta
    App.mappa.keyboard.disableRotation();
    // la mano solo mentre la mappa si sposta davvero: premere e basta non la mostra
    const tela = App.mappa.getCanvasContainer();
    App.mappa.on('dragstart', () => tela.classList.add('trascina'));
    App.mappa.on('dragend', () => tela.classList.remove('trascina'));
    creaStrumenti();
    // dentro i controlli della mappa seguono il suo riquadro; in basso l'ultimo aggiunto sta più in alto
    controllo(logoOds());
    controllo($('legenda-interventi'));
    creaMisure();
    controllo($('legenda-traffico'), 'bottom-left');
    controllo($('elenco-strade'), 'top-right');
    await new Promise((ok) => App.mappa.on('load', ok));
    creaLivelli();
    creaInterventi();
    creaSensi();
    creaCivici();
    creaBasi();
    avviaTema();
    App.mappa.on('click', clicMappa);

    avviaInfo();
    avviaGalleria();
    avviaIndiceGuida();
    $('livello').addEventListener('change', (e) => mostraTerritori(e.target.value).catch((x) => messaggio(x.message, true)));
    avviaPannelli();
    avviaRisultati();
    creaOverlay();
    creaCerca();
    creaTelefono();
    if (App.completa) avviaEvento();
    else $('sola-lettura').hidden = false;
    $('solo-browser').hidden = !(App.completa && !App.calcolo);
    mostraModo(App.completa ? 'evento' : 'risultato');
    await elencoRisultati();
    if (App.avvisoMemoria) messaggio(`Attenzione: ${App.avvisoMemoria}.`, true);
    if (condiviso) await applicaStato(condiviso);
    App.vistaDaIndirizzo = false;  // vale solo per l'avvio: le scelte dopo si inquadrano
    ripulisciIndirizzo();
    // un guaio nel popup non è un errore di caricamento: l'app è già avviata
    try {
      if (decidiBenvenuto({ nascosto: leggiCookieBenvenuto(), forzato: benvenutoForzato })) mostraBenvenuto();
    } catch (e) { console.error(e); }
  } catch (e) {
    messaggio(`Errore nel caricamento: ${e.message}`, true);
  }
}
