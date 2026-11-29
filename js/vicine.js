'use strict';
/* Pannello «Strade vicine»: chiusure e divieti di sosta da un elenco. La casella è l'intervento:
   spuntata lo inserisce, tolta la spunta lo elimina, rimessa lo ripristina com'era. */
const CASELLE = { chiusura_transito: 'Chiusura', divieto_sosta_rimozione: 'Divieto di sosta' };

let principale = null;   // tratto dell'evento intorno a cui si cerca
let righeVicine = [];    // righe mostrate; la prima è il tratto principale
let orarioComune = { inizio: '', fine: '' };
let richiestaVicine = 0;
/* Gli interventi tolti con la casella: chiave «tipo~tratto» → {iv, posto}. */
const tolti = new Map();
let uscite = 0;  // conta le rimozioni: si ripristina disfacendole dall'ultima
/* La selezione in mappa (Ctrl+clic): chiavi delle righe scelte. Di per sé non cambia l'evento. */
const selezione = new Set();
/* Che cosa prende il Ctrl+clic, con gli stessi nomi di «Cosa chiudi?». */
const PRENDE = {
  via: 'Un clic su una strada prende la via intera.',
  tratto: 'Due clic, A e B: la parte di via fra i due punti, fino agli incroci.',
  punto: 'Un clic prende il pezzo in elenco o, fuori elenco, il segmento cliccato.',
  civici: 'Due clic su due numeri civici della stessa via: solo la parte fra i due.',
};
let clicPrende = 'punto';
let primoCapo = null;      // «Tratto» e «Civici»: il primo dei due clic, in attesa del secondo
let segnoCapo = null;
let richiestaSelezione = 0;
let toccoSeleziona = false;  // «Scegli in mappa»: sul telefono non c'è Ctrl

/* Le frazioni fanno parte della chiave: due parti diverse dello stesso arco sono due tratti. */
const chiaveRiga = (v) => chiaveParti(v.archi);

/* `aperti`: i tipi di cui si stanno mostrando i campi dell'orario. */
const nuovaRiga = (voce) => ({ voce, aperti: {} });

const chiaveTolto = (voce, tipo) => `${tipo}~${chiaveRiga(voce)}`;

/* Gli interventi di quel tipo fatti proprio sul tratto della riga: solo questi la casella può togliere. */
const propri = (voce, tipo) => evento.interventi.filter((iv) => iv.tipo === tipo
  && chiaveRiga({ archi: iv.tratto }) === chiaveRiga(voce));

const partiSu = (iv, a) => iv.tratto.filter((b) => b.arco_id === a.arco_id).flatMap(intervalliVoce);

/* Gli interventi di quel tipo che hanno un pezzo in comune con la riga. */
const toccanti = (voce, tipo) => evento.interventi.filter((iv) => iv.tipo === tipo
  && voce.archi.some((a) => siSovrappongono(intervalliVoce(a), partiSu(iv, a))));

/* Gli interventi di quel tipo che toccano la riga, se insieme ne coprono tutte le parti; altrimenti nessuno. */
function copertura(voce, tipo) {
  const toccano = toccanti(voce, tipo);
  return voce.archi.every((a) => copre(unisciIntervalli(toccano.flatMap((iv) => partiSu(iv, a))), intervalliVoce(a)))
    ? toccano : [];
}

/* Righe da non perdere cambiando distanza: hanno un intervento proprio, o uno tolto che si può ripristinare. */
const daTenere = (r) => Object.keys(CASELLE).some((t) => propri(r.voce, t).length || tolti.has(chiaveTolto(r.voce, t)));

function erroreVicine(testo) {
  $('vicine-errore').textContent = testo || '';
}

function evidenziaVicina(voce) {
  App.mappa.getSource('ramo').setData(voce
    ? { type: 'FeatureCollection', features: voce.archi.map(lineaVoce).filter((g) => g.coordinates.length > 1)
      .map((geometry) => ({ type: 'Feature', properties: {}, geometry })) }
    : vuota());
}

const orarioValido = (q) => Boolean(q.inizio && q.fine && q.fine > q.inizio);

/* Sotto una casella spuntata: l'orario di quell'intervento, che si cambia sul posto. Periodi ripetuti o più
   periodi non stanno in due campi: si va in «Modifica». */
function disegnaOrario(box, r, tipo, iv, via) {
  const nome = `${CASELLE[tipo]}, ${via}`;
  const comando = (testo, azione) => {
    const b = bottone(testo, azione);
    b.setAttribute('aria-label', `${testo}: ${nome}`);
    return b;
  };
  // in modifica comanda il modulo: «Aggiorna intervento» riscriverebbe l'orario cambiato qui
  if (inModifica === iv.id) {
    box.replaceChildren(nuovo('div', `${CASELLE[tipo]}: è in modifica nel modulo a sinistra, cambia l’orario lì.`, 'tenue'));
    return;
  }
  if (iv.periodi.length !== 1 || iv.periodi[0].tipo !== 'continuo') {
    box.replaceChildren(comando('Modifica', () => modifica(iv, false)));
    return;
  }
  const ridisegna = () => disegnaOrario(box, r, tipo, iv, via);
  if (!r.aperti[tipo]) {
    box.replaceChildren(comando('cambia orario', () => {
      r.aperti[tipo] = true;
      ridisegna();
      box.querySelector('input').focus();
    }));
    return;
  }
  const q = { inizio: iv.periodi[0].inizio, fine: iv.periodi[0].fine };
  // mentre si scrive l'anno passa per 0002, 0020, 0202: valgono solo gli anni interi
  const buono = () => orarioValido(q) && q.inizio >= '2000' && q.fine >= '2000';
  // il pannello non si ridisegna: i campi che si stanno scrivendo resterebbero a metà
  const applica = () => {
    if (!buono()) return;
    iv.periodi = [{ tipo: 'continuo', ...q }];
    modificato({ senzaVicine: true });
  };
  const riga = nuovo('div', undefined, 'riga');
  riga.append(campo(`${CASELLE[tipo]}: inizio`, 'datetime-local', q.inizio, (v) => { q.inizio = v; applica(); }),
    campo(`${CASELLE[tipo]}: fine`, 'datetime-local', q.fine, (v) => { q.fine = v; applica(); }));
  riga.addEventListener('change', () => {
    erroreVicine(buono() ? '' : `${nome}: orario non valido, l’intervento tiene l’ultimo valido.`);
  });
  box.replaceChildren(riga, comando('chiudi orario', () => { r.aperti[tipo] = false; erroreVicine(); ridisegna(); }));
}

/* La casella di un tipo su un tratto, la stessa nel pannello e nel popup della mappa. `cambia(accesa, iv, casella)`
   riceve l'intervento proprio da togliere. `nota` sta sotto le caselle (o è null); `solo` è l'intervento proprio, se è uno. */
function casellaTratto(voce, tipo, { nome, descrizione, cambia, modifica: apri }) {
  const mie = propri(voce, tipo);
  const altre = mie.length ? [] : copertura(voce, tipo);
  // con più interventi la casella non saprebbe quale togliere
  const bloccata = mie.length > 1 || altre.length > 0;
  const breve = CASELLE[tipo] || TIPI[tipo];
  const l = nuovo('label');
  const c = nuovo('input');
  c.type = 'checkbox';
  c.checked = mie.length > 0 || bloccata;
  c.disabled = bloccata;
  c.dataset.casella = chiaveTolto(voce, tipo);
  c.setAttribute('aria-label', `${TIPI[tipo]}: ${descrizione}`);
  c.addEventListener('change', () => cambia(c.checked, mie[0], c));
  l.append(c, breve);
  let nota = null;
  if (altre.length === 1) {
    const b = bottone('Modifica', () => apri(altre[0]));
    b.setAttribute('aria-label', `Modifica l’intervento che comprende ${nome}: ${breve}`);
    nota = nuovo('div', undefined, 'nota-casella');
    nota.append(nuovo('span', `${breve}: compresa in un altro intervento `, 'tenue'), b);
  } else if (bloccata) {
    nota = nuovo('div', `${breve}: ${mie.length > 1 ? 'più interventi' : 'compresa in più interventi'}, scegli nell’elenco a sinistra.`, 'tenue');
  } else if (!mie.length && tolti.has(c.dataset.casella)) {
    nota = nuovo('div', `${breve} tolta: rimetti la spunta per riaverla com’era.`, 'tenue');
  }
  return { etichetta: l, nota, solo: mie.length === 1 ? mie[0] : null };
}

/* Titolo della riga. «presso» viene dai civici ed è solo da leggere: non entra negli interventi. */
const nomeVoce = (v) => (v.presso ? `Strada senza nome, presso ${v.presso} (dai civici)` : v.via);

function elementoRiga(r, n) {
  const v = r.voce;
  const nome = nomeVoce(v);
  const li = nuovo('li', undefined, selezione.has(chiaveRiga(v)) ? 'selezionata' : undefined);
  const dettagli = [misura(v)];
  if (n && v.distanza_m) dettagli.push(`distanza ${numero(v.distanza_m)} m`);
  li.append(nuovo('strong', n ? nome : `${nome} (tratto dell’evento)`), nuovo('div', dettagli[0], 'misura'));
  if (dettagli[1]) li.append(nuovo('div', dettagli[1], 'tenue'));
  li.append(nuovo('div', testoPosti(v.posti), 'posti'));
  const caselle = nuovo('div', undefined, 'caselle');
  const eccezioni = nuovo('div');
  Object.keys(CASELLE).forEach((tipo) => {
    const { etichetta, nota, solo } = casellaTratto(v, tipo, { nome, descrizione: `${nome}, ${dettagli.join(', ')}`,
      modifica: (iv) => modifica(iv, false),
      cambia: (accesa, iv, c) => {
        erroreVicine();
        if (accesa) spuntaVicina(r, tipo, c); else togliVicina(r, tipo, iv);
      } });
    caselle.append(etichetta);
    const box = nuovo('div');
    eccezioni.append(box);
    if (solo) disegnaOrario(box, r, tipo, solo, nome);
    else if (nota) box.append(nota);
  });
  li.append(caselle, eccezioni);
  li.addEventListener('mouseenter', () => evidenziaVicina(v));
  li.addEventListener('focusin', () => evidenziaVicina(v));
  li.addEventListener('mouseleave', () => evidenziaVicina(null));
  return li;
}

function disegnaVicine() {
  if ($('vicine').hidden) return;
  $('vicine-elenco').replaceChildren(...righeVicine.map(elementoRiga));
  disegnaSelezione();
}

/* Chiede le vie alla distanza scelta. Le righe con un intervento, o con uno tolto, restano anche se non rientrano più. */
async function cercaVicine() {
  const richiesta = ++richiestaVicine;
  $('vicine-stato').textContent = 'Cerco le strade vicine…';
  try {
    const r = await api('vicini', 'POST', { tratto: principale.archi, raggio: Number($('vicine-raggio').value) });
    if (richiesta !== richiestaVicine) return;
    const prima = righeVicine[0] && chiaveRiga(righeVicine[0].voce) === chiaveRiga(principale)
      ? righeVicine[0] : nuovaRiga({ ...principale, distanza_m: 0 });
    // per un tratto fra due civici o tagliato dove si clicca il server risponde null e cancellerebbe il testo
    if (!principale.estremi_civici && !principale.esatto) prima.voce.civici = r.civici;
    prima.voce.posti = r.posti;
    prima.voce.presso = r.presso;
    const note = new Map(righeVicine.slice(1).map((x) => [chiaveRiga(x.voce), x]));
    const nuove = r.voci.map((v) => note.get(chiaveRiga(v)) || nuovaRiga(v));
    const tenute = righeVicine.slice(1).filter((x) => daRestare(x) && !nuove.includes(x));
    const occupati = new Set(tenute.flatMap((x) => x.voce.archi.map((a) => a.arco_id)));
    // un pezzo più lungo che ricopre una riga tenuta creerebbe doppioni
    righeVicine = [prima, ...tenute, ...nuove.filter((x) => daRestare(x) || !x.voce.archi.some((a) => occupati.has(a.arco_id)))]
      .sort((a, b) => (a === prima ? -1 : b === prima ? 1 : (a.voce.distanza_m ?? 1e9) - (b.voce.distanza_m ?? 1e9)));
    $('vicine-stato').textContent = righeVicine.length > 1 ? `${righeVicine.length - 1} pezzi di strada vicini.` : 'Nessuna strada vicina a questa distanza.';
    disegnaVicine();
  } catch (e) {
    if (richiesta !== richiestaVicine) return;
    $('vicine-stato').textContent = '';
    erroreVicine(e.message);
  }
}

function apriVicine(t) {
  if (!t) return;
  const stessiArchi = Boolean(principale) && chiaveRiga(principale) === chiaveRiga(t);
  // civici, via, lunghezza e posti possono cambiare a parità di archi: vale sempre il tratto di adesso
  principale = structuredClone(t);
  if (!stessiArchi) {
    righeVicine = [];
    selezione.clear();
    annullaCapo();
    $('vicine-elenco').replaceChildren();
  } else if (righeVicine[0]) {
    // subito, senza aspettare il server: una casella si può spuntare prima
    righeVicine[0].voce = { ...principale, presso: righeVicine[0].voce.presso, distanza_m: 0 };
  }
  if (!orarioComune.inizio && !orarioComune.fine) {
    const p = evento.interventi.flatMap((iv) => iv.periodi).find((x) => x.tipo === 'continuo');
    if (p) orarioComune = { inizio: p.inizio, fine: p.fine };
  }
  $('vicine-inizio').value = orarioComune.inizio;
  $('vicine-fine').value = orarioComune.fine;
  $('vicine-titolo').textContent = `Vie vicine a ${principale.via}`;
  erroreVicine();
  $('vicine').hidden = false;
  $('apri-vicine').disabled = false;
  disegnaVicine();
  inquadra(principale.archi.map((a) => App.perArco.get(a.arco_id)), spazioPannello());
  cercaVicine();
}

/* Margine della mappa per non nascondere il tratto sotto il pannello. */
function spazioPannello() {
  return window.innerWidth > 1000 ? { top: 80, bottom: 80, right: 80, left: 400 } : 40;
}

function chiudiVicine() {
  if ($('vicine').hidden) return;
  richiestaVicine += 1;
  $('vicine').hidden = true;
  evidenziaVicina(null);
  toccoSeleziona = false;
  annullaCapo();
  svuotaSelezione();
}

function azzeraVicine() {
  chiudiVicine();
  principale = null;
  righeVicine = [];
  selezione.clear();
  tolti.clear();
  orarioComune = { inizio: '', fine: '' };
  $('apri-vicine').disabled = true;
}

/* In rosso i campi dell'orario comune che non vanno. */
function segnaOrario(q) {
  ['inizio', 'fine'].filter((k) => !q[k] || (k === 'fine' && q.inizio && q.fine <= q.inizio)).forEach((k) => {
    const el = $(`vicine-${k}`);
    el.classList.add('mancante');
    el.setAttribute('aria-invalid', 'true');
  });
}

/* Dopo il ridisegno il fuoco torna sulla casella usata. */
function fuocoCasella(chiave) {
  const c = [...$('vicine-elenco').querySelectorAll('input[data-casella]')].find((x) => x.dataset.casella === chiave);
  if (c && !c.disabled) c.focus({ preventScroll: true });
}

/* La bozza si può togliere solo se non si perde niente: nel modulo non è stato scritto nulla,
   oppure c'è scritto proprio ciò che è appena entrato. */
function bozzaSuperflua(iv) {
  const intatta = !periodi.length && $('senso').value === 'entrambi' && !capacitaScritta && !$('velocita').value;
  return intatta || ($('tipo').value === iv.tipo && $('senso').value === iv.senso
    && JSON.stringify(periodi) === JSON.stringify(iv.periodi));
}

/* Spunta messa: torna l'intervento tolto prima, dov'era; altrimenti ne nasce uno con questi periodi.
   Non ridisegna: lo fa chi chiama, con `modificato`. True se era un ripristino. */
function mettiTratto(voce, tipo, periodiNuovi) {
  const chiave = chiaveTolto(voce, tipo);
  const prima = tolti.get(chiave);
  const iv = prima ? prima.iv : structuredClone({ id: idNuovo(), tipo, senso: 'entrambi', via: voce.via,
    lunghezza_m: voce.lunghezza_m, civici: voce.civici, posti: voce.posti, tratto: voce.archi,
    estremi_civici: voce.estremi_civici, ...(voce.esatto ? { esatto: true } : {}), ...motivoScritto(), periodi: periodiNuovi });
  evento.interventi.splice(prima ? Math.min(prima.posto, evento.interventi.length) : evento.interventi.length, 0, iv);
  tolti.delete(chiave);
  // la bozza nell'editore è questo tratto, ormai nell'evento: se in elenco ci sono altre vie, esce solo la sua riga
  if (!inModifica && tratto && chiaveRiga(tratto) === chiaveRiga(voce) && bozzaSuperflua(iv)) {
    if (elencoAttivo() && righeElenco.length > 1) {
      righeElenco = righeElenco.filter((x) => x.voce !== tratto);
      aggiornaElenco();
    } else svuotaEditore();
  }
  return Boolean(prima);
}

/* Spunta tolta: l'intervento esce dall'evento, ma si ricorda com'era e dov'era. Non ridisegna. */
function levaTratto(voce, tipo, iv) {
  tolti.set(chiaveTolto(voce, tipo), { iv, posto: evento.interventi.indexOf(iv), quando: ++uscite });
  evento.interventi = evento.interventi.filter((x) => x.id !== iv.id);
  if (inModifica === iv.id) svuotaEditore();
}

function inserisciTratto(voce, tipo, periodiNuovi) {
  const ripristino = mettiTratto(voce, tipo, periodiNuovi);
  modificato();
  return `${ripristino ? 'Intervento ripristinato' : 'Intervento aggiunto'}: ${CASELLE[tipo] || TIPI[tipo]}, ${nomeVoce(voce)}.`;
}

function togliTratto(voce, tipo, iv) {
  levaTratto(voce, tipo, iv);
  modificato();
  return `Intervento tolto: ${CASELLE[tipo] || TIPI[tipo]}, ${nomeVoce(voce)}.`;
}

const periodoComune = () => [{ tipo: 'continuo', inizio: orarioComune.inizio, fine: orarioComune.fine }];

function orarioMancante() {
  segnaOrario(orarioComune);
  erroreVicine(`Orario comune: ${!orarioComune.inizio || !orarioComune.fine ? 'indica data e ora di inizio e di fine.' : 'la fine deve seguire l’inizio.'}`);
}

/* Nel pannello un intervento nuovo prende l'orario comune. */
function spuntaVicina(r, tipo, casella) {
  togliSegni($('vicine'));
  const chiave = chiaveTolto(r.voce, tipo);
  if (!tolti.has(chiave) && !orarioValido(orarioComune)) {
    casella.checked = false;
    orarioMancante();
    return;
  }
  const esito = inserisciTratto(r.voce, tipo, periodoComune());
  fuocoCasella(chiave);
  $('vicine-stato').textContent = esito;
}

function togliVicina(r, tipo, iv) {
  togliSegni($('vicine'));
  r.aperti[tipo] = false;
  const chiave = chiaveTolto(r.voce, tipo);
  const esito = togliTratto(r.voce, tipo, iv);
  fuocoCasella(chiave);
  $('vicine-stato').textContent = esito;
}

/* ---------- le stesse caselle nel popup di una strada ---------- */
/* I tratti con un intervento sotto il puntatore, più quelli tolti con una casella su questo arco: senza la loro
   linea non ci sarebbe altro modo di rimetterli. `parte` vuota: sotto il puntatore non c'è nessuna linea. */
function trattiNelPunto(i, parte) {
  const sulPunto = (iv) => iv.tratto.some((a) => App.perArco.get(a.arco_id) === i
    && (!parte.length || siSovrappongono(intervalliVoce(a), parte)));
  const vivi = parte.length ? evento.interventi.filter(sulPunto) : [];
  const gruppi = new Map();
  [...vivi, ...[...tolti.values()].map((t) => t.iv).filter(sulPunto)].forEach((iv) => {
    const chiave = chiaveRiga({ archi: iv.tratto });
    if (!gruppi.has(chiave)) gruppi.set(chiave, { voce: trattoDi(iv), modello: iv });
  });
  // ordine fisso: togliendo una spunta i blocchi non si scambiano di posto sotto il puntatore
  return [...gruppi].sort(([a], [b]) => a.localeCompare(b)).map(([, g]) => g);
}

/* Un blocco per tratto: dove, le schede degli interventi con «Modifica» e «Duplica», poi le caselle.
   Il popup resta aperto mentre l'evento cambia: `aperto` ha `ridisegna(fuoco)` e `chiudi()`, e ricorda l'evento
   di quando è nato, per non scrivere in un altro. */
function gruppiPopup(i, parte, aperto) {
  const valido = () => App.modo === 'evento' && evento === aperto.evento;
  const apri = (iv, copia) => {
    const ora = valido() && evento.interventi.find((x) => x.id === iv.id);
    if (!ora || modifica(ora, copia)) aperto.chiudi();
  };
  return trattiNelPunto(i, parte).map(({ voce, modello }) => {
    const dove = `${voce.via}: ${misura(voce)}${voce.civici && !voce.estremi_civici && !voce.esatto ? ' (indicativi)' : ''}`;
    const suo = (iv) => chiaveRiga({ archi: iv.tratto }) === chiaveRiga(voce);
    const blocco = nuovo('div', undefined, 'tratto-popup');
    blocco.append(nuovo('div', dove), ...evento.interventi.filter((iv) => suo(iv) && !tipiNascosti.has(iv.tipo))
      .map((iv) => schedaIntervento(iv, comandiScheda(iv, apri))));
    const caselle = nuovo('div', undefined, 'caselle');
    const note = [];
    // un restringimento nuovo chiede capacità o velocità: la sua casella c'è solo se c'è già o è stato tolto
    const tipi = [...Object.keys(CASELLE), ...(propri(voce, 'restringimento').length
      || tolti.has(chiaveTolto(voce, 'restringimento')) ? ['restringimento'] : [])];
    tipi.forEach((tipo) => {
      const chiave = chiaveTolto(voce, tipo);
      const { etichetta, nota } = casellaTratto(voce, tipo, { nome: voce.via, descrizione: dove,
        modifica: (iv) => apri(iv, false),
        cambia: (accesa) => {
          if (!valido()) { aperto.chiudi(); return; }
          const mie = propri(voce, tipo);
          // l'evento può essere cambiato col popup aperto: si agisce solo se la casella dice ancora il vero
          if (accesa && !mie.length && !copertura(voce, tipo).length) {
            inserisciTratto(voce, tipo, structuredClone(modello.periodi));
          } else if (!accesa && mie.length === 1) togliTratto(voce, tipo, mie[0]);
          aperto.ridisegna(chiave);
        } });
      caselle.append(etichetta);
      if (nota) note.push(nota);
    });
    blocco.append(caselle, ...note);
    return blocco;
  });
}

const giaNellEvento = (t) => evento.interventi.some((iv) => chiaveRiga({ archi: iv.tratto }) === chiaveRiga(t));

/* ---------- selezione in mappa ---------- */
const daRestare = (r) => daTenere(r) || selezione.has(chiaveRiga(r.voce));
const righeScelte = () => righeVicine.filter((r) => selezione.has(chiaveRiga(r.voce)));
const haIntervento = (voce, tipo) => propri(voce, tipo).length > 0 || copertura(voce, tipo).length > 0;

/* La barra in cima al pannello e l'alone in mappa. Le due caselle dicono quante delle strade scelte hanno
   l'intervento: tutte (spunta), nessuna (vuota), alcune (a metà). */
function disegnaSelezione() {
  const scelte = righeScelte();
  const n = scelte.length;
  $('selezione-conta').textContent = n ? `${n} ${n === 1 ? 'strada selezionata' : 'strade selezionate'}`
    : 'Ctrl+clic (⌘ su Mac) sulle strade in mappa per sceglierne più d’una.';
  $('selezione-comandi').hidden = !n;
  $('selezione-annulla').hidden = !n;
  $('selezione-tocco').setAttribute('aria-pressed', String(toccoSeleziona));
  document.querySelectorAll('#vicine-prende button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.prende === clicPrende)));
  $('selezione-nota').textContent = PRENDE[clicPrende];
  $('vicine-selezione').querySelectorAll('input[data-tipo]').forEach((c) => {
    const quante = scelte.filter((r) => haIntervento(r.voce, c.dataset.tipo)).length;
    c.checked = n > 0 && quante === n;
    c.indeterminate = quante > 0 && quante < n;
  });
  const sorgente = App.mappa.getSource('selezione');
  if (sorgente) {
    sorgente.setData({ type: 'FeatureCollection', features: scelte.flatMap((r) => r.voce.archi.map(lineaVoce))
      .filter((g) => g.coordinates.length > 1).map((geometry) => ({ type: 'Feature', properties: {}, geometry })) });
  }
}

function svuotaSelezione() {
  richiestaSelezione += 1;  // una risposta in arrivo non deve riselezionare
  selezione.clear();
  righeVicine.forEach((r) => { r.gruppo = undefined; });
  // una riga aggiunta a mano e mai usata non serve più
  righeVicine = righeVicine.filter((r) => !r.aMano || daTenere(r));
  disegnaVicine();
  disegnaSelezione();  // anche a pannello chiuso: l'alone va tolto
}

/* Una via intera presa in più pezzi (`gruppo`) si toglie tutta insieme. */
function deseleziona(r) {
  const insieme = r.gruppo ? righeScelte().filter((x) => x.gruppo === r.gruppo) : [r];
  insieme.forEach((x) => { selezione.delete(chiaveRiga(x.voce)); x.gruppo = undefined; });
  righeVicine = righeVicine.filter((x) => !(insieme.includes(x) && x.aMano && !daTenere(x)));
}

function alternaRiga(r) {
  const chiave = chiaveRiga(r.voce);
  if (selezione.has(chiave)) deseleziona(r); else selezione.add(chiave);
  erroreVicine();
  disegnaVicine();
}

/* Aggiunge alla selezione un tratto preso in mappa; se è già in elenco usa la sua riga. */
function scegliRiga(voce, gruppo) {
  const chiave = chiaveRiga(voce);
  let r = righeVicine.find((x) => chiaveRiga(x.voce) === chiave);
  if (!r) {
    r = { ...nuovaRiga(voce), aMano: true };
    righeVicine.push(r);
  }
  if (gruppo) r.gruppo = gruppo;
  selezione.add(chiave);
}

function annullaCapo() {
  primoCapo = null;
  if (segnoCapo) segnoCapo.remove();
  segnoCapo = null;
}

function cambiaPrende(nome) {
  if (primoCapo) $('vicine-stato').textContent = '';
  annullaCapo();
  clicPrende = nome;
  erroreVicine();
  disegnaSelezione();
}

/* Chiede al server e dice se la risposta serve ancora: nel frattempo la selezione può essere stata svuotata,
   o il pannello spostato su un altro tratto. Più clic in fretta valgono tutti. */
async function chiediSelezione(percorso, corpo) {
  const mia = richiestaSelezione;
  const attorno = principale;
  const r = await api(percorso, 'POST', corpo);
  return mia === richiestaSelezione && !$('vicine').hidden && principale === attorno ? r : null;
}

/* La strada sotto il puntatore. Si guarda prima la rete, stretta: vicino a un incrocio la linea larga
   di un intervento prenderebbe il posto della traversa cliccata. */
function arcoCliccato(punto) {
  const r = toccoSeleziona ? 8 : 3;
  const q = [[punto.x - r, punto.y - r], [punto.x + r, punto.y + r]];
  const f = App.mappa.queryRenderedFeatures(q, { layers: ['rete'] })[0];
  return f ? f.properties.i : arcoConIntervento(punto);
}

/* La riga selezionata che contiene l'arco `i`, se c'è. */
const sceltaSullArco = (i) => (i === null ? undefined
  : righeScelte().find((r) => r.voce.archi.some((a) => a.arco_id === App.rete.features[i].properties.a)));

const FUORI_COMUNE = 'Strada fuori dal comune di Palermo: qui non si possono mettere interventi.';

async function prendiPunto(i) {
  const id = App.rete.features[i].properties.a;
  const diArco = (r) => r.voce.archi.some((a) => a.arco_id === id);
  const riga = righeVicine.find(diArco);
  if (riga) { alternaRiga(riga); return; }
  const risposta = await chiediSelezione('via', { archi: [id] });
  if (!risposta?.voci.length) return;
  const arrivata = righeVicine.find(diArco);  // le vie vicine possono essere arrivate nel frattempo
  if (arrivata) { alternaRiga(arrivata); return; }
  scegliRiga(risposta.voci[0]);
  disegnaVicine();
}

async function prendiVia(i) {
  const id = App.rete.features[i].properties.a;
  const via = vieInRete().find((v) => v.archi.includes(id));
  if (!via) { await prendiPunto(i); return; }  // senza nome non c'è una «via intera»
  const risposta = await chiediSelezione('via', { archi: via.archi });
  if (!risposta?.voci.length) return;
  const gruppo = `via:${id}`;
  // i pezzi più corti della stessa via, già scelti, lasciano il posto a quello intero: niente doppioni
  const presi = new Set(risposta.voci.flatMap((v) => v.archi.map((a) => a.arco_id)));
  const interi = new Set(risposta.voci.map(chiaveRiga));
  righeScelte().filter((r) => !interi.has(chiaveRiga(r.voce)) && r.voce.archi.every((a) => presi.has(a.arco_id)))
    .forEach((r) => { r.gruppo = undefined; deseleziona(r); });
  risposta.voci.forEach((v) => scegliRiga(v, gruppo));
  disegnaVicine();
  $('vicine-stato').textContent = `Selezionata ${via.nome} intera${risposta.voci.length > 1 ? `, in ${risposta.voci.length} pezzi` : ''}.`;
}

async function prendiTratto(punto) {
  if (!primoCapo) {
    primoCapo = { punto };
    segnoCapo = marcatore(punto, 'A');
    $('vicine-stato').textContent = 'Ora Ctrl+clic sul secondo punto (B) della stessa via. Esc per annullare.';
    return;
  }
  const capo = primoCapo;
  const [a, b] = [capo.punto, punto].map((p) => App.mappa.project(p));
  if (Math.hypot(a.x - b.x, a.y - b.y) < 6) { erroreVicine('B coincide con A: clicca un altro punto della via.'); return; }
  const voce = await chiediSelezione('tratto', { a: capo.punto, b: punto });
  if (!voce || primoCapo !== capo) return;  // se il server rifiuta B, A resta e si può riprovare
  annullaCapo();
  scegliRiga(voce);
  disegnaVicine();
  $('vicine-stato').textContent = `Selezionato un tratto di ${voce.via}.`;
}

async function prendiCivico(civico) {
  if (!civico.nomeRete) {
    erroreVicine(`«${civico.via}» in mappa ha un altro nome: scegli il tratto nel modulo a sinistra, in «Civici».`);
    return;
  }
  const estremo = { n: civico.n, lon: civico.lon, lat: civico.lat };
  if (!primoCapo) {
    primoCapo = { civico: estremo, via: civico.via };
    segnoCapo = marcatore([civico.lon, civico.lat], 'A');
    $('vicine-stato').textContent = `Dal civico ${civico.n} di ${civico.via}: ora Ctrl+clic sul secondo numero. Esc per annullare.`;
    return;
  }
  if (civico.via !== primoCapo.via) {
    erroreVicine(`Il secondo numero deve essere della stessa via: ${primoCapo.via}.`);
    return;
  }
  const capo = primoCapo;
  const dal = capo.civico;
  if (dal.n === estremo.n && dal.lon === estremo.lon && dal.lat === estremo.lat) {
    erroreVicine('È lo stesso civico di partenza: clicca un altro numero.');
    return;
  }
  const r = await chiediSelezione('tratto', { a: [dal.lon, dal.lat], b: [estremo.lon, estremo.lat], via: civico.nomeRete });
  if (!r || primoCapo !== capo) return;
  annullaCapo();
  scegliRiga({ via: r.via, lunghezza_m: r.lunghezza_m, civici: `civici da ${dal.n} a ${estremo.n}`, posti: r.posti,
    archi: r.archi, estremi_civici: { via_anncsu: civico.via, dal, al: estremo }, origine: 'civici' });
  disegnaVicine();
  $('vicine-stato').textContent = messaggioCivici(dal, estremo, r.proiezioni);
}

/* Un Ctrl+clic in mappa, secondo ciò che si è scelto di prendere. Un clic su una strada già selezionata
   la toglie, salvo quando è il secondo dei due clic di un tratto. */
async function selezionaInMappa(punto, lngLat) {
  erroreVicine();
  try {
    const civico = clicPrende === 'civici' ? civicoCliccato(punto) : null;
    if (civico) { await prendiCivico(civico); return; }
    const i = arcoCliccato(punto);
    const scelta = primoCapo ? undefined : sceltaSullArco(i);
    if (scelta) { alternaRiga(scelta); return; }
    if (clicPrende === 'civici') {
      erroreVicine(aiutoCivici() || 'Clicca su un numero civico.');
      return;
    }
    if (i === null) return;
    if (!App.rete.features[i].properties.u) { erroreVicine(FUORI_COMUNE); return; }
    if (clicPrende === 'tratto') await prendiTratto([lngLat.lng, lngLat.lat]);
    else if (clicPrende === 'via') await prendiVia(i);
    else await prendiPunto(i);
  } catch (e) {
    erroreVicine(e.message);
  }
}

/* Una casella della barra vale per tutte le strade selezionate: spuntata aggiunge a chi manca (con l'orario
   comune, o ripristinando ciò che era stato tolto), vuota toglie. Chi è compreso in altro resta com'è. */
function applicaSelezione(tipo, accesa) {
  togliSegni($('vicine'));
  erroreVicine();
  const scelte = righeScelte();
  let fatte = 0;
  let escluse = 0;
  let sovrapposte = 0;
  if (accesa) {
    const mancano = scelte.filter((r) => !haIntervento(r.voce, tipo));
    if (mancano.some((r) => !tolti.has(chiaveTolto(r.voce, tipo))) && !orarioValido(orarioComune)) {
      disegnaSelezione();
      orarioMancante();
      return;
    }
    // prima i ripristini, dall'ultimo tolto: così ognuno ritrova il suo posto; poi i nuovi
    const quando = (r) => tolti.get(chiaveTolto(r.voce, tipo))?.quando ?? 0;
    [...mancano].sort((a, b) => quando(b) - quando(a)).forEach((r) => {
      // due righe sugli stessi archi: la prima può avere già coperto la seconda
      if (haIntervento(r.voce, tipo)) return;
      if (toccanti(r.voce, tipo).length) sovrapposte += 1;
      mettiTratto(r.voce, tipo, periodoComune());
      fatte += 1;
    });
  } else {
    // dall'ultimo al primo: togliendone uno, i posti di quelli prima non cambiano
    const indice = (r) => evento.interventi.indexOf(propri(r.voce, tipo)[0]);
    [...scelte].sort((a, b) => indice(b) - indice(a)).forEach((r) => {
      const mie = propri(r.voce, tipo);
      if (mie.length !== 1) {
        if (haIntervento(r.voce, tipo)) escluse += 1;
        return;
      }
      r.aperti[tipo] = false;
      levaTratto(r.voce, tipo, mie[0]);
      fatte += 1;
    });
  }
  modificato();
  $('vicine-stato').textContent = `${CASELLE[tipo]}: ${fatte} ${accesa ? 'aggiunti' : 'tolti'}.`;
  if (escluse) {
    erroreVicine(`${escluse} ${escluse === 1 ? 'strada non è cambiata' : 'strade non sono cambiate'}: compresa in un altro intervento o con più interventi.`);
  }
  if (sovrapposte) {
    erroreVicine(`Attenzione: ${sovrapposte} ${sovrapposte === 1 ? 'strada si sovrappone' : 'strade si sovrappongono'} in parte a un intervento dello stesso tipo già presente. Controlla, o togli la spunta.`);
  }
}

function avviaVicine() {
  $('apri-vicine').addEventListener('click', () => apriVicine(tratto || principale));
  $('vicine-chiudi').addEventListener('click', chiudiVicine);
  $('vicine-raggio').addEventListener('change', cercaVicine);
  $('vicine').addEventListener('input', (e) => { erroreVicine(); togliSegno(e.target); });
  ['inizio', 'fine'].forEach((k) => $(`vicine-${k}`).addEventListener('input', (e) => { orarioComune[k] = e.target.value; }));
  // Esc: prima il punto di partenza in attesa, poi la selezione, infine il pannello
  document.addEventListener('keydown', (e) => {
    // un Esc dato alla guida, alla galleria o a un campo altrui non deve costare la selezione
    const altrove = e.target.matches?.('input, select, textarea') && !$('vicine').contains(e.target);
    if (e.key !== 'Escape' || e.defaultPrevented || altrove || $('info').open || $('galleria').open) return;
    if (primoCapo) { annullaCapo(); $('vicine-stato').textContent = ''; } else if (selezione.size) svuotaSelezione();
    else chiudiVicine();
  });
  document.querySelectorAll('#vicine-prende button').forEach((b) => b.addEventListener('click', () => cambiaPrende(b.dataset.prende)));
  $('vicine-selezione').querySelectorAll('input[data-tipo]').forEach((c) => c.addEventListener('change', () => {
    applicaSelezione(c.dataset.tipo, c.checked);
  }));
  $('selezione-annulla').addEventListener('click', svuotaSelezione);
  $('selezione-tocco').addEventListener('click', () => { toccoSeleziona = !toccoSeleziona; disegnaSelezione(); });
}

/* True se il clic in mappa serve alla selezione e non deve aprire popup. */
function clicSelezione(e) {
  const { ctrlKey, metaKey } = e.originalEvent;
  if ($('vicine').hidden || !(ctrlKey || metaKey || toccoSeleziona)) return false;
  selezionaInMappa(e.point, e.lngLat);
  return true;
}
