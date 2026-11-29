/* Tratto di una via tra due punti (UTM). È scripts/tratto.py riscritto: stesse scelte, stessi messaggi.
   La parità si prova con tests/strade_parita.test.js: cambiando una parte, cambiare anche l'altra. */
import { distanza, distanzaLinee, proietta, interpola, linea, arrotonda } from './geo.js';

const TOLLERANZA_M = 25;
const SOGLIA_PARTE_M = 1.0;
const CANDIDATI_OLTRE_M = 30.0;
const PARALLELE_ENTRO_GRADI = 30.0;
const AGGANCIO_M = 12.0;
const AGGANCIO_PASSO_M = 2.0;
const AGGANCIO_MINIMO_M = 15.0;
const AGGANCIO_OLTRE_M = 5.0;

export const viaDi = (r) => (r.nome ? `nome ${r.nome}` : `osm ${r.osm}`);

/* Per ogni via entro la tolleranza: [distanza, posizione dell'arco più vicino]. */
function vicineAlPunto(rete, p) {
  const out = new Map();
  for (const i of rete.indice.vicini(p, TOLLERANZA_M)) {
    const r = rete.elenco[i], d = distanza(r.linea, p), k = viaDi(r);
    if (!out.has(k) || d < out.get(k)[0]) out.set(k, [d, i]);
  }
  if (!out.size) throw new Error(`nessuna strada entro ${TOLLERANZA_M} m dal punto cliccato`);
  return out;
}

/* Confronto di [costo, nodo, origine, passi] come le tuple di Python: decide anche i pari merito. */
function prima(a, b) {
  for (let k = 0; k < 3; k++) if (a[k] !== b[k]) return a[k] < b[k];
  const x = a[3], y = b[3];
  for (let n = 0; n < Math.min(x.length, y.length); n++) {
    for (let k = 0; k < 2; k++) if (x[n][k] !== y[n][k]) return x[n][k] < y[n][k];
  }
  return x.length < y.length;
}

function inserisci(coda, v) {
  let k = coda.push(v) - 1;
  while (k) {
    const su = (k - 1) >> 1;
    if (!prima(coda[k], coda[su])) break;
    [coda[k], coda[su]] = [coda[su], coda[k]];
    k = su;
  }
}

function estrai(coda) {
  const cima = coda[0], ultimo = coda.pop();
  if (coda.length) {
    coda[0] = ultimo;
    for (let k = 0; ;) {
      let min = k;
      for (const giu of [2 * k + 1, 2 * k + 2]) if (giu < coda.length && prima(coda[giu], coda[min])) min = giu;
      if (min === k) break;
      [coda[k], coda[min]] = [coda[min], coda[k]];
      k = min;
    }
  }
  return cima;
}

/* Dijkstra con costi iniziali e finali; [nodo di partenza, nodo d'arrivo, passi] o null. */
function percorso(adiacenze, partenze, arrivi) {
  const coda = [], visti = new Set();
  for (const [n, costo] of partenze) inserisci(coda, [costo, n, n, []]);
  let migliore = null;
  while (coda.length) {
    const [costo, nodo, origine, passi] = estrai(coda);
    if (migliore && costo >= migliore[0]) break;
    if (visti.has(nodo)) continue;
    visti.add(nodo);
    if (arrivi.has(nodo) && (!migliore || costo + arrivi.get(nodo) < migliore[0])) {
      migliore = [costo + arrivi.get(nodo), origine, nodo, passi];
    }
    for (const [altro, lungo, i, verso] of adiacenze.get(nodo) ?? []) {
      if (!visti.has(altro)) inserisci(coda, [costo + lungo, altro, origine, [...passi, [i, verso]]]);
    }
  }
  return migliore && migliore.slice(1);
}

function grafo(rete, posizioni, salta) {
  const adiacenze = new Map();
  const aggiungi = (n, voce) => (adiacenze.get(n) ?? adiacenze.set(n, []).get(n)).push(voce);
  for (const k of posizioni) {
    if (salta.includes(k)) continue;
    const r = rete.elenco[k];
    aggiungi(r.a, [r.b, r.lunghezza, k, 1]);
    aggiungi(r.b, [r.a, r.lunghezza, k, -1]);
  }
  return adiacenze;
}

const posizioniDi = (rete, f) => rete.elenco.reduce((out, r, k) => (f(r) ? (out.push(k), out) : out), []);

export const quota = (v) => (v.a ?? 1) - (v.da ?? 0);

/* {arco_id: [[da, a], …]} per le sole voci parziali. */
export function intervalli(voci) {
  const out = {};
  for (const v of voci) if ('da' in v) (out[v.arco_id] ??= []).push([v.da, v.a]);
  return out;
}

export function controllaParti(voci) {
  // il tratto può arrivare da un file: anche una forma sbagliata deve dare un errore leggibile
  if (!Array.isArray(voci)) throw new Error('un tratto dev\'essere un elenco di archi');
  voci.forEach((v, n) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error('ogni voce di un tratto dev\'essere un oggetto');
    if (!('da' in v) && !('a' in v)) return;
    if (!('da' in v) || !('a' in v)) throw new Error('in una parte di arco «da» e «a» vanno indicati insieme');
    const { da, a } = v;
    if (typeof da !== 'number' || typeof a !== 'number') throw new Error('in una parte di arco «da» e «a» devono essere numeri');
    if (!(da >= 0 && da < a && a <= 1)) throw new Error('in una parte di arco deve valere 0 ≤ da < a ≤ 1');
    if (n > 0 && n < voci.length - 1) throw new Error('solo il primo e l\'ultimo arco del tratto possono essere parziali');
  });
}

/* Direzione della geometria attorno alla posizione `s`, 1 m prima e dopo (entro l'arco). */
function tangente(l, s) {
  const p = interpola(l, Math.max(s - 1, 0)), q = interpola(l, Math.min(s + 1, l.lung));
  return [q[0] - p[0], q[1] - p[1]];
}

function quasiParallele(u, v) {
  const prodotto = Math.hypot(...u) * Math.hypot(...v);
  if (!prodotto) return false;
  const coseno = Math.min(Math.abs(u[0] * v[0] + u[1] * v[1]) / prodotto, 1);
  return (Math.acos(coseno) * 180) / Math.PI <= PARALLELE_ENTRO_GRADI;
}

/* Archi su cui proiettare il punto: i più vicini e quelli di un'eventuale altra carreggiata. */
function candidati(distanze, rete, p) {
  const minima = Math.min(...distanze.values());
  const vicine = [...distanze].filter(([, d]) => d <= minima + 0.5)
    .map(([k]) => tangente(rete.elenco[k].linea, proietta(rete.elenco[k].linea, p)));
  const out = [];
  for (const [k, d] of distanze) {
    if (d > minima + CANDIDATI_OLTRE_M) continue;
    if (d > minima + 0.5) {
      const l = rete.elenco[k].linea, s = proietta(l, p);
      if (Math.min(s, l.lung - s) < SOGLIA_PARTE_M) continue;
      const qui = tangente(l, s);
      if (!vicine.some((v) => quasiParallele(qui, v))) continue;
    }
    out.push(k);
  }
  return out;
}

/* Percorso da `pa` sull'arco i a `pb` sull'arco j: [[posizione, verso, da, a]] o null. */
function passiParziali(rete, posizioni, i, j, pa, pb) {
  const ra = rete.elenco[i], rb = rete.elenco[j], la = ra.linea.lung, lb = rb.linea.lung;
  if (i === j) return [[i, pb >= pa ? 1 : -1, Math.min(pa, pb) / la, Math.max(pa, pb) / la]];
  const [partenze, arrivi] = [[ra, pa, la], [rb, pb, lb]].map(([r, s, lungo]) => {
    const costi = new Map();
    for (const [nodo, costo] of [[r.a, s], [r.b, lungo - s]]) costi.set(nodo, Math.min(costo, costi.get(nodo) ?? costo));
    return costi;
  });
  const trovato = percorso(grafo(rete, posizioni, [i, j]), partenze, arrivi);
  if (!trovato) return null;
  const [uscita, entrata, mezzo] = trovato;
  // su un anello i due capi coincidono: decide il lato più corto
  const esceDaB = uscita === ra.b && (ra.a !== ra.b || la - pa <= pa);
  const entraDaA = entrata === rb.a && (rb.a !== rb.b || pb <= lb - pb);
  return [esceDaB ? [i, 1, pa / la, 1] : [i, -1, 0, pa / la],
    ...mezzo.map(([k, v]) => [k, v, 0, 1]),
    entraDaA ? [j, 1, 0, pb / lb] : [j, -1, pb / lb, 1]];
}

const seiDecimali = (x) => Math.round(x * 1e6) / 1e6;

function vociDa(rete, grezzi) {
  const lungo = (k) => rete.elenco[k].linea.lung;
  const coperto = (x) => (x[3] - x[2]) * lungo(x[0]);
  // prima si porta ad arco intero chi lascia scoperto poco, poi si tolgono gli estremi coperti poco
  const passi = grezzi.map(([k, v, da, a]) => ((1 - (a - da)) * lungo(k) < SOGLIA_PARTE_M ? [k, v, 0, 1] : [k, v, da, a]));
  for (const capo of [0, -1]) {
    while (passi.length > 1 && coperto(passi.at(capo)) < SOGLIA_PARTE_M) {
      if (capo === 0) passi.shift(); else passi.pop();
    }
  }
  let lunghezza = 0;
  const voci = passi.map(([k, verso, da, a]) => {
    const voce = { arco_id: rete.elenco[k].id, verso };
    if (da !== 0 || a !== 1) Object.assign(voce, { da: seiDecimali(da), a: seiDecimali(a) });
    lunghezza += rete.elenco[k].lunghezza * quota(voce);
    return voce;
  });
  return [voci, lunghezza];
}

function trovaParti(rete, a, b, via, posizioni) {
  const punti = [a, b];
  const distanze = punti.map((p) => new Map(posizioni.map((k) => [k, distanza(rete.elenco[k].linea, p)])));
  const scelti = distanze.map((d, n) => candidati(d, rete, punti[n]));
  let migliore = null;
  for (const i of scelti[0]) {
    for (const j of scelti[1]) {
      const [pa, pb] = [i, j].map((k, n) => proietta(rete.elenco[k].linea, punti[n]));
      const passi = passiParziali(rete, posizioni, i, j, pa, pb);
      if (!passi) continue;
      const [voci, lunghezza] = vociDa(rete, passi);
      const d = [distanze[0].get(i), distanze[1].get(j)];
      const chiave = [arrotonda(lunghezza), d[0] + d[1]];
      if (!migliore || chiave[0] < migliore.chiave[0] || (chiave[0] === migliore.chiave[0] && chiave[1] < migliore.chiave[1])) {
        migliore = { chiave, voci, lunghezza, d };
      }
    }
  }
  if (!migliore) throw new Error('i due punti sono sulla stessa via ma non risultano collegati');
  if (migliore.lunghezza < SOGLIA_PARTE_M) throw new Error(`il tratto è più corto di ${SOGLIA_PARTE_M.toFixed(0)} m`);
  return { via, lunghezza_m: arrotonda(migliore.lunghezza), archi: migliore.voci,
    proiezioni: migliore.d.map((d, n) => ({ distanza_m: arrotonda(d), minima_m: arrotonda(Math.min(...distanze[n].values())) })) };
}

/* La via comune ai due clic: [arco di A, arco di B, quali archi sono della stessa via]. */
function stessaVia(rete, a, b) {
  const va = vicineAlPunto(rete, a), vb = vicineAlPunto(rete, b);
  // a pari distanza (tipico su un nodo in comune) prima le vie con nome, poi l'ordine di rete
  const voto = (k) => [va.get(k)[0] + vb.get(k)[0], k.startsWith('nome ') ? 0 : 1, va.get(k)[1], vb.get(k)[1]];
  const meglio = (x, y) => {
    const n = x.findIndex((v, i) => v !== y[i]);
    return n >= 0 && x[n] < y[n];
  };
  let chiave = null;
  for (const k of va.keys()) {
    if (vb.has(k) && (chiave === null || meglio(voto(k), voto(chiave)))) chiave = k;
  }
  if (chiave === null) throw new Error('i due punti non sono sulla stessa via');
  const i = va.get(chiave)[1], j = vb.get(chiave)[1];
  const primo = rete.elenco[i];
  return [i, j, chiave.startsWith('nome ') ? (r) => r.nome === primo.nome : (r) => r.osm === primo.osm];
}

/* Archi interi della stessa via da A a B, col verso di percorrenza. I capi possono essere parziali con `via`
   (nome in rete, nessun limite di distanza) o con `taglio` (la via sotto i due clic, anche senza nome). */
export function trova(rete, a, b, via = null, taglio = false) {
  if (via !== null) {
    if (taglio) throw new Error('si indica o la via o il taglio, non tutti e due');
    // un nome vuoto non indica le strade senza nome
    const posizioni = via ? posizioniDi(rete, (r) => r.nome === via) : [];
    if (!posizioni.length) throw new Error(`la via «${via}» non è nella rete del comune`);
    return trovaParti(rete, a, b, via, posizioni);
  }
  const [i, j, stessa] = stessaVia(rete, a, b);
  const ra = rete.elenco[i], rb = rete.elenco[j];
  if (taglio) return trovaParti(rete, a, b, ra.nome || 'strada senza nome', posizioniDi(rete, stessa));
  const pa = proietta(ra.linea, a), pb = proietta(rb.linea, b);

  let passi;
  if (i === j) {
    passi = [[i, pb >= pa ? 1 : -1]];
  } else {
    const trovato = percorso(grafo(rete, posizioniDi(rete, stessa), [i, j]),
      new Map([[ra.a, pa], [ra.b, ra.linea.lung - pa]]), new Map([[rb.a, pb], [rb.b, rb.linea.lung - pb]]));
    if (!trovato) throw new Error('i due punti sono sulla stessa via ma non risultano collegati');
    const [uscita, entrata, mezzo] = trovato;
    passi = [[i, uscita === ra.b ? 1 : -1], ...mezzo, [j, entrata === rb.a ? 1 : -1]];
  }
  return { via: ra.nome || 'strada senza nome',
    lunghezza_m: arrotonda(passi.reduce((s, [k]) => s + rete.elenco[k].lunghezza, 0)),
    archi: passi.map(([k, v]) => ({ arco_id: rete.elenco[k].id, verso: v })) };
}

/* ---------- disegno libero ---------- */
function campioni(lunghezza) {
  const n = Math.max(1, Math.ceil(lunghezza / AGGANCIO_PASSO_M)), passo = lunghezza / n;
  return [Array.from({ length: n }, (_, k) => (k + 0.5) * passo), passo];
}

const segmenti = (p) => p.slice(1).map((b, k) => [p[k], b, k > 0, k < p.length - 2]);

/* Vero se il punto sta a fianco di un segmento, entro AGGANCIO_M e quasi parallelo. */
function accanto([x, y], direzione, elenco) {
  return elenco.some(([[ax, ay], [bx, by], prima, dopo]) => {
    const dx = bx - ax, dy = by - ay, q = dx * dx + dy * dy;
    if (!q) return false;
    let t = ((x - ax) * dx + (y - ay) * dy) / q;
    const oltre = Math.max(-t, t - 1) * Math.sqrt(q);
    if (oltre > 0 && (oltre > AGGANCIO_OLTRE_M || !(t < 0 ? prima : dopo))) return false;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(x - ax - t * dx, y - ay - t * dy) <= AGGANCIO_M && quasiParallele(direzione, [dx, dy]);
  });
}

/* Gli archi che una linea disegnata a mano (in UTM) segue. È scripts/tratto.py `aggancia` riscritto. */
export function aggancia(rete, punti) {
  const disegno = linea(punti), tratti = segmenti(disegno.p), seguiti = [], archi = [];
  const xs = disegno.p.map((p) => p[0]), ys = disegno.p.map((p) => p[1]);
  const candidatiVicini = rete.indice.candidati(Math.min(...xs) - AGGANCIO_M, Math.min(...ys) - AGGANCIO_M,
    Math.max(...xs) + AGGANCIO_M, Math.max(...ys) + AGGANCIO_M);
  for (const k of candidatiVicini) {
    const r = rete.elenco[k], l = r.linea;
    if (distanzaLinee(disegno, l) > AGGANCIO_M) continue;
    const [posizioni, passo] = campioni(l.lung);
    const coperti = posizioni.filter((s) => accanto(interpola(l, s), tangente(l, s), tratti));
    if (!coperti.length || coperti.length * passo < Math.min(AGGANCIO_MINIMO_M, l.lung / 2)) continue;
    const da = Math.max(coperti[0] - passo / 2, 0) / l.lung, a = Math.min(coperti.at(-1) + passo / 2, l.lung) / l.lung;
    const voce = { arco_id: r.id };
    if ((1 - (a - da)) * l.lung >= 2 * AGGANCIO_PASSO_M) Object.assign(voce, { da: seiDecimali(da), a: seiDecimali(a) });
    archi.push(voce);
    seguiti.push(...segmenti(l.p));
  }
  const [posizioni, passo] = campioni(disegno.lung);
  const scoperti = posizioni.filter((s) => !accanto(interpola(disegno, s), tangente(disegno, s), seguiti)).length;
  return { archi, scoperto_m: arrotonda(scoperti * passo) };
}
