'use strict';
/* La modalità «Disegno»: una linea a mano dove la rete non ha strade. Le funzioni pure sono in disegni-dati.js. */
let bozzaDisegno = { linea: [] };
let disegnoInModifica = null;  // id del disegno in modifica
let lineaPrima = null;         // la linea di prima, mentre se ne disegna una; null se non si sta disegnando

const NOTA_DISEGNO = 'Disegnato a mano: non entra nel calcolo.';

/* ---------- la linea in corso ---------- */
/* Sorgente e livello suoi: «tratto» è riscritta da molti punti e un disegno messo lì sparirebbe. */
function mostraBozzaDisegno() {
  const sorgente = App.mappa && App.mappa.getSource('disegno-bozza');
  if (!sorgente) return;
  const { linea } = bozzaDisegno;
  const forme = [...(linea.length > 1 ? [{ type: 'LineString', coordinates: linea }] : []),
    ...(lineaPrima !== null ? linea.map((c) => ({ type: 'Point', coordinates: c })) : [])];
  const visibili = modalita === 'disegno' && App.modo === 'evento' ? forme : [];
  sorgente.setData({ type: 'FeatureCollection', features: visibili.map((geometry) => ({ type: 'Feature', properties: {}, geometry })) });
}

function descriviDisegno() {
  const { linea } = bozzaDisegno;
  return linea.length > 1 ? `Linea di ${linea.length} punti, ${numero(lunghezzaLinea(linea))} m. ${NOTA_DISEGNO}`
    : 'Nessuna linea disegnata.';
}

function aggiornaDisegno() {
  const inCorso = lineaPrima !== null;
  mostraBozzaDisegno();
  $('barra-disegno').hidden = !inCorso;
  $('disegno-annulla-punto').disabled = !bozzaDisegno.linea.length;
  $('info-disegno').textContent = descriviDisegno();
  if (!App.scelta) $('disegna').textContent = bozzaDisegno.linea.length ? 'Ridisegna' : SCELTE.disegna;
  aggiornaRiassunti();
}

const metriPerPixel = () => (78271.517 * Math.cos(App.mappa.getCenter().lat * Math.PI / 180)) / 2 ** App.mappa.getZoom();

function iniziaDisegno() {
  if (!preparaScelta('disegna')) return;
  togliSegno($('blocco-scelta'));
  lineaPrima = bozzaDisegno.linea;
  bozzaDisegno = { linea: [] };
  App.scelta = (p) => {
    const linea = aggiungiPunto(bozzaDisegno.linea, [Number(p.lng.toFixed(6)), Number(p.lat.toFixed(6))], metriPerPixel());
    if (linea === bozzaDisegno.linea && linea.length >= PUNTI_MASSIMI) messaggio(`Al massimo ${PUNTI_MASSIMI} punti: premi «Fine disegno».`, true);
    bozzaDisegno = { linea };
    aggiornaDisegno();
  };
  aggiornaDisegno();
  messaggio('Clicca in mappa i punti della linea, poi «Fine disegno» o doppio clic. Esc annulla.');
}

function fineDisegno() {
  if (lineaPrima === null) return;
  if (bozzaDisegno.linea.length < 2) { messaggio('Servono almeno due punti.', true); return; }
  lineaPrima = null;  // la linea nuova è buona: disegnoInterrotto non deve rimettere quella di prima
  fineScelta('Linea disegnata. Controllala, poi completa e aggiungi.');
  aggiornaDisegno();
}

/* Chiamata da fineScelta: un disegno lasciato a metà (Esc, un'altra scelta, i risultati) torna com'era. */
function disegnoInterrotto() {
  if (lineaPrima === null) return;
  bozzaDisegno = { linea: lineaPrima };
  lineaPrima = null;
  aggiornaDisegno();
}

function azzeraDisegno() {
  lineaPrima = null;
  bozzaDisegno = { linea: [] };
  disegnoInModifica = null;
  $('nome-disegno').value = '';
  aggiornaDisegno();
}

/* Una strada scelta o un intervento ripreso: si lascia la modalità «Disegno». */
function lasciaDisegno() {
  if (modalita !== 'disegno') return;
  azzeraDisegno();
  segnaModalita('via');
}

/* Una linea non ancora aggiunta: quella chiusa, quella in corso o quella di prima di un «Ridisegna». */
const disegnoDaPerdere = () => Boolean(bozzaDisegno.linea.length || lineaPrima?.length);

const confermaPerditaDisegno = () => !disegnoDaPerdere()
  || window.confirm('Il disegno non è ancora stato aggiunto: andrà perso. Continuare?');

/* Il passaggio da o verso «Disegno» chiesto dai pulsanti dei modi. false se non si passa. */
function cambioConDisegno(nome) {
  if (nome === 'disegno') {
    if (inModifica) { messaggio('Stai modificando un intervento: per disegnare premi prima «Svuota».', true); return false; }
    if ((tratto || righeElenco.length) && !window.confirm('Passare al disegno? La strada scelta si perde; tipo e date restano.')) return false;
    svuotaElenco();
    impostaTratto(null);
  } else if (modalita === 'disegno') {
    if (disegnoInModifica) { messaggio('Stai modificando un disegno: per scegliere una strada premi prima «Svuota».', true); return false; }
    if (!confermaPerditaDisegno()) return false;
    azzeraDisegno();
  }
  return true;
}

/* Il nome proposto completando una voce dell'ordinanza. */
function proponiNomeDisegno() {
  const voce = (evento.in_sospeso || []).find((x) => x.id === daSospeso);
  if (voce && !$('nome-disegno').value) $('nome-disegno').value = [voce.via, voce.dove].filter(Boolean).join(' · ').slice(0, 80);
}

/* ---------- aggiungere, modificare, togliere ---------- */
function problemiDisegno() {
  const problemi = [];
  if (lineaPrima !== null) problemi.push({ el: $('blocco-scelta'), testo: 'chiudi la linea con «Fine disegno»' });
  else if (bozzaDisegno.linea.length < 2) problemi.push({ el: $('blocco-scelta'), testo: 'disegna una linea di almeno due punti' });
  if (!$('nome-disegno').value.trim()) problemi.push({ el: $('nome-disegno'), testo: 'scrivi il nome del luogo' });
  return [...problemi, ...problemiPeriodi()];
}

function salvaDisegno() {
  if (!segnala(problemiDisegno())) return;
  const nuovo_ = { id: disegnoInModifica || idNuovo(), tipo: $('tipo').value, nome: $('nome-disegno').value.trim(),
    linea: bozzaDisegno.linea, periodi: structuredClone(periodi), ...motivoScritto() };
  evento.disegni ||= [];  // gli eventi salvati prima non l'hanno
  const k = evento.disegni.findIndex((d) => d.id === nuovo_.id);
  if (k >= 0) evento.disegni.splice(k, 1, nuovo_); else evento.disegni.push(nuovo_);
  if (daSospeso) evento.in_sospeso = evento.in_sospeso.filter((x) => x.id !== daSospeso);
  svuotaEditore();
  modificato();
  messaggio(`Tratto disegnato ${k >= 0 ? 'aggiornato' : 'inserito'}. ${NOTA_DISEGNO}`);
}

function modificaDisegno(d, copia) {
  if (!confermaPerditaElenco()) return;
  svuotaEditore();
  mostraModo('evento');
  apriPannello('sx', true);
  chiudiVicine();
  segnaModalita('disegno');
  disegnoInModifica = copia ? null : d.id;
  bozzaDisegno = { linea: structuredClone(d.linea) };
  $('nome-disegno').value = d.nome;
  $('motivo').value = d.motivo || '';
  $('tipo').value = d.tipo;
  periodi = structuredClone(d.periodi);
  disegnaPeriodi();
  if (!copia) {
    $('titolo-editore').textContent = 'Modifica disegno';
    $('salva-intervento').textContent = 'Aggiorna disegno';
  }
  aggiornaDisegno();
  inquadraTutto([], [d.linea]);
  apriPasso($('editore'));
  $('editore').scrollIntoView({ block: 'start' });
}

function eliminaDisegno(id) {
  evento.disegni = evento.disegni.filter((d) => d.id !== id);
  if (disegnoInModifica === id) svuotaEditore();
  modificato();
}

function comandiDisegno(d) {
  const comando = (testo, azione) => {
    const b = bottone(testo, azione);
    b.setAttribute('aria-label', `${testo}: ${TIPI[d.tipo]}, ${d.nome}`);
    return b;
  };
  const riga = nuovo('div', undefined, 'riga comandi-scheda');
  riga.append(comando('Modifica', () => modificaDisegno(d, false)), comando('Duplica', () => modificaDisegno(d, true)));
  return riga;
}

/* La voce di un disegno nell'elenco «Inseriti». */
function rigaDisegno(d) {
  const li = nuovo('li');
  const riga = comandiDisegno(d);
  riga.append(bottone('Elimina', () => eliminaDisegno(d.id)));
  const perche = motivoDi(d, evento.causa);
  li.append(nuovo('strong', TIPI[d.tipo]), ...(perche ? [nuovo('div', `Motivo: ${perche}`)] : []),
    nuovo('div', `${d.nome}, ${numero(lunghezzaLinea(d.linea))} m`),
    nuovo('div', NOTA_DISEGNO, 'motivo'), ...d.periodi.map((p) => nuovo('div', descriviPeriodo(p), 'tenue')), riga);
  return li;
}

/* ---------- schede in mappa ---------- */
function schedaDisegno(d) {
  const box = nuovo('div', undefined, 'popup');
  box.append(nuovo('strong', d.nome), nuovo('div', `${numero(lunghezzaLinea(d.linea))} m`), schedaIntervento(comeVoce(d)),
    nuovo('div', NOTA_DISEGNO, 'stato-luogo'));
  return box;
}

function popupDisegno(lngLat, d) {
  chiudiSuggerimento();
  const box = schedaDisegno(d);
  const finestra = new maplibregl.Popup({ maxWidth: '300px' });
  if (App.completa && App.modo === 'evento') {
    const riga = comandiDisegno(d);
    riga.addEventListener('click', () => finestra.remove());
    box.append(riga);
  }
  finestra.setLngLat(lngLat).setDOMContent(box).addTo(App.mappa);
}

function avviaDisegni() {
  $('disegna').addEventListener('click', () => {
    iniziaDisegno();
    aggiornaDisegno();
  });
  $('disegno-fine').addEventListener('click', fineDisegno);
  $('disegno-annulla').addEventListener('click', () => { fineScelta('Disegno annullato.'); });
  $('disegno-annulla-punto').addEventListener('click', () => {
    bozzaDisegno = { linea: bozzaDisegno.linea.slice(0, -1) };
    aggiornaDisegno();
  });
  $('nome-disegno').addEventListener('input', aggiornaRiassunti);
  // preventDefault ferma lo zoom da doppio clic
  App.mappa.on('dblclick', (e) => { if (lineaPrima !== null) { e.preventDefault(); fineDisegno(); } });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || lineaPrima === null) return;
    e.preventDefault();
    fineScelta('Disegno annullato.');
  });
}
