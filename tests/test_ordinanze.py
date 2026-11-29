"""Prove della raccolta dell'elenco delle ordinanze (nessun accesso alla rete)."""
import json
import sys
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import ordinanze as o

SITO = "https://www.comune.palermo.it"
ADESSO = "2026-11-27T18:00:00+00:00"


def notizia(n):
    return f"{SITO}/novita/ordinanze-ufficio-traffico-e-mobilit-{n}/"


def pdf(nome):
    return f"{SITO}/wp-content/uploads/2026/11/{nome}.pdf"


def rss(*voci):
    """voci: (titolo, numero, giorno di novembre)"""
    item = "".join(
        f"<item><title>{t}</title><link>{notizia(n)}</link>"
        f"<pubDate>Fri, {g:02d} Nov 2026 08:05:34 +0000</pubDate></item>"
        for t, n, g in voci)
    return f'<?xml version="1.0"?><rss version="2.0"><channel>{item}</channel></rss>'.encode()


def pagina(*nomi):
    link = "".join(f'<a href="{pdf(x)}"><span>ORDINANZA {x}</span></a>' for x in nomi)
    return f"<html><body>{link}</body></html>".encode()


def errore_http(url, codice):
    return urllib.error.HTTPError(url, codice, "no", {}, None)


class Sito:
    """Risposte finte: pagine della ricerca (poi 404) e pagine delle notizie."""

    def __init__(self, ricerca, notizie=None):
        self.ricerca, self.notizie, self.chiesti = ricerca, notizie or {}, []

    def __call__(self, url):
        self.chiesti.append(url)
        if url.startswith(o.RICERCA.format("")):
            n = int(url.rsplit("=", 1)[1])
            risposta = self.ricerca[n - 1] if n <= len(self.ricerca) else errore_http(url, 404)
        else:
            risposta = self.notizie.get(url, pagina(url.rstrip("/").rsplit("-", 1)[1]))
        if isinstance(risposta, Exception):
            raise risposta
        return risposta


def voce(n, giorno, *nomi):
    return {"data": f"2026-11-{giorno:02d}", "link": notizia(n),
            "ordinanze": [{"etichetta": f"ORDINANZA {x}", "url": pdf(x)} for x in nomi]}


class Lettura(unittest.TestCase):
    def test_ricerca_solo_titolo_identico(self):
        xml = rss((o.TITOLO, 82, 27), ("40° Coppa degli Assi. Ordinanze", 5, 26), (o.TITOLO, 81, 25))
        self.assertEqual(o.leggi_ricerca(xml), [
            {"data": "2026-11-27", "link": notizia(82)}, {"data": "2026-11-25", "link": notizia(81)}])

    def test_pagina_solo_pdf_del_comune(self):
        testo = (f'<a href="{pdf("a")}">\n <b>ORDINANZA N°&nbsp; 1</b> </a>'
                 f'<a href="{pdf("a")}">ripetuta</a>'
                 f'<a href="{SITO}/wp-content/uploads/2026/11/foto.jpg">foto</a>'
                 f'<a href="{SITO}/documento_pubblico/regolamento/">Regolamento</a>'
                 '<a href="https://altro.it/wp-content/uploads/x.pdf">altro</a>')
        self.assertEqual(o.leggi_pagina(testo), [{"etichetta": "ORDINANZA N° 1", "url": pdf("a")}])

    def test_pagina_link_in_http_portati_in_https(self):
        # le notizie di maggio 2026 hanno link «http://»
        testo = f'<a href="{pdf("a").replace("https:", "http:")}">ORDINANZA 1</a><a href="{pdf("a")}">ripetuta</a>'
        self.assertEqual(o.leggi_pagina(testo), [{"etichetta": "ORDINANZA 1", "url": pdf("a")}])


class Raccolta(unittest.TestCase):
    def test_pagine_della_ricerca_fino_al_404(self):
        sito = Sito([rss((o.TITOLO, 2, 20)), rss((o.TITOLO, 1, 19))])
        dati = o.aggiorna(None, sito, ADESSO)
        self.assertEqual(dati, {"generato": ADESSO, "notizie": [voce(2, 20, "2"), voce(1, 19, "1")]})
        self.assertFalse([u for u in sito.chiesti if u.endswith(".pdf")])

    def test_scarica_solo_nuove_e_ultime_cinque(self):
        vecchie = {"generato": "x", "notizie": [voce(n, n, str(n)) for n in range(8, 0, -1)]}
        sito = Sito([rss(*[(o.TITOLO, n, n) for n in range(9, 0, -1)])])
        dati = o.aggiorna(vecchie, sito, ADESSO)
        chieste = [u for u in sito.chiesti if "/novita/" in u]
        self.assertEqual(sorted(chieste), sorted(notizia(n) for n in (9, 8, 7, 6, 5)))
        self.assertEqual(len(dati["notizie"]), 9)

    def test_senza_novita_restituisce_none(self):
        vecchie = {"generato": "x", "notizie": [voce(1, 19, "1")]}
        self.assertIsNone(o.aggiorna(vecchie, Sito([rss((o.TITOLO, 1, 19))]), ADESSO))

    def test_storico_conservato(self):
        vecchie = {"generato": "x", "notizie": [voce(1, 10, "1")]}
        dati = o.aggiorna(vecchie, Sito([rss((o.TITOLO, 2, 20))]), ADESSO)
        self.assertEqual([n["link"] for n in dati["notizie"]], [notizia(2), notizia(1)])

    def test_ordine_per_data_e_numero(self):
        dati = o.aggiorna(None, Sito([rss((o.TITOLO, 9, 20), (o.TITOLO, 10, 20))]), ADESSO)
        self.assertEqual([n["link"] for n in dati["notizie"]], [notizia(10), notizia(9)])


class Guasti(unittest.TestCase):
    def fallisce(self, sito, esistente=None):
        with self.assertRaises(o.ErroreRaccolta):
            o.aggiorna(esistente, sito, ADESSO)

    def test_nessuna_voce(self):
        self.fallisce(Sito([rss(("Altro", 1, 19))]))

    def test_prima_pagina_404(self):
        self.fallisce(Sito([]))

    def test_errore_a_pagina_due(self):
        self.fallisce(Sito([rss((o.TITOLO, 2, 20)), errore_http("u", 500)]))

    def test_notizia_irraggiungibile(self):
        self.fallisce(Sito([rss((o.TITOLO, 2, 20))], {notizia(2): TimeoutError("lento")}))

    def test_risposta_che_non_e_un_feed(self):
        self.fallisce(Sito([b"<html>manutenzione"]))

    def test_tutte_le_pagine_senza_pdf(self):
        self.fallisce(Sito([rss((o.TITOLO, 2, 20))], {notizia(2): pagina()}))

    def test_notizia_che_perde_tutti_i_pdf(self):
        vecchie = {"generato": "x", "notizie": [voce(1, 19, "1")]}
        sito = Sito([rss((o.TITOLO, 1, 19), (o.TITOLO, 2, 20))], {notizia(1): pagina()})
        self.fallisce(sito, vecchie)

    def test_ricerca_senza_fine(self):
        self.fallisce(Sito([rss((o.TITOLO, 1, 19))] * 40))


class Programma(unittest.TestCase):
    def test_scrive_il_file(self):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "ordinanze.json"
            with mock.patch.object(o, "scarica_dal_sito", Sito([rss((o.TITOLO, 1, 19))])):
                self.assertEqual(o.main([str(f)]), 0)
            self.assertEqual(json.loads(f.read_text())["notizie"], [voce(1, 19, "1")])

    def test_errore_non_tocca_il_file(self):
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "ordinanze.json"
            prima = json.dumps({"generato": "x", "notizie": [voce(1, 19, "1")]}).encode()
            f.write_bytes(prima)
            with mock.patch.object(o, "scarica_dal_sito", Sito([])):
                self.assertEqual(o.main([str(f)]), 1)
            self.assertEqual(f.read_bytes(), prima)
            self.assertEqual(list(Path(d).iterdir()), [f])


if __name__ == "__main__":
    unittest.main()
