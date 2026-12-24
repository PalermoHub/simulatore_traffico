'use strict';
/* I due pannelli laterali e che cosa mostra la mappa: l'evento in preparazione o un risultato. */
const LATI = ['sx', 'dx'];
const stretto = window.matchMedia('(max-width:760px)');
let daRiaprire = false;  // su schermo stretto: il sinistro si è tolto solo per lasciar cliccare la mappa

const pannelloAperto = (lato) => !document.body.classList.contains(`${lato}-chiuso`);

let tabDx = 'risultati';  // a destra: «risultati» o «cerca»

function segnaTabDx() {
  const aperto = pannelloAperto('dx');
  document.querySelectorAll('#barra-dx [data-tab-dx]').forEach((b) => b.setAttribute('aria-expanded', String(aperto && b.dataset.tabDx === tabDx)));
  document.querySelectorAll('#corpo-dx .sezione-dx').forEach((s) => { s.hidden = s.id !== `dx-${tabDx}`; });
  document.dispatchEvent(new CustomEvent('tab-dx', { detail: { id: tabDx, aperto } }));
}

/* Aprire «Cerca» non cambia ciò che la mappa disegna: non passa da mostraModo. */
function apriCerca() {
  tabDx = 'cerca';
  apriLato('dx', true);
}

function segnaPannello(lato, aperto) {
  document.body.classList.toggle(`${lato}-chiuso`, !aperto);
  if (lato === 'sx') segnaTab(); else segnaTabDx();
}

/* Aprire un pannello da codice vuol dire tornare a Configura o a Risultati; gli altri tab usano apriLato. */
function apriPannello(lato, aperto) {
  if (lato === 'sx' && aperto && App.completa) tabSx('configura');
  if (lato === 'dx' && aperto) tabDx = 'risultati';
  apriLato(lato, aperto);
}

function apriLato(lato, aperto) {
  segnaPannello(lato, aperto);
  if (aperto && stretto.matches) LATI.filter((l) => l !== lato).forEach((l) => segnaPannello(l, false));
}

/* Apre la sezione a fisarmonica che è, o contiene, `el`; le altre si chiudono da sole (attributo name). */
function apriPasso(el) {
  const passo = el.closest('details[name="passi"]');
  if (passo) passo.open = true;
}

/* Dal bottone «Vai…»: il fuoco passa all'intestazione, perché il bottone sparisce con la sua sezione. */
function vaiAlPasso(id) {
  apriPasso($(id));
  const testa = $(id).querySelector('summary');
  testa.focus({ preventScroll: true });
  testa.scrollIntoView({ block: 'start' });
}

function annullaScelta() {
  if (!App.completa) return;
  annullaVia();
  if (App.scelta) { fineScelta(''); mostraTratto(tratto); }
  chiudiVicine();
}

/* modo: «evento» o «risultato». In sola lettura esiste solo il risultato. */
function mostraModo(modo) {
  if (!App.completa) App.modo = 'risultato';
  else App.modo = modo === 'risultato' && App.risultato ? 'risultato' : 'evento';
  coloraRete();
  // tratti dubbi e vie spente servono solo mentre si compone l'evento: nei risultati e in stampa non hanno legenda
  ['candidati', 'tratto-spento', 'disegno-strade', 'disegno-bozza', 'disegno-bozza-punti', 'int-disegno'].forEach((l) => App.mappa.setLayoutProperty(l, 'visibility', App.modo === 'evento' ? 'visible' : 'none'));
  if (App.modo === 'risultato') {
    annullaScelta();
    if (App.risultato) { mostra(); return; }
  } else {
    App.mostrato = null;
    ['esito', 'ingorghi', 'ramo'].forEach((s) => App.mappa.getSource(s).setData(vuota()));
  }
  aggiornaInterventi();
}

/* Su schermo stretto il pannello copre la mappa: mentre si sceglie in mappa si fa da parte. */
function liberaMappa() {
  if (stretto.matches && pannelloAperto('sx')) { daRiaprire = true; segnaPannello('sx', false); }
}

function ripristinaPannello() {
  if (daRiaprire) { daRiaprire = false; apriPannello('sx', true); }
}

function avviaPannelli() {
  new ResizeObserver(ridimensionaMappa).observe($('mappa'));
  ridimensionaMappa();
  $('avanti-interventi').addEventListener('click', () => vaiAlPasso('passo-interventi'));
  $('avanti-completamenti').addEventListener('click', () => vaiAlPasso('passo-completamenti'));
  // chiudendo la sezione di sopra, l'intestazione appena cliccata potrebbe finire fuori vista
  document.querySelectorAll('details[name="passi"] > summary').forEach((s) => s.addEventListener('click', () => {
    requestAnimationFrame(() => s.scrollIntoView({ block: 'nearest' }));
  }));
  avviaBarre();
  $('linguetta-dx').addEventListener('click', () => {
    const apri = !(pannelloAperto('dx') && tabDx === 'risultati');
    apriPannello('dx', apri);
    mostraModo(apri ? 'risultato' : 'evento');
  });
  if (!App.completa) {
    // senza server non si configura: a sinistra restano mappe, stampa e opzioni
    $('linguetta-sx').hidden = true;
    tabSx('basi');
    apriLato('sx', false);
    apriPannello('dx', true);
    return;
  }
  apriPannello('dx', false);
  // sul sito si arriva per consultare: «Analizza strade» resta chiuso finché non lo si apre
  apriPannello('sx', App.calcolo && !stretto.matches);
}
