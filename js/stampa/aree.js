// Aree amministrative come selettori dell'area di stampa: Comune, circoscrizioni, quartieri e UPL
// (data/territori_*.geojson, gli stessi della mappa). Da studio_geologico, adattato ai GeoJSON.
const SORGENTE = 'stampa-area';
const STRATI = ['stampa-area-riempimento', 'stampa-area-linea'];
const M_PER_GRADO = 111320;
let promessa = null;

// Unità con nome, anello, centro e misure in metri del rettangolo che la contiene (nord in alto)
export function areaDaAnello(nome, anello) {
  const xs = anello.map(p => p[0]);
  const ys = anello.map(p => p[1]);
  const bbox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const centro = [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2];
  return {
    nome, anello, bbox, centro,
    larghezza: (bbox[2] - bbox[0]) * Math.cos(centro[1] * Math.PI / 180) * M_PER_GRADO,
    altezza: (bbox[3] - bbox[1]) * M_PER_GRADO,
  };
}

// [{ id, unita: [area…] }]: il Comune è il rettangolo che contiene le circoscrizioni
export function gruppiDaTerritori(raccolte) {
  const anello = (g) => (g.type === 'MultiPolygon' ? g.coordinates.flatMap((p) => p[0]) : g.coordinates[0]);
  const per = (chiave) => (raccolte?.[chiave]?.features ?? []).map((f) => ({ ...areaDaAnello(f.properties.nome, anello(f.geometry)), geometria: f.geometry }));
  const gruppi = [];
  const circ = per('circoscrizione');
  if (circ.length) {
    const comune = areaDaAnello('Palermo', circ.flatMap((c) => c.anello));
    const [o, s, e, n] = comune.bbox;
    const contorno = [[o, n], [e, n], [e, s], [o, s], [o, n]];
    gruppi.push({ id: 'comune', unita: [{ ...comune, anello: contorno, geometria: { type: 'Polygon', coordinates: [contorno] } }] });
  }
  for (const id of ['circoscrizione', 'quartiere', 'upl']) {
    const unita = per(id).sort((a, b) => a.nome.localeCompare(b.nome, 'it', { numeric: true }));
    if (unita.length) gruppi.push({ id, unita });
  }
  return gruppi;
}

export function caricaAree() {
  promessa ??= Promise.all(['circoscrizione', 'quartiere', 'upl'].map((n) => fetch(`data/territori_${n}.geojson`).then((r) => {
    if (!r.ok) throw new Error(`territori ${n}: HTTP ${r.status}`);
    return r.json();
  }).then((d) => [n, d]))).then((voci) => gruppiDaTerritori(Object.fromEntries(voci))).catch(() => { promessa = null; return []; });
  return promessa;
}

// Contorno dell'area scelta
export function mostraArea(map, area) {
  const dati = { type: 'Feature', properties: {}, geometry: area.geometria };
  if (map.getSource(SORGENTE)) { map.getSource(SORGENTE).setData(dati); return; }
  map.addSource(SORGENTE, { type: 'geojson', data: dati });
  map.addLayer({ id: STRATI[0], type: 'fill', source: SORGENTE, paint: { 'fill-color': '#64748b', 'fill-opacity': 0.08 } });
  map.addLayer({ id: STRATI[1], type: 'line', source: SORGENTE, paint: { 'line-color': '#475569', 'line-width': 2.5, 'line-dasharray': [4, 2] } });
}

export function nascondiArea(map) {
  for (const id of STRATI) if (map.getLayer(id)) map.removeLayer(id);
  if (map.getSource(SORGENTE)) map.removeSource(SORGENTE);
}
