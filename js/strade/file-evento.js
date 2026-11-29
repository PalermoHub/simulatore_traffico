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
  if (!Array.isArray(iv.periodi) || iv.periodi.length > PERIODI || !iv.periodi.every((p) => giorniDi(p) >= 0)) no('periodo non valido');
  const out = { ...iv, id: typeof iv.id === 'string' ? iv.id : `f${n}` };
  // posti malformati si scartano: la pagina li dirà «non calcolati»
  if ('posti' in out && !postiBuoni(out.posti)) delete out.posti;
  if ('avvisi' in out && !Array.isArray(out.avvisi)) delete out.avvisi;
  return out;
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
  const inTerra = (p) => oggetto(p) && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180 && Number.isFinite(p.lat) && Math.abs(p.lat) <= 90;
  if (!Array.isArray(punti) || !punti.every(inTerra)) {
    throw new Error('un segnaposto nel file non è valido');
  }
  if (e.interventi.length > INTERVENTI) throw new Error('il file ha troppi interventi');
  const interventi = e.interventi.map((iv, k) => intervento(iv, k + 1, esiste));
  const visti = new Set();
  interventi.forEach((iv, k) => {
    while (visti.has(iv.id)) iv.id = `${iv.id}-${k + 1}`;
    visti.add(iv.id);
  });
  const giorni = interventi.flatMap((iv) => iv.periodi).reduce((s, p) => s + giorniDi(p), 0);
  if (giorni > GIORNI_TOTALI) throw new Error('i periodi del file coprono troppi giorni in tutto');
  return { id: null, nome: e.nome, causa: typeof e.causa === 'string' ? e.causa : '', festivi, punti,
    interventi, in_sospeso: [], note_ordinanza: [] };
}

/* Un file di data/eventi/ può portare il solo evento (senza traffico calcolato): si completa con parti vuote. */
export function completaRisultato(dati, id) {
  if (!oggetto(dati?.evento) || !Array.isArray(dati.evento.interventi)) throw new Error('evento non leggibile');
  return { fette: [], combinazioni: {}, insieme: null, peggiore: null, totali: {}, errori: [], prova_sosta: null,
    ...dati, evento: { causa: '', festivi: [], punti: [], ...dati.evento, id } };
}
