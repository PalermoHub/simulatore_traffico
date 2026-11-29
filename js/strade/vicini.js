/* Strade vicine a un tratto, vie intere e numeri civici. È scripts/vicini.py riscritto (stessi risultati:
   tests/strade_parita.test.js). `civici`: {arco_id: [[odonimo, numero], …]} da data/strade.json. */
import { linea, distanza, distanzaLinee, arrotonda } from './geo.js';
import { viaDi, quota } from './tratto.js';

const PROSEGUIMENTO_M = 100;
const MARGINE_M = 0.5;
const PRESSO_CIVICI = 2;
const PRESSO_QUOTA = 2 / 3;
const SENZA_NOME = 'strada senza nome';
const PASSO_M = 1;

/* Posizioni raggruppate per nodi in comune. `righe`: Map posizione → [nodo_a, nodo_b]. */
function componenti(righe) {
  let gruppi = [];
  for (const [k, estremi] of righe) {
    const nodi = new Set(estremi), membri = [k], resto = [];
    for (const [altri, m] of gruppi) {
      if ([...altri].some((n) => nodi.has(n))) {
        altri.forEach((n) => nodi.add(n));
        membri.push(...m);
      } else resto.push([altri, m]);
    }
    gruppi = [...resto, [nodi, membri]];
  }
  return gruppi.map(([, m]) => m.sort((a, b) => a - b));
}

/* Spezza un gruppo in percorsi semplici: liste di [posizione, verso] da percorrere in ordine. */
function catene(righe) {
  const liberi = new Map(righe), out = [];
  while (liberi.size) {
    const aiNodi = new Map();
    for (const [k, [a, b]] of liberi) {
      for (const n of [a, b]) (aiNodi.get(n) ?? aiNodi.set(n, []).get(n)).push(k);
    }
    const ordinati = [...aiNodi.keys()].sort((a, b) => a - b);
    let nodo = ordinati.find((n) => aiNodi.get(n).length === 1) ?? ordinati[0];
    const visti = new Set([nodo]), catena = [];
    for (;;) {
      const k = [...aiNodi.get(nodo)].sort((a, b) => a - b).find((x) => liberi.has(x));
      if (k === undefined) break;
      const [a, b] = liberi.get(k);
      liberi.delete(k);
      const verso = a === nodo ? 1 : -1;
      catena.push([k, verso]);
      nodo = verso === 1 ? b : a;
      if (visti.has(nodo)) break;
      visti.add(nodo);
    }
    out.push(catena);
  }
  return out;
}

function posizioni(rete, ids, vuoto) {
  const ignoto = ids.find((a) => !rete.perId.has(a));
  if (ignoto !== undefined || !ids.length) {
    throw new Error(ignoto !== undefined ? `arco inesistente nel comune: ${ignoto}` : vuoto);
  }
  return [...new Set(ids.map((a) => rete.perId.get(a)))].sort((a, b) => a - b);
}

const nodiDi = (rete, k) => [rete.elenco[k].a, rete.elenco[k].b];
const versati = (rete, catena) => catena.map(([k, verso]) => ({ arco_id: rete.elenco[k].id, verso }));
const metriDi = (rete, catena) => arrotonda(catena.reduce((s, [k]) => s + rete.elenco[k].lunghezza, 0));

/* Tutta la linea entro `raggio` dalle linee scelte (campionata ogni metro). */
function coperta(l, scelte, raggio) {
  const entro = (P) => scelte.some((s) => distanza(s, P) <= raggio);
  for (let i = 1; i < l.p.length; i++) {
    const [ax, ay] = l.p[i - 1], [bx, by] = l.p[i];
    const passi = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / PASSO_M));
    for (let n = 0; n <= passi; n++) {
      if (!entro([ax + ((bx - ax) * n) / passi, ay + ((by - ay) * n) / passi])) return false;
    }
  }
  return true;
}

function riquadro(l) {
  const xs = l.p.map((p) => p[0]), ys = l.p.map((p) => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/* Pezzi di via intorno al tratto `scelti`. `raggio` 0 = solo le vie che lo toccano. */
export function vicini(rete, scelti, raggio) {
  const nelTratto = new Set(posizioni(rete, scelti, 'tratto vuoto'));
  const linee = [...nelTratto].map((k) => rete.elenco[k].linea);
  const nodi = new Set([...nelTratto].flatMap((k) => nodiDi(rete, k)));
  const estensione = (raggio || PROSEGUIMENTO_M) + MARGINE_M;

  const tocca = new Set();
  rete.elenco.forEach((r, k) => { if ((nodi.has(r.a) || nodi.has(r.b)) && !nelTratto.has(k)) tocca.add(k); });
  const intorno = new Set();
  for (const l of linee) {
    const [x0, y0, x1, y1] = riquadro(l);
    rete.indice.candidati(x0 - estensione, y0 - estensione, x1 + estensione, y1 + estensione).forEach((k) => intorno.add(k));
  }
  const dentro = [...intorno].filter((k) => !nelTratto.has(k) && coperta(rete.elenco[k].linea, linee, estensione));

  const perVia = new Map(), vieCheToccano = new Set([...tocca].map((k) => viaDi(rete.elenco[k])));
  for (const k of [...new Set([...tocca, ...dentro])].sort((a, b) => a - b)) {
    const via = viaDi(rete.elenco[k]);
    (perVia.get(via) ?? perVia.set(via, new Map()).get(via)).set(k, nodiDi(rete, k));
  }

  const voci = [];
  for (const [via, righe] of perVia) {
    if (!raggio && !vieCheToccano.has(via)) continue;
    for (const gruppo of componenti(righe)) {
      if (!raggio && !gruppo.some((k) => tocca.has(k))) continue;
      for (const catena of catene(gruppo.map((k) => [k, righe.get(k)]))) {
        const lontano = Math.min(...catena.flatMap(([k]) => linee.map((l) => distanzaLinee(l, rete.elenco[k].linea))));
        voci.push({ via: rete.elenco[catena[0][0]].nome || SENZA_NOME, distanza_m: arrotonda(lontano),
          lunghezza_m: metriDi(rete, catena), archi: versati(rete, catena) });
      }
    }
  }
  const confronta = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  return voci.sort((a, b) => a.distanza_m - b.distanza_m || confronta(a.via, b.via)
    || confronta(a.archi[0].arco_id, b.archi[0].arco_id));
}

/* Divide una scelta di archi (di solito un'intera via) in catene continue e percorribili in ordine. */
export function pezzi(rete, ids) {
  const righe = new Map(posizioni(rete, ids, 'nessun arco scelto').map((k) => [k, nodiDi(rete, k)]));
  return componenti(righe).flatMap((gruppo) => catene(gruppo.map((k) => [k, righe.get(k)])).map((catena) => ({
    via: rete.elenco[catena[0][0]].nome || SENZA_NOME, lunghezza_m: metriDi(rete, catena), archi: versati(rete, catena),
  })));
}

export function nomePiano(testo) {
  if (typeof testo !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  const piano = testo.normalize('NFKD').replace(/[^\x00-\x7F]/g, '').toUpperCase();
  return piano.replace(/[^A-Z0-9]/g, ' ').split(' ').filter(Boolean).join(' ');
}

/* {nome semplificato: nome come in rete}, per «presso via …». */
export const grafie = (rete) => new Map(rete.elenco.filter((r) => r.nome).map((r) => [nomePiano(r.nome), r.nome]));

/* Via degli indirizzi lungo un pezzo senza nome, o null se i civici sono pochi o discordi. */
export function presso(civici, ids, perNome = new Map()) {
  const odonimi = ids.flatMap((a) => (civici[a] ?? []).map(([o]) => o));
  if (!odonimi.length) return null;
  const conta = new Map();
  for (const o of odonimi) conta.set(nomePiano(o), (conta.get(nomePiano(o)) ?? 0) + 1);
  const [chiave, quanti] = [...conta].reduce((m, x) => (x[1] > m[1] ? x : m));
  if (!chiave || quanti < PRESSO_CIVICI || quanti / odonimi.length < PRESSO_QUOTA) return null;
  return perNome.get(chiave) || odonimi.find((o) => nomePiano(o) === chiave);
}

/* Intervallo dei civici di un solo odonimo: quello della via, o il più frequente (dichiarato). */
export function testoCivici(civici, ids, via = null) {
  const perOdonimo = new Map();
  for (const a of ids) {
    for (const [odonimo, n] of civici[a] ?? []) {
      const k = nomePiano(odonimo);
      (perOdonimo.get(k) ?? perOdonimo.set(k, []).get(k)).push([n, odonimo]);
    }
  }
  if (!perOdonimo.size) return null;
  let nota = '', voci = perOdonimo.get(nomePiano(via));
  if (!voci) {
    [, voci] = [...perOdonimo].reduce((m, x) => (
      x[1].length > m[1].length || (x[1].length === m[1].length && x[0] > m[0]) ? x : m));
    nota = ` (ANNCSU: ${voci[0][1]})`;
  }
  const numeri = voci.map(([n]) => n), primo = Math.min(...numeri), ultimo = Math.max(...numeri);
  return (primo === ultimo ? `civico ${primo}` : `civici da ${primo} a ${ultimo}`) + nota;
}

/* Le strade trovate sotto un disegno: una voce per ogni pezzo continuo di ogni via, con le parti. */
export function vociAggancio(rete, agganciati) {
  const parti = new Map(agganciati.map((v) => [v.arco_id, v]));
  const ids = [...parti.keys()].sort((a, b) => rete.perId.get(a) - rete.perId.get(b));
  const perVia = new Map();
  for (const a of ids) {
    const chiave = viaDi(rete.elenco[rete.perId.get(a)]);
    if (!perVia.has(chiave)) perVia.set(chiave, []);
    perVia.get(chiave).push(a);
  }
  return [...perVia.values()].flatMap((gruppo) => pezzi(rete, gruppo).map((pezzo) => {
    const archi = pezzo.archi.map((v) => ({ ...v, ...parti.get(v.arco_id) }));
    const lungo = archi.reduce((s, v) => s + rete.elenco[rete.perId.get(v.arco_id)].lunghezza * quota(v), 0);
    return { via: pezzo.via, lunghezza_m: arrotonda(lungo), archi };
  }));
}
