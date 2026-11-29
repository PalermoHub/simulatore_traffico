'use strict';
/* Le due barre a icone. A sinistra un tab per sezione (una sola aperta); a destra il solo «Risultati». */
let tabCorrente = 'configura';
const tabAttivo = () => tabCorrente;

/* Aggiorna quale sezione si vede e quale tab risulta aperto. */
function segnaTab() {
  document.querySelectorAll('#barra-sx [data-tab]').forEach((b) => {
    b.setAttribute('aria-expanded', String(pannelloAperto('sx') && b.dataset.tab === tabCorrente));
  });
  document.querySelectorAll('#pannello-sx .sezione-tab').forEach((s) => { s.hidden = s.id !== `tab-${tabCorrente}`; });
  // unico avviso di cambio: ci passano sia i clic sui tab sia le aperture da codice
  document.dispatchEvent(new CustomEvent('tab-sx', { detail: { id: tabCorrente, aperto: pannelloAperto('sx') } }));
}

/* Sceglie la sezione di sinistra, senza aprire né chiudere il pannello. */
function tabSx(id) {
  // una scelta in mappa appartiene a Configura: lasciandolo si annulla
  if (tabCorrente === 'configura' && id !== 'configura') annullaScelta();
  tabCorrente = id;
  segnaTab();
}

let stampaChiesta = false;

/* Il codice della stampa si scarica solo quando serve. */
function caricaStampa() {
  if (stampaChiesta || !pannelloAperto('sx') || tabCorrente !== 'stampa' || !App.mappa) return;
  stampaChiesta = true;
  $('corpo-stampa').replaceChildren(nuovo('p', 'Preparo la stampa…', 'tenue'));
  import('./stampa/dialogo.js').then((m) => {
    $('corpo-stampa').replaceChildren();
    m.creaPannelloStampa(App.mappa, $('corpo-stampa'));
  }).catch((e) => {
    stampaChiesta = false;
    $('corpo-stampa').replaceChildren(nuovo('p', `Stampa non caricata: ${e.message}. Chiudi e riapri il tab.`, 'avviso'));
  });
}

let decifraChiesta = false;

/* Come la stampa: il modulo si scarica alla prima apertura del tab. */
function caricaDecifra() {
  if (decifraChiesta || !pannelloAperto('sx') || tabCorrente !== 'decifra') return;
  decifraChiesta = true;
  import('./decifra.js').then((m) => m.creaPannelloDecifra($('corpo-decifra'))).catch((e) => {
    decifraChiesta = false;
    $('corpo-decifra').replaceChildren(nuovo('p', `«Decifra la PA» non caricata: ${e.message}. Chiudi e riapri il tab.`, 'avviso'));
  });
}

function avviaBarre() {
  document.addEventListener('tab-sx', caricaStampa);
  document.addEventListener('tab-sx', caricaDecifra);
  document.querySelectorAll('#barra-sx [data-tab]').forEach((b) => b.addEventListener('click', () => {
    daRiaprire = false;
    const chiudi = pannelloAperto('sx') && tabCorrente === b.dataset.tab;
    if (chiudi) {
      if (tabCorrente === 'configura') annullaScelta();
      apriLato('sx', false);
    } else {
      tabSx(b.dataset.tab);
      apriLato('sx', true);
    }
  }));
}
