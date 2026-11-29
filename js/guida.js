'use strict';
/* Le schermate della Guida si aprono in una galleria: frecce, tastiera e scorrimento col dito. */
function avviaGalleria() {
  const immagini = [...document.querySelectorAll('#info-guida figure img')];
  const galleria = $('galleria');
  let n = 0;
  const mostraImmagine = (k) => {
    n = (k + immagini.length) % immagini.length;
    const img = immagini[n];
    $('galleria-immagine').src = img.getAttribute('src');
    $('galleria-immagine').alt = img.alt;
    // i ritagli alti di un pannello, ridotti a stare nello schermo, non si leggerebbero: si allargano e si scorrono
    galleria.classList.toggle('alta', img.height > img.width || Number(img.getAttribute('height')) > Number(img.getAttribute('width')));
    $('galleria-riquadro').scrollTop = 0;
    $('galleria-testo').textContent = img.closest('figure').querySelector('figcaption').textContent;
    $('galleria-conta').textContent = `Immagine ${n + 1} di ${immagini.length}`;
  };
  immagini.forEach((img, k) => {
    // un vero bottone intorno all'immagine: si apre anche da tastiera
    const b = nuovo('button', undefined, 'ingrandisci');
    b.type = 'button';
    b.title = 'Ingrandisci';
    img.before(b);
    b.append(img);
    b.addEventListener('click', () => { mostraImmagine(k); galleria.showModal(); });
  });
  $('galleria-prima').addEventListener('click', () => mostraImmagine(n - 1));
  $('galleria-dopo').addEventListener('click', () => mostraImmagine(n + 1));
  galleria.addEventListener('keydown', (e) => {
    // Esc chiude solo la galleria: non deve arrivare agli altri ascoltatori della pagina
    if (e.key === 'Escape') e.stopPropagation();
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      mostraImmagine(n + (e.key === 'ArrowRight' ? 1 : -1));
    }
  });
  // un clic sullo spazio vuoto intorno all'immagine chiude
  galleria.addEventListener('click', (e) => { if (e.target === galleria || ['galleria-scena', 'galleria-riquadro'].includes(e.target.id)) galleria.close(); });
  let inizio = null;
  $('galleria-scena').addEventListener('pointerdown', (e) => { inizio = e.clientX; });
  $('galleria-scena').addEventListener('pointerup', (e) => {
    if (inizio !== null && Math.abs(e.clientX - inizio) > 50) mostraImmagine(n + (e.clientX < inizio ? 1 : -1));
    inizio = null;
  });
}

/* Indice della Guida, ricavato dai titoli: così non resta indietro quando il testo cambia.
   Sono bottoni e non link «#…»: l'indirizzo della pagina serve a ricordare la posizione della mappa. */
function avviaIndiceGuida() {
  const sezioni = [...document.querySelectorAll('#info-guida > details')];
  const indice = nuovo('nav');
  indice.id = 'indice-guida';
  indice.setAttribute('aria-label', 'Indice della guida');
  const vai = (sezione, titolo) => {
    sezione.open = true;
    // il fuoco segue, per chi usa tastiera o lettore di schermo
    if (titolo.tagName === 'H3') titolo.tabIndex = -1;
    titolo.focus({ preventScroll: true });
    (titolo.tagName === 'H3' ? titolo : sezione).scrollIntoView({ block: 'start' });
  };
  const voce = (sezione, titolo) => {
    const b = nuovo('button', titolo.textContent.trim());
    b.type = 'button';
    b.addEventListener('click', () => vai(sezione, titolo));
    return b;
  };
  const elenco = nuovo('ul');
  elenco.append(...sezioni.map((sezione) => {
    const li = nuovo('li');
    li.append(voce(sezione, sezione.querySelector(':scope > summary')));
    const sotto = [...sezione.querySelectorAll('h3')];
    if (sotto.length) {
      const piu = nuovo('details');
      const punti = nuovo('ul');
      punti.append(...sotto.map((h) => {
        const riga = nuovo('li');
        riga.append(voce(sezione, h));
        return riga;
      }));
      piu.append(nuovo('summary', sotto.length === 1 ? '1 punto' : `${sotto.length} punti`), punti);
      li.append(piu);
    }
    const ritorno = nuovo('button', '↑ Torna all’indice', 'torna-indice');
    ritorno.type = 'button';
    ritorno.addEventListener('click', () => {
      indice.scrollIntoView({ block: 'start' });
      indice.querySelector('button').focus({ preventScroll: true });
    });
    sezione.append(ritorno);
    return li;
  }));
  indice.append(nuovo('strong', 'Indice'), elenco);
  sezioni[0].before(indice);
}
