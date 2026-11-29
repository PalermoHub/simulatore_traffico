'use strict';
/* Indice delle vie del comune e ricerca per suggerimenti. Funzioni pure. */
const STACCO_M = 500;  // oltre questa distanza due pezzi con lo stesso nome sono vie omonime
const LETTERE_MINIME = 3;

const piano = (testo) => testo.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim();

function metri(a, b) {
  const k = Math.PI / 180;
  return Math.hypot((a[0] - b[0]) * k * Math.cos(a[1] * k), (a[1] - b[1]) * k) * 6371000;
}

const vicini = (a, b) => a.capi.some((p) => b.capi.some((q) => metri(p, q) <= STACCO_M));

/* Raggruppa i segmenti di uno stesso nome: un segmento può saldare gruppi nati separati. */
function pezzi(segmenti) {
  let gruppi = [];
  segmenti.forEach((s) => {
    const toccati = gruppi.filter((g) => g.some((x) => vicini(x, s)));
    if (!toccati.length) { gruppi.push([s]); return; }
    toccati[0].push(s, ...toccati.slice(1).flat());
    gruppi = gruppi.filter((g) => !toccati.slice(1).includes(g));
  });
  return gruppi;
}

function piuFrequente(valori) {
  const conta = new Map();
  valori.forEach((v) => conta.set(v, (conta.get(v) || 0) + 1));
  return [...conta].sort((a, b) => b[1] - a[1])[0][0];
}

function indiceVie(features) {
  const perNome = new Map();
  features.forEach((f) => {
    const { n, a, u, q } = f.properties;
    if (!n || !u || !f.geometry.coordinates.length) return;  // in rete c'è qualche segmento senza geometria
    const c = f.geometry.coordinates;
    if (!perNome.has(n)) perNome.set(n, []);
    perNome.get(n).push({ a, q: q || '', capi: [c[0], c[c.length - 1]] });
  });
  return [...perNome].flatMap(([nome, segmenti]) => {
    const parole = piano(nome).split(' ');
    return pezzi(segmenti).map((g) => ({ nome, parole, quartiere: piuFrequente(g.map((x) => x.q)), archi: g.map((x) => x.a) }));
  });
}

/* Tutte le parole scritte devono comparire; prima le vie in cui ognuna è l'inizio di una parola. */
function cercaVie(indice, testo, massimo = 10) {
  const cercate = piano(testo).split(' ').filter(Boolean);
  if (cercate.join('').length < LETTERE_MINIME) return [];
  const trovate = [];
  indice.forEach((v) => {
    const intero = v.parole.join(' ');
    if (!cercate.every((c) => intero.includes(c))) return;
    // per ogni parola cercata: quanto avanza della parola che inizia così (0 = parola intera)
    const avanzi = cercate.map((c) => Math.min(...v.parole.map((p) => (p.startsWith(c) ? p.length - c.length : Infinity))));
    trovate.push({ v, avanzo: avanzi.reduce((s, x) => s + x, 0) });
  });
  const dentro = (x) => (x === Infinity ? 1 : 0);
  const confronta = (a, b) => (a === b ? 0 : a - b);
  return trovate.sort((a, b) => dentro(a.avanzo) - dentro(b.avanzo) || confronta(a.avanzo, b.avanzo) || a.v.nome.localeCompare(b.v.nome, 'it'))
    .slice(0, massimo).map((x) => x.v);
}

if (typeof module !== 'undefined') module.exports = { indiceVie, cercaVie, piano };
