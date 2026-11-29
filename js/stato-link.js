'use strict';
/* Stato condiviso ⇄ testo del parametro `?v=`. Niente DOM né mappa: si prova in Node.
   «v1z.» + deflate-raw in base64url, oppure «v1j.» + JSON se il browser non ha CompressionStream.
   Chi apre un link riceve testo scritto da altri: ogni campo passa solo se è fra quelli ammessi. */
const PAGINA_OSPITE = 'https://palermohub.opendatasicilia.it/traffico.html';
const LIMITE_PAYLOAD = 4000;   // un payload più lungo non viene nemmeno decompresso
const LIMITE_JSON = 20000;
const CHIAVI_FILTRO = ['c', 'q', 'u', 'via', 'k', 'ztl', 'evento', 'causa', 'tipo'];  // DIMENSIONI di cerca.js
const CHIAVI_OVERLAY = ['sensi', 'civici', 'tooltip', 'livezoom', 'cad'];

const corto = (v, max = 120) => typeof v === 'string' && v.length <= max;
const oggetto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const unoDi = (...ammessi) => (v) => (ammessi.includes(v) ? v : undefined);
const conforme = (forma) => (v) => (typeof v === 'string' && forma.test(v) ? v : undefined);
const voci = (v) => {
  if (!Array.isArray(v) || v.length > 12) return undefined;
  const buone = v.filter((x) => typeof x === 'string' && /^[a-z0-9_]{1,40}$/.test(x));
  return buone.length ? buone : undefined;
};
const punto = (lon, lat) => Number.isFinite(lon) && Number.isFinite(lat) && Math.abs(lon) <= 180 && Math.abs(lat) <= 90;

const CAMPI = {
  base: conforme(/^[a-z0-9-]{1,40}$/),
  tema: unoDi('light', 'dark'),
  ov: (v) => {
    if (!oggetto(v)) return undefined;
    const buoni = CHIAVI_OVERLAY.filter((k) => typeof v[k] === 'boolean').map((k) => [k, v[k]]);
    return buoni.length ? Object.fromEntries(buoni) : undefined;
  },
  ev: conforme(/^[a-z0-9_-]{1,80}$/),
  fetta: conforme(/^\d{0,4}$/),
  vista: unoDi('delta', 'base', 'dopo'),
  viaT: voci,
  viaI: voci,
  liv: unoDi('', 'circoscrizione', 'quartiere', 'upl'),
  sx: unoDi('configura', 'basi', 'stampa', 'decifra', 'opzioni', null),
  dx: unoDi('risultati', 'cerca', null),
  elenco: unoDi(true, false),
  filtri: (v) => {
    if (!oggetto(v)) return undefined;
    const buoni = Object.fromEntries(CHIAVI_FILTRO.filter((k) => corto(v[k]) && v[k]).map((k) => [k, v[k]]));
    const c = v.civico;
    if (oggetto(c) && corto(c.n, 20) && corto(c.u) && punto(c.lon, c.lat)) buoni.civico = { n: c.n, lon: c.lon, lat: c.lat, u: c.u };
    return Object.keys(buoni).length ? buoni : undefined;
  },
  q: (v) => (corto(v) && v ? v : undefined),
  scheda: (v) => (oggetto(v) && (Number.isFinite(v.a) || corto(v.a, 60)) && Array.isArray(v.ll) && punto(v.ll[0], v.ll[1])
    ? { a: v.a, ll: [v.ll[0], v.ll[1]] } : undefined),
};

function validaStato(grezzo) {
  if (!oggetto(grezzo)) return {};
  const buono = {};
  Object.entries(CAMPI).forEach(([chiave, leggi]) => {
    if (!Object.prototype.hasOwnProperty.call(grezzo, chiave)) return;
    const valore = leggi(grezzo[chiave]);
    if (valore !== undefined) buono[chiave] = valore;
  });
  return buono;
}

const aBase64Url = (byte) => {
  let s = '';
  byte.forEach((b) => { s += String.fromCharCode(b); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const daBase64Url = (t) => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/* Legge a pezzi e si ferma oltre `massimo`: pochi byte compressi possono gonfiarsi a dismisura. */
async function flusso(byte, trasformazione, massimo = Infinity) {
  const lettore = new Blob([byte]).stream().pipeThrough(trasformazione).getReader();
  const pezzi = [];
  let lunghezza = 0;
  for (;;) {
    const { done, value } = await lettore.read();
    if (done) break;
    lunghezza += value.length;
    if (lunghezza > massimo) { await lettore.cancel(); throw new Error('stato troppo lungo'); }
    pezzi.push(value);
  }
  return new Uint8Array(await new Blob(pezzi).arrayBuffer());
}

async function codificaStato(stato) {
  const byte = new TextEncoder().encode(JSON.stringify(stato));
  if (typeof CompressionStream === 'function') return `v1z.${aBase64Url(await flusso(byte, new CompressionStream('deflate-raw')))}`;
  return `v1j.${aBase64Url(byte)}`;
}

async function decodificaStato(testo) {
  if (typeof testo !== 'string' || testo.length > LIMITE_PAYLOAD) return null;
  const parti = /^v1([zj])\.([A-Za-z0-9_-]+)$/.exec(testo);
  if (!parti) return null;
  try {
    let byte = daBase64Url(parti[2]);
    if (parti[1] === 'z') byte = await flusso(byte, new DecompressionStream('deflate-raw'), LIMITE_JSON);
    if (byte.length > LIMITE_JSON) return null;
    const grezzo = JSON.parse(new TextDecoder().decode(byte));
    return oggetto(grezzo) ? validaStato(grezzo) : null;
  } catch (e) { return null; }
}

const linkCondivisione = (payload, hash) => `${PAGINA_OSPITE}?v=${payload}${hash}`;

if (typeof module !== 'undefined') module.exports = { PAGINA_OSPITE, LIMITE_PAYLOAD, validaStato, codificaStato, decodificaStato, linkCondivisione };
