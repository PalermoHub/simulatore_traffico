/* Posti auto: somme senza doppi conteggi e testi. Funzioni pure.
   Un record per arco: {a: arco, t: teorici | null, b: blu | null, r: [[riga AMAT, quanti archi ha]], f: in zona F, p?}.
   `p` (elenco di [da, a]) c'è solo se è coperta una parte dell'arco; t e b restano quelli dell'arco intero. */
if (typeof module !== 'undefined') Object.assign(globalThis, require('./parti.js'));

/* Ogni arco una volta sola, con le parti unite; null se per qualche intervento il dato non è stato salvato. */
function unisciPosti(elenchi) {
  if (!elenchi.every(Array.isArray)) return null;
  const perArco = new Map();
  elenchi.flat().forEach((record) => {
    const { p, ...intero } = record;
    const prima = perArco.get(record.a);
    // senza `p` il record copre tutto l'arco, e basta lui
    const parti = p && !(prima && !prima.p) ? unisciIntervalli([...(prima ? prima.p : []), ...p]) : null;
    perArco.set(record.a, parti && !copre(parti, [[0, 1]]) ? { ...intero, p: parti } : intero);
  });
  return [...perArco.values()];
}

function testoPosti(elenco) {
  if (!elenco || !elenco.length) return 'posti auto: non calcolati';
  // di un arco coperto in parte si conta la quota: è una stima, non si sa dove stiano gli stalli lungo l'arco
  const parziale = elenco.some((p) => p.p);
  const record = elenco.map((p) => {
    if (!p.p) return p;
    const quota = quotaIntervalli(p.p);
    // il margine evita un posto in meno per le differenze con virgola (0,7 − 0,4)
    return { ...p, t: p.t === null ? null : Math.floor(p.t * quota + 1e-9),
      b: p.b === null ? null : Math.round(p.b * quota * 100) / 100 };
  });
  const quanti = (n) => n.toLocaleString('it-IT');
  const somma = (voci, k) => voci.reduce((s, p) => s + p[k], 0);
  const conBlu = record.filter((p) => p.b !== null);
  const blu = somma(conBlu, 'b');
  const stimati = record.filter((p) => p.t !== null);
  const teorici = somma(stimati, 't');
  // i blu per arco sono arrotondati ai centesimi: il margine evita un posto in più per le somme con virgola
  const minimo = Math.ceil(blu - 0.05);

  let primo;
  if (conBlu.length && minimo > teorici) primo = `${parziale ? 'circa' : 'almeno'} ${quanti(minimo)} posti teorici`;
  else if (!stimati.length) primo = 'posti teorici: non stimati';
  else if (!teorici) primo = 'posti teorici: nessuno stimato (tratto troppo corto)';
  else primo = `circa ${quanti(teorici)} posti teorici`;

  if (!conBlu.length) {
    const zonaF = record.every((p) => p.f);
    return `${primo} · blu: ${zonaF ? 'zona F, elenco per via non disponibile' : 'nessun dato abbinato'}`;
  }
  // senza «circa» solo se ci sono, interi, tutti gli archi di ogni riga delle ordinanze
  const presenti = new Map();
  conBlu.forEach((p) => p.r.forEach(([riga, n]) => presenti.set(riga, { n, visti: (presenti.get(riga)?.visti || 0) + 1 })));
  const tutti = conBlu.length === record.length;
  const intere = !parziale && tutti && [...presenti.values()].every((x) => x.visti === x.n);
  let secondo;
  if (blu < 0.5) secondo = 'meno di 1 blu (AMAT 2026)';
  else secondo = `${intere ? '' : 'circa '}${quanti(Math.round(blu))} blu (AMAT 2026)`;
  return `${primo} · ${secondo}${tutti ? '' : ', altri tratti senza dato'}`;
}

/* Totale di un insieme di interventi. Il divieto prevale: ciò che è chiuso e in divieto si conta lì. */
function totaliEvento(interventi) {
  const contati = interventi.filter((iv) => iv.tipo === 'divieto_sosta_rimozione' || iv.tipo === 'chiusura_transito');
  const salvati = contati.filter((iv) => Array.isArray(iv.posti));
  const del = (tipo) => salvati.filter((iv) => iv.tipo === tipo);
  const divieto = unisciPosti(del('divieto_sosta_rimozione').map((iv) => iv.posti));
  const inDivieto = new Map(divieto.map((p) => [p.a, p.p || [[0, 1]]]));
  // «sola chiusura» è la parte chiusa meno quella in divieto, intervallo per intervallo
  const soloChiusura = unisciPosti(del('chiusura_transito').map((iv) => iv.posti)).flatMap((chiuso) => {
    if (!inDivieto.has(chiuso.a)) return [chiuso];
    const resto = sottraiIntervalli(chiuso.p || [[0, 1]], inDivieto.get(chiuso.a));
    return resto.length ? [{ ...chiuso, p: resto }] : [];
  });
  const senzaBlu = (voci) => {
    const archi = new Set(voci.filter((p) => p.b === null).map((p) => p.a));
    return new Set(salvati.filter((iv) => iv.posti.some((p) => archi.has(p.a))).map((iv) => iv.via)).size;
  };
  return { divieto, soloChiusura, nonCalcolati: contati.length - salvati.length,
    vieSenzaBluDivieto: senzaBlu(divieto), vieSenzaBluChiusura: senzaBlu(soloChiusura) };
}

function testiTotale(t) {
  const riga = (testa, voci, mancanti) => (voci.length
    ? [`${testa}: ${testoPosti(voci)}${mancanti ? ` · blu mancanti in ${mancanti} ${mancanti === 1 ? 'via' : 'vie'}` : ''}`] : []);
  return [
    ...riga('Sui tratti con divieto di sosta', t.divieto, t.vieSenzaBluDivieto),
    ...riga('Sui tratti con sola chiusura (il divieto di sosta non è indicato)', t.soloChiusura, t.vieSenzaBluChiusura),
    ...(t.nonCalcolati ? [`${t.nonCalcolati} ${t.nonCalcolati === 1 ? 'intervento' : 'interventi'} con posti auto non calcolati: il totale è incompleto. Risalva il tratto.`] : []),
  ];
}

if (typeof module !== 'undefined') module.exports = { unisciPosti, testoPosti, totaliEvento, testiTotale };
