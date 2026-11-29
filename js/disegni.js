'use strict';
/* La modalità «Disegno»: una linea a mano dove la rete non ha strade. Le funzioni pure sono in disegni-dati.js. */
let bozzaDisegno = { linea: [] };
let disegnoInModifica = null;  // id del disegno in modifica
let lineaPrima = null;         // la linea di prima, mentre se ne disegna una; null se non si sta disegnando
/* Le strade trovate sotto una linea. Vale solo se `linea` è quella della bozza (stesso elenco, non una copia):
   così un «Ridisegna» annullato ritrova le sue. Nessuna è spuntata finché non lo fa la persona. */
let proposta = null;           // {linea, voci, scoperto_m, spuntate: Set, stato: 'cerca' | 'fatto' | 'errore', errore}

const propostaAttuale = () => (proposta && proposta.linea === bozzaDisegno.linea && lineaPrima === null ? proposta : null);
const vociSpuntate = () => (propostaAttuale()?.voci || []).filter((v) => propostaAttuale().spuntate.has(chiaveParti(v.archi)));

/* In «Disegno» capacità e velocità servono solo se il disegno entra nel calcolo. */
function mostraCampiRestringimento() {
  $('campi-restringimento').hidden = $('tipo').value !== 'restringimento'
    || (modalita === 'disegno' && !vociSpuntate().length);
}

/* ---------- la linea in corso ---------- */
/* Sorgente e livello suoi: «tratto» è riscritta da molti punti e un disegno messo lì sparirebbe. */
function mostraBozzaDisegno() {
  const sorgente = App.mappa && App.mappa.getSource('disegno-bozza');
  if (!sorgente) return;
  const { linea } = bozzaDisegno;
  const forme = [...(linea.length > 1 ? [{ type: 'LineString', coordinates: linea }] : []),
    ...(lineaPrima !== null ? linea.map((c) => ({ type: 'Point', coordinates: c })) : [])];
  const strade = (propostaAttuale()?.voci || []).flatMap((v) => v.archi.map((a) => ({ type: 'Feature',
    properties: { strada: true, spuntata: propostaAttuale().spuntate.has(chiaveParti(v.archi)) }, geometry: lineaVoce(a) })));
  const visibili = modalita === 'disegno' && App.modo === 'evento'
    ? [...forme.map((geometry) => ({ type: 'Feature', properties: {}, geometry })), ...strade] : [];
  sorgente.setData({ type: 'FeatureCollection', features: visibili });
}

/* La «nota» di ciò che si sta compilando, come comparirà dopo aver aggiunto il disegno. */
function aggancioScelto() {
  const voci = vociSpuntate();
  if (!voci.length) return null;
  const tutte = propostaAttuale().voci.length === voci.length;
  const lungo = (elenco) => elenco.reduce((s, v) => s + v.lunghezza_m, 0);
  // le strade non spuntate lasciano scoperta la loro parte di linea
  const scoperto = propostaAttuale().scoperto_m
    + (tutte ? 0 : lungo(propostaAttuale().voci) - lungo(voci));
  return { scoperto_m: Math.min(Math.round(scoperto), lunghezzaLinea(bozzaDisegno.linea)), voci };
}

function disegnaProposta() {
  const p = propostaAttuale();
  $('aggancio').hidden = !p;
  if (!p) { $('aggancio-voci').replaceChildren(); return; }
  $('aggancio-voci').replaceChildren(...p.voci.map((v) => {
    const l = nuovo('label');
    const c = nuovo('input');
    c.type = 'checkbox';
    const chiave = chiaveParti(v.archi);
    c.checked = p.spuntate.has(chiave);
    c.addEventListener('change', () => {
      if (c.checked) p.spuntate.add(chiave); else p.spuntate.delete(chiave);
      togliSegno($('aggancio'));
      mostraBozzaDisegno();
      mostraCampiRestringimento();
      descriviAggancio();
    });
    l.append(c, `${v.via}, ${numero(v.lunghezza_m)} m`);
    return l;
  }));
  $('aggancio-riprova').hidden = p.stato !== 'errore';
  descriviAggancio();
}

function descriviAggancio() {
  const p = propostaAttuale();
  if (!p) return;
  const scelto = aggancioScelto();
  let testo;
  if (p.stato === 'cerca') testo = 'Cerco le strade sotto la linea…';
  else if (p.stato === 'errore') testo = `Ricerca delle strade non riuscita: ${p.errore}`;
  else if (!p.voci.length) testo = 'Sotto la linea non c’è nessuna strada della rete: il disegno resta fuori dal calcolo.';
  else if (!scelto) testo = 'Nessuna strada spuntata: il disegno resta fuori dal calcolo. Spunta solo quelle che l’evento tocca davvero.';
  else testo = `${notaDisegno({ aggancio: scelto })} Nel traffico vale l’arco intero, nei due sensi.`;
  $('info-aggancio').textContent = testo;
}

/* `salvate`: le strade già confermate di un disegno ripreso; restano anche se la ricerca non riesce. */
async function cercaStrade(salvate = null) {
  const { linea } = bozzaDisegno;
  if (linea.length < 2) return;
  const tenute = salvate?.voci || [];
  const p = { linea, voci: tenute, scoperto_m: salvate?.scoperto_m || 0, spuntate: new Set(tenute.map((v) => chiaveParti(v.archi))), stato: 'cerca' };
  proposta = p;
  disegnaProposta();
  try {
    const trovato = await api('aggancio', 'POST', { linea });
    if (proposta !== p) return;
    const nuove = trovato.voci.map((v) => chiaveParti(v.archi));
    // una strada confermata che la ricerca non ritrova (rete cambiata) resta in elenco, da togliere a mano
    p.voci = [...trovato.voci, ...tenute.filter((v) => !nuove.includes(chiaveParti(v.archi)))];
    p.scoperto_m = trovato.scoperto_m;
    p.stato = 'fatto';
  } catch (e) {
    if (proposta !== p) return;
    Object.assign(p, { stato: 'errore', errore: e.message });
  }
  disegnaProposta();
  mostraBozzaDisegno();
  mostraCampiRestringimento();
}

function descriviDisegno() {
  const { linea } = bozzaDisegno;
  return linea.length > 1 ? `Linea di ${linea.length} punti, ${numero(lunghezzaLinea(linea))} m.` : 'Nessuna linea disegnata.';
}

function aggiornaDisegno() {
  const inCorso = lineaPrima !== null;
  mostraBozzaDisegno();
  $('barra-disegno').hidden = !inCorso;
  $('disegno-annulla-punto').disabled = !bozzaDisegno.linea.length;
  $('info-disegno').textContent = descriviDisegno();
  if (!App.scelta) $('disegna').textContent = bozzaDisegno.linea.length ? 'Ridisegna' : SCELTE.disegna;
  disegnaProposta();
  mostraCampiRestringimento();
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
  fineScelta('Linea disegnata. Spunta le strade da contare nel calcolo, poi completa e aggiungi.');
  aggiornaDisegno();
  cercaStrade();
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
  proposta = null;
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
  if (propostaAttuale()?.stato === 'cerca') problemi.push({ el: $('aggancio'), testo: 'aspetta la ricerca delle strade sotto la linea' });
  if (vociSpuntate().length) problemi.push(...problemiRestringimento());
  return [...problemi, ...problemiPeriodi()];
}

function salvaDisegno() {
  if (!segnala(problemiDisegno())) return;
  const aggancio = aggancioScelto();
  const nuovo_ = { id: disegnoInModifica || idNuovo(), tipo: $('tipo').value, nome: $('nome-disegno').value.trim(),
    linea: bozzaDisegno.linea, periodi: structuredClone(periodi), ...motivoScritto(),
    ...(aggancio ? { aggancio: structuredClone(aggancio) } : {}) };
  if (aggancio && nuovo_.tipo === 'restringimento') {
    if ($('capacita').value) nuovo_.capacita_residua = Number($('capacita').value);
    if ($('velocita').value) nuovo_.velocita = Number($('velocita').value);
  }
  evento.disegni ||= [];  // gli eventi salvati prima non l'hanno
  const k = evento.disegni.findIndex((d) => d.id === nuovo_.id);
  if (k >= 0) evento.disegni.splice(k, 1, nuovo_); else evento.disegni.push(nuovo_);
  if (daSospeso) evento.in_sospeso = evento.in_sospeso.filter((x) => x.id !== daSospeso);
  svuotaEditore();
  modificato();
  messaggio(`Tratto disegnato ${k >= 0 ? 'aggiornato' : 'inserito'}. ${notaDisegno(nuovo_)}`);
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
  $('capacita').value = d.capacita_residua ?? '';
  $('velocita').value = d.velocita ?? '';
  disegnaPeriodi();
  if (!copia) {
    $('titolo-editore').textContent = 'Modifica disegno';
    $('salva-intervento').textContent = 'Aggiorna disegno';
  }
  aggiornaDisegno();
  cercaStrade(structuredClone(d.aggancio || null));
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
    nuovo('div', notaDisegno(d), 'motivo'),
    ...(agganciato(d) && contaPosti(d) ? [nuovo('div', testoPosti(comeVoce(d).posti), 'posti tenue')] : []), ...d.periodi.map((p) => nuovo('div', descriviPeriodo(p), 'tenue')), riga);
  return li;
}

/* ---------- schede in mappa ---------- */
function schedaDisegno(d) {
  const box = nuovo('div', undefined, 'popup');
  box.append(...rigaTitolo(), nuovo('strong', d.nome), nuovo('div', `${numero(lunghezzaLinea(d.linea))} m`), schedaIntervento(comeVoce(d)),
    nuovo('div', notaDisegno(d), 'stato-luogo'));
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
  $('aggancio-riprova').addEventListener('click', () => cercaStrade(aggancioScelto()));
  // preventDefault ferma lo zoom da doppio clic
  App.mappa.on('dblclick', (e) => { if (lineaPrima !== null) { e.preventDefault(); fineDisegno(); } });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || lineaPrima === null) return;
    e.preventDefault();
    fineScelta('Disegno annullato.');
  });
}
