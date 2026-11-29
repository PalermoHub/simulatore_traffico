'use strict';
/* Tema chiaro o scuro: pagina e mappa. Si carica in <head>, così la pagina nasce già del colore giusto.
   Si parte dal chiaro, anche se il dispositivo è in scuro; lo scuro si sceglie col pulsante. */
const CHIAVE_TEMA = 'simulatore-traffico-tema';

function temaSalvato() {
  try {
    const t = localStorage.getItem(CHIAVE_TEMA);
    return t === 'dark' ? t : 'light';
  } catch (e) { return 'light'; }  // memoria non disponibile
}

let tema = temaSalvato();
let temaMappa = tema;  // lo stile di CARTO disegnato in mappa: resta indietro finché il nuovo non è arrivato
let coloriMappa = tema;  // la tavolozza con cui sono disegnati i livelli dell'app
let cambiandoMappa = false;
document.documentElement.dataset.theme = tema;

const temaScuro = () => tema === 'dark';
const stileBase = (t) => `https://basemaps.cartocdn.com/gl/${t === 'dark' ? 'dark-matter' : 'positron'}-gl-style/style.json`;

/* Le sorgenti aggiunte dall'app: con i loro livelli passano nel nuovo stile di sfondo. */
const SORGENTI_APP = ['selezione', 'territori', 'rete', 'rete-nomi', 'civici', 'esito', 'tratto', 'candidati', 'ingorghi', 'ramo', 'guide-civici', 'interventi', 'cerca'];

/* Dati, filtri, visibilità e ordine dei livelli restano com'erano, e i listener non si agganciano due volte. */
function trasportaLivelli(prima, dopo) {
  // le raster di base e l'area di stampa esistono solo se usate: una sorgente mancante farebbe fallire lo stile
  const mie = Object.keys(prima.sources).filter((s) => SORGENTI_APP.includes(s) || s.startsWith('base-') || s === 'stampa-area');
  return {
    ...dopo,
    sources: { ...dopo.sources, ...Object.fromEntries(mie.map((s) => [s, prima.sources[s]])) },
    layers: [...dopo.layers, ...prima.layers.filter((l) => mie.includes(l.source))],
  };
}

/* Cambia solo i colori: non ridisegna i pannelli e non annulla una scelta in corso. */
function ricoloraMappa(t) {
  const m = App.mappa;
  coloriMappa = t;
  Object.assign(COL, TAVOLOZZE[t]);
  [['aree', 'fill-color', COL.area], ['confini', 'line-color', COL.area],
    ['ingorghi', 'line-color', COL.piuForte], ['tratto', 'line-color', COL.tratto], ['ramo', 'line-color', COL.tratto],
    ['candidati', 'line-color', COL.tratto], ['guide-civici', 'line-color', COL.tratto],
    ['guide-civici-punti', 'circle-color', COL.tratto], ['tratto-spento', 'line-color', COL.spento],
    ['disegno-strade', 'line-color', COL.tratto], ['disegno-bozza', 'line-color', COL.tratto], ['disegno-bozza-punti', 'circle-stroke-color', COL.tratto],
  ].forEach(([livello, proprieta, colore]) => m.setPaintProperty(livello, proprieta, colore));
  coloraRete();
  coloraCivici();
  if (App.modo === 'risultato' && App.risultato) {
    const soglia = App.mostrato ? App.mostrato.soglia : 20;
    m.setPaintProperty('esito', 'line-color', stileArchi(soglia).colore);
    legenda(soglia, $('fetta').value === '');
  }
}

async function allineaMappa() {
  if (cambiandoMappa || !App.mappa || !App.mappa.getLayer('aree')) return;
  const voluto = stileVoluto();
  if (temaMappa === voluto) {
    disegnaBase();
    if (coloriMappa !== tema) ricoloraMappa(tema);
    return;
  }
  cambiandoMappa = true;
  let fallito = false;
  try {
    // scaricato prima di toccare la mappa: se la rete manca, quella di prima resta intera
    const stile = await carica(stileBase(voluto));
    const m = App.mappa;
    chiudiSuggerimento();
    App.stileInArrivo = true;  // per un istante i livelli non ci sono: clic e tooltip aspettano
    await new Promise((ok) => {
      m.once('style.load', ok);
      m.setStyle(stile, { diff: false, transformStyle: trasportaLivelli });
    });
    temaMappa = voluto;
    // le immagini non passano con lo stile, e il contorno delle frecce cambia col tema
    if (m.hasImage('freccia-senso')) m.removeImage('freccia-senso');
    m.addImage('freccia-senso', disegnoFreccia(voluto === 'dark'), { pixelRatio: 2 });
  } catch (e) {
    // se intanto la scelta è cambiata si prova quella nuova; altrimenti si torna alla base di prima
    if (stileVoluto() === voluto) {
      fallito = true;
      baseCorrente = baseRiuscita;
      salvaBase();
      segnaBasi();
      messaggio(`Mappa di sfondo non cambiata: ${e.message}. Controlla la rete o scegli un’altra base.`, true);
    }
  } finally {
    cambiandoMappa = false;
    App.stileInArrivo = false;
  }
  if (fallito) return;
  coloriMappa = null;  // lo stile nuovo va ricolorato anche se il tema è lo stesso
  await allineaMappa();  // tema e base possono essere cambiati mentre si scaricava
}

const ICONE_TEMA = {
  // luna: porta allo scuro; sole: porta al chiaro
  light: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z',
  dark: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM11 1h2v4h-2zM11 19h2v4h-2zM1 11h4v2H1zM19 11h4v2h-4zM3.5 4.9 4.9 3.5l2.8 2.8-1.4 1.4zM16.3 17.7l1.4-1.4 2.8 2.8-1.4 1.4zM3.5 19.1l2.8-2.8 1.4 1.4-2.8 2.8zM16.3 6.3l2.8-2.8 1.4 1.4-2.8 2.8z',
};

function disegnaBottoneTema() {
  const b = $('cambia-tema');
  if (!b) return;
  const testo = temaScuro() ? 'Passa al tema chiaro' : 'Passa al tema scuro';
  b.title = testo;
  b.setAttribute('aria-label', testo);
  b.querySelector('path').setAttribute('d', ICONE_TEMA[tema]);
}

function impostaTema(t) {
  tema = t;
  document.documentElement.dataset.theme = t;
  disegnaBottoneTema();
  seguiTemaBase(t);
  allineaMappa();
}

/* Il tasto lo crea la barra strumenti; si collega quando i livelli della mappa esistono già. */
function avviaTema() {
  $('cambia-tema').addEventListener('click', () => {
    const scelto = temaScuro() ? 'light' : 'dark';
    try { localStorage.setItem(CHIAVE_TEMA, scelto); } catch (e) { /* memoria non disponibile */ }
    impostaTema(scelto);
  });
  disegnaBottoneTema();
}
