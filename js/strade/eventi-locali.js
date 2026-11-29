/* Gli eventi di chi usa il sito, nel suo browser. `storage` è localStorage (o null se non c'è). */
const CHIAVE = 'simulatore-traffico-eventi';
const ID = /^[a-z0-9-]{1,60}$/;
const NON_SALVA = 'non si può salvare in questo browser (spazio finito, dati del sito bloccati o navigazione privata): '
  + 'usa «Scarica file» per non perdere l’evento';

function nuovoId(nome) {
  const base = nome.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'evento';
  const caso = [...crypto.getRandomValues(new Uint8Array(3))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${base}-${caso}`;
}

export function archivio(storage) {
  /* {id: evento}; null se c'è qualcosa che non si capisce: non va sovrascritto. */
  function tutti() {
    const testo = storage?.getItem(CHIAVE);
    if (!testo) return {};
    try {
      const v = JSON.parse(testo);
      return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
    } catch { return null; }
  }
  const buono = (e) => Boolean(e) && typeof e === 'object' && Array.isArray(e.interventi ?? null);
  /* Solo le voci che si capiscono; le altre restano dove sono. */
  const leggibili = () => {
    try { return Object.fromEntries(Object.entries(tutti() ?? {}).filter(([, e]) => buono(e))); } catch { return {}; }
  };

  /* null se va tutto bene, altrimenti che cosa dire a chi usa la pagina. */
  function problema() {
    let voci;
    try { voci = tutti(); } catch { return NON_SALVA; }
    if (!storage) return NON_SALVA;
    return voci && Object.values(voci).every(buono) ? null
      : 'alcuni eventi salvati in questo browser non si leggono: non vengono toccati';
  }

  function cambia(f) {
    let voci;
    try { voci = tutti(); } catch { throw new Error(NON_SALVA); }
    if (!voci) throw new Error('gli eventi salvati in questo browser non si leggono e non vengono toccati: usa «Scarica file»');
    f(voci);
    try { storage.setItem(CHIAVE, JSON.stringify(voci)); } catch { throw new Error(NON_SALVA); }
  }

  return {
    problema,
    elenco: () => Object.entries(leggibili()).sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([id, e]) => ({ id, nome: e.nome ?? id, causa: e.causa ?? '' })),
    leggi(id) {
      const voci = leggibili();
      if (!Object.hasOwn(voci, id)) throw new Error('evento non trovato');
      return voci[id];
    },
    salva(dato) {
      if (!dato || typeof dato !== 'object') throw new Error('evento mancante');
      if (!String(dato.nome ?? '').trim()) throw new Error('dare un nome all\'evento');
      const evento = { interventi: [], ...dato, id: ID.test(dato.id ?? '') ? dato.id : nuovoId(String(dato.nome)) };
      cambia((voci) => { voci[evento.id] = evento; });
      return evento;
    },
    elimina(id) { cambia((voci) => { delete voci[id]; }); },
  };
}
