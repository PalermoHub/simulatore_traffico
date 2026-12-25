// Barra a vetro, ripresa da «Soprassuoli percorsi dal fuoco»: apri/chiudi, livelli annidati, riflesso sotto il cursore.
const barra = document.getElementById('barra');
const lato = barra.querySelector('.bm-lato');
const madre = barra.querySelector('.bm-madre');
const voci = document.getElementById('voci');
const intero = document.getElementById('intero');

export function estendi(si) {
  barra.classList.toggle('esteso', si);
  lato.setAttribute('aria-expanded', si);
  lato.setAttribute('aria-label', si ? 'Comprimi la barra' : 'Espandi la barra');
  lato.dataset.tip = si ? 'Comprimi' : 'Espandi';
}
export function apriLivelli(si) {
  voci.hidden = !si;
  madre.setAttribute('aria-expanded', si);
}
// Navigazione e Livelli esistono solo in «Esplora»
export function mostraEsplora(si) {
  for (const s of barra.querySelectorAll('.bm-esplora')) s.hidden = !si;
  if (!si) { apriLivelli(false); estendi(false); }
}
export function conta() {
  const n = voci.querySelectorAll('[aria-pressed="true"]').length;
  madre.querySelector('.bm-n').textContent = n || '';
  madre.classList.toggle('conattivi', n > 0);
}
// una voce di livello: campione di colore, nome, interruttore
export function voceLivello({ nome, colore }, cambia) {
  const b = Object.assign(document.createElement('button'), { type: 'button', className: 'bm-figlio' });
  b.setAttribute('aria-pressed', 'true');
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="10" rx="5" fill="${colore}" stroke="none"/></svg><span class="bm-et">${nome}</span><i class="pt"></i>`;
  b.onclick = () => {
    const si = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', si);
    conta();
    cambia(si);
  };
  return b;
}

lato.onclick = () => {
  const si = !barra.classList.contains('esteso');
  estendi(si);
  if (!si) apriLivelli(false);
};
// a barra chiusa «Livelli» apre barra ed elenco insieme; sul telefono richiudere l'elenco richiude la barra
madre.onclick = () => {
  const si = !barra.classList.contains('esteso') || voci.hidden;
  if (si) estendi(true);
  apriLivelli(si);
  if (!si && matchMedia('(max-width: 700px)').matches) estendi(false);
};
estendi(false);

intero.hidden = !document.fullscreenEnabled;
intero.onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())
  .catch((e) => console.warn('Schermo intero non disponibile:', e.message));

// la posizione del cursore arriva al CSS come --bx/--by (barra) e --mx/--my (voce)
barra.addEventListener('pointermove', (e) => {
  const rb = barra.getBoundingClientRect();
  barra.style.setProperty('--bx', `${e.clientX - rb.left}px`);
  barra.style.setProperty('--by', `${e.clientY - rb.top}px`);
  const voce = e.target.closest('button, a');
  if (!voce) return;
  const r = voce.getBoundingClientRect();
  voce.style.setProperty('--mx', `${e.clientX - r.left}px`);
  voce.style.setProperty('--my', `${e.clientY - r.top}px`);
});
