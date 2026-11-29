/* Geometria in metri, come sul server: coordinate UTM 33N (EPSG:32633) e spezzate. Funzioni pure. */

const A = 6378137, F = 1 / 298.257223563;      // ellissoide WGS84
const N = F / (2 - F);
const RETTIFICATO = (A / (1 + N)) * (1 + N ** 2 / 4 + N ** 4 / 64);
const ALFA = [N / 2 - (2 * N ** 2) / 3 + (5 * N ** 3) / 16,
  (13 * N ** 2) / 48 - (3 * N ** 3) / 5, (61 * N ** 3) / 240];
const E = (2 * Math.sqrt(N)) / (1 + N);
const GRADI = Math.PI / 180;

/* Serie di Krüger: errore sotto il millimetro dentro il fuso. */
export function utm(lon, lat) {
  const s = Math.sin(lat * GRADI), dl = (lon - 15) * GRADI;
  const t = Math.sinh(Math.atanh(s) - E * Math.atanh(E * s));
  const xi = Math.atan2(t, Math.cos(dl)), eta = Math.atanh(Math.sin(dl) / Math.hypot(1, t));
  let x = eta, y = xi;
  ALFA.forEach((a, k) => {
    const j = 2 * (k + 1);
    x += a * Math.cos(j * xi) * Math.sinh(j * eta);
    y += a * Math.sin(j * xi) * Math.cosh(j * eta);
  });
  return [500000 + 0.9996 * RETTIFICATO * x, 0.9996 * RETTIFICATO * y];
}

export function linea(p) {
  const s = [0];
  for (let k = 1; k < p.length; k++) s.push(s[k - 1] + Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]));
  return { p, s, lung: s[s.length - 1] };
}

/* Il punto della spezzata più vicino a P: [distanza, posizione lungo la spezzata]. A pari merito il primo. */
function piuVicino(l, [x, y]) {
  let migliore = Math.hypot(x - l.p[0][0], y - l.p[0][1]), dove = 0;
  for (let k = 1; k < l.p.length; k++) {
    const [ax, ay] = l.p[k - 1], dx = l.p[k][0] - ax, dy = l.p[k][1] - ay, q = dx * dx + dy * dy;
    const t = q ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / q)) : 0;
    const d = Math.hypot(x - ax - t * dx, y - ay - t * dy);
    if (d < migliore) { migliore = d; dove = l.s[k - 1] + t * (l.s[k] - l.s[k - 1]); }
  }
  return [migliore, dove];
}

export const distanza = (l, P) => piuVicino(l, P)[0];
export const proietta = (l, P) => piuVicino(l, P)[1];

export function interpola(l, s) {
  if (s <= 0) return [...l.p[0]];
  for (let k = 1; k < l.p.length; k++) {
    if (s <= l.s[k]) {
      const t = (s - l.s[k - 1]) / (l.s[k] - l.s[k - 1] || 1);
      return [l.p[k - 1][0] + t * (l.p[k][0] - l.p[k - 1][0]), l.p[k - 1][1] + t * (l.p[k][1] - l.p[k - 1][1])];
    }
  }
  return [...l.p[l.p.length - 1]];
}

/* Distanza minima fra due spezzate: zero se si incrociano. */
export function distanzaLinee(l, m) {
  const lato = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  for (let i = 1; i < l.p.length; i++) {
    for (let j = 1; j < m.p.length; j++) {
      const a = l.p[i - 1], b = l.p[i], c = m.p[j - 1], d = m.p[j];
      if (lato(a, b, c) * lato(a, b, d) < 0 && lato(c, d, a) * lato(c, d, b) < 0) return 0;
    }
  }
  return Math.min(...l.p.map((P) => distanza(m, P)), ...m.p.map((P) => distanza(l, P)));
}

/* Griglia sui riquadri dei singoli segmenti. `vicini` restituisce le posizioni in ordine crescente. */
export function indice(linee, lato = 100) {
  const celle = new Map();
  const giri = (x0, y0, x1, y1, f) => {
    for (let i = Math.floor(x0 / lato); i <= Math.floor(x1 / lato); i++) {
      for (let j = Math.floor(y0 / lato); j <= Math.floor(y1 / lato); j++) f(`${i},${j}`);
    }
  };
  linee.forEach((l, n) => {
    for (let k = 1; k < l.p.length; k++) {
      const [ax, ay] = l.p[k - 1], [bx, by] = l.p[k];
      giri(Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by), (c) => {
        const voci = celle.get(c);
        if (!voci) celle.set(c, [n]);
        else if (voci[voci.length - 1] !== n) voci.push(n);
      });
    }
  });
  const candidati = (x0, y0, x1, y1) => {
    const out = new Set();
    giri(x0, y0, x1, y1, (c) => celle.get(c)?.forEach((n) => out.add(n)));
    return [...out].sort((a, b) => a - b);
  };
  return {
    candidati,
    vicini: ([x, y], r) => candidati(x - r, y - r, x + r, y + r).filter((n) => distanza(linee[n], [x, y]) <= r),
  };
}

/* round() di Python: sulle metà va al numero pari. */
export function arrotonda(x) {
  const r = Math.round(x);
  return r - x === 0.5 && r % 2 !== 0 ? r - 1 : r;
}
