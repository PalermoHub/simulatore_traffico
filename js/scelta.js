'use strict';
/* «Cosa chiudi?»: una via cercata per nome, un tratto fra due clic, il segmento cliccato, oppure la parte fra due civici. */
const MODALITA = {
  via: 'Tutta la via, per la parte che sta nella rete del comune. Per una parte scegli «Tratto» o «Civici».',
  tratto: 'La parte di una via fra due clic, A e B.',
  punto: 'Un solo clic: il segmento di rete cliccato, il più piccolo che si può chiudere.',
  civici: 'La parte di una via fra due numeri civici.',
  disegno: 'Una linea a mano. Nel calcolo contano solo le strade che segue e che spunti.',
};
let modalita = 'via';
let indice = null;       // indice delle vie, costruito alla prima ricerca
let trovate = [];
let evidenziata = -1;
let richiestaVia = 0;

function chiudiSuggerimenti() {
  trovate = [];
  evidenziata = -1;
  $('suggerimenti').hidden = true;
  $('suggerimenti').replaceChildren();
  $('cerca-via').setAttribute('aria-expanded', 'false');
  $('cerca-via').removeAttribute('aria-activedescendant');
}

function indicaSuggerimento(n) {
  evidenziata = (n + trovate.length) % trovate.length;
  [...$('suggerimenti').children].forEach((li, k) => li.setAttribute('aria-selected', String(k === evidenziata)));
  $('cerca-via').setAttribute('aria-activedescendant', `sugg-${evidenziata}`);
  $('suggerimenti').children[evidenziata].scrollIntoView({ block: 'nearest' });
}

/* L'indice delle vie, costruito una volta sola: sulla rete intera costa. */
function vieInRete() {
  if (!indice) {
    indice = indiceVie(App.rete.features);
    const volte = new Map();
    indice.forEach((v) => volte.set(v.nome, (volte.get(v.nome) || 0) + 1));
    indice.forEach((v) => { v.omonima = volte.get(v.nome) > 1; });
  }
  return indice;
}

function suggerisci() {
  vieInRete();
  const testo = $('cerca-via').value;
  chiudiSuggerimenti();
  trovate = cercaVie(indice, testo);
  const righe = trovate.map((v, n) => {
    const li = nuovo('li', v.nome);
    li.id = `sugg-${n}`;
    li.setAttribute('role', 'option');
    if (v.omonima) li.append(' ', nuovo('span', v.quartiere || 'quartiere ignoto', 'tenue'));
    li.addEventListener('mousedown', (e) => e.preventDefault());  // il campo non perde il fuoco
    li.addEventListener('click', () => scegliVia(v));
    return li;
  });
  if (!righe.length && testo.replace(/\s/g, '').length >= 3) {
    const li = nuovo('li', 'Nessuna via con questo nome: prova «Tratto» o «Punto».', 'tenue');
    righe.push(li);
  }
  $('suggerimenti').replaceChildren(...righe);
  $('suggerimenti').hidden = !righe.length;
  $('cerca-via').setAttribute('aria-expanded', String(righe.length > 0));
}

/* Una via chiesta e non ancora arrivata non deve più toccare la bozza: chi la cambia chiama questa. */
const annullaVia = () => { richiestaVia += 1; };

async function scegliVia(v) {
  chiudiSuggerimenti();
  $('cerca-via').value = v.nome;
  mostraModo('evento');
  if (modalita === 'civici') {  // il tratto si disegna dopo, quando ci sono i due numeri
    scartaTrattoCivici();
    chiudiVicine();
    civiciViaScelta(v);
    return;
  }
  const richiesta = ++richiestaVia;
  try {
    const { voci } = await api('via', 'POST', { archi: v.archi });
    if (richiesta !== richiestaVia || modalita !== 'via') return;
    chiudiVicine();
    const voce = voci.length === 1 ? voci[0] : { via: v.nome, pezzi: voci,
      lunghezza_m: voci.reduce((s, x) => s + x.lunghezza_m, 0), posti: unisciPosti(voci.map((x) => x.posti)),
      archi: voci.flatMap((x) => x.archi) };
    const avviso = scegliInElenco(voce);
    inquadra(voce.archi.map((a) => App.perArco.get(a.arco_id)));
    messaggio(avviso || 'Via scelta. Controllala in mappa, poi completa l’intervento.');
  } catch (e) {
    messaggio(e.message, true);
  }
}

function segnaModalita(nome) {
  modalita = nome;
  document.querySelectorAll('#modalita button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modalita === nome)));
  $('nota-modalita').textContent = MODALITA[nome];
  $('da-via').hidden = nome !== 'via' && nome !== 'civici';
  $('da-civici').hidden = nome !== 'civici';
  $('taglio').hidden = nome !== 'tratto';
  $('da-disegno').hidden = nome !== 'disegno';
  $('editore').classList.toggle('in-disegno', nome === 'disegno');
  $('scegli').hidden = nome !== 'tratto';
  $('scegli-punto').hidden = nome !== 'punto';
  $('scegli').closest('.riga').hidden = nome !== 'tratto' && nome !== 'punto';
  mostraCampiRestringimento();
}

/* Una voce di ordinanza da completare con la via riconosciuta: la via si compila, i civici no. */
function civiciDaSospeso() {
  if (!guidaSospeso) return;
  const voce = (evento.in_sospeso || []).find((x) => x.id === daSospeso);  // la guida non porta il nome della via
  if (!voce?.guida?.length) return;
  $('cerca-via').value = voce.via;
  mostraTratto(guidaSospeso);
  civiciViaScelta({ nome: voce.via, archi: guidaSospeso.archi.map((a) => a.arco_id) });
}

function cambiaModalita(nome) {
  if (nome === modalita) return;
  if (!cambioConDisegno(nome)) return;  // prima di fineScelta, che butta la linea in corso
  if (App.scelta) fineScelta('');
  richiestaVia += 1;
  const dalDisegno = modalita === 'disegno';
  segnaModalita(nome);
  $('cerca-via').value = '';
  chiudiSuggerimenti();
  chiudiVicine();
  azzeraCivici();
  annullaSceltaBozza();
  if (nome === 'disegno') proponiNomeDisegno();
  if (nome === 'disegno' || dalDisegno) mostraTratto(tratto || guidaSospeso);  // la via dell'ordinanza fa da guida
  mostraBozzaDisegno();
  if (nome === 'civici') civiciDaSospeso();  // dopo le pulizie, che cancellerebbero via e guida
}

function avviaScelta() {
  document.querySelectorAll('#modalita button').forEach((b) => b.addEventListener('click', () => cambiaModalita(b.dataset.modalita)));
  // cambiando a metà scelta, il primo clic resterebbe di un tipo e il secondo dell'altro
  $('taglio').addEventListener('change', () => { if (App.scelta) { fineScelta(''); mostraTratto(tratto); } });
  $('cerca-via').addEventListener('input', () => {
    // in «Civici» il nome riscritto stacca numeri e tratto dalla via di prima
    if (modalita === 'civici') { azzeraCivici(); scartaTrattoCivici(); }
    suggerisci();
  });
  $('cerca-via').addEventListener('blur', chiudiSuggerimenti);
  $('cerca-via').addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('suggerimenti').hidden) { e.stopPropagation(); chiudiSuggerimenti(); return; }
    if (!trovate.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      indicaSuggerimento(evidenziata + (e.key === 'ArrowDown' ? 1 : evidenziata < 0 ? 0 : -1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      scegliVia(trovate[Math.max(0, evidenziata)]);
    }
  });
  avviaCiviciTratto();
  segnaModalita('via');
}
