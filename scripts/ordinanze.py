"""Elenco delle «Ordinanze Ufficio Traffico e Mobilità» del Comune di Palermo → data/ordinanze.json.

Legge la ricerca del sito in RSS e le pagine delle notizie; raccoglie etichette e indirizzi dei PDF,
che non vengono mai scaricati. Se qualcosa non va il file esistente resta com'è. Solo libreria standard.

Uso: python3 scripts/ordinanze.py [file di uscita]
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
from http.client import HTTPException
from pathlib import Path

TITOLO = "Ordinanze Ufficio Traffico e Mobilità"
SITO = "https://www.comune.palermo.it/"
RICERCA = SITO + "?s=%22Ordinanze+Ufficio+Traffico+e+Mobilit%C3%A0%22&feed=rss2&paged={}"
ALLEGATI = SITO + "wp-content/uploads/"
PAGINE_MASSIME = 30
RECENTI = 5  # il Comune può aggiungere ordinanze a una notizia già uscita
USCITA = Path(__file__).resolve().parents[1] / "data/ordinanze.json"
# ciò che può andare storto in rete (HTTPError e TimeoutError sono OSError)
GUASTI_DI_RETE = (OSError, HTTPException)


class ErroreRaccolta(Exception):
    pass


def leggi_ricerca(xml):
    voci = []
    for item in ET.fromstring(xml).iterfind("./channel/item"):
        if (item.findtext("title") or "").strip() == TITOLO:
            data = parsedate_to_datetime(item.findtext("pubDate")).date().isoformat()
            voci.append({"data": data, "link": item.findtext("link").strip()})
    return voci


class _Allegati(HTMLParser):
    def __init__(self):
        super().__init__()
        self.trovati = {}  # url → etichetta
        self._url = None
        self._testo = []

    def handle_starttag(self, tag, attributi):
        if tag == "a":
            url = re.sub("^http://", "https://", dict(attributi).get("href") or "")  # i link più vecchi
            valido = url.startswith(ALLEGATI) and url.lower().endswith(".pdf")
            self._url, self._testo = (url if valido else None), []

    def handle_data(self, dati):
        if self._url:
            self._testo.append(dati)

    def handle_endtag(self, tag):
        if tag == "a" and self._url:
            etichetta = " ".join(" ".join(self._testo).split())
            if etichetta:
                self.trovati.setdefault(self._url, etichetta)
            self._url = None


def leggi_pagina(html):
    lettore = _Allegati()
    lettore.feed(html)
    lettore.close()
    return [{"etichetta": e, "url": u} for u, e in lettore.trovati.items()]


def _numero(link):
    trovato = re.search(r"-(\d+)/?$", link)
    return int(trovato[1]) if trovato else 0


def _ordina(notizie):
    return sorted(notizie, key=lambda n: (n["data"], _numero(n["link"]), n["link"]), reverse=True)


def _chiedi(scarica, url):
    try:
        return scarica(url)
    except GUASTI_DI_RETE as e:
        raise ErroreRaccolta(f"{url}: {e}") from e


def cerca(scarica):
    """Tutte le voci della ricerca, pagina dopo pagina, fino al 404 o a una pagina vuota."""
    voci = {}
    for pagina in range(1, PAGINE_MASSIME + 1):
        url = RICERCA.format(pagina)
        try:
            risposta = scarica(url)
        except urllib.error.HTTPError as e:
            if e.code == 404 and pagina > 1:
                break
            raise ErroreRaccolta(f"{url}: {e}") from e
        except GUASTI_DI_RETE as e:
            raise ErroreRaccolta(f"{url}: {e}") from e
        try:
            radice = ET.fromstring(risposta)
            if radice.tag != "rss":
                raise ErroreRaccolta(f"{url}: la risposta non è un feed RSS")
            if radice.find("./channel/item") is None:
                break
            voci.update({v["link"]: v for v in leggi_ricerca(risposta)})
        except (ET.ParseError, ValueError, TypeError, AttributeError) as e:
            raise ErroreRaccolta(f"{url}: feed non leggibile ({e})") from e
    else:
        raise ErroreRaccolta(f"la ricerca supera le {PAGINE_MASSIME} pagine")
    if not voci:
        raise ErroreRaccolta(f"la ricerca non ha restituito notizie con titolo «{TITOLO}»")
    return _ordina(voci.values())


def aggiorna(esistente, scarica, adesso):
    """Il nuovo contenuto del file, oppure None se l'elenco non è cambiato."""
    note = {n["link"]: n for n in (esistente or {}).get("notizie", [])}
    trovate = cerca(scarica)
    tutte = dict(note)  # lo storico non si cancella, anche se la ricerca non lo restituisce più
    scaricate = 0
    allegati = 0
    for posto, voce in enumerate(trovate):
        prima = note.get(voce["link"], {}).get("ordinanze")
        if prima and posto >= RECENTI:
            tutte[voce["link"]] = {**voce, "ordinanze": prima}
            continue
        testo = _chiedi(scarica, voce["link"]).decode("utf-8", errors="replace")
        ordinanze = leggi_pagina(testo)
        if prima and not ordinanze:
            raise ErroreRaccolta(f"{voce['link']}: aveva {len(prima)} PDF, ora nessuno")
        scaricate += 1
        allegati += len(ordinanze)
        tutte[voce["link"]] = {**voce, "ordinanze": ordinanze}
    if scaricate and not allegati:
        raise ErroreRaccolta("nessun PDF nelle pagine lette: forse il sito del Comune è cambiato")
    notizie = _ordina(tutte.values())
    if esistente and notizie == esistente.get("notizie"):
        return None
    return {"generato": adesso, "notizie": notizie}


def scarica_dal_sito(url):
    time.sleep(1)  # una richiesta alla volta, senza pesare sul server del Comune
    richiesta = urllib.request.Request(url, headers={"User-Agent": "lettore-rss"})
    with urllib.request.urlopen(richiesta, timeout=60) as risposta:
        return risposta.read()


def main(argomenti):
    uscita = Path(argomenti[0]) if argomenti else USCITA
    try:
        esistente = json.loads(uscita.read_text(encoding="utf-8")) if uscita.exists() else None
        adesso = datetime.now(timezone.utc).isoformat(timespec="seconds")
        dati = aggiorna(esistente, scarica_dal_sito, adesso)
    except (ErroreRaccolta, ValueError) as e:
        print(f"Elenco non aggiornato: {e}", file=sys.stderr)
        return 1
    if dati is None:
        print("Nessuna novità.")
        return 0
    uscita.parent.mkdir(parents=True, exist_ok=True)
    provvisorio = uscita.with_name(uscita.name + ".nuovo")
    provvisorio.write_text(json.dumps(dati, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    os.replace(provvisorio, uscita)
    print(f"{len(dati['notizie'])} notizie, {sum(len(n['ordinanze']) for n in dati['notizie'])} ordinanze → {uscita}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
