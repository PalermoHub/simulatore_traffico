'use strict';
/* Consenso alle statistiche (GDPR, linee guida del Garante). Google Analytics non parte all'avvio:
   si carica solo dopo «Accetta». La scelta sta in localStorage e si cambia da «Preferenze cookie». */
const ID_ANALYTICS = 'G-KHR1GHDRQS';
const CHIAVE_CONSENSO = 'simulatore-traffico-consenso';  // 'accettato' | 'rifiutato'
const SECONDI_COOKIE_GA = 13 * 30 * 24 * 60 * 60;        // 13 mesi

function leggiConsenso(archivio) {
  try {
    const v = archivio.getItem(CHIAVE_CONSENSO);
    return v === 'accettato' || v === 'rifiutato' ? v : null;
  } catch (e) { return null; }  // memoria bloccata (succede negli iframe): senza consenso
}

/* Anche solo leggere `localStorage` lancia un'eccezione, se il browser lo blocca. */
const memoria = () => { try { return window.localStorage; } catch (e) { return null; } };
const consensoDaChiedere = () => leggiConsenso(memoria()) === null && !consensoDeciso;
let consensoDeciso = false;  // vale per la visita, quando la scelta non si può salvare
let avvisoConsenso = null;

function caricaAnalytics() {
  window[`ga-disable-${ID_ANALYTICS}`] = false;
  // in locale le visite di chi sviluppa non si contano
  if (['localhost', '127.0.0.1'].includes(window.location.hostname) || document.querySelector('script[data-analytics]')) return;
  const script = document.createElement('script');
  script.async = true;
  script.dataset.analytics = '1';
  script.src = `https://www.googletagmanager.com/gtag/js?id=${ID_ANALYTICS}`;
  document.head.append(script);
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() { window.dataLayer.push(arguments); };
  window.gtag('js', new Date());
  // il link condiviso porta la vista e i testi cercati: a Google va l'indirizzo senza parametri
  window.gtag('config', ID_ANALYTICS, {
    page_location: window.location.origin + window.location.pathname,
    cookie_expires: SECONDI_COOKIE_GA,
    // in un iframe di un altro sito i cookie sono di terza parte
    cookie_flags: window.top !== window.self ? 'SameSite=None;Secure' : 'SameSite=Lax;Secure',
  });
}

function fermaAnalytics() {
  window[`ga-disable-${ID_ANALYTICS}`] = true;
  const parti = window.location.hostname.split('.');
  // Analytics può scrivere il cookie sul dominio più alto consentito
  const domini = ['', ...parti.map((p, n) => `; domain=.${parti.slice(n).join('.')}`)];
  document.cookie.split(';').map((c) => c.split('=')[0].trim())
    .filter((nome) => nome === '_gid' || nome === '_ga' || nome.startsWith('_ga_'))
    .forEach((nome) => domini.forEach((d) => { document.cookie = `${nome}=; Max-Age=0; path=/${d}`; }));
}

function decidi(scelta) {
  consensoDeciso = true;
  try { memoria().setItem(CHIAVE_CONSENSO, scelta); } catch (e) { /* vale per la visita */ }
  if (scelta === 'accettato') caricaAnalytics(); else fermaAnalytics();
  if (avvisoConsenso) { avvisoConsenso.remove(); avvisoConsenso = null; }
  document.dispatchEvent(new CustomEvent('consenso-chiuso'));
}

function mostraPreferenze() {
  if (avvisoConsenso) return;
  if (typeof chiudiInvito === 'function') chiudiInvito();
  const bottone = (testo, azione) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = testo;
    b.addEventListener('click', azione);
    return b;
  };
  const riquadro = document.createElement('section');
  riquadro.className = 'avviso-basso consenso';
  riquadro.setAttribute('role', 'dialog');
  riquadro.setAttribute('aria-label', 'Statistiche di uso');
  const testo = document.createElement('p');
  testo.textContent = 'Se accetti, usiamo Google Analytics per contare le visite, con i suoi cookie. Il simulatore funziona anche se rifiuti. ';
  const informativa = bottone('Informativa privacy', () => apriInfo('privacy'));
  informativa.className = 'come-link';
  testo.append(informativa);
  const azioni = document.createElement('div');
  azioni.className = 'avviso-basso-azioni';
  // stesso aspetto: rifiutare deve essere facile quanto accettare
  azioni.append(bottone('Accetta', () => decidi('accettato')), bottone('Rifiuta', () => decidi('rifiutato')));
  riquadro.append(testo, azioni);
  document.body.append(riquadro);
  avvisoConsenso = riquadro;
}

function avviaConsenso() {
  const scelta = leggiConsenso(memoria());
  if (scelta === 'accettato') caricaAnalytics();
  else if (!scelta) mostraPreferenze();
  document.getElementById('preferenze-cookie').addEventListener('click', () => {
    document.getElementById('info').close();  // la finestra aperta coprirebbe l'avviso
    mostraPreferenze();
  });
}

if (typeof module !== 'undefined') module.exports = { leggiConsenso };
