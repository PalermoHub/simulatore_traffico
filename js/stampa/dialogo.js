// Pannello «Stampa» (da studio_geologico): scelta di cosa stampare. Un riquadro trascinabile sulla mappa (con la proporzione del foglio) dice quale area
// finisce nel file; il pannello sceglie formato, uscita, titolo ed elementi e mostra un'anteprima che si aggiorna da sola.
// La mappa sotto il riquadro resta spostabile e ingrandibile: il riquadro resta fermo sullo schermo.
import { t as tr, localeIntl } from './testi.js';
import { FORMATI, SCALE_STAMPA, areaMappaMm, attribuzioniUniche, el, esportaFile, leggiAttribuzioni, limiteLatoGpu, mmInPx, pixelRatioSicuro, stampaFoglio, zoomPerScala } from './motore.js';
import { areaDaAnello, caricaAree, mostraArea, nascondiArea } from './aree.js';
import { areaStrade, contenutiStampa } from './contenuti.js';
import { areaMappaPoster, caratteriPronti, caricaLogo, disegnaPoster, paginaMm, sottotitoloPredefinito, zoomPerPagina } from './poster.js';

const LARGHEZZA_GRANDE = 2000; // px del canvas dell'anteprima ingrandita
const LARGHEZZA_ANTEPRIMA = 640; // px del canvas dell'anteprima (CSS lo adatta al pannello)
const LARGHEZZA_MIN_RIQUADRO = 80;
const MARGINE_INIZIALE = 0.12;
const ZOOM_MASSIMO_AREA = 17.5; // una via cortissima non va ingrandita fino a perdere i dintorni

// Proporzione larghezza/altezza dell'area stampata: la mappa dentro la cornice per il poster, l'area sopra i testi per il foglio
export function aspetto(formato, direzione, uscita, posizione) {
  const a = uscita === 'stampa' ? areaMappaMm(formato, direzione) : areaMappaPoster(formato, direzione, posizione);
  return a.larghezza / a.altezza;
}

// Riquadro { x, y, w, h } in px dello schermo, al centro della vista e con un margine tutt'intorno
// `vista.sinistra` (opzionale) = x da cui la mappa è libera: a sinistra c'è il pannello
// `vista.alto` (opzionale) = y da cui la mappa è libera: sul telefono il pannello è un foglio in alto; `vista.altezza` è il limite in basso
export function riquadroIniziale(vista, proporzione) {
  const sinistra = vista.sinistra ?? 0;
  const alto = vista.alto ?? 0;
  const libera = vista.larghezza - sinistra;
  const liberaA = vista.altezza - alto;
  const maxL = libera * (1 - 2 * MARGINE_INIZIALE);
  const maxA = liberaA * (1 - 2 * MARGINE_INIZIALE);
  const w = Math.min(maxL, maxA * proporzione);
  const h = w / proporzione;
  return { x: sinistra + (libera - w) / 2, y: alto + (liberaA - h) / 2, w, h };
}

// Tiene il riquadro dentro la vista senza cambiarne la dimensione
export function dentroVista(r, vista) {
  return { ...r, x: Math.max(vista.sinistra ?? 0, Math.min(r.x, vista.larghezza - r.w)), y: Math.max(vista.alto ?? 0, Math.min(r.y, vista.altezza - r.h)) };
}

// Nuova proporzione (cambio di formato o orientamento): stesso centro e stessa larghezza, ridotto se non sta nella vista
export function adattaProporzione(r, proporzione, vista) {
  let w = r.w;
  let h = w / proporzione;
  const liberaA = vista.altezza - (vista.alto ?? 0);
  if (h > liberaA) { h = liberaA; w = h * proporzione; }
  const libera = vista.larghezza - (vista.sinistra ?? 0);
  if (w > libera) { w = libera; h = w / proporzione; }
  return dentroVista({ x: r.x + r.w / 2 - w / 2, y: r.y + r.h / 2 - h / 2, w, h }, vista);
}

// Ridimensiona dall'angolo in basso a destra tenendo la proporzione, senza uscire dalla vista né scendere sotto il minimo
export function ridimensiona(r, dx, proporzione, vista) {
  let w = Math.max(LARGHEZZA_MIN_RIQUADRO, Math.min(r.w + dx, vista.larghezza - r.x));
  let h = w / proporzione;
  if (r.y + h > vista.altezza) { h = vista.altezza - r.y; w = h * proporzione; }
  return { ...r, w, h };
}

// Copia del fotogramma della mappa: il canvas WebGL si legge solo durante il render
function fotogramma(map) {
  return new Promise(risolvi => {
    map.once('render', () => {
      const c = map.getCanvas();
      const copia = Object.assign(document.createElement('canvas'), { width: c.width, height: c.height });
      copia.getContext('2d').drawImage(c, 0, 0);
      risolvi(copia);
    });
    map.triggerRepaint();
  });
}

const OPZIONI_ELEMENTI = ['legenda', 'strade', 'scala', 'rosa', 'griglia']; // logo, fonte, attribuzioni e cornice non si tolgono

const CHIAVE_POSIZIONE = 'simulatore-traffico-stampa-legende';
function leggiPosizione() {
  try { return localStorage.getItem(CHIAVE_POSIZIONE) === 'mappa' ? 'mappa' : 'fuori'; } catch { return 'fuori'; }
}

export function creaPannelloStampa(map, radice) {
  const contenitore = map.getContainer();
  const stato = { posizione: leggiPosizione(), areaSel: null, formato: 'A4', direzione: 'landscape', uscita: 'png', dpi: 150, scala: null, titolo: '', sottotitolo: '', elementi: Object.fromEntries(OPZIONI_ELEMENTI.map(k => [k, true])), riquadro: null, occupato: false };
  let logo = null;
  let ultimoFotogramma = null;
  let aperto = false;

  // Area della mappa in cui sta il riquadro: quella non coperta dai pannelli (a sinistra Layer, a destra questo pannello), così riquadro
  // e maniglia non finiscono mai sotto un pannello. Sul telefono il pannello è un foglio basso: la mappa libera sta sopra.
  const vista = () => {
    const b = contenitore.getBoundingClientRect();
    let larghezza = contenitore.clientWidth;
    let altezza = contenitore.clientHeight;
    let sinistra = 0;
    let alto = 0;
    if (aperto) {
      const minimo = 2 * LARGHEZZA_MIN_RIQUADRO;
      if (matchMedia('(max-width:760px)').matches) {
        // il pannello è un foglio dal basso: la mappa libera sta sopra il foglio e a sinistra della barra strumenti
        const p = radice.closest('.pannello').getBoundingClientRect();
        altezza = Math.max(minimo, Math.min(altezza, p.top - b.top - 12));
        const strumenti = document.getElementById('barra-strumenti')?.getBoundingClientRect();
        if (strumenti?.width) larghezza = Math.max(minimo, Math.min(larghezza, strumenti.left - b.left - 12));
      }
      // sul desktop la mappa ha una colonna sua: è libera per intero
    }
    return { larghezza, altezza, sinistra, alto };
  };
  // Con una scala fissa l'area stampata la decide la scala, non il riquadro: il riquadro prende l'estensione reale (stesso centro) e
  // non si ridimensiona più; per stampare di più o di meno si cambia lo zoom della mappa o la scala.
  const adattaAScala = () => {
    riquadro.classList.toggle('a-scala', Boolean(stato.scala));
    if (!stato.scala || !stato.riquadro) return;
    const r = stato.riquadro;
    const area = stato.uscita === 'stampa' ? areaMappaMm(stato.formato, stato.direzione) : areaMappaPoster(stato.formato, stato.direzione, stato.posizione);
    const centro = map.unproject([r.x + r.w / 2, r.y + r.h / 2]);
    const k = 2 ** (map.getZoom() - zoomPerScala(centro.lat, stato.scala)); // pixel dello schermo per pixel del foglio
    const w = mmInPx(area.larghezza) * k;
    const h = mmInPx(area.altezza) * k;
    stato.riquadro = { x: r.x + r.w / 2 - w / 2, y: r.y + r.h / 2 - h / 2, w, h };
    posiziona();
  };
  // Se l'estensione della scala non sta nella parte libera della mappa (o è minuscola), si cambia lo zoom finché ci sta bene (la stampa non cambia)
  const portaInVista = () => {
    if (!stato.scala || !stato.riquadro) return;
    const v = vista();
    const r = stato.riquadro;
    const lib = { w: v.larghezza - (v.sinistra ?? 0), h: v.altezza - (v.alto ?? 0) };
    if (r.w <= lib.w && r.h <= lib.h && (r.w >= lib.w * 0.3 || r.h >= lib.h * 0.3)) return; // sta e si vede bene
    const k = Math.min(lib.w * 0.88 / r.w, lib.h * 0.88 / r.h);
    map.zoomTo(map.getZoom() + Math.log2(k), { duration: 0 });
    stato.riquadro = riquadroIniziale(v, proporzione());
    adattaAScala();
  };
  const proporzione = () => aspetto(stato.formato, stato.direzione, stato.uscita, stato.posizione);

  // — riquadro sulla mappa —
  const maniglia = el('span', { className: 'stampa-maniglia', title: tr('stampa.maniglia') });
  const riquadro = el('div', { id: 'stampa-riquadro', hidden: true }, maniglia);
  document.body.append(riquadro);
  const posiziona = () => {
    const r = stato.riquadro;
    const b = contenitore.getBoundingClientRect();
    Object.assign(riquadro.style, { left: `${b.left + r.x}px`, top: `${b.top + r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
  };
  let trascina = null;
  riquadro.addEventListener('pointerdown', e => {
    if (stato.scala && e.target === maniglia) return; // a scala fissa l'estensione è quella della scala
    automatica = false;
    trascina = { tipo: e.target === maniglia ? 'maniglia' : 'sposta', x: e.clientX, y: e.clientY, partenza: { ...stato.riquadro } };
    riquadro.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  riquadro.addEventListener('pointermove', e => {
    if (!trascina) return;
    const dx = e.clientX - trascina.x;
    const dy = e.clientY - trascina.y;
    stato.riquadro = trascina.tipo === 'maniglia'
      ? ridimensiona(trascina.partenza, dx, proporzione(), vista())
      : dentroVista({ ...trascina.partenza, x: trascina.partenza.x + dx, y: trascina.partenza.y + dy }, vista());
    posiziona();
  });
  const rilascia = () => { if (trascina) { trascina = null; aggiornaAnteprima(); } };
  riquadro.addEventListener('pointerup', rilascia);
  riquadro.addEventListener('pointercancel', rilascia);

  // — anteprima —
  const anteprima = el('canvas', { className: 'stampa-anteprima', role: 'img', ariaLabel: tr('stampa.anteprima.alt') });
  // Centro e zoom con cui il riquadro verrebbe reso: gli stessi dell'esportazione, così la graticola dell'anteprima è quella vera
  const inquadratura = () => {
    const r = stato.riquadro;
    const area = stato.uscita === 'stampa' ? areaMappaMm(stato.formato, stato.direzione) : areaMappaPoster(stato.formato, stato.direzione, stato.posizione);
    return {
      centro: map.unproject([r.x + r.w / 2, r.y + r.h / 2]),
      zoom: zoomPerPagina(map.getZoom(), { larghezza: r.w, altezza: r.h }, { larghezza: mmInPx(area.larghezza), altezza: mmInPx(area.altezza) }),
    };
  };
  const sottotitoloEffettivo = () => stato.sottotitolo;
  // Disegna l'anteprima su `tela` alla larghezza `larghezza` px: la stessa immagine nel pannello (piccola) e ingrandita (finestra)
  function disegnaAnteprimaSu(tela, larghezza) {
    const r = stato.riquadro;
    const k = ultimoFotogramma.width / contenitore.clientWidth;
    const ritaglio = { x: r.x * k, y: r.y * k, w: r.w * k, h: r.h * k };
    if (stato.uscita === 'stampa') {
      tela.width = larghezza;
      tela.height = Math.round(larghezza / proporzione());
      tela.getContext('2d').drawImage(ultimoFotogramma, ritaglio.x, ritaglio.y, ritaglio.w, ritaglio.h, 0, 0, tela.width, tela.height);
      return;
    }
    const pagina = paginaMm(stato.formato, stato.direzione);
    tela.width = larghezza;
    tela.height = Math.round(larghezza * pagina.altezza / pagina.larghezza);
    const data = new Date().toLocaleDateString(localeIntl(), { day: 'numeric', month: 'long', year: 'numeric' });
    const vista = inquadratura();
    const contenuti = contenutiStampa();
    disegnaPoster(tela, {
      pagina, formato: stato.formato, direzione: stato.direzione, posizione: stato.posizione, titolo: stato.titolo || contenuti.titolo,
      sottotitolo: sottotitoloEffettivo() || contenuti.sottotitolo || sottotitoloPredefinito(vista.centro, data),
      legende: contenuti.legende, quando: contenuti.quando, strade: contenuti.strade, segnaposto: contenuti.segnaposto,
      attribuzioni: attribuzioniUniche(leggiAttribuzioni()),
      logo, data, elementi: stato.elementi, mappa: { immagine: ultimoFotogramma, ritaglio }, vista,
    });
  }
  async function aggiornaAnteprima(nuovoFotogramma = true) {
    if (!aperto || !stato.riquadro) return;
    await caratteriPronti();
    if (nuovoFotogramma) ultimoFotogramma = await fotogramma(map);
    if (!aperto || !ultimoFotogramma) return;
    disegnaAnteprimaSu(anteprima, LARGHEZZA_ANTEPRIMA);
    if (finestraGrande.open) disegnaAnteprimaSu(telaGrande, LARGHEZZA_GRANDE);
  }
  // Un clic (o Invio) sull'anteprima la apre grande, a tutto schermo; si chiude con Esc, un clic o la X
  const telaGrande = el('canvas', { className: 'stampa-anteprima-tela', role: 'img', ariaLabel: tr('stampa.anteprima.alt') });
  const chiudiGrande = el('button', { type: 'button', className: 'stampa-anteprima-chiudi', textContent: '×', ariaLabel: tr('comune.chiudi') });
  const finestraGrande = el('dialog', { className: 'stampa-anteprima-grande' }, telaGrande, chiudiGrande);
  const apriGrande = () => { if (!ultimoFotogramma) return; disegnaAnteprimaSu(telaGrande, LARGHEZZA_GRANDE); if (!finestraGrande.open) finestraGrande.showModal(); };
  anteprima.tabIndex = 0;
  anteprima.title = tr('stampa.anteprima.ingrandisci');
  anteprima.addEventListener('click', apriGrande);
  anteprima.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); apriGrande(); } });
  finestraGrande.addEventListener('click', () => finestraGrande.close());
  document.body.append(finestraGrande);
  // durante lo scatto la mappa ha le misure del foglio: il riquadro non va ricalcolato
  const sulMovimento = () => { if (App.catturando) return; adattaAScala(); aggiornaAnteprima(); };
  const sulRidimensionamento = () => { if (aperto && !App.catturando) { stato.riquadro = adattaProporzione(stato.riquadro, proporzione(), vista()); posiziona(); adattaAScala(); aggiornaAnteprima(); } };

  // — controlli —
  const sceltaDa = (id, etichetta, opzioni, valore, suCambio) => {
    const select = el('select', { id }, ...opzioni.map(([v, testo]) => el('option', { value: v, textContent: testo, selected: v === valore })));
    select.addEventListener('change', () => suCambio(select.value));
    return el('label', { className: 'stampa-campo', htmlFor: id }, el('span', { textContent: etichetta }), select);
  };
  const campoTesto = (id, etichetta, suCambio, segnaposto = '') => {
    const input = el('input', { id, type: 'text', maxLength: 90, placeholder: segnaposto });
    input.addEventListener('input', () => suCambio(input.value.trim()));
    return el('label', { className: 'stampa-campo', htmlFor: id }, el('span', { textContent: etichetta }), input);
  };
  const dopoCambioProporzione = () => { stato.riquadro = adattaProporzione(stato.riquadro, proporzione(), vista()); posiziona(); adattaAScala(); portaInVista(); aggiornaVisibilita(); aggiornaRisoluzione(); aggiornaAnteprima(false); };
  const campoSoloPoster = [];
  const elementi = el('fieldset', { className: 'stampa-elementi' }, el('legend', { textContent: tr('stampa.elementi') }),
    ...OPZIONI_ELEMENTI.map(k => {
      const casella = el('input', { type: 'checkbox', checked: true });
      casella.addEventListener('change', () => { stato.elementi[k] = casella.checked; aggiornaAnteprima(false); });
      return el('label', {}, casella, el('span', { textContent: tr(`stampa.el.${k}`) }));
    }),
    el('p', { className: 'stampa-nota', textContent: tr('stampa.el.nota') }));
  const sottotitolo = campoTesto('stampa-sottotitolo', tr('stampa.sottotitolo'), v => { stato.sottotitolo = v; aggiornaAnteprima(false); }, tr('stampa.sottotitolo.segnaposto'));
  const campoPosizione = sceltaDa('stampa-legende', tr('stampa.legende.dove'), [['fuori', tr('stampa.legende.fuori')], ['mappa', tr('stampa.legende.dentro')]], stato.posizione, v => {
    stato.posizione = v;
    try { localStorage.setItem(CHIAVE_POSIZIONE, v); } catch { /* vale per la sessione */ }
    dopoCambioProporzione();
    centraSulleStrade(); // cambia la forma della mappa: se l'inquadratura è automatica va rifatta
    aggiornaAnteprima();
  });
  campoSoloPoster.push(sottotitolo, elementi, campoPosizione);
  const aggiornaVisibilita = () => campoSoloPoster.forEach(n => { n.hidden = stato.uscita === 'stampa'; });
  // Risoluzione di uscita: la dimensione in pixel dell'immagine; il dispositivo ha un limite alla cattura, che qui si dichiara
  const infoRisoluzione = el('p', { className: 'stampa-nota' });
  const aggiornaRisoluzione = () => {
    const ratio = pixelRatioSicuro(stato.dpi / 96, areaMappaPoster(stato.formato, stato.direzione, stato.posizione), limiteLatoGpu(map));
    const pagina = paginaMm(stato.formato, stato.direzione);
    const px = mm => Math.round(mm / 25.4 * ratio * 96).toLocaleString(localeIntl());
    const effettivi = Math.round(ratio * 96);
    infoRisoluzione.textContent = tr('stampa.risoluzione.info', { l: px(pagina.larghezza), a: px(pagina.altezza) }) + (effettivi < stato.dpi - 1 ? ` · ${tr('stampa.risoluzione.limitata', { dpi: effettivi })}` : '');
  };

  const campoRisoluzione = sceltaDa('stampa-risoluzione', tr('html.stampa.risoluzione'), [96, 150, 300].map(d => [String(d), tr('stampa.risoluzione.opzione', { dpi: d, nome: tr(`stampa.risoluzione.${d}`) })]), String(stato.dpi), v => { stato.dpi = +v; aggiornaRisoluzione(); });
  campoSoloPoster.push(campoRisoluzione, infoRisoluzione);
  const statoEsporta = el('p', { className: 'stampa-nota stampa-errore', role: 'status', hidden: true, textContent: tr('stampa.errore') });
  const esporta = el('button', { type: 'button', className: 'stampa-esporta', textContent: tr('stampa.esporta') });
  const centra = el('button', { type: 'button', className: 'stampa-centra', textContent: tr('stampa.centra'), title: tr('stampa.centra.titolo') });
  const adatta = el('button', { type: 'button', className: 'stampa-adatta', textContent: tr('stampa.riquadro.adatta') });

  // — aree amministrative: Comune, circoscrizioni, quartieri, UPL —
  const selectArea = el('select', { id: 'stampa-area' });
  const campoArea = el('label', { className: 'stampa-campo', htmlFor: 'stampa-area', hidden: true }, el('span', { textContent: tr('stampa.area') }), selectArea);
  let gruppiAree = [];
  // in testa all'elenco le strade da stampare: sono la scelta di partenza, i territori vengono dopo
  const STRADE = { 'strade|interdette': false, 'strade|traffico': true };
  const areaDelleStrade = chiave => {
    const bbox = areaStrade(STRADE[chiave]);
    if (!bbox) return null;
    const [o, s, e, n] = bbox;
    return { ...areaDaAnello(chiave, [[o, s], [e, s], [e, n], [o, n]]), senzaContorno: true };
  };
  const vociStrade = () => {
    selectArea.querySelector('optgroup[data-strade]')?.remove();
    if (!areaStrade()) return;
    const scelte = [['strade|interdette', 'stampa.area.interdette']];
    if (App.modo === 'risultato' && App.mostrato) scelte.push(['strade|traffico', 'stampa.area.traffico']);
    const gruppo = el('optgroup', { label: tr('stampa.area.strade') }, ...scelte.map(([v, k]) => el('option', { value: v, textContent: tr(k) })));
    gruppo.dataset.strade = '';
    selectArea.options[0].after(gruppo);
    campoArea.hidden = false;
  };
  let automatica = true; // finché non si sceglie altro o non si sposta il riquadro, la stampa segue le strade
  const centraSulleStrade = () => {
    vociStrade();
    if (!automatica) return;
    const area = areaDelleStrade('strade|interdette');
    selectArea.value = area ? 'strade|interdette' : '';
    stato.areaSel = null;
    if (area) { nascondiArea(map); vaiAllArea(area); }
  };
  selectArea.append(el('option', { value: '', textContent: tr('stampa.area.nessuna') }));
  caricaAree().then(g => {
    gruppiAree = g;
    if (!g.length) return;
    const titoli = { comune: 'comune', circoscrizione: 'circoscrizioni', quartiere: 'quartieri', upl: 'upl' };
    selectArea.append(
      ...g.map(gr => el('optgroup', { label: tr(`stampa.area.${titoli[gr.id]}`) }, ...gr.unita.map(u => el('option', { value: `${gr.id}|${u.nome}`, textContent: gr.id === 'circoscrizione' ? tr('stampa.area.circoscrizione', { n: u.nome }) : u.nome })))));
    campoArea.hidden = false;
  });
  // Porta il riquadro sull'area: senza scala la mappa si ingrandisce fin dove l'area ci sta; con la scala fissa si centra e basta
  const centraSu = punto => {
    const r = stato.riquadro;
    const p = map.project(punto);
    map.panBy([p.x - (r.x + r.w / 2), p.y - (r.y + r.h / 2)], { duration: 0 });
  };
  const vaiAllArea = area => {
    if (stato.scala) { centraSu(area.centro); adattaAScala(); portaInVista(); centraSu(area.centro); return; }
    stato.direzione = area.larghezza >= area.altezza ? 'landscape' : 'portrait';
    radice.querySelector('#stampa-direzione').value = stato.direzione;
    stato.riquadro = riquadroIniziale(vista(), proporzione());
    posiziona();
    map.jumpTo({ center: area.centro });
    const a = map.project([area.bbox[0], area.bbox[1]]);
    const b = map.project([area.bbox[2], area.bbox[3]]);
    const k = Math.min(stato.riquadro.w / Math.abs(b.x - a.x), stato.riquadro.h / Math.abs(a.y - b.y)) * 0.95;
    map.jumpTo({ zoom: Math.min(ZOOM_MASSIMO_AREA, map.getZoom() + Math.log2(k)) });
    centraSu(area.centro);
    aggiornaRisoluzione();
  };
  selectArea.addEventListener('change', () => {
    automatica = selectArea.value === 'strade|interdette';
    const [id, nome] = selectArea.value.split('|');
    if (id === 'strade') {
      const strade = areaDelleStrade(selectArea.value);
      stato.areaSel = null; nascondiArea(map);
      if (strade) vaiAllArea(strade);
      aggiornaAnteprima();
      return;
    }
    const area = gruppiAree.find(g => g.id === id)?.unita.find(u => u.nome === nome) ?? null;
    stato.areaSel = area;
    if (!area) { nascondiArea(map); aggiornaAnteprima(); return; }
    mostraArea(map, area);
    vaiAllArea(area);
    aggiornaAnteprima();
  });

  radice.append( // il titolo è quello del tab, già nella sezione
    anteprima,
    el('p', { className: 'stampa-nota', textContent: tr('stampa.riquadro.nota') }),
    campoTesto('stampa-titolo', tr('html.stampa.titolo'), v => { stato.titolo = v; aggiornaAnteprima(false); }, tr('stampa.poster.titoloDefault')),
    sottotitolo,
    el('div', { className: 'stampa-riga' },
      sceltaDa('stampa-formato', tr('html.stampa.formato'), Object.keys(FORMATI).map(f => [f, f]), stato.formato, v => { stato.formato = v; dopoCambioProporzione(); }),
      sceltaDa('stampa-direzione', tr('html.stampa.orient'), [['landscape', tr('stampa.orizzontale')], ['portrait', tr('stampa.verticale')]], stato.direzione, v => { stato.direzione = v; dopoCambioProporzione(); })),
    el('div', { className: 'stampa-riga' },
      sceltaDa('stampa-uscita', tr('html.stampa.uscita'), ['png', 'jpg', 'pdf', 'stampa'].map(v => [v, tr(`stampa.uscita.${v}`)]), stato.uscita, v => { stato.uscita = v; dopoCambioProporzione(); }),
      sceltaDa('stampa-scala', tr('html.stampa.scala'), [['', tr('stampa.vistaAttuale')], ...SCALE_STAMPA.map(n => [String(n), tr('stampa.opzioneScala', { n: n.toLocaleString(localeIntl()) })])], '', v => { stato.scala = +v || null; if (stato.scala) { adattaAScala(); portaInVista(); } else { riquadro.classList.remove('a-scala'); stato.riquadro = riquadroIniziale(vista(), proporzione()); posiziona(); } if (stato.areaSel) vaiAllArea(stato.areaSel); aggiornaAnteprima(false); })),
    campoArea, campoPosizione,
    campoRisoluzione, infoRisoluzione,
    elementi,
    statoEsporta,
    el('div', { className: 'stampa-azioni' }, adatta, centra, esporta));
  aggiornaVisibilita();
  aggiornaRisoluzione();

  // Centra il riquadro nell'area libera della mappa
  centra.addEventListener('click', () => {
    const r = stato.riquadro;
    const v = vista();
    stato.riquadro = dentroVista({ ...r, x: (v.sinistra ?? 0) + (v.larghezza - (v.sinistra ?? 0) - r.w) / 2, y: (v.alto ?? 0) + (v.altezza - (v.alto ?? 0) - r.h) / 2 }, v);
    posiziona(); aggiornaAnteprima();
  });
  adatta.addEventListener('click', () => { automatica = false; selectArea.value = ''; stato.riquadro = riquadroIniziale(vista(), proporzione()); posiziona(); adattaAScala(); portaInVista(); aggiornaAnteprima(); });

  esporta.addEventListener('click', async () => {
    if (stato.occupato) return;
    stato.occupato = true;
    esporta.disabled = true;
    const etichetta = esporta.textContent;
    esporta.textContent = tr('stampa.occupato');
    try {
      const { centro } = inquadratura();
      const { zoom } = inquadratura();
      const contenuti = contenutiStampa(); // letti prima che la mappa si sposti per lo scatto
      const comuni = { formato: stato.formato, direzione: stato.direzione, posizione: stato.posizione, scala: stato.scala, centro, zoom, titolo: stato.titolo, elementi: stato.elementi, contenuti };
      statoEsporta.hidden = true;
      messaggio(tr('stampa.occupatoLungo'));
      const riuscita = await (stato.uscita === 'stampa' ? stampaFoglio(map, comuni)
        : esportaFile(map, { ...comuni, uscita: stato.uscita, dpi: stato.dpi, titolo: stato.titolo || contenuti.titolo, sottotitolo: sottotitoloEffettivo() || contenuti.sottotitolo }));
      messaggio('');
      statoEsporta.hidden = riuscita !== false; // cattura o scrittura fallite (di solito immagine troppo grande per il dispositivo)
    } finally { stato.occupato = false; esporta.disabled = false; esporta.textContent = etichetta; }
  });

  // Legende e filtri cambiano senza muovere la mappa: l'anteprima si rilegge quando la mappa ha ridisegnato
  let rinvio = null;
  const suDisegno = () => { if (App.catturando) return; clearTimeout(rinvio); rinvio = setTimeout(() => aggiornaAnteprima(), 400); };

  // Il riquadro sulla mappa c'è solo quando il tab Stampa è quello aperto
  const inPrimoPiano = () => pannelloAperto('sx') && tabAttivo() === 'stampa';
  function imposta(apri) {
    if (apri === aperto) return;
    aperto = apri;
    riquadro.hidden = !apri;
    document.body.classList.toggle('stampa-pannello', apri); // su desktop nasconde legende, elenco e scala: non finiscono nel file così
    if (!apri) { nascondiArea(map); map.off('moveend', sulMovimento); map.off('data', suDisegno); window.removeEventListener('resize', sulRidimensionamento); return; }
    stato.riquadro = stato.riquadro ? adattaProporzione(stato.riquadro, proporzione(), vista()) : riquadroIniziale(vista(), proporzione());
    posiziona();
    if (stato.areaSel) mostraArea(map, stato.areaSel);
    map.on('moveend', sulMovimento);
    window.addEventListener('resize', sulRidimensionamento);
    caricaLogo().then(i => { logo = i; aggiornaAnteprima(false); });
    aggiornaAnteprima();
    setTimeout(() => { sulRidimensionamento(); centraSulleStrade(); aggiornaAnteprima(); }, 450); // la mappa si assesta dopo l'apertura del pannello
  }
  document.addEventListener('tab-sx', () => imposta(inPrimoPiano()));
  document.addEventListener('change', e => {
    if (!aperto) return;
    if (e.target.matches?.('#fetta, #quale')) setTimeout(() => { centraSulleStrade(); suDisegno(); }, 700); // l'evento arriva dopo il caricamento
    else if (e.target.matches?.('#livello, #mostra-sensi')) suDisegno();
  });
  document.addEventListener('click', e => { if (aperto && e.target.closest?.('[data-vista], .legenda-mappa button')) suDisegno(); });
  imposta(inPrimoPiano()); // il contenuto si crea quando il tab è già aperto
  return { aperto: () => aperto };
}
