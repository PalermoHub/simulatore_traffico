'use strict';
/* «Cerca»: barra in mappa, filtri a scalare nel pannello destro, risultati ed evidenziazione.
   La logica dei filtri sta in js/cerca.js. Cercare non cambia l'evento in preparazione né il risultato disegnato. */
const GIALLO_CERCA = '#f5b700';
const VOCI_IN_LISTA = 80;
const VIE_IN_ELENCO = 100;
const ETA_EVENTI_MS = 15000;  // oltre questa età gli eventi si rileggono: possono essere stati salvati o calcolati
const CAMPI_CERCA = [
  ['Dove', [['c', 'Circoscrizione', 'Tutte'], ['q', 'Quartiere', 'Tutti'], ['u', 'UPL (unità di primo livello)', 'Tutte'],
    ['via', 'Via', 'Tutte'], ['civico', 'Civico', 'Scegli prima una via']]],
  ['Eventi', [['evento', 'Evento', 'Tutti'], ['causa', 'Causa dell’evento', 'Tutte'], ['tipo', 'Tipo di intervento', 'Tutti']]],
  ['Strada', [['k', 'Tipo di strada', 'Tutti']]],
];

let filtri = filtriVuoti();
let catalogo = null;
let ordinanzeCerca = null;
let eventiLetti = 0;
let inLettura = null;
const campiCerca = new Map();  // dimensione → { campo, lista, vuoto }

const filtriAttivi = () => DIMENSIONI.filter((d) => filtri[d]).length + (filtri.civico ? 1 : 0);

/* ---------- dati ---------- */
async function leggiEventi() {
  const elenco = await Promise.all([App.completa ? api('eventi') : [],
    App.calcolo ? api('calcolati') : carica('data/eventi/indice.json')]);
  const [salvati, calcolati] = elenco.map((l) => new Map(l.map((v) => [v.id, v])));
  const letti = await Promise.all([...new Set([...salvati.keys(), ...calcolati.keys()])].map(async (id) => {
    try {
      // l'evento salvato è più leggero del risultato, che porta con sé tutto il calcolo
      const e = salvati.has(id) ? await api(`eventi/${id}`)
        : (await carica(App.calcolo ? `api/risultati/${id}` : `data/eventi/${id}.json`)).evento;
      return { ...e, id, calcolato: calcolati.has(id) };
    } catch (x) { return null; }
  }));
  const buoni = letti.filter(Boolean);
  if (buoni.length < letti.length) messaggio(`Ricerca: ${letti.length - buoni.length} eventi non letti.`, true);
  return buoni;
}

/* Una lettura per volta. Se mancano civici, eventi o ordinanze, il resto si cerca lo stesso. */
function preparaCerca() {
  if (inLettura) return inLettura;
  if (catalogo && eventiLetti && (!App.completa || Date.now() - eventiLetti < ETA_EVENTI_MS)) return Promise.resolve();
  const mancanti = [];
  const senza = (cosa, valore) => () => { mancanti.push(cosa); return valore; };
  inLettura = Promise.all([
    leggiCivici().catch(senza('civici', null)),
    leggiEventi().catch(senza('eventi', [])),
    ordinanzeCerca || carica('data/ordinanze.json').catch(() => null),
  ]).then(([civici, eventi, ordinanze]) => {
    ordinanzeCerca = ordinanze;
    catalogo = creaCatalogo(App.rete.features, civici, eventi);
    // con qualcosa di mancante si ritenta alla prossima apertura
    eventiLetti = mancanti.length ? 0 : Date.now();
    if (mancanti.length) messaggio(`Ricerca senza ${mancanti.join(' e ')}: non caricati.`, true);
    else filtri = normalizza(catalogo, filtri);
  }).finally(() => { inLettura = null; });
  return inLettura;
}

const conCatalogo = (poi) => preparaCerca().then(poi).catch((e) => messaggio(`Ricerca non disponibile: ${e.message}`, true));

/* ---------- mappa ---------- */
function creaLivelliCerca() {
  const m = App.mappa;
  m.addSource('cerca', { type: 'geojson', data: vuota() });
  m.addLayer({ id: 'cerca', type: 'line', source: 'cerca', filter: ['==', ['geometry-type'], 'LineString'],
    layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': GIALLO_CERCA, 'line-width': 9, 'line-opacity': 0.65 } }, 'rete-nomi');
  m.addLayer({ id: 'cerca-punto', type: 'circle', source: 'cerca', filter: ['==', ['geometry-type'], 'Point'],
    paint: { 'circle-color': GIALLO_CERCA, 'circle-radius': 9, 'circle-stroke-color': '#1d2228', 'circle-stroke-width': 2 } }, 'rete-nomi');
}

function disegnaCerca(archi, punto) {
  const features = linee(archi).features;
  if (punto) features.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [punto.lon, punto.lat] } });
  App.mappa.getSource('cerca').setData({ type: 'FeatureCollection', features });
}

function inquadraPunti(punti) {
  if (!punti.length || App.ripristino) return;
  const b = new maplibregl.LngLatBounds();
  punti.forEach((p) => b.extend([p.lon, p.lat]));
  App.mappa.fitBounds(b, { padding: 100, maxZoom: 17.5 });
}

/* Una via senza tratti in rete (solo ANNCSU) si inquadra sui suoi civici. */
function mostraVia(v) {
  disegnaCerca(v.archi);
  if (v.archi.length) inquadra(v.archi);
  else {
    inquadraPunti(civiciDi(catalogo, { ...filtri, via: v.via }));
    messaggio('Via presente solo fra i civici ANNCSU: nella rete stradale non c’è un tratto con questo nome.');
  }
}

function mostraRicercaInMappa(esito) {
  if (App.stileInArrivo) return;
  if (filtri.civico) {
    const { n, lon, lat, u } = filtri.civico;
    disegnaCerca([], filtri.civico);
    App.mappa.easeTo({ center: [lon, lat], zoom: Math.max(App.mappa.getZoom(), 17.5), duration: 600 });
    const zona = catalogo.zonaUpl.get(u) || {};
    popupCivico([lon, lat], { n, via: catalogo.nomi.get(filtri.via), circoscrizione: zona.c, quartiere: zona.q, upl: u });
    return;
  }
  if (!filtriAttivi()) { disegnaCerca([]); return; }
  if (filtri.via && esito.vie.length) { mostraVia(esito.vie[0]); return; }
  const archi = esito.vie.flatMap((v) => v.archi);
  // un territorio da solo si inquadra e basta: colorarne tutte le strade non direbbe nulla
  disegnaCerca(['k', 'ztl', 'evento', 'causa', 'tipo'].some((d) => filtri[d]) ? archi : []);
  if (archi.length) inquadra(archi, 60);
}

/* ---------- filtri ---------- */
function impostaFiltri(modifiche) {
  const prossimi = { ...filtri, ...modifiche };
  if ('via' in modifiche && modifiche.via !== filtri.via && !('civico' in modifiche)) prossimi.civico = null;
  filtri = normalizza(catalogo, prossimi);
  document.querySelectorAll('.maplibregl-popup:not(.suggerimento)').forEach((p) => p.querySelector('.maplibregl-popup-close-button')?.click());
  mostraRicercaInMappa(ridisegnaCerca());
}

function cambiaDalPannello(modifica) {
  $('barra-cerca-testo').value = '';
  impostaFiltri(modifica);
}

function azzeraCerca() {
  filtri = filtriVuoti();
  $('barra-cerca-testo').value = '';
  chiudiMenuCerca();
  if (catalogo) impostaFiltri({});
}

function testoScelto(dim) {
  if (dim === 'civico') return filtri.civico ? filtri.civico.n : '';
  return filtri[dim] ? etichettaValore(catalogo, dim, filtri[dim]) : '';
}

/* Le voci di un menu: [chiave, testo, conteggio, modifica da applicare]. */
function vociCampo(dim) {
  if (dim === 'civico') {
    if (!filtri.via) return [];
    return civiciDi(catalogo, filtri).map((x) => [x, x.n, x.u, { civico: x }]);
  }
  const conta = opzioni(catalogo, filtri, dim);
  return ordina(catalogo, dim, [...conta.keys()]).map((v) => [v, etichettaValore(catalogo, dim, v), conta.get(v), { [dim]: v }]);
}

function creaCampo(dim, nome, vuoto) {
  const box = nuovo('div', undefined, 'campo-cerca');
  const etichetta = nuovo('label', nome);
  etichetta.htmlFor = `cerca-campo-${dim}`;
  const campo = nuovo('input');
  Object.assign(campo, { type: 'text', id: `cerca-campo-${dim}`, placeholder: vuoto, autocomplete: 'off' });
  campo.setAttribute('role', 'combobox');
  campo.setAttribute('aria-expanded', 'false');
  campo.setAttribute('aria-controls', `cerca-lista-${dim}`);
  const togli = nuovo('button', '✕', 'togli-campo');
  togli.type = 'button';
  togli.setAttribute('aria-label', `Togli il filtro «${nome}»`);
  togli.hidden = true;
  const lista = nuovo('div', undefined, 'lista-cerca');
  lista.id = `cerca-lista-${dim}`;
  lista.setAttribute('role', 'listbox');
  lista.hidden = true;
  const riga = nuovo('div', undefined, 'riga-campo');
  riga.append(campo, togli);
  box.append(etichetta, riga, lista);

  let voci = [];
  let indicata = -1;
  const chiudi = () => {
    lista.hidden = true;
    lista.replaceChildren();
    campo.setAttribute('aria-expanded', 'false');
    campo.value = catalogo ? testoScelto(dim) : '';
  };
  const scegli = (n) => {
    if (!voci[n]) return;
    const modifica = voci[n][3];
    campo.blur();
    cambiaDalPannello(modifica);
  };
  const riempi = () => {
    const scritto = campo.value === testoScelto(dim) ? '' : piano(campo.value);
    const tutte = vociCampo(dim).filter(([, testo]) => {
      const parole = piano(testo).split(' ');
      return !scritto || scritto.split(' ').every((c) => parole.some((p) => p.startsWith(c)));
    });
    voci = tutte.slice(0, VOCI_IN_LISTA);
    indicata = -1;
    lista.replaceChildren(...voci.map(([, testo, conta], n) => {
      const riga_ = nuovo('div', undefined, 'voce-cerca');
      riga_.setAttribute('role', 'option');
      riga_.append(nuovo('span', testo), nuovo('span', String(conta), 'conta'));
      riga_.addEventListener('mousedown', (e) => e.preventDefault());
      riga_.addEventListener('click', () => scegli(n));
      return riga_;
    }));
    if (!voci.length) lista.append(nuovo('div', dim === 'civico' && !filtri.via ? 'Scegli prima una via.' : 'Nessuna voce con i filtri attivi.', 'nota-lista'));
    if (tutte.length > voci.length) lista.append(nuovo('div', `Altre ${tutte.length - voci.length}: scrivi per restringere.`, 'nota-lista'));
    lista.hidden = false;
    campo.setAttribute('aria-expanded', 'true');
  };
  const apri = () => conCatalogo(() => { if (document.activeElement === campo) riempi(); });
  campo.addEventListener('focus', () => { campo.select(); apri(); });
  campo.addEventListener('click', () => { if (lista.hidden) apri(); });
  campo.addEventListener('input', apri);
  campo.addEventListener('blur', chiudi);
  campo.addEventListener('keydown', (e) => {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && voci.length) {
      e.preventDefault();
      indicata = (indicata + (e.key === 'ArrowDown' ? 1 : voci.length - (indicata < 0 ? 0 : 1))) % voci.length;
      [...lista.children].forEach((x, k) => x.setAttribute('aria-selected', String(k === indicata)));
      lista.children[indicata].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && !lista.hidden) { e.preventDefault(); scegli(Math.max(indicata, 0)); }
    else if (e.key === 'Escape') { chiudi(); campo.blur(); }
  });
  togli.addEventListener('click', () => cambiaDalPannello({ [dim]: dim === 'civico' ? null : '' }));
  campiCerca.set(dim, { campo, togli, chiudi });
  return box;
}

function creaPannelloCerca() {
  const gruppi = CAMPI_CERCA.flatMap(([titolo_, campi]) => [nuovo('h3', titolo_), ...campi.map((c) => creaCampo(...c))]);
  const ztl = nuovo('label', undefined, 'interruttore');
  const casella = nuovo('input');
  Object.assign(casella, { type: 'checkbox', id: 'cerca-ztl' });
  casella.setAttribute('role', 'switch');
  casella.addEventListener('change', () => conCatalogo(() => cambiaDalPannello({ ztl: casella.checked ? 'si' : '' })));
  ztl.append(casella, nuovo('span', 'Solo strade in ZTL'));
  const conta = nuovo('p', '', 'conta-cerca');
  conta.id = 'cerca-conta';
  conta.setAttribute('role', 'status');
  const reset = nuovo('button', 'Azzera i filtri');
  reset.type = 'button';
  reset.id = 'cerca-azzera';
  reset.addEventListener('click', azzeraCerca);
  const esito = nuovo('div');
  esito.id = 'cerca-esito';
  $('corpo-cerca').replaceChildren(...gruppi, ztl, reset, conta, esito);
}

function rigaEvento(e) {
  const li = nuovo('li');
  const b = nuovo('button');
  b.type = 'button';
  b.append(nuovo('strong', e.nome), nuovo('span', [e.causa, e.calcolato ? 'calcolato' : 'non calcolato'].filter(Boolean).join(' · ')));
  // si guarda soltanto: l'evento aperto nell'editor resta com'è
  b.addEventListener('click', () => { disegnaCerca(e.archi); if (e.archi.length) inquadra(e.archi); });
  li.append(b);
  if (e.calcolato) {
    const apri = nuovo('button', 'Apri i risultati', 'apri-esito');
    apri.type = 'button';
    apri.addEventListener('click', () => {
      disegnaCerca([]);
      $('quale').value = e.id;
      apriRisultato(e.id).catch((x) => messaggio(x.message, true));
    });
    li.append(apri);
  }
  return li;
}

function rigaVia(v) {
  const li = nuovo('li');
  const b = nuovo('button');
  b.type = 'button';
  b.append(nuovo('strong', v.nome), nuovo('span', [v.zone.join(', '), v.archi.length ? '' : 'solo civici ANNCSU'].filter(Boolean).join(' · ')));
  b.addEventListener('click', () => mostraVia(v));
  li.append(b);
  return li;
}

function elencoEsito(titolo_, voci, riga, massimo) {
  if (!voci.length) return [];
  const ul = nuovo('ul', undefined, 'schede-dati');
  ul.append(...voci.slice(0, massimo).map(riga));
  const parti = [nuovo('h2', `${titolo_}: ${numero(voci.length)}`), ul];
  if (voci.length > massimo) parti.push(nuovo('p', `Mostrate le prime ${massimo}: restringi con i filtri.`, 'tenue'));
  return parti;
}

function ridisegnaCerca() {
  const attivi = filtriAttivi();
  campiCerca.forEach(({ campo, togli }, dim) => {
    if (document.activeElement !== campo) campo.value = testoScelto(dim);
    togli.hidden = !(dim === 'civico' ? filtri.civico : filtri[dim]);
    if (dim === 'civico') campo.placeholder = filtri.via ? 'Tutti' : 'Scegli prima una via';
  });
  $('cerca-ztl').checked = Boolean(filtri.ztl);
  $('cerca-ztl').disabled = !filtri.ztl && !opzioni(catalogo, filtri, 'ztl').size;
  $('cerca-azzera').disabled = !attivi;
  $('barra-cerca-azzera').hidden = !attivi && !$('barra-cerca-testo').value;
  $('barra-cerca-conta').textContent = String(attivi);
  $('barra-cerca-conta').hidden = !attivi;
  const esito = trovati(catalogo, filtri);
  $('cerca-conta').textContent = `${numero(esito.vie.length)} vie · ${numero(esito.eventi.length)} eventi`;
  const parti = elencoEsito('Eventi', esito.eventi, rigaEvento, esito.eventi.length);
  // senza filtri l'elenco di tutte le vie della città non serve
  if (attivi) parti.push(...elencoEsito('Vie', esito.vie, rigaVia, VIE_IN_ELENCO));
  else parti.push(nuovo('p', 'Scegli un filtro, o usa la barra sulla mappa, per vedere le vie.', 'tenue'));
  if (attivi && !esito.vie.length && !esito.eventi.length) parti.push(nuovo('p', 'Nessun risultato con questi filtri.', 'tenue'));
  $('cerca-esito').replaceChildren(...parti);
  return esito;
}

/* ---------- barra sulla mappa ---------- */
let suggeriti = [];
let suggeritoIndicato = -1;

function chiudiMenuCerca() {
  suggeriti = [];
  suggeritoIndicato = -1;
  $('barra-cerca-menu').hidden = true;
  $('barra-cerca-menu').replaceChildren();
  $('barra-cerca-testo').setAttribute('aria-expanded', 'false');
  $('barra-cerca-testo').removeAttribute('aria-activedescendant');
}

function scegliSuggerito(s) {
  if (!s) return;
  chiudiMenuCerca();
  $('barra-cerca-testo').blur();
  // scelta fatta: il foglio torna basso e lascia vedere la mappa
  if (stretto.matches) segnaAltezza($('pannello-dx'), 'bassa');
  if (s.tipo === 'ordinanza') { window.open(s.valore, '_blank', 'noopener'); return; }
  $('barra-cerca-testo').value = s.testo;
  const modifica = s.tipo === 'civico' ? { via: s.valore.via, civico: s.valore.civico } : { [s.tipo]: s.valore };
  // sul telefono la barra sta già dentro il foglio «Cerca»
  if (!stretto.matches && !(pannelloAperto('dx') && tabDx === 'cerca')) {
    apriCerca();
    // si inquadra a pannello fermo, con la larghezza definitiva della mappa
    setTimeout(() => { App.mappa.resize(); impostaFiltri(modifica); }, 300);
  } else impostaFiltri(modifica);
}

function riempiMenuCerca() {
  const testo = $('barra-cerca-testo').value;
  chiudiMenuCerca();
  $('barra-cerca-azzera').hidden = !testo && !filtriAttivi();
  if (!catalogo || !testo.trim()) return;
  suggeriti = [...suggerimenti(catalogo, filtri, testo),
    ...cercaOrdinanze(ordinanzeCerca, testo).map((o) => ({ gruppo: 'Ordinanze', tipo: 'ordinanza', valore: o.url,
      testo: o.etichetta, sotto: 'apre il PDF del Comune' }))];
  let gruppo = '';
  const righe = suggeriti.flatMap((s, n) => {
    const li = nuovo('li');
    li.id = `barra-cerca-voce-${n}`;
    li.setAttribute('role', 'option');
    li.append(nuovo('span', s.testo), nuovo('small', s.sotto));
    li.addEventListener('mousedown', (e) => e.preventDefault());
    li.addEventListener('click', () => scegliSuggerito(s));
    if (s.gruppo === gruppo) return [li];
    gruppo = s.gruppo;
    const testa = nuovo('li', gruppo, 'gruppo');
    testa.setAttribute('role', 'presentation');
    return [testa, li];
  });
  if (!righe.length) {
    righe.push(nuovo('li', filtriAttivi() ? 'Niente con i filtri attivi: prova ad azzerarli.'
      : 'Nessun risultato. Per le vie servono almeno 3 lettere.', 'gruppo'));
  }
  $('barra-cerca-menu').replaceChildren(...righe);
  $('barra-cerca-menu').hidden = false;
  $('barra-cerca-testo').setAttribute('aria-expanded', 'true');
}

function indicaSuggerito(passo) {
  if (!suggeriti.length) return;
  suggeritoIndicato = suggeritoIndicato < 0 && passo < 0 ? suggeriti.length - 1
    : (suggeritoIndicato + passo + suggeriti.length) % suggeriti.length;
  $('barra-cerca-menu').querySelectorAll('[role="option"]').forEach((li, k) => li.setAttribute('aria-selected', String(k === suggeritoIndicato)));
  const li = $(`barra-cerca-voce-${suggeritoIndicato}`);
  $('barra-cerca-testo').setAttribute('aria-activedescendant', li.id);
  li.scrollIntoView({ block: 'nearest' });
}

function creaCerca() {
  creaLivelliCerca();
  creaPannelloCerca();
  const barra = $('barra-cerca');
  // schermo largo: dentro il riquadro della mappa, la segue quando i pannelli si aprono e si chiudono;
  // telefono: in cima al foglio «Cerca», la mappa resta libera
  const collocaBarra = () => {
    if (stretto.matches) $('corpo-cerca').before(barra);
    else App.mappa.getContainer().append(barra);
  };
  collocaBarra();
  stretto.addEventListener('change', collocaBarra);
  barra.hidden = false;
  const campo = $('barra-cerca-testo');
  // sul telefono, mentre si scrive il foglio sale per far posto ai suggerimenti
  campo.addEventListener('focus', () => { if (stretto.matches) segnaAltezza($('pannello-dx'), 'massima'); });
  const pronto = () => conCatalogo(() => { if (document.activeElement === campo) riempiMenuCerca(); });
  campo.addEventListener('focus', pronto);
  campo.addEventListener('input', pronto);
  campo.addEventListener('blur', chiudiMenuCerca);
  campo.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); indicaSuggerito(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); indicaSuggerito(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); scegliSuggerito(suggeriti[Math.max(suggeritoIndicato, 0)]); }
    else if (e.key === 'Escape') { chiudiMenuCerca(); campo.blur(); }
  });
  $('barra-cerca-azzera').addEventListener('click', () => { azzeraCerca(); $('barra-cerca-azzera').hidden = true; });
  const apriChiudi = () => {
    if (pannelloAperto('dx') && tabDx === 'cerca') apriLato('dx', false);
    else apriCerca();
  };
  $('barra-cerca-filtri').addEventListener('click', apriChiudi);
  $('btn-tab-cerca').addEventListener('click', apriChiudi);
  // ogni apertura del tab rilegge gli eventi, se sono vecchi
  document.addEventListener('tab-dx', (e) => {
    $('barra-cerca-filtri').setAttribute('aria-expanded', String(e.detail.aperto && e.detail.id === 'cerca'));
    if (e.detail.aperto && e.detail.id === 'cerca') conCatalogo(ridisegnaCerca);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    if (document.querySelector('dialog[open]')) return;
    e.preventDefault();
    campo.focus();
  });
}
