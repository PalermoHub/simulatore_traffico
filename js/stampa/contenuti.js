// Cosa finisce sulla carta oltre alla mappa: legende, orari, strade interdette e segnaposto.
// I dati vengono dallo stato della pagina (globali degli script classici), non dal DOM delle legende.
// Niente document né globali a livello di modulo: righeStrade si prova con node.
export const AVVERTENZA = 'Stime da modello non calibrato. Non sono una previsione del traffico.';
const TITOLO_RISERVA = 'Eventi e traffico a Palermo';
const TIPI_BREVI = { chiusura_transito: 'Chiusura', divieto_sosta_rimozione: 'Divieto di sosta', restringimento: 'Restringimento' };
const NOMI_VISTA = { delta: 'Differenza', base: 'Prima', dopo: 'Con l’evento' };

const altreStrade = (n) => (n === 1 ? '… e 1 altra strada non in elenco' : `… e altre ${n} strade non in elenco`);

// Le voci del riquadro «Strade interessate»: nome e dettagli di ogni via, finché ci stanno in `maxVoci`.
export function righeStrade(strade, maxVoci) {
  const voci = [];
  for (let k = 0; k < strade.length; k++) {
    const s = strade[k];
    const righe = [{ testo: s.nome, forte: true }, ...[s.dettaglio, ...(s.altri ?? [])].map((testo) => ({ testo, nota: true }))];
    const dopo = strade.length - k - 1;
    if (voci.length + righe.length + (dopo ? 1 : 0) > maxVoci) {
      voci.push({ testo: altreStrade(strade.length - k), nota: true });
      break;
    }
    voci.push(...righe);
  }
  return voci;
}

// Simboli disegnati su canvas: gli stessi segni della mappa, validi sul poster e sul foglio.
function tela(disegna) {
  const c = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
  disegna(c.getContext('2d'));
  return { tipo: 'immagine', img: c };
}
const linea = (colore, { tratteggio = [], spessore = 14, alone = false } = {}) => tela((g) => {
  const tratto = (w, a) => {
    g.globalAlpha = a; g.strokeStyle = colore; g.lineWidth = w; g.lineCap = tratteggio.length ? 'butt' : 'round';
    g.beginPath(); g.moveTo(8, 32); g.lineTo(56, 32); g.stroke();
  };
  if (alone) tratto(34, 0.3);
  g.setLineDash(tratteggio);
  tratto(spessore, 1);
});

// Cartello quadrato di ingressi e area tecnica: `cartello` è una voce di CARTELLI (js/interventi-mappa.js).
function disegnaCartello(g, x, y, r, { colore, disegno, etichetta }, conEtichetta) {
  const m = etichetta && conEtichetta ? r * 1.25 : r;
  g.save();
  g.fillStyle = colore; g.strokeStyle = '#fff'; g.lineWidth = r * 0.16;
  g.beginPath(); g.roundRect(x - m, y - m, 2 * m, 2 * m, m * 0.35); g.fill(); g.stroke();
  if (etichetta && conEtichetta) {
    g.font = `bold ${r * 0.72}px Montserrat, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = g.measureText(etichetta).width + r * 0.7, cy = y + m + r * 0.8;
    g.lineWidth = r * 0.08;
    g.beginPath(); g.roundRect(x - w / 2, cy - r * 0.55, w, r * 1.1, r * 0.25); g.fill(); g.stroke();
    g.fillStyle = '#fff'; g.fillText(etichetta, x, cy);
  }
  g.fillStyle = '#fff';
  g.translate(x - m * 0.8, y - m * 0.8); g.scale(m * 1.6 / 24, m * 1.6 / 24);
  g.fill(new Path2D(disegno));
  g.restore();
}

// Logo del punto (3:2): `logo` è un'immagine già caricata.
function disegnaLogo(g, x, y, r, logo) {
  const w = r * 1.45, h = w * logo.naturalHeight / logo.naturalWidth;
  g.save();
  g.beginPath(); g.roundRect(x - w, y - h, 2 * w, 2 * h, r * 0.2);
  g.strokeStyle = '#fff'; g.lineWidth = r * 0.2; g.stroke();
  g.clip(); g.drawImage(logo, x - w, y - h, 2 * w, 2 * h);
  g.restore();
}

export function disegnaSegnaposto(g, x, y, r, emoji, colore = '#B8202C', cartello = null, conEtichetta = true, logo = null) {
  if (cartello) { disegnaCartello(g, x, y, r, cartello, conEtichetta); return; }
  if (logo?.naturalWidth) { disegnaLogo(g, x, y, r, logo); return; }
  g.save();
  const divieto = colore === 'divieto'; // cartello bianco cerchiato e barrato di rosso
  g.fillStyle = divieto ? '#fff' : colore; g.strokeStyle = divieto ? '#c8102e' : '#fff'; g.lineWidth = r * (divieto ? 0.26 : 0.16);
  g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); g.fill(); g.stroke();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `${r * 1.15}px sans-serif`;
  g.fillText(emoji, x, y + r * 0.08);
  if (divieto) {
    const d = r * Math.SQRT1_2;
    g.beginPath(); g.moveTo(x - d, y - d); g.lineTo(x + d, y + d); g.stroke();
  }
  g.restore();
}

function simboloTipo(tipo) {
  if (tipo === 'divieto_sosta_rimozione') return linea('#ff9900', { alone: true });
  return linea('#E63946', tipo === 'restringimento' ? { tratteggio: [14, 8], alone: true } : { alone: true });
}

/* «dal … al …» di un tipo su un tratto: si scrive solo se nell'evento gli orari non sono tutti uguali. */
function quandoTratto(t, tipo, diversi) {
  const r = diversi && riepilogo([{ periodi: t.periodi.get(tipo) }]);
  return r ? `dal ${r.inizio} al ${r.fine}` : '';
}

function dettaglioVia(via, diversi) {
  return [...via.tratti.values()].map((t) => `${[...t.tipi].map((x) => [TIPI_BREVI[x], quandoTratto(t, x, diversi)].filter(Boolean).join(' ')).join(' + ')} · ${t.misura}`);
}

function riquadroTraffico() {
  const soglia = App.mostrato.soglia;
  const intero = $('fetta').value === '';
  const voci = classiTraffico(soglia, intero).filter(([k]) => !trafficoNascosto.has(k)).map(([, colore, testo]) => ({
    testo, colore, simbolo: linea(colore),
  }));
  if (!trafficoNascosto.has('ingorgo')) voci.push({ testo: 'ingorgo dovuto all’evento (alone largo)', colore: `${COL.piuForte}66`, simbolo: linea(COL.piuForte, { alone: true, spessore: 8 }) });
  return { titolo: vista === 'delta' ? 'Traffico: differenza' : `Traffico: ${NOMI_VISTA[vista].toLowerCase()}`, voci };
}

export function contenutiStampa() {
  const risultato = App.modo === 'risultato' ? App.risultato : null;
  const ev = App.modo === 'evento' ? evento : risultato && risultato.evento;
  const tutti = ev ? interventiMostrati() : [];
  const mostrati = tutti.filter((iv) => !tipiNascosti.has(iv.tipo));
  const punti = (ev && ev.punti) || [];
  const disegni = ev ? disegniMostrati().filter((d) => !tipiNascosti.has(d.tipo)) : [];
  const voci = [...mostrati, ...disegni.map(comeVoce)];

  let sottotitolo = '';
  if (risultato) {
    const momento = ($('fetta').selectedOptions[0]?.textContent ?? '').replace(' · momento peggiore', '');
    sottotitolo = `${momento} · vista: ${NOMI_VISTA[vista]}`;
  } else if (ev && (ev.interventi.length || ev.disegni?.length)) sottotitolo = `Strade interdette · ${ev.causa}`;

  // inizio, fine e durata riguardano l'evento intero e si stampano sempre
  const r = ev ? riepilogo(eventoIntero()) : null;
  const q = ev ? quandoEvento(eventoIntero()) : null;
  const causa = motivoCausa(causaMostrata());
  const motivo = causa ? `Motivo: ${causa}` : '';
  const quando = r ? { titolo: 'Quando', info: {
    blocchi: q.blocchi, durata: q.durata.numero, durataNome: q.durata.nome,
    strade: new Set(eventoIntero().map((iv) => iv.via)).size,
    nota: [motivo && `${motivo}.`, r.continuo ? '' : 'Non continuativo.', r.diversi ? 'Orari diversi tra le strade: ognuna ha il suo nell’elenco.' : ''].filter(Boolean).join(' '),
  }, voci: [
    ...(motivo ? [{ testo: motivo }] : []),
    ...q.blocchi.map(([etichetta, valore]) => ({ testo: `${etichetta.replace(' Chiusura/Divieto', '')}: ${valore}` })),
    ...(q.perTipo ? [] : [{ testo: `Durata: ${durataLeggibile(r.ore).valore} ${durataLeggibile(r.ore).unita}${r.continuo ? '' : ' in tutto'}` }]),
    ...(r.continuo ? [] : [{ testo: 'Non continuativo', nota: true }]),
    ...(r.diversi ? [{ testo: 'Orari diversi tra le strade', nota: true }] : []),
  ] } : null;

  const legende = [];
  const cambi = circolazioneMostrata();
  const tipi = Object.keys(TIPI_BREVI).filter((t) => voci.some((iv) => iv.tipo === t));
  const alcol = alcolMostrato();
  const vociEvento = [
    ...tipi.map((t) => ({ tipo: t, testo: TIPI[t].toLowerCase().replace(' veicolare', '').replace(' coatta', ''), simbolo: simboloTipo(t) })),
    ...(disegni.length ? [{ testo: 'disegnato a mano: puntinato bianco',
      simbolo: linea('#6b6b6b', { tratteggio: [3, 9], alone: true }) }] : []),
    ...[...new Set(punti.map((p) => p.tipo))].map((t) => {
      const logo = punti.find((p) => p.tipo === t && p.logo)?.logo;
      return { testo: CARTELLI[t]?.testo ?? (logo ? t : `segnaposto: ${t}`),
        simbolo: tela((g) => disegnaSegnaposto(g, 32, 32, logo ? 20 : 28, ICONE_PUNTO[t], undefined, CARTELLI[t], false, logo && immagineLogo(logo))) };
    }),
    ...(cambi.length ? [{ testo: 'cambio temporaneo di circolazione', simbolo: linea(VIOLA, { alone: true }) }] : []),
    ...(alcol ? [{ testo: 'vietata la vendita di alcol (31/12–1/1)', simbolo: linea(VERDE_ALCOL, { tratteggio: [14, 8] }) }] : []),
  ];
  if (vociEvento.length) legende.push({ titolo: 'Evento', voci: vociEvento });
  if (risultato && App.mostrato) legende.push(riquadroTraffico());

  const oggetto = ((ev && eventoIntero()[0]) || {}).via;
  const strade = raggruppaVie(voci, oggetto).map((v) => {
    const [dettaglio, ...altri] = dettaglioVia(v, r?.diversi);
    const tratti = [...v.tratti.values()].map((t) => ({ tipi: [...t.tipi], nomi: [...t.tipi].map((x) => TIPI[x]),
      quando: [...t.tipi].map((x) => quandoTratto(t, x, r?.diversi)), misura: t.misura }));
    return { nome: v.nome, dettaglio, ...(altri.length ? { altri } : {}), tratti };
  });

  return {
    titolo: (ev && ev.nome && ev.nome.trim()) || TITOLO_RISERVA,
    sottotitolo, quando, legende, strade,
    circolazione: cambi.map(rigaCircolazione),
    // i cartelli sono elementi sopra la mappa come i segnaposto: la cattura non li prende
    segnaposto: [...punti.map((p) => ({ lon: p.lon, lat: p.lat, tipo: p.tipo, nome: p.nome, emoji: ICONE_PUNTO[p.tipo], cartello: CARTELLI[p.tipo],
      logo: p.logo && immagineLogo(p.logo) })),
      ...cambi.map((c) => { const [lon, lat] = posizioneCambio(c); return { lon, lat, emoji: ICONE_CIRCOLAZIONE[c.tipo], colore: VIOLA }; }),
      ...(alcol ? [{ lon: alcol.punto[0], lat: alcol.punto[1], emoji: '🍷', colore: 'divieto' }] : [])],
  };
}

// Rettangolo [ovest, sud, est, nord] attorno alle strade da stampare; null se non ce ne sono.
// `conTraffico` aggiunge i tratti con una variazione leggibile e gli ingorghi del momento mostrato.
export function areaStrade(conTraffico = false) {
  const indici = new Set(interventiMostrati().filter((iv) => !tipiNascosti.has(iv.tipo))
    .flatMap((iv) => iv.tratto.map((a) => App.perArco.get(a.arco_id))).filter((i) => i !== undefined));
  if (conTraffico && App.modo === 'risultato' && App.mostrato) {
    const soglia = App.mostrato.soglia;
    Object.entries(App.mostrato.archi).forEach(([i, [prima, dopo]]) => { if (Math.abs(dopo - prima) >= soglia) indici.add(Number(i)); });
    (App.mostrato.ingorghi ?? []).forEach((g) => g.archi.forEach((i) => indici.add(i)));
  }
  const punti = [...[...indici].flatMap((i) => App.rete.features[i].geometry.coordinates),
    ...disegniMostrati().filter((d) => !tipiNascosti.has(d.tipo)).flatMap((d) => d.linea)];
  if (!punti.length) return null;
  return punti.reduce(([o, s, e, n], [x, y]) => [Math.min(o, x), Math.min(s, y), Math.max(e, x), Math.max(n, y)], [180, 90, -180, -90]);
}
