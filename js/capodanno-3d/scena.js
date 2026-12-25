// Animazione 3D di Capodanno per il web: stessa regia del video, disegnata in tempo reale.
// Deriva da dati/video/regia.js (locale): cambiando percorsi di camera o strati, cambiare anche lì.
import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import * as L from './vendor/3d-tiles-renderer.module.min.js';
import { TOKEN_ION, ASSET_GOOGLE } from './config.js';

let V = innerHeight > innerWidth; // schermo verticale
const F = true; // camera ferma sulle mappe e scritte grandi
export const TELEFONO = matchMedia('(pointer: coarse)').matches;
let W = V ? 1080 : 1920, H = V ? 1920 : 1080, MARGINE = 0; // MARGINE: spazio coperto dai comandi in basso
let DESTRA = 0;
const FPS = 30, G = Math.PI / 180;
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const json = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); };
const [tempi, dati, rete] = await Promise.all([
  json('js/capodanno-3d/tempi.json'),
  json('data/eventi/l-anno-che-verr-rai-capodanno-2027-o-d-2-b8b5bd.json'),
  json('js/capodanno-3d/archi.json'),
]);
const ev = dati.evento;

// ---------- coordinate: scena locale ENU sulla piazza (x est, y alto, z sud) ----------
const ELL = L.WGS84_ELLIPSOID;
const CENTRO = [13.35585, 38.12485];
const ecef = (lon, lat, h) => ELL.getCartographicToPosition(lat * G, lon * G, h, new THREE.Vector3());
const base = (lon, lat) => {
  const f = lat * G, l = lon * G;
  return {
    est: new THREE.Vector3(-Math.sin(l), Math.cos(l), 0),
    nord: new THREE.Vector3(-Math.sin(f) * Math.cos(l), -Math.sin(f) * Math.sin(l), Math.cos(f)),
    su: new THREE.Vector3(Math.cos(f) * Math.cos(l), Math.cos(f) * Math.sin(l), Math.sin(f)),
  };
};
const B = base(...CENTRO), O = ecef(...CENTRO, 0);
const versoLocale = new THREE.Matrix4().set(
  B.est.x, B.est.y, B.est.z, -B.est.dot(O),
  B.su.x, B.su.y, B.su.z, -B.su.dot(O),
  -B.nord.x, -B.nord.y, -B.nord.z, B.nord.dot(O),
  0, 0, 0, 1);
const locale = (lon, lat, h) => ecef(lon, lat, h).applyMatrix4(versoLocale);
const COSL = Math.cos(CENTRO[1] * G);
const piano = ([lon, lat]) => [(lon - CENTRO[0]) * 111320 * COSL, -(lat - CENTRO[1]) * 110990]; // [x, z] metri

// ---------- render ----------
const gl = new THREE.WebGLRenderer({ canvas: document.getElementById('terra'), antialias: !TELEFONO, logarithmicDepthBuffer: true });
const SCALA = TELEFONO ? 0.6 : 1; // il telefono disegna meno pixel
gl.setPixelRatio(SCALA);
gl.setSize(W, H, false);
gl.autoClear = false;
const camera = new THREE.PerspectiveCamera(V ? 60 : 42, W / H, 1, 1e8);
const scena = new THREE.Scene();
const cielo = new THREE.Scene();
const R = 6371000;
const centroTerra = new THREE.Vector3().applyMatrix4(versoLocale);

{ // stelle
  const n = 6000, p = new Float32Array(n * 3), c = new Float32Array(n * 3);
  let s = 7;
  const caso = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) {
    const v = new THREE.Vector3(caso() * 2 - 1, caso() * 2 - 1, caso() * 2 - 1).normalize().multiplyScalar(5e7);
    p.set([v.x, v.y, v.z], i * 3);
    const l = 0.25 + 0.75 * caso() ** 3;
    c.set([l, l, l * 1.08], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  cielo.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, transparent: true })));
}
const stelle = cielo.children[0];

// alone atmosferico: per ogni pixel, quanto il raggio passa vicino alla superficie
const alone = new THREE.Mesh(new THREE.SphereGeometry(R * 1.07, 160, 80), new THREE.ShaderMaterial({
  side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  uniforms: { uC: { value: centroTerra }, uF: { value: 0 } },
  vertexShader: `varying vec3 vP;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main(){ vec4 w = modelMatrix*vec4(position,1.0); vP = w.xyz; gl_Position = projectionMatrix*viewMatrix*w;
    #include <logdepthbuf_vertex>
    }`,
  fragmentShader: `varying vec3 vP; uniform vec3 uC; uniform float uF;
    #include <common>
    #include <logdepthbuf_pars_fragment>
    void main(){
    #include <logdepthbuf_fragment>
      vec3 d = normalize(vP - cameraPosition); vec3 oc = uC - cameraPosition;
      float h = length(oc - d*dot(oc,d)) - 6371000.0;
      float a = h > 0.0 ? exp(-h/90000.0) : 0.35*exp(h/250000.0);
      gl_FragColor = vec4(vec3(0.28,0.58,1.0)*a*uF, 1.0); }`,
}));
alone.position.copy(centroTerra);
alone.renderOrder = 10;
scena.add(alone);
scena.fog = new THREE.Fog(0xbcd3ea, 1e9, 2e9);

// ---------- mappa dipinta sulla città ----------
const LATO = 2800, PX = TELEFONO ? 2048 : 4096, BX = -LATO / 2 - 100, BZ = -LATO / 2 - 200;
const tela = Object.assign(document.createElement('canvas'), { width: PX, height: PX });
const tx = tela.getContext('2d');
const texMappa = new THREE.CanvasTexture(tela);
texMappa.flipY = false;
texMappa.anisotropy = 8;
texMappa.colorSpace = THREE.SRGBColorSpace;
const uni = {
  uMappa: { value: texMappa }, uBox: { value: new THREE.Vector3(BX, BZ, LATO) }, uTetto: { value: 200 },
};
const dipingibile = (m) => {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uni);
    s.vertexShader = 'varying vec3 vLoc;\n' + s.vertexShader.replace('#include <project_vertex>',
      'vLoc = (modelMatrix*vec4(transformed,1.0)).xyz;\n#include <project_vertex>');
    s.fragmentShader = 'varying vec3 vLoc; uniform sampler2D uMappa; uniform vec3 uBox; uniform float uTetto;\n' +
      s.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        vec2 uvm = (vLoc.xz - uBox.xy)/uBox.z;
        if (uvm.x>0.0 && uvm.y>0.0 && uvm.x<1.0 && uvm.y<1.0 && vLoc.y < uTetto) {
          vec3 nn = normalize(cross(dFdx(vLoc), dFdy(vLoc)));
          vec4 c = texture2D(uMappa, uvm);
          diffuseColor.rgb = mix(diffuseColor.rgb, c.rgb, c.a * smoothstep(0.12, 0.45, abs(nn.y)));
        }`);
  };
  m.customProgramCacheKey = () => 'mappa';
  m.needsUpdate = true;
};

// ---------- tile ----------
const tiles = new L.TilesRenderer();
tiles.registerPlugin(new L.CesiumIonAuthPlugin({ apiToken: TOKEN_ION, assetId: ASSET_GOOGLE, autoRefreshToken: true }));
const draco = new L.DRACOLoader();
draco.setDecoderPath('js/capodanno-3d/vendor/draco/');
const gltf = new L.GLTFLoader(tiles.manager);
gltf.setDRACOLoader(draco);
tiles.manager.addHandler(/\.(gltf|glb)$/g, gltf);
tiles.errorTarget = TELEFONO ? 22 : 10;
tiles.lruCache.minSize = TELEFONO ? 500 : 1500;
tiles.lruCache.maxSize = TELEFONO ? 900 : 3000;
tiles.lruCache.minBytesSize = TELEFONO ? 2e8 : 5e8;
tiles.lruCache.maxBytesSize = TELEFONO ? 3e8 : 7e8;
tiles.addEventListener('load-model', ({ scene }) => scene.traverse((o) => {
  if (!o.material) return;
  o.material.map && (o.material.map.anisotropy = 8);
  dipingibile(o.material);
}));
export const errori = [];
tiles.addEventListener('load-error', (e) => errori.push(e.error?.message || String(e.url)));
tiles.setCamera(camera);
tiles.setResolution(camera, W * SCALA, H * SCALA);
tiles.group.matrixAutoUpdate = false;
tiles.group.matrix.copy(versoLocale);
tiles.group.updateMatrixWorld(true);
scena.add(tiles.group);

// ---------- geometrie dell'ordinanza ----------
const archi = new Map(rete.features.map((f) => [f.properties.a, f.geometry.coordinates]));
const perId = new Map(ev.interventi.map((i) => [i.id, i.tratto.map((t) => archi.get(t.arco_id)).filter(Boolean)]));
for (const d of ev.disegni) perId.set(d.id, [d.linea]);
const serie = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => 'c' + (a + k));
const linee = (ids) => ids.flatMap((i) => perId.get(i) || []);

const chiusi = ev.interventi.filter((i) => i.tipo === 'chiusura_transito').map((i) => i.id);
const inVia = (nomi) => chiusi.filter((id) => nomi.includes(ev.interventi.find((i) => i.id === id).via));
const liberta = inVia(['Via della Libertà']);
const gruppo2 = inVia(['Piazza Castelnuovo', 'Via Giosuè Carducci', 'Via Filippo Turati', 'Via Dante', 'Via Paolo Paternostro']);
const gruppo3 = chiusi.filter((i) => !liberta.includes(i) && !gruppo2.includes(i));
const divieti2388 = ev.interventi.filter((i) => i.tipo !== 'chiusura_transito' && /^c\d/.test(i.id) && !['c70', 'c71', 'c72'].includes(i.id)).map((i) => i.id)
  .concat(ev.disegni.filter((d) => d.id.startsWith('d2388')).map((d) => d.id));

const ROSSO = '#ff1f2d', ARANCIO = '#ffa000', VIOLA = '#8b3dff', VERDE = '#00e66b', AZZURRO = '#00c8ff', GIALLO = '#ffe000';
// strati: quale scena/frase li accende; colore, spessore in metri
const STRATI = [
  { s: 'o2255', ids: ['p1', 'o2', 'l2', 'imxa74pojw9c3'], colore: AZZURRO, m: 9 },
  { s: 'o2363', ids: ['s1'], colore: GIALLO, m: 11 },
  { s: 'sosta', ids: divieti2388, colore: ARANCIO, m: 15, sotto: true },
  { s: 'chiusure', k: 1, ids: liberta, colore: ROSSO, m: 12 },
  { s: 'chiusure', k: 2, ids: gruppo2, colore: ROSSO, m: 9 },
  { s: 'chiusure', k: 3, ids: gruppo3, colore: ROSSO, m: 9 },
  { s: 'o2467', ids: ['c71', 'c72'], colore: GIALLO, m: 14 },
  { s: 'o2475', ids: ['c70'], colore: GIALLO, m: 14 },
];
const ORDINE = Object.keys(tempi);
const inizio = {};
let somma = 0;
for (const n of ORDINE) { inizio[n] = somma; somma += tempi[n].n / FPS; }
const TOT = somma, NFOTO = Math.round(TOT * FPS);
const quando = (s, k = 0) => inizio[s] + (tempi[s].frasi[k]?.t0 ?? 0);
const dolce = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

const traccia = (coord, frazione) => { // linea disegnata fino a una frazione della sua lunghezza
  const p = coord.map((c) => { const [x, z] = piano(c); return [(x - BX) / LATO * PX, (z - BZ) / LATO * PX]; });
  let tot = 0;
  for (let i = 1; i < p.length; i++) tot += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  let resta = tot * frazione;
  tx.beginPath();
  tx.moveTo(...p[0]);
  for (let i = 1; i < p.length && resta > 0; i++) {
    const d = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]), f = Math.min(1, resta / d);
    tx.lineTo(p[i - 1][0] + (p[i][0] - p[i - 1][0]) * f, p[i - 1][1] + (p[i][1] - p[i - 1][1]) * f);
    resta -= d;
  }
  tx.stroke();
};
const scalaPx = PX / LATO;
const finestra = (t, s0, s1) => dolce((t - s0) / 0.6) * (1 - dolce((t - s1) / 0.6));
let firma = '';
function dipingi(t) {
  const stati = STRATI.map((s) => {
    const t0 = quando(s.s, s.k || 0);
    // l'evidenza di Rai/taxi finisce quando iniziano le chiusure
    const fine = s.s === 'o2255' || s.s === 'o2363' ? quando('chiusure') - 0.4 : inizio.ingressi - 0.3;
    return { s, f: dolce((t - t0) / 2.2), a: finestra(t, t0, fine) };
  });
  const sensi = finestra(t, quando('sensi'), quando('o2467'));
  const alcol = finestra(t, quando('alcol'), inizio.ingressi - 0.3);
  const coda = dolce((t - inizio.finale) / 1);
  // negli ingressi le chiusure restano sotto, smorzate
  const resta = finestra(t, inizio.ingressi, 1e9) * (1 - coda);
  const nuova = JSON.stringify([stati.map((x) => [x.f.toFixed(3), x.a.toFixed(2)]), sensi.toFixed(2), alcol.toFixed(2), resta.toFixed(2)]);
  if (nuova === firma) return;
  firma = nuova;
  tx.clearRect(0, 0, PX, PX);
  tx.lineCap = tx.lineJoin = 'round';
  const dietro = 1 - 0.55 * alcol;
  const passa = (ids, colore, m, a, f, tratteggio) => {
    tx.globalAlpha = a;
    tx.strokeStyle = colore;
    tx.lineWidth = m * scalaPx;
    tx.setLineDash(tratteggio || []);
    for (const l of linee(ids)) traccia(l, f);
  };
  for (const { s, f, a } of [...stati].sort((x, y) => (y.s.sotto ? 1 : 0) - (x.s.sotto ? 1 : 0))) {
    if (a > 0) passa(s.ids, s.colore, s.m, 0.86 * a * dietro, f);
  }
  if (resta > 0) passa(chiusi, ROSSO, 9, 0.55 * resta, 1);
  if (alcol > 0) passa([], VERDE, 8, alcol, 1), ev.alcol.linee.forEach((l) => traccia(l, 1));
  if (sensi > 0) {
    for (const c of ev.circolazione.filter((c) => c.linea)) {
      tx.globalAlpha = sensi; tx.strokeStyle = VIOLA; tx.lineWidth = 10 * scalaPx; tx.setLineDash([]);
      traccia(c.linea, 1);
      // frecce bianche nel nuovo verso, che scorrono
      const p = c.linea.map(piano);
      let d0 = (t * 25) % 30;
      for (let i = 1; i < p.length; i++) {
        const dx = p[i][0] - p[i - 1][0], dz = p[i][1] - p[i - 1][1], d = Math.hypot(dx, dz);
        for (; d0 < d; d0 += 30) {
          const x = (p[i - 1][0] + dx * d0 / d - BX) * scalaPx, z = (p[i - 1][1] + dz * d0 / d - BZ) * scalaPx;
          const a = Math.atan2(dz, dx), r = 4.5 * scalaPx;
          tx.strokeStyle = '#fff'; tx.lineWidth = 2.2 * scalaPx;
          tx.beginPath();
          tx.moveTo(x + r * Math.cos(a + 2.4), z + r * Math.sin(a + 2.4));
          tx.lineTo(x + r * Math.cos(a), z + r * Math.sin(a));
          tx.lineTo(x + r * Math.cos(a - 2.4), z + r * Math.sin(a - 2.4));
          tx.stroke();
        }
        d0 -= d;
      }
    }
  }
  tx.globalAlpha = 1;
  texMappa.needsUpdate = true;
}

// ---------- palco e area tecnica ----------
const punto = (id) => ev.punti.find((p) => p.id === id);
const palco = new THREE.Group();
const terra = 59.9; // quota del suolo in piazza, misurata sui tile
uni.uTetto.value = terra + 28;
const luci = [];
function costruisciPalco() {
  const logo = new THREE.TextureLoader().load('img/palco-anno-che-verra.jpg');
  logo.colorSpace = THREE.SRGBColorSpace;
  logo.anisotropy = 8;
  const scuro = new THREE.MeshBasicMaterial({ color: 0x141c33 }), acciaio = new THREE.MeshBasicMaterial({ color: 0xc8cfdb });
  const area = punto('palco-settimo').area.map(piano);
  const forma = (pts, da, h, colore) => {
    const s = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false }), new THREE.MeshBasicMaterial({ color: colore }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = da;
    palco.add(m);
    return m;
  };
  forma(area, terra - 0.5, 2.6, 0x23345f);
  // il fondale sta sul lato del Politeama (nord-est) e guarda la piazza
  const a = piano([13.355885, 38.12503]), b = piano([13.356085, 38.124705]);
  const dx = b[0] - a[0], dz = b[1] - a[1], lung = Math.hypot(dx, dz);
  const fondale = new THREE.Group();
  fondale.position.set((a[0] + b[0]) / 2, terra, (a[1] + b[1]) / 2);
  fondale.rotation.y = Math.atan2(-dz, dx);
  const blocco = (w, h, d, x, y, z, m) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, y, z); fondale.add(q); return q; };
  // fronte verso la piazza (lato +z o -z del gruppo, scelto guardando il centro della sagoma)
  const c = area.reduce((s, p) => [s[0] + p[0] / area.length, s[1] + p[1] / area.length], [0, 0]);
  const verso = Math.sign((c[0] - fondale.position.x) * Math.sin(fondale.rotation.y) + (c[1] - fondale.position.z) * Math.cos(fondale.rotation.y)) || 1;
  blocco(lung, 14, 1.2, 0, 9, 0, scuro);
  const schermo = new THREE.Mesh(new THREE.PlaneGeometry(17, 11.5), new THREE.MeshBasicMaterial({ map: logo, toneMapped: false }));
  schermo.position.set(0, 9.4, verso * 0.75);
  if (verso < 0) schermo.rotation.y = Math.PI;
  fondale.add(schermo);
  for (const s of [-1, 1]) {
    blocco(1.4, 18, 1.4, s * lung / 2, 9, verso * 1, acciaio);
    blocco(1.4, 18, 1.4, s * lung / 2, 9, verso * 14, acciaio);
    blocco(1.0, 1.0, 14, s * lung / 2, 18, verso * 7.5, acciaio);
    blocco((lung - 17) / 2 - 3, 9, 0.3, s * (lung / 4 + 4.8), 9, verso * 0.8, new THREE.MeshBasicMaterial({ color: 0x3550c8 }));
  }
  for (const z of [1, 14]) blocco(lung + 1.4, 1.0, 1.0, 0, 18, verso * z, acciaio);
  for (let i = 0; i < 12; i++) {
    const x = -lung / 2 + 2 + i * (lung - 4) / 11;
    const cono = new THREE.Mesh(new THREE.ConeGeometry(2.2, 14, 20, 1, true), new THREE.MeshBasicMaterial({
      color: [0x66aaff, 0xff5fd2, 0xffd766][i % 3], transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }));
    cono.position.set(x, 10.8, verso * 10);
    fondale.add(cono);
    luci.push(cono);
    blocco(0.8, 0.8, 0.8, x, 17.3, verso * 10, new THREE.MeshBasicMaterial({ color: 0xffffff }));
  }
  palco.add(fondale);
  forma(punto('area-tecnica').area.map(piano), terra - 0.5, 3.2, 0x64748b);
  scena.add(palco);
}

// ---------- camera ----------
// chiave: [scena, frazione, lon, lat, distanza m, direzione°, inclinazione°, quota sul suolo]
const P = [13.35585, 38.12485], POL = [13.35668, 38.12528], CN = [13.35505, 38.12450];
const CHIAVI = [
  ['spazio', 0, -8, 25, 2.0e7, 0, 89.5, 0],
  ['spazio', 0.55, 6, 34, 1.15e7, 0, 89.5, 0],
  ['spazio', 1, 12.6, 38.0, 3.2e6, 0, 89, 0],
  ['discesa', 0.28, 13.36, 38.12, 9.0e4, 0, 75, 0],
  ['discesa', 0.52, ...P, 6500, 20, 55, 10],
  ['discesa', 0.78, ...P, 800, 45, 34, 12],
  ['discesa', 1, ...P, 430, 62, 27, 12],
  // giro completo sulla piazza
  ['giro', 0.2, ...P, 390, 110, 27, 12],
  ['giro', 0.4, ...P, 390, 200, 29, 12],
  ['giro', 0.6, ...P, 390, 292, 29, 12],
  ['giro', 0.8, ...P, 370, 382, 27, 12],
  ['giro', 1, ...POL, 215, 422, 19, 14],
  ['castelnuovo', 0.5, ...CN, 270, 500, 30, 6],
  ['castelnuovo', 1, ...CN, 250, 585, 32, 6],
  ['palco', 0.45, 13.35583, 38.12482, 165, 728, 23, 8],
  ['palco', 1, 13.35583, 38.12482, 150, 765, 25, 8],
  ['premessa', 1, 13.3550, 38.1253, 1150, 755, 52, 0],
  ['o2255', 0.8, 13.3562, 38.1257, 700, 732, 55, 0],
  ['o2363', 0.8, 13.3575, 38.1256, 520, 700, 50, 0],
  ['chiusure', 0.12, 13.3548, 38.1258, 1900, 720, 68, 0],
  ['chiusure', 0.36, 13.3530, 38.1279, 2250, 735, 62, 0],
  ['chiusure', 0.66, 13.3548, 38.1247, 1150, 755, 56, 0],
  ['chiusure', 1, 13.3555, 38.1250, 1550, 715, 64, 0],
  ['sosta', 0.45, 13.3545, 38.1246, 1350, 695, 62, 0],
  ['sosta', 1, 13.3545, 38.1250, 1500, 680, 60, 0],
  ['sensi', 0.7, 13.3538, 38.1250, 1100, 710, 66, 0],
  ['o2467', 0.3, 13.3569, 38.1269, 720, 745, 55, 0],
  ['o2467', 0.75, 13.3418, 38.1243, 6200, 720, 74, 0],
  ['o2475', 0.8, 13.3540, 38.1245, 750, 690, 55, 0],
  ['alcol', 0.6, 13.3553, 38.1250, 1150, 720, 66, 0],
  ['ingressi', 0.1, 13.3548, 38.1245, 900, 735, 60, 0],
  ['ingressi', 0.5, 13.3541, 38.1240, 640, 755, 52, 0],
  ['ingressi', 0.82, 13.3539, 38.1246, 660, 780, 52, 0],
  ['ingressi', 1, 13.3553, 38.1252, 700, 765, 52, 0],
  ['finale', 1, ...P, 1500, 830, 36, 10],
];
const tempo = CHIAVI.map((k) => inizio[k[0]] + k[1] * (tempi[k[0]].n / FPS - 1 / FPS));
const canali = [2, 3, 4, 5, 6, 7].map((c) => CHIAVI.map((k) => (c === 4 ? Math.log(k[c]) : k[c])));
// Hermite monotona (Fritsch–Carlson): velocità continua, nessuna fermata alle chiavi, nessuna oscillazione
const pendenze = canali.map((v) => {
  const n = v.length, d = v.slice(1).map((y, i) => (y - v[i]) / (tempo[i + 1] - tempo[i]));
  return v.map((_, i) => {
    if (i === 0 || i === n - 1) return 0;
    if (d[i - 1] * d[i] <= 0) return 0;
    const h0 = tempo[i] - tempo[i - 1], h1 = tempo[i + 1] - tempo[i];
    return (3 * (h0 + h1)) / ((2 * h1 + h0) / d[i - 1] + (h1 + 2 * h0) / d[i]);
  });
});
function stato(t) {
  let i = 0;
  while (i < tempo.length - 2 && t > tempo[i + 1]) i++;
  const h = tempo[i + 1] - tempo[i], u = Math.min(1, Math.max(0, (t - tempo[i]) / h)), u2 = u * u, u3 = u2 * u;
  return canali.map((v, c) => (2 * u3 - 3 * u2 + 1) * v[i] + (u3 - 2 * u2 + u) * h * pendenze[c][i]
    + (-2 * u3 + 3 * u2) * v[i + 1] + (u3 - u2) * h * pendenze[c][i + 1]);
}
let quotaCam = 0;
// Versione per telefono: nelle ordinanze la camera sta ferma (nel video compresso le immagini immobili costano
// quasi nulla e restano nitide) e si sposta in 1,2 s da una vista all'altra.
// vista: [lon, lat, distanza m, direzione°, inclinazione°]
const vista = (lon, lat, r, az, incl) => [lon, lat, Math.log(r), az, incl, 0];
const INSIEME = vista(13.3547, 38.1250, 1450, 720, 62), INGRESSO = vista(13.3547, 38.1246, 850, 750, 55);
const FERME = [
  [quando('o2255') - 0.4, vista(13.3562, 38.1257, 700, 732, 55)],
  [inizio.o2363, vista(13.3575, 38.1256, 540, 712, 50)],
  [inizio.chiusure, vista(13.3536, 38.1272, 2200, 735, 62)],
  [quando('chiusure', 2) - 0.3, INSIEME],
  [inizio.o2467, vista(13.3569, 38.1269, 760, 738, 55)],
  [quando('o2467', 1) - 0.3, vista(13.3418, 38.1243, 6200, 720, 74)],
  [inizio.o2475, INSIEME],
  [inizio.ingressi, INGRESSO],
];
function camminata(t) {
  if (!F || t < FERME[0][0] - 0.6) return stato(t);
  let i = FERME.findLastIndex(([t0]) => t >= t0 - 0.6);
  const prima = i === 0 ? stato(FERME[0][0] - 0.6) : FERME[i - 1][1];
  const f = dolce((t - FERME[i][0] + 0.6) / 1.2);
  return FERME[i][1].map((v, c) => prima[c] + (v - prima[c]) * f);
}
function inquadra(t, chiave = camminata(t)) {
  const [lon, lat, lr, az, incl, q] = chiave;
  const r = Math.exp(lr) * (V && lr < Math.log(1e5) ? 1.12 : 1), a = az * G, p = incl * G;
  const b = base(lon, lat);
  const h = b.est.clone().multiplyScalar(Math.sin(a)).addScaledVector(b.nord, Math.cos(a));
  const avanti = h.clone().multiplyScalar(Math.cos(p)).addScaledVector(b.su, -Math.sin(p));
  const su = h.multiplyScalar(Math.sin(p)).addScaledVector(b.su, Math.cos(p));
  const mira = ecef(lon, lat, (r > 2e4 ? 0 : terra + q));
  const occhio = mira.clone().addScaledVector(avanti, -r);
  const lm = mira.applyMatrix4(versoLocale);
  camera.position.copy(occhio.applyMatrix4(versoLocale));
  camera.up.copy(su.transformDirection(versoLocale));
  camera.lookAt(lm);
  quotaCam = camera.position.distanceTo(centroTerra) - R;
  const orizzonte = Math.sqrt(Math.max(0, quotaCam * (quotaCam + 2 * R)));
  camera.near = Math.max(2, Math.min(r, quotaCam) * 0.05);
  camera.far = Math.max(orizzonte * 1.6, r * 3, 30000);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

// ---------- disegno ----------
const tela2d = document.getElementById('sopra');
tela2d.width = W; tela2d.height = H;
const esce = tela2d.getContext('2d');
const misto = (a, b, f) => new THREE.Color(a).lerp(new THREE.Color(b), f);
function disegna3d(t) {
  const aria = 1 - dolce((Math.log10(Math.max(quotaCam, 100)) - 3.9) / 1.3); // 1 dentro l'atmosfera
  const sfondo = misto(0x000005, 0x9fc3ee, aria);
  gl.setClearColor(sfondo, 1);
  gl.clear();
  stelle.material.opacity = 1 - aria;
  stelle.position.copy(camera.position);
  const n = camera.near, f = camera.far;
  camera.near = 1e6; camera.far = 1e8; camera.updateProjectionMatrix();
  gl.render(cielo, camera);
  camera.near = n; camera.far = f; camera.updateProjectionMatrix();
  gl.clearDepth();
  alone.visible = quotaCam > 6e4;
  alone.material.uniforms.uF.value = dolce((quotaCam - 6e4) / 4e5);
  scena.fog.color.copy(sfondo);
  scena.fog.near = aria > 0.01 ? 1500 + quotaCam * 2 : 1e9;
  scena.fog.far = aria > 0.01 ? 16000 + quotaCam * 14 : 2e9;
  palco.visible = quotaCam < 2500;
  luci.forEach((c, i) => { c.rotation.z = 0.45 * Math.sin(t * 1.7 + i * 0.8); c.rotation.x = 0.3 * Math.sin(t * 1.1 + i); });
  gl.render(scena, camera);
}

const FONT = '"Segoe UI", Inter, system-ui, sans-serif';
const riquadro = (x, y, w, h, r, c) => { esce.fillStyle = c; esce.beginPath(); esce.roundRect(x, y, w, h, r); esce.fill(); };
const scrivi = (testo, x, y, px, peso = 600, colore = '#fff', allinea = 'left') => {
  esce.font = `${peso} ${px}px ${FONT}`; esce.fillStyle = colore; esce.textAlign = allinea; esce.textBaseline = 'middle';
  esce.fillText(testo, x, y);
};
const misura = (testo, px, peso = 600) => { esce.font = `${peso} ${px}px ${FONT}`; return esce.measureText(testo).width; };
const aCapo = (testo, px, largo) => {
  const righe = [''];
  for (const p of testo.split(' ')) {
    const prova = righe.at(-1) ? righe.at(-1) + ' ' + p : p;
    if (misura(prova, px) > largo && righe.at(-1)) righe.push(p); else righe[righe.length - 1] = prova;
  }
  if (righe.length === 2) { // due righe equilibrate
    const w = testo.split(' ');
    let meglio = righe, d = Infinity;
    for (let i = 1; i < w.length; i++) {
      const r = [w.slice(0, i).join(' '), w.slice(i).join(' ')];
      const m = Math.max(misura(r[0], px), misura(r[1], px));
      if (m < d) { d = m; meglio = r; }
    }
    return meglio;
  }
  return righe;
};

function aCapoMolte(testo, px, largo) {
  const righe = [''];
  for (const p of testo.split(' ')) {
    const prova = righe.at(-1) ? righe.at(-1) + ' ' + p : p;
    if (misura(prova, px) > largo && righe.at(-1)) righe.push(p); else righe[righe.length - 1] = prova;
  }
  return righe;
}
// k < 1 rimpicciolisce tutta l'etichetta attorno al suo piede (si usa in «Esplora»)
function etichetta(lon, lat, alt, testo, colore, a, numero, k = comandi ? 0.65 : 1) {
  if (a <= 0.01) return;
  const piede = locale(lon, lat, terra), cima = locale(lon, lat, terra + alt);
  const proietta = (v) => { const p = v.clone().project(camera); return p.z > 1 ? null : [(p.x + 1) * W / 2, (1 - p.y) * H / 2]; };
  if (cima.clone().applyMatrix4(camera.matrixWorldInverse).z > 0) return;
  const p0 = proietta(piede), p1 = proietta(cima);
  if (!p0 || !p1) return;
  esce.save();
  esce.translate(...p0); esce.scale(k, k); esce.translate(-p0[0], -p0[1]);
  esce.globalAlpha = a;
  esce.shadowColor = '#000a'; esce.shadowBlur = 14; esce.shadowOffsetY = 4;
  esce.strokeStyle = '#fff'; esce.lineWidth = 3;
  esce.beginPath(); esce.moveTo(...p0); esce.lineTo(p1[0], p1[1]); esce.stroke();
  esce.fillStyle = colore;
  esce.beginPath(); esce.arc(p0[0], p0[1], 7, 0, 7); esce.fill(); esce.stroke();
  const px = F ? 34 : 27, w = (testo ? misura(testo, px, 700) + 32 : 0) + (numero ? 52 : 0);
  // i bordi dello schermo, riportati nelle coordinate rimpicciolite
  const bordo = (v) => p0[0] + (v - p0[0]) / k;
  const x = Math.min(bordo(W - 12) - w, Math.max(bordo(12), p1[0] - w / 2)), y = p1[1] - 50;
  riquadro(x, y, w, 50, 12, colore);
  esce.shadowColor = 'transparent';
  if (numero) {
    esce.fillStyle = '#fff'; esce.beginPath(); esce.arc(x + 26, y + 25, 19, 0, 7); esce.fill();
    scrivi(String(numero), x + 26, y + 26, 24, 800, colore, 'center');
  }
  if (testo) scrivi(testo, x + (numero ? 52 : 0) + 16, y + 26, px, 700);
  esce.restore();
}

const ORD = {
  o2255: ['O.D. 2255 e 2305', 'dal 9 dicembre · sosta riservata Rai', AZZURRO],
  o2363: ['O.D. 2363', 'posti taxi in piazza Sturzo', '#c9a800'],
  chiusure: ['O.D. 2388', '30 dic ore 14 → 1 gen ore 7 · strade chiuse', ROSSO],
  sosta: ['O.D. 2388', '30 dic ore 14 → 1 gen ore 7 · divieto di sosta', '#e07f00'],
  sensi: ['O.D. 2388', 'sensi di marcia invertiti', VIOLA],
  o2467: ['O.D. 2467', 'trasporto disabili e pullman', '#c9a800'],
  o2475: ['O.D. 2475', 'via Carducci: divieto di sosta', '#c9a800'],
  alcol: ['O.S. 210', '31 dic ore 13 → 1 gen ore 7 · alcol e vetro', '#00994a'],
  ingressi: ['INGRESSI', 'solo con biglietto', '#15803d'],
};
const INGRESSI = [['ing-3', 3, 'Sant’Oliva'], ['ing-4', 4, 'Garzilli'], ['ing-5', 5, 'Paternostro'], ['ing-8', 8, 'Dante'], ['ing-9', 9, 'Garzilli'], ['ing-10', 10, 'XX Settembre'], ['ing-14', 14, 'Daita · disabili']];
const logoODS = await new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = 'img/opendatasicilia.png'; });

let ultimiCrediti = 'Google', scritto = '';
function sovrimpressioni(t) {
  const fin = (a, b) => dolce((t - a) / 0.45) * (1 - dolce((t - b) / 0.45));
  const scenaOra = ORDINE.findLast((n) => inizio[n] <= t);
  // luoghi
  etichetta(...POL, 62, 'Teatro Politeama Garibaldi', '#7a3b12', fin(quando('giro') + 0.5, inizio.castelnuovo));
  etichetta(13.35500, 38.12448, 45, 'Piazza Castelnuovo', '#1f2f4d', fin(inizio.castelnuovo + 0.3, inizio.palco));
  etichetta(13.35585, 38.12468, 42, 'Palco Rai · Piazza Ruggero Settimo', '#1d3fbf', fin(quando('palco') + 0.6, inizio.premessa));
  etichetta(13.35522, 38.12456, 26, 'Area tecnica (posizione indicativa)', '#475569', fin(quando('palco', 1), inizio.premessa));
  const via = (s, lon, lat, testo, colore, k = 0, fine) => etichetta(lon, lat, 55, testo, colore, fin(quando(s, k) + 0.4, fine ?? inizio[ORDINE[ORDINE.indexOf(s) + 1]]));
  via('o2255', 13.35725, 38.12535, 'Via Panascia', '#0479a8');
  via('o2255', 13.3556, 38.1269, 'Via Libertà', '#0479a8');
  via('o2363', 13.3577, 38.12585, '10 posti taxi', '#8a7400');
  via('chiusure', 13.3528, 38.1287, 'Via Libertà', '#c4101c', 1, quando('chiusure', 2));
  via('chiusure', 13.3550, 38.1245, 'Piazza Castelnuovo', '#c4101c', 2, quando('chiusure', 3));
  via('chiusure', 13.3589, 38.1243, 'Via Roma', '#c4101c', 3);
  via('o2467', 13.3319, 38.13165, 'Pullman · p.le John Lennon', '#8a7400', 1);
  via('o2467', 13.3305, 38.1162, 'Pullman · parcheggio Nina Siciliana', '#8a7400', 1);
  const mezzo = (id) => { const l = linee([id]).flat(); return l[Math.floor(l.length / 2)]; };
  via('o2467', ...mezzo('c71'), 'Piazza Nascè', '#8a7400', 0, quando('o2467', 1));
  via('o2475', ...mezzo('c70'), 'Via Carducci', '#8a7400');
  // legenda delle strade colorate
  const leg = fin(quando('chiusure'), inizio.alcol - 0.3);
  if (leg > 0) {
    esce.globalAlpha = leg;
    const voci = [[ROSSO, 'chiusa al traffico'], ...(t >= quando('sosta') ? [[ARANCIO, 'divieto di sosta']] : []), ...(t >= quando('sensi') ? [[VIOLA, 'senso invertito']] : [])];
    const lx = V ? 36 : W - 400 - DESTRA, ly = V ? 356 : 44, lr = V ? 54 : 46;
    riquadro(lx, ly, V ? 420 : 352, 24 + voci.length * lr, 14, '#08101ee8');
    voci.forEach(([c, nome], i) => { riquadro(lx + 24, ly + 26 + i * lr, 54, 16, 8, c); scrivi(nome, lx + 96, ly + 35 + i * lr, V ? 36 : 28, 600); });
    esce.globalAlpha = 1;
  }
  INGRESSI.forEach(([id, n, nome], k) => {
    const p = punto(id), t0 = quando('ingressi', k + 1);
    const corrente = scenaOra === 'ingressi' && t >= t0 && t < (k === 6 ? inizio.finale : quando('ingressi', k + 2));
    etichetta(p.lon, p.lat, corrente ? 48 : 24, corrente ? nome : '', id === 'ing-14' ? '#0057b8' : '#15803d', fin(t0, inizio.finale), n);
  });
  // cartiglio dell'ordinanza
  for (const [s, [codice, sotto, colore]] of Object.entries(ORD)) {
    const a = fin(inizio[s], inizio[s] + tempi[s].n / FPS - 0.45);
    if (a <= 0) continue;
    esce.globalAlpha = a;
    if (V) {
      const x0 = 36 - (1 - a) * 60, wc0 = misura(codice, 60, 800) + 56;
      riquadro(x0, 110, wc0, 96, 16, colore);
      scrivi(codice, x0 + 28, 160, 60, 800);
      const righe = aCapo(sotto, 40, W - 140 - DESTRA);
      const ws0 = Math.max(...righe.map((q) => misura(q, 40))) + 56;
      riquadro(x0, 216, ws0, righe.length * 52 + 24, 16, '#08101ee8');
      righe.forEach((q, i) => scrivi(q, x0 + 28, 255 + i * 52, 40, 600));
      esce.globalAlpha = 1;
      continue;
    }
    const x = 48 - (1 - a) * 60, wc = misura(codice, 44, 800) + 48, ws = misura(sotto, 29, 600) + 48;
    riquadro(x, 44, wc + ws, 82, 14, '#08101ee8');
    riquadro(x, 44, wc, 82, 14, colore);
    scrivi(codice, x + 24, 87, 44, 800);
    scrivi(sotto, x + wc + 24, 87, 29, 600);
    esce.globalAlpha = 1;
  }
  // sottotitoli (spariscono prima del cartello finale)
  const n = ORDINE.findLast((x) => inizio[x] <= t), tl = t - inizio[n];
  const f = tempi[n].frasi.findLast((x) => x.t0 - 0.15 <= tl);
  if (f && tl < f.t1 + 0.35 && n !== 'finale') {
    const px = F ? 48 : 40, righe = V ? aCapoMolte(f.testo, px, 940) : aCapo(f.testo, px, Math.min(1550, W - 120));
    const largo = Math.max(...righe.map((r) => misura(r, px))) + 60, passo = F ? 64 : 54, alto = righe.length * passo + 24;
    const y = H - Math.max(V ? 250 : 62, MARGINE + 16) - alto;
    riquadro((W - largo) / 2, y, largo, alto, 16, '#050a14d9');
    righe.forEach((r, i) => scrivi(r, W / 2, y + passo / 2 + 13 + i * passo, px, 600, '#fff', 'center'));
  }
  // cartello finale
  const c = dolce((t - inizio.finale - 1.2) / 0.9);
  if (c > 0) {
    esce.globalAlpha = c;
    esce.fillStyle = '#060d1ccc'; esce.fillRect(0, 0, W, H);
    // il cartello si rimpicciolisce se la finestra è bassa o stretta
    const k = Math.min(1, (H - MARGINE) / (V ? 1680 : 960), V ? 1 : W / 1750);
    esce.save();
    esce.translate(W / 2 * (1 - k), 0);
    esce.scale(k, k);
    if (V) {
      scrivi('Buon anno,', W / 2, 500, 120, 800, '#fff', 'center');
      scrivi('Palermo!', W / 2, 640, 120, 800, '#fff', 'center');
      scrivi('Mappa completa, vie e PDF da stampare', W / 2, 800, 44, 400, '#bfe0ff', 'center');
      scrivi('palermohub.opendatasicilia.it', W / 2, 890, 58, 700, '#ffd23f', 'center');
      scrivi('/traffico.html', W / 2, 962, 58, 700, '#ffd23f', 'center');
      aCapoMolte('Verificate sempre la segnaletica e le ordinanze del Comune di Palermo (aggiornato al 25/12/2026).', 36, 900)
        .forEach((q, i) => scrivi(q, W / 2, 1090 + i * 50, 36, 400, '#fff', 'center'));
      if (logoODS) {
        const lh = 220, lw = lh * logoODS.width / logoODS.height;
        riquadro((W - lw) / 2 - 18, 1288, lw + 36, lh + 24, 18, '#fff');
        esce.drawImage(logoODS, (W - lw) / 2, 1300, lw, lh);
      }
      scrivi('Un progetto di OpenDataSicilia', W / 2, 1600, 38, 600, '#fff', 'center');
    } else {
    scrivi('Buon anno, Palermo!', W / 2, 310, 108, 800, '#fff', 'center');
    scrivi('Mappa completa, vie e PDF da stampare', W / 2, 445, 40, 400, '#bfe0ff', 'center');
    scrivi('palermohub.opendatasicilia.it/traffico.html', W / 2, 515, 46, 700, '#ffd23f', 'center');
    scrivi('Verificate sempre la segnaletica e le ordinanze del Comune di Palermo (aggiornato al 25/12/2026).', W / 2, 610, 30, 400, '#fff', 'center');
    if (logoODS) {
      const lh = 170, lw = lh * logoODS.width / logoODS.height;
      riquadro((W - lw) / 2 - 18, 668, lw + 36, lh + 24, 18, '#fff');
      esce.drawImage(logoODS, (W - lw) / 2, 680, lw, lh);
    }
    scrivi('Un progetto di OpenDataSicilia', W / 2, 910, 30, 600, '#fff', 'center');
    }
    esce.restore();
    esce.globalAlpha = 1;
  }
  crediti();
}

costruisciPalco();
function crediti() {
  // crediti: Google e Cesium ion sempre visibili
  const terzi = tiles.getAttributions().map((a) => a.value).filter((v) => typeof v === 'string' && v && v !== 'Google').join(' · ');
  if (terzi) ultimiCrediti = terzi.replace(/;/g, ' ·');
  const credito = `Immagini: ${ultimiCrediti} · Cesium ion · Strade © OpenStreetMap`;
  if (credito !== scritto) document.getElementById('crediti').textContent = scritto = credito;
}

export const DURATA = TOT;
export const CAPITOLI = [['La festa', 'spazio'], ['Piazza e palco', 'giro'], ['Rai e taxi', 'o2255'], ['Strade chiuse', 'chiusure'],
  ['Sosta e sensi', 'sosta'], ['Disabili e pullman', 'o2467'], ['Carducci e alcol', 'o2475'], ['Ingressi', 'ingressi']]
  .map(([nome, s]) => ({ nome, t: inizio[s] }));
export function disegna(t) {
  t = Math.min(t, TOT - 1 / FPS);
  inquadra(t);
  dipingi(t);
  tiles.update();
  disegna3d(t);
  esce.clearRect(0, 0, W, H);
  sovrimpressioni(t);
}
// tile ancora in arrivo: serve a sapere se conviene aspettare
export const inArrivo = () => (tiles.stats.visible ? tiles.stats.downloading + tiles.stats.parsing : 99);

// ---------- esplorazione libera: la mappa la muove chi guarda ----------
let comandi = null;
function dipingiTutto() {
  firma = '';
  tx.clearRect(0, 0, PX, PX);
  tx.lineCap = tx.lineJoin = 'round';
  tx.setLineDash([]);
  tx.globalAlpha = 0.86;
  const tratto = (colore, metri, linea) => { tx.strokeStyle = colore; tx.lineWidth = metri * scalaPx; traccia(linea, 1); };
  const scelte = (ids) => linee(ids.filter((id) => daAtto(attoDi(id))));
  if (acceso('alcol') && daAtto(ALCOL)) for (const l of ev.alcol.linee) tratto(VERDE, 6, l);
  if (acceso('sosta')) for (const l of scelte(divieti2388)) tratto(ARANCIO, 15, l);
  if (acceso('chiuse')) for (const l of scelte(chiusi)) tratto(ROSSO, 9, l);
  if (acceso('altri')) for (const l of scelte(['c70', 'c71', 'c72'])) tratto(GIALLO, 14, l);
  if (acceso('rai')) for (const l of scelte(RAI_TAXI)) tratto(AZZURRO, 9, l);
  if (acceso('sensi') && daAtto(SENSI)) for (const c of ev.circolazione) if (c.linea) tratto(VIOLA, 10, c.linea);
  tx.globalAlpha = 1;
  texMappa.needsUpdate = true;
}
// t: punto del racconto da cui si parte
export function esplora(t) {
  let chiave = camminata(t);
  // dall'alto (inizio del racconto) si parte dalla vista d'insieme
  if (Math.exp(chiave[2]) > 4000) chiave = INSIEME;
  inquadra(t, chiave);
  camera.up.set(0, 1, 0);
  comandi = new OrbitControls(camera, tela2d);
  comandi.target.copy(locale(chiave[0], chiave[1], terra));
  comandi.screenSpacePanning = false; // si trascina lungo il terreno
  comandi.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
  comandi.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
  comandi.minDistance = 120;
  comandi.maxDistance = 9000;
  comandi.maxPolarAngle = 70 * G; // mai sotto i tetti
  comandi.zoomToCursor = true;
  comandi.update();
  dipingiTutto();
}
// sposta la camera attorno al punto guardato: distanza invariata, nuova inclinazione e direzione
function orienta(polare, azimut) {
  const r = comandi.getDistance();
  camera.position.setFromSphericalCoords(r, Math.max(polare, 1e-4), azimut).add(comandi.target);
  comandi.update();
}
let inclinata = 0; // inclinazione da riprendere tornando in 3D
// vista 2D: dall'alto, nord in su, senza inclinazione né rotazione
export function piatta(si) {
  if (!comandi) return;
  if (si) inclinata = comandi.getPolarAngle();
  comandi.enableRotate = !si;
  comandi.mouseButtons.RIGHT = si ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
  comandi.touches.TWO = si ? THREE.TOUCH.DOLLY_PAN : THREE.TOUCH.DOLLY_ROTATE;
  comandi.maxPolarAngle = si ? 0 : 70 * G;
  orienta(si ? 0 : inclinata > 0.1 ? inclinata : 50 * G, 0);
}
export function nord() { if (comandi) orienta(comandi.getPolarAngle(), 0); }
// pulsanti + e −: avvicina o allontana lungo la linea di vista; i limiti li applica OrbitControls
export function zoom(fattore) {
  if (!comandi) return;
  camera.position.sub(comandi.target).multiplyScalar(fattore).add(comandi.target);
  comandi.update();
}
// torna alla vista d'insieme; in 2D resta dall'alto con il nord in su
export function casa() {
  if (!comandi) return;
  camera.up.set(0, 1, 0);
  inquadra(0, INSIEME);
  camera.up.set(0, 1, 0);
  comandi.target.copy(locale(INSIEME[0], INSIEME[1], terra));
  comandi.update();
  if (!comandi.enableRotate) orienta(0, 0);
}
// di quanto è girata la vista, per l'ago della bussola (radianti, in senso orario)
export const direzione = () => comandi?.getAzimuthalAngle() ?? 0;
export function lascia() {
  comandi?.dispose();
  comandi = null;
  firma = '';
}
export function disegnaLibero() {
  comandi.update();
  const r = comandi.getDistance();
  camera.near = Math.max(2, r * 0.05);
  camera.far = 40000;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
  quotaCam = camera.position.distanceTo(centroTerra) - R;
  tiles.update();
  disegna3d(0);
  esce.clearRect(0, 0, W, H);
  // palco, luoghi e ingressi non vengono da un'ordinanza: con un filtro si nascondono
  if (acceso('luoghi') && daAtto(null)) {
    etichetta(...POL, 40, 'Politeama', '#7a3b12', 1);
    etichetta(13.35585, 38.12468, 30, 'Palco', '#1d3fbf', 1);
    etichetta(13.35522, 38.12456, 14, 'Area tecnica', '#475569', 1);
  }
  if (acceso('ingressi') && daAtto(null)) for (const [id, n] of INGRESSI) {
    const p = punto(id);
    etichetta(p.lon, p.lat, 22, '', id === 'ing-14' ? '#0057b8' : '#15803d', 1, n);
  }
  if (acceso('sensi') && daAtto(SENSI)) for (const v of ev.circolazione) if (v.punto) etichetta(...v.punto, 14, v.tipo === 'svolta_sx' ? '↰' : '↱', VIOLA, 1);
  if (acceso('pullman') && daAtto(PULLMAN)) for (const id of ['pullman-lennon', 'pullman-nina']) etichetta(+punto(id).lon, +punto(id).lat, 30, 'Pullman', '#8a7400', 1);
  crediti();
}

// ---------- cosa c'è sotto il puntatore ----------
const RAI_TAXI = ['p1', 'o2', 'l1', 'l2', 's1', 'imxa74pojw9c3'];
const ordinanza = (id, dove) => dove?.match(/O\.D\. ?\d+/)?.[0] || (id === 's1' ? 'O.D. 2363' : RAI_TAXI.includes(id) ? 'O.D. 2255 e 2305' : id.startsWith('d2388') ? 'O.D. 2388' : id === 'c70' ? 'O.D. 2475' : /^c7/.test(id) ? 'O.D. 2467' : 'O.D. 2388');
const attoDi = (id) => ordinanza(id, ev.interventi.find((i) => i.id === id)?.dove);
const SENSI = 'O.D. 2388', PULLMAN = 'O.D. 2467', ALCOL = 'O.S. 210';
const giorno = (x) => new Date(x).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).replace(/^1 /, '1° ');
const quandoVale = (periodi = []) => periodi.map((q) => `Dal ${giorno(q.inizio)} al ${giorno(q.fine)}`);
const TIPI = { chiusura_transito: ['Strada chiusa al traffico', ROSSO], divieto_sosta_rimozione: ['Divieto di sosta con rimozione', ARANCIO] };
const colore = (id, tipo) => (RAI_TAXI.includes(id) ? AZZURRO : ['c70', 'c71', 'c72'].includes(id) ? GIALLO : TIPI[tipo]?.[1] || ARANCIO);
const VOCI = [
  ...ev.punti.map((p) => ({ punto: [+p.lon, +p.lat], titolo: p.nome, livello: p.tipo.startsWith('ingresso') ? 'ingressi' : p.tipo === 'pullman' ? 'pullman' : 'luoghi', colore: p.tipo.startsWith('ingresso') ? '#2fbf6b' : '#ffd23f', atto: p.tipo === 'pullman' ? PULLMAN : null,
    righe: p.tipo === 'ingresso' ? ['Si entra solo con il biglietto.'] : [] })),
  { punto: POL, livello: 'luoghi', titolo: 'Teatro Politeama Garibaldi', colore: '#d9925a', righe: ['In Piazza Ruggero Settimo, accanto al palco.'] },
  ...ev.circolazione.map((v) => ({ punto: v.punto, linee: v.linea && [v.linea], colore: VIOLA, atto: SENSI,
    titolo: v.linea ? 'Senso di marcia invertito' : 'Obbligo di svolta', righe: [v.testo, ...quandoVale(v.periodi)] })),
  ...ev.interventi.map((i) => ({ linee: linee([i.id]), titolo: i.via, colore: colore(i.id, i.tipo), atto: attoDi(i.id),
    righe: [TIPI[i.tipo]?.[0], ...quandoVale(i.periodi), i.dove?.replace(/ ?\(O\.D\. ?\d+\)/, ''), ordinanza(i.id, i.dove)] })),
  ...ev.disegni.map((d) => ({ linee: [d.linea], titolo: d.nome, colore: colore(d.id, d.tipo), atto: attoDi(d.id),
    righe: [TIPI[d.tipo]?.[0], ...quandoVale(d.periodi), ordinanza(d.id)] })),
  { linee: ev.alcol.linee, titolo: 'Vietati alcol e bottiglie di vetro', colore: VERDE, atto: ALCOL, righe: [ev.alcol.testo] },
];
function sulloSchermo([lon, lat]) {
  const v = locale(lon, lat, terra);
  if (v.clone().applyMatrix4(camera.matrixWorldInverse).z > 0) return null;
  v.project(camera);
  return [(v.x + 1) * W / 2, (1 - v.y) * H / 2];
}
function distanza([x, y], [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay;
  const f = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - f * dx, y - ay - f * dy);
}
// x, y in frazione della finestra; raggio in frazione della larghezza
export function cerca(x, y, raggio) {
  const q = [x * W, y * H], r = raggio * W, trovate = [];
  for (const voce of VOCI) {
    if (!acceso(livelloDi(voce)) || !daAtto(voce.atto)) continue;
    let d = Infinity;
    if (voce.punto) { const p = sulloSchermo(voce.punto); if (p) d = Math.hypot(p[0] - q[0], p[1] - q[1]) / 1.8; }
    for (const l of voce.linee || []) {
      let prima = null;
      for (const c of l) { const p = sulloSchermo(c); if (p && prima) d = Math.min(d, distanza(q, prima, p)); prima = p; }
    }
    if (d <= r) trovate.push([d, voce]);
  }
  // una voce per strada, con dentro tutti i provvedimenti; l'avviso sull'alcol, che copre un'area, va in fondo
  const gruppi = new Map();
  for (const [, v] of trovate.sort((a, b) => (a[1].colore === VERDE) - (b[1].colore === VERDE) || a[0] - b[0])) {
    const g = gruppi.get(v.titolo) || gruppi.set(v.titolo, { titolo: v.titolo, colore: v.colore, blocchi: new Map() }).get(v.titolo);
    g.blocchi.set(v.righe.join(), v.righe.filter(Boolean));
  }
  return [...gruppi.values()].map((g) => ({ ...g, blocchi: [...g.blocchi.values()] }));
}

export function adatta(larghezza, altezza, coperto) {
  V = altezza > larghezza;
  W = V ? 1080 : Math.round(1080 * larghezza / altezza);
  H = V ? Math.round(1080 * altezza / larghezza) : 1080;
  MARGINE = coperto * H / altezza;
  DESTRA = 68 * W / larghezza; // la barra a vetro copre il bordo destro: legenda e cartigli si fermano prima
  gl.setSize(W, H, false);
  tela2d.width = W; tela2d.height = H;
  camera.fov = V ? 60 : 42;
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
  tiles.setResolution(camera, W * SCALA, H * SCALA);
  firma = '';
  if (comandi) dipingiTutto();
}

// ---------- livelli che si possono spegnere ----------
export const LIVELLI = [
  ['chiuse', 'Strade chiuse', ROSSO], ['sosta', 'Divieti di sosta', ARANCIO], ['altri', 'Altri divieti', GIALLO], ['sensi', 'Sensi e svolte', VIOLA],
  ['alcol', 'No alcol e vetro', VERDE], ['rai', 'Sosta Rai e taxi', AZZURRO], ['ingressi', 'Ingressi', '#2fbf6b'], ['luoghi', 'Palco e luoghi', '#d9925a'], ['pullman', 'Pullman', '#c9a800'],
].map(([id, nome, colore]) => ({ id, nome, colore }));
const spenti = new Set();
function acceso(id) { return !spenti.has(id); }
function livelloDi(voce) {
  if (voce.livello) return voce.livello;
  return { [ROSSO]: 'chiuse', [ARANCIO]: 'sosta', [GIALLO]: 'altri', [AZZURRO]: 'rai', [VIOLA]: 'sensi', [VERDE]: 'alcol' }[voce.colore];
}
export const ORDINANZE = [
  [null, 'Tutte'], ['O.D. 2255 e 2305', 'Sosta Rai'], ['O.D. 2363', 'Taxi'], [SENSI, 'Chiusure, divieti, sensi'],
  [PULLMAN, 'Sturzo, Nascè, pullman'], ['O.D. 2475', 'Via Carducci'], [ALCOL, 'Alcol e vetro'],
].map(([id, nome]) => ({ id, nome }));
let scelta = null;
function daAtto(atto) { return !scelta || scelta === atto; }
export function mostraOrdinanza(id) {
  scelta = id;
  if (comandi) dipingiTutto();
}
export function mostraLivello(id, si) {
  if (si) spenti.delete(id); else spenti.add(id);
  if (comandi) dipingiTutto();
}
