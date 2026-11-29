/* Posti auto per arco: i record di data/sosta_rete.json, calcolati sul PC da scripts/sosta.py. */

/* `parti` ({arco_id: [[da, a], …]}) aggiunge `p` agli archi coperti in parte; t e b restano dell'arco intero. */
export function postiDiArchi(sostaRete, ids, parti = {}) {
  return ids.map((a) => {
    const voce = sostaRete[a];
    if (!voce) throw new Error(`arco inesistente nel comune: ${a}`);
    return parti[a] ? { ...voce, p: parti[a] } : { ...voce };
  });
}
