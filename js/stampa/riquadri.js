// I riquadri del poster: gli stessi della mappa (css/stile.css, .legenda-mappa), ridisegnati su canvas.
// Le misure sono i pixel del CSS: `px` li porta in millimetri di pagina. Ogni funzione, con `disegna` false,
// restituisce solo l'altezza: misura e disegno passano dallo stesso codice e non possono divergere.
const SCURO = '#1D1D2C';
const VELO = 'rgba(255,255,255,.07)';
const ROSSO = '#E63946';
const ARANCIO = '#ff9900';
export const LARGHEZZA_PX = 290; // come .legenda-mappa: vale anche per il box della scala
export const unita = (corpo) => corpo / 12.5; // millimetri per pixel CSS

const carattere = (ctx, px, dim, peso = 400) => { ctx.font = `${peso} ${dim * px}px Montserrat, sans-serif`; };

// Testo a capo entro `max`: nessuna etichetta viene tagliata o schiacciata
export function aCapo(ctx, testo, max) {
  const righe = [];
  let riga = '';
  for (const parola of String(testo).split(/\s+/).filter(Boolean)) {
    let prova = riga ? `${riga} ${parola}` : parola;
    if (riga && ctx.measureText(prova).width > max) { righe.push(riga); prova = parola; }
    while (ctx.measureText(prova).width > max && prova.length > 1) { // parola più larga del riquadro
      let n = prova.length - 1;
      while (n > 1 && ctx.measureText(prova.slice(0, n)).width > max) n--;
      righe.push(prova.slice(0, n));
      prova = prova.slice(n);
    }
    riga = prova;
  }
  if (riga) righe.push(riga);
  return righe;
}

function testo(ctx, righe, x, y, passo, colore, disegna) {
  if (disegna) {
    ctx.fillStyle = colore; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    righe.forEach((r, i) => ctx.fillText(r, x, y + passo * (i + 0.5)));
  }
  return righe.length * passo;
}

function pieno(ctx, x, y, w, h, r, colore) {
  ctx.fillStyle = colore;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill();
}

function fondo(ctx, u, x, y, w, h, px) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 2.2 * u; ctx.shadowOffsetY = 0.8 * u;
  pieno(ctx, x, y, w, h, 10 * px, SCURO);
  ctx.restore();
}

// La barretta colorata della legenda: piena con alone, oppure tratteggiata per il restringimento
export function barra(ctx, px, x, y, colore, { tratteggio = false, alone = false, larga = 32 } = {}) {
  ctx.save();
  if (alone) { ctx.shadowColor = colore; ctx.shadowBlur = 8; }
  const pezzi = tratteggio ? [[0, 9], [14, 9], [28, 4]] : [[0, larga]];
  for (const [da, lungo] of pezzi) pieno(ctx, x + da * px, y - 3 * px, lungo * px, 6 * px, 3 * px, colore);
  ctx.restore();
}

// I cartelli di css/stile.css (.segnale): divieto di transito, divieto di sosta, strettoia
export function cartello(ctx, px, tipo, cx, cy, lato = 18) {
  const k = (lato / 24) * px;
  ctx.save();
  ctx.translate(cx - 12 * k, cy - 12 * k);
  ctx.scale(k, k);
  if (tipo === 'restringimento') {
    const forma = new Path2D('M12 2 23 21H1Z');
    ctx.fillStyle = '#fff'; ctx.fill(forma);
    ctx.strokeStyle = '#d0021b'; ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.stroke(forma);
    ctx.strokeStyle = '#111'; ctx.lineWidth = 1.6; ctx.stroke(new Path2D('M8.5 18.5v-3l2-3v-3M15.5 18.5v-3l-2-3v-3'));
  } else {
    ctx.beginPath(); ctx.arc(12, 12, 10, 0, 2 * Math.PI);
    ctx.fillStyle = tipo === 'divieto_sosta_rimozione' ? '#1554a5' : '#fff'; ctx.fill();
    ctx.strokeStyle = '#d0021b'; ctx.lineWidth = 4; ctx.stroke();
    if (tipo === 'divieto_sosta_rimozione') { ctx.lineWidth = 3.5; ctx.stroke(new Path2D('M5.5 5.5 18.5 18.5')); }
  }
  ctx.restore();
}

export const coloreTipo = (tipo) => (tipo === 'divieto_sosta_rimozione' ? ARANCIO : ROSSO);

function orologio(ctx, px, cx, cy) {
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(cx, cy, 9.2 * px, 0, 2 * Math.PI); ctx.fill();
  ctx.strokeStyle = SCURO; ctx.lineWidth = 2 * px; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(cx, cy - 4.8 * px); ctx.lineTo(cx, cy); ctx.lineTo(cx + 3.4 * px, cy + 2.2 * px); ctx.stroke();
}

// «Informazioni»: inizio e fine, le voci dell'evento coi cartelli, i due numeri
export function informazioni(ctx, u, x, y, w, px, { quando, voci = [] }, disegna) {
  let h = 8 * px;
  carattere(ctx, px, 13, 700);
  h += testo(ctx, ['Informazioni'], x + 14 * px, y + h, 20 * px, '#fff', disegna) + 4 * px;
  if (quando?.info) {
    const d = quando.info;
    const blocchi = d.blocchi.map(([etichetta, valore]) => [etichetta.toUpperCase(), valore]);
    const hQ = 12 * px + blocchi.length * 34 * px;
    if (disegna) {
      pieno(ctx, x + 10 * px, y + h, w - 20 * px, hQ, 8 * px, VELO);
      blocchi.forEach(([etichetta, valore], i) => {
        const yb = y + h + 8 * px + i * 34 * px;
        orologio(ctx, px, x + 28 * px, yb + 16 * px);
        carattere(ctx, px, 9.5, 500);
        testo(ctx, [etichetta], x + 46 * px, yb, 14 * px, 'rgba(255,255,255,.65)', true);
        carattere(ctx, px, 13, 700);
        testo(ctx, [valore], x + 46 * px, yb + 14 * px, 18 * px, '#fff', true);
      });
    }
    h += hQ + 6 * px;
    if (d.nota) {
      carattere(ctx, px, 10.5);
      h += testo(ctx, aCapo(ctx, d.nota, w - 28 * px), x + 14 * px, y + h, 15 * px, 'rgba(255,255,255,.75)', disegna) + 4 * px;
    }
  }
  for (const v of voci) {
    carattere(ctx, px, 12.5);
    const sinistra = 86 * px;
    const righe = aCapo(ctx, v.testo, w - sinistra - 12 * px);
    const alto = Math.max(24 * px, righe.length * 17 * px + 6 * px);
    if (disegna) {
      if (v.tipo) {
        barra(ctx, px, x + 14 * px, y + h + alto / 2, coloreTipo(v.tipo), { tratteggio: v.tipo === 'restringimento', alone: true });
        cartello(ctx, px, v.tipo, x + 63 * px, y + h + alto / 2);
      } else if (v.simbolo) ctx.drawImage(v.simbolo.img, x + 52 * px, y + h + alto / 2 - 11 * px, 22 * px, 22 * px);
      testo(ctx, righe, x + sinistra, y + h + (alto - righe.length * 17 * px) / 2, 17 * px, '#fff', true);
    }
    h += alto;
  }
  if (quando?.info) {
    const d = quando.info;
    const celle = [[String(d.strade), d.strade === 1 ? 'STRADA' : 'STRADE'], [d.durata, d.durataNome.toUpperCase()]];
    h += 6 * px;
    if (disegna) {
      const largo = (w - 20 * px - 6 * px) / 2;
      celle.forEach(([numero, nome], i) => {
        const cx = x + 10 * px + i * (largo + 6 * px);
        pieno(ctx, cx, y + h, largo, 48 * px, 8 * px, VELO);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        carattere(ctx, px, 20, 700); ctx.fillStyle = ARANCIO; ctx.fillText(numero, cx + largo / 2, y + h + 18 * px);
        carattere(ctx, px, 9.5, 500); ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.fillText(nome, cx + largo / 2, y + h + 37 * px);
      });
    }
    h += 48 * px;
  }
  return h + 10 * px;
}

// Legenda del traffico: titolo e una riga per classe, con il testo intero
export function traffico(ctx, u, x, y, w, px, blocco, disegna) {
  let h = 8 * px;
  carattere(ctx, px, 13, 700);
  h += testo(ctx, [blocco.titolo], x + 14 * px, y + h, 20 * px, '#fff', disegna) + 4 * px;
  for (const v of blocco.voci) {
    carattere(ctx, px, 12.5);
    const righe = aCapo(ctx, v.testo, w - 70 * px);
    const alto = righe.length * 17 * px + 6 * px;
    if (disegna) {
      barra(ctx, px, x + 14 * px, y + h + alto / 2, v.colore);
      testo(ctx, righe, x + 58 * px, y + h + 3 * px, 17 * px, '#fff', true);
    }
    h += alto;
  }
  return h + 8 * px;
}

// Una via dell'elenco, come in «Strade interessate»: bordo del colore dell'intervento, nome, cartello, misure
function via(ctx, x, y, w, px, strada, disegna) {
  const xt = x + 14 * px;
  const largo = w - 22 * px;
  carattere(ctx, px, 12.5, 700);
  let h = 6 * px;
  h += testo(ctx, aCapo(ctx, strada.nome, largo), xt, y + h, 16 * px, '#fff', disegna);
  for (const t of strada.tratti) {
    for (const tipo of t.tipi) {
      carattere(ctx, px, 10.5);
      const righe = aCapo(ctx, t.nomi[t.tipi.indexOf(tipo)], largo - 20 * px);
      if (disegna) cartello(ctx, px, tipo, xt + 7 * px, y + h + 8 * px, 14);
      h += testo(ctx, righe, xt + 20 * px, y + h, 15 * px, 'rgba(255,255,255,.75)', disegna);
      const quando = t.quando?.[t.tipi.indexOf(tipo)];
      if (quando) h += testo(ctx, aCapo(ctx, quando, largo), xt, y + h, 15 * px, '#fff', disegna);
    }
    carattere(ctx, px, 10.5);
    h += testo(ctx, aCapo(ctx, t.misura, largo), xt, y + h, 15 * px, '#fff', disegna);
  }
  return h + 6 * px;
}

const bordoVia = (ctx, px, x, y, h, strada) => {
  const colori = strada.colore ? [strada.colore] : [...new Set(strada.tratti.flatMap((t) => t.tipi).map(coloreTipo))];
  colori.forEach((c, i) => pieno(ctx, x, y + (h / colori.length) * i, 4 * px, h / colori.length, 1.5 * px, c));
};

const notaEscluse = (n) => (n === 1 ? '… e 1 altra: vedi l’elenco allegato' : `… e altre ${n}: vedi l’elenco allegato`);

// Elenco completo su un foglio a sé: le voci da `da` in poi in `colonne` colonne; restituisce la prima che non ci sta
export function elencoCompleto(ctx, { x, y, w, h }, px, colonne, voci, da) {
  const passo = w / colonne;
  const larga = passo - 8 * px;
  const altezze = voci.slice(da).map((s) => via(ctx, 0, 0, larga, px, s, false) + 4 * px);
  // una voce più alta del foglio non deve fermare l'elenco
  const posti = distribuisci(altezze.map((a) => Math.min(a, h)), h, colonne);
  posti.forEach((p, i) => {
    const strada = voci[da + i];
    const xv = x + p.colonna * passo, yv = y + p.y, hv = altezze[i] - 4 * px;
    pieno(ctx, xv, yv, larga, hv, 4 * px, '#1f2937');
    bordoVia(ctx, px, xv, yv, hv, strada);
    via(ctx, xv, yv, larga, px, strada, true);
  });
  return da + Math.max(1, posti.length);
}

// Distribuisce le altezze in `colonne` colonne alte `spazio`: quante voci entrano, in ordine, e in quale colonna
export function distribuisci(altezze, spazio, colonne) {
  const posti = [];
  let colonna = 0;
  let usata = 0;
  for (const h of altezze) {
    if (usata + h > spazio) { colonna++; usata = 0; }
    if (colonna >= colonne || h > spazio) break;
    posti.push({ colonna, y: usata });
    usata += h;
  }
  return posti;
}

// Distribuzione delle voci in più spazi liberi di altezze diverse: quante entrano, in ordine
export function sistema(altezze, posti, testa, nota) {
  const prova = (riserva) => {
    const gruppi = [];
    let i = 0;
    posti.forEach((posto, n) => {
      const utile = posto.spazio - testa - riserva;
      const [prime = []] = [distribuisci(altezze.slice(i), utile, 1)];
      if (prime.length) { gruppi.push({ posto: n, da: i, voci: prime }); i += prime.length; }
    });
    return { gruppi, messe: i };
  };
  const tutte = prova(6);
  return tutte.messe === altezze.length ? tutte : prova(nota); // se qualcosa resta fuori serve il posto per la nota
}

// «Strade interessate (N)» nei posti liberi della fascia ({ x, y, w, spazio }); le vie escluse si contano
export function elencoStrade(ctx, u, posti, px, strade) {
  const testa = 34 * px;
  const nota = 24 * px;
  const w = posti[0].w;
  const altezze = strade.map((s) => via(ctx, 0, 0, w - 16 * px, px, s, false) + 4 * px);
  const { gruppi, messe } = sistema(altezze, posti, testa, nota);
  const resto = strade.length - messe;
  gruppi.forEach((g, n) => {
    const { x, y: alto } = posti[g.posto];
    const ultima = n === gruppi.length - 1;
    const alte = g.voci.reduce((t, _, i) => t + altezze[g.da + i], 0);
    const h = testa + alte + (ultima && resto ? nota : 6 * px);
    fondo(ctx, u, x, alto, w, h, px);
    carattere(ctx, px, 12.5, 700);
    testo(ctx, [n ? 'Strade interessate (segue)' : `Strade interessate (${strade.length})`], x + 14 * px, alto + 7 * px, 22 * px, '#fff', true);
    g.voci.forEach((p, i) => {
      const strada = strade[g.da + i];
      const y = alto + testa + p.y;
      const hv = altezze[g.da + i] - 4 * px;
      pieno(ctx, x + 8 * px, y, w - 16 * px, hv, 4 * px, 'rgba(255,255,255,.06)');
      bordoVia(ctx, px, x + 8 * px, y, hv, strada);
      via(ctx, x + 8 * px, y, w - 16 * px, px, strada, true);
    });
    if (ultima && resto) {
      carattere(ctx, px, 10.5);
      testo(ctx, [notaEscluse(resto)], x + 14 * px, alto + testa + alte + 3 * px, 16 * px, 'rgba(255,255,255,.8)', true);
    }
  });
  // nemmeno una via ci sta: si dice comunque quante sono
  if (!gruppi.length && posti.length) {
    const { x, y } = posti[0];
    fondo(ctx, u, x, y, w, testa, px);
    carattere(ctx, px, 12.5, 700);
    testo(ctx, [`Strade interessate (${strade.length}): non in elenco`], x + 14 * px, y + 7 * px, 22 * px, '#fff', true);
  }
  return resto;
}

const disegnoDi = (tipo) => (tipo === 'informazioni' ? informazioni : traffico);
export const altezzaRiquadro = (ctx, u, w, px, tipo, dati) => disegnoDi(tipo)(ctx, u, 0, 0, w, px, dati, false);
export const altezzaScala = (px) => 62 * px;

export function riquadro(ctx, u, x, y, w, px, tipo, dati) {
  const funzione = disegnoDi(tipo);
  const h = altezzaRiquadro(ctx, u, w, px, tipo, dati);
  fondo(ctx, u, x, y, w, h, px);
  funzione(ctx, u, x, y, w, px, dati, true);
  return h;
}

// Barra di scala: stesso fondo e stessa larghezza delle legende
export function boxScala(ctx, u, x, y, w, px, { metri, etichettaScala, mm }) {
  const h = altezzaScala(px);
  fondo(ctx, u, x, y, w, h, px);
  const km = metri >= 1000;
  const numero = (v) => v.toLocaleString('it-IT');
  const bx = x + 14 * px, by = y + 24 * px, alto = 7 * px, segmenti = 4;
  for (let i = 0; i < segmenti; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.25)' : '#fff';
    ctx.fillRect(bx + (i * mm) / segmenti, by, mm / segmenti, alto);
  }
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.6 * px; ctx.strokeRect(bx, by, mm, alto);
  carattere(ctx, px, 11); ctx.fillStyle = '#fff'; ctx.textBaseline = 'bottom';
  ctx.textAlign = 'left'; ctx.fillText('0', bx, by - 3 * px);
  ctx.textAlign = 'center'; ctx.fillText(numero(metri / (km ? 2000 : 2)), bx + mm / 2, by - 3 * px);
  ctx.fillText(`${numero(metri / (km ? 1000 : 1))} ${km ? 'km' : 'm'}`, bx + mm, by - 3 * px);
  carattere(ctx, px, 12.5, 700); ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = ARANCIO;
  ctx.fillText(etichettaScala, bx, by + alto + 16 * px);
  return h;
}
