'use strict';
/* Motore della ricerca con filtri «a scalare», come in piano_triennale_26_28. Funzioni pure.
   L'unità filtrata è il segmento di strada; i conteggi sono sulle vie distinte. */
const vie_ = typeof module !== 'undefined' ? require('./ricerca.js') : { piano, cercaVie, altreGrafie };

// l'ordine è quello della cascata: normalizza() toglie le scelte incompatibili con quelle che precedono
const DIMENSIONI = ['c', 'q', 'u', 'via', 'k', 'ztl', 'evento', 'causa', 'tipo'];
const DI_EVENTO = ['evento', 'causa', 'tipo'];
const ROMANI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];

const filtriVuoti = () => ({ ...Object.fromEntries(DIMENSIONI.map((d) => [d, ''])), civico: null });

const CLASSI_STRADA = { motorway: 'autostrada', primary: 'principale', secondary: 'secondaria',
  tertiary: 'laterale o di quartiere', residential: 'residenziale' };
const classeStrada = (k) => {
  if (!k) return '';
  return k.endsWith('_link') ? 'raccordo' : CLASSI_STRADA[k] || 'minore';
};

// ANNCSU scrive tutto maiuscolo: serve solo per le vie che OpenStreetMap non ha con lo stesso nome
const PICCOLE = /^(di|de|del|dei|degli|della|delle|dell|d|a|al|alla|e|in)$/;
const titolo = (nome) => nome.toLowerCase().replace(/[\p{L}]+/gu, (p, dove) => (dove && PICCOLE.test(p) ? p : p[0].toUpperCase() + p.slice(1)));

/* Fra le vie scritte in due modi, qui la grafia da mostrare è quella ANNCSU; l'altra si cerca lo stesso. */
const DA_MOSTRARE = new Map([['via ruggero settimo', 'Via Ruggiero Settimo'], ['piazza ruggero settimo', 'Piazza Ruggiero Settimo']]);

/* features: la rete; civici: data/civici.json oppure null; eventi: [{id, nome, causa, interventi, calcolato}] */
function creaCatalogo(features, civici, eventi) {
  const nomi = new Map();
  const zonaUpl = new Map();  // UPL → circoscrizione e quartiere come li scrive la rete
  const legamiArco = new Map();
  eventi.forEach((e) => (e.interventi || []).forEach((iv) => (iv.tratto || []).forEach((a) => {
    if (!legamiArco.has(a.arco_id)) legamiArco.set(a.arco_id, []);
    legamiArco.get(a.arco_id).push({ evento: e.id, causa: e.causa || '', tipo: iv.tipo });
  })));

  const record = [];
  features.forEach((f, i) => {
    const p = f.properties;
    if (!p.u || !f.geometry.coordinates.length) return;  // fuori comune, o segmento senza geometria
    const nome = (p.n && DA_MOSTRARE.get(vie_.piano(p.n))) || p.n;
    const via = nome ? vie_.piano(nome) : '';
    if (via && !nomi.has(via)) nomi.set(via, nome);
    zonaUpl.set(p.u, { c: p.c, q: p.q });
    record.push({ i, via, c: p.c, q: p.q, u: p.u, k: classeStrada(p.k), z: Boolean(p.z), legami: legamiArco.get(p.a) || [] });
  });

  const numeri = new Map();
  if (civici) {
    const presenti = new Set(record.map((r) => `${r.via}|${r.u}`));
    // se la via c'è già con l'altra grafia, i civici vanno lì
    const chiavi = civici.vie.map((v) => {
      const chiave = vie_.piano(v);
      return nomi.has(chiave) ? chiave : vie_.altreGrafie(chiave).find((a) => nomi.has(a)) || chiave;
    });
    civici.civici.forEach(([lon, lat, n, v, z]) => {
      const via = chiavi[v];
      if (!via) return;
      const [c, q, u] = civici.zone[z];
      // le UPL hanno lo stesso nome nei due file: quartiere e circoscrizione si prendono dalla rete
      const zona = zonaUpl.get(u) || { c, q };
      if (!nomi.has(via)) nomi.set(via, titolo(civici.vie[v]));
      if (!numeri.has(via)) numeri.set(via, []);
      numeri.get(via).push({ n, lon, lat, u });
      if (presenti.has(`${via}|${u}`)) return;
      presenti.add(`${via}|${u}`);
      record.push({ i: null, via, c: zona.c, q: zona.q, u, k: '', z: false, legami: [] });
    });
  }

  const indice = [...nomi].map(([chiave, nome]) => ({ chiave, nome, parole: chiave.split(' ') }));
  return { record, nomi, civici: numeri, indice, zonaUpl, eventi: new Map(eventi.map((e) => [e.id, e])) };
}

const valore = (r, dim) => (dim === 'ztl' ? (r.z ? 'si' : '') : r[dim]);

/* I legami del segmento che rispettano evento, causa e tipo insieme (sullo stesso legame). */
const legamiBuoni = (r, f, salta) => r.legami.filter((l) => DI_EVENTO.every((d) => d === salta || !f[d] || l[d] === f[d]));

function passa(r, f, salta = '', dimensioni = DIMENSIONI) {
  let diEvento = false;
  for (const d of dimensioni) {
    if (d === salta || !f[d]) continue;
    if (DI_EVENTO.includes(d)) diEvento = true;
    else if (valore(r, d) !== f[d]) return false;
  }
  if (!diEvento) return true;
  const soli = Object.fromEntries(DI_EVENTO.map((d) => [d, dimensioni.includes(d) ? f[d] : '']));
  return legamiBuoni(r, soli, salta).length > 0;
}

/* Le opzioni di un campo si contano con tutti i filtri tranne il suo. */
function opzioni(cat, f, dim) {
  const conta = new Map();
  const aggiungi = (v, r) => {
    if (!v) return;
    if (!conta.has(v)) conta.set(v, new Set());
    conta.get(v).add(r.via);
  };
  cat.record.forEach((r) => {
    if (!passa(r, f, dim)) return;
    if (DI_EVENTO.includes(dim)) legamiBuoni(r, f, dim).forEach((l) => aggiungi(l[dim], r));
    else aggiungi(valore(r, dim), r);
  });
  return new Map([...conta].map(([v, s]) => [v, s.size]));
}

const etichettaValore = (cat, dim, v) => {
  if (dim === 'via') return cat.nomi.get(v) || v;
  if (dim === 'evento') return cat.eventi.get(v)?.nome || v;
  return v;
};

function ordina(cat, dim, valori) {
  if (dim === 'c') return valori.sort((a, b) => ROMANI.indexOf(a) - ROMANI.indexOf(b));
  return valori.sort((a, b) => etichettaValore(cat, dim, a).localeCompare(etichettaValore(cat, dim, b), 'it', { numeric: true }));
}

/* Numeri della via scelta, ristretti al territorio scelto. */
function civiciDi(cat, f) {
  return (cat.civici.get(f.via) || []).filter((x) => {
    const zona = cat.zonaUpl.get(x.u) || {};
    return (!f.u || x.u === f.u) && (!f.q || zona.q === f.q) && (!f.c || zona.c === f.c);
  }).sort((a, b) => a.n.localeCompare(b.n, 'it', { numeric: true }));
}

function normalizza(cat, f) {
  const out = { ...f };
  DIMENSIONI.forEach((d, n) => {
    if (out[d] && !cat.record.some((r) => passa(r, out, '', DIMENSIONI.slice(0, n + 1)))) out[d] = '';
  });
  if (out.civico && !civiciDi(cat, out).some((x) => x.n === out.civico.n && x.lon === out.civico.lon && x.lat === out.civico.lat)) out.civico = null;
  return out;
}

/* Vie ed eventi che rispettano i filtri. */
function trovati(cat, f) {
  const vie = new Map();
  const eventi = new Map();
  const conEvento = DI_EVENTO.some((d) => f[d]);
  cat.record.forEach((r) => {
    if (!passa(r, f)) return;
    if (r.via) {
      if (!vie.has(r.via)) vie.set(r.via, { via: r.via, nome: cat.nomi.get(r.via), archi: [], zone: new Set() });
      const v = vie.get(r.via);
      if (r.i !== null) v.archi.push(r.i);
      v.zone.add(r.q);
    }
    legamiBuoni(r, f, '').forEach((l) => {
      if (!eventi.has(l.evento)) eventi.set(l.evento, new Set());
      if (r.i !== null) eventi.get(l.evento).add(r.i);
    });
  });
  const perNome = (a, b) => a.nome.localeCompare(b.nome, 'it', { numeric: true });
  const scheda = (id, archi) => {
    const e = cat.eventi.get(id);
    return { id, nome: e.nome, causa: e.causa, calcolato: Boolean(e.calcolato), archi: [...archi] };
  };
  // senza filtri si elencano tutti gli eventi, anche quelli che non toccano strade del comune
  const nessuno = !conEvento && !DIMENSIONI.some((d) => f[d]);
  if (nessuno) cat.eventi.forEach((_, id) => { if (!eventi.has(id)) eventi.set(id, new Set()); });
  return {
    vie: [...vie.values()].map((v) => ({ ...v, zone: [...v.zone].filter(Boolean).sort() })).sort(perNome),
    eventi: [...eventi].map(([id, archi]) => scheda(id, archi)).sort(perNome),
  };
}

/* Il civico è solo un numero in fondo: «via 4 aprile» resta una via. */
function separaCivico(testo) {
  const m = testo.trim().match(/^(.*?\D)[\s,]+(\d+(?:\s*\/\s*[a-z0-9]+|\s?[a-z])?)$/i);
  return m ? { via: m[1].replace(/[\s,]+$/, ''), numero: m[2].replace(/\s/g, '').toUpperCase() } : { via: testo.trim(), numero: '' };
}

const numeroPiano = (n) => n.replace(/[\s/]/g, '').toUpperCase();
const LIMITI_GRUPPO = { territori: 5, vie: 6, civici: 6, eventi: 5 };

/* Suggerimenti della barra, ristretti dai filtri già scelti. */
function suggerimenti(cat, f, testo) {
  const cercato = vie_.piano(testo);
  if (!cercato) return [];
  const out = [];
  const contiene = (nome) => {
    const parole = vie_.piano(nome).split(' ');
    return cercato.split(' ').every((c) => parole.some((p) => p.startsWith(c)));
  };

  const territori = [['c', 'Circoscrizione'], ['q', 'Quartiere'], ['u', 'UPL']].flatMap(([dim, nomeDim]) => ordina(cat, dim, [...opzioni(cat, f, dim).keys()])
    // la circoscrizione è un numero romano: si cerca anche col nome del campo, «circoscrizione iv»
    .filter((v) => contiene(dim === 'c' ? `circoscrizione ${v}` : v) && (dim !== 'c' || cercato.length > 2))
    .map((v) => ({ gruppo: 'Territori', tipo: dim, valore: v, testo: v, sotto: nomeDim })));
  out.push(...territori.slice(0, LIMITI_GRUPPO.territori));

  const vieBuone = opzioni(cat, f, 'via');
  const indice = cat.indice.filter((v) => vieBuone.has(v.chiave));
  const { via, numero } = separaCivico(testo);
  if (numero) {
    const civici = [];
    for (const v of vie_.cercaVie(indice, via, 20)) {
      civiciDi(cat, { ...f, via: v.chiave }).filter((x) => numeroPiano(x.n).startsWith(numeroPiano(numero)))
        .sort((a, b) => (numeroPiano(a.n) !== numeroPiano(numero)) - (numeroPiano(b.n) !== numeroPiano(numero)))
        .slice(0, 3)
        .forEach((x) => civici.push({ gruppo: 'Civici', tipo: 'civico', valore: { via: v.chiave, civico: x },
          testo: `${v.nome} ${x.n}`, sotto: x.u }));
      if (civici.length >= LIMITI_GRUPPO.civici) break;
    }
    out.push(...civici.slice(0, LIMITI_GRUPPO.civici));
  }
  out.push(...vie_.cercaVie(indice, testo, LIMITI_GRUPPO.vie)
    .map((v) => ({ gruppo: 'Vie', tipo: 'via', valore: v.chiave, testo: v.nome, sotto: '' })));

  const ammessi = opzioni(cat, f, 'evento');
  const senzaFiltri = !DIMENSIONI.some((d) => d !== 'evento' && f[d]);
  out.push(...[...cat.eventi.values()].filter((e) => (senzaFiltri || ammessi.has(e.id)) && contiene(`${e.nome} ${e.causa || ''}`))
    .slice(0, LIMITI_GRUPPO.eventi)
    .map((e) => ({ gruppo: 'Eventi', tipo: 'evento', valore: e.id, testo: e.nome, sotto: e.causa || '' })));
  return out;
}

/* Le ordinanze hanno solo titolo, data e link: si cercano per numero o per data. */
function cercaOrdinanze(ordinanze, testo, massimo = 5) {
  const t = testo.trim().toLowerCase().replace(/^ordinanz[ae]\s*(n[.°]?\s*)?/, '');
  if (!/^\d{3,}$|^\d{1,2}\/\d{1,2}(\/\d{2,4})?$/.test(t)) return [];
  const tutte = ((ordinanze && ordinanze.notizie) || []).flatMap((n) => (n.ordinanze || []).map((o) => ({ etichetta: o.etichetta, url: o.url, data: n.data })));
  const intero = /^\d+$/.test(t);
  return tutte.filter((o) => {
    if (!/^https:\/\//.test(o.url || '')) return false;
    // un numero va cercato nel numero dell'ordinanza, non dentro l'anno della data
    if (intero) return (o.etichetta.match(/N[.°]?\s*(\d+)/i)?.[1] || '').startsWith(t);
    return o.etichetta.toLowerCase().includes(t);
  }).slice(0, massimo);
}

if (typeof module !== 'undefined') {
  module.exports = { DIMENSIONI, filtriVuoti, classeStrada, creaCatalogo, passa, opzioni, ordina, etichettaValore,
    civiciDi, normalizza, trovati, separaCivico, suggerimenti, cercaOrdinanze };
}
