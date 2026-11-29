'use strict';
/* Cosa sta sopra la mappa: tooltip sì o no, assi CAD come in AutoCAD, Live Zoom.
   Le due funzioni di calcolo in testa si provano anche con node (tests/stampa.test.js). */

/* Voce della legenda del traffico a cui appartiene un tratto: stessi confini di classiTraffico. */
function classeDiTraffico(p, vistaCorrente, soglia, senzaCapacita) {
  if (vistaCorrente === 'delta') {
    if (p.d >= 150) return 'd4';
    if (p.d >= soglia) return 'd3';
    if (p.d >= -soglia) return 'd2';
    return p.d >= -150 ? 'd1' : 'd0';
  }
  if (senzaCapacita) return 'tutto';
  const vc = p[`vc_${vistaCorrente}`];
  if (vc >= 1) return 'v3';
  if (vc >= 0.8) return 'v2';
  return vc < 0 || vc >= 0.5 ? 'v1' : 'v0';
}

const indiciVisibili = (features, vistaCorrente, soglia, nascosti, senzaCapacita) => features
  .filter((f) => !nascosti.has(classeDiTraffico(f.properties, vistaCorrente, soglia, senzaCapacita)))
  .map((f) => f.properties.i);

const OPZIONI_OVERLAY = [
  { id: 'tooltip', titolo: 'Tooltip sulla mappa', testo: 'Scheda con i dettagli passando il mouse su una strada colorata.',
    icona: '<path d="M4 5h16v11H10l-5 4v-4H4zM8 9h8M8 12h5"/>' },
  { id: 'livezoom', titolo: 'Live Zoom', testo: 'La mappa inquadra ciò che resta visibile dopo un filtro o un cambio di momento.',
    icona: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 5 5M11 8v6M8 11h6"/>' },
  { id: 'cad', titolo: 'Assi CAD', testo: 'Due linee a tutta mappa che seguono il mouse, come il puntatore di AutoCAD.',
    icona: '<path d="M12 2v20M2 12h20"/><rect x="9.5" y="9.5" width="5" height="5"/>' },
];

const statoOverlay = {};
const chiaveOverlay = (id) => `simulatore-traffico-${id}`;

function leggiOverlay(id) {
  try { return localStorage.getItem(chiaveOverlay(id)) !== '0'; } catch (e) { return true; }  // di partenza: acceso
}

const tooltipAttivi = () => statoOverlay.tooltip !== false;

/* Gli indici dei tratti che i filtri lasciano in mappa. `da`: la legenda o il comando appena usato. */
function trattiRimasti(da) {
  if (App.modo === 'risultato' && da === 'traffico') {
    const dati = App.mappa.getSource('esito').serialize().data.features;
    return indiciVisibili(dati, vista, App.mostrato ? App.mostrato.soglia : 20, trafficoNascosto, $('fetta').value === '');
  }
  return interventiMostrati().filter((iv) => !tipiNascosti.has(iv.tipo))
    .flatMap((iv) => iv.tratto.map((a) => App.perArco.get(a.arco_id))).filter((i) => i !== undefined);
}

/* Non muove la mappa mentre si sceglie un tratto o si sta scattando la stampa. */
function adattaAiVisibili(da = 'traffico') {
  if (statoOverlay.livezoom === false || App.scelta || App.catturando || App.ripristino) return;
  inquadra(trattiRimasti(da), 60);
}

function creaAssi() {
  const m = App.mappa;
  const contenitore = m.getContainer();
  const [x, y] = ['cad-x', 'cad-y'].map((c) => {
    const l = nuovo('div', undefined, `cad-asse ${c}`);
    l.hidden = true;
    l.setAttribute('aria-hidden', 'true');
    contenitore.append(l);
    return l;
  });
  const mostraAssi = (si) => { x.hidden = y.hidden = !si; };
  let trascino = false;
  m.on('mousemove', (e) => {
    if (statoOverlay.cad === false || trascino || e.originalEvent.pointerType === 'touch') { mostraAssi(false); return; }
    x.style.top = `${e.point.y}px`;
    y.style.left = `${e.point.x}px`;
    mostraAssi(true);
  });
  // trascinando la mappa il puntatore torna la mano: gli assi tornano al rilascio
  m.on('dragstart', () => { trascino = true; mostraAssi(false); });
  m.on('dragend', () => { trascino = false; });
  contenitore.addEventListener('mouseleave', () => mostraAssi(false));
  return mostraAssi;
}

let mostraAssi = () => {};

/* Casella e mappa, senza salvare la scelta. */
function applicaOverlay(id, acceso) {
  statoOverlay[id] = acceso;
  $(`opz-${id}`).checked = acceso;
  if (id === 'cad' && !acceso) mostraAssi(false);
  if (id === 'tooltip' && !acceso) chiudiSuggerimento();
}

function creaOverlay() {
  mostraAssi = creaAssi();
  const scheda = nuovo('div', undefined, 'opz-scheda');
  scheda.append(nuovo('h3', 'Sopra la mappa'), ...OPZIONI_OVERLAY.map((o) => {
    statoOverlay[o.id] = leggiOverlay(o.id);
    const riga = nuovo('label', undefined, 'interruttore opz-riga');
    const ico = nuovo('span', undefined, 'opz-ico');
    // testo fisso dichiarato qui sopra, mai dati
    ico.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${o.icona}</svg>`;
    const testi = nuovo('span', undefined, 'opz-testi');
    testi.append(nuovo('strong', o.titolo), nuovo('small', o.testo));
    const casella = nuovo('input');
    casella.type = 'checkbox';
    casella.id = `opz-${o.id}`;
    casella.setAttribute('role', 'switch');
    casella.checked = statoOverlay[o.id];
    casella.addEventListener('change', () => {
      applicaOverlay(o.id, casella.checked);
      try { localStorage.setItem(chiaveOverlay(o.id), casella.checked ? '1' : '0'); } catch (e) { /* vale per la sessione */ }
    });
    riga.append(ico, testi, casella);
    return riga;
  }));
  $('overlay-opzioni').replaceChildren(scheda);

  // questi ascolti arrivano dopo quelli che applicano il filtro: la mappa è già aggiornata
  $('fetta').addEventListener('change', () => adattaAiVisibili('traffico'));
  document.querySelectorAll('[data-vista]').forEach((b) => b.addEventListener('click', () => adattaAiVisibili('traffico')));
  ['interventi', 'traffico'].forEach((quale) => $(`legenda-${quale}`).addEventListener('click', (e) => {
    if (e.target.closest('button')) adattaAiVisibili(quale);
  }));
}

if (typeof module !== 'undefined') module.exports = { classeDiTraffico, indiciVisibili };
