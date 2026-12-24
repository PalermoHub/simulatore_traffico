'use strict';
/* Risultati: fette, mappa delle differenze, indicatori, aree. */
let vista = 'delta';

function stileArchi(soglia) {
  if (vista === 'delta') {
    const d = ['get', 'd'];
    return {
      colore: ['step', d, COL.menoForte, -150, COL.meno, -soglia, COL.neutro, soglia, COL.piu, 150, COL.piuForte],
      spessore: ['interpolate', ['linear'], ['abs', d], 0, 0.8, soglia, 1.2, 150, 2.5, 600, 5],
      ordine: ['abs', d],
    };
  }
  const f = ['get', vista];
  const vc = ['get', `vc_${vista}`];
  return {
    colore: ['case', ['<', vc, 0], COL.meno, ['step', vc, COL.neutro, 0.5, COL.meno, 0.8, COL.piu, 1, COL.piuForte]],
    spessore: ['interpolate', ['linear'], f, 0, 0.5, 300, 1.5, 1500, 3.5, 3500, 6],
    ordine: f,
  };
}

/* Colore con cui la strada è disegnata nella vista attiva, per i tooltip: stessi confini di stileArchi.
   v = [prima, con l'evento, vc prima, vc con l'evento]; senza v la strada non ha variazioni leggibili. */
function coloreStrada(v, soglia) {
  if (!v) return COL.neutro;
  if (vista === 'delta') {
    const d = v[1] - v[0];
    if (d < -150) return COL.menoForte;
    if (d < -soglia) return COL.meno;
    if (d < soglia) return COL.neutro;
    return d < 150 ? COL.piu : COL.piuForte;
  }
  const vc = v[vista === 'base' ? 2 : 3] ?? -1;
  if (vc < 0) return COL.meno;
  if (vc < 0.5) return COL.neutro;
  if (vc < 0.8) return COL.meno;
  return vc < 1 ? COL.piu : COL.piuForte;
}

/* Classi del traffico: [chiave, colore, testo, condizione]. Soglie e confini ripetono gli «step» di stileArchi. */
function classiTraffico(soglia, senzaCapacita) {
  if (vista === 'delta') {
    const d = ['get', 'd'];
    const tra = (da, a) => ['all', ['>=', d, da], ['<', d, a]];
    return [['d4', COL.piuForte, 'oltre +150 veicoli/h', ['>=', d, 150]], ['d3', COL.piu, `da +${soglia} a +150`, tra(soglia, 150)],
      ['d2', COL.neutro, `sotto ${soglia}: non leggibile (disegnati solo se hanno un intervento)`, tra(-soglia, soglia)],
      ['d1', COL.meno, `da −${soglia} a −150`, tra(-150, -soglia)], ['d0', COL.menoForte, 'oltre −150 veicoli/h', ['<', d, -150]]];
  }
  if (senzaCapacita) return [['tutto', COL.meno, 'veicoli/h (spessore); media sulle ore calcolate', true]];
  const vc = ['get', `vc_${vista}`];
  const tra = (da, a) => ['all', ['>=', vc, da], ['<', vc, a]];
  return [['v3', COL.piuForte, 'flusso oltre la capacità', ['>=', vc, 1]], ['v2', COL.piu, 'flusso/capacità 0,8–1', tra(0.8, 1)],
    ['v1', COL.meno, '0,5–0,8', ['any', tra(0.5, 0.8), ['<', vc, 0]]], ['v0', COL.neutro, 'sotto 0,5', tra(0, 0.5)]];
}

const trafficoNascosto = new Set();  // resta tra un momento e l'altro

function legenda(soglia, senzaCapacita) {
  const classi = classiTraffico(soglia, senzaCapacita);
  const voci = [...classi, ['ingorgo', `${COL.piuForte}66`, 'ingorgo dovuto all’evento (alone largo)', null]];
  const applica = () => {
    const via = classi.filter(([k]) => trafficoNascosto.has(k)).map(([, , , c]) => ['!', c]);
    App.mappa.setFilter('esito', via.length ? ['all', ...via] : null);
    App.mappa.setLayoutProperty('ingorghi', 'visibility', trafficoNascosto.has('ingorgo') ? 'none' : 'visible');
  };
  $('legenda-traffico').replaceChildren(nuovo('strong', vista === 'delta' ? 'Traffico: differenza' : 'Traffico'),
    ...voci.map(([chiave, colore, testo]) => {
      const b = nuovo('button');
      b.type = 'button';
      b.setAttribute('aria-pressed', String(!trafficoNascosto.has(chiave)));
      const i = nuovo('i');
      i.style.background = colore;
      b.append(i, nuovo('span', testo));
      b.dataset.voce = chiave;
      b.addEventListener('click', () => {
        isola(trafficoNascosto, chiave, voci.map(([k]) => k));
        $('legenda-traffico').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(!trafficoNascosto.has(x.dataset.voce))));
        applica();
      });
      return b;
    }));
  applica();
}

function tabella(id, intestazioni, righe) {
  const riga = (celle, tag) => {
    const tr = nuovo('tr');
    tr.append(...celle.map((c) => nuovo(tag, String(c))));
    return tr;
  };
  $(id).replaceChildren(riga(intestazioni, 'th'), ...righe.map((r) => riga(r, 'td')));
}

function aree() {
  const livello = $('livello').value || 'circoscrizione';
  $('titolo-aree').textContent = `Per ${NOMI_LIVELLO[livello].toLowerCase()} nel momento mostrato`;
  if (!App.mostrato) { tabella('aree', ['Nessun dato'], []); return; }
  const voci = Object.entries(App.mostrato.aree[livello]).sort((a, b) => Math.abs(b[1].delta_vkm) - Math.abs(a[1].delta_vkm));
  tabella('aree', ['Area', 'Δ veicoli-km/h', 'km sopra soglia'],
    voci.length ? voci.map(([n, v]) => [n, segnato(v.delta_vkm), decimale(v.km_oltre)]) : [['nessuna variazione sopra soglia', '', '']]);
}

/* ---------- ingorghi, alternative, minuti ---------- */
const CLASSI = { primary: 'principale', secondary: 'secondaria', tertiary: 'laterale o di quartiere', residential: 'residenziale' };
const classeItaliana = (c) => (c.endsWith('_link') ? 'raccordo' : CLASSI[c] || 'minore');
const percento = (q) => `${Math.round(q * 100)}%`;
const INGORGHI_IN_VISTA = 8;

function righeCliccabili(voci) {
  const ol = nuovo('ul', undefined, 'schede-dati');
  ol.append(...voci.map(({ testo, sotto, archi, rientro }) => {
    const li = nuovo('li');
    if (rientro) li.style.marginLeft = `${rientro * 14}px`;
    const b = nuovo('button');
    b.type = 'button';
    b.append(nuovo('strong', testo), ...sotto.map((t) => nuovo('span', t)));
    b.addEventListener('click', () => evidenzia(archi));
    li.append(b);
    return li;
  }));
  return ol;
}

function linee(indici) {
  return { type: 'FeatureCollection', features: indici.map((i) => ({ type: 'Feature', geometry: App.rete.features[i].geometry, properties: { i } })) };
}

function evidenzia(archi) {
  if (App.modo !== 'risultato') mostraModo('risultato');
  App.mappa.getSource('ramo').setData(linee(archi));
  inquadra(archi);
}

function vocIngorgo(g, sullEvento) {
  const sotto = sullEvento
    ? [`in ingorgo per ${decimale(g.ore)} h · al massimo ${numero(g.eccesso)} veic/h oltre capacità (flusso/capacità ${decimale(g.vc_dopo)})`]
    : [`flusso/capacità ${decimale(g.vc_prima)} → ${decimale(g.vc_dopo)} · ${numero(g.eccesso)} veic/h oltre capacità${g.nuovo ? '' : ` (+${numero(g.aumento)} per l’evento)`}`];
  const note = [g.corsie_predefinite ? 'numero di corsie predefinito' : '', g.senso_ignoto ? 'doppio senso: direzione non distinguibile' : ''].filter(Boolean);
  if (note.length) sotto.push(note.join(' · '));
  return { testo: g.nome, sotto, archi: g.archi };
}

function disegnaIngorghi(lista, sullEvento) {
  const parti = [nuovo('h2', 'Ingorghi dovuti all’evento')];
  if (!lista.length) parti.push(nuovo('p', 'Nessun ingorgo dovuto all’evento secondo il modello.', 'tenue'));
  const blocco = (titolo, voci, aperto) => {
    if (!voci.length) return;
    parti.push(nuovo('h3', `${titolo}: ${voci.length}`));
    const visibili = aperto ? INGORGHI_IN_VISTA : 0;
    if (visibili) parti.push(righeCliccabili(voci.slice(0, visibili).map((g) => vocIngorgo(g, sullEvento))));
    if (voci.length > visibili) {
      const d = nuovo('details', undefined, 'altri');
      d.append(nuovo('summary', visibili ? `altri ${voci.length - visibili}` : 'mostra'),
        righeCliccabili(voci.slice(visibili).map((g) => vocIngorgo(g, sullEvento))));
      parti.push(d);
    }
  };
  blocco('Nuovi (prima sotto la capacità)', lista.filter((g) => g.nuovo), true);
  blocco('Già presenti, peggiorati', lista.filter((g) => !g.nuovo), !lista.some((g) => g.nuovo));
  $('ingorghi').replaceChildren(...parti);
}

async function ricalcolaConSensi() {
  if (!App.calcolo) { messaggio('Il ricalcolo del traffico non è disponibile online.', true); return; }
  const da = App.risultato.evento;
  const p = await api('piano', 'POST', { evento: da, sensi: true });
  if (!window.confirm(`Ricalcolare tutto l’evento «${da.nome}» tenendo distinti i due sensi? Assegnazioni: ${p.assegnazioni_da_fare}, ${durata(p.secondi_stimati)}.`)) return;
  const r = await api('calcoli', 'POST', { evento: da, sensi: true });
  lavoro = r.lavoro;
  apriPannello('sx', true);
  mostraModo('evento');
  await segui();
}

function bloccoAlternativa(a, soglia, piuDiUna) {
  const verso = piuDiUna ? ` (${a.senso === 'ab' ? 'da A verso B' : 'da B verso A'})` : '';
  const parti = [nuovo('h3', `${a.via}${verso}`)];
  const testo = (t, classe) => parti.push(nuovo('p', t, classe));
  if (a.stato === 'pochi_veicoli') {
    testo('Traffico troppo piccolo rispetto al rumore del calcolo: niente percentuali né minuti.', 'tenue');
    return parti;
  }
  if (a.stato === 'nessuno_spostamento') { testo('Nessuno spostamento leggibile dal tratto.', 'tenue'); return parti; }
  // null: nel calcolo i due sensi non sono distinti su tutto il tratto
  if (a.flusso_prima !== null && a.spostato !== null) testo(`Sul tratto passavano ${numero(a.flusso_prima)} veic/h; spostati ${numero(a.spostato)}.`);
  if (a.stato === 'direzione_ignota') {
    testo('direzione non distinguibile: ricalcolare', 'avviso');
    if (App.calcolo) {
      parti.push(bottone('Ricalcola con i due sensi', () => ricalcolaConSensi().catch((e) => messaggio(e.message, true))));
    }
    return parti;
  }
  if (!a.rami.length) testo('Spostamento diffuso, non leggibile.', 'tenue');
  // in ordine di albero: 1, 1.1, 1.1.1, 1.2 ...
  const rami = [...a.rami].sort((x, y) => x.id.localeCompare(y.id, 'it', { numeric: true }));
  parti.push(righeCliccabili(rami.map((x) => ({
    testo: `${x.id} · ${x.nome}`,
    sotto: [`${classeItaliana(x.classe)} · +${numero(x.veicoli)} veic/h · ${percento(x.quota)}${x.rientro ? ' · rientra sulla strada' : ''}`],
    archi: x.archi, rientro: x.livello - 1,
  }))));
  if (a.non_ricostruiti >= soglia) {
    testo(`Non arrivano più al bivio (non ricostruiti): ${numero(a.non_ricostruiti)} veic/h · ${percento(a.non_ricostruiti / a.spostato)}`);
  }
  return parti;
}

function tempoTesto(s) {
  const t = Math.round(s);
  return t < 60 ? `${t} s` : `${Math.floor(t / 60)} min ${t % 60} s`;
}

function disegnaAlternative(voci, soglia) {
  const alt = [nuovo('h2', 'Dove va il traffico')];
  const min = [nuovo('h2', 'Tempo per superare la zona')];
  if (!voci.length) {
    $('alternative').replaceChildren();
    $('minuti').replaceChildren();
    return;
  }
  const doppie = (a) => voci.filter((x) => x.intervento === a.intervento).length > 1;
  alt.push(...voci.flatMap((a) => bloccoAlternativa(a, soglia, doppie(a))));
  if (voci.some((a) => a.stato === 'ok' && a.rami.length)) {
    alt.push(nuovo('p', 'Le percentuali non si sommano a 100: lo stesso veicolo attraversa più bivi. Sono variazioni nette, non il percorso dei singoli veicoli. Clic su un ramo per vederlo in mappa.', 'tenue'));
  }
  const conTempo = voci.filter((a) => a.tempo);
  conTempo.forEach((a) => {
    const { prima, dopo } = a.tempo;
    const nome = `${a.via}${doppie(a) ? ` (${a.senso === 'ab' ? 'da A verso B' : 'da B verso A'})` : ''}`;
    min.push(nuovo('p', !prima || !dopo ? `${nome}: nessun percorso alternativo nel modello.`
      : `${nome}: da ${tempoTesto(prima.secondi)} a ${tempoTesto(dopo.secondi)}`));
    if (prima && dopo && dopo.vc_max > 1.2) min.push(nuovo('p', 'oltre questo livello il valore non è affidabile: la coda reale non è modellata', 'avviso'));
  });
  if (conTempo.length) min.push(nuovo('p', 'Dal bivio prima del tratto al punto dopo, sul percorso più breve: stima di percorrenza, non è un’attesa in coda misurata.', 'tenue'));
  $('alternative').replaceChildren(...alt);
  $('minuti').replaceChildren(...(conTempo.length ? min : []));
}

function lettura(f, dati) {
  App.mappa.getSource('ramo').setData(vuota());
  App.mappa.getSource('ingorghi').setData(linee(dati && dati.ingorghi ? dati.ingorghi.flatMap((g) => g.archi) : []));
  ['ingorghi', 'alternative', 'minuti'].forEach((id) => $(id).replaceChildren());
  if (!dati) return;
  if (!dati.ingorghi) {
    $('ingorghi').replaceChildren(nuovo('p', 'Risultato calcolato con la versione precedente: ricalcolare l\'evento per vedere ingorghi, alternative e minuti.', 'tenue'));
    return;
  }
  disegnaIngorghi(dati.ingorghi, !f);
  if (f) { disegnaAlternative(dati.alternative, dati.soglia); return; }
  const peggiore = App.risultato.peggiore;
  if (Number.isInteger(peggiore)) {
    $('alternative').replaceChildren(nuovo('p', 'Scegli un momento per vedere alternative e minuti.', 'tenue'),
      bottone('Vai al momento peggiore', () => { $('fetta').value = String(peggiore); mostra(); }));
  }
}

function fasciaDi(id) { return App.modello.fasce.find((f) => f.id === id); }

function etichette(f) {
  const out = [];
  if (fasciaDi(f.fascia).ipotesi) out.push('domanda ipotizzata');
  if (f.giorno !== 'feriale') out.push('fine settimana o festivo: ipotesi');
  return out;
}

function nomeFetta(f) {
  const g = new Date(`${f.data}T12:00`).toLocaleDateString('it-IT', { weekday: 'short', day: '2-digit', month: '2-digit' });
  const stato = f.stato === 'calcolata' ? '' : f.stato === 'sosta_nel_rumore' ? ' · nel rumore' : ' · non calcolata';
  return `${g} ${f.inizio}–${f.fine} · ${fasciaDi(f.fascia).nome}${stato}`;
}

/* Posti auto degli interventi del momento mostrato. */
function noteSosta(interventi) {
  const note = testiTotale(totaliEvento(interventi)).map((t) => `Posti auto. ${t}`);
  if (interventi.some((iv) => iv.tipo === 'divieto_sosta_rimozione')) note.push('L’effetto principale del divieto è sulla sosta.');
  return note;
}

/* Testo scritto a mano per l'evento (evento.testo, una riga per voce): «## » e «### » titoli, «- » elenco,
   «[etichetta](indirizzo)» link a un PDF del sito, al Comune o a Vivaticket (nessun altro indirizzo). Solo textContent: il testo arriva da un file. */
function testoEvento(righe) {
  const out = [];
  let elenco = null;
  for (const riga of righe) {
    const [, segno, testo] = /^(###|##|-)? ?(.*)$/s.exec(String(riga));
    const link = /^\[([^\]]+)\]\((data\/pdf\/[\w-]+\.pdf|https:\/\/www\.(?:comune\.palermo\.it|vivaticket\.com)\/[\w/-]*)\)$/.exec(String(riga));
    if (link) {
      elenco = null;
      const p = nuovo('p');
      p.append(Object.assign(nuovo('a', link[1]), { href: link[2], target: '_blank', rel: 'noopener' }));
      out.push(p);
    } else if (segno === '-') {
      if (!elenco) out.push(elenco = nuovo('ul'));
      elenco.append(nuovo('li', testo));
    } else {
      elenco = null;
      out.push(nuovo(segno === '##' ? 'h3' : segno === '###' ? 'h4' : 'p', testo));
    }
  }
  return out;
}

/* Sul sito si guardano prima chiusure e orari: il traffico, se c'è, si apre a richiesta. */
let trafficoRichiesto = false;
const haTraffico = () => App.risultato.fette.length > 0;
const trafficoVisibile = () => haTraffico() && (App.calcolo || trafficoRichiesto);

function momentoPeggiore() {
  const { peggiore } = App.risultato;
  if (Number.isInteger(peggiore)) $('fetta').value = String(peggiore);
}

function mostraChiusure() {
  const { interventi } = App.risultato.evento;
  App.mostrato = null;
  $('fetta').value = '';
  ['esito', 'ingorghi', 'ramo'].forEach((s) => App.mappa.getSource(s).setData(vuota()));
  aggiornaInterventi();
  const { testo } = App.risultato.evento;
  if (Array.isArray(testo) && testo.length) {
    $('chiusure-testo').replaceChildren(...testoEvento(testo));
    return;
  }
  const quando = riepilogo(interventi);
  const perTipo = quandoEvento(interventi);
  const quante = (tipo, uno, molti) => {
    const n = new Set(interventi.filter((iv) => iv.tipo === tipo).map((iv) => iv.via)).size;
    return n ? [`${n} ${n === 1 ? uno : molti}`] : [];
  };
  const righe = [
    ...(perTipo?.perTipo ? perTipo.blocchi.map(([etichetta, valore]) => `${etichetta}: ${valore}.`) : quando ? [`Inizio: ${quando.inizio}. Fine: ${quando.fine}.`,
      `Durata${quando.continuo ? '' : ' in tutto (non continuativa)'}: ${durataLeggibile(quando.ore).valore} ${durataLeggibile(quando.ore).unita === 'ore' ? 'h' : 'giorni'}.`] : []),
    [...quante('chiusura_transito', 'strada chiusa', 'strade chiuse'),
      ...quante('divieto_sosta_rimozione', 'strada con divieto di sosta', 'strade con divieto di sosta'),
      ...quante('restringimento', 'strada ristretta', 'strade ristrette')].join(' · '),
    ...noteSosta(interventi),
    ...circolazioneMostrata().map((c) => `Cambio temporaneo: ${rigaCircolazione(c)}`),
    'In mappa: le strade interessate; passaci sopra per il loro orario.',
  ];
  $('chiusure-testo').replaceChildren(...righe.filter(Boolean).map((t) => nuovo('div', t)));
}

function mostra() {
  const r = App.risultato;
  const solo = !trafficoVisibile();
  $('corpo-risultati').classList.toggle('solo-chiusure', solo);
  $('vedi-traffico').hidden = App.calcolo || !haTraffico();
  $('vedi-traffico').textContent = trafficoRichiesto ? 'Nascondi il traffico' : 'Mostra dove va il traffico (stima non calibrata)';
  if (solo) { mostraChiusure(); return; }
  const scelta = $('fetta').value;
  const f = scelta === '' ? null : r.fette[Number(scelta)];
  const dati = f ? (f.stato === 'calcolata' ? r.combinazioni[f.chiave] : null) : r.insieme;
  App.mostrato = dati;
  aggiornaInterventi();

  const note = [];
  const interventi = [...r.evento.interventi, ...(r.evento.disegni || []).flatMap(interventiDaDisegno)]
    .filter((iv) => !f || f.attivi.includes(iv.id));
  if (f) {
    note.push(...etichette(f).map((t) => `Attenzione: ${t}.`), `Durata in questo momento: ${decimale(f.ore)} h.`);
    if (f.stato === 'sosta_nel_rumore') note.push('Solo divieto di sosta: effetto sul traffico non distinguibile dal rumore del calcolo. Non significa che l’evento non crei disagi.');
    if (f.stato === 'calcolata' && r.prova_sosta && f.effetti.every((e) => e[2] === 'divieto_sosta_rimozione')) {
      note.push(`Solo divieto di sosta: effetto debole e incerto. Nella prova di punta mattina il massimo è ${decimale(r.prova_sosta.massimo)} veicoli/h, soglia ${r.prova_sosta.soglia}.`);
    }
    if (f.stato === 'non_calcolata') note.push('Non calcolata: nessun risultato per questo momento.');
    if (f.sovrapposizioni.length) note.push('Interventi sovrapposti: prevale il più restrittivo.');
  } else {
    note.push('Media oraria sulle sole ore calcolate (vedi tabella).');
    if (!r.insieme) note.push('Nessun momento ha un risultato di traffico da mostrare.');
  }
  note.push(...noteSosta(interventi));
  if (r.errori.length) note.push(`Errori: ${r.errori.join('; ')}`);
  const sulTratto = dati && f ? dati.indicatori.flusso_base_max_coinvolti : null;
  if (sulTratto !== null && (sulTratto < 3 * dati.soglia || dati.top.some((x) => Math.abs(x.delta) > sulTratto))) {
    note.push(`Cautela: sui tratti con intervento passano al massimo ${numero(sulTratto)} veicoli/h, un traffico piccolo rispetto al rumore del calcolo (soglia ${dati.soglia}) o inferiore ad alcune variazioni mostrate. La classifica delle vie non è affidabile, soprattutto lontano dall’intervento.`);
  }
  $('stato-fetta').replaceChildren(...note.map((t) => nuovo('div', t)));

  const archi = dati ? Object.entries(dati.archi) : [];
  const inv = new Set(dati ? dati.coinvolti
    : interventi.flatMap((iv) => iv.tratto.map((a) => App.perArco.get(a.arco_id))));
  const elementi = new Map(archi.map(([i, [fb, fd, vb, vd]]) => [Number(i),
    { i: Number(i), d: fd - fb, base: fb, dopo: fd, vc_base: vb ?? -1, vc_dopo: vd ?? -1 }]));
  inv.forEach((i) => { if (!elementi.has(i)) elementi.set(i, { i, d: 0, base: 0, dopo: 0, vc_base: -1, vc_dopo: -1 }); });
  App.mappa.getSource('esito').setData({ type: 'FeatureCollection', features: [...elementi.values()].map((p) => ({
    type: 'Feature', geometry: App.rete.features[p.i].geometry, properties: { ...p, inv: inv.has(p.i) ? 1 : 0 } })) });
  const soglia = dati ? dati.soglia : 20;
  const st = stileArchi(soglia);
  App.mappa.setPaintProperty('esito', 'line-color', st.colore);
  App.mappa.setPaintProperty('esito', 'line-width', st.spessore);
  App.mappa.setLayoutProperty('esito', 'line-sort-key', st.ordine);
  legenda(soglia, !f);
  lettura(f, dati);

  const ind = f && dati ? dati.indicatori : null;
  const coppie = ind ? [
    ...(ind.flusso_base_max_sui_chiusi === null ? [] : [['Flusso sul tratto chiuso (max, prima)', `${numero(ind.flusso_base_max_sui_chiusi)} veic/h`]]),
    ['Veicoli-km in un’ora (tutta la rete)', segnato(ind.delta_veicoli_km)],
    ['Veicoli-ora in un’ora (tutta la rete)', segnato(ind.delta_veicoli_ora)],
    ['Archi oltre capacità: prima → con', `${numero(ind.archi_saturi_base)} → ${numero(ind.archi_saturi)}`],
    ['Veicoli senza percorso', numero(ind.domanda_senza_percorso)],
    ['Soglia di rumore', `${dati.soglia} veic/h`],
  ] : [];
  $('indicatori').replaceChildren(...coppie.flatMap(([k, v]) => [nuovo('dt', k), nuovo('dd', v)]));

  const voci = (dati ? dati.top : []).map((t) => {
    const li = nuovo('li');
    const b = nuovo('button');
    b.type = 'button';
    b.append(nuovo('span', t.nome), nuovo('span', segnato(t.delta), t.delta > 0 ? 'su' : 'giu'));
    b.addEventListener('click', () => inquadra([t.i]));
    li.append(b);
    return li;
  });
  $('classifica').replaceChildren(...(voci.length ? voci : [nuovo('li', dati ? 'Nessuna variazione sopra la soglia.' : 'Nessun risultato.')]));
  aree();
}

function totali() {
  const t = App.risultato.totali;
  const colonne = ['feriale', 'sabato', 'festivo', 'tutti'].filter((g) => t[g]);
  const v = (x, fmt) => (x === null ? 'n.d.' : fmt(x));
  tabella('totali', ['', ...colonne.map((c) => (c === 'tutti' ? 'totale' : c))], [
    ['Veicoli-ora in più', 'veicoli_ora', segnato], ['Veicoli-km in più', 'veicoli_km', segnato],
    ['Ore di interventi', 'ore', decimale], ['Ore calcolate', 'ore_calcolate', decimale],
    ['di cui con domanda ipotizzata', 'ore_ipotizzate', decimale], ['di cui sabato o festivi', 'ore_fine_settimana', decimale],
    ['Ore di sola sosta nel rumore', 'ore_sosta_nel_rumore', decimale], ['Ore non calcolate', 'ore_non_calcolate', decimale],
  ].map(([nome, campo_, fmt]) => [nome, ...colonne.map((c) => v(t[c][campo_], fmt))]));
}

function controllaSuperato() {
  const r = App.risultato;
  if (!App.completa || !r) return;
  // i posti auto non entrano nel calcolo: aggiungerli non rende superato un risultato
  const cuore = (e) => JSON.stringify([[...e.interventi, ...(e.disegni || []).flatMap(interventiDaDisegno)]
    .map(({ posti, ...resto }) => resto), e.festivi]);
  $('avviso-superato').hidden = !(evento.id === r.evento.id && cuore(evento) !== cuore(r.evento));
}

async function apriRisultato(id) {
  if (!id) return;
  const { completaRisultato } = await import('./strade/file-evento.js');
  App.risultato = completaRisultato(await carica(App.calcolo ? `api/risultati/${id}` : `data/eventi/${id}.json`), id);
  trafficoRichiesto = false;
  const tutto = nuovo('option', 'Intero evento (media sulle ore calcolate)');
  tutto.value = '';
  $('fetta').replaceChildren(tutto, ...App.risultato.fette.map((f, n) => {
    const o = nuovo('option', nomeFetta(f));
    o.value = n;
    return o;
  }));
  const { peggiore } = App.risultato;
  if (Number.isInteger(peggiore)) {
    const o = $('fetta').options[peggiore + 1];
    o.textContent += ' · momento peggiore';
    if (trafficoVisibile()) momentoPeggiore();
  }
  $('corpo-risultati').hidden = false;
  $('esporta').hidden = !App.calcolo;
  totali();
  apriPannello('dx', true);
  mostraModo('risultato');
  controllaSuperato();
  // si inquadra a pannelli fermi, con la larghezza definitiva della mappa
  setTimeout(() => {
    if (App.vistaDaIndirizzo) { App.vistaDaIndirizzo = false; return; }
    App.mappa.resize();
    inquadraTutto(App.risultato.evento.interventi.flatMap((iv) => iv.tratto.map((a) => App.perArco.get(a.arco_id))),
      (App.risultato.evento.disegni || []).map((d) => d.linea));
  }, 300);
}

/* Col server elenca gli eventi calcolati; senza, quelli pubblicati. */
async function elencoRisultati(daAprire) {
  if (!App.calcolo) document.querySelector('label[for="quale"]').textContent = 'Evento pubblicato';
  let voci = [];
  if (App.calcolo) voci = await api('calcolati');
  else voci = await carica('data/eventi/indice.json').catch(() => []);
  const primo = nuovo('option', voci.length ? 'scegli un evento…' : `nessun evento ${App.calcolo ? 'calcolato' : 'pubblicato'}`);
  primo.value = '';
  $('quale').replaceChildren(primo, ...voci.map((v) => {
    const o = nuovo('option', v.nome);
    o.value = v.id;
    return o;
  }));
  // all'avvio la mappa resta pulita: chi arriva sceglie da sé (dal benvenuto o da questo menu)
  if (daAprire) {
    $('quale').value = daAprire;
    await apriRisultato(daAprire);
  }
}

function avviaRisultati() {
  const errore = (e) => messaggio(e.message, true);
  $('quale').addEventListener('change', (e) => apriRisultato(e.target.value).catch(errore));
  $('fetta').addEventListener('change', () => mostraModo('risultato'));
  $('vedi-traffico').addEventListener('click', () => {
    trafficoRichiesto = !trafficoRichiesto;
    if (trafficoRichiesto) momentoPeggiore();
    mostraModo('risultato');
  });
  document.querySelectorAll('[data-vista]').forEach((b) => b.addEventListener('click', () => {
    vista = b.dataset.vista;
    document.querySelectorAll('[data-vista]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    mostraModo('risultato');
  }));
  $('esporta').addEventListener('click', () => api(`esporta/${$('quale').value}`, 'POST', {})
    .then((r) => messaggio(`Esportato in ${r.file}.`), errore));
}
