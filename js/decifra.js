// «Decifra la PA»: dal link di un avviso pubblico alle istruzioni da incollare in un
// assistente AI (ChatGPT, Claude, Gemini…), perché lo spieghi in italiano semplice.
//
// La pagina non chiama nessuna intelligenza artificiale: compone soltanto il testo delle
// istruzioni, che resta nel browser finché l'utente non lo incolla o non preme «Apri».
// Funzione clonata dall'app «Chiedilo a Pinuzza» (come_fare_per, js/decifra.js).
// Il modello è adattato da «"Decifra" la PA» dell'app «in due tocchi» di Andrea Borruso
// (https://github.com/aborruso/in_due_tocchi, licenza MIT): i crediti stanno in fondo
// al tab, nelle «Fonti dei dati» e nei «Credits».

// Il modello, diviso in tre pezzi: la fonte cambia (link o testo incollato), le regole no.
// Il punto 5 chiede il JSON che «Analizza strade» sa caricare (scripts/importa.py): il formato va tenuto allineato.
const SE_NON_LEGGE = 'Se non riesci ad aprire o leggere il documento, dillo, chiedimi di allegarlo e fermati: non scrivere altro.';

const PER_IL_SIMULATORE = `5. Solo se il documento è un'ordinanza che cambia traffico o sosta, dopo il
   riepilogo aggiungi un unico blocco \`\`\`json per il simulatore.
   Il punto 2 non vale per il blocco; il punto 4 sì.
   {"formato": "ordinanza-traffico/1",
    "nome": "O.D. numero del data",
    "causa": "lavori in corso | incidente | concerto | set di un film | manifestazione | altro evento",
    "interventi": [{
      "tipo": "chiusura_transito | divieto_sosta_rimozione | restringimento",
      "via": "nome come nel documento",
      "tra": ["prima via", "seconda via"],
      "intera_via": false,
      "dove": "il luogo, copiato com'è scritto nel documento",
      "motivo": "perché si chiude o si vieta, in poche parole, se il documento lo scrive",
      "capacita_residua": null,
      "velocita": null,
      "periodi": [ ... ]
    }],
    "da_verificare": ["frasi su ciò che manca, è dubbio o non rientra nei campi"]}
   Periodi:
   - di seguito: {"tipo":"continuo","inizio":"AAAA-MM-GGTHH:MM","fine":"AAAA-MM-GGTHH:MM"}
   - a orari ripetuti: {"tipo":"ripetuto","dal":"AAAA-MM-GG","al":"AAAA-MM-GG",
     "dalle":"HH:MM","alle":"HH:MM","giorni":[0,1,2,3,4,5,6]}  (0 = lunedì)
   Regole:
   - un intervento per ogni tipo e per ogni tratto
   - intero tratto: "intera_via": true e "tra": null
   - tratto non descritto con due vie (civici, "in prossimità di"...):
     "tra": null e "intera_via": false; basta "dove"
   - chiusura di semicarreggiata o di parte della carreggiata = "restringimento";
     "chiusura_transito" solo se è chiusa al traffico tutta la strada
   - "motivo": solo quello scritto nel documento (per esempio "lavori alla rete idrica"), altrimenti null: non dedurlo
   - ciò che non è scritto è null: non calcolare e non stimare date, orari o percentuali
   - se il documento non limita i giorni della settimana, indicali tutti
   - in "continuo", le 24:00 diventano le 00:00 del giorno dopo
   - in "ripetuto", tutto il giorno è "dalle":"00:00","alle":"24:00"
   - divieti per i pedoni, deroghe, sensi di marcia e rinvii ad altre ordinanze vanno solo in "da_verificare"`;

function fonte(link, testo) {
  const parti = [];
  if (link) {
    parti.push(`1. Leggi l'articolo a questo URL:\n${link}`);
    if (testo) parti.push(`Se il link non si apre, ecco il testo dell'articolo:\n\n${testo}`);
  } else {
    parti.push(`1. Leggi questo testo:\n\n${testo}`);
  }
  parti.push(SE_NON_LEGGE);
  return parti.join('\n\n');
}

export function istruzioni(link, testo) {
  return `${fonte((link || '').trim(), (testo || '').trim())}

2. Riscrivi tutto con queste regole:
   - Linguaggio semplice, come se lo spiegassi a un'amica o a un vicino di casa
   - Niente burocratese, niente sigle senza spiegazione
   - Fai capire subito cosa cambia per le persone
   - Metti in evidenza: cosa bisogna fare, da quando, chi è coinvolto, eventuali vantaggi o conseguenze
   - Se ci sono obblighi, spiega cosa succede se non si rispettano
   - Se ci sono eccezioni, falle capire con esempi concreti
   - Mantieni lo stile scorrevole
   - Evita frasi lunghe e amministrative
   - Usa titoletti e punti elenco quando serve

3. Chiudi il testo con una mini-sezione finale: "In pratica questo significa:"
   con 3–5 punti molto concreti e orientati alla vita reale.

4. Non aggiungere informazioni non presenti nella fonte.
   Se qualcosa non è chiaro nell'articolo, specificalo come "non è indicato".

${PER_IL_SIMULATORE}

Scrivi tutto in italiano.`;
}

// Accetta anche un indirizzo scritto senza schema («www.comune.palermo.it/…»).
export function normalizzaLink(valore) {
  const link = (valore || '').trim();
  if (!link) return '';
  if (/^www\./i.test(link)) return `https://${link}`;
  return link;
}

export function linkValido(link) {
  if (!link) return false;
  try {
    const url = new URL(link);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

// Le chat web più usate, per chi sta al computer (dove non c'è il pannello di condivisione
// del telefono). Dove il servizio accetta il testo nell'indirizzo lo passiamo già pronto;
// negli altri casi la pagina si apre e le istruzioni restano negli appunti, da incollare.
// Il testo parte solo quando l'utente clicca «Apri».
export const SERVIZI_AI = [
  // Claude è la scelta predefinita
  { nome: 'Claude', indirizzo: 'https://claude.ai/new?q=', giaPronto: true },
  { nome: 'DeepSeek', indirizzo: 'https://chat.deepseek.com/', giaPronto: false },
  { nome: 'Qwen', indirizzo: 'https://chat.qwen.ai/', giaPronto: false },
  { nome: 'Z.ai', indirizzo: 'https://chat.z.ai/', giaPronto: false },
  { nome: 'Kimi', indirizzo: 'https://www.kimi.com/', giaPronto: false },
  { nome: 'ChatGPT', indirizzo: 'https://chatgpt.com/?q=', giaPronto: true },
  { nome: 'Gemini', indirizzo: 'https://gemini.google.com/app', giaPronto: false },
  { nome: 'Copilot', indirizzo: 'https://copilot.microsoft.com/', giaPronto: false },
  { nome: 'Perplexity', indirizzo: 'https://www.perplexity.ai/search?q=', giaPronto: true },
  { nome: 'Grok', indirizzo: 'https://grok.com/', giaPronto: false },
];

export function servizioPerNome(nome) {
  return SERVIZI_AI.find(servizio => servizio.nome === nome) || SERVIZI_AI[0];
}

export function indirizzoChat(servizio, testo) {
  return servizio.giaPronto ? servizio.indirizzo + encodeURIComponent(testo) : servizio.indirizzo;
}

// L'elenco delle ordinanze lo prepara scripts/ordinanze.py (a mano o con la GitHub Action):
// il sito del Comune non permette al browser di leggerlo direttamente.
export const INDIRIZZI_ORDINANZE = ['data/ordinanze.json'];
const ATTESA_ELENCO = 8000;

export function gruppiOrdinanze(dati) {
  if (!Array.isArray(dati?.notizie)) throw new Error('elenco delle ordinanze non valido');
  const gruppi = dati.notizie.map(notizia => ({
    titolo: `Notizia del ${String(notizia?.data).split('-').reverse().join('/')}`,
    voci: (Array.isArray(notizia?.ordinanze) ? notizia.ordinanze : [])
      .filter(voce => voce?.etichetta && String(voce.url).startsWith('https://www.comune.palermo.it/'))
      .map(({ etichetta, url }) => ({ etichetta, url })),
  })).filter(gruppo => gruppo.voci.length);
  if (!gruppi.length) throw new Error('elenco delle ordinanze vuoto');
  return gruppi;
}

export const CARATTERI_MINIMI = 2;
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

// come in ricerca.js, che però è uno script classico e da un modulo non si importa
const piano = testo => testo.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ').trim();

// le parole con cui si trova un'ordinanza: quelle dell'etichetta, più le date in altre forme
function paroleOrdinanza(etichetta) {
  const parole = piano(etichetta).split(' ');
  for (const [, g, m, anno] of etichetta.matchAll(/(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/g)) {
    const giorno = g.padStart(2, '0');
    const mese = m.padStart(2, '0');
    parole.push(giorno, mese, giorno + mese, giorno + mese + anno, MESI[Number(m) - 1] ?? '');
  }
  return parole;
}

/* Ogni parola scritta deve essere l'inizio di una parola dell'ordinanza. Prima chi corrisponde nel
   numero (l'anno sta in quasi tutte le voci), poi gli altri; a parità resta l'ordine, più recenti prima. */
export function cercaOrdinanze(gruppi, testo) {
  const cercate = piano(testo).split(' ').filter(Boolean);
  if (cercate.join('').length < CARATTERI_MINIMI) return [];
  // il numero dà precedenza solo se è l'unica cifra scritta: «26 11» è una data
  const cifre = cercate.filter(c => /^\d+$/.test(c));
  const cercato = cifre.length === 1 && cifre[0].length >= CARATTERI_MINIMI ? cifre[0] : null;
  const trovate = [];
  for (const voce of gruppi.flatMap(gruppo => gruppo.voci)) {
    const parole = paroleOrdinanza(voce.etichetta);
    if (!cercate.every(c => parole.some(p => p.startsWith(c)))) continue;
    const numero = voce.etichetta.match(/\d+/)?.[0] ?? '';
    const posto = cercato === null ? 2 : numero === cercato ? 0 : numero.startsWith(cercato) ? 1 : 2;
    trovate.push({ voce, posto });
  }
  trovate.sort((a, b) => a.posto - b.posto);
  return trovate.map(t => t.voce);
}

export async function caricaElenco(indirizzi, scarica = fetch) {
  let ultimo = new Error('nessun indirizzo per l\'elenco');
  for (const indirizzo of indirizzi) {
    try {
      const risposta = await scarica(indirizzo, { signal: AbortSignal.timeout(ATTESA_ELENCO) });
      if (!risposta.ok) throw new Error(`risposta ${risposta.status}`);
      const dati = await risposta.json();
      return { generato: dati?.generato, gruppi: gruppiOrdinanze(dati) };
    } catch (guasto) {
      ultimo = guasto;
    }
  }
  throw ultimo;
}

export function quandoAggiornato(iso) {
  const data = new Date(iso || '');
  if (Number.isNaN(data.getTime())) return '';
  return new Intl.DateTimeFormat('it-IT', {
    timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  }).format(data);
}

function elemento(tag, classe, testo) {
  const nodo = document.createElement(tag);
  if (classe) nodo.className = classe;
  if (testo !== undefined) nodo.textContent = testo;
  return nodo;
}

function collegamento(testo, href, titolo) {
  const a = elemento('a', null, testo);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  if (titolo) a.title = titolo;
  return a;
}

function etichetta(testo, per) {
  const nodo = elemento('label', 'decifra-etichetta', testo);
  nodo.htmlFor = per;
  return nodo;
}

export function creaPannelloDecifra(contenitore) {
  const spiegazione = elemento(
    'p',
    'tenue',
    'Avvisi, bandi e comunicati sono scritti in burocratese. Incolla il link (o il testo) di quello che vuoi capire: preparo le istruzioni da incollare nel tuo assistente AI, così te lo spiega in italiano semplice — cosa cambia, cosa devi fare e da quando.',
  );

  const modulo = elemento('form', 'decifra-campi');
  modulo.noValidate = true;

  const campoLink = elemento('input');
  campoLink.id = 'decifra-link';
  campoLink.type = 'url';
  campoLink.name = 'link';
  campoLink.inputMode = 'url';
  campoLink.autocomplete = 'url';
  campoLink.placeholder = 'https://…';
  campoLink.setAttribute('aria-describedby', 'decifra-aiuto-link decifra-errore');

  const aiutoLink = elemento(
    'p',
    'tenue',
    'Va bene anche un PDF pubblico. Il link resta nel tuo browser finché non premi «Apri», «Condividi» o lo incolli tu in una chat.',
  );
  aiutoLink.id = 'decifra-aiuto-link';

  const senzaLink = elemento('details', 'decifra-senza-link');
  const campoTesto = elemento('textarea');
  campoTesto.id = 'decifra-testo-fonte';
  campoTesto.rows = 6;
  campoTesto.placeholder = 'Incolla qui il testo dell\'avviso';
  campoTesto.setAttribute('aria-label', 'Il testo dell\'avviso, del bando o della notizia');
  senzaLink.append(elemento('summary', null, 'Non c\'è un link? Incolla il testo'), campoTesto);

  const errore = elemento('p', 'decifra-errore');
  errore.id = 'decifra-errore';
  errore.setAttribute('role', 'alert');
  errore.hidden = true;

  const prepara = elemento('button', 'primario', 'Prepara le istruzioni');
  prepara.id = 'decifra-prepara';
  prepara.type = 'submit';

  // il menu compare solo quando l'elenco è arrivato; intanto il resto del tab si usa già
  const campoCerca = elemento('input');
  campoCerca.id = 'decifra-cerca';
  campoCerca.type = 'search';
  campoCerca.autocomplete = 'off';
  campoCerca.placeholder = 'Scegli o scrivi: 2239, 26/11…';
  campoCerca.setAttribute('role', 'combobox');
  campoCerca.setAttribute('aria-autocomplete', 'list');
  campoCerca.setAttribute('aria-expanded', 'false');
  campoCerca.setAttribute('aria-controls', 'decifra-suggerimenti');
  const suggerimenti = elemento('ul', 'decifra-suggerimenti');
  suggerimenti.id = 'decifra-suggerimenti';
  suggerimenti.setAttribute('role', 'listbox');
  suggerimenti.setAttribute('aria-label', 'Ordinanze');
  // può prendere il fuoco: così un clic sull'elenco o sulla sua barra non lo chiude
  suggerimenti.tabIndex = -1;
  suggerimenti.hidden = true;
  const statoCerca = elemento('p', 'tenue decifra-stato-cerca');
  statoCerca.setAttribute('role', 'status');
  const bloccoOrdinanze = elemento('div', 'decifra-ordinanze');
  bloccoOrdinanze.hidden = true;
  bloccoOrdinanze.append(etichetta('Solo Ordinanze Ufficio Traffico e Mobilità', 'decifra-cerca'), campoCerca, suggerimenti, statoCerca);
  const statoElenco = elemento('p', 'tenue');
  statoElenco.id = 'decifra-elenco-stato';
  statoElenco.setAttribute('role', 'status');

  modulo.append(bloccoOrdinanze, statoElenco, etichetta('Il link dell\'avviso, del bando o della notizia', 'decifra-link'), campoLink, aiutoLink, senzaLink, errore, prepara);

  const esito = elemento('div', 'decifra-esito');
  esito.hidden = true;
  const istruzioniPronte = elemento('textarea');
  istruzioniPronte.id = 'decifra-istruzioni';
  istruzioniPronte.readOnly = true;
  istruzioniPronte.rows = 9;

  const azioni = elemento('div', 'riga azioni');
  const copia = elemento('button', 'primario', 'Copia le istruzioni');
  copia.id = 'decifra-copia';
  copia.type = 'button';
  const condividi = elemento('button', null, 'Condividi');
  condividi.type = 'button';
  condividi.hidden = typeof navigator.share !== 'function';
  azioni.append(copia, condividi);

  // la chat web si sceglie da un elenco: ognuno usa quella che preferisce
  const sceltaServizio = elemento('select');
  sceltaServizio.id = 'decifra-servizio';
  for (const servizio of SERVIZI_AI) {
    const voce = elemento('option', null, servizio.nome);
    voce.value = servizio.nome;
    sceltaServizio.append(voce);
  }
  // un pulsante e non un link: l'indirizzo con il testo dentro non entra mai nella pagina,
  // così le statistiche dei clic in uscita non possono registrarlo
  const apriChat = elemento('button');
  apriChat.id = 'decifra-apri-chat';
  apriChat.type = 'button';
  const apriBlocco = elemento('div', 'riga');
  apriBlocco.append(sceltaServizio, apriChat);

  const stato = elemento('p', 'decifra-stato');
  stato.setAttribute('role', 'status');
  stato.setAttribute('aria-live', 'polite');

  esito.append(
    etichetta('Istruzioni pronte: copiale e incollale nel tuo assistente AI', 'decifra-istruzioni'),
    azioni,
    etichetta('Apri in', 'decifra-servizio'),
    apriBlocco,
    stato,
    elemento('p', 'tenue', 'Per un’ordinanza traffico, copia la risposta dell’AI e incollala in Analizza strade → ① Evento → Carica da ordinanza.'),
    elemento('p', 'tenue', 'Sul telefono «Condividi» passa le istruzioni all\'app che usi. Da computer scegli la chat web e premi «Apri»: le istruzioni vengono copiate e, se non compaiono già, basta incollarle.'),
    istruzioniPronte,
  );

  const fonteCrediti = elemento('p', 'tenue decifra-fonte');
  fonteCrediti.append(
    'Istruzioni adattate da «Decifra la PA» dell\'app ',
    collegamento('in due tocchi', 'https://aborruso.github.io/in_due_tocchi/', 'in due tocchi, di Andrea Borruso'),
    ' di ',
    collegamento('Andrea Borruso', 'https://github.com/aborruso', 'aborruso su GitHub'),
    ' · ',
    collegamento('codice su GitHub', 'https://github.com/aborruso/in_due_tocchi', 'Repository in_due_tocchi'),
    ' (licenza MIT).',
  );

  contenitore.replaceChildren(spiegazione, modulo, esito, fonteCrediti);

  const mostraErrore = messaggio => {
    errore.textContent = messaggio;
    errore.hidden = !messaggio;
    campoLink.setAttribute('aria-invalid', messaggio ? 'true' : 'false');
    if (messaggio) campoLink.focus();
  };

  const aggiornaApri = () => {
    const { nome } = servizioPerNome(sceltaServizio.value);
    apriChat.textContent = `Apri ${nome} ↗`;
    apriChat.setAttribute('aria-label', `Apri ${nome} in una nuova scheda e copia le istruzioni`);
  };
  aggiornaApri();

  modulo.addEventListener('submit', evento => {
    evento.preventDefault();
    stato.textContent = '';
    const link = normalizzaLink(campoLink.value);
    const testo = campoTesto.value.trim();

    // se i dati non vanno, le istruzioni preparate prima non valgono più
    if (!link && !testo) {
      esito.hidden = true;
      mostraErrore('Incolla il link di un avviso oppure, se il link non c\'è, il suo testo.');
      return;
    }
    if (link && !linkValido(link)) {
      esito.hidden = true;
      mostraErrore('Il link deve essere un indirizzo pubblico che comincia con http:// o https://.');
      return;
    }

    mostraErrore('');
    istruzioniPronte.value = istruzioni(link, testo);
    esito.hidden = false;
    istruzioniPronte.scrollTop = 0;
    esito.scrollIntoView({ block: 'nearest' });
    stato.textContent = 'Istruzioni pronte.';
  });

  let gruppiCaricati = [];
  let scelta = null; // l'ordinanza il cui link è nel campo sotto
  let righe = [];    // le voci in vista: { nodo, voce }
  let attiva = -1;

  const chiudiElenco = () => {
    righe = [];
    attiva = -1;
    suggerimenti.replaceChildren();
    suggerimenti.hidden = true;
    campoCerca.setAttribute('aria-expanded', 'false');
    campoCerca.removeAttribute('aria-activedescendant');
  };
  const azzeraScelta = () => {
    scelta = null;
    campoCerca.value = '';
    statoCerca.textContent = '';
    chiudiElenco();
  };

  const evidenzia = indice => {
    righe[attiva]?.nodo.setAttribute('aria-selected', 'false');
    attiva = indice;
    const riga = righe[indice]?.nodo;
    if (!riga) return;
    riga.setAttribute('aria-selected', 'true');
    campoCerca.setAttribute('aria-activedescendant', riga.id);
    riga.scrollIntoView({ block: 'nearest' });
  };

  const scegli = voce => {
    scelta = voce;
    chiudiElenco();
    campoCerca.value = voce.etichetta;
    statoCerca.textContent = 'Ordinanza scelta: il link è qui sotto.';
    campoLink.value = voce.url;
    // le istruzioni preparate prima parlavano di un altro avviso
    esito.hidden = true;
    stato.textContent = '';
    errore.textContent = '';
    errore.hidden = true;
    campoLink.setAttribute('aria-invalid', 'false');
  };

  const rigaVoce = voce => {
    const nodo = elemento('li', null, voce.etichetta);
    nodo.id = `decifra-voce-${righe.length}`;
    nodo.setAttribute('role', 'option');
    nodo.setAttribute('aria-selected', 'false');
    nodo.addEventListener('click', () => {
      scegli(voce);
      campoCerca.focus();
    });
    righe.push({ nodo, voce });
    return nodo;
  };

  // sotto la soglia: tutto l'elenco diviso per notizia; sopra: solo le trovate
  const mostraElenco = () => {
    chiudiElenco();
    // con l'ordinanza scelta ancora scritta nel campo si torna a sfogliare tutto
    const testo = campoCerca.value === scelta?.etichetta ? '' : campoCerca.value;
    if (piano(testo).replaceAll(' ', '').length >= CARATTERI_MINIMI) {
      const voci = cercaOrdinanze(gruppiCaricati, testo);
      suggerimenti.append(...voci.map(rigaVoce));
      statoCerca.textContent = !voci.length ? 'Nessuna ordinanza trovata.'
        : voci.length === 1 ? '1 trovata.' : `${voci.length} trovate.`;
    } else {
      for (const gruppo of gruppiCaricati) {
        const titolo = elemento('li', 'decifra-gruppo', gruppo.titolo);
        titolo.setAttribute('role', 'presentation');
        suggerimenti.append(titolo, ...gruppo.voci.map(rigaVoce));
      }
      statoCerca.textContent = testo ? `Scrivi almeno ${CARATTERI_MINIMI} numeri o lettere per filtrare.` : '';
    }
    suggerimenti.hidden = !righe.length;
    campoCerca.setAttribute('aria-expanded', String(righe.length > 0));
    const gia = righe.findIndex(r => r.voce === scelta);
    if (!testo && gia >= 0) evidenzia(gia);
  };

  campoCerca.addEventListener('input', mostraElenco);
  campoCerca.addEventListener('click', () => {
    if (suggerimenti.hidden) {
      mostraElenco();
      campoCerca.select();
    }
  });
  campoCerca.addEventListener('keydown', evento => {
    if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      evento.preventDefault();
      if (suggerimenti.hidden) {
        mostraElenco();
        return;
      }
      const passo = evento.key === 'ArrowDown' ? 1 : -1;
      evidenzia(attiva < 0 && passo < 0 ? righe.length - 1 : (attiva + passo + righe.length) % righe.length);
    } else if (evento.key === 'Enter') {
      // Invio qui sceglie, non invia il modulo
      evento.preventDefault();
      // senza evidenziare vale la prima trovata, ma non la prima dell'elenco intero
      const riga = righe[attiva] ?? (suggerimenti.querySelector('.decifra-gruppo') ? undefined : righe[0]);
      if (riga) scegli(riga.voce);
    } else if (evento.key === 'Escape' && !suggerimenti.hidden) {
      evento.preventDefault();
      evento.stopPropagation();
      chiudiElenco();
    }
  });
  bloccoOrdinanze.addEventListener('focusout', evento => {
    if (!bloccoOrdinanze.contains(evento.relatedTarget)) chiudiElenco();
  });

  campoLink.addEventListener('input', azzeraScelta);

  caricaElenco(INDIRIZZI_ORDINANZE).then(({ generato, gruppi }) => {
    gruppiCaricati = gruppi;
    bloccoOrdinanze.hidden = false;
    const quando = quandoAggiornato(generato);
    statoElenco.textContent = quando ? `Elenco aggiornato al ${quando}` : '';
  }).catch(() => {
    statoElenco.textContent = 'Elenco delle ordinanze non disponibile: incolla il link a mano.';
  });

  const copiaNegliAppunti = async () => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(istruzioniPronte.value);
        return true;
      } catch {
        /* si prova il ripiego qui sotto */
      }
    }
    istruzioniPronte.focus();
    istruzioniPronte.select();
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    }
  };

  copia.addEventListener('click', async () => {
    const copiato = await copiaNegliAppunti();
    stato.textContent = copiato
      ? 'Istruzioni copiate: incollale nel tuo assistente AI.'
      : 'Non sono riuscito a copiare: seleziona il testo e copialo a mano.';
  });

  sceltaServizio.addEventListener('change', aggiornaApri);

  // prima parte la copia (la pagina è ancora in primo piano), poi si apre la chat, nello stesso clic:
  // così le istruzioni sono negli appunti anche dove il servizio non le mostra già
  apriChat.addEventListener('click', () => {
    const servizio = servizioPerNome(sceltaServizio.value);
    const copia = copiaNegliAppunti();
    window.open(indirizzoChat(servizio, istruzioniPronte.value), '_blank', 'noopener');
    copia.then(copiato => {
      stato.textContent = copiato
        ? `Istruzioni copiate: se ${servizio.nome} non le mostra già, incollale nella chat.`
        : `Se ${servizio.nome} non mostra le istruzioni, copiale con «Copia le istruzioni».`;
    });
  });

  condividi.addEventListener('click', async () => {
    try {
      await navigator.share({ title: 'Decifra la PA', text: istruzioniPronte.value });
      stato.textContent = 'Istruzioni condivise.';
    } catch (erroreCondivisione) {
      if (erroreCondivisione.name !== 'AbortError') {
        stato.textContent = 'Non sono riuscito a condividere: copia il testo.';
      }
    }
  });
}
