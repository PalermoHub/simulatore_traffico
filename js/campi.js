'use strict';
/* Campi mancanti: bordo rosso, spiegazione e scorrimento fino al primo. */

function togliSegno(el) {
  el.classList.remove('mancante');
  el.removeAttribute('aria-invalid');
}

const togliSegni = (dove = document) => dove.querySelectorAll('.mancante').forEach(togliSegno);

/* `problemi`: [{ el, testo }] nell'ordine in cui compaiono. Ritorna true se non ce ne sono. */
function segnala(problemi) {
  togliSegni($('scheda-evento'));
  if (!problemi.length) return true;
  apriPannello('sx', true);
  problemi.forEach(({ el }) => {
    el.classList.add('mancante');
    if (el.matches('input, select')) el.setAttribute('aria-invalid', 'true');
  });
  messaggio(`Manca qualcosa: ${[...new Set(problemi.map((p) => p.testo))].join('; ')}.`, true);
  const primo = problemi[0].el;
  apriPasso(primo);
  // di un blocco più alto dell'area che scorre si mostra l'inizio
  primo.scrollIntoView({ block: primo.offsetHeight > $('passi').clientHeight ? 'start' : 'center' });
  if (primo.matches('input, select, button')) primo.focus({ preventScroll: true });
  return false;
}

/* Cosa impedisce di aggiungere l'intervento che si sta compilando. */
function problemiBozza() {
  const problemi = [];
  const aggiungi = (el, testo) => problemi.push({ el, testo });
  if (!tratto) aggiungi($('blocco-scelta'), righeElenco.length ? 'accendi almeno una via' : 'scegli che cosa chiudere');
  return [...problemi, ...problemiRestringimento(), ...problemiPeriodi()];
}

function problemiRestringimento() {
  if ($('tipo').value !== 'restringimento') return [];
  const cap = $('capacita').value, vel = $('velocita').value;
  if (!cap && !vel) return [$('capacita'), $('velocita')].map((el) => ({ el, testo: 'per il restringimento indica capacità o velocità' }));
  return cap && (Number(cap) < 10 || Number(cap) > 90) ? [{ el: $('capacita'), testo: 'la capacità che resta va da 10 a 90%' }] : [];
}

/* Cosa non va in «c. Quando»; vale per un intervento e per un disegno. */
function problemiPeriodi() {
  const problemi = [];
  const aggiungi = (el, testo) => problemi.push({ el, testo });
  if (!periodi.length) aggiungi($('blocco-quando'), 'aggiungi almeno un periodo in «Quando»');
  periodi.forEach((p, n) => {
    const box = $('periodi').children[n];
    const campoDi = (k) => box.querySelector(`[data-campo="${k}"]`);
    const chiesti = p.tipo === 'continuo' ? ['inizio', 'fine'] : ['dal', 'al', 'dalle', 'alle'];
    const vuoti = chiesti.filter((k) => !p[k]);
    vuoti.forEach((k) => aggiungi(campoDi(k), 'compila date e orari'));
    if (p.tipo === 'continuo') {
      if (!vuoti.length && p.fine <= p.inizio) aggiungi(campoDi('fine'), 'la fine deve seguire l’inizio');
      return;
    }
    if (p.al && p.dal && p.al < p.dal) aggiungi(campoDi('al'), 'l’ultimo giorno viene prima del primo');
    if (p.dalle && p.dalle === p.alle && p.dalle !== '00:00') aggiungi(campoDi('alle'), 'ora di inizio e di fine coincidono');
    if (!p.giorni.length) aggiungi(box.querySelector('.settimana'), 'scegli almeno un giorno della settimana');
  });
  return problemi;
}

/* Prima di calcolare: il nome, gli interventi e nessuna bozza lasciata a metà (il calcolo la ignorerebbe). */
function problemiEvento() {
  const problemi = [];
  if (!evento.nome.trim()) problemi.push({ el: $('nome'), testo: 'dai un nome all’evento' });
  const sospesi = Boolean(evento.in_sospeso?.length);
  if (sospesi) problemi.push({ el: $('sospesi'), testo: 'completa o scarta le voci «Da completare»' });
  if (tratto) {
    problemi.push(...problemiBozza(),
      { el: $('salva-intervento'), testo: `c’è un intervento non ancora aggiunto: premi «${$('salva-intervento').textContent}» oppure «Svuota»` });
  } else if (bozzaDisegno.linea.length) {
    problemi.push({ el: $('salva-intervento'), testo: `c’è un disegno non ancora aggiunto: premi «${$('salva-intervento').textContent}» oppure «Svuota»` });
  } else if (!evento.interventi.length && !(evento.disegni || []).some(agganciato) && !sospesi) {
    problemi.push({ el: $('editore'), testo: evento.disegni?.length
      ? 'il calcolo usa solo le strade della rete: in un disegno spunta le strade da contare, oppure aggiungi un intervento' : 'aggiungi almeno un intervento' });
  }
  return problemi;
}

/* Il rosso se ne va appena si mette mano al campo. */
function avviaCampi() {
  ['input', 'change'].forEach((tipo) => $('scheda-evento').addEventListener(tipo, (e) => {
    for (let el = e.target; el && el.id !== 'scheda-evento'; el = el.parentElement) {
      if (el.id !== 'editore') togliSegno(el);
    }
    if (e.target.id === 'capacita' || e.target.id === 'velocita') [$('capacita'), $('velocita')].forEach(togliSegno);
  }));
}
