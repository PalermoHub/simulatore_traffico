/* Elenco delle vie scelte: in testa le funzioni pure, poi lo stato e il riquadro in «a. Dove».
   Una riga è {voce, accesa, copiata?}; `copiata` segna il tratto portato da «Duplica». `voce` ha la forma di `tratto`: {via, lunghezza_m, archi, posti, pezzi?, ...}.
   Usa chiaveParti, intervalliVoce, siSovrappongono (parti.js) e unisciPosti (posti.js), globali. */

/* Il tratto copiato con «Duplica» non si spegne da sé: finché è acceso, va ricordato a ogni altra scelta.
   `scelta` è la posizione della riga appena scelta: se è la copia stessa non c'è niente da ricordare. */
function avvisoCopia(righe, scelta) {
  const copia = righe.find((r, i) => i !== scelta && r.copiata && r.accesa);
  return copia && !righe[scelta].copiata
    ? `In elenco c’è ancora il tratto copiato con «Duplica» («${copia.voce.via}»): spegnilo o toglilo se non va aggiunto di nuovo.`
    : null;
}

const uniti = (...avvisi) => avvisi.filter(Boolean).join(' ') || null;

/* La stessa scelta non entra due volte: la riga che c'è si riaccende. Una sovrapposizione si segnala e basta. */
function conRiga(righe, voce) {
  const chiave = chiaveParti(voce.archi);
  const uguale = righe.findIndex((r) => chiaveParti(r.voce.archi) === chiave);
  if (uguale >= 0) {
    const riaccese = righe.map((r, i) => (i === uguale ? { ...r, accesa: true } : r));
    return { righe: riaccese, avviso: uniti(`«${voce.via}» è già in elenco.`, avvisoCopia(riaccese, uguale)) };
  }
  const altra = righe.find((r) => r.voce.archi.some((x) => voce.archi.some((y) => x.arco_id === y.arco_id
    && siSovrappongono(intervalliVoce(x), intervalliVoce(y)))));
  const estese = [...righe, { voce, accesa: true }];
  const sovrapposta = altra ? `«${voce.via}» si sovrappone a «${altra.voce.via}»: controlla di non chiudere due volte lo stesso pezzo.` : null;
  return { righe: estese, avviso: uniti(sovrapposta, avvisoCopia(estese, righe.length)) };
}

/* La bozza fatta dalle righe accese. Con una sola è la sua voce, non una copia. */
function bozzaDaRighe(righe) {
  const accese = righe.filter((r) => r.accesa);
  if (!accese.length) return null;
  if (accese.length === 1) return accese[0].voce;
  const pezzi = accese.flatMap((r) => r.voce.pezzi || [r.voce]);
  return { via: `${accese.length} vie`, elenco: accese.length, pezzi,
    lunghezza_m: pezzi.reduce((s, p) => s + p.lunghezza_m, 0),
    // null se a un pezzo mancano i posti: resta «non calcolati»
    posti: unisciPosti(pezzi.map((p) => p.posti)),
    archi: pezzi.flatMap((p) => p.archi) };
}

/* Quanti interventi nascono dalle righe accese: uno per pezzo. */
function pezziAccesi(righe) {
  return righe.filter((r) => r.accesa).reduce((s, r) => s + (r.voce.pezzi?.length || 1), 0);
}

function soloSpente(righe) {
  return righe.filter((r) => !r.accesa);
}

/* ---------- il riquadro ---------- */
let righeElenco = [];

/* In «Modifica» e nel completamento di un'ordinanza l'elenco non c'è: una scelta sostituisce la precedente. */
const elencoAttivo = () => !inModifica && !daSospeso;

/* La strada di ogni scelta nuova. Torna l'avviso da mostrare, o null. La voce entra com'è, non una copia. */
function scegliInElenco(voce) {
  lasciaDisegno();
  if (!elencoAttivo()) {
    // in «Completa» i pezzi presi dai tratteggi restano accanto alla nuova scelta
    impostaTratto(daSospeso ? componiScelta(voce, accesiDi(tratto), ipotesi.origine?.via || voce.via) : voce);
    return null;
  }
  const { righe, avviso } = conRiga(righeElenco, voce);
  righeElenco = righe;
  aggiornaElenco();
  return avviso;
}

/* La bozza si rifà dalle righe accese; il riquadro lo ridisegna impostaTratto. */
function aggiornaElenco() {
  impostaTratto(bozzaDaRighe(righeElenco));
  regolaVicineSpente();
}

/* Con tutte le righe spente «Strade vicine» vale solo intorno a un tratto già nell'evento:
   altrimenti il pannello proporrebbe di aggiungere una via spenta. */
function regolaVicineSpente() {
  if (!tratto && righeElenco.length) $('apri-vicine').disabled = !(principale && giaNellEvento(principale));
}

/* Non tocca la bozza: ci pensa chi chiama. */
function svuotaElenco() {
  righeElenco = [];
  disegnaVieScelte();
}

/* Cambiando modalità o civici si annulla la scelta a metà, non l'elenco. */
function annullaSceltaBozza() {
  if (elencoAttivo()) mostraTratto(tratto);
  else impostaTratto(null);
}

function confermaPerditaElenco() {
  if (!confermaPerditaDisegno()) return false;
  return righeElenco.length < 2
    || window.confirm('L’elenco delle vie scelte non è ancora stato aggiunto: andrà perso. Continuare?');
}

/* Un comando del riquadro che cambia le righe: prima si ferma ogni scelta in corso. */
function cambiaElenco(righe) {
  annullaVia();
  fineScelta('');
  chiudiVicine();
  righeElenco = righe;
  aggiornaElenco();
}

/* `comando` e `n` servono a ridare il fuoco allo stesso comando dopo il ridisegno. */
function comandoElenco(el, comando, n) {
  el.dataset.comando = comando;
  el.dataset.riga = n;
  return el;
}

function rigaElenco({ voce, accesa }, n) {
  const li = nuovo('li');
  // due parti della stessa via si distinguono, anche per chi ascolta, da civici e lunghezza
  const quale = [voce.via, voce.civici, `${numero(voce.lunghezza_m)} m`].filter(Boolean).join(', ');
  if (!accesa) li.className = 'spenta';
  const etichetta = nuovo('label', undefined, 'interruttore');
  const c = comandoElenco(nuovo('input'), 'accendi', n);
  c.type = 'checkbox';
  c.setAttribute('role', 'switch');
  c.setAttribute('aria-label', `Includi ${quale}`);
  c.checked = accesa;
  c.addEventListener('change', () => cambiaElenco(righeElenco.map((r, i) => (i === n ? { ...r, accesa: c.checked } : r))));
  etichetta.append(c);
  const testo = [voce.via, voce.civici].filter(Boolean).join(', ') + (voce.pezzi ? ` (${voce.pezzi.length} pezzi)` : '');
  const nome = comandoElenco(bottone(testo, () => inquadra(voce.archi.map((a) => App.perArco.get(a.arco_id)))), 'inquadra', n);
  nome.className = 'nome-via';
  const togli = comandoElenco(bottone('✕', () => cambiaElenco(righeElenco.filter((r, i) => i !== n))), 'togli', n);
  togli.className = 'togli-via';
  togli.setAttribute('aria-label', `Togli ${quale}`);
  li.append(etichetta, nome, nuovo('span', `${numero(voce.lunghezza_m)} m`, 'metri'), togli);
  return li;
}

/* Il comando usato è stato ridisegnato. Se non c'è più, si va su quello della riga vicina,
   e a elenco vuoto sul primo comando della modalità. */
function fuocoElenco(comando, n) {
  const uguali = $('elenco-vie').querySelectorAll(`[data-comando="${comando}"]`);
  const ingresso = modalita === 'via' || modalita === 'civici' ? $('cerca-via')
    : document.querySelector('#modalita [aria-pressed="true"]');
  (uguali[Math.min(n, uguali.length - 1)] || ingresso).focus();
}

/* Si può chiamare quante volte si vuole: non tocca la bozza. */
function disegnaVieScelte() {
  const box = $('elenco-vie');
  const usato = box.contains(document.activeElement) ? { ...document.activeElement.dataset } : null;
  box.hidden = !righeElenco.length || !elencoAttivo();
  if (box.hidden) {
    box.replaceChildren();
  } else {
    const accese = righeElenco.filter((r) => r.accesa);
    const metri = accese.reduce((s, r) => s + r.voce.lunghezza_m, 0);
    const lista = nuovo('ul', undefined, 'elenco');
    lista.append(...righeElenco.map(rigaElenco));
    const svuota = comandoElenco(bottone('Svuota elenco', () => cambiaElenco([])), 'svuota', 0);
    box.replaceChildren(nuovo('p', `Vie scelte: ${accese.length} di ${righeElenco.length} · ${numero(metri)} m`, 'testa-elenco'),
      lista, svuota);
  }
  if (usato?.comando) fuocoElenco(usato.comando, Number(usato.riga));
}

if (typeof module !== 'undefined') module.exports = { conRiga, bozzaDaRighe, pezziAccesi, soloSpente };
