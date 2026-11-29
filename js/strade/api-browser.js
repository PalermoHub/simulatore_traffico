/* Le richieste di api() quando il server non c'è: stesse forme di risposta di scripts/server.py. */
import { utm } from './geo.js';
import { trova, intervalli, controllaParti, aggancia } from './tratto.js';
import { vicini, pezzi, vociAggancio, testoCivici, presso, grafie } from './vicini.js';
import { postiDiArchi } from './posti.js';

const RAGGI = [0, 100, 200];
const SENZA_NOME = 'strada senza nome';

/* Come creaApiBrowser, ma le strade (qualche MB) si scaricano solo alla prima richiesta che le usa. */
export function creaApiPigra({ caricaDati, archivio }) {
  const senzaStrade = creaApiEventi(archivio);
  let pronta = null;
  return async (percorso, metodo = 'GET', corpo = undefined) => {
    if (!/^(tratto|via|vicini|posti|aggancio)$/.test(percorso)) return senzaStrade(percorso, metodo, corpo);
    pronta ??= caricaDati().then((dati) => creaApiBrowser({ ...dati, archivio })).catch((e) => {
      pronta = null;  // al prossimo tentativo si riscarica
      throw new Error(`dati delle strade non caricati (${e.message}): controlla la connessione e riprova`);
    });
    return (await pronta)(percorso, metodo, corpo);
  };
}

export function creaApiBrowser({ rete, civici, sostaRete, archivio }) {
  const perNome = grafie(rete);
  const idDi = (voci) => voci.map((v) => v.arco_id);

  function conCivici(voce) {
    const ids = idDi(voce.archi), parti = intervalli(voce.archi);
    // su una parte di arco i civici degli archi interi direbbero troppo: il testo lo compone la pagina
    return { ...voce, civici: Object.keys(parti).length ? null : testoCivici(civici, ids, voce.via),
      posti: postiDiArchi(sostaRete, ids, parti) };
  }

  function conPresso(voce) {
    if (typeof voce.via === 'string' && voce.via !== '' && voce.via !== SENZA_NOME) return voce;
    const trovato = presso(civici, idDi(voce.archi), perNome);
    return trovato ? { ...voce, presso: trovato } : voce;
  }

  const richieste = {
    'POST tratto': (d) => {
      const punti = ['a', 'b'].map((k) => (Array.isArray(d?.[k]) ? d[k].slice(0, 2).map(Number) : []));
      if (!punti.every((p) => p.length === 2 && p.every(Number.isFinite))) throw new Error('punti mancanti o non validi');
      const [a, b] = punti.map(([lon, lat]) => utm(lon, lat));
      if ('taglio' in d) {
        if (d.taglio !== true || 'via' in d) throw new Error('taglio non valido');
        return { ...conCivici(trova(rete, a, b, null, true)), civici: null };
      }
      if (!('via' in d)) return conCivici(trova(rete, a, b));
      // una via indicata male non deve ripiegare in silenzio sulla scelta senza via
      if (typeof d.via !== 'string' || !d.via) throw new Error('via mancante o non valida');
      return { ...conCivici(trova(rete, a, b, d.via)), civici: null };
    },
    'POST aggancio': (d) => {
      const linea = d?.linea;
      if (!Array.isArray(linea) || linea.length < 2 || linea.length > 200
        || !linea.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) throw new Error('linea mancante o non valida');
      const { archi, scoperto_m } = aggancia(rete, linea.map(([lon, lat]) => utm(lon, lat)));
      const voci = archi.length ? vociAggancio(rete, archi) : [];
      return { scoperto_m, voci: voci.map((v) => ({ ...v, posti: postiDiArchi(sostaRete, idDi(v.archi), intervalli(v.archi)) })) };
    },
    'POST posti': (d) => {
      const voci = d?.archi;
      if (!Array.isArray(voci) || !voci.length || !voci.every((v) => typeof v?.arco_id === 'string')) {
        throw new Error('tratto mancante o non valido');
      }
      controllaParti(voci);
      return { posti: postiDiArchi(sostaRete, idDi(voci), intervalli(voci)) };
    },
    'POST via': (d) => ({ voci: pezzi(rete, d.archi).map(conCivici) }),
    'POST vicini': (d) => {
      const raggio = d.raggio ?? 0;
      if (!RAGGI.includes(raggio)) throw new Error('distanza non valida: 0, 100 o 200');
      const ids = idDi(d.tratto);
      const voci = vicini(rete, ids, raggio);  // convalida anche gli archi
      const scelto = conPresso(conCivici({ via: rete.elenco[rete.perId.get(ids[0])].nome, archi: d.tratto }));
      return { civici: scelto.civici, posti: scelto.posti, presso: scelto.presso, voci: voci.map((v) => conPresso(conCivici(v))) };
    },
  };
  return rispondi(richieste, creaApiEventi(archivio));
}

/* Le richieste sugli eventi salvati: non servono le strade. */
function creaApiEventi(archivio) {
  const richieste = { 'GET eventi': () => archivio.elenco(), 'POST eventi': (d) => archivio.salva(d?.evento) };
  return rispondi(richieste, async () => {
    throw new Error('funzione non disponibile online: serve il programma acceso sul computer');
  }, archivio);
}

function rispondi(richieste, altrimenti, archivio = null) {
  return async (percorso, metodo = 'GET', corpo = undefined) => {
    const uno = archivio && /^eventi\/([a-z0-9-]{1,60})$/.exec(percorso);
    let esito;
    if (uno && metodo === 'GET') esito = archivio.leggi(uno[1]);
    else if (uno && metodo === 'DELETE') { archivio.elimina(uno[1]); esito = { ok: true }; }
    else if (Object.hasOwn(richieste, `${metodo} ${percorso}`)) esito = richieste[`${metodo} ${percorso}`](corpo);
    else return altrimenti(percorso, metodo, corpo);
    return structuredClone(esito);  // come dal server: chi riceve non tocca i dati caricati
  };
}
