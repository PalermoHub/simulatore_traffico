'use strict';
/* Le ipotesi di un’ordinanza, applicate solo con un clic: i nomi proposti («Usa …») e i tratti tratteggiati.
   In testa le funzioni pure. */

/* La voce grezza con i nomi scelti al posto di quelli scritti; l’originale non cambia. */
function applicaNomi(origine, scelte) {
  const cambia = (x) => (typeof x === 'string' && Object.hasOwn(scelte, x.trim()) ? scelte[x.trim()] : x);
  const out = { ...origine, via: cambia(origine.via) };
  if (Array.isArray(origine.tra)) out.tra = origine.tra.map(cambia);
  return out;
}

const avvisiNomi = (scelte) => Object.entries(scelte).map(([scritto, scelto]) => `nome corretto da te: «${scritto}» → «${scelto}»`);

/* La risposta del server alla voce corretta. Il server numera ogni volta da «o1»: i pronti prendono un
   identificativo nuovo, la voce ancora in sospeso tiene il suo (lo usano «Completa» e «Scarta»). */
function esitoConferma(voce, risposta, avvisi, nuovoId) {
  const conAvvisi = (x) => ({ ...x, avvisi: [...(x.avvisi || []), ...avvisi] });
  const [resta] = risposta.in_sospeso;
  return { pronti: risposta.pronti.map((p) => ({ ...conAvvisi(p), id: nuovoId() })),
    sospesa: resta ? { ...conAvvisi(resta), id: voce.id } : null };
}

/* Più pezzi in una scelta sola, nella forma che l'editor usa per un'intera via. */
function sommaPezzi(pezzi, via) {
  if (!pezzi.length) return null;
  if (pezzi.length === 1) return pezzi[0];
  return { via, pezzi, lunghezza_m: pezzi.reduce((s, p) => s + p.lunghezza_m, 0),
    posti: unisciPosti(pezzi.map((p) => p.posti)), archi: pezzi.flatMap((p) => p.archi) };
}

const pezziDi = (voce) => (voce ? voce.pezzi || [voce] : []);

/* `base` più i pezzi presi dai tratteggi, che prendono il nome della via; uno già compreso non si ripete. */
function componiScelta(base, accesi, via) {
  const pezzi = pezziDi(base);
  const visti = new Set(pezzi.map((p) => chiaveParti(p.archi)));
  const nuovi = accesi.flatMap(pezziDi).filter((p) => !visti.has(chiaveParti(p.archi))).map((p) => ({ ...p, via }));
  return nuovi.length ? sommaPezzi([...pezzi, ...nuovi], via) : base;
}

/* La scelta senza i pezzi che stanno tutti negli archi di `tolto`. */
function senzaPezzo(scelta, tolto) {
  const archi = new Set(tolto.archi.map((a) => a.arco_id));
  return sommaPezzi(pezziDi(scelta).filter((p) => !p.archi.every((a) => archi.has(a.arco_id))), scelta.via);
}

/* Solo in un editore vuoto un tratteggio può portare tipo e date: altrimenti cancellerebbe quelli scritti. */
const editorLibero = ({ tratto: t, righe, periodi: quando, inModifica: modifica, tipo, capacita, velocita, motivo }) => !t
  && !righe.length && !quando.length && !modifica && (!tipo || tipo === 'chiusura_transito') && !capacita && !velocita && !motivo;

/* ---------- i nomi: pulsanti «Usa …» ---------- */
// per voce: {scelte, attesa}. Con un altro evento le voci sono altri oggetti e le scelte si perdono da sé
const sceltiPerVoce = new WeakMap();

function bottoniNomi(v) {
  if (!App.calcolo || !v.nomi_dubbi?.length || !v.origine) return [];  // le voci salvate prima non li hanno
  const stato = sceltiPerVoce.get(v) || { scelte: {}, attesa: false };
  sceltiPerVoce.set(v, stato);
  return v.nomi_dubbi.map((d) => {
    const gruppo = nuovo('div', undefined, 'riga nomi-dubbi');
    gruppo.setAttribute('role', 'group');
    gruppo.setAttribute('aria-label', `Nome per «${d.scritto}»`);
    gruppo.append(...d.proposte.map((proposta) => {
      const b = bottone(`Usa «${proposta}»`, () => {
        stato.scelte[d.scritto] = proposta;
        disegnaSospesi();
        if (v.nomi_dubbi.every((x) => stato.scelte[x.scritto])) confermaNomi(v, stato);
      });
      b.setAttribute('aria-pressed', String(stato.scelte[d.scritto] === proposta));
      b.disabled = stato.attesa;
      return b;
    }));
    return gruppo;
  });
}

/* La voce corretta si traduce di nuovo da sola, con lo stesso percorso del caricamento. */
async function confermaNomi(v, stato) {
  const diAllora = evento;
  stato.attesa = true;
  disegnaSospesi();
  messaggio('Cerco il tratto con i nomi scelti…');
  try {
    const r = await api('ordinanza', 'POST', { ordinanza: { formato: FORMATO_ORDINANZA,
      nome: evento.nome || 'conferma', interventi: [applicaNomi(v.origine, stato.scelte)] } });
    // nel frattempo l'evento può essere un altro, o la voce scartata o completata
    if (evento !== diAllora || !evento.in_sospeso.includes(v)) return;
    const { pronti, sospesa } = esitoConferma(v, r, avvisiNomi(stato.scelte), idNuovo);
    const aperta = daSospeso === v.id;
    const posto = evento.in_sospeso.indexOf(v);
    evento.in_sospeso.splice(posto, 1, ...(sospesa ? [sospesa] : []));
    evento.interventi.push(...pronti);
    if (aperta && !sospesa) { mostraCandidati([]); svuotaEditore(); }
    modificato();
    if (aperta && sospesa) completaSospeso(sospesa);
    if (pronti.length) inquadra(pronti.flatMap((iv) => iv.tratto.map((a) => App.perArco.get(a.arco_id))));
    messaggio(pronti.length ? `Nomi confermati. Interventi aggiunti: ${pronti.length}. Controllali in mappa.`
      : `Nomi confermati, ma la voce resta «Da completare»: ${sospesa.motivi.join('; ') || 'scegli il tratto'}.`);
  } catch (e) {
    messaggio(e.message, true);
  } finally {
    stato.attesa = false;
    if (evento === diAllora) disegnaSospesi();
  }
}

/* ---------- i tratteggi ---------- */
// `origine`: {via, tipo, periodi, capacita_residua, velocita} della voce da cui vengono i tratti dubbi
const ipotesi = { pezzi: [], origine: null, voci: [], attesa: new Set(), editorDa: null, accese: new Set() };

/* I tratti dubbi di un'ordinanza restano in mappa anche dopo aver aggiunto la voce o uno di loro:
   li cancellano un altro evento o lo «Scarta» della voce aperta, e li sostituisce un'altra «Completa». */
function mostraCandidati(pezzi, origine = null) {
  Object.assign(ipotesi, { pezzi, origine, voci: [], attesa: new Set(), editorDa: null });
  disegnaCandidati(tratto);
}

const archiDi = (voce) => new Set((voce?.archi || []).map((a) => a.arco_id));

/* Un pezzo che è nella scelta diventa invisibile (sotto si vede la linea continua), ma resta cliccabile. */
function disegnaCandidati(scelta) {
  const sorgente = App.mappa && App.mappa.getSource('candidati');
  if (!sorgente) return;
  const scelti = archiDi(scelta);
  const nellEvento = new Set(evento.interventi.flatMap((iv) => iv.tratto.map((a) => a.arco_id)));
  ipotesi.accese = new Set();
  const features = ipotesi.pezzi.flatMap((p, k) => {
    const acceso = p.archi.every((a) => scelti.has(a.arco_id));
    if (acceso) ipotesi.accese.add(k);
    const coperto = acceso || p.archi.every((a) => nellEvento.has(a.arco_id));
    return p.archi.map(geometria).filter((c) => c.length).map((c) => ({ type: 'Feature',
      properties: { k, acceso: coperto }, geometry: { type: 'LineString', coordinates: c } }));
  });
  sorgente.setData({ type: 'FeatureCollection', features });
}

/* I candidati non hanno civici né posti: si chiedono al primo clic. */
async function vocePezzo(k) {
  if (!ipotesi.voci[k]) {
    const p = ipotesi.pezzi[k];
    const { voci } = await api('via', 'POST', { archi: p.archi.map((a) => a.arco_id) });
    const via = ipotesi.origine?.via || voci[0].via;
    const pezzi = voci.map((x) => ({ ...x, via, daIpotesi: true }));
    ipotesi.voci[k] = sommaPezzi(pezzi, via);
    if (pezzi.length > 1) ipotesi.voci[k].daIpotesi = true;
  }
  return ipotesi.voci[k];
}

/* I pezzi presi dai tratteggi restano quando si sceglie un'altra base. */
const accesiDi = (scelta) => pezziDi(scelta).filter((p) => p.daIpotesi);

function riprendiDaOrigine() {
  const o = ipotesi.origine;
  if (!o) return;
  if (o.tipo) $('tipo').value = o.tipo;
  $('campi-restringimento').hidden = $('tipo').value !== 'restringimento';
  periodi = structuredClone(o.periodi || []);
  disegnaPeriodi();
  $('capacita').value = o.capacita_residua ?? '';
  capacitaScritta = $('capacita').value !== '';
  $('velocita').value = o.velocita ?? '';
  $('motivo').value = o.motivo || '';
}

async function usaPezzo(k) {
  const pezzi = ipotesi.pezzi, aperta = daSospeso;
  const togli = Boolean(aperta) && ipotesi.accese.has(k);
  if (togli) {
    impostaTratto(senzaPezzo(tratto, pezzi[k]));
    messaggio('Pezzo tolto dalla scelta.');
    return;
  }
  if (ipotesi.attesa.has(k)) return;  // un doppio clic vale uno
  ipotesi.attesa.add(k);
  try {
    const voce = await vocePezzo(k);
    // nel frattempo: altra voce, altri tratteggi, «Modifica» o un'altra scelta in mappa
    if (pezzi !== ipotesi.pezzi || aperta !== daSospeso || inModifica || App.scelta) return;
    mostraModo('evento');
    apriPannello('sx', true);
    if (aperta) {
      impostaTratto(componiScelta(tratto, [voce], ipotesi.origine?.via || voce.via));
      messaggio('Pezzo aggiunto alla scelta. Un altro clic sulla linea lo toglie.');
    } else {
      let avviso = null;
      if (editorLibero({ tratto, righe: righeElenco, periodi, inModifica,
        tipo: $('tipo').value, capacita: $('capacita').value, velocita: $('velocita').value,
        motivo: $('motivo').value })) {
        riprendiDaOrigine();
        ipotesi.editorDa = ipotesi.origine;
      } else if (ipotesi.editorDa !== ipotesi.origine) {
        avviso = 'Controlla tipo e date: il pezzo si aggiunge alla compilazione in corso.';
      }
      const doppio = scegliInElenco(voce);
      messaggio([doppio, avviso].filter(Boolean).join(' ')
        || 'Pezzo in elenco, con tipo e date della voce. Controllali, poi aggiungi l’intervento.');
    }
    apriPasso($('editore'));
  } catch (e) {
    messaggio(e.message, true);
  } finally {
    ipotesi.attesa.delete(k);
  }
}

function tratteggioNelPunto(punto) {
  if (!ipotesi.pezzi.length || App.modo !== 'evento' || inModifica || modalita === 'disegno') return null;
  const q = [[punto.x - 5, punto.y - 5], [punto.x + 5, punto.y + 5]];
  const f = App.mappa.queryRenderedFeatures(q, { layers: ['candidati'] })[0];
  if (!f) return null;
  const { k } = f.properties;
  // un pezzo già nell'evento lascia il clic alla scheda dell'intervento, che lo dice; resta cliccabile se è nella scelta
  const nellEvento = new Set(evento.interventi.flatMap((iv) => iv.tratto.map((a) => a.arco_id)));
  return !ipotesi.accese.has(k) && ipotesi.pezzi[k].archi.every((a) => nellEvento.has(a.arco_id)) ? null : k;
}

/* Vero se il clic era su un tratteggio ed è stato usato. */
function clicCandidato(e) {
  const k = tratteggioNelPunto(e.point);
  if (k === null) return false;
  usaPezzo(k);
  return true;
}

function avviaTratteggi() {
  const m = App.mappa;
  m.on('mouseenter', 'candidati', () => { if (!App.scelta && !inModifica) m.getCanvas().style.cursor = 'pointer'; });
  m.on('mouseleave', 'candidati', () => { if (!App.scelta) m.getCanvas().style.cursor = ''; });
}

if (typeof module !== 'undefined') {
  module.exports = { applicaNomi, avvisiNomi, esitoConferma, componiScelta, senzaPezzo, editorLibero };
}
