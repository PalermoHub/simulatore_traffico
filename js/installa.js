'use strict';
/* Invito a installare il sito come app, da telefono. Dentro un iframe il browser non installa:
   «Installa» apre l'app da sola in una scheda nuova, con la stessa vista, e lì si conferma. */
const CHIAVE_INSTALLA = 'simulatore-traffico-installa-no';
const RITARDO_INSTALLA = 12000;

const decidiInvito = ({ telefono, app, rifiutato, forzato }) => forzato || (telefono && !app && !rifiutato);

let propostaInstalla = null;
let invitoInstalla = null;
if (typeof window !== 'undefined') {
  // il browser può proporre l'installazione prima che la mappa sia pronta
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    propostaInstalla = e;
    if (invitoInstalla) { chiudiInvito(); mostraInvito(); }  // da «come si fa» al pulsante
  });
  window.addEventListener('appinstalled', () => { chiudiInvito(); ricordaRifiuto(); });
}

const inIframe = () => window.top !== window.self;
const giaApp = () => window.matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches && !inIframe()
  || window.navigator.standalone === true;

function ricordaRifiuto() {
  try { localStorage.setItem(CHIAVE_INSTALLA, '1'); } catch (e) { /* si ripresenta alla prossima visita */ }
}

function chiudiInvito() {
  if (invitoInstalla) invitoInstalla.remove();
  invitoInstalla = null;
}

/* L'indirizzo si prepara prima del tocco: una finestra aperta dopo un'attesa verrebbe bloccata. */
async function indirizzoApp() {
  const base = window.location.origin + window.location.pathname;
  try { return await indirizzoConStato(base, '&installa=1'); } catch (e) { return `${base}?installa=1`; }
}

async function mostraInvito() {
  if (invitoInstalla) return;
  if (avvisoConsenso) { document.addEventListener('consenso-chiuso', mostraInvito, { once: true }); return; }
  const radice = document.createElement('section');
  invitoInstalla = radice;
  radice.className = 'avviso-basso invito-installa';
  radice.setAttribute('role', 'dialog');
  radice.setAttribute('aria-label', 'Installa l’app');
  const testo = document.createElement('p');
  testo.textContent = 'Installa Eventi e traffico a Palermo come app: si apre senza le barre del browser e la mappa occupa tutto lo schermo.';
  const bottone = (nome, classe, azione) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = nome;
    b.className = classe;
    b.addEventListener('click', azione);
    return b;
  };
  const azioni = document.createElement('div');
  azioni.className = 'avviso-basso-azioni';
  const no = bottone('Non ora', '', () => { chiudiInvito(); ricordaRifiuto(); });
  let installa = null;
  if (inIframe()) {
    const url = await indirizzoApp();
    installa = bottone('Installa', 'primario', () => { chiudiInvito(); window.open(url, '_blank', 'noopener'); });
  } else if (propostaInstalla) {
    installa = bottone('Installa', 'primario', async () => {
      const proposta = propostaInstalla;
      propostaInstalla = null;  // il browser la lascia usare una volta sola
      chiudiInvito();
      proposta.prompt();
      const scelta = await proposta.userChoice.catch(() => null);
      if (scelta && scelta.outcome === 'accepted') ricordaRifiuto();
    });
  }
  radice.append(testo);
  if (!installa) {
    // iPhone e alcuni browser non permettono a una pagina di installarsi da sé
    installa = bottone('Installa', 'primario', () => {
      const passi = document.createElement('p');
      passi.setAttribute('role', 'status');
      passi.textContent = /iPhone|iPad|iPod/.test(window.navigator.userAgent)
        ? 'Su iPhone: tocca «Condividi» nella barra del browser, poi «Aggiungi alla schermata Home».'
        : 'Apri il menu del browser e scegli «Installa app» o «Aggiungi a schermata Home».';
      testo.after(passi);
      installa.remove();
      no.textContent = 'Ho capito';
    });
  }
  azioni.append(installa, no);
  radice.append(azioni);
  if (invitoInstalla === radice && !avvisoConsenso) document.body.append(radice);
}

/* Si chiama prima di `avvia()`, che toglie `installa` dall'indirizzo. */
function avviaInstallazione() {
  // con la memoria bloccata anche solo leggere `serviceWorker` può lanciare: l'app deve partire lo stesso
  try {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
  } catch (e) { /* senza service worker non si installa, il resto funziona */ }
  const forzato = new URLSearchParams(window.location.search).get('installa') === '1';
  let rifiutato = false;
  try { rifiutato = localStorage.getItem(CHIAVE_INSTALLA) === '1'; } catch (e) { /* memoria non disponibile */ }
  const telefono = window.matchMedia('(max-width: 760px), (pointer: coarse)').matches;
  if (!decidiInvito({ telefono, app: giaApp(), rifiutato, forzato })) return;
  const poi = () => setTimeout(mostraInvito, forzato ? 1500 : RITARDO_INSTALLA);
  // un avviso per volta: prima il consenso
  if (consensoDaChiedere()) document.addEventListener('consenso-chiuso', poi, { once: true });
  else poi();
}

if (typeof module !== 'undefined') module.exports = { decidiInvito };
