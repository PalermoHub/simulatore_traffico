'use strict';
/* Modalità «Civici»: la parte di una via fra due numeri civici (data/civici.json, ANNCSU).
   In testa le funzioni pure, poi il modulo in «Cosa chiudi?». La posizione viene dalle coordinate, mai dai numeri. */

const CAPI_CIVICI = { dal: 'di partenza', al: 'di arrivo' };

/* Posizione, nell'elenco ANNCSU, della via che in rete si chiama `nomeRete`; null se il nome non coincide. */
function viaAnncsu(dati, nomeRete) {
  const cercato = piano(nomeRete);
  const k = dati.vie.findIndex((v) => piano(v) === cercato);
  return k < 0 ? null : k;
}

/* I civici di una via, ordinati per numero. `zona` è [circoscrizione, quartiere, UPL]. */
function puntiVia(dati, indiceAnncsu) {
  return dati.civici.filter((c) => c[3] === indiceAnncsu)
    .map(([lon, lat, n, , z]) => ({ n, lon, lat, zona: dati.zone[z] }))
    .sort((a, b) => a.n.localeCompare(b.n, 'it', { numeric: true }));
}

/* «12 a», «12a» e «12/A» sono lo stesso numero; fra due cifre la barra resta, così «13/1» non è «131». */
function chiaveCivico(testo) {
  return testo.trim().toUpperCase().replace(/[\s/]+/g, '/')
    .replace(/(\d)\/(?=\p{L})/gu, '$1').replace(/(\p{L})\/(?=\d)/gu, '$1');
}

function trovaCivico(punti, testo) {
  const cercato = chiaveCivico(testo);
  return cercato ? punti.filter((p) => chiaveCivico(p.n) === cercato) : [];
}

/* «quartiere · UPL» per scegliere fra i punti con lo stesso numero; le voci uguali si numerano. */
function etichetteCivici(punti) {
  const testi = punti.map((p) => [p.zona[1], p.zona[2]].filter(Boolean).join(' · ') || 'territorio non disponibile');
  return testi.map((t, k) => (testi.indexOf(t) === testi.lastIndexOf(t) ? t
    : `${t} (${testi.slice(0, k + 1).filter((x) => x === t).length})`));
}

/* Quanto distano i civici dalla strada; se non è stato scelto l'arco più vicino, lo dice. */
function messaggioCivici(dal, al, proiezioni) {
  const [a, b] = proiezioni;
  const altri = [dal, al].map((c, k) => {
    const { distanza_m: scelta, minima_m: minima } = proiezioni[k];
    return scelta > minima
      ? ` Per il civico ${c.n} non è stato scelto l’arco più vicino (${scelta} m invece di ${minima} m): controlla la carreggiata.` : '';
  });
  return `Civico ${dal.n} a ${a.distanza_m} m dalla strada, civico ${al.n} a ${b.distanza_m} m.${altri.join('')}`;
}

/* Il numero civico sotto il puntatore, con coordinate e nome della via in rete; `nomeRete` è null
   se la via dei civici in mappa ha un altro nome. */
function civicoCliccato(punto) {
  const f = App.mappa.queryRenderedFeatures(punto, { layers: ['civici'] })[0];
  if (!f) return null;
  const { n, via } = f.properties;
  const [lon, lat] = f.geometry.coordinates;
  const inRete = vieInRete().find((v) => piano(v.nome) === piano(via));
  return { n, via, lon, lat, nomeRete: inRete ? inRete.nome : null };
}

/* Perché i numeri non si possono cliccare, se non si vedono; altrimenti null. */
function aiutoCivici() {
  if (!civiciAccesi) return 'Accendi «Numeri civici in mappa» in Opzioni.';
  return App.mappa.getZoom() < ZOOM_CIVICI ? 'Avvicina la mappa per vedere i numeri civici.' : null;
}

/* ---------- il modulo ---------- */
/* La via a cui i campi si riferiscono: {nome (in rete), dati, viaCivici (nome ANNCSU), punti, errore}.
   Ogni scelta crea un oggetto nuovo: una lettura arrivata tardi si riconosce perché non è più questo. */
let moduloCivici = null;

function riempiElencoCivici(punti) {
  $('civ-elenco').replaceChildren(...[...new Set(punti.map((p) => p.n))].map((n) => {
    const o = nuovo('option');
    o.value = n;
    return o;
  }));
}

function voceSelect(testo, valore) {
  const o = nuovo('option', testo);
  o.value = valore;
  return o;
}

const trovatiCivico = (capo) => trovaCivico(moduloCivici?.punti || [], $(`civ-${capo}`).value);

/* La seconda scelta compare solo se lo stesso numero ha più punti, e parte vuota: non si sceglie in silenzio. */
function mostraQualeCivico(capo) {
  const trovati = trovatiCivico(capo);
  const piu = trovati.length > 1;
  $(`civ-${capo}-quale-box`).hidden = !piu;
  $(`civ-${capo}-quale`).replaceChildren(...(piu ? [voceSelect(`scegli fra ${trovati.length} punti…`, ''),
    ...etichetteCivici(trovati).map((t, k) => voceSelect(t, String(k)))] : []));
}

function azzeraCivici() {
  moduloCivici = null;
  $('civ-via-box').hidden = true;
  $('civ-via-anncsu').replaceChildren();
  riempiElencoCivici([]);
  Object.keys(CAPI_CIVICI).forEach((capo) => {
    $(`civ-${capo}`).value = '';
    mostraQualeCivico(capo);
  });
}

/* Elenco dei civici della via ANNCSU in posizione `k`; null finché non è scelta. */
function usaViaCivici(k) {
  moduloCivici.viaCivici = k === null ? null : moduloCivici.dati.vie[k];
  moduloCivici.punti = k === null ? [] : puntiVia(moduloCivici.dati, k);
  riempiElencoCivici(moduloCivici.punti);
  Object.keys(CAPI_CIVICI).forEach(mostraQualeCivico);
}

/* Una via della rete, scelta dall'elenco o ripresa da un'ordinanza. I numeri restano da scrivere a mano. */
async function civiciViaScelta(via) {
  azzeraCivici();
  const mio = { nome: via.nome, dati: null, viaCivici: null, punti: [], errore: null };
  moduloCivici = mio;
  const superata = () => moduloCivici !== mio || modalita !== 'civici';
  try {
    const dati = await leggiCivici();
    if (superata()) return;
    mio.dati = dati;
  } catch (e) {
    if (superata()) return;
    mio.errore = `Numeri civici non caricati: ${e.message}. Scegli di nuovo la via per riprovare.`;
    messaggio(mio.errore, true);
    return;
  }
  const k = viaAnncsu(mio.dati, mio.nome);
  if (k === null) {
    $('civ-via-anncsu').replaceChildren(voceSelect('scegli la via…', ''),
      ...mio.dati.vie.map((nome, n) => voceSelect(nome, String(n))));
    $('civ-via-box').hidden = false;
  }
  usaViaCivici(k);
}

/* Via o civico cambiati: il tratto in bozza non vale più, e nemmeno quello ancora in arrivo. */
function scartaTrattoCivici() {
  if (App.scelta) fineScelta('');
  annullaVia();
  annullaSceltaBozza();
  if (guidaSospeso) mostraTratto(guidaSospeso);  // la via dell'ordinanza resta disegnata
  messaggio('');
}

/* Il civico di un capo: {punto}, oppure {errore, campo} se non è determinato. Nessun sostituto. */
function civicoScelto(capo) {
  const campo = $(`civ-${capo}`);
  const testo = campo.value.trim();
  if (!testo) return { errore: `Scrivi il civico ${CAPI_CIVICI[capo]}.`, campo };
  const trovati = trovatiCivico(capo);
  if (!trovati.length) return { errore: `Il civico ${testo} non risulta in ANNCSU per questa via.`, campo };
  if (trovati.length === 1) return { punto: trovati[0] };
  const quale = $(`civ-${capo}-quale`);
  if (!quale.value) return { errore: `Il civico ${testo} ha ${trovati.length} punti in ANNCSU: scegli quale.`, campo: quale };
  return { punto: trovati[Number(quale.value)] };
}

const ATTESA_CIVICI = 'Cerco il tratto fra i due civici…';
let attesaCivici = 0;  // la richiesta che ha scritto per ultima il messaggio di attesa

async function tracciaCivici() {
  const modulo = moduloCivici;
  if (!modulo?.viaCivici) {
    const motivo = !modulo ? 'Scegli prima la via: scrivi il nome e prendilo dall’elenco.'
      : modulo.errore || (modulo.dati ? 'Scegli la via ANNCSU.' : 'Numeri civici in caricamento: riprova fra un momento.');
    messaggio(motivo, true);
    return;
  }
  const scelti = Object.keys(CAPI_CIVICI).map(civicoScelto);
  const guasto = scelti.find((s) => s.errore);
  if (guasto) {
    messaggio(guasto.errore, true);
    guasto.campo.focus();
    return;
  }
  const [dal, al] = scelti.map(({ punto: { n, lon, lat } }) => ({ n, lon, lat }));
  mostraModo('evento');  // dai risultati si torna all'evento, dove il tratto si vede
  scartaTrattoCivici();
  chiudiVicine();
  const richiesta = ++richiestaVia;
  // la risposta superata non si usa, e la sua attesa non deve restare scritta. Un messaggio più nuovo resta,
  // anche se è l'attesa di una richiesta successiva, che ha lo stesso testo.
  const superata = () => {
    if (richiesta === richiestaVia && modalita === 'civici') return false;
    if (attesaCivici === richiesta && $('messaggio').textContent === ATTESA_CIVICI) messaggio('');
    return true;
  };
  attesaCivici = richiesta;
  messaggio(ATTESA_CIVICI);
  try {
    const r = await api('tratto', 'POST', { a: [dal.lon, dal.lat], b: [al.lon, al.lat], via: modulo.nome });
    if (superata()) return;
    const voce = { via: r.via, lunghezza_m: r.lunghezza_m, civici: `civici da ${dal.n} a ${al.n}`, posti: r.posti,
      archi: r.archi, estremi_civici: { via_anncsu: modulo.viaCivici, dal, al }, proiezioni: r.proiezioni, origine: 'civici' };
    const avviso = scegliInElenco(voce);
    inquadra(voce.archi.map((a) => App.perArco.get(a.arco_id)));
    // insieme: le distanze possono avvertire che la carreggiata è quella sbagliata
    messaggio([avviso, messaggioCivici(dal, al, r.proiezioni)].filter(Boolean).join(' '));
  } catch (e) {
    if (superata()) return;
    messaggio(e.message, true);
  }
}

/* L'editore si svuota o prende il tratto di un altro intervento: il modulo non deve restare sulla via di prima.
   Nelle altre modalità il campo della via si comporta come sempre. */
function dimenticaModuloCivici() {
  azzeraCivici();
  if (modalita !== 'civici') return;
  $('cerca-via').value = '';
  chiudiSuggerimenti();
}

/* «Scegli i civici in mappa»: due clic sui numeri compilano via, «dal» e «al», poi disegnano il tratto. */
function sceltaCiviciInMappa() {
  if (!preparaScelta('scegli-civici')) return;
  let primo = null;
  mostraGuida();
  messaggio(aiutoCivici() || 'Clicca in mappa il civico di partenza.', Boolean(aiutoCivici()));
  App.scelta = async (lngLat) => {
    const civico = civicoCliccato(App.mappa.project(lngLat));
    if (!civico) { messaggio(aiutoCivici() || 'Clicca su un numero civico.', true); return; }
    if (!civico.nomeRete) {
      messaggio(`«${civico.via}» in mappa ha un altro nome: scrivi la via nel campo qui sopra e scegli quella dei civici.`, true);
      return;
    }
    if (!primo) {
      primo = civico;
      marcatori = [marcatore([civico.lon, civico.lat], 'A')];
      messaggio(`Dal civico ${civico.n} di ${civico.via}: ora clicca il secondo numero.`);
      return;
    }
    if (civico.via !== primo.via) { messaggio(`Il secondo numero deve essere della stessa via: ${primo.via}.`, true); return; }
    if (civico.n === primo.n && civico.lon === primo.lon && civico.lat === primo.lat) {
      messaggio('È lo stesso civico di partenza: clicca un altro numero.', true);
      return;
    }
    const capi = { dal: primo, al: civico };
    fineScelta('');
    mostraTratto(tratto || guidaSospeso);  // via il segno del primo clic, anche se poi qualcosa non va
    $('cerca-via').value = primo.nomeRete;
    const archi = vieInRete().filter((v) => v.nome === primo.nomeRete).flatMap((v) => v.archi);
    await civiciViaScelta({ nome: primo.nomeRete, archi });
    if (!moduloCivici?.viaCivici) return;  // il messaggio è già scritto, o la modalità è cambiata
    Object.entries(capi).forEach(([capo, c]) => {
      $(`civ-${capo}`).value = c.n;
      mostraQualeCivico(capo);
      const uguali = trovatiCivico(capo);
      // più punti con lo stesso numero: vale quello cliccato
      if (uguali.length > 1) {
        const k = uguali.findIndex((p) => Math.abs(p.lon - c.lon) < 1e-5 && Math.abs(p.lat - c.lat) < 1e-5);
        if (k >= 0) $(`civ-${capo}-quale`).value = String(k);
      }
    });
    await tracciaCivici();
  };
}

function avviaCiviciTratto() {
  $('scegli-civici').addEventListener('click', sceltaCiviciInMappa);
  $('riusa').addEventListener('change', dimenticaModuloCivici);
  $('civ-via-anncsu').addEventListener('change', (e) => {
    scartaTrattoCivici();
    usaViaCivici(e.target.value === '' ? null : Number(e.target.value));
  });
  Object.keys(CAPI_CIVICI).forEach((capo) => {
    $(`civ-${capo}`).addEventListener('input', () => {
      scartaTrattoCivici();
      mostraQualeCivico(capo);
    });
    // a numero finito, non a ogni tasto: scrivendo «12» non si segnala l'«1»
    $(`civ-${capo}`).addEventListener('change', () => {
      const testo = $(`civ-${capo}`).value.trim();
      if (testo && moduloCivici?.viaCivici && !trovatiCivico(capo).length) messaggio(civicoScelto(capo).errore, true);
    });
    $(`civ-${capo}-quale`).addEventListener('change', (e) => {
      scartaTrattoCivici();
      if (!e.target.value) return;
      const p = trovatiCivico(capo)[Number(e.target.value)];
      App.mappa.easeTo({ center: [p.lon, p.lat], zoom: Math.max(App.mappa.getZoom(), 17) });
    });
  });
  $('civ-traccia').addEventListener('click', tracciaCivici);
}

if (typeof module !== 'undefined') module.exports = { viaAnncsu, puntiVia, trovaCivico, etichetteCivici, messaggioCivici };
