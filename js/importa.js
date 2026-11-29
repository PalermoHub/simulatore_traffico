'use strict';
/* «Carica da ordinanza»: dalla risposta dell'assistente AI al JSON, e le voci da completare a mano.
   La traduzione in tratti la fa il server (scripts/importa.py); il caricamento non salva e non calcola. */
const FORMATO_ORDINANZA = 'ordinanza-traffico/1';
const TESTO_MASSIMO = 200000;

function estraiOrdinanza(testo) {
  const t = (testo || '').trim();
  if (!t) throw new Error('Incolla la risposta dell’assistente AI oppure scegli un file.');
  if (t.length > TESTO_MASSIMO) throw new Error('Il testo è troppo lungo: incolla solo la risposta con il blocco JSON.');
  const blocchi = [...t.matchAll(/```[a-z]*[ \t]*\n?([\s\S]*?)```/gi)].map((m) => m[1]);
  const graffe = t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1);
  const leggi = (pezzi) => pezzi.map((p) => {
    try { return JSON.parse(p); } catch { return null; }
  }).filter((o) => o && o.formato === FORMATO_ORDINANZA);
  let trovati = leggi(blocchi);
  if (!trovati.length) trovati = leggi([graffe]);
  if (trovati.length === 1) return trovati[0];
  if (trovati.length > 1) throw new Error('C’è più di un blocco JSON dell’ordinanza: lasciane uno solo.');
  if (t.includes(FORMATO_ORDINANZA)) {
    throw new Error('Il blocco JSON non si legge: chiedi all’AI di rimandarlo senza commenti.');
  }
  throw new Error('Non trovo il JSON dell’ordinanza: copia tutta la risposta, compreso il blocco finale.');
}

/* ---------- «Da completare» ---------- */
function completaSospeso(v) {
  if (!confermaPerditaElenco()) return;
  svuotaEditore();
  lasciaDisegno();
  daSospeso = v.id;
  mostraModo('evento');
  if (v.tipo) $('tipo').value = v.tipo;
  $('campi-restringimento').hidden = $('tipo').value !== 'restringimento';
  periodi = v.periodi.map((p) => (p.tipo === 'continuo'
    ? { tipo: p.tipo, inizio: p.inizio || '', fine: p.fine || '' }
    : { tipo: p.tipo, dal: p.dal || '', al: p.al || '', dalle: p.dalle || '', alle: p.alle || '', giorni: [...(p.giorni || [])] }));
  disegnaPeriodi();
  if (v.scelta) {
    impostaTratto(structuredClone(v.scelta));
  } else if (v.guida.length) {
    // solo disegno: il tratto resta da scegliere, così non entra nell'evento l'intera via per sbaglio
    guidaSospeso = { pezzi: v.guida, archi: v.guida.flatMap((x) => x.archi) };
    mostraTratto(guidaSospeso);
    // A e B si scelgono in «Tratto»; non cambiaModalita, che cancellerebbe la guida
    if (modalita !== 'civici') segnaModalita('tratto');
  }
  const dubbi = v.candidati || [];  // gli eventi salvati prima non li hanno
  mostraCandidati(dubbi, { via: v.via, tipo: v.tipo, periodi: structuredClone(periodi),
    capacita_residua: v.capacita_residua, velocita: v.velocita, motivo: v.motivo });
  // dopo impostaTratto, che proporrebbe una percentuale: qui entra solo quella scritta nell'ordinanza
  $('capacita').value = v.capacita_residua ?? '';
  capacitaScritta = $('capacita').value !== '';
  $('velocita').value = v.velocita ?? '';
  $('motivo').value = v.motivo || '';
  $('testo-dove').textContent = [v.via, v.dove && `Nell’ordinanza: «${v.dove}»`, ...v.avvisi.map((a) => `⚠ ${a}`)]
    .filter(Boolean).join('. ');
  const archi = (v.scelta ? v.scelta.archi : guidaSospeso?.archi) || [];
  inquadra([...archi, ...dubbi.flatMap((p) => p.archi)].map((a) => App.perArco.get(a.arco_id)));
  const conCivici = modalita === 'civici' && Boolean(guidaSospeso);
  if (conCivici) civiciDaSospeso();
  messaggio(v.scelta ? 'Completa i campi che mancano, poi aggiungi l’intervento.'
    : conCivici ? 'Via trovata: scrivi i due civici, poi premi «Disegna il tratto».'
    : guidaSospeso ? 'Via trovata: usa «Clic A e B in mappa» per indicare il tratto.'
      : 'Via non trovata nella rete: cercala o sceglila in mappa. Se non c’è, la voce si può solo scartare.', false);
  apriPasso($('editore'));
  $('editore').scrollIntoView({ block: 'start' });
}

function disegnaSospesi() {
  const sospesi = evento.in_sospeso || [];
  $('sospesi').hidden = !sospesi.length;
  $('elenco-sospesi').replaceChildren(...sospesi.map((v) => {
    const li = nuovo('li');
    const riga = nuovo('div', undefined, 'riga');
    riga.append(bottone('Completa', () => completaSospeso(v)), bottone('Scarta', () => {
      if (!window.confirm('Scartare questa voce dell’ordinanza? Non entrerà nel calcolo.')) return;
      evento.in_sospeso = evento.in_sospeso.filter((x) => x.id !== v.id);
      if (daSospeso === v.id) { mostraCandidati([]); svuotaEditore(); }
      modificato();
    }));
    li.append(nuovo('strong', `${TIPI[v.tipo] || 'Tipo da scegliere'} · ${v.via || 'via non indicata'}`),
      ...(v.dove ? [nuovo('div', v.dove, 'tenue')] : []),
      ...v.motivi.map((m) => nuovo('div', m, 'motivo')),
      ...v.avvisi.map((a) => nuovo('div', a, 'tenue')), ...bottoniNomi(v), riga);
    return li;
  }));
  const note = evento.note_ordinanza || [];
  $('note-ordinanza').hidden = !note.length;
  $('elenco-note').replaceChildren(...note.map((n) => nuovo('li', n)));
  $('avviso-ai').hidden = !(note.length || sospesi.length || evento.interventi.some((iv) => iv.avvisi));
}

/* ---------- caricamento ---------- */
function erroreImporta(testo) {
  $('importa-errore').textContent = testo || '';
  $('importa-errore').hidden = !testo;
}

async function caricaOrdinanza() {
  erroreImporta('');
  $('importa-carica').disabled = true;
  try {
    const r = await api('ordinanza', 'POST', { ordinanza: estraiOrdinanza($('importa-testo').value) });
    if ((evento.interventi.length || evento.disegni?.length || evento.in_sospeso?.length || tratto || righeElenco.length || disegnoDaPerdere())
      && !window.confirm('Caricare l’ordinanza? Prende il posto dell’evento aperto: le modifiche non salvate si perdono.')) return;
    fineScelta('');
    evento = { ...eventoVuoto(), nome: r.nome, causa: r.causa, interventi: r.pronti,
      in_sospeso: r.in_sospeso, note_ordinanza: r.da_verificare };
    azzeraVicine();
    mostraCandidati([]);
    svuotaEditore();
    modificato();
    $('importa-testo').value = '';
    $('importa-file').value = '';
    $('importa').open = false;
    apriPasso($('passo-interventi'));
    inquadra(r.pronti.flatMap((iv) => iv.tratto.map((a) => App.perArco.get(a.arco_id))));
    messaggio(`Interventi pronti: ${r.pronti.length}; da completare: ${r.in_sospeso.length}. Compilato da un assistente AI: confronta con l’ordinanza prima di calcolare.`);
  } catch (e) {
    erroreImporta(e.message);
  } finally {
    $('importa-carica').disabled = false;
  }
}

function avviaImporta() {
  $('importa').hidden = false;  // chiamata solo con il server di calcolo
  $('importa-carica').addEventListener('click', caricaOrdinanza);
  $('importa-file').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    erroreImporta('');
    try {
      if (file.size > TESTO_MASSIMO * 4) throw new Error('Il file è troppo grande.');
      $('importa-testo').value = await file.text();
    } catch (x) {
      erroreImporta(x.message);
    }
  });
}

if (typeof module !== 'undefined') module.exports = { estraiOrdinanza };
