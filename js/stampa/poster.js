// Stampa «poster» in PNG, JPG o PDF: mappa a tutta pagina con banner del titolo, legende dei layer accesi a riquadri, barra di scala,
// rosa dei venti e piede con fonti, crediti della stampa e attribuzioni delle basi cartografiche. Impaginazione ispirata alle mappe
// mensili dell'INGV, come nell'app Terremoti Italia di OpenDataSicilia da cui questo modulo deriva.
// Ispirato a Layout Composer (Defani Arman Alfitriansyah, MIT, https://github.com/Defani/Layout-Composer): nessun codice copiato.
import { t as tr, localeIntl } from './testi.js';
import { FORMATI, barraScala, scalaDaZoom } from './motore.js';
import { disegnaSegnaposto } from './contenuti.js';
import { LARGHEZZA_PX, aCapo, altezzaRiquadro, altezzaScala, boxScala, elencoCompleto, elencoStrade, riquadro, unita } from './riquadri.js';

const MM_PX_CSS = 25.4 / 96; // lato di un pixel CSS sul foglio, in mm
const BLU = '#0b4f7a';
const LOGO = 'img/opendatasicilia.png';

// Pagina intera (senza margini) in mm
export function paginaMm(formato, direzione) {
  const [corto, lungo] = FORMATI[formato];
  return direzione === 'landscape' ? { larghezza: lungo, altezza: corto } : { larghezza: corto, altezza: lungo };
}

// Zoom che porta la vista attuale sul foglio: stesso territorio, riquadro di dimensioni diverse (mai oltre il riquadro più stretto)
export function zoomPerPagina(zoomVista, vistaPx, paginaPx) {
  return zoomVista + Math.log2(Math.min(paginaPx.larghezza / vistaPx.larghezza, paginaPx.altezza / vistaPx.altezza));
}

// Dispone `testo` su più righe di larghezza massima `max` (nell'unità del contesto corrente)
export function spezzaRighe(ctx, testo, max) {
  const righe = [];
  let corrente = '';
  for (const parola of testo.split(/\s+/).filter(Boolean)) {
    const prova = corrente ? `${corrente} ${parola}` : parola;
    if (corrente && ctx.measureText(prova).width > max) { righe.push(corrente); corrente = parola; } else corrente = prova;
  }
  if (corrente) righe.push(corrente);
  return righe;
}

// Scheda arrotondata con ombra morbida (u = px per mm: l'ombra non segue la scala del contesto)
function carta(ctx, u, x, y, w, h, r = 1.2, riempimento = 'rgba(255,255,255,.95)') {
  ctx.save();
  ctx.shadowColor = 'rgba(15,23,42,.38)'; ctx.shadowBlur = 1.8 * u; ctx.shadowOffsetY = 0.6 * u;
  ctx.fillStyle = riempimento;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
  ctx.restore();
  ctx.strokeStyle = 'rgba(15,23,42,.2)'; ctx.lineWidth = 0.15;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.stroke();
}

// Bussola: disco bianco, anello, stella a quattro punte con il nord evidenziato
function roseDeiVenti(ctx, u, x, y, r) {
  carta(ctx, u, x - r * 1.25, y - r * 1.25, r * 2.5, r * 2.5, r * 1.25);
  ctx.strokeStyle = BLU; ctx.lineWidth = 0.25;
  ctx.beginPath(); ctx.arc(x, y, r * 1.02, 0, 2 * Math.PI); ctx.stroke();
  ctx.lineWidth = 0.1; ctx.beginPath(); ctx.arc(x, y, r * 0.86, 0, 2 * Math.PI); ctx.stroke();
  const punta = (ang, lungo, largo, colore) => {
    ctx.fillStyle = colore;
    ctx.beginPath();
    ctx.moveTo(x + lungo * Math.sin(ang), y - lungo * Math.cos(ang));
    ctx.lineTo(x + largo * Math.sin(ang + Math.PI / 4), y - largo * Math.cos(ang + Math.PI / 4));
    ctx.lineTo(x, y);
    ctx.lineTo(x + largo * Math.sin(ang - Math.PI / 4), y - largo * Math.cos(ang - Math.PI / 4));
    ctx.closePath(); ctx.fill();
  };
  [Math.PI / 4, 3 * Math.PI / 4, 5 * Math.PI / 4, 7 * Math.PI / 4].forEach(a => punta(a, r * 0.55, r * 0.17, '#94a3b8'));
  [Math.PI / 2, Math.PI, 3 * Math.PI / 2].forEach(a => punta(a, r * 0.78, r * 0.2, '#334155'));
  punta(0, r * 0.82, r * 0.22, '#111');
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, r * 0.07, 0, 2 * Math.PI); ctx.fill();
  ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `bold ${r * 0.42}px Montserrat, sans-serif`;
  ctx.fillText('N', x, y - r * 1.58);
}

// Segnaposto del luogo: in pagina sono elementi sopra la mappa, quindi la cattura non li prende
export function disegnaSegnapostoSu(ctx, proj, area, segnaposto, raggio, origine = { x: 0, y: 0 }) {
  for (const s of segnaposto) {
    const q = proj.verso(s.lon, s.lat);
    if (q.x < 0 || q.y < 0 || q.x > area.larghezza || q.y > area.altezza) continue;
    disegnaSegnaposto(ctx, origine.x + q.x, origine.y + q.y, raggio, s.emoji, s.colore, s.cartello, true, s.logo);
  }
}

// Corpo base del testo: 2,4 mm su A4 orizzontale, proporzionale sugli altri formati
export const corpoTesto = larghezzaPagina => Math.max(2.4, larghezzaPagina / 120);

// I riquadri crescono meno del foglio: su un foglio grande restano leggibili e ci sta più elenco
const pxLegende = (corpo) => unita(Math.min(corpo, 2.5 + (corpo - 2.4) * 0.4));

// Area della mappa e fascia delle legende sulla pagina (mm). Le legende stanno fuori dalla mappa, così non
// coprono le strade: a destra su due colonne nel foglio orizzontale, in basso su tre in quello verticale.
// `posizione` = 'fuori' (fascia) oppure 'mappa' (riquadri sopra la mappa, che allora prende tutto il foglio)
export function areaMappaPoster(formato, direzione, posizione = 'fuori') {
  const p = paginaMm(formato, direzione);
  const corpo = corpoTesto(p.larghezza);
  const bordo = corpo * 3;
  const banner = corpo * 8;
  const margine = bordo * 0.6; // tra la fascia e il bordo del foglio
  const stacco = bordo * 0.9; // tra la mappa (con le sue coordinate) e la fascia
  const x = bordo, y = banner + bordo;
  const comune = { x, y, banner, bordo };
  if (posizione === 'mappa') {
    const larghezza = p.larghezza - 2 * bordo;
    const px = Math.min(pxLegende(corpo) * 0.85, (larghezza * 0.28) / LARGHEZZA_PX);
    return { ...comune, larghezza, altezza: p.altezza - y - bordo, px, colonna: LARGHEZZA_PX * px, colonne: 1, pannello: null };
  }
  if (direzione === 'landscape') {
    const px = pxLegende(corpo) * 0.85;
    const colonna = LARGHEZZA_PX * px;
    const largaFascia = 2 * colonna + 8 * px;
    const larghezza = p.larghezza - x - stacco - margine - largaFascia;
    const altezza = p.altezza - y - bordo;
    return { ...comune, larghezza, altezza, px, colonna, colonne: 2,
      pannello: { x: x + larghezza + stacco, y, larghezza: largaFascia, altezza } };
  }
  const largaFascia = p.larghezza - 2 * margine;
  const px = Math.min(pxLegende(corpo) * 0.9, (largaFascia / 3 - 4 * unita(corpo)) / LARGHEZZA_PX);
  const colonna = (largaFascia - 16 * px) / 3; // le tre colonne riempiono la fascia
  const altoFascia = (p.altezza - y - margine) * 0.34;
  const altezza = p.altezza - y - stacco - altoFascia - margine;
  return { ...comune, larghezza: p.larghezza - 2 * bordo, altezza, px, colonna, colonne: 3,
    pannello: { x: margine, y: y + altezza + stacco, larghezza: largaFascia, altezza: altoFascia } };
}

// — proiezione Web Mercator per graticola e scala: stessa matematica di MapLibre (mondo = 512 px × 2^zoom) —
const mercX = lng => (lng + 180) / 360;
const mercY = lat => { const s = Math.sin(lat * Math.PI / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };

// `area` = dimensioni della mappa in mm; le coordinate restituite sono in mm dall'angolo in alto a sinistra della mappa
export function proiettore(centro, zoom, area) {
  const mondo = 512 * 2 ** zoom * MM_PX_CSS;
  const cx = mercX(centro.lng);
  const cy = mercY(centro.lat);
  return {
    verso: (lng, lat) => ({ x: area.larghezza / 2 + (mercX(lng) - cx) * mondo, y: area.altezza / 2 + (mercY(lat) - cy) * mondo }),
    lng: x => ((x - area.larghezza / 2) / mondo + cx) * 360 - 180,
    lat: y => Math.atan(Math.sinh(Math.PI * (1 - 2 * ((y - area.altezza / 2) / mondo + cy)))) * 180 / Math.PI,
  };
}

const PASSI_GRIGLIA = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20];
// Passo della graticola in gradi: il più piccolo che non supera circa 6 linee sull'estensione data
export const passoGriglia = gradi => PASSI_GRIGLIA.find(p => gradi / p <= 6) ?? PASSI_GRIGLIA.at(-1);

// «12°30′ E», «38° N»; sotto i 3′ di passo gradi decimali
export function etichettaGradi(valore, asse, passo) {
  const lettera = asse === 'lng' ? (valore < 0 ? 'W' : 'E') : (valore < 0 ? 'S' : 'N');
  const assoluto = Math.abs(valore);
  if (passo < 0.05) return `${assoluto.toFixed(2)}° ${lettera}`;
  let g = Math.floor(assoluto + 1e-9);
  let m = Math.round((assoluto - g) * 60);
  if (m === 60) { g += 1; m = 0; }
  return m === 0 ? `${g}° ${lettera}` : `${g}°${String(m).padStart(2, '0')}′ ${lettera}`;
}

// Valori multipli di `passo` dentro [min, max]
export function valoriGriglia(min, max, passo) {
  const da = Math.ceil(min / passo - 1e-9);
  const a = Math.floor(max / passo + 1e-9);
  return Array.from({ length: Math.max(0, a - da + 1) }, (_, i) => Math.round((da + i) * passo * 1e6) / 1e6);
}

// Cornice a fascia a segmenti bianchi e neri (uno per intervallo di graticola), graticola e coordinate sui quattro lati
// Luminosità media (0–255) della mappa: la graticola cambia colore sulle basi scure (satellite, scuro) e su quelle chiare
export function luminosita(immagine, ritaglio) {
  const c = Object.assign(document.createElement('canvas'), { width: 24, height: 24 });
  const g = c.getContext('2d', { willReadFrequently: true });
  if (ritaglio) g.drawImage(immagine, ritaglio.x, ritaglio.y, ritaglio.w, ritaglio.h, 0, 0, 24, 24); else g.drawImage(immagine, 0, 0, 24, 24);
  const d = g.getImageData(0, 0, 24, 24).data;
  let somma = 0;
  for (let i = 0; i < d.length; i += 4) somma += 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
  return somma / (d.length / 4);
}

function cornice(ctx, m, proj, corpo, conGriglia, scuro = false) {
  const fascia = corpo * 0.4;
  const { x, y, larghezza: w, altezza: h } = m;
  const estremi = { lngMin: proj.lng(0), lngMax: proj.lng(w), latMax: proj.lat(0), latMin: proj.lat(h) };
  const passo = passoGriglia(Math.max(estremi.lngMax - estremi.lngMin, (estremi.latMax - estremi.latMin) * (w / h)));
  const meridiani = valoriGriglia(estremi.lngMin, estremi.lngMax, passo);
  const paralleli = valoriGriglia(estremi.latMin, estremi.latMax, passo);
  const xs = meridiani.map(v => proj.verso(v, estremi.latMax).x);
  const ys = paralleli.map(v => proj.verso(estremi.lngMin, v).y);
  const tratti = (posizioni, lunghezza) => { const p = [0, ...posizioni, lunghezza]; return p.slice(0, -1).map((da, i) => [da, p[i + 1]]); };

  if (conGriglia) {
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    const linee = () => {
      ctx.beginPath();
      xs.forEach(px => { ctx.moveTo(x + px, y); ctx.lineTo(x + px, y + h); });
      ys.forEach(py => { ctx.moveTo(x, y + py); ctx.lineTo(x + w, y + py); });
      ctx.stroke();
    };
    // sottile ma leggibile su ogni base: alone di contrasto sotto e filo sopra, chiari sulle basi scure e scuri su quelle chiare
    ctx.setLineDash([]);
    ctx.strokeStyle = scuro ? 'rgba(0,0,0,.6)' : 'rgba(255,255,255,.9)'; ctx.lineWidth = Math.max(0.5, corpo * 0.2); linee();
    ctx.setLineDash([corpo * 0.7, corpo * 0.45]);
    ctx.strokeStyle = scuro ? '#fff' : '#111'; ctx.lineWidth = Math.max(0.2, corpo * 0.085); linee();
    ctx.restore();
  }
  // fascia a scacchi: nera e bianca alternate fra due linee della graticola
  ctx.lineWidth = 0.08; ctx.strokeStyle = '#111';
  tratti(xs, w).forEach(([da, a], i) => {
    ctx.fillStyle = i % 2 ? '#fff' : '#111';
    ctx.fillRect(x + da, y - fascia, a - da, fascia); ctx.fillRect(x + da, y + h, a - da, fascia);
  });
  tratti(ys, h).forEach(([da, a], i) => {
    ctx.fillStyle = i % 2 ? '#fff' : '#111';
    ctx.fillRect(x - fascia, y + da, fascia, a - da); ctx.fillRect(x + w, y + da, fascia, a - da);
  });
  ctx.strokeStyle = '#111'; ctx.lineWidth = 0.12;
  ctx.strokeRect(x - fascia, y - fascia, w + 2 * fascia, h + 2 * fascia);
  ctx.lineWidth = 0.2; ctx.strokeRect(x, y, w, h);

  // coordinate: meridiani sopra e sotto, paralleli ai lati (testo ruotato)
  ctx.fillStyle = '#111'; ctx.font = `${corpo * 0.9}px Montserrat, sans-serif`;
  meridiani.forEach((v, i) => {
    const t = etichettaGradi(v, 'lng', passo);
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(t, x + xs[i], y - fascia - corpo * 0.3);
    ctx.textBaseline = 'top'; ctx.fillText(t, x + xs[i], y + h + fascia + corpo * 0.25);
  });
  paralleli.forEach((v, i) => {
    const t = etichettaGradi(v, 'lat', passo);
    ctx.textAlign = 'center';
    ctx.save(); ctx.translate(x - fascia - corpo * 0.25, y + ys[i]); ctx.rotate(-Math.PI / 2); ctx.textBaseline = 'bottom'; ctx.fillText(t, 0, 0); ctx.restore();
    ctx.save(); ctx.translate(x + w + fascia + corpo * 0.25, y + ys[i]); ctx.rotate(Math.PI / 2); ctx.textBaseline = 'bottom'; ctx.fillText(t, 0, 0); ctx.restore();
  });
  ctx.textBaseline = 'middle';
}

// Disegna il poster sulla pagina `canvas`: sfondo bianco, banner (titolo e crediti), mappa incorniciata con graticola, legenda, scala, rosa dei venti.
// Le misure sono in mm: il contesto è scalato di `u` px/mm. `mappa` = { immagine, ritaglio? } con ritaglio opzionale { x, y, w, h } in px dell'immagine.
// `vista` = { centro, zoom } con cui la mappa è stata resa: servono per la graticola e la barra di scala.
export function disegnaPoster(canvas, opzioni) {
  const { pagina, formato, direzione, titolo, sottotitolo, attribuzioni, logo, data, mappa, vista } = opzioni;
  const legende = opzioni.legende ?? [];
  const el = { legenda: true, strade: true, scala: true, rosa: true, griglia: true, ...opzioni.elementi }; // avvertenza, cornice, fonte dei dati, logo e attribuzioni ci sono sempre
  const strade = opzioni.strade ?? [];
  const ctx = canvas.getContext('2d');
  ctx.textRendering = 'geometricPrecision'; // a corpi di pochi millimetri la spaziatura altrimenti si sgrana
  const u = canvas.width / pagina.larghezza;
  ctx.save();
  ctx.scale(u, u);
  const { larghezza: L, altezza: A } = pagina;
  const corpo = corpoTesto(L);
  const m = areaMappaPoster(formato, direzione, opzioni.posizione);
  const margine = corpo * 1.3; // distanza degli elementi dal bordo della mappa
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, L, A);

  // Mappa
  if (mappa?.immagine) {
    const r = mappa.ritaglio;
    if (r) ctx.drawImage(mappa.immagine, r.x, r.y, r.w, r.h, m.x, m.y, m.larghezza, m.altezza);
    else ctx.drawImage(mappa.immagine, m.x, m.y, m.larghezza, m.altezza);
  }
  const proj = proiettore(vista.centro, vista.zoom, m);
  cornice(ctx, m, proj, corpo, el.griglia, mappa?.immagine ? luminosita(mappa.immagine, mappa.ritaglio) < 120 : false);

  if (opzioni.segnaposto?.length) disegnaSegnapostoSu(ctx, proj, m, opzioni.segnaposto, corpo * 1.3, m);

  // Banner del titolo: sfumatura blu, reticolo in filigrana e filo grigio; a destra due blocchi di crediti (fuori dalla mappa)
  const gb = ctx.createLinearGradient(0, 0, L, 0);
  gb.addColorStop(0, '#093a5c'); gb.addColorStop(0.55, BLU); gb.addColorStop(1, '#2a8fc4');
  ctx.fillStyle = gb; ctx.fillRect(0, 0, L, m.banner);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, L, m.banner); ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.lineWidth = 0.18;
  ctx.beginPath();
  const passoReticolo = m.banner * 0.5;
  for (let gx = L * 0.55; gx < L; gx += passoReticolo) { ctx.moveTo(gx, 0); ctx.lineTo(gx - m.banner * 0.6, m.banner); }
  for (let gy = passoReticolo; gy < m.banner; gy += passoReticolo) { ctx.moveTo(L * 0.5, gy); ctx.lineTo(L, gy); }
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#94a3b8'; ctx.fillRect(0, m.banner - corpo * 0.3, L, corpo * 0.3);
  // Logo ODS prima del titolo (è scuro: un riquadro bianco arrotondato lo fa leggere sul blu)
  let xTitolo = corpo * 1.8;
  if (logo) {
    const hl = m.banner - corpo * 3.2, lw = hl * (logo.naturalWidth / logo.naturalHeight), lx = corpo * 1.8, ly = (m.banner - corpo * 0.3 - hl) / 2;
    ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.beginPath(); ctx.roundRect(lx - corpo * 0.4, ly - corpo * 0.4, lw + corpo * 0.8, hl + corpo * 0.8, corpo * 0.8); ctx.fill();
    ctx.drawImage(logo, lx, ly, lw, hl);
    xTitolo = lx + lw + corpo * 1.5;
  }
  const wTitolo = L * 0.35 - corpo * 1.2 - xTitolo;
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left';
  ctx.font = `bold ${corpo * 2.2}px Montserrat, sans-serif`;
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 0.8 * u; ctx.shadowOffsetY = 0.25 * u;
  // un titolo lungo va su due righe e si rimpicciolisce: schiacciato non si legge
  let corpoTitolo = corpo * 2.2;
  let righeTitolo = aCapo(ctx, titolo, wTitolo);
  while (righeTitolo.length > 2 || (righeTitolo.length > 1 && corpoTitolo > corpo * 1.55)) {
    if (corpoTitolo <= corpo * 1.1) break;
    corpoTitolo *= 0.92;
    ctx.font = `bold ${corpoTitolo}px Montserrat, sans-serif`;
    righeTitolo = aCapo(ctx, titolo, wTitolo);
  }
  righeTitolo.slice(0, 2).forEach((r, i, tutte) => ctx.fillText(r, xTitolo, m.banner * (tutte.length > 1 ? 0.24 + i * 0.25 : 0.4)));
  ctx.restore();
  ctx.font = `${corpo * 0.95}px Montserrat, sans-serif`;
  ctx.fillStyle = 'rgba(255,255,255,.88)';
  ctx.fillText(sottotitolo, xTitolo, m.banner * 0.76, wTitolo);

  // Blocco 1: fonte dei dati, realizzazione, link all'app, attribuzioni delle basi. Blocco 2: avvertenza
  const yC = corpo * 0.8, hC = m.banner - corpo * 0.3 - 2 * yC; // altezza utile delle schede
  const xIni = L * 0.35, xFin = L - corpo * 1.5, gap = corpo * 0.8;
  const w1 = (xFin - xIni - gap) * 0.56, w2 = xFin - xIni - gap - w1;
    const tagliaA = (righe, n) => righe.length <= n ? righe : [...righe.slice(0, n - 1), `${righe[n - 1].replace(/[\s·,;.]+$/, '')}…`];
  ctx.font = `${corpo * 0.95}px Montserrat, sans-serif`;
  const righe = tagliaA([
    tr('stampa.poster.fonteDati'),
    tr('stampa.poster.realizzazione'),
    ...spezzaRighe(ctx, attribuzioni.join(' · '), w1 - corpo * 0.8),
  ], Math.floor((hC - corpo * 0.8) / (corpo * 1.25)));
  // Nessuna scheda né bordo: il testo sta direttamente sul fondo del banner
  ctx.textAlign = 'left';
  const y1 = yC + (hC - righe.length * corpo * 1.25) / 2 + corpo * 0.625;
  righe.forEach((r, i) => {
    ctx.font = `${i < 2 ? 'bold ' : ''}${corpo * 0.95}px Montserrat, sans-serif`;
    ctx.fillStyle = i < 2 ? '#fff' : 'rgba(255,255,255,.78)';
    ctx.fillText(r, xIni, y1 + i * corpo * 1.25, w1 - corpo * 0.5);
  });
  const x2 = xIni + w1 + gap;
  // l'avvertenza è la cosa che non deve sfuggire: scheda bianca, testo scuro in grassetto
  ctx.font = `bold ${corpo * 1.15}px Montserrat, sans-serif`;
  const avviso = spezzaRighe(ctx, tr('stampa.poster.avvertenza'), w2 - corpo * 2);
  const passo = corpo * 1.5;
  const hAvviso = avviso.length * passo + corpo * 1.1;
  const yAvviso = yC + (hC - hAvviso) / 2;
  carta(ctx, u, x2, yAvviso, w2, hAvviso, corpo * 0.7, '#fff');
  ctx.fillStyle = '#0f172a'; ctx.textAlign = 'left';
  avviso.forEach((r, i) => ctx.fillText(r, x2 + corpo, yAvviso + corpo * 0.55 + passo * (i + 0.5), w2 - corpo * 2));

  const sx = m.x + margine; // origine degli elementi dentro la mappa
  const fondo = m.y + m.altezza - margine;

  const trafficoBlocco = el.legenda ? legende.find((b) => b.titolo.startsWith('Traffico')) : null;
  // inizio e fine dell'evento restano anche senza legenda
  const voci = el.legenda ? (legende.find((b) => b.titolo === 'Evento')?.voci ?? []) : [];
  const dati = { quando: opzioni.quando, voci };
  const conInfo = Boolean(opzioni.quando || voci.length);
  const conStrade = el.strade && strade.length;
  let escluse = 0; // vie che non entrano nel riquadro: vanno nell'elenco allegato
  const { px, colonna } = m;
  const stacco = 8 * px; // spazio tra due riquadri
  const datiScala = () => {
    const scalaReale = scalaDaZoom(vista.zoom, vista.centro.lat);
    const cifre = 10 ** (Math.floor(Math.log10(scalaReale)) - 1);
    const b = barraScala(scalaReale, colonna - 62 * px);
    return { metri: b.metri, mm: b.mm, etichettaScala: `1:${(Math.round(scalaReale / cifre) * cifre).toLocaleString(localeIntl())}` };
  };

  if (!m.pannello) {
    // Sopra la mappa, nelle stesse posizioni della pagina: traffico in basso a sinistra sopra la scala,
    // «Informazioni» in basso a destra, «Strade interessate» in alto a destra
    const sinistra = m.x + margine;
    const destra = m.x + m.larghezza - margine;
    const fondo = m.y + m.altezza - margine;
    let ySinistra = fondo;
    if (el.scala) {
      ySinistra -= altezzaScala(px);
      boxScala(ctx, u, sinistra, ySinistra, colonna, px, datiScala());
      ySinistra -= stacco;
    }
    if (trafficoBlocco) riquadro(ctx, u, sinistra, ySinistra - altezzaRiquadro(ctx, u, colonna, px, 'traffico', trafficoBlocco), colonna, px, 'traffico', trafficoBlocco);
    const hInfo = conInfo ? altezzaRiquadro(ctx, u, colonna, px, 'informazioni', dati) : 0;
    if (conInfo) riquadro(ctx, u, destra - colonna, fondo - hInfo, colonna, px, 'informazioni', dati);
    if (conStrade) {
      const alto = m.y + margine;
      escluse = elencoStrade(ctx, u, [{ x: destra - colonna, y: alto, w: colonna, spazio: fondo - (hInfo ? hInfo + stacco : 0) - alto }], px, strade);
    }
  } else {
    // Fuori dalla mappa: nella prima colonna «Informazioni» e scala, il traffico sotto (orizzontale) o nella
    // seconda (verticale), poi «Strade interessate» nella colonna libera e nello spazio che avanza
    const { pannello: f, colonne } = m;
    const passoColonne = colonne > 1 ? (f.larghezza - colonna) / (colonne - 1) : 0;
    const xCol = (i) => f.x + i * passoColonne;
    const fine = new Array(colonne).fill(f.y); // dove arriva ogni colonna
    const fondoCol = new Array(colonne).fill(f.y + f.altezza);
    if (el.scala) {
      fondoCol[0] -= altezzaScala(px);
      boxScala(ctx, u, xCol(0), fondoCol[0], colonna, px, datiScala());
      fondoCol[0] -= stacco;
    }
    if (conInfo) fine[0] += riquadro(ctx, u, xCol(0), fine[0], colonna, px, 'informazioni', dati) + stacco;
    if (trafficoBlocco) {
      const c = colonne > 2 ? 1 : 0;
      fine[c] += riquadro(ctx, u, xCol(c), fine[c], colonna, px, 'traffico', trafficoBlocco) + stacco;
    }
    if (conStrade) {
      // da sinistra a destra, come si legge; in verticale la prima colonna resta a «Informazioni» e scala
      const posti = Array.from({ length: colonne }, (_, i) => i).slice(colonne > 2 ? 1 : 0)
        .map((c) => ({ x: xCol(c), y: fine[c], w: colonna, spazio: fondoCol[c] - fine[c] }));
      escluse = elencoStrade(ctx, u, posti, px, strade);
    }
  }

  // Rosa dei venti in alto a sinistra: a destra c'è l'elenco delle strade
  if (el.rosa) roseDeiVenti(ctx, u, sx + corpo * 2.6, m.y + margine + corpo * 4, corpo * 1.9);

  // Filetto esterno della pagina
  ctx.strokeStyle = BLU; ctx.lineWidth = 0.6; ctx.strokeRect(0.3, 0.3, L - 0.6, A - 0.6);
  ctx.restore();
  return escluse;
}

// Un foglio dell'elenco completo (cambi di circolazione e tutte le vie); restituisce la prima voce che resta fuori
export function disegnaElenco(canvas, { pagina, titolo, voci, da, numero }) {
  const ctx = canvas.getContext('2d');
  const u = canvas.width / pagina.larghezza;
  const { larghezza: L, altezza: A } = pagina;
  const corpo = corpoTesto(L);
  const px = pxLegende(corpo) * 0.85;
  const bordo = corpo * 2, banner = corpo * 6, piede = corpo * 3;
  ctx.save();
  ctx.scale(u, u);
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, L, A);
  ctx.fillStyle = BLU; ctx.fillRect(0, 0, L, banner);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.font = `bold ${corpo * 1.7}px Montserrat, sans-serif`;
  ctx.fillText(titolo, bordo, banner * 0.36, L - 2 * bordo);
  ctx.font = `${corpo}px Montserrat, sans-serif`;
  ctx.fillText(`Strade interessate, elenco completo · foglio ${numero}`, bordo, banner * 0.74, L - 2 * bordo);
  const area = { x: bordo, y: banner + bordo * 0.6, w: L - 2 * bordo, h: A - banner - bordo * 0.6 - piede };
  const colonne = Math.max(1, Math.floor(area.w / (LARGHEZZA_PX * px)));
  const prossima = elencoCompleto(ctx, area, px, colonne, voci, da);
  ctx.fillStyle = '#0f172a'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.font = `bold ${corpo * 0.9}px Montserrat, sans-serif`;
  ctx.fillText(tr('stampa.poster.avvertenza'), bordo, A - piede * 0.5, L - 2 * bordo);
  ctx.restore();
  return prossima;
}

// PDF minimo, una pagina per immagine JPEG a pagina intera (nessuna dipendenza)
export function creaPdf(immagini, pxL, pxA, paginaL, paginaA) {
  const pt = mm => (mm * 72 / 25.4).toFixed(2);
  const codifica = new TextEncoder();
  const contenuto = `q ${pt(paginaL)} 0 0 ${pt(paginaA)} 0 0 cm /Im0 Do Q`;
  const parti = [];
  const offset = [];
  let lunghezza = 0;
  const aggiungi = dati => { const b = typeof dati === 'string' ? codifica.encode(dati) : dati; parti.push(b); lunghezza += b.length; };
  const oggetto = (n, corpo) => { offset[n] = lunghezza; aggiungi(`${n} 0 obj\n`); corpo(); aggiungi('\nendobj\n'); };
  aggiungi('%PDF-1.4\n');
  // oggetti 1 e 2 comuni, poi tre per pagina: pagina, immagine, contenuto
  const pagine = immagini.map((_, i) => 3 + i * 3);
  oggetto(1, () => aggiungi('<< /Type /Catalog /Pages 2 0 R >>'));
  oggetto(2, () => aggiungi(`<< /Type /Pages /Kids [${pagine.map(n => `${n} 0 R`).join(' ')}] /Count ${pagine.length} >>`));
  immagini.forEach((jpeg, i) => {
    const n = pagine[i];
    oggetto(n, () => aggiungi(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pt(paginaL)} ${pt(paginaA)}] /Resources << /XObject << /Im0 ${n + 1} 0 R >> >> /Contents ${n + 2} 0 R >>`));
    oggetto(n + 1, () => { aggiungi(`<< /Type /XObject /Subtype /Image /Width ${pxL} /Height ${pxA} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`); aggiungi(jpeg); aggiungi('\nendstream'); });
    oggetto(n + 2, () => aggiungi(`<< /Length ${contenuto.length} >>\nstream\n${contenuto}\nendstream`));
  });
  const totale = 3 + immagini.length * 3;
  const xref = lunghezza;
  aggiungi(`xref\n0 ${totale}\n0000000000 65535 f \n${offset.slice(1).map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${totale} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parti, { type: 'application/pdf' });
}

// sul canvas un carattere non ancora caricato verrebbe sostituito in silenzio
export const caratteriPronti = () => Promise.all(['400', '700'].map((p) => document.fonts.load(`${p} 20px Montserrat`)));

export const caricaLogo = () => new Promise(risolvi => { const i = new Image(); i.onload = () => risolvi(i); i.onerror = () => risolvi(null); i.src = LOGO; });
const caricaImmagine = url => new Promise((risolvi, rifiuta) => { const i = new Image(); i.onload = () => risolvi(i); i.onerror = () => rifiuta(new Error('image load failed')); i.src = url; });
const comeBlob = (canvas, tipo, qualita) => new Promise((ok, ko) => canvas.toBlob(b => (b ? ok(b) : ko(new Error('canvas too large'))), tipo, qualita));

function scarica(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: nome });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// `immagineUrl` = mappa catturata a tutta pagina; `uscita` = 'png' | 'pdf'
// Sottotitolo di riserva: centro della mappa e data
export const sottotitoloPredefinito = (centro, data) => tr('stampa.poster.sottotitolo', { lat: centro.lat.toFixed(3), lng: centro.lng.toFixed(3), data });

export async function esportaPoster({ immagineUrl, uscita, formato, direzione, posizione, titolo, sottotitolo, elementi, contenuti = {}, attribuzioni, centro, zoom }) {
  const pagina = paginaMm(formato, direzione);
  const area = areaMappaPoster(formato, direzione, posizione);
  await caratteriPronti();
  const mappa = await caricaImmagine(immagineUrl);
  const k = mappa.naturalWidth / area.larghezza; // px per mm della mappa catturata
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(pagina.larghezza * k), height: Math.round(pagina.altezza * k) });
  const data = new Date().toLocaleDateString(localeIntl(), { day: 'numeric', month: 'long', year: 'numeric' });
  const escluse = disegnaPoster(canvas, {
    pagina, formato, direzione, posizione, titolo, attribuzioni, data, logo: await caricaLogo(), elementi,
    legende: contenuti.legende, quando: contenuti.quando, strade: contenuti.strade, segnaposto: contenuti.segnaposto,
    mappa: { immagine: mappa }, vista: { centro, zoom },
    sottotitolo: sottotitolo || sottotitoloPredefinito(centro, data),
  });
  const nome = `eventi-traffico-palermo-${new Date().toISOString().slice(0, 10)}`;
  const fogli = [canvas];
  // se non tutto entra nel poster (o ci sono cambi di circolazione da leggere per intero) si allega l'elenco completo
  const cambi = (contenuti.circolazione ?? []).map((t) => ({ nome: 'Cambio temporaneo di circolazione', colore: '#6d28d9', tratti: [{ tipi: [], nomi: [], misura: t }] }));
  const voci = escluse || cambi.length ? [...cambi, ...(elementi?.strade === false ? [] : contenuti.strade ?? [])] : [];
  for (let da = 0; da < voci.length;) {
    const foglio = Object.assign(document.createElement('canvas'), { width: canvas.width, height: canvas.height });
    da = disegnaElenco(foglio, { pagina, titolo, voci, da, numero: fogli.length + 1 });
    fogli.push(foglio);
  }
  if (uscita === 'png' || uscita === 'jpg') {
    const tipo = uscita === 'png' ? 'image/png' : 'image/jpeg';
    for (const [i, f] of fogli.entries()) scarica(await comeBlob(f, tipo, 0.93), `${nome}${i ? `-elenco-${i}` : ''}.${uscita}`);
    return;
  }
  const immagini = [];
  for (const f of fogli) immagini.push(new Uint8Array(await (await comeBlob(f, 'image/jpeg', 0.92)).arrayBuffer()));
  scarica(creaPdf(immagini, canvas.width, canvas.height, pagina.larghezza, pagina.altezza), `${nome}.pdf`);
}

