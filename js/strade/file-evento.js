/* L'evento come file, per conservarlo o passarlo ad altri. Il file arriva da fuori: si controlla tutto
   ciò che la pagina poi usa. */
import { controllaParti } from './tratto.js';

const FORMATO = 'evento-traffico/1';
const MASSIMO = 2_000_000;
const TIPI = ['chiusura_transito', 'restringimento', 'divieto_sosta_rimozione'];
const SENSI = ['entrambi', 'ab', 'ba'];

export const testoFile = (evento) => JSON.stringify({ formato: FORMATO, evento }, null, 1);

// limiti larghi per un evento vero; senza, un file può bloccare la pagina (gli orari si ricontano a ogni ridisegno)
const GIORNI_PERIODO = 1100;
const GIORNI_TOTALI = 20000;
const INTERVENTI = 500;
const PERIODI = 50;
const PUNTI_LINEA = 200;  // come in js/disegni-dati.js
const MOTIVO_MASSIMO = 120;  // come in js/motivo.js

const TESTO_CAMBIO = 300;
const oggetto = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const numeroONullo = (v) => v === null || Number.isFinite(v);

/* Millisecondi di una data («AAAA-MM-GG») o di un istante («AAAA-MM-GGThh:mm»); NaN se non esiste (30 febbraio). */
function quando(testo, conOra) {
  const forma = conOra ? /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/ : /^\d{4}-\d{2}-\d{2}$/;
  if (typeof testo !== 'string' || !forma.test(testo)) return NaN;
  const t = Date.parse(`${testo}${conOra ? '' : 'T00:00'}Z`);
  return Number.isFinite(t) && new Date(t).toISOString().startsWith(testo) ? t : NaN;
}
const data = (v) => Number.isFinite(quando(v, false));
const ora = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/* Giorni coperti dal periodo, o NaN se non è valido. */
function giorniDi(p) {
  if (!oggetto(p)) return NaN;
  let giorni;
  if (p.tipo === 'continuo') {
    const [inizio, fine] = [quando(p.inizio, true), quando(p.fine, true)];
    giorni = fine > inizio ? (fine - inizio) / 864e5 : NaN;
  } else {
    const [dal, al] = [quando(p.dal, false), quando(p.al, false)];
    const quali = Array.isArray(p.giorni) && p.giorni.length <= 7 && p.giorni.every((g) => Number.isInteger(g) && g >= 0 && g <= 6);
    giorni = typeof p.tipo === 'string' && quali && ora(p.dalle) && ora(p.alle) && al >= dal ? (al - dal) / 864e5 + 1 : NaN;
  }
  return giorni <= GIORNI_PERIODO ? giorni : NaN;
}

/* La forma che js/posti.js si aspetta. */
const coppie = (v, buona) => Array.isArray(v) && v.every((x) => Array.isArray(x) && x.length === 2 && buona(x));
const postiBuoni = (posti) => Array.isArray(posti) && posti.every((r) => oggetto(r) && typeof r.a === 'string'
  && numeroONullo(r.t) && numeroONullo(r.b) && coppie(r.r, ([riga, n]) => typeof riga === 'string' && Number.isFinite(n))
  && (r.p === undefined || coppie(r.p, (x) => x.every(Number.isFinite))));

function intervento(iv, n, esiste) {
  const no = (che) => { throw new Error(`intervento ${n}: ${che}`); };
  if (!oggetto(iv)) no('non leggibile');
  if (!TIPI.includes(iv.tipo)) no('tipo sconosciuto');
  if (!SENSI.includes(iv.senso)) no('senso sconosciuto');
  if (typeof iv.via !== 'string' || !Number.isFinite(iv.lunghezza_m)) no('via o lunghezza mancanti');
  if (!Array.isArray(iv.tratto) || !iv.tratto.length) no('tratto mancante');
  try { controllaParti(iv.tratto); } catch (e) { no(e.message); }
  if (!iv.tratto.every((v) => typeof v.arco_id === 'string' && (v.verso === 1 || v.verso === -1))) no('tratto non leggibile');
  if (!iv.tratto.every((v) => esiste(v.arco_id))) no('usa una strada che non è in mappa (file fatto con un’altra versione della rete?)');
  if (!periodiBuoni(iv.periodi)) no('periodo non valido');
  const { motivo: scritto, ...resto } = iv;
  const out = { ...resto, ...motivo(scritto), id: typeof iv.id === 'string' ? iv.id : `f${n}` };
  // posti malformati si scartano: la pagina li dirà «non calcolati»
  if ('posti' in out && !postiBuoni(out.posti)) delete out.posti;
  if ('avvisi' in out && !Array.isArray(out.avvisi)) delete out.avvisi;
  return out;
}

const inTerra = (lon, lat) => Number.isFinite(lon) && Math.abs(lon) <= 180 && Number.isFinite(lat) && Math.abs(lat) <= 90;
const periodiBuoni = (periodi) => Array.isArray(periodi) && periodi.length <= PERIODI && periodi.every((p) => giorniDi(p) >= 0);

/* {motivo} se il file ne ha uno leggibile, altrimenti niente. */
const motivo = (v) => (typeof v === 'string' && v.trim() ? { motivo: v.trim().slice(0, MOTIVO_MASSIMO) } : {});

/* Le strade confermate sotto un disegno. Ogni arco può avere la sua parte, anche in mezzo al pezzo. */
function aggancio(g, no, esiste) {
  const strade = () => no('strade non leggibili');
  if (!oggetto(g) || !Array.isArray(g.voci) || g.voci.length > INTERVENTI) strade();
  const voci = g.voci.map((v) => {
    if (!oggetto(v) || typeof v.via !== 'string' || !Number.isFinite(v.lunghezza_m) || !Array.isArray(v.archi) || !v.archi.length) strade();
    if (!v.archi.every((a) => oggetto(a) && typeof a.arco_id === 'string' && (a.verso === 1 || a.verso === -1))) strade();
    try { v.archi.forEach((a) => controllaParti([a])); } catch (e) { no(e.message); }
    if (!v.archi.every((a) => esiste(a.arco_id))) no('usa una strada che non è in mappa (file fatto con un’altra versione della rete?)');
    return { via: v.via, lunghezza_m: v.lunghezza_m, archi: v.archi, ...(postiBuoni(v.posti) ? { posti: v.posti } : {}) };
  });
  return { scoperto_m: Number.isFinite(g.scoperto_m) ? g.scoperto_m : 0, voci };
}

/* Un tratto disegnato a mano: si tengono i soli campi che la pagina usa. */
function disegno(d, n, esiste) {
  const no = (che) => { throw new Error(`disegno ${n}: ${che}`); };
  if (!oggetto(d)) no('non leggibile');
  if (!TIPI.includes(d.tipo)) no('tipo sconosciuto');
  if (typeof d.nome !== 'string' || !d.nome.trim()) no('nome mancante');
  if (!Array.isArray(d.linea) || d.linea.length < 2 || d.linea.length > PUNTI_LINEA
    || !d.linea.every((p) => Array.isArray(p) && p.length === 2 && inTerra(...p))) no('linea non valida');
  if (!periodiBuoni(d.periodi)) no('periodo non valido');
  const numeri = Object.fromEntries(['capacita_residua', 'velocita'].filter((k) => Number.isFinite(d[k])).map((k) => [k, d[k]]));
  return { id: typeof d.id === 'string' ? d.id : `fd${n}`, tipo: d.tipo, nome: d.nome, linea: d.linea, periodi: d.periodi,
    ...motivo(d.motivo), ...numeri, ...(d.aggancio === undefined ? {} : { aggancio: aggancio(d.aggancio, no, esiste) }) };
}

/* `esiste(arco_id)` dice se la strada è nella rete caricata. */
export function leggiFile(testo, esiste) {
  if (testo.length > MASSIMO) throw new Error('il file è troppo grande');
  let f;
  try { f = JSON.parse(testo); } catch { f = null; }
  if (!oggetto(f) || f.formato !== FORMATO || !oggetto(f.evento)) throw new Error('non è un file di evento di questa app');
  const e = f.evento;
  if (typeof e.nome !== 'string') throw new Error('nel file manca il nome dell’evento');
  if (!Array.isArray(e.interventi)) throw new Error('nel file mancano gli interventi');
  const festivi = e.festivi ?? [], punti = e.punti ?? [];
  if (!Array.isArray(festivi) || !festivi.every(data)) throw new Error('le date festive nel file non sono valide');
  if (!Array.isArray(punti) || !punti.every((p) => oggetto(p) && inTerra(p.lon, p.lat))) {
    throw new Error('un segnaposto nel file non è valido');
  }
  // sagoma e logo dei punti: si scartano se malformati; il logo solo fra le immagini del sito, mai da un altro indirizzo
  const puliti = punti.map(({ area, logo, ...p }) => ({ ...p,
    ...(Array.isArray(area) && area.length >= 3 && area.length <= PUNTI_LINEA
      && area.every((c) => Array.isArray(c) && c.length === 2 && inTerra(...c)) ? { area } : {}),
    ...(typeof logo === 'string' && /^img\/[\w-]+\.(png|jpg)$/.test(logo) ? { logo } : {}) }));
  if (e.interventi.length > INTERVENTI) throw new Error('il file ha troppi interventi');
  const interventi = e.interventi.map((iv, k) => intervento(iv, k + 1, esiste));
  const grezzi = e.disegni ?? [];
  if (!Array.isArray(grezzi)) throw new Error('nel file l’elenco dei disegni non è leggibile');
  if (grezzi.length > INTERVENTI) throw new Error('il file ha troppi disegni');
  const disegni = grezzi.map((d, k) => disegno(d, k + 1, esiste));
  // cambi temporanei di circolazione: si tengono i soli che la mappa sa mostrare
  const cambi = e.circolazione ?? [];
  if (!Array.isArray(cambi) || cambi.length > INTERVENTI) throw new Error('i cambi di circolazione nel file non sono validi');
  const posizione = (p) => Array.isArray(p) && p.length === 2 && inTerra(...p);
  // si tengono i soli campi e le voci che la mappa sa mostrare
  const circolazione = cambi.filter((c) => oggetto(c)
    && ['senso_invertito', 'svolta_sx', 'svolta_dx'].includes(c.tipo) && typeof c.testo === 'string' && periodiBuoni(c.periodi)
    && (Array.isArray(c.linea) ? c.linea.length >= 2 && c.linea.length <= PUNTI_LINEA && c.linea.every(posizione) : posizione(c.punto)))
    .map((c, k) => ({ id: typeof c.id === 'string' ? c.id : `fv${k + 1}`, tipo: c.tipo, testo: c.testo.slice(0, TESTO_CAMBIO),
      periodi: c.periodi, ...(Array.isArray(c.linea) ? { linea: c.linea } : { punto: c.punto }) }));
  const visti = new Set();
  [...interventi, ...disegni].forEach((iv, k) => {
    while (visti.has(iv.id)) iv.id = `${iv.id}-${k + 1}`;
    visti.add(iv.id);
  });
  const giorni = [...interventi, ...disegni, ...circolazione].flatMap((iv) => iv.periodi).reduce((s, p) => s + giorniDi(p), 0);
  if (giorni > GIORNI_TOTALI) throw new Error('i periodi del file coprono troppi giorni in tutto');
  return { id: null, nome: e.nome, causa: typeof e.causa === 'string' ? e.causa : '', festivi, punti: puliti,
    interventi, disegni, ...(circolazione.length ? { circolazione } : {}), in_sospeso: [], note_ordinanza: [] };
}

/* Un file di data/eventi/ può portare il solo evento (senza traffico calcolato): si completa con parti vuote. */
export function completaRisultato(dati, id) {
  if (!oggetto(dati?.evento) || !Array.isArray(dati.evento.interventi)) throw new Error('evento non leggibile');
  return { fette: [], combinazioni: {}, insieme: null, peggiore: null, totali: {}, errori: [], prova_sosta: null,
    ...dati, evento: { causa: '', festivi: [], punti: [], disegni: [], ...dati.evento, id } };
}
