/* Gli archi del comune come li vede il server: data/rete.geojson più data/strade.json. */
import { utm, linea, indice } from './geo.js';

export function creaArchi(geojson, strade) {
  const nel = geojson.features.filter((f) => f.properties.u);
  if (nel.length !== strade.lunghezze.length) {
    throw new Error('data/strade.json non allineato alla rete: rieseguire scripts/prepara_online.py');
  }
  const elenco = nel.map((f, k) => {
    const { a: id, n: nome, k: classe } = f.properties;
    const [osm, da, a] = id.split('-');          // arco_id = via OSM, primo nodo, ultimo nodo
    // quelli di rete.geojson sono arrotondati (e due mancano): per scegliere le strade servono gli esatti
    const punti = strade.disegni?.[id] ?? f.geometry.coordinates;
    return { id, osm, a: Number(da), b: Number(a), nome, classe, lunghezza: strade.lunghezze[k],
      linea: linea(punti.map(([lon, lat]) => utm(lon, lat))) };
  });
  return { elenco, perId: new Map(elenco.map((x, k) => [x.id, k])), indice: indice(elenco.map((x) => x.linea)) };
}
