'use strict';
/* Telefono: barra in basso (Mappa, Analizza, Strumenti, Risultati, Menu) e pannelli che diventano fogli dal basso.
   Lo stato resta quello dei due pannelli: qui si aggiunge solo un altro modo di aprirli e chiuderli. */
const VOCI_TELEFONO = [
  ['mappa', 'Mappa', '<path d="m3 6 6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>'],
  ['configura', 'Analizza', '<path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2"/><circle cx="15" cy="12" r="2"/><circle cx="7" cy="18" r="2"/>'],
  ['strati', 'Strumenti', '<path d="M14.7 6.3a4 4 0 0 0-5.2 5.2L3.8 17.2a2.1 2.1 0 0 0 3 3l5.7-5.7a4 4 0 0 0 5.2-5.2l-2.6 2.6-2.8-.8-.8-2.8z"/>'],
  ['risultati', 'Risultati', '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'],
  ['menu', 'Menu', '<path d="M4 7h16M4 12h16M4 17h16"/>'],
];
const VOCI_MENU = [
  ['cerca', 'Cerca', '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 5 5"/>'],
  ['guida', 'Guida', '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17h.01"/>'],
  ['fonti', 'Fonti dei dati', '<ellipse cx="12" cy="5.5" rx="8" ry="3"/><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>'],
  ['metodo', 'Metodo e limiti', '<path d="M12 3 2 21h20zM12 10v5M12 18h.01"/>'],
  ['credits', 'Credits', '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5c2.1.8 3.5 2.8 3.5 5.5"/>'],
  ['privacy', 'Privacy', '<path d="M12 3 4.5 6v5.5c0 4.6 3.1 8 7.5 9.5 4.4-1.5 7.5-4.9 7.5-9.5V6z"/>'],
  ['installa', 'Installa app', '<path d="M12 3v12M7 10l5 5 5-5M5 20h14"/>'],
];
const SEZIONI_STRATI = ['basi', 'stampa', 'opzioni', 'decifra'];
let ultimaSezione = 'basi';

const fogliChiusi = () => !pannelloAperto('sx') && !pannelloAperto('dx');

function foglioCorrente() {
  if (pannelloAperto('dx')) return tabDx === 'cerca' ? 'cerca' : 'risultati';
  if (!pannelloAperto('sx')) return 'mappa';
  return tabAttivo() === 'configura' ? 'configura' : 'strati';
}

/* Chiude i fogli. «Mappa» non cambia il modo: il risultato scelto resta disegnato. */
function chiudiFogli() {
  daRiaprire = false;
  azzeraAltezze();
  if (pannelloAperto('sx') && tabAttivo() === 'configura') annullaScelta();
  if (pannelloAperto('sx')) apriLato('sx', false);
  if (pannelloAperto('dx')) apriLato('dx', false);
}

function scegliVoce(id) {
  const corrente = foglioCorrente();
  if (id === 'mappa') { chiudiFogli(); return; }
  if (id === corrente) {
    if (id === 'risultati') { apriPannello('dx', false); mostraModo('evento'); } else chiudiFogli();
    return;
  }
  daRiaprire = false;
  azzeraAltezze();
  if (id === 'risultati') { if (pannelloAperto('sx')) apriLato('sx', false); apriPannello('dx', true); mostraModo('risultato'); return; }
  if (id === 'configura') { apriPannello('sx', true); return; }
  tabSx(ultimaSezione);
  if (pannelloAperto('dx')) apriLato('dx', false);
  apriLato('sx', true);
}

// tracciati fissi dichiarati qui sopra, mai dati
const iconaTelefono = (disegno) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${disegno}</svg>`;

/* Tre altezze uguali per tutti i fogli (le misure stanno in css/barre.css); si apre sempre dalla bassa. */
const ALTEZZE = ['bassa', 'media', 'massima'];
const TRASCINAMENTO = 40;  // px oltre i quali il gesto sul trattino non è più un tocco

function segnaAltezza(foglio, altezza) {
  foglio.dataset.altezza = altezza;
  window.dispatchEvent(new Event('resize'));  // il riquadro di stampa sta sopra il foglio e va ricalcolato
}

function azzeraAltezze() {
  document.querySelectorAll('[data-altezza]').forEach((f) => { delete f.dataset.altezza; });
}

/* Il trattino di presa in cima ai fogli, come in studio_geologico: un tocco sale di altezza (bassa, media, massima)
   e dalla massima il tocco chiude; trascinato in su sale di un gradino, trascinato in giù chiude subito. */
function creaTrattino(chiudi) {
  const b = nuovo('button', undefined, 'trattino-foglio');
  b.type = 'button';
  b.setAttribute('aria-label', 'Alza il pannello; alla massima altezza lo chiude');
  const livello = () => Math.max(0, ALTEZZE.indexOf(b.parentElement.dataset.altezza));
  let partenza = null;
  let trascinato = false;
  b.addEventListener('pointerdown', (e) => { partenza = e.clientY; trascinato = false; b.setPointerCapture(e.pointerId); });
  b.addEventListener('pointercancel', () => { partenza = null; });
  b.addEventListener('pointerup', (e) => {
    if (partenza === null) return;
    const salto = e.clientY - partenza;
    partenza = null;
    if (Math.abs(salto) < TRASCINAMENTO) return;
    trascinato = true;
    if (salto > 0) chiudi();
    else segnaAltezza(b.parentElement, ALTEZZE[Math.min(livello() + 1, ALTEZZE.length - 1)]);
  });
  b.addEventListener('click', () => {
    if (trascinato) { trascinato = false; return; }
    // sui telefoni coricati più gradini misurano uguale: un tocco che non muove il foglio lo chiude
    const foglio = b.parentElement;
    const prima = foglio.offsetHeight;
    for (let i = livello() + 1; i < ALTEZZE.length; i++) {
      segnaAltezza(foglio, ALTEZZE[i]);
      if (foglio.offsetHeight > prima + 1) return;
    }
    chiudi();
  });
  return b;
}

function creaTelefono() {
  const barra = nuovo('nav', undefined, 'barra-tab');
  barra.id = 'barra-tab';
  barra.setAttribute('aria-label', 'Sezioni');
  const menu = nuovo('div', undefined, 'menu-telefono');
  menu.id = 'menu-telefono';
  menu.hidden = true;
  menu.append(creaTrattino(() => apriMenu(false)), nuovo('h2', 'Menu', 'titolo-foglio'), ...VOCI_MENU.map(([scheda, nome, disegno]) => {
    const b = nuovo('button');
    b.type = 'button';
    b.innerHTML = iconaTelefono(disegno);
    b.append(nuovo('span', nome));
    b.dataset.voce = scheda;
    // «Cerca» apre il suo foglio; le altre voci sono schede delle informazioni
    b.addEventListener('click', () => { apriMenu(false); if (scheda === 'cerca') apriCerca(); else if (scheda === 'installa') mostraInvito(); else apriInfo(scheda); });
    return b;
  }).filter((b) => !(b.dataset.voce === 'installa' && giaApp())));
  const bottoni = VOCI_TELEFONO.map(([id, nome, disegno]) => {
    const b = nuovo('button');
    b.type = 'button';
    b.dataset.tab = id;
    b.innerHTML = iconaTelefono(disegno);
    b.append(nuovo('span', nome));
    if (id === 'menu') { b.setAttribute('aria-controls', 'menu-telefono'); b.setAttribute('aria-expanded', 'false'); }
    b.addEventListener('click', () => {
      // toccare di nuovo «Menu» chiude il foglio che si è aperto da lì, come per gli altri tab
      if (info.open) { info.close(); if (id === 'menu') return; }
      if (id === 'menu') {
        if (menu.hidden && foglioCorrente() === 'cerca') chiudiFogli(); else apriMenu(menu.hidden);
        return;
      }
      apriMenu(false);
      scegliVoce(id);
    });
    return b;
  });
  barra.append(...bottoni);
  document.body.append(menu, barra);
  if (!App.completa) bottoni.find((b) => b.dataset.tab === 'configura').hidden = true;

  $('pannello-sx').prepend(creaTrattino(chiudiFogli), nuovo('h2', 'Strumenti', 'titolo-foglio'));
  $('pannello-dx').prepend(creaTrattino(chiudiFogli));
  $('vicine').prepend(creaTrattino(chiudiVicine));
  const info = $('info');
  info.prepend(creaTrattino(() => info.close()));
  // non modale: Esc non lo chiude da sé (con la galleria aperta l'evento si ferma lì)
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && info.open && stretto.matches && !$('galleria').open) info.close(); });
  // passando fra telefono e schermo largo cambia il tipo di finestra: si chiude
  stretto.addEventListener('change', () => info.close());
  // «Strade vicine» si chiude anche da codice: alla riapertura riparte dalla bassa
  new MutationObserver(() => { if ($('vicine').hidden) delete $('vicine').dataset.altezza; }).observe($('vicine'), { attributes: true, attributeFilter: ['hidden'] });

  function apriMenu(si) {
    if (si) chiudiFogli();  // un foglio alla volta
    menu.hidden = !si;
    segna();
  }
  document.addEventListener('pointerdown', (e) => { if (!menu.hidden && !e.target.closest('#menu-telefono, #barra-tab')) apriMenu(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) apriMenu(false); });
  stretto.addEventListener('change', () => apriMenu(false));

  const segna = () => {
    const corrente = foglioCorrente();
    if (SEZIONI_STRATI.includes(tabAttivo())) ultimaSezione = tabAttivo();
    const conInfo = stretto.matches && $('info').open;
    document.body.dataset.foglio = conInfo ? 'info' : corrente;
    // col menu, con le informazioni o con «Cerca» aperti è acceso solo «Menu»
    bottoni[4].setAttribute('aria-expanded', String(!menu.hidden || conInfo || corrente === 'cerca'));
    bottoni.slice(0, 4).forEach((b) => b.setAttribute('aria-pressed', String(menu.hidden && !conInfo && b.dataset.tab === corrente)));
  };
  // ogni apertura o chiusura passa dalle classi della pagina o dall'avviso dei tab
  new MutationObserver(segna).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  document.addEventListener('tab-sx', segna);
  document.addEventListener('tab-dx', segna);
  new MutationObserver(segna).observe(info, { attributes: true, attributeFilter: ['open'] });
  segna();
  if (stretto.matches && !App.completa) chiudiFogli();  // in sola lettura sul telefono si parte dalla mappa
}
