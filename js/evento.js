'use strict';
/* Programmazione dell'evento: tratti, interventi, periodi, calcolo. */
const TIPI = { chiusura_transito: 'Chiusura al transito veicolare', restringimento: 'Restringimento', divieto_sosta_rimozione: 'Divieto di sosta con rimozione coatta' };
const SENSI = { entrambi: 'entrambi i sensi', ab: 'da A verso B', ba: 'da B verso A' };
const GIORNI = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'];

const eventoVuoto = () => ({ id: null, nome: '', causa: 'lavori in corso', festivi: [], interventi: [], punti: [],
  disegni: [], in_sospeso: [], note_ordinanza: [] });
let evento = eventoVuoto();
let tratto = null;      // tratto della bozza: {via, lunghezza_m, archi}
let inModifica = null;  // id dell'intervento in modifica
let daSospeso = null;   // id della voce dell'ordinanza che si sta completando
let guidaSospeso = null; // via della voce, disegnata finché il tratto non è scelto
let capacitaScritta = false;  // a mano, o ripresa da un intervento o un'ordinanza: con l'elenco non si riscrive
let periodi = [];
let marcatori = [];
let lavoro = null;

const idNuovo = () => `i${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/* Quello che si legge nelle intestazioni delle sezioni, anche da chiuse. */
function aggiornaRiassunti() {
  const quanti = (n, nessuno, uno, molti) => (n === 0 ? nessuno : `${n} ${n === 1 ? uno : molti}`);
  $('riassunto-evento').textContent = evento.nome.trim() || 'senza nome';
  $('riassunto-interventi').textContent = quanti(evento.interventi.length, 'nessun intervento', 'intervento', 'interventi')
    + (evento.disegni?.length ? ` · ${quanti(evento.disegni.length, '', 'disegno', 'disegni')}` : '')
    + (bozzaDisegno.linea.length && modalita === 'disegno' ? ' · un disegno in compilazione' : '')
    + (tratto ? ` · ${tratto.elenco ? `${tratto.elenco} vie` : 'uno'} in compilazione` : '')
    + (evento.in_sospeso?.length ? ` · ${evento.in_sospeso.length} da completare` : '');
  $('riassunto-completamenti').textContent = `${quanti(evento.festivi.length, '0 date', 'data', 'date')} · ${evento.punti.length} segnaposto`;
}

/* ---------- scelta del tratto ---------- */
/* La parte di arco di una voce, nel verso di percorrenza. */
const geometria = (voce) => geometriaParte(App.rete.features[App.perArco.get(voce.arco_id)].geometry.coordinates, voce);

function marcatore(punto, lettera) {
  const e = nuovo('div', lettera, 'marcatore');
  return new maplibregl.Marker({ element: e }).setLngLat(punto).addTo(App.mappa);
}

function mostraTratto(t) {
  marcatori.forEach((m) => m.remove());
  marcatori = [];
  // qualche segmento in rete non ha geometria
  const forme = (archi) => archi.map(geometria).filter((c) => c.length);
  const linee = t ? forme(t.archi) : [];
  // Le vie spente si disegnano qui: molti chiamano mostraTratto, e un disegno fatto altrove sparirebbe.
  // Anche senza bozza (tutte spente); mai in «Modifica» e nelle ordinanze.
  const spente = elencoAttivo() ? forme(soloSpente(righeElenco).flatMap((r) => r.voce.archi)) : [];
  const tracce = (elenco, properties) => elenco.map((c) => ({ type: 'Feature', properties,
    geometry: { type: 'LineString', coordinates: c } }));
  App.mappa.getSource('tratto').setData({ type: 'FeatureCollection',
    features: [...tracce(linee, {}), ...tracce(spente, { acceso: false })] });
  // A e B hanno senso solo su un percorso unico
  const capi = !t || t.pezzi || !linee.length ? null : [linee[0][0], linee.at(-1).at(-1)];
  mostraGuideCivici(capi && t.estremi_civici, capi);
  if (capi) marcatori = [marcatore(capi[0], 'A'), marcatore(capi[1], 'B')];
  disegnaCandidati(t);
}

/* I due civici scelti, ciascuno unito con una linea sottile al suo capo del tratto (A e B):
   si vede dove cade la proiezione. Senza civici la sorgente resta vuota. */
function mostraGuideCivici(estremi, capi) {
  const forme = estremi ? [estremi.dal, estremi.al].flatMap((c, k) => [
    { type: 'Point', coordinates: [c.lon, c.lat] },
    { type: 'LineString', coordinates: [[c.lon, c.lat], capi[k]] }]) : [];
  App.mappa.getSource('guide-civici').setData({ type: 'FeatureCollection',
    features: forme.map((geometry) => ({ type: 'Feature', properties: {}, geometry })) });
}

function impostaTratto(t) {
  tratto = t;
  if (t) { togliSegno($('blocco-scelta')); togliSegno($('editore')); }
  mostraTratto(t);
  $('info-tratto').textContent = descriviScelta(t);
  // con più percorsi separati non esiste un unico A→B
  const molti = Boolean(t && t.pezzi);
  if (molti) $('senso').value = 'entrambi';
  $('senso').disabled = molti;
  $('apri-vicine').disabled = molti || (!t && !principale);
  // in «Modifica» e nelle ordinanze il testo del pulsante lo decide chi le apre
  if (elencoAttivo()) {
    const quanti = pezziAccesi(righeElenco);
    $('salva-intervento').textContent = quanti > 1 ? `Aggiungi ${quanti} interventi` : 'Aggiungi intervento';
  }
  proponiCapacita(true);
  disegnaVieScelte();  // anche quando cambia solo se l'elenco c'è: «Modifica», ordinanze
  aggiornaRiassunti();
}

function descriviScelta(t) {
  if (!t) return 'Nessun tratto scelto.';
  const testa = `${t.via}, ${numero(t.lunghezza_m)} m`;
  if (t.elenco) return `${t.elenco} vie, ${numero(t.lunghezza_m)} m. Se aggiungi, nascono ${t.pezzi.length} interventi, nei due sensi.`;
  // in «Modifica» e nelle ordinanze non c'è un elenco da cui togliere la via
  const dallElenco = elencoAttivo() ? '; se la via è in elenco, spegnila o toglila' : '';
  if (t.pezzi) return `${testa} in ${t.pezzi.length} pezzi (carreggiate o interruzioni). Per chiuderne solo una parte passa a «Tratto» e scegli A e B${dallElenco}. Se aggiungi tutto, nasce un intervento per pezzo, nei due sensi.`;
  // dai civici salvati, non da `origine`: vale anche per un tratto ripreso da un intervento
  if (t.estremi_civici) return `${testa}, ${t.civici}. In mappa la parte fra i civici; nel calcolo l’intervento vale per l’arco intero.`;
  if (t.esatto) return `${testa}, fra A e B. In mappa la parte fra A e B; nel calcolo l’intervento vale per l’arco intero.`;
  if (t.origine === 'punto') return `${testa}: un segmento, in genere da un incrocio al successivo. Controllalo in mappa.`;
  return `${testa} (${t.archi.length} archi). Il tratto arriva fino agli incroci: controllare A e B in mappa. Su strade a carreggiate separate può valere una sola carreggiata.`;
}

function proponiCapacita(sovrascrivi) {
  if (!tratto) { $('proposta-capacita').textContent = ''; return; }
  const corsie = tratto.archi.flatMap((a) => {
    const p = App.rete.features[App.perArco.get(a.arco_id)].properties;
    return [p.ca, p.cb].filter((n) => n > 0);
  });
  const max = Math.max(...corsie);
  const proposta = max > 1 ? Math.min(90, Math.round(((max - 1) / max) * 20) * 5) : 50;
  const daTenere = elencoAttivo() && capacitaScritta && $('capacita').value;
  if (sovrascrivi && !daSospeso && !daTenere) $('capacita').value = proposta;  // da un'ordinanza non si riempie da sé
  $('proposta-capacita').textContent = `Proposta ${proposta}% (${max > 1 ? `una corsia in meno su ${max}` : 'una sola corsia per senso'}). È un’ipotesi: le corsie in rete sono in gran parte predefinite.`;
}

/* I tre bottoni che fanno scegliere in mappa: uno solo alla volta è in attesa di un clic. */
const SCELTE = { scegli: 'Clic A e B in mappa', 'scegli-punto': 'Scegli con un clic', 'scegli-civici': 'Scegli i civici in mappa', disegna: 'Disegna in mappa', 'aggiungi-punto': 'Aggiungi segnaposto in mappa' };

/* Prepara la scelta del bottone `chi`; false se era già la sua e il clic serviva a interromperla. */
function preparaScelta(chi) {
  annullaVia();
  const stessa = Boolean(App.scelta) && App.chiScegli === chi;
  if (App.scelta) { fineScelta(''); mostraTratto(tratto); }
  if (stessa) return false;
  App.chiScegli = chi;
  mostraModo('evento');
  liberaMappa();
  chiudiVicine();
  App.mappa.getCanvas().style.cursor = 'crosshair';
  $(chi).textContent = chi === 'aggiungi-punto' ? 'Interrompi' : 'Interrompi la scelta';
  return true;
}

function fineScelta(testo) {
  App.scelta = null;
  App.chiScegli = null;
  App.mappa.getCanvas().style.cursor = '';
  Object.entries(SCELTE).forEach(([id, t]) => { $(id).textContent = t; });
  ripristinaPannello();
  disegnoInterrotto();
  if (testo !== undefined) messaggio(testo);
}

/* Un solo clic, senza aggancio alla rete: un palco può stare in una piazza o dentro un isolato. */
function iniziaPunto() {
  if (!preparaScelta('aggiungi-punto')) return;
  messaggio('Clicca in mappa dove mettere il segnaposto.');
  App.scelta = (p) => {
    evento.punti.push({ id: idNuovo(), tipo: $('punto-tipo').value, nome: $('punto-nome').value.trim(), lon: p.lng, lat: p.lat });
    $('punto-nome').value = '';
    fineScelta('Segnaposto inserito. Non cambia il calcolo; premi «Salva» per conservarlo.');
    modificato();
  };
}

/* La scelta attuale resta disegnata, senza A e B, come guida per i nuovi clic. */
function mostraGuida() {
  mostraTratto(tratto || guidaSospeso);
  marcatori.forEach((m) => m.remove());
  marcatori = [];
  mostraGuideCivici(null);  // le linee dai civici portano ad A e B: via insieme a loro
}

function iniziaScelta() {
  if (!preparaScelta('scegli')) return;
  let a = null;
  mostraGuida();
  messaggio('Clicca il primo punto (A) su una strada del comune.');
  App.scelta = async (p) => {
    const punto = [p.lng, p.lat];
    if (!a) {
      a = punto;
      marcatori = [marcatore(a, 'A')];
      messaggio('Ora clicca il secondo punto (B) sulla stessa via.');
      return;
    }
    App.scelta = () => {};
    const attesa = App.scelta;
    try {
      const esatto = document.querySelector('input[name="taglio"]:checked').value === 'esatto';
      const trovato = await api('tratto', 'POST', { a, b: punto, ...(esatto ? { taglio: true } : {}) });
      if (App.scelta !== attesa) return;  // nel frattempo la scelta è stata interrotta
      const t = esatto ? { ...trovato, esatto: true, civici: 'parte fra due punti scelti in mappa' } : trovato;
      const avviso = scegliInElenco(t);
      fineScelta(avviso || 'Tratto trovato. Controllalo in mappa, poi completa l’intervento.');
      // si apre da solo soltanto per la prima via: non deve interrompere chi compone l'elenco
      const [sola] = righeElenco;
      // col taglio no: «Strade vicine» ragiona sugli archi interi
      if (!esatto && elencoAttivo() && righeElenco.length === 1 && sola.accesa && !sola.voce.pezzi) apriVicine(tratto);
    } catch (e) {
      if (App.scelta !== attesa) return;
      fineScelta();
      mostraTratto(tratto);
      messaggio(e.message, true);
    }
  };
}

/* Un clic: il server riceve due volte lo stesso punto e restituisce un solo segmento. */
function sceltaSegmento() {
  if (!preparaScelta('scegli-punto')) return;
  mostraGuida();
  messaggio('Clicca sulla strada nel punto da chiudere.');
  const scelta = async (p) => {
    App.scelta = () => {};
    const attesa = App.scelta;
    try {
      const punto = [p.lng, p.lat];
      const t = await api('tratto', 'POST', { a: punto, b: punto });
      if (App.scelta !== attesa) return;  // nel frattempo la scelta è stata interrotta
      const avviso = scegliInElenco({ ...t, origine: 'punto' });
      fineScelta(avviso || 'Segmento trovato. Controllalo in mappa, poi completa l’intervento.');
    } catch (e) {
      if (App.scelta !== attesa) return;
      App.scelta = scelta;  // si può riprovare con un altro clic
      messaggio(e.message, true);
    }
  };
  App.scelta = scelta;
}

/* ---------- periodi ---------- */
function campo(etichetta, tipo, valore, cambia, nome) {
  const l = nuovo('label', etichetta, 'piccola');
  const i = nuovo('input');
  i.type = tipo;
  i.value = valore || '';
  if (nome) i.dataset.campo = nome;
  i.addEventListener('input', () => cambia(i.value));
  l.append(i);
  return l;
}

function disegnaPeriodi() {
  $('periodi').replaceChildren(...periodi.map((p, n) => {
    const box = nuovo('div', undefined, 'periodo');
    box.append(nuovo('strong', p.tipo === 'continuo' ? 'Continuo' : 'Ripetuto'));
    if (p.tipo === 'continuo') {
      box.append(campo('inizio', 'datetime-local', p.inizio, (v) => { p.inizio = v; }, 'inizio'),
        campo('fine', 'datetime-local', p.fine, (v) => { p.fine = v; }, 'fine'));
    } else {
      const orari = nuovo('div', undefined, 'riga');
      orari.append(campo('dalle ore', 'time', p.dalle, (v) => { p.dalle = v; }, 'dalle'),
        campo('alle ore', 'time', p.alle, (v) => { p.alle = v; }, 'alle'));
      const date = nuovo('div', undefined, 'riga');
      date.append(campo('dal giorno', 'date', p.dal, (v) => { p.dal = v; }, 'dal'),
        campo('al giorno', 'date', p.al, (v) => { p.al = v; }, 'al'));
      const settimana = nuovo('div', undefined, 'settimana');
      settimana.append(...GIORNI.map((g, k) => {
        const l = nuovo('label');
        const c = nuovo('input');
        c.type = 'checkbox';
        c.checked = p.giorni.includes(k);
        c.addEventListener('change', () => {
          p.giorni = c.checked ? [...p.giorni, k].sort() : p.giorni.filter((x) => x !== k);
        });
        l.append(c, g);
        return l;
      }));
      box.append(date, orari, settimana);
    }
    const x = nuovo('button', 'Togli periodo');
    x.type = 'button';
    x.addEventListener('click', () => { periodi.splice(n, 1); disegnaPeriodi(); });
    box.append(x);
    return box;
  }));
}

function aggiungiPeriodo(tipo) {
  togliSegno($('blocco-quando'));
  periodi.push(tipo === 'continuo' ? { tipo, inizio: '', fine: '' }
    : { tipo, dal: '', al: '', dalle: '', alle: '', giorni: [0, 1, 2, 3, 4, 5, 6] });
  disegnaPeriodi();
}

function descriviPeriodo(p) {
  const g = (s) => s.split('-').reverse().join('/');
  if (p.tipo === 'continuo') {
    const q = (s) => `${g(s.slice(0, 10))} ${s.slice(11, 16)}`;
    return `dal ${q(p.inizio)} al ${q(p.fine)}`;
  }
  const quali = p.giorni.length === 7 ? 'tutti i giorni' : p.giorni.map((k) => GIORNI[k]).join(', ');
  const ore = p.dalle === '00:00' && p.alle === '00:00' ? 'tutto il giorno' : `${p.dalle}–${p.alle}`;
  return `${quali} ${ore}, dal ${g(p.dal)} al ${g(p.al)}`;
}

/* ---------- interventi ---------- */
function svuotaEditore() {
  dimenticaModuloCivici();
  annullaVia();
  togliSegni($('scheda-evento'));
  daRiaprire = false;  // non è una scelta in mappa: il pannello resta com'è
  inModifica = null;
  daSospeso = null;
  guidaSospeso = null;
  $('testo-dove').textContent = '';
  periodi = [];
  $('velocita').value = '';
  $('capacita').value = '';
  $('motivo').value = '';
  capacitaScritta = false;
  $('tipo').value = 'chiusura_transito';
  $('senso').value = 'entrambi';
  $('campi-restringimento').hidden = true;
  $('titolo-editore').textContent = 'Nuovo intervento';
  $('salva-intervento').textContent = 'Aggiungi intervento';
  fineScelta();
  svuotaElenco();
  ipotesi.editorDa = null;
  azzeraDisegno();
  impostaTratto(null);
  disegnaPeriodi();
}

/* Un tratto ripreso da un intervento chiede di nuovo i posti al server: negli eventi salvati prima non ci sono
   e dopo una rigenerazione dei dati sarebbero superati. Vale anche se l'intervento è già stato salvato. */
async function completaPosti(t) {
  if (!App.completa || !t || t.pezzi) return;
  let posti;
  try {
    // con una parte di arco «via» non va bene: riceve i soli archi e darebbe i posti di quelli interi
    posti = unisciPosti(t.archi.some((a) => a.da != null)
      ? [(await api('posti', 'POST', { archi: t.archi })).posti]
      : (await api('via', 'POST', { archi: t.archi.map((a) => a.arco_id) })).voci.map((v) => v.posti));
  } catch { return; }  // resta il dato salvato, o «non calcolati»
  if (!posti) return;
  t.posti = posti;
  const salvati = evento.interventi.filter((iv) => iv.tratto === t.archi && JSON.stringify(iv.posti) !== JSON.stringify(posti));
  if (!salvati.length) return;
  salvati.forEach((iv) => { iv.posti = posti; });
  modificato();
}

/* Come completaPosti, per una voce appena entrata nella bozza. */
function completaVoce(voce) {
  completaPosti(voce).then(() => {
    // con più righe la bozza è una somma: va rifatta coi posti appena arrivati. Se è la voce stessa li ha già.
    // Si rifanno i soli dati: vie e comandi non cambiano, e un ridisegno toglierebbe il segnaposto A di una scelta in corso.
    if (elencoAttivo() && tratto !== voce && righeElenco.some((r) => r.voce === voce && r.accesa)) {
      tratto = bozzaDaRighe(righeElenco);
    }
  });
}

/* {motivo} se il campo è compilato, altrimenti niente: un intervento senza motivo non ha il campo. */
const motivoScritto = () => ($('motivo').value.trim() ? { motivo: $('motivo').value.trim() } : {});

function salvaIntervento() {
  if (modalita === 'disegno') { salvaDisegno(); return; }
  if (!segnala(problemiBozza())) return;
  const comune = { tipo: $('tipo').value, senso: $('senso').value, ...motivoScritto() };
  if (comune.tipo === 'restringimento') {
    const cap = $('capacita').value, vel = $('velocita').value;
    if (cap) comune.capacita_residua = Number(cap);
    if (vel) comune.velocita = Number(vel);
  }
  // una scelta in più pezzi diventa un intervento per pezzo; il primo conserva l'id di quello modificato
  const nuovi = (tratto.pezzi || [tratto]).map((v, n) => ({ id: (n === 0 && inModifica) || idNuovo(), ...comune,
    via: v.via, lunghezza_m: v.lunghezza_m, civici: v.civici, posti: v.posti, tratto: v.archi,
    estremi_civici: v.estremi_civici, ...(v.esatto ? { esatto: true } : {}), periodi: structuredClone(periodi) }));
  const k = evento.interventi.findIndex((x) => x.id === inModifica);
  if (k >= 0) evento.interventi.splice(k, 1, ...nuovi); else evento.interventi.push(...nuovi);
  const quanti = nuovi.length;
  // le vie spente restano in elenco; si guarda prima che svuotaEditore chiuda «Modifica» e ordinanza
  const restano = elencoAttivo() ? soloSpente(righeElenco) : [];
  if (daSospeso) {
    evento.in_sospeso = evento.in_sospeso.filter((x) => x.id !== daSospeso);
    // i tratteggi rimasti riprendono tipo e date come sono stati inseriti, non com'erano nell'ordinanza
    if (ipotesi.origine) ipotesi.origine = { via: ipotesi.origine.via, ...comune, periodi: structuredClone(periodi) };
  }
  svuotaEditore();
  righeElenco = restano;
  aggiornaElenco();
  modificato();
  $('cerca-via').value = '';
  messaggio(`${quanti === 1 ? 'Intervento inserito' : `${quanti} interventi inseriti`}. Puoi aggiungerne altri, anche su altre vie.`);
}

/* La bozza ripresa da un intervento. `archi` è lo stesso elenco, non una copia: così completaPosti ritrova l'intervento. */
const trattoDi = (iv) => ({ via: iv.via, lunghezza_m: iv.lunghezza_m, civici: iv.civici, posti: iv.posti, archi: iv.tratto,
  estremi_civici: iv.estremi_civici, esatto: iv.esatto });

/* false se si è rinunciato per non perdere l'elenco delle vie: in quel caso non cambia nulla. */
function modifica(iv, copia) {
  if (!confermaPerditaElenco()) return false;
  svuotaEditore();
  lasciaDisegno();
  mostraModo('evento');
  apriPannello('sx', true);  // da mappa il pannello può essere chiuso; prima di inquadrare
  inModifica = copia ? null : iv.id;
  $('tipo').value = iv.tipo;
  $('senso').value = iv.senso;
  $('campi-restringimento').hidden = iv.tipo !== 'restringimento';
  periodi = structuredClone(iv.periodi);
  $('motivo').value = iv.motivo || '';
  chiudiVicine();
  const voce = trattoDi(iv);
  scegliInElenco(voce);  // la copia entra in elenco; in «Modifica» sostituisce la bozza
  if (copia) righeElenco = righeElenco.map((r) => ({ ...r, copiata: true }));
  completaVoce(voce);
  $('capacita').value = iv.capacita_residua ?? '';
  capacitaScritta = $('capacita').value !== '';
  $('velocita').value = iv.velocita ?? '';
  disegnaPeriodi();
  if (!copia) {
    $('titolo-editore').textContent = 'Modifica intervento';
    $('salva-intervento').textContent = 'Aggiorna intervento';
  }
  inquadra(iv.tratto.map((a) => App.perArco.get(a.arco_id)));
  apriPasso($('editore'));
  $('editore').scrollIntoView({ block: 'start' });
  return true;
}

function bottone(testo, azione) {
  const b = nuovo('button', testo);
  b.type = 'button';
  b.addEventListener('click', azione);
  return b;
}

function eliminaIntervento(id) {
  evento.interventi = evento.interventi.filter((x) => x.id !== id);
  if (inModifica === id) svuotaEditore();
  modificato();
}

/* «Modifica» e «Duplica» di un intervento nel popup della mappa; per toglierlo c'è la sua casella. */
function comandiScheda(iv, apri) {
  const comando = (testo, copia) => {
    const b = bottone(testo, () => apri(iv, copia));
    b.setAttribute('aria-label', `${testo}: ${TIPI[iv.tipo]}, ${iv.via}`);
    return b;
  };
  const riga = nuovo('div', undefined, 'riga comandi-scheda');
  riga.append(comando('Modifica', false), comando('Duplica', true));
  return riga;
}

/* A campo vuoto vale la causa dell'evento: il segnaposto lo dice. */
function mostraCausaNelMotivo() {
  const causa = motivoCausa(evento.causa);
  $('motivo').placeholder = causa ? `se vuoto: ${causa}` : 'es. lavori alla rete idrica';
}

function disegnaEvento() {
  $('nome').value = evento.nome;
  $('causa').value = evento.causa;
  mostraCausaNelMotivo();
  const disegni = (evento.disegni || []).map(rigaDisegno);
  $('elenco-interventi').replaceChildren(...(evento.interventi.length || disegni.length ? [...evento.interventi.map((iv) => {
    const li = nuovo('li');
    const extra = iv.tipo === 'restringimento'
      ? ` (${[iv.capacita_residua && `capacità ${iv.capacita_residua}%`, iv.velocita && `max ${iv.velocita} km/h`].filter(Boolean).join(', ')})` : '';
    const riga = nuovo('div', undefined, 'riga');
    riga.append(bottone('Modifica', () => modifica(iv, false)), bottone('Duplica', () => modifica(iv, true)),
      bottone('Elimina', () => eliminaIntervento(iv.id)));
    const perche = motivoDi(iv, evento.causa);
    li.append(nuovo('strong', `${TIPI[iv.tipo]}${extra}`),
      ...(perche ? [nuovo('div', `Motivo: ${perche}`)] : []),
      nuovo('div', [`${iv.via}, ${numero(iv.lunghezza_m)} m, ${SENSI[iv.senso]}`, iv.civici].filter(Boolean).join(', ')),
      ...(contaPosti(iv) ? [nuovo('div', testoPosti(iv.posti), 'posti tenue')] : []),
      ...(iv.avvisi || []).map((a) => nuovo('div', a, 'motivo')),
      ...iv.periodi.map((p) => nuovo('div', descriviPeriodo(p), 'tenue')), riga);
    return li;
  }), ...disegni] : [nuovo('li', 'Nessun intervento.', 'tenue')]));
  $('elenco-punti').replaceChildren(...evento.punti.map((p) => {
    const li = nuovo('li');
    li.append(nuovo('span', `${ICONE_PUNTO[p.tipo]} ${titoloPunto(p)} `), bottone('Elimina', () => {
      evento.punti = evento.punti.filter((x) => x.id !== p.id);
      modificato();
    }));
    return li;
  }));
  const primo = nuovo('option', 'oppure riusa un tratto…');
  primo.value = '';
  $('riusa').closest('.riga').hidden = !evento.interventi.length;
  $('riusa').replaceChildren(primo, ...evento.interventi.map((iv) => {
    const o = nuovo('option', `${iv.via} (${numero(iv.lunghezza_m)} m, ${TIPI[iv.tipo].toLowerCase()})`);
    o.value = iv.id;
    return o;
  }));
  $('festivi').replaceChildren(...evento.festivi.map((d) => {
    const li = nuovo('li');
    li.append(bottone(`${d.split('-').reverse().join('/')} ✕`, () => {
      evento.festivi = evento.festivi.filter((x) => x !== d);
      modificato();
    }));
    return li;
  }));
  disegnaSospesi();
  disegnaCandidati(tratto);  // un intervento tolto o aggiunto cambia quali tratteggi restano in vista
  aggiornaInterventi();
  aggiornaRiassunti();
}

/* `senzaVicine`: non ridisegna «Strade vicine», quando la modifica arriva da un campo che si sta scrivendo lì. */
function modificato({ senzaVicine = false } = {}) {
  $('conferma').hidden = true;
  mostraModo('evento');
  disegnaEvento();
  if (!senzaVicine) disegnaVicine();
  regolaVicineSpente();
  controllaSuperato();
}

/* ---------- archivio e calcolo ---------- */
async function elencoSalvati() {
  const voci = await api('eventi');
  const primo = nuovo('option', voci.length ? 'eventi salvati…' : 'nessun evento salvato');
  primo.value = '';
  $('salvati').replaceChildren(primo, ...voci.map((v) => {
    const o = nuovo('option', v.nome);
    o.value = v.id;
    return o;
  }));
}

function durata(secondi) {
  if (secondi < 90) return 'circa un minuto';
  const m = Math.round(secondi / 60);
  return m < 90 ? `circa ${m} minuti` : `circa ${decimale(Math.round(m / 6) / 10)} ore`;
}

async function preparaCalcolo() {
  $('conferma').hidden = true;
  if (!segnala(problemiEvento())) return;
  const p = await api('piano', 'POST', { evento });
  const quante = (n, uno, molti) => `${decimale(n)} ${n === 1 ? uno : molti}`;
  const righe = [`${quante(p.ore, 'ora', 'ore')} di interventi su ${quante(p.giorni, 'giorno', 'giorni')}, ${quante(p.combinazioni, 'situazione diversa', 'situazioni diverse')}.`,
    p.assegnazioni_da_fare ? `Assegnazioni da calcolare: ${p.assegnazioni_da_fare}, ${durata(p.secondi_stimati)} (stima: i tempi variano con la fascia).`
      : 'Tutti i calcoli sono già in memoria: risultato quasi immediato.'];
  if (p.serve_prova_sosta) righe.push('Include la prova che stabilisce se un solo divieto di sosta ha effetti leggibili: il numero può diminuire.');
  if (p.sovrapposizioni.length) righe.push(`Attenzione: su ${p.sovrapposizioni.length} archi ci sono interventi sovrapposti. Prevale la chiusura, poi il restringimento più forte, poi il divieto di sosta.`);
  const esclusi = (evento.disegni || []).filter((d) => !agganciato(d)).length;
  if (esclusi) righe.push(`Tratti disegnati a mano senza strade confermate, esclusi dal calcolo: ${esclusi}.`);
  $('testo-piano').textContent = righe.join(' ');
  $('conferma').hidden = false;
}

async function segui() {
  const id = lavoro;
  $('avanzamento').hidden = false;
  $('calcola').disabled = true;
  try {
    while (lavoro === id) {
      const s = await api(`calcoli/${id}`);
      if (s.stato === 'in_corso') {
        $('barra').max = Math.max(1, s.totali);
        $('barra').value = s.fatte;
        $('passo').textContent = `${s.fatte} di ${s.totali} assegnazioni · ${s.passo}`;
        await new Promise((ok) => setTimeout(ok, 2000));
        continue;
      }
      if (s.stato === 'errore') throw new Error(s.errore);
      if (s.stato === 'finito') {
        await elencoRisultati(s.evento_id);
        if (s.errori && s.errori.length) messaggio(`Calcolo finito con errori, alcuni momenti non sono calcolati: ${s.errori.join('; ')}`, true);
        else messaggio('Calcolo finito.');
      }
      break;
    }
  } finally {
    if (lavoro === id) lavoro = null;
    $('avanzamento').hidden = true;
    $('calcola').disabled = false;
  }
}

/* Mette in lavorazione un evento arrivato da un salvataggio o da un file. */
function mettiInLavorazione(altro) {
  const precedente = evento;
  evento = { ...eventoVuoto(), ...altro };
  try {
    azzeraVicine();
    mostraCandidati([]);
    svuotaEditore();
    modificato();
  } catch (e) {  // un evento che non si riesce a disegnare non deve restare al posto di quello aperto
    evento = precedente;
    modificato();
    throw e;
  }
  apriPasso($('passo-interventi'));
  inquadraTutto(evento.interventi.flatMap((iv) => iv.tratto.map((a) => App.perArco.get(a.arco_id))), (evento.disegni || []).map((d) => d.linea));
}

async function scaricaFile() {
  if (!evento.interventi.length && !evento.disegni?.length) throw new Error('Non c’è ancora nessun intervento da scaricare.');
  const { testoFile } = await import('./strade/file-evento.js');
  const link = nuovo('a');
  link.href = URL.createObjectURL(new Blob([testoFile(evento)], { type: 'application/json' }));
  link.download = `${evento.nome.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'evento'}.evento.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  messaggio(tratto ? 'File scaricato, senza l’intervento ancora in compilazione.' : 'File scaricato.');
}

/* Se il file non va bene, l'evento aperto resta com'è. */
async function apriFile(file) {
  const { leggiFile } = await import('./strade/file-evento.js');
  if (file.size > 8_000_000) throw new Error('il file è troppo grande');
  const letto = leggiFile(await file.text(), (id) => App.perArco.has(id));
  if ((evento.interventi.length || evento.disegni?.length || evento.in_sospeso?.length || tratto || righeElenco.length || disegnoDaPerdere())
    && !window.confirm('Aprire il file? Prende il posto dell’evento aperto: le modifiche non salvate si perdono.')) return;
  fineScelta('');
  mettiInLavorazione(letto);
  const disegnati = letto.disegni.length ? ` e ${letto.disegni.length} disegni` : '';
  messaggio(`Aperto «${letto.nome}»: ${letto.interventi.length} interventi${disegnati}. Non è ancora salvato.`);
}

function avviaEvento() {
  const prova = (f) => async (...a) => {
    try { messaggio(''); await f(...a); } catch (e) { messaggio(e.message, true); }
  };
  $('nome').addEventListener('input', (e) => { evento.nome = e.target.value; $('conferma').hidden = true; aggiornaRiassunti(); disegnaTitoloInfo(); });
  $('causa').addEventListener('change', (e) => {
    evento.causa = e.target.value;
    mostraCausaNelMotivo();
    aggiornaInterventi();  // legenda e schede mostrano la causa
  });
  $('tipo').addEventListener('change', (e) => {
    mostraCampiRestringimento();
    if (e.target.value === 'restringimento' && !$('capacita').value) proponiCapacita(true);
  });
  $('capacita').addEventListener('input', (e) => { capacitaScritta = e.target.value !== ''; });
  $('scegli').addEventListener('click', iniziaScelta);
  $('scegli-punto').addEventListener('click', sceltaSegmento);
  $('aggiungi-punto').addEventListener('click', iniziaPunto);
  $('riusa').addEventListener('change', (e) => {
    const iv = evento.interventi.find((x) => x.id === e.target.value);
    e.target.value = '';
    if (!iv) return;
    annullaVia();
    fineScelta('');
    chiudiVicine();
    const voce = trattoDi(iv);
    const avviso = scegliInElenco(voce);
    if (avviso) messaggio(avviso);
    completaVoce(voce);
  });
  document.querySelectorAll('[data-periodo]').forEach((b) => b.addEventListener('click', () => aggiungiPeriodo(b.dataset.periodo)));
  $('salva-intervento').addEventListener('click', prova(salvaIntervento));
  $('annulla-intervento').addEventListener('click', () => { svuotaEditore(); messaggio(''); });
  $('aggiungi-festivo').addEventListener('click', () => {
    const d = $('festivo').value;
    if (d && !evento.festivi.includes(d)) { evento.festivi = [...evento.festivi, d].sort(); modificato(); }
  });
  $('nuovo').addEventListener('click', () => { evento = eventoVuoto(); azzeraVicine(); mostraCandidati([]); svuotaEditore(); modificato(); apriPasso($('passo-evento')); messaggio(''); });
  $('apri').addEventListener('click', prova(async () => {
    if (!$('salvati').value) return;
    mettiInLavorazione(await api(`eventi/${$('salvati').value}`));
  }));
  $('scarica-file').addEventListener('click', prova(scaricaFile));
  $('apri-file').addEventListener('click', () => $('scelta-file').click());
  $('scelta-file').addEventListener('change', prova(async (e) => {
    const file = e.target.files[0];
    e.target.value = '';  // lo stesso file si può riaprire
    if (file) await apriFile(file);
  }));
  $('elimina-salvato').addEventListener('click', prova(async () => {
    const id = $('salvati').value;
    if (!id || !window.confirm('Eliminare l’evento salvato?')) return;
    await api(`eventi/${id}`, 'DELETE');
    await elencoSalvati();
  }));
  const salva = async () => {
    const salvato = await api('eventi', 'POST', { evento });
    evento.id = salvato.id;
    await elencoSalvati();
  };
  $('salva-evento').addEventListener('click', prova(async () => {
    if (!segnala(problemiEvento().filter((p) => p.el === $('nome')))) return;
    await salva();
    messaggio(tratto ? 'Evento salvato, senza l’intervento ancora in compilazione.' : 'Evento salvato.');
  }));
  $('calcola').addEventListener('click', prova(preparaCalcolo));
  $('rinuncia').addEventListener('click', () => { $('conferma').hidden = true; });
  $('avvia').addEventListener('click', prova(async () => {
    $('conferma').hidden = true;
    await salva();
    const r = await api('calcoli', 'POST', { evento });
    lavoro = r.lavoro;
    await segui();
  }));
  $('ferma').addEventListener('click', prova(async () => {
    const id = lavoro;
    lavoro = null;
    if (id) await api(`calcoli/${id}`, 'DELETE');
    $('avanzamento').hidden = true;
    $('calcola').disabled = false;
    messaggio('Calcolo annullato. Le assegnazioni già finite restano in memoria.');
  }));

  avviaVicine();
  avviaScelta();
  avviaCampi();
  avviaTratteggi();
  avviaDisegni();
  if (App.calcolo) avviaImporta();  // le ordinanze si traducono solo col server
  else ['calcola', 'conferma', 'avanzamento'].forEach((id) => { $(id).hidden = true; });
  svuotaEditore();
  disegnaEvento();
  elencoSalvati().catch((e) => messaggio(e.message, true));
  if (!App.calcolo) return;
  // un calcolo avviato prima di ricaricare la pagina viene ripreso
  api('stato').then((s) => { if (s.lavoro) { lavoro = s.lavoro; return segui(); } return null; })
    .catch((e) => messaggio(e.message, true));
}
