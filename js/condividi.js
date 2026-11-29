'use strict';
/* «Condividi quello che vedi»: legge lo stato della pagina, lo mette nel link e lo riapplica a chi lo apre.
   Chi riceve vede la vista di chi condivide, ma le sue preferenze salvate restano com'erano:
   finché App.ripristino è vero niente scrive in localStorage e niente sposta la mappa da sé.
   Non viaggiano: posizione dell'utente, testo di «Decifra la PA», impostazioni di stampa, consenso. */
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));
let vistaIniziale = '';  // l'«#zoom/lat/lon» con cui si è aperta la pagina: filtri e pannelli poi la spostano

function raccogliStato() {
  const ev = $('quale').value;
  return validaStato({
    base: baseCorrente,
    tema,
    ov: {
      sensi: $('mostra-sensi').checked, civici: $('mostra-civici').checked, tooltip: statoOverlay.tooltip !== false,
      livezoom: statoOverlay.livezoom !== false, cad: statoOverlay.cad !== false,
    },
    ev: ev || undefined,
    fetta: ev ? $('fetta').value : undefined,
    vista: ev ? vista : undefined,
    viaT: [...trafficoNascosto],
    viaI: [...tipiNascosti],
    liv: $('livello').value,
    sx: pannelloAperto('sx') ? tabAttivo() : null,
    dx: pannelloAperto('dx') ? tabDx : null,
    elenco: !$('elenco-strade').hidden && $('elenco-strade').open,
    filtri,
    q: $('barra-cerca-testo').value.slice(0, 120),
    scheda: App.schedaAperta || undefined,
  });
}

async function indirizzoConStato(base, aggiunta = '', stato = raccogliStato()) {
  return `${base}?v=${await codificaStato(stato)}${aggiunta}${window.location.hash}`;
}

/* ---------- chi riceve ---------- */
async function leggiStatoIniziale() {
  const parametro = new URLSearchParams(window.location.search).get('v');
  if (parametro === null) return null;
  vistaIniziale = window.location.hash;
  const stato = await decodificaStato(parametro);
  if (!stato) messaggio('Link di condivisione non leggibile: la mappa si apre normale.', true);
  return stato;
}

function leggiVista(hash) {
  const [z, lat, lon] = hash.replace('#', '').split('/').map(Number);
  return [z, lat, lon].every(Number.isFinite) ? { zoom: z, center: [lon, lat] } : null;
}

function riempi(insieme, voci) {
  insieme.clear();
  (voci || []).forEach((v) => insieme.add(v));
}

async function applicaPreferenze(stato) {
  if (stato.tema && stato.tema !== tema) impostaTema(stato.tema);
  if (stato.base) impostaBase(stato.base);
  // finché lo sfondo non è arrivato i livelli dell'app mancano
  await pausa(0);
  for (let n = 0; cambiandoMappa && n < 200; n++) await pausa(100);
  const ov = stato.ov || {};
  if ('sensi' in ov) applicaSensi(ov.sensi);
  if ('civici' in ov) applicaCivici(ov.civici);
  ['tooltip', 'livezoom', 'cad'].filter((id) => id in ov).forEach((id) => applicaOverlay(id, ov[id]));
}

async function applicaRisultato(stato) {
  // le legende si costruiscono aprendo il risultato: le voci spente vanno messe prima
  riempi(trafficoNascosto, stato.viaT);
  riempi(tipiNascosti, stato.viaI);
  document.querySelectorAll('#legenda-interventi [data-tipo]').forEach((b) => b.setAttribute('aria-pressed', String(!tipiNascosti.has(b.dataset.tipo))));
  if (stato.vista) {
    vista = stato.vista;
    document.querySelectorAll('[data-vista]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.vista === vista)));
  }
  if (!stato.ev) {
    // online un evento è già aperto: legenda e mappa vanno rifatte con le voci spente del link
    if (App.risultato) mostraModo('risultato'); else aggiornaInterventi();
    return;
  }
  if (![...$('quale').options].some((o) => o.value === stato.ev)) {
    messaggio('L’evento del link non è pubblicato: si vede il resto della vista.', true);
    return;
  }
  $('quale').value = stato.ev;
  await apriRisultato(stato.ev);
  if (stato.fetta !== undefined && [...$('fetta').options].some((o) => o.value === stato.fetta)) $('fetta').value = stato.fetta;
  mostraModo('risultato');
}

function applicaPannelli({ sx, dx }) {
  if (sx === null) apriLato('sx', false);
  if (dx === null) apriLato('dx', false);
  // in sola lettura «Analizza strade» non c'è
  if (sx && !(sx === 'configura' && !App.completa)) { tabSx(sx); apriLato('sx', true); }
  if (dx === 'cerca') apriCerca();
  if (dx === 'risultati') apriPannello('dx', true);
}

async function applicaStato(stato) {
  App.ripristino = true;
  try {
    await applicaPreferenze(stato);
    await applicaRisultato(stato);
    if (stato.liv !== undefined) {
      $('livello').value = stato.liv;
      $('livello').dispatchEvent(new Event('change'));
    }
    if (stato.filtri) {
      await preparaCerca();
      impostaFiltri({ ...filtriVuoti(), ...stato.filtri });
    }
    $('barra-cerca-testo').value = stato.q || '';
    $('barra-cerca-azzera').hidden = !stato.q && !stato.filtri;
    applicaPannelli(stato);
    if (stato.elenco) $('elenco-strade').open = true;
    // pannelli e risultato si assestano in 300 ms
    await pausa(450);
    App.mappa.resize();
    const dove = leggiVista(vistaIniziale);
    if (dove) App.mappa.jumpTo(dove);
    const arco = stato.scheda ? App.perArco.get(stato.scheda.a) : undefined;
    if (arco !== undefined) await popupArco(stato.scheda.ll, arco);
  } catch (e) {
    messaggio(`La vista condivisa è stata aperta solo in parte: ${e.message}`, true);
  } finally {
    App.ripristino = false;
  }
}

/* Tolto `v`, ricaricando la pagina non si torna alla vista ricevuta. */
function ripulisciIndirizzo() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('v') && !url.searchParams.has('installa')) return;
  url.searchParams.delete('v');
  url.searchParams.delete('installa');
  window.history.replaceState(window.history.state, '', url);
}

/* ---------- chi condivide ---------- */
async function eventoPubblicato(id) {
  const indice = await carica('data/eventi/indice.json').catch(() => []);
  return indice.some((v) => v.id === id);
}

function mostraLinkDaCopiare(url) {
  const finestra = $('copia-link');
  $('copia-link-testo').value = url;
  if (!finestra.open) finestra.showModal();
  $('copia-link-testo').select();
}

async function condividiVista() {
  const stato = raccogliStato();
  const inPreparazione = App.completa && App.modo === 'evento' && Boolean(evento.interventi.length || evento.disegni?.length);
  // online l'elenco contiene solo eventi pubblicati: nessuna lettura, o Safari non apre la condivisione
  const daTogliere = App.calcolo && Boolean(stato.ev) && !(await eventoPubblicato(stato.ev));
  if (daTogliere) { delete stato.ev; delete stato.fetta; delete stato.vista; }
  const avviso = daTogliere || inPreparazione ? ' L’evento salvato su questo computer non si riaprirà dal link.' : '';
  if (avviso) messaggio(avviso.trim(), true);
  const url = await indirizzoConStato(PAGINA_OSPITE, '', stato);
  if (navigator.share) {
    try { await navigator.share({ title: document.title, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(url);
    messaggio(`Link copiato.${avviso}`, Boolean(avviso));
  } catch (e) {
    // dentro un iframe senza permesso la copia è negata: resta la copia a mano
    mostraLinkDaCopiare(url);
  }
}
