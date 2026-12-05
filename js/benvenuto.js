'use strict';
/* Benvenuto: dice a chi arriva che cos'è il sito e da dove cominciare. «Non mostrare più» sta in un
   cookie tecnico (nessun dato personale, non viene letto da servizi esterni). */
const COOKIE_BENVENUTO = 'simulatore-traffico-benvenuto';
const SECONDI_BENVENUTO = 365 * 24 * 60 * 60;
/* Evento da mettere in cima all'elenco e in rilievo (inizio dell'id). */
const EVENTO_IN_EVIDENZA = 'l-anno-che-verr';

const benvenutoNascosto = (cookie) => cookie.split(';').some((c) => c.trim() === `${COOKIE_BENVENUTO}=nascosto`);

function cookieBenvenuto(nascondi, { percorso, sicuro, incorniciato }) {
  // in un iframe di un altro sito il cookie è di terza parte: senza SameSite=None il browser lo scarta
  const ambito = incorniciato && sicuro ? 'SameSite=None; Secure' : `SameSite=Lax${sicuro ? '; Secure' : ''}`;
  return `${COOKIE_BENVENUTO}=${nascondi ? 'nascosto' : ''}; Max-Age=${nascondi ? SECONDI_BENVENUTO : 0}; Path=${percorso}; ${ambito}`;
}

/* Compare sempre, finché non è l'utente a spegnerlo. */
const decidiBenvenuto = ({ nascosto, forzato }) => forzato || !nascosto;

/* Con i cookie bloccati leggere o scrivere può lanciare: il benvenuto tornerà alla prossima visita. */
function leggiCookieBenvenuto() {
  try { return benvenutoNascosto(document.cookie); } catch (e) { return false; }
}

function ricordaBenvenuto(nascondi) {
  try {
    document.cookie = cookieBenvenuto(nascondi, {
      // solo la cartella dell'app: il dominio di GitHub Pages è condiviso con altri siti
      percorso: new URL('.', window.location.href).pathname,
      sicuro: window.location.protocol === 'https:',
      incorniciato: window.top !== window.self,
    });
  } catch (e) { /* cookie non disponibili */ }
}

/* Si chiama in fondo all'avvio, quando l'elenco degli eventi è già nel menu «Evento pubblicato». */
function mostraBenvenuto() {
  const finestra = $('benvenuto');
  const casella = $('benvenuto-no');
  // in locale il menu elenca gli eventi calcolati, sul sito quelli pubblicati: la scelta passa da lì
  const voci = [...$('quale').options].filter((o) => o.value).reverse();
  voci.sort((a, b) => b.value.startsWith(EVENTO_IN_EVIDENZA) - a.value.startsWith(EVENTO_IN_EVIDENZA));
  $('benvenuto-elenco').replaceChildren(...voci.map((o) => {
    const li = nuovo('li');
    const b = nuovo('button', o.textContent);
    b.type = 'button';
    b.addEventListener('click', () => {
      finestra.close();
      $('quale').value = o.value;
      apriRisultato(o.value).catch((e) => messaggio(e.message, true));
    });
    if (o.value.startsWith(EVENTO_IN_EVIDENZA)) {
      li.className = 'in-evidenza';
      b.prepend(nuovo('span', 'In evidenza'));
    }
    li.append(b);
    return li;
  }));
  $('benvenuto-scegli').hidden = !voci.length;
  // in sola lettura non si compone niente
  $('benvenuto-componi').hidden = !App.completa;
  $('benvenuto-nuovo').addEventListener('click', () => {
    finestra.close();
    apriPannello('sx', true);
    mostraModo('evento');
    vaiAlPasso('passo-evento');
  });
  casella.checked = leggiCookieBenvenuto();
  // «close» arriva da ogni uscita, compreso il tasto Esc
  finestra.addEventListener('close', () => ricordaBenvenuto(casella.checked));
  finestra.showModal();
  // il fuoco sul titolo: il primo pulsante sarebbe un'ordinanza, e la finestra si aprirebbe già scorsa
  $('benvenuto-titolo').focus();
}

if (typeof module !== 'undefined') module.exports = { benvenutoNascosto, cookieBenvenuto, decidiBenvenuto };
