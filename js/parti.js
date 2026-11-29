/* Parti di arco: intervalli, chiavi e geometria. Funzioni pure.
   Una voce di tratto: {arco_id, verso, da?, a?}. Senza `da` e `a` è l'arco intero; le frazioni
   si riferiscono alla geometria disegnata dell'arco. */

/* sotto questo margine due frazioni (arrotondate a 6 decimali) coincidono */
const EPS_PARTI = 1e-9;

function intervalliVoce(voce) {
  return [[voce.da ?? 0, voce.a ?? 1]];
}

/* Intervalli ordinati e disgiunti: quelli che si toccano diventano uno solo. */
function unisciIntervalli(lista) {
  const out = [];
  [...lista].sort((x, y) => x[0] - y[0]).forEach(([da, a]) => {
    const ultimo = out[out.length - 1];
    if (ultimo && da <= ultimo[1] + EPS_PARTI) ultimo[1] = Math.max(ultimo[1], a);
    else out.push([da, a]);
  });
  return out;
}

function sottraiIntervalli(base, togli) {
  const tolti = unisciIntervalli(togli);
  return unisciIntervalli(base).flatMap(([da, a]) => {
    const resto = [];
    let inizio = da;
    tolti.forEach(([x, y]) => {
      if (y <= inizio || x >= a) return;
      if (x - inizio > EPS_PARTI) resto.push([inizio, x]);
      inizio = y;
    });
    if (a - inizio > EPS_PARTI) resto.push([inizio, a]);
    return resto;
  });
}

function quotaIntervalli(lista) {
  return unisciIntervalli(lista).reduce((s, [da, a]) => s + a - da, 0);
}

/* Il solo contatto in un estremo non conta. */
function siSovrappongono(uno, altro) {
  return uno.some(([da, a]) => altro.some(([x, y]) => Math.min(a, y) - Math.max(da, x) > EPS_PARTI));
}

function copre(contenitore, contenuto) {
  const pieni = unisciIntervalli(contenitore);
  return contenuto.every(([da, a]) => pieni.some(([x, y]) => x <= da + EPS_PARTI && a <= y + EPS_PARTI));
}

/* Identifica un insieme di voci: due parti diverse dello stesso arco hanno chiavi diverse. */
function chiaveParti(voci) {
  return voci.map((v) => (v.da == null ? `${v.arco_id}` : `${v.arco_id}:${v.da}:${v.a}`)).sort().join('|');
}

/* La parte di una linea lon/lat fra due frazioni della sua lunghezza. */
function ritaglia(coordinate, da = 0, a = 1) {
  if ((da <= 0 && a >= 1) || coordinate.length < 2) return coordinate;
  // piano locale: la longitudine pesa col coseno della latitudine; contano solo i rapporti fra lunghezze
  const latitudine = coordinate.reduce((s, c) => s + c[1], 0) / coordinate.length;
  const k = Math.cos(latitudine * Math.PI / 180);
  const progressive = [0];
  for (let i = 1; i < coordinate.length; i += 1) {
    const [p, q] = [coordinate[i - 1], coordinate[i]];
    progressive.push(progressive[i - 1] + Math.hypot((q[0] - p[0]) * k, q[1] - p[1]));
  }
  const totale = progressive[progressive.length - 1];
  if (!totale) return coordinate;
  const punto = (s) => {
    let i = 1;
    while (i < coordinate.length - 1 && progressive[i] < s) i += 1;
    const [p, q] = [coordinate[i - 1], coordinate[i]];
    const lungo = progressive[i] - progressive[i - 1];
    const t = lungo ? (s - progressive[i - 1]) / lungo : 0;
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  };
  const inizio = da * totale;
  const fine = a * totale;
  const margine = totale * EPS_PARTI;
  const interni = coordinate.filter((_, i) => progressive[i] > inizio + margine && progressive[i] < fine - margine);
  return [punto(inizio), ...interni, punto(fine)];
}

/* La parte di una voce, nel verso di percorrenza. */
function geometriaParte(coordinate, voce) {
  const parte = ritaglia(coordinate, voce.da ?? 0, voce.a ?? 1);
  return voce.verso === -1 ? [...parte].reverse() : parte;
}

if (typeof module !== 'undefined') {
  module.exports = { intervalliVoce, unisciIntervalli, sottraiIntervalli, quotaIntervalli, siSovrappongono, copre,
    chiaveParti, ritaglia, geometriaParte };
}
