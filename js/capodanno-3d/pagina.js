// Comandi della pagina. La mappa 3D si carica subito: ogni visita consuma quota Cesium ion.
import { estendi, apriLivelli, mostraEsplora, conta, voceLivello } from './barra.js';
const $ = (id) => document.getElementById(id);
const palco = $('palco'), tasto = $('tasto'), stato = $('stato');
const voce = new Audio();
const capitoli = $('capitoli');
let indice = -1, istante = 0;
// colore e icona (tracciati SVG 24×24) di ogni capitolo, nell'ordine di scena.CAPITOLI
const STILE = [
  ['#ffd23f', 'M12 3l2.6 5.8 6.4.6-4.8 4.2 1.4 6.2L12 16.6 6.4 19.8l1.4-6.2L3 9.4l6.4-.6z'],
  ['#d9925a', 'M3 10l9-6 9 6zM5 10v8M10 10v8M14 10v8M19 10v8M3 20h18'],
  ['#00c8ff', 'M3 8h18v12H3zM8 3l4 5 4-5'],
  ['#ff4550', 'M3 8h18v7H3zM6 15v5M18 15v5M7 8l-3 7M13 8l-3 7M19 8l-3 7'],
  ['#ff9d0a', 'M12 3a9 9 0 100 18 9 9 0 000-18zM9.5 17V8h3a2.5 2.5 0 010 5h-3M5.7 5.7l12.6 12.6'],
  ['#ffe000', 'M5 4h14v13H5zM5 11h14M8 17v3M16 17v3M8 14h.1M16 14h.1'],
  ['#2fe08a', 'M10 3h4v5l2 3v10H8V11l2-3zM3 3l18 18'],
  ['#6ea4ff', 'M3 7h18v3a2 2 0 000 4v3H3v-3a2 2 0 000-4zM14 7v10'],
];
const ICONE = { avvia: '▶', pausa: '❚❚', rivedi: '↻' };
function comando(icona, nome) {
  tasto.textContent = ICONE[icona];
  tasto.setAttribute('aria-label', nome);
  tasto.title = nome;
}

// linea del tempo: un segmento per capitolo, largo quanto dura
const fine = (i) => scena.CAPITOLI[i + 1]?.t ?? scena.DURATA;
function creaCapitoli() {
  scena.CAPITOLI.forEach((c, i) => {
    const [colore, tracciato] = STILE[i];
    const b = document.createElement('button');
    b.type = 'button';
    b.title = c.nome;
    b.style.setProperty('--c', colore);
    b.style.flexGrow = fine(i) - c.t;
    b.innerHTML = `<span class="pista"><span></span></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${tracciato}"/></svg><span class="nome">${c.nome}</span>`;
    // un clic sulla pista va in quel punto, sul resto va all'inizio del capitolo
    b.onclick = (e) => {
      const r = b.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
      vai(e.detail && e.clientY - r.top < 18 ? c.t + Math.max(0, x) * (fine(i) - c.t) : c.t + 0.5);
    };
    capitoli.append(b);
  });
  capitoli.hidden = false;
  segna(0);
}
function segna(t) {
  istante = t;
  const i = scena.CAPITOLI.findLastIndex((c) => t >= c.t);
  [...capitoli.children].forEach((b, k) => {
    const q = k < i ? 1 : k > i ? 0 : (t - scena.CAPITOLI[k].t) / (fine(k) - scena.CAPITOLI[k].t);
    b.style.setProperty('--q', Math.min(1, q));
  });
  if (i === indice) return;
  indice = i;
  [...capitoli.children].forEach((b, k) => b.setAttribute('aria-current', k === i));
  $('corrente').textContent = scena.CAPITOLI[i].nome;
  $('corrente').style.color = STILE[i][0];
}
capitoli.onkeydown = (e) => {
  const passo = { ArrowLeft: -5, ArrowRight: 5 }[e.key];
  if (passo) { e.preventDefault(); vai(Math.min(scena.DURATA - 0.1, Math.max(0, istante + passo))); }
};
async function vai(t) {
  if (libero) racconto();
  voce.currentTime = t;
  segna(t);
  if (!gira) await prepara(t, 3000);
}
let scena, gira = false, libero = false;
const mano = $('mano');

const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
function errore(testo) {
  voce.pause();
  stato.textContent = testo;
  stato.hidden = false;
  tasto.hidden = true;
}
// disegna all'istante t finché i tile non sono arrivati (o scade il tempo)
async function prepara(t, limite) {
  const fine = performance.now() + limite;
  let fermi = 0;
  while (fermi < 5 && performance.now() < fine && !libero && !gira) {
    scena.disegna(t);
    fermi = scena.inArrivo() === 0 ? fermi + 1 : 0;
    await dorme(30);
  }
}

async function carica() {
  tasto.disabled = true;
  stato.textContent = 'Carico le mappe 3D…';
  try {
    const { TOKEN_ION } = await import('./config.js');
    if (!TOKEN_ION) return errore('La mappa 3D non è ancora attiva: manca il token Cesium ion.');
    scena = await import('./scena.js');
    adatta();
    // l'audio si scarica per intero: così si può saltare avanti e indietro ovunque
    const r = await fetch('js/capodanno-3d/voce.mp3');
    if (!r.ok) throw new Error('audio ' + r.status);
    voce.src = URL.createObjectURL(await r.blob());
    palco.classList.add('acceso');
    await prepara(16, 12000);
    await prepara(0, 6000);
    if (scena.inArrivo() === 99) return errore('Le mappe 3D non arrivano (token non valido o quota esaurita). Riprovate più tardi.');
  } catch (e) {
    console.error(e);
    return errore('Questo browser non riesce a mostrare la mappa 3D.');
  }
  stato.hidden = true;
  tasto.disabled = false;
  comando('avvia', 'Avvia');
  tasto.onclick = alterna;
  tasto.className = 'tondo';
  $('corrente').hidden = false;
  adatta();
  creaCapitoli();
  creaLivelli();
  mano.hidden = false;
}

let attesa = 0, ultimaAttesa = 0;
function giro() {
  if (!gira) return;
  const ora = performance.now();
  scena.disegna(voce.currentTime);
  segna(voce.currentTime);
  // troppi tile in arrivo: ferma la voce, al massimo 4 s, non più di una volta ogni 10
  if (!attesa && scena.inArrivo() > 40 && ora - ultimaAttesa > 10000 && !voce.paused) { attesa = ora; voce.pause(); }
  else if (attesa && (scena.inArrivo() < 8 || ora - attesa > 4000)) { attesa = 0; ultimaAttesa = ora; voce.play(); }
  requestAnimationFrame(giro);
}
async function alterna() {
  if (libero) racconto();
  if (gira) return ferma('avvia', 'Riprendi');
  if (voce.ended) voce.currentTime = 0;
  gira = true;
  voce.play().catch(() => ferma('avvia', 'Riprendi'));
  comando('pausa', 'Pausa');
  palco.classList.add('in-onda');
  giro();
}
function ferma(icona, nome) {
  gira = false;
  attesa = 0;
  voce.pause();
  comando(icona, nome);
  palco.classList.remove('in-onda');
}

function esplora() {
  if (gira) ferma('avvia', 'Riprendi');
  libero = true;
  mostraEsplora(true);
  if (innerWidth > 700) { estendi(true); apriLivelli(true); } // sul telefono si apre a richiesta
  mano.textContent = '↩ Racconto';
  mano.title = 'Torna al racconto';
  mano.setAttribute('aria-label', mano.title);
  $('aiuto').hidden = false;
  adatta();
  scena.esplora(voce.currentTime);
  vista2d(false);
  const giroLibero = () => {
    if (!libero) return;
    scena.disegnaLibero();
    $('ago').style.transform = `rotate(${scena.direzione()}rad)`;
    requestAnimationFrame(giroLibero);
  };
  giroLibero();
}
function racconto() {
  libero = false;
  mostraEsplora(false);
  scena.lascia();
  mano.textContent = '✋ Esplora';
  mano.title = 'Muovi tu la mappa';
  mano.setAttribute('aria-label', mano.title);
  $('aiuto').hidden = true;
  chiudi();
  adatta();
  prepara(voce.currentTime, 3000);
}

carica();
// si condivide la pagina di PalermoHub che incornicia questa, non l'indirizzo dell'iframe
const INDIRIZZO = 'https://palermohub.opendatasicilia.it/capodanno_2027.html';
$('condividi').onclick = async () => {
  const dati = { title: 'Capodanno 2027 a Palermo in 3D', text: 'Strade chiuse, divieti di sosta e ingressi di Capodanno sulla città in 3D.', url: INDIRIZZO };
  if (navigator.share) {
    try { return await navigator.share(dati); } catch (e) { if (e.name === 'AbortError') return; }
  }
  let testo = 'Link copiato';
  // se la copia non è permessa (dentro un iframe) si mostra l'indirizzo, da selezionare
  try { await navigator.clipboard.writeText(INDIRIZZO); } catch { testo = INDIRIZZO; }
  const avviso = $('avviso');
  avviso.textContent = testo;
  avviso.hidden = false;
  clearTimeout(avviso.timer);
  avviso.timer = setTimeout(() => { avviso.hidden = true; }, testo === INDIRIZZO ? 9000 : 2500);
};
// 2D blocca inclinazione e rotazione; in 3D la bussola mostra il nord e lo rimette in su
function vista2d(si) {
  $('due-d').setAttribute('aria-pressed', si);
  $('due-d').dataset.tip = si ? 'Torna alla vista 3D' : 'Vista 2D';
  $('bussola').hidden = si;
}
$('due-d').onclick = () => {
  const si = $('due-d').getAttribute('aria-pressed') !== 'true';
  chiudi();
  scena.piatta(si);
  vista2d(si);
};
$('bussola').onclick = () => { chiudi(); scena.nord(); };
$('casa').onclick = () => { chiudi(); scena.casa(); };
$('avvicina').onclick = () => { chiudi(); scena.zoom(0.7); };
$('allontana').onclick = () => { chiudi(); scena.zoom(1 / 0.7); };
mano.onclick = () => (libero ? racconto() : esplora());
// interruttori dei livelli, visibili in «Esplora»
function creaLivelli() {
  for (const l of scena.LIVELLI) {
    $('voci').append(voceLivello(l, (si) => { chiudi(); scena.mostraLivello(l.id, si); }));
  }
  conta();
  // secondo livello: si vede solo quello che dispone l'ordinanza scelta
  const gruppo = document.createElement('details'), titolo = document.createElement('summary');
  titolo.textContent = 'Per ordinanza';
  gruppo.append(titolo);
  for (const o of scena.ORDINANZE) {
    const riga = document.createElement('label'), scelta = document.createElement('input');
    scelta.type = 'radio';
    scelta.name = 'ordinanza';
    scelta.checked = !o.id;
    scelta.onchange = () => { chiudi(); scena.mostraOrdinanza(o.id); };
    riga.append(scelta, o.id ? `${o.id} · ${o.nome}` : o.nome);
    gruppo.append(riga);
  }
  $('voci').append(gruppo);
}

// la scena riempie la finestra; i comandi in basso ne coprono una fascia
function adatta() {
  if (!scena) return;
  const r = $('palco').getBoundingClientRect();
  scena.adatta(r.width, r.height, $('plancia').offsetHeight);
  document.documentElement.style.setProperty('--plancia', `${$('plancia').offsetHeight}px`);
  if (!gira && !libero) scena.disegna(voce.currentTime);
}
addEventListener('resize', adatta);

// esplorazione: nome passando sopra, scheda al clic o al tocco
const sopra = $('sopra'), nome = $('nome'), scheda = $('scheda');
let giu = null;
function sotto(e) {
  const r = sopra.getBoundingClientRect();
  return scena.cerca((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, (e.pointerType === 'mouse' ? 10 : 22) / r.width);
}
function accanto(el, e) {
  el.hidden = false;
  el.style.left = Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, e.clientX + 14)) + 'px';
  el.style.top = Math.max(8, Math.min(innerHeight - el.offsetHeight - 8, e.clientY + 14)) + 'px';
}
function chiudi() { nome.hidden = scheda.hidden = true; sopra.style.cursor = ''; }
function apri(voci, e) {
  const contenuto = voci.slice(0, 5).map((v) => {
    const art = document.createElement('article'), h = document.createElement('h2');
    art.style.setProperty('--c', v.colore);
    h.textContent = v.titolo;
    art.append(h, ...v.blocchi.map((righe) => {
      const d = document.createElement('div');
      d.append(...righe.map((t) => Object.assign(document.createElement('p'), { textContent: t })));
      return d;
    }));
    return art;
  });
  const x = Object.assign(document.createElement('button'), { type: 'button', textContent: '✕', className: 'chiudi', onclick: chiudi });
  x.setAttribute('aria-label', 'Chiudi');
  scheda.replaceChildren(x, ...contenuto);
  nome.hidden = true;
  accanto(scheda, e);
}
sopra.addEventListener('pointerdown', (e) => { giu = [e.clientX, e.clientY]; nome.hidden = true; });
sopra.addEventListener('pointerup', (e) => {
  const fermo = giu && Math.hypot(e.clientX - giu[0], e.clientY - giu[1]) < 8;
  giu = null;
  if (!scena || tasto.disabled) return;
  if (!libero) { if (fermo) alterna(); return; }
  if (!fermo) return;
  const voci = sotto(e);
  if (voci.length) apri(voci, e); else scheda.hidden = true;
});
sopra.addEventListener('pointermove', (e) => {
  if (!libero || e.pointerType !== 'mouse') return;
  if (giu) { if (Math.hypot(e.clientX - giu[0], e.clientY - giu[1]) >= 8) scheda.hidden = true; return; }
  const voci = sotto(e);
  sopra.style.cursor = voci.length ? 'pointer' : '';
  if (!voci.length || !scheda.hidden) { nome.hidden = true; return; }
  nome.textContent = voci[0].titolo + (voci.length > 1 ? `  +${voci.length - 1}` : '');
  accanto(nome, e);
});
sopra.addEventListener('wheel', () => { nome.hidden = scheda.hidden = true; }, { passive: true });
sopra.addEventListener('pointerleave', () => { nome.hidden = true; });
addEventListener('keydown', (e) => { if (e.key === 'Escape') scheda.hidden = true; });
voce.onended = () => { scena.disegna(scena.DURATA); ferma('rivedi', 'Rivedi'); };
document.addEventListener('visibilitychange', () => { if (document.hidden && gira) ferma('avvia', 'Riprendi'); });
