#!/usr/bin/env python3
"""Vérifie le journal des modifications, l'API, les photos, les fonds de carte, les comptes et les visites.

    python3 maquettes/verifier-modifs.py                  tous les tests (noms inventés)
    python3 maquettes/verifier-modifs.py --faux-comptes   laisse tourner un faux Keycloak et le
                                                          service des comptes, pour les écrans

Quand donnees/famille.json existe, un dernier test vérifie sur les vraies données qu'un journal
vide ne change rien. Rien n'y est écrit.
"""

from __future__ import annotations

from http.client import HTTPConnection
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import unittest

ICI = Path(__file__).resolve().parent
RACINE = ICI.parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(ICI))
import modifs  # noqa: E402
import visites  # noqa: E402

PNG = b"\x89PNG\r\n\x1a\n" + b"image inventee " * 4
JPEG = b"\xff\xd8\xff\xe0" + b"autre image inventee " * 4


def personne(i, prenom, nom, sexe, ne=None, mort=None, **plus):
    return {"id": i, "prenom": prenom, "prenoms": None, "nom": nom, "sexe": sexe, "naissance": {"date": ne, "lieu": None},
            "deces": {"date": mort, "lieu": None}, "metier": None, "vivant": None, "confiance": "sure", "sources": [], "notes": None, **plus}


FAMILLE = {"personnes": [personne("aldo", "Aldo", "Testevuide", "M", "1900", "1970"), personne("berthe", "Berthe", "Fauxnom", "F", "1905"),
                         personne("cyr", "Cyr", "Testevuide", "M", "1930"), personne("dora", "Dora", "Inventé", "F", "1932"),
                         personne("elie", "Élie", "Testevuide", "M", "1960"), personne("fanny", "Fanny", "Testevuide", "F", "1962"),
                         personne("gus", "Gus", "Ailleurs", "M")],
           "unions": [{"id": "u001", "pere": "aldo", "mere": "berthe", "date": "1928", "lieu": None, "enfants": ["cyr"], "confiance": "sure", "sources": []},
                      {"id": "u002", "pere": "cyr", "mere": "dora", "date": "1958", "lieu": None, "enfants": ["elie", "fanny"], "confiance": "sure", "sources": []}]}
NOMS = {"noms": [{"nom": "Testevuide", "accroche": "Une famille inventée.", "origine": "", "histoire": "", "reperes": [], "lieux": [], "sources": [], "confiance": "sure"}],
        "personnes": [{"id": "cyr", "titre": "Pourquoi ?", "texte": "Parce que."}]}
VIES = {"recits": [{"id": "la-barque", "titre": "La barque", "accroche": "", "texte": "Un jour.", "epoque": "1950", "lieux": [],
                    "personnes": [{"id": "cyr", "role": "Marin"}], "confiance": "sure", "sources": []}],
        "groupes": [{"cle": "terre", "nom": "Terre", "phrase": ""}, {"cle": "mer", "nom": "Mer", "phrase": ""}],
        "metiers": [{"id": "cyr", "groupe": "mer", "quoi": "Marin"}],
        "honneurs": [{"id": "cyr", "quoi": "Prix inventé", "famille": "Prix", "annee": "1951", "confiance": "sure", "sources": []}],
        "maisons": [{"id": "manoir", "nom": "Manoir inventé", "photos": [{"fichier": "manoir.jpg", "largeur": 1200, "hauteur": 800}]}]}
ARMES = {"armes": [{"nom": "Testevuide", "fichier": "testevuide.png", "source": "Invention"}], "portraits": []}


def projet(dossier: Path, famille=FAMILLE) -> Path:
    """Un projet complet en petit : le code, des données inventées."""
    (dossier / "maquettes").mkdir(parents=True)
    for f in ("serveur.py", "modifs.py", "visites.py", "propositions.py", "export.py", "comptes.py", "gedcom.py", "auth.py", "login.js"):
        shutil.copy(ICI / f, dossier / "maquettes" / f)
    (dossier / "maquettes" / "index.html").write_text("<!doctype html><title>essai</title>")
    d = dossier / "donnees"
    (d / "armes").mkdir(parents=True)
    (d / "maisons").mkdir(parents=True)
    for nom, contenu in (("famille", famille), ("noms", NOMS), ("vies", VIES), ("armes", ARMES)):
        (d / f"{nom}.json").write_text(json.dumps(contenu, ensure_ascii=False, indent=1), "utf-8")
    (d / "armes" / "testevuide.png").write_bytes(PNG)
    (d / "maisons" / "manoir.jpg").write_bytes(JPEG)
    (d / "maisons" / "cache.jpg").write_bytes(JPEG)
    return dossier


def P(ident, neuf=False, **champs):
    g = {"g": "personne", "id": ident, "champs": {k.replace("__", "."): v for k, v in champs.items()}}
    return {**g, "neuf": True} if neuf else g


def E(union, ident, present=True):
    return {"g": "enfant", "union": union, "id": ident, "present": present}


class AvecDossier(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="modifs-"))
        self.addCleanup(shutil.rmtree, self.tmp, True)
        projet(self.tmp / "p")
        self.donnees, self.dossier = self.tmp / "p" / "donnees", self.tmp / "ecrit"
        self.m = modifs.Modifs(self.donnees, self.dossier)

    def ecrire(self, *gestes, v=None, **plus):
        return self.m.ecrire({"gestes": list(gestes), "version": self.m.version() if v is None else v, **plus}, "essai", "Essai")

    def refus(self, code, *gestes, **plus):
        with self.assertRaises(modifs.Refus) as c:
            self.ecrire(*gestes, **plus)
        self.assertEqual(c.exception.code, code, c.exception.erreur)
        return c.exception

    def lu(self, nom="famille"):
        return json.loads(self.m.document(nom)[0])

    def qui(self, ident):
        return next((p for p in self.lu()["personnes"] if p["id"] == ident), None)

    def union(self, ident):
        return next((u for u in self.lu()["unions"] if u["id"] == ident), None)

    def base(self, nom="famille"):
        return json.loads((self.donnees / f"{nom}.json").read_text("utf-8"))


class Dates(unittest.TestCase):
    def test_formes(self):
        for s in ("1902", "902", "1902-04", "1902-04-02", "vers 1902", "1901 ou 1902", "avant 1902", "après 1902-04-02", "apres 1902", "entre 1901 et 1903"):
            self.assertIsNotNone(modifs.intervalle(s), s)
        for s in ("hier", "1902-13", "1902-02-30", "entre 1903 et 1901", "02/04/1902", "", None, "0000"):
            self.assertIsNone(modifs.intervalle(s), s)


class Journal(AvecDossier):
    def test_journal_vide_sert_les_fichiers_tels_quels(self):
        for nom in ("famille", "noms", "armes"):
            self.assertEqual(self.m.document(nom), ((self.donnees / f"{nom}.json").read_bytes(), 0))
        vies = self.lu("vies")
        self.assertTrue(all(h.pop("cle").startswith("h") for h in vies["honneurs"]))
        self.assertEqual(vies, self.base("vies"))

    def test_creer_avec_identifiants_provisoires(self):
        r = self.ecrire(P("+1", True, prenom="Zoé", nom="Testevuide", naissance__date="1990-05-01"), P("+2", True, prenom="Yann", nom="Autre"),
                        {"g": "union", "id": "+3", "neuf": True, "champs": {"pere": "+2", "mere": "+1", "date": "2015"}},
                        P("+4", True, prenom="Zoé", nom="Testevuide"), E("+3", "+4"), confirme=True)
        self.assertEqual(r["ids"], {"+1": "zoe-testevuide-1990", "+2": "yann-autre", "+3": "um-1", "+4": "zoe-testevuide"})
        self.assertEqual(self.union("um-1")["enfants"], ["zoe-testevuide"])
        self.assertEqual(self.qui("zoe-testevuide-1990")["naissance"], {"date": "1990-05-01", "lieu": None})
        self.assertTrue(r["resume"].startswith("Ajout de Zoé Testevuide et 4"), r["resume"])
        self.refus(400, E("um-1", "+9"))
        self.refus(400, P("choisi", True, nom="X"))

    def test_modifier_annuler_retablir(self):
        self.ecrire(P("cyr", metier="Pêcheur", naissance__date="1931", biographie="Une vie.\n\nDeux paragraphes.",
                      adresses=[{"lieu": "Exemple", "adresse": "1 rue Inventée", "date": "1955", "note": None}]))
        self.assertEqual((self.qui("cyr")["metier"], self.qui("cyr")["naissance"]["date"]), ("Pêcheur", "1931"))
        e = self.m.journal_lire()["entrees"][0]
        self.assertEqual(e["gestes"][0]["avant"], {"metier": None, "naissance.date": "1930", "biographie": None, "adresses": []})
        self.assertEqual((e["qui"], e["nom"], e["annulee"]), ("essai", "Essai", False))
        self.m.annuler([1], False, "essai", "Essai")
        self.assertEqual(self.lu(), self.base())
        self.assertEqual(self.m.document("famille")[0], (self.donnees / "famille.json").read_bytes())
        self.assertTrue(self.m.journal_lire()["entrees"][1]["annulee"])
        with self.assertRaises(modifs.Refus):
            self.m.annuler([1], False, "essai", "Essai")
        self.assertEqual(self.m.annuler([2], False, "essai", "Essai")["resume"], "Rétablissement : « Cyr Testevuide : métier, date de naissance, biographie, adresses »")
        self.assertEqual(self.qui("cyr")["metier"], "Pêcheur")
        self.assertEqual(len((self.dossier / "journal.jsonl").read_text().splitlines()), 3)

    def test_rien_ne_change(self):
        self.refus(400, P("cyr", nom="Testevuide"))
        self.ecrire(P("cyr", nom="Testevuide", metier="Potier"))
        self.assertEqual(list(self.m.journal_lire()["entrees"][0]["gestes"][0]["champs"]), ["nom", "metier"])
        self.refus(400, E("u002", "elie"))

    def test_relecture_seule_et_ignorer(self):
        self.ecrire(P("cyr", metier="Potier"))
        shutil.copytree(self.dossier, self.donnees / "modifs")
        lecture = modifs.Modifs(self.donnees, None)
        self.assertFalse(lecture.ecriture)
        self.assertIn(b"Potier", lecture.document("famille")[0])
        with self.assertRaises(modifs.Refus):
            lecture.ecrire({"gestes": [P("cyr", metier="X")], "version": 1}, "a", "a")
        sans = modifs.Modifs(self.donnees, None, ignorer=True)
        self.assertEqual(sans.document("famille"), ((self.donnees / "famille.json").read_bytes(), 0))

    def test_nouveau_deploiement_garde_les_changements(self):
        self.ecrire(P("cyr", metier="Potier"), P("gus", metier="Berger"))
        neuve = self.base()
        neuve["personnes"] = [p for p in neuve["personnes"] if p["id"] != "gus"]
        neuve["personnes"][0]["metier"] = "Tanneur"
        (self.donnees / "famille.json").write_text(json.dumps(neuve), "utf-8")
        self.assertEqual((self.qui("aldo")["metier"], self.qui("cyr")["metier"]), ("Tanneur", "Potier"))
        self.assertEqual(self.m.journal_lire()["entrees"][0]["sans_effet"][0]["geste"], 1)

    def test_derniere_ligne_coupee(self):
        self.ecrire(P("cyr", metier="Potier"))
        with open(self.dossier / "journal.jsonl", "ab") as f:
            f.write(b'{"n": 2, "gestes": [{"g": "perso')
        lecteur = modifs.Journal(self.dossier, False)
        self.assertEqual([e["n"] for e in lecteur.entrees()], [1])
        self.ecrire(P("cyr", metier="Tisserand"))
        self.assertEqual(self.qui("cyr")["metier"], "Tisserand")
        self.assertIn(b'"perso', (self.dossier / "journal.rejets").read_bytes())
        self.assertEqual([json.loads(x)["n"] for x in (self.dossier / "journal.jsonl").read_bytes().splitlines()], [1, 2])

    def test_suites_dependantes(self):
        a = self.ecrire(P("+1", True, prenom="Zoé", nom="Testevuide", naissance__date="1963"))
        z = a["ids"]["+1"]
        self.ecrire(E("u002", z))
        self.ecrire(P(z, metier="Potière"))
        self.ecrire(P("gus", metier="Berger"))
        with self.assertRaises(modifs.Refus) as c:
            self.m.annuler([1], False, "essai", "Essai")
        self.assertEqual((c.exception.code, [s["n"] for s in c.exception.plus["suites"]]), (409, [2, 3]))
        r = self.m.annuler([1], True, "essai", "Essai")
        self.assertEqual(r["annulees"], [1, 2, 3])
        self.assertIsNone(self.qui(z))
        self.assertEqual(self.union("u002")["enfants"], ["elie", "fanny"])
        self.assertEqual(self.qui("gus")["metier"], "Berger")
        self.m.annuler([r["n"]], False, "essai", "Essai")
        self.assertEqual((self.union("u002")["enfants"], self.qui(z)["metier"]), (["elie", "fanny", z], "Potière"))

    def test_dependance_d_une_union_neuve(self):
        z = self.ecrire(P("+1", True, prenom="Zoé", nom="Autre"))["ids"]["+1"]
        self.ecrire({"g": "union", "id": "+1", "neuf": True, "champs": {"pere": "gus", "mere": z}}, P("elie", metier="Berger"))
        with self.assertRaises(modifs.Refus) as c:
            self.m.annuler([1], False, "essai", "Essai")
        self.assertEqual([s["n"] for s in c.exception.plus["suites"]], [2])

    def test_chercher_sans_les_accents(self):
        self.ecrire(P("elie", metier="Potier"))
        self.assertEqual([self.m.journal_lire(cible=c)["total"] for c in ("elie", "ÉLIE testev", "eli-zzz", "--")], [1, 1, 0, 0])

    def test_revenir_dit_combien_de_personnes(self):
        self.ecrire(P("+1", True, prenom="Zoé", nom="Testevuide"))
        a = self.m.revenir_apercu(0)
        self.assertEqual((a["personnes"], a["personnes_maintenant"]), (len(FAMILLE["personnes"]), len(FAMILLE["personnes"]) + 1))

    def test_revenir(self):
        self.ecrire(P("cyr", metier="Potier"))
        self.ecrire(P("cyr", metier="Tisserand"))
        self.m.annuler([2], False, "essai", "Essai")       # 3 : revient à Potier
        self.ecrire(P("gus", metier="Berger"))             # 4
        self.m.annuler([1], False, "essai", "Essai")       # 5
        apercu = self.m.revenir_apercu(2)
        self.assertEqual(([e["n"] for e in apercu["entrees"]], [e["n"] for e in apercu["retablies"]]), ([4], [2, 1]))
        self.assertEqual(apercu["compte"]["personnes"], 2)
        self.assertEqual(json.loads(self.m.avant(2))["personnes"][2]["metier"], "Tisserand")
        self.assertEqual(self.m.document("famille")[1], 5)
        with self.assertRaises(modifs.Refus):
            self.m.revenir(2, "essai", "Essai", version=4)
        r = self.m.revenir(2, "essai", "Essai", version=5)
        self.assertEqual(self.lu(), json.loads(self.m.avant(2)))
        self.m.annuler([r["n"]], False, "essai", "Essai")
        self.assertEqual((self.qui("cyr")["metier"], self.qui("gus")["metier"]), (None, "Berger"))
        self.m.revenir(0, "essai", "Essai")
        self.assertEqual(self.lu(), self.base())
        with self.assertRaises(modifs.Refus):
            self.m.revenir(0, "essai", "Essai")

    def test_conflits(self):
        self.ecrire(P("cyr", metier="Potier"))
        self.ecrire(P("cyr", notes="Ajout sans rapport."), v=0)  # un autre champ : pas de conflit
        e = self.refus(409, P("cyr", metier="Berger"), v=0)
        c = e.plus["conflits"][0]
        self.assertEqual((c["champ"], c["avant"], c["maintenant"], c["n"], c["qui"]), ("metier", None, "Potier", 1, "essai"))
        self.assertEqual(e.plus["version"], 2)
        self.refus(400, P("cyr", metier="Potier"), v=0)  # même valeur : rien à faire, pas de conflit
        self.ecrire(P("cyr", metier="Berger"), v=2)
        self.m.annuler([3], False, "essai", "Essai")     # une annulation change aussi la valeur
        e = self.refus(409, P("cyr", metier="Meunier"), v=3)
        self.assertEqual((e.plus["conflits"][0]["avant"], e.plus["conflits"][0]["maintenant"], e.plus["conflits"][0]["n"]), ("Berger", "Potier", 4))
        self.refus(409, P("cyr", metier="X"), v=99)

    def test_conflits_sur_les_liens(self):
        self.ecrire({"g": "retirer", "type": "personne", "id": "gus"})
        self.refus(409, P("gus", metier="Berger"), v=0)
        z = self.ecrire(P("+1", True, prenom="Zoé", nom="Testevuide"))["ids"]["+1"]
        self.ecrire(E("u001", z), v=2, confirme=True)
        self.refus(409, E("u002", z), v=2)  # déjà placée ailleurs entre-temps

    def test_validation(self):
        for g in (P("cyr", celebre="X"), P("cyr", naissance__date="hier"), P("cyr", naissance__date="2999"), P("cyr", sexe="X"),
                  P("cyr", nom="x" * 200), P("cyr", vivant="oui"), P("cyr", sources=[{"url": "javascript:alert(1)", "dit": "x"}]),
                  P("inconnu", metier="X"), {**P("cyr", metier="X"), "avant": {}}, {"g": "effacer", "id": "cyr"}, {"g": ["personne"]},
                  P("+1", True, sexe="M"), {"g": "retirer", "type": "arbre", "id": "cyr"}, P(["cyr"], metier="X"),
                  {"g": "union", "id": "+1", "neuf": True, "champs": {"pere": "gus"}}, {"g": "union", "id": "u001", "champs": {"mere": "aldo"}},
                  P("aldo", deces__date="1890"), {"g": "metier", "id": "cyr", "champs": {"groupe": "air"}},
                  {"g": "honneur", "id": "cyr", "cle": "faux", "champs": {"pour": "x"}}):
            self.refus(400, g)
        self.refus(400, P("cyr", metier="X"), surprise=1)
        with self.assertRaises(modifs.Refus):
            self.m.ecrire({"gestes": [P("cyr", metier="X")]}, "a", "a")
        self.assertEqual(self.m.version(), 0)

    def test_personne_n_est_son_propre_ancetre(self):
        self.refus(400, E("u002", "aldo"))
        self.refus(400, {"g": "union", "id": "+1", "neuf": True, "champs": {"pere": "elie"}}, E("+1", "aldo"))
        self.refus(400, {"g": "union", "id": "u001", "champs": {"pere": "elie"}})

    def test_un_enfant_une_famille_et_entree_atomique(self):
        e = self.refus(400, P("cyr", metier="Potier"), E("u001", "elie"))
        self.assertIn("déjà enfant", e.erreur)
        self.assertEqual((self.m.version(), self.qui("cyr")["metier"]), (0, None))
        self.ecrire(E("u002", "elie", False), E("u001", "elie"), confirme=True)
        self.assertEqual((self.union("u001")["enfants"], self.union("u002")["enfants"]), (["cyr", "elie"], ["fanny"]))
        self.ecrire({"g": "ordre", "union": "u001", "enfants": ["elie", "cyr"]})
        self.assertEqual(self.union("u001")["enfants"], ["elie", "cyr"])

    def test_improbable_demande_confirmation(self):
        g = (P("+1", True, prenom="Zoé", nom="Testevuide", naissance__date="1916"), E("u001", "+1"))
        e = self.refus(409, *g)
        self.assertTrue(e.plus["confirmer"])
        self.assertEqual(e.plus["avertissements"], ["Berthe Fauxnom aurait eu 11 ans à la naissance de Zoé Testevuide."])
        self.assertEqual(self.m.version(), 0)
        self.assertEqual(self.ecrire(*g, confirme=True)["avertissements"], e.plus["avertissements"])
        e = self.refus(409, P("+1", True, prenom="Tard", nom="Testevuide", naissance__date="1980"), E("u001", "+1"))
        self.assertTrue(any("75 ans" in a for a in e.plus["avertissements"]))
        self.assertTrue(any("après la mort d" in a or "après la mort de" in a for a in e.plus["avertissements"]), e.plus)
        self.assertIn("déjà dans l’arbre", self.refus(409, P("+1", True, prenom="Gus", nom="Ailleurs")).plus["avertissements"][0])

    def test_retirer(self):
        self.ecrire({"g": "retirer", "type": "personne", "id": "cyr"})
        self.assertIsNone(self.qui("cyr"))
        self.assertEqual(self.union("u001"), {**self.base()["unions"][0], "enfants": []})
        self.assertEqual((self.union("u002")["pere"], self.union("u002")["enfants"]), (None, ["elie", "fanny"]))
        self.assertEqual(self.lu("vies")["recits"][0]["personnes"], [])
        self.assertEqual((self.lu("vies")["metiers"], self.lu("vies")["honneurs"], self.lu("noms")["personnes"]), ([], [], []))
        self.ecrire({"g": "retirer", "type": "personne", "id": "aldo"})
        self.assertIsNone(self.union("u001"))  # vidée : elle disparaît
        self.m.annuler([2, 1], False, "essai", "Essai")
        self.assertEqual(self.lu(), self.base())
        self.ecrire({"g": "retirer", "type": "union", "id": "u002"}, {"g": "retirer", "type": "recit", "id": "la-barque"})
        self.assertEqual((self.union("u002"), self.lu("vies")["recits"]), (None, []))

    def test_noms_et_armoiries(self):
        self.ecrire({"g": "nom", "nom": "Fauxnom", "champs": {"accroche": "Des meuniers.", "reperes": [["1800", "Un moulin."]]}})
        self.assertEqual([c["nom"] for c in self.lu("noms")["noms"]], ["Testevuide", "Fauxnom"])
        r = self.ecrire({"g": "renommer", "de": "Testevuide", "vers": "Testevide"})
        self.assertEqual(r["resume"], "Nom Testevuide changé en Testevide (4 personnes)")
        self.assertEqual({p["nom"] for p in self.lu()["personnes"] if p["id"] in ("aldo", "cyr", "elie", "fanny")}, {"Testevide"})
        self.assertEqual(self.lu("noms")["noms"][0]["nom"], "Testevide")
        self.assertEqual(self.lu("armes")["armes"][0]["nom"], "Testevide")
        self.assertIn("qui restera", self.refus(409, {"g": "renommer", "de": "Fauxnom", "vers": "Testevide"}).plus["avertissements"][0])
        f = self.m.photo_recevoir(PNG, "grande", "")["fichier"]
        self.ecrire({"g": "armes", "nom": "Testevide", "champs": {"photo": f, "texte": "Nouvelles"}})
        self.assertEqual(self.lu("armes")["armes"], [{"nom": "Testevide", "fichier": f, "source": "Invention", "legende": "Nouvelles", "photo": f}])
        self.assertTrue(self.m.photo_chemin(f, False, False))
        self.ecrire({"g": "armes", "nom": "Testevide", "champs": None})
        self.assertEqual(self.lu("armes")["armes"], [])
        self.assertIsNone(self.m.photo_chemin(f, False, False))
        self.assertTrue(self.m.photo_chemin(f, False, True))
        self.refus(400, {"g": "armes", "nom": "Fauxnom", "champs": {"fichier": "../famille.json"}})

    def test_recits_metiers_honneurs(self):
        r = self.ecrire({"g": "recit", "id": "+1", "neuf": True, "champs": {"titre": "La barque", "texte": "Encore.", "personnes": [{"id": "elie", "role": "Fils"}]}})
        self.assertEqual(r["ids"]["+1"], "la-barque-2")
        cle = self.lu("vies")["honneurs"][0]["cle"]
        r = self.ecrire({"g": "honneur", "id": "cyr", "cle": cle, "champs": {"quoi": "Prix corrigé"}},
                        {"g": "honneur", "id": "elie", "neuf": True, "champs": {"quoi": "Médaille", "famille": "Médaille"}},
                        {"g": "metier", "id": "elie", "champs": {"groupe": "terre", "quoi": "Berger"}},
                        {"g": "metier", "id": "cyr", "champs": None},
                        {"g": "recit", "id": "la-barque", "champs": {"accroche": "Une barque."}})
        v = self.lu("vies")
        self.assertEqual([(h["cle"], h["quoi"]) for h in v["honneurs"]], [(cle, "Prix corrigé"), (r["cles"][0], "Médaille")])
        self.assertEqual(v["metiers"], [{"id": "elie", "groupe": "terre", "quoi": "Berger"}])
        self.assertEqual([x["accroche"] for x in v["recits"]], ["Une barque.", ""])
        self.ecrire({"g": "honneur", "id": "cyr", "cle": cle, "champs": None})
        self.assertEqual(len(self.lu("vies")["honneurs"]), 1)
        self.refus(400, {"g": "recit", "id": "+1", "neuf": True, "champs": {"titre": "Vide", "texte": "x", "personnes": []}})

    def test_pourquoi_ce_nom_et_personnalites(self):
        g = {"g": "raison", "id": "elie", "champs": {"titre": "Pourquoi Testevuide ?", "texte": "Par sa mère.", "sources": [{"titre": "Un acte"}]}}
        self.ecrire(g, {"g": "celebre", "id": "elie", "champs": {"accroche": "Barreur", "faits": [["1920", "Gagne la régate"]]}})
        r = next(x for x in self.lu("noms")["personnes"] if x["id"] == "elie")
        self.assertEqual((r["texte"], r["confiance"], r["sources"][0]["titre"]), ("Par sa mère.", "probable", "Un acte"))
        self.assertEqual(self.lu("personnalites")["personnes"][-1], {"id": "elie", "rang": 3, "faits": [["1920", "Gagne la régate"]], "accroche": "Barreur"})
        n = self.ecrire({"g": "raison", "id": "elie", "champs": {"doutes": "Aucun acte."}})["n"]
        self.assertEqual(next(x for x in self.lu("noms")["personnes"] if x["id"] == "elie")["texte"], "Par sa mère.")
        for faux in ({"texte": ""}, {"texte": None}, {"autre": "x"}, {"confiance": "bof"}):
            self.refus(400, {**g, "champs": faux})
        self.refus(400, {"g": "raison", "id": "aldo", "champs": {"titre": "Sans texte"}})
        self.refus(400, {"g": "celebre", "id": "elie", "champs": {"wiki": "javascript:alert(1)"}})
        self.m.annuler([n], False, "a", "a")
        self.assertNotIn("Aucun acte.", json.dumps(self.lu("noms"), ensure_ascii=False))
        self.ecrire({"g": "raison", "id": "elie", "champs": None}, {"g": "celebre", "id": "elie", "champs": None})
        self.assertNotIn("elie", [x["id"] for x in self.lu("noms")["personnes"] + self.lu("personnalites")["personnes"]])

    def test_photos(self):
        f, g = (self.m.photo_recevoir(x, "grande", "")["fichier"] for x in (PNG, JPEG))
        self.assertEqual((f, g), (hashlib.sha256(PNG).hexdigest() + ".png", hashlib.sha256(JPEG).hexdigest() + ".jpg"))
        self.assertIsNone(self.m.photo_chemin(f, False, True))  # pas encore nommée par le journal
        self.assertEqual(self.m.photo_recevoir(JPEG, "petite", f), {"fichier": f})
        for donnees, taille, pour in ((b"<svg onload=alert(1)>", "grande", ""), (b"GIF89a.........", "grande", ""), (PNG, "petite", ""),
                                      (PNG, "petite", "0" * 64 + ".png"), (PNG, "petite", "../../journal.jsonl"), (PNG, "moyenne", "")):
            with self.assertRaises(modifs.Refus):
                self.m.photo_recevoir(donnees, taille, pour)

        def vues():
            return [(x["fichier"], x["principale"]) for x in self.lu().get("photos", {}).get("cyr", [])]

        def geste(action, fichier, **plus):
            return {"g": "photo", "id": "cyr", "action": action, "fichier": fichier, **plus}

        self.refus(400, geste("ajouter", "0" * 64 + ".png"))
        self.ecrire(geste("ajouter", f, champs={"legende": "Au port", "annee": "1951"}))
        self.ecrire(geste("ajouter", g))
        self.assertEqual(vues(), [(f, False), (g, True)])
        self.ecrire(geste("principale", f))
        self.assertEqual(vues(), [(f, True), (g, False)])
        self.ecrire(geste("masquer", f))
        self.assertEqual(vues(), [(g, True)])
        self.assertIsNone(self.m.photo_chemin(f, False, False))
        self.assertTrue(self.m.photo_chemin(f, False, True))
        self.assertEqual([x["masquee"] for x in self.m.photos_de("cyr")["photos"]], [True, False])
        self.ecrire(geste("ajouter", f, principale=False))
        self.assertEqual(vues(), [(f, True), (g, False)])  # elle retrouve la place qu'elle avait
        self.ecrire(geste("legender", f, champs={"legende": "Le port"}))
        self.assertEqual(self.lu()["photos"]["cyr"][0]["legende"], "Le port")
        self.assertEqual(self.m.photo_chemin(f, True, False).parent.name, "petit")
        self.assertEqual(self.m.photo_chemin(g, True, False).parent.name, "photos")  # pas de vignette : la grande
        self.m.revenir(0, "essai", "Essai")
        self.assertNotIn("photos", self.lu())
        self.assertTrue((self.dossier / "photos" / f).is_file())

    def test_ecritures_simultanees(self):
        resultats = []

        def un(i, geste):
            try:
                resultats.append(self.m.ecrire({"gestes": [geste], "version": 0}, f"q{i}", "q")["n"])
            except modifs.Refus as r:
                resultats.append(-r.code)

        def lancer(gestes):
            fils = [threading.Thread(target=un, args=(i, g)) for i, g in enumerate(gestes)]
            for f in fils:
                f.start()
            for f in fils:
                f.join()

        lancer([P("+1", True, prenom=f"Personne{i}", nom="Autre") for i in range(12)])
        self.assertEqual(sorted(resultats), list(range(1, 13)))
        resultats.clear()
        lancer([P("cyr", metier=f"Métier {i}") for i in range(8)])
        self.assertEqual(sorted(resultats), [-409] * 7 + [13])
        self.assertEqual([json.loads(x)["n"] for x in (self.dossier / "journal.jsonl").read_bytes().splitlines()], list(range(1, 14)))


# ---------------------------------------------------------------- par HTTP

class Serveur:
    """serveur.py ou comptes.py, lancé comme dans le conteneur."""

    def __init__(self, chemin: Path, env: dict, args=("0",)):
        propre = {k: v for k, v in os.environ.items() if not k.startswith(("GENEALOGIE_", "COMPTES_", "KEYCLOAK_"))}
        self.erreurs = tempfile.TemporaryFile()
        self.p = subprocess.Popen([sys.executable, "-I", "-B", str(chemin), *args], env={**propre, **env},
                                  stdout=subprocess.PIPE, stderr=self.erreurs)
        ligne = self.p.stdout.readline().decode()
        if not ligne:
            self.erreurs.seek(0)
            raise RuntimeError(self.erreurs.read().decode())
        self.port = int(ligne.replace("/", " ").split()[-1].rsplit(":", 1)[-1])
        self.hote = env.get("GENEALOGIE_HOTE") or f"127.0.0.1:{self.port}"
        self.site = f"https://{self.hote}" if "GENEALOGIE_HOTE" in env else f"http://{self.hote}"

    def journal(self) -> str:
        self.erreurs.seek(0)
        return self.erreurs.read().decode()

    def fermer(self):
        if self.erreurs.closed:
            return
        self.p.terminate()
        self.p.wait(5)
        self.p.stdout.close()
        self.erreurs.close()

    def demander(self, methode, chemin, corps=None, entetes=()):
        c = HTTPConnection("127.0.0.1", self.port, timeout=20)
        c.putrequest(methode, chemin, skip_host=True, skip_accept_encoding=True)
        entetes = list(entetes.items() if isinstance(entetes, dict) else entetes)
        if not any(k.lower() == "host" for k, _ in entetes):
            entetes.append(("Host", self.hote))
        for k, v in entetes:
            c.putheader(k, v)
        if corps is not None and not any(k.lower() in ("content-length", "transfer-encoding") for k, _ in entetes):
            c.putheader("Content-Length", str(len(corps)))
        c.endheaders(corps)
        r = c.getresponse()
        octets = r.read()
        c.close()
        return r.status, {k.lower(): v for k, v in r.getheaders()}, octets

    def ecrire(self, chemin, d=None, entetes=(), corps=None, sans=(), genre="application/json"):
        base = {"Origin": self.site, "X-Genealogie": "1", "Content-Type": genre}
        for k in sans:
            del base[k]
        corps = json.dumps(d).encode() if corps is None else corps
        s, _, o = self.demander("POST", chemin, corps, [*base.items(), *(entetes.items() if isinstance(entetes, dict) else entetes)])
        return s, json.loads(o)

    def lire(self, chemin, entetes=()):
        s, _, o = self.demander("GET", chemin, entetes=entetes)
        return s, json.loads(o)


class AvecServeur(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="modifs-http-"))
        self.addCleanup(shutil.rmtree, self.tmp, True)
        projet(self.tmp / "p")
        self.cartes = self.tmp / "p" / "cartes"
        (self.cartes / "fonts" / "Geist Regular").mkdir(parents=True)
        self.octets = bytes(range(256)) * 1000
        (self.cartes / "monde.pmtiles").write_bytes(self.octets)
        (self.cartes / "fonts" / "Geist Regular" / "0-255.pbf").write_bytes(b"glyphes")
        (self.cartes / ".secret.json").write_text("{}")
        (self.tmp / "p" / "secret.json").write_text("{}")
        (self.cartes / "lien.json").symlink_to(self.tmp / "p" / "secret.json")
        self.dossier = self.tmp / "ecrit"

    def lancer(self, **env):
        s = Serveur(self.tmp / "p" / "maquettes" / "serveur.py", env)
        self.addCleanup(s.fermer)
        return s


ADMIN = {"X-Forwarded-Preferred-Username": "chef", "X-Forwarded-User": "abc-123", "X-Forwarded-Email": "chef@exemple.invalid",
         "X-Forwarded-Groups": "role:genealogie-user,role:genealogie-admin"}


class Http(AvecServeur):
    def test_en_local(self):
        s = self.lancer(GENEALOGIE_MODIFS=str(self.dossier))
        self.assertEqual(s.lire("/api/moi"), (200, {"utilisateur": "local", "nom": "local", "admin": True, "modifiable": True, "version": 0}))
        code, entetes, octets = s.demander("GET", "/donnees/famille.json")
        self.assertEqual((code, octets, entetes["x-genealogie-version"], entetes["cache-control"]),
                         (200, (self.tmp / "p" / "donnees" / "famille.json").read_bytes(), "0", "no-store"))
        self.assertIn("img-src 'self' data: blob:", s.demander("GET", "/")[1]["content-security-policy"])
        code, r = s.ecrire("/api/modifs", {"version": 0, "gestes": [P("cyr", metier="Potier")]})
        self.assertEqual((code, r["n"]), (200, 1))
        self.assertIn(b"Potier", s.demander("GET", "/donnees/famille.json")[2])
        self.assertEqual(s.lire("/api/journal?cible=cyr")[1]["entrees"][0]["resume"], "Métier de Cyr Testevuide")
        self.assertEqual(s.lire("/api/journal?cible=testevuide&qui=local")[1]["total"], 1)
        self.assertEqual(s.lire("/api/journal?qui=autre")[1]["total"], 0)
        self.assertIsNone(s.lire("/api/avant?n=0")[1]["personnes"][2]["metier"])
        self.assertEqual(s.lire("/api/revenir?n=0")[1]["compte"]["entrees"], 1)
        self.assertEqual(s.ecrire("/api/revenir", {"n": 0, "version": 1})[1]["n"], 2)
        self.assertEqual(s.ecrire("/api/annuler", {"ns": [2]})[1]["annulees"], [2])
        self.assertEqual(s.lire("/api/photos?id=cyr"), (200, {"id": "cyr", "photos": []}))
        self.assertEqual(s.lire("/api/comptes"), (200, {"disponible": False, "mode": "none"}))
        self.assertEqual(s.ecrire("/api/comptes", {})[0], 404)
        for chemin, code in (("/api/rien", 404), ("/api/avant?n=99", 404), ("/api/avant?n=x", 400), ("/api/modifs", 405), ("/api/photos?id=zz", 404)):
            recu, d = s.lire(chemin)
            self.assertEqual((recu, list(d)[0]), (code, "erreur"), chemin)
        self.assertEqual(s.demander("PUT", "/api/modifs")[0], 405)
        self.assertEqual(s.demander("GET", "/modifs.py")[0], 404)
        self.assertNotIn("Testevuide", s.journal())
        self.assertNotIn("Potier", s.journal())

    def test_sans_dossier(self):
        s = self.lancer(GENEALOGIE_MODIFS="lecture")
        self.assertEqual(s.lire("/api/moi")[1], {"utilisateur": "local", "nom": "local", "admin": False, "modifiable": False, "version": 0})
        self.assertEqual(s.ecrire("/api/modifs", {"version": 0, "gestes": [P("cyr", metier="X")]})[0], 403)
        self.assertEqual(s.lire("/api/journal")[0], 403)

    def test_local_ecriture_par_defaut(self):
        s = self.lancer()
        self.assertEqual(s.lire("/api/moi")[1], {"utilisateur": "local", "nom": "local", "admin": True, "modifiable": True, "version": 0})

    def test_en_tetes_forges(self):
        s = self.lancer(GENEALOGIE_HOTE="genealogie.exemple.invalid", GENEALOGIE_ECOUTE="127.0.0.1", GENEALOGIE_MODIFS=str(self.dossier))
        geste = {"version": 0, "gestes": [P("cyr", metier="Potier")]}
        sans = lambda *k: [(a, b) for a, b in ADMIN.items() if a not in k]
        faux = [
            [], sans("X-Forwarded-Groups"), sans("X-Forwarded-Preferred-Username"),
            [*ADMIN.items(), ("X-Forwarded-Groups", "role:genealogie-admin")],
            [*ADMIN.items(), ("x-forwarded-preferred-username", "autre")],
            [*ADMIN.items(), ("X-Forwarded-Email", "autre@exemple.invalid")],
            [*sans("X-Forwarded-Groups"), ("X-Forwarded-Groups", "role:genealogie-user")],
            [*sans("X-Forwarded-Groups"), ("X-Forwarded-Groups", "role:genealogie-admin-bis,genealogie-admin,role:x:genealogie-admin")],
            [*sans("X-Forwarded-Groups"), ("X_Forwarded_Groups", "role:genealogie-admin")],
        ]
        for entetes in faux:
            self.assertFalse(s.lire("/api/moi", entetes)[1]["modifiable"], entetes)
            for chemin in ("/api/journal", "/api/revenir?n=0", "/api/avant?n=0", "/api/comptes", "/api/photos?id=cyr"):
                self.assertEqual(s.lire(chemin, entetes)[0], 403, (chemin, entetes))
            for chemin in ("/api/modifs", "/api/annuler", "/api/revenir", "/api/comptes", "/api/comptes/x/mot-de-passe", "/api/acces"):
                self.assertEqual(s.ecrire(chemin, geste, entetes)[0], 403, (chemin, entetes))
            proche = dict(entetes).get("X-Forwarded-Groups") == "role:genealogie-user"  # un proche peut envoyer une photo à proposer
            self.assertEqual(s.ecrire("/api/photos", entetes=entetes, corps=PNG, genre="image/png")[0], 400 if proche and len(entetes) == len(dict(entetes)) else 403, entetes)  # 400 : il manque X-Taille
        self.assertEqual(s.lire("/api/moi", ADMIN)[1], {"utilisateur": "chef", "nom": "chef", "admin": True, "modifiable": True, "version": 0, "auth": "keycloak"})
        self.assertEqual(s.ecrire("/api/modifs", geste, ADMIN)[0], 200)
        self.assertEqual(s.lire("/api/journal", ADMIN)[1]["entrees"][0]["qui"], "chef")
        self.assertEqual(s.demander("GET", "/donnees/famille.json", entetes=[("Host", "autre.exemple.invalid")])[0], 403)
        self.assertEqual(s.demander("POST", "/api/modifs", b"{}", [("Host", f"127.0.0.1:{s.port}")])[0], 403)
        entetes = s.demander("GET", "/donnees/famille.json")[1]
        self.assertEqual(entetes["cache-control"], "private, no-store, no-transform")
        self.assertEqual(s.demander("GET", "/api/moi")[1]["cache-control"], "private, no-store, no-transform")

    def test_ecritures_venues_d_ailleurs(self):
        s = self.lancer(GENEALOGIE_MODIFS=str(self.dossier))
        d = {"version": 0, "gestes": [P("cyr", metier="Potier")]}
        for quoi in (dict(sans=("Origin",)), dict(sans=("X-Genealogie",)), dict(sans=("Origin",), entetes={"Origin": "https://ailleurs.invalid"}),
                     dict(sans=("Origin",), entetes={"Origin": "null"}), dict(entetes={"Origin": "https://ailleurs.invalid"}),
                     dict(entetes={"Sec-Fetch-Site": "cross-site"}), dict(entetes={"Sec-Fetch-Site": "same-site"})):
            self.assertEqual(s.ecrire("/api/modifs", d, **quoi)[0], 403, quoi)
        for genre in ("text/plain", "application/x-www-form-urlencoded", "multipart/form-data"):
            self.assertEqual(s.ecrire("/api/modifs", d, genre=genre)[0], 400, genre)
        self.assertEqual(s.ecrire("/api/modifs", corps=b"{", genre="application/json")[0], 400)
        self.assertEqual(s.ecrire("/api/modifs", corps=b"[" * 100000)[0], 400)
        self.assertEqual(s.ecrire("/api/modifs", corps=b"x" * 1_100_000)[0], 413)
        self.assertEqual(s.ecrire("/api/modifs", corps=b"0\r\n\r\n", entetes={"Transfer-Encoding": "chunked"})[0], 400)
        self.assertEqual(s.lire("/api/moi")[1]["version"], 0)
        self.assertEqual(s.ecrire("/api/modifs", d, entetes={"Sec-Fetch-Site": "same-origin"})[0], 200)
        self.assertEqual(s.demander("OPTIONS", "/api/modifs")[0], 405)

    def test_photos(self):
        s = self.lancer(GENEALOGIE_MODIFS=str(self.dossier))
        envoyer = lambda o, genre="image/png", **e: s.ecrire("/api/photos", corps=o, genre=genre, entetes={k.replace("_", "-"): v for k, v in e.items()})
        code, r = envoyer(PNG, X_Taille="grande")
        f = r["fichier"]
        self.assertEqual((code, f), (200, hashlib.sha256(PNG).hexdigest() + ".png"))
        self.assertEqual(envoyer(JPEG, "image/jpeg", X_Taille="petite", X_Pour=f), (200, {"fichier": f}))
        self.assertEqual(envoyer(b"<html>", X_Taille="grande")[0], 400)
        self.assertEqual(envoyer(PNG, "image/svg+xml", X_Taille="grande")[0], 400)
        self.assertEqual(envoyer(PNG + b"0" * (12 * 1024 * 1024), X_Taille="grande")[0], 413)
        self.assertEqual(s.demander("GET", f"/donnees/photos/{f}")[0], 404)  # le journal ne la nomme pas encore
        s.ecrire("/api/modifs", {"version": 0, "gestes": [{"g": "photo", "id": "cyr", "action": "ajouter", "fichier": f}]})
        code, entetes, octets = s.demander("GET", f"/donnees/photos/{f}")
        self.assertEqual((code, entetes["content-type"], octets, entetes["x-content-type-options"]), (200, "image/png", PNG, "nosniff"))
        code, entetes, octets = s.demander("GET", f"/donnees/photos/petit/{f}")
        self.assertEqual((code, entetes["content-type"], octets), (200, "image/jpeg", JPEG))
        for chemin in ("/donnees/photos/../famille.json", f"/donnees/photos/petit/petit/{f}", "/donnees/photos/", "/donnees/photos/journal.jsonl",
                       f"/donnees/photos/%2e%2e/{f}", f"/donnees/photos/x/{f}", "/donnees/modifs/journal.jsonl", "/donnees/armes/" + "0" * 64 + ".png"):
            self.assertEqual(s.demander("GET", chemin)[0], 404, chemin)
        s.ecrire("/api/modifs", {"version": 1, "gestes": [{"g": "armes", "nom": "Testevuide", "champs": {"photo": f}}]})
        self.assertEqual(s.demander("GET", f"/donnees/armes/{f}")[2], PNG)
        self.assertEqual(s.demander("GET", "/donnees/armes/testevuide.png")[0], 200)
        code, entetes, octets = s.demander("GET", "/donnees/maisons/manoir.jpg")
        self.assertEqual((code, entetes["content-type"], octets, entetes["x-content-type-options"]), (200, "image/jpeg", JPEG, "nosniff"))
        for chemin in ("/donnees/maisons/cache.jpg", "/donnees/maisons/../vies.json", "/donnees/maisons/%2e%2e/vies.json",
                       "/donnees/maisons/a/manoir.jpg", "/donnees/maisons/petit/cache.jpg", "/donnees/maisons/petit/petit/manoir.jpg", "/donnees/maisons/petit/../vies.json", "/donnees/maisons/.cache.jpg", "/donnees/maisons/Manoir.jpg", "/donnees/maisons/manoir.png"):
            self.assertEqual(s.demander("GET", chemin)[0], 404, chemin)

    def test_maisons_en_ligne(self):
        s = self.lancer(GENEALOGIE_HOTE="genealogie.exemple.invalid", GENEALOGIE_ECOUTE="127.0.0.1")
        code, entetes, octets = s.demander("GET", "/donnees/maisons/manoir.jpg")
        self.assertEqual((code, entetes["content-type"], entetes["cache-control"], octets),
                         (200, "image/jpeg", "private, max-age=900, no-transform", JPEG))
        self.assertEqual(s.demander("GET", "/donnees/maisons/cache.jpg")[0], 404)
        self.assertEqual(s.demander("GET", "/donnees/maisons/manoir.jpg", entetes=[("Host", "autre.exemple.invalid")])[0], 403)

    def test_morceaux_de_carte(self):
        s = self.lancer()
        total = len(self.octets)

        def morceau(plage, **plus):
            return s.demander("GET", "/cartes/monde.pmtiles", entetes={"Range": plage, **plus})

        code, e, o = s.demander("GET", "/cartes/monde.pmtiles")
        self.assertEqual((code, o, e["accept-ranges"], e["cache-control"]), (200, self.octets, "bytes", "private, max-age=604800"))
        for plage, debut, fin in (("bytes=0-15", 0, 15), ("bytes=100-", 100, total - 1), ("bytes=-10", total - 10, total - 1),
                                  ("bytes=255990-999999999", 255990, total - 1), ("bytes=-999999999", 0, total - 1)):
            code, e, o = morceau(plage)
            self.assertEqual((code, o, e["content-range"], int(e["content-length"])), (206, self.octets[debut:fin + 1], f"bytes {debut}-{fin}/{total}", fin - debut + 1), plage)
        for plage in (f"bytes={total}-", "bytes=999999999-", "bytes=-0"):
            code, e, o = morceau(plage)
            self.assertEqual((code, o, e["content-range"]), (416, b"", f"bytes */{total}"), plage)
        for plage in ("bytes=9-3", "bytes=0-1,4-5", "octets=0-1", "bytes=-", "bytes=a-b"):
            self.assertEqual(morceau(plage)[0], 200, plage)
        marque = morceau("bytes=0-1")[1]["etag"]
        self.assertEqual(morceau("bytes=0-1", **{"If-Range": marque})[0], 206)
        self.assertEqual(morceau("bytes=0-1", **{"If-Range": '"vieux"'})[0], 200)
        code, e, o = s.demander("HEAD", "/cartes/monde.pmtiles")
        self.assertEqual((code, o, int(e["content-length"])), (200, b"", total))
        self.assertEqual(s.demander("GET", "/cartes/fonts/Geist%20Regular/0-255.pbf")[2], b"glyphes")
        for chemin in ("/cartes/", "/cartes/.secret.json", "/cartes/lien.json", "/cartes/../secret.json", "/cartes/%2e%2e/secret.json",
                       "/cartes/fonts/../../secret.json", "/cartes//etc/hosts", "/cartes/fonts", "/cartes/a/b/c/d/e.json", "/cartes/monde.pmtiles%00.png"):
            self.assertEqual(s.demander("GET", chemin)[0], 404, chemin)


# ---------------------------------------------------------------- un faux Keycloak

IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1"
MACCHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"


class Horloge:
    def __init__(self):
        self.t = time.time() - 40 * 86400

    def __call__(self):
        return self.t

    def passer(self, minutes):
        self.t += minutes * 60


class Venues(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="visites-"))
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.h = Horloge()
        self.fichier = self.tmp / "connexions.jsonl"

    def ouvrir(self, **plus):
        return visites.Visites(self.tmp, horloge=self.h, **plus)

    def test_appareils(self):
        for agent, dit in ((IPHONE, "iPhone, Safari"), (MACCHROME, "Mac, Chrome"),
                           ("Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36", "Android, Chrome"),
                           ("Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/140 Safari/537.36 Edg/140", "Windows, Edge"),
                           ("Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0", "Linux, Firefox"),
                           ("Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 CriOS/140 Mobile/15E148", "iPad, Chrome"),
                           ("curl/8", "Appareil inconnu"), (None, "Appareil inconnu")):
            self.assertEqual(visites.appareil(agent), dit, agent)

    def test_regroupement(self):
        v = self.ouvrir()
        v.noter("zoe", "zoe", IPHONE)
        for _ in range(3):  # trente minutes pile ne coupent pas
            self.h.passer(30)
            v.noter("Zoe", "Zoe", IPHONE, vues=2)
        v.noter("yann", "yann", MACCHROME)
        self.h.passer(10)
        v.noter("zoe", "zoe", MACCHROME)
        self.h.passer(31)
        v.noter("zoe", "zoe", IPHONE)
        r = v.lire(graphe=True)
        self.assertEqual([(x["qui"].lower(), x["vues"], x["appareils"]) for x in r["visites"]],
                         [("zoe", 0, ["iPhone, Safari"]), ("yann", 0, ["Mac, Chrome"]), ("zoe", 6, ["iPhone, Safari", "Mac, Chrome"])])
        self.assertEqual((r["total"], r["suite"], len(r["debuts"])), (3, False, 3))
        self.assertEqual({p["qui"].lower(): p["visites"] for p in r["personnes"]}, {"zoe": 2, "yann": 1})
        duree = lambda x: visites.datetime.fromisoformat(x["fin"]).timestamp() - visites.datetime.fromisoformat(x["debut"]).timestamp()
        self.assertAlmostEqual(duree(r["visites"][-1]), 100 * 60, delta=2)

    def test_pages_et_personne(self):
        v = self.ouvrir()
        for i in range(7):
            v.noter("zoe" if i % 2 else "yann", "", "")
            self.h.passer(45)
        r = v.lire(nombre=3)
        self.assertEqual(([x["n"] for x in r["visites"]], r["suite"], r["total"]), ([7, 6, 5], True, 7))
        r = v.lire(avant=5, nombre=50)
        self.assertEqual(([x["n"] for x in r["visites"]], r["suite"]), ([4, 3, 2, 1], False))
        r = v.lire(qui="ZOE", nombre=2)
        self.assertEqual(([x["qui"] for x in r["visites"]], r["total"], r["suite"], len(r["personnes"])), (["zoe", "zoe"], 3, True, 2))

    def test_ecriture_redemarrage_et_ligne_coupee(self):
        v = self.ouvrir()
        v.noter("zoe", "zoe", IPHONE, vues=1)
        self.assertFalse(self.fichier.exists())  # rien sur le disque pendant une demande
        v.vider()
        self.assertEqual((len(self.fichier.read_text().splitlines()), self.fichier.stat().st_mode & 0o777), (1, 0o600))
        self.h.passer(0.3)
        v.noter("zoe", "zoe", IPHONE, vues=1)
        v.vider()  # moins d'une minute après : rien
        self.assertEqual(len(self.fichier.read_text().splitlines()), 1)
        self.h.passer(1)
        v.vider()
        self.assertEqual(len(self.fichier.read_text().splitlines()), 2)
        v.noter("zoe", "zoe", IPHONE, vues=3)
        v.fermer()  # à l'arrêt, tout part
        with open(self.fichier, "ab") as f:
            f.write(b'{"id":"abc","qui":"coup')
        self.h.passer(5)
        w = self.ouvrir()
        self.assertEqual([(x["qui"], x["vues"]) for x in w.lire()["visites"]], [("zoe", 5)])
        w.noter("zoe", "zoe", IPHONE, vues=1)  # la même visite continue, sans doublon
        w.noter("yann", "yann", IPHONE)
        w.vider(tout=True)
        x = self.ouvrir()
        self.assertEqual([(a["qui"], a["vues"], a["n"]) for a in x.lire()["visites"]], [("yann", 0, 2), ("zoe", 6, 1)])
        self.assertNotIn("Mozilla", self.fichier.read_text())
        self.assertEqual(sorted(json.loads(self.fichier.read_text().splitlines()[0])), ["appareils", "debut", "fin", "id", "nom", "qui", "vues"])

    def test_fichier_abime_et_disque_refuse(self):
        self.fichier.write_bytes(b'n\xff\n[1]\n{"id":"a","qui":"zoe","debut":"hier","fin":"hier"}\nnull\n')
        v = self.ouvrir()
        self.assertEqual(v.lire()["total"], 0)
        self.fichier.unlink()
        self.fichier.mkdir()  # un disque qui refuse
        v.noter("zoe", "zoe", IPHONE)
        v.vider()
        self.fichier.rmdir()
        v.vider()
        self.assertEqual(self.ouvrir().lire()["total"], 1)
        visites.Visites(None).noter("zoe", "zoe", IPHONE)
        lecture = visites.Visites(self.tmp, enregistrer=False)
        lecture.noter("yann", "yann", IPHONE)
        self.assertEqual((lecture.lire()["total"], lecture.lire()["enregistre"]), (1, False))

    def test_temps_passe(self):
        v = self.ouvrir()
        for jours, minutes in ((40, 10), (0, 5)):
            v.noter("zoe", "zoe", IPHONE, vues=2)
            for _ in range(minutes):
                self.h.passer(1)
                v.noter("zoe", "zoe", IPHONE)
            self.h.passer(jours * 1440)
        attendu = (2, 900, [1, 300], 4, ["iPhone, Safari"])
        lu = lambda: next(tuple(p[k] for k in ("visites", "duree", "mois", "vues", "appareils")) for p in v.lire()["personnes"])
        self.assertEqual(lu(), attendu)
        v.vider(tout=True)
        v._oublier()  # sortie de la mémoire, une visite compte toujours dans le total
        self.assertEqual(lu(), attendu)

    def test_les_plus_anciennes_restent_comptees(self):
        ancien, visites.EN_MEMOIRE = visites.EN_MEMOIRE, 5
        self.addCleanup(setattr, visites, "EN_MEMOIRE", ancien)
        v = self.ouvrir()
        for _ in range(12):
            v.noter("zoe", "zoe", IPHONE)
            v.vider(tout=True)
            self.h.passer(60)
        for lu in (v.lire(), self.ouvrir().lire()):
            self.assertEqual((lu["total"], lu["personnes"][0]["visites"]), (5, 12))

    def test_en_meme_temps(self):
        v = self.ouvrir()

        def venir(i):
            for _ in range(300):
                v.noter(f"gens{i % 4}", "", IPHONE, vues=1)

        def ecrire():
            for _ in range(30):
                v.vider(tout=True)
                v.lire(graphe=True)

        fils = [threading.Thread(target=venir, args=(i,)) for i in range(8)] + [threading.Thread(target=ecrire)]
        for f in fils:
            f.start()
        for f in fils:
            f.join()
        v.fermer()
        r = self.ouvrir().lire()
        self.assertEqual((r["total"], sorted(x["vues"] for x in r["visites"])), (4, [600] * 4))


class VenuesEnLigne(AvecServeur):
    HOTE = "genealogie.exemple.invalid"
    ZOE = {"X-Forwarded-Preferred-Username": "zoe.testevuide", "X-Forwarded-User": "u-2", "X-Forwarded-Email": "z@exemple.invalid",
           "X-Forwarded-Groups": "role:genealogie-user", "User-Agent": IPHONE, "X-Forwarded-For": "203.0.113.7"}

    def en_ligne(self):
        return self.lancer(GENEALOGIE_HOTE=self.HOTE, GENEALOGIE_ECOUTE="127.0.0.1", GENEALOGIE_MODIFS=str(self.dossier))

    def signaler(self, s, entetes, d=None, **plus):
        return s.ecrire("/api/presence", {"vues": 3} if d is None else d, entetes, **plus)[0]

    def test_qui_compte(self):
        s = self.en_ligne()
        s.demander("GET", "/", entetes=self.ZOE)
        s.demander("GET", "/donnees/famille.json", entetes=self.ZOE)
        s.demander("GET", "/")  # sans connexion
        s.demander("GET", "/robots.txt", entetes={**ADMIN})
        for faux in ([*self.ZOE.items(), ("X-Forwarded-Preferred-Username", "autre")], [*self.ZOE.items(), ("X-Forwarded-Email", "autre@exemple.invalid")]):
            s.demander("GET", "/", entetes=faux)
            self.assertEqual(self.signaler(s, faux), 200)
        self.assertEqual(self.signaler(s, self.ZOE), 200)
        self.assertEqual(self.signaler(s, self.ZOE, {"vues": 10 ** 9}), 200)
        self.assertEqual(self.signaler(s, self.ZOE, {"vues": "x"}), 200)
        self.assertEqual(self.signaler(s, self.ZOE, {}), 400)
        self.assertEqual(self.signaler(s, self.ZOE, sans=("Origin",)), 403)
        self.assertEqual(self.signaler(s, self.ZOE, sans=("X-Genealogie",)), 403)
        self.assertEqual(s.demander("GET", "/api/presence", entetes=ADMIN)[0], 405)
        r = s.lire("/api/visites?graphe=1", ADMIN)[1]
        self.assertEqual([(x["qui"], x["vues"], x["appareils"]) for x in r["visites"]],
                         [("chef", 0, ["Appareil inconnu"]), ("zoe.testevuide", 503, ["iPhone, Safari"])])
        self.assertTrue(r["enregistre"])
        self.assertEqual(s.lire("/api/visites?qui=chef&nombre=1", ADMIN)[1]["total"], 1)
        self.assertEqual(s.lire("/api/moi", ADMIN)[1]["version"], 0)

        # pour les autres, rien
        sans = [(a, b) for a, b in ADMIN.items() if a != "X-Forwarded-Groups"]
        for entetes in ([], self.ZOE, sans, [*ADMIN.items(), ("X-Forwarded-Groups", "role:genealogie-admin")],
                        [*ADMIN.items(), ("X-Forwarded-Email", "autre@exemple.invalid")]):
            self.assertEqual(s.lire("/api/visites", entetes)[0], 403, entetes)
        s.fermer()  # arrêt du conteneur : ce qui est en mémoire est écrit
        fichier = self.dossier / "connexions.jsonl"
        texte = fichier.read_text("utf-8")
        self.assertEqual(fichier.stat().st_mode & 0o777, 0o600)
        self.assertIn("zoe.testevuide", texte)
        for interdit in ("203.0.113.7", "Mozilla", "exemple.invalid", "famille.json"):
            self.assertNotIn(interdit, texte)

        # aucune adresse ne le donne, et après un redémarrage la visite continue
        s = self.en_ligne()
        for chemin in ("/connexions.jsonl", "/donnees/connexions.jsonl", "/donnees/modifs/connexions.jsonl", "/donnees/photos/connexions.jsonl",
                       "/cartes/connexions.jsonl", "/donnees/sources/connexions.jsonl", "/maquettes/../../ecrit/connexions.jsonl",
                       "/%2e%2e/%2e%2e/ecrit/connexions.jsonl", "/donnees/armes/..%2f..%2f..%2fecrit%2fconnexions.jsonl", str(fichier)):
            code, _, corps = s.demander("GET", chemin, entetes=ADMIN)
            self.assertEqual((code, b"zoe" in corps), (404, False), chemin)
        s.demander("GET", "/", entetes=self.ZOE)
        r = s.lire("/api/visites?qui=zoe.testevuide", ADMIN)[1]
        self.assertEqual((r["total"], r["visites"][0]["vues"]), (1, 503))

    def test_compte_coupe_et_en_local(self):
        self.dossier.mkdir()
        (self.dossier / "comptes.jsonl").write_text('{"action":"bloquer","identifiant":"zoe.testevuide"}\n')
        s = self.en_ligne()
        self.assertEqual(s.demander("GET", "/", entetes=self.ZOE)[0], 403)
        self.assertEqual(s.lire("/api/visites", ADMIN)[1]["visites"][0]["qui"], "chef")
        self.assertEqual(s.lire("/api/visites", ADMIN)[1]["total"], 1)
        s.fermer()
        (self.dossier / "connexions.jsonl").unlink()
        ici = self.lancer(GENEALOGIE_MODIFS=str(self.dossier))
        ici.demander("GET", "/", entetes=self.ZOE)
        self.assertEqual(self.signaler(ici, {}), 200)
        r = ici.lire("/api/visites")[1]
        self.assertEqual((r["total"], r["enregistre"]), (0, False))
        ici.fermer()
        self.assertFalse((self.dossier / "connexions.jsonl").exists())


def proche(qui):
    return {"X-Forwarded-Preferred-Username": qui, "X-Forwarded-User": f"u-{qui}", "X-Forwarded-Email": f"{qui}@exemple.invalid",
            "X-Forwarded-Groups": "role:genealogie-user"}


class Propositions(AvecServeur):
    HOTE = "genealogie.exemple.invalid"
    ZOE, YANN = proche("zoe"), proche("yann")

    def setUp(self):
        super().setUp()
        self.s = self.en_ligne()

    def en_ligne(self):
        return self.lancer(GENEALOGIE_HOTE=self.HOTE, GENEALOGIE_ECOUTE="127.0.0.1", GENEALOGIE_MODIFS=str(self.dossier))

    def famille(self, entetes=()):
        s, h, o = self.s.demander("GET", "/donnees/famille.json", entetes=entetes)
        self.assertEqual(s, 200)
        return json.loads(o), int(h["x-genealogie-version"])

    def gens(self, entetes, ident):
        return next((p for p in self.famille(entetes)[0]["personnes"] if p["id"] == ident), None)

    def proposer(self, qui, *gestes, attendu=200, **plus):
        code, r = self.s.ecrire("/api/propositions", {"gestes": list(gestes), "version": self.famille(qui)[1], "confirme": True, **plus}, qui)
        self.assertEqual(code, attendu, r)
        return r

    def decider(self, action, *ids, attendu=200, **plus):
        code, r = self.s.ecrire("/api/propositions/decider", {"action": action, "ids": list(ids), **plus}, ADMIN)
        self.assertEqual(code, attendu, r)
        return r

    def a_voir(self):
        return self.s.lire("/api/propositions", ADMIN)[1]["propositions"]

    def corriger(self, **champs):
        code, r = self.s.ecrire("/api/modifs", {"gestes": [P("cyr", **champs)], "version": self.famille(ADMIN)[1]}, ADMIN)
        self.assertEqual(code, 200, r)

    def test_proposer_puis_accepter(self):
        base = self.famille()[0]
        r = self.proposer(self.ZOE, P("cyr", metier="Potier"), P("gus", metier="Berger"))
        self.assertEqual(self.famille(ADMIN), (base, 0))  # rien ne change pour les autres
        self.assertEqual(self.famille(self.YANN), (base, 0))
        self.assertEqual(self.gens(self.ZOE, "cyr")["metier"], "Potier")  # son auteur le voit
        self.assertEqual(self.s.lire("/api/moi", ADMIN)[1]["attente"], 1)
        self.assertTrue(self.s.lire("/api/moi", self.ZOE)[1]["proposer"])
        self.assertNotIn("attente", self.s.lire("/api/moi", self.ZOE)[1])
        vue = self.a_voir()
        self.assertEqual([(p["qui"], p["bloque"], len(p["gestes"]), p["gestes"][0]["avant"]) for p in vue], [("zoe", None, 2, {"metier": None})])
        self.decider("accepter", r["proposition"])
        self.assertEqual(self.gens((), "cyr")["metier"], "Potier")
        e = self.s.lire("/api/journal", ADMIN)[1]["entrees"][0]
        self.assertEqual((e["qui"], e["approuve"]["qui"], e["proposition"], len(e["gestes"])), ("zoe", "chef", r["proposition"], 2))
        self.assertEqual(self.a_voir(), [])
        self.assertEqual(self.s.lire("/api/propositions", self.ZOE)[1]["propositions"][0]["etat"], "acceptee")
        self.decider("accepter", r["proposition"], attendu=409)
        code, x = self.s.ecrire("/api/annuler", {"ns": [1]}, ADMIN)  # et l'historique fait le reste
        self.assertEqual(code, 200)
        self.assertEqual(self.gens((), "cyr").get("metier"), None)

    def test_refuser_et_retirer(self):
        a = self.proposer(self.ZOE, P("cyr", metier="Potier"))["proposition"]
        b = self.proposer(self.ZOE, P("gus", metier="Berger"))["proposition"]
        self.decider("refuser", a, mot="Je vérifie d’abord.")
        self.assertEqual(self.gens(self.ZOE, "cyr").get("metier"), None)
        miennes = {p["id"]: (p["etat"], p["mot"]) for p in self.s.lire("/api/propositions", self.ZOE)[1]["propositions"]}
        self.assertEqual(miennes, {a: ("refusee", "Je vérifie d’abord."), b: ("attente", None)})
        # un autre proche ne voit rien et ne retire rien
        self.assertEqual(self.s.lire("/api/propositions", self.YANN)[1], {"propositions": []})
        self.assertEqual(self.s.ecrire("/api/propositions/retirer", {"id": b}, self.YANN)[0], 404)
        self.assertEqual(self.s.ecrire("/api/propositions/retirer", {"id": b}, self.ZOE)[0], 200)
        self.assertEqual(self.s.ecrire("/api/propositions/retirer", {"id": b}, self.ZOE)[0], 404)
        self.decider("accepter", b, attendu=409)
        self.assertEqual(self.famille()[1], 0)

    def test_l_une_depend_de_l_autre(self):
        a = self.proposer(self.ZOE, P("+1", True, prenom="Nino", nom="Testevuide"), E("u002", "+1"))
        enfant = a["ids"]["+1"]
        b = self.proposer(self.ZOE, P("+1", True, prenom="Lia", nom="Ailleurs"), {"g": "union", "id": "+2", "neuf": True, "champs": {"pere": enfant, "mere": "+1"}})
        self.assertEqual([p["besoins"] for p in self.a_voir()], [[], [a["proposition"]]])
        # un autre qui propose le même nom reçoit un autre identifiant
        c = self.proposer(self.YANN, P("+1", True, prenom="Nino", nom="Testevuide"))
        self.assertNotEqual(c["ids"]["+1"], enfant)
        r = self.decider("accepter", b["proposition"], attendu=409)
        self.assertEqual([x["id"] for x in r["suites"]], [a["proposition"]])
        self.assertEqual(self.famille()[1], 0)
        self.decider("accepter", b["proposition"], avec_suites=True)
        d = self.famille()[0]
        self.assertTrue(any(u["pere"] == enfant for u in d["unions"]))
        self.assertEqual(self.famille()[1], 2)
        # refuser ou retirer la première emporte la seconde, après l'avoir dit
        a = self.proposer(self.ZOE, P("+1", True, prenom="Sol", nom="Testevuide"))
        b = self.proposer(self.ZOE, P(a["ids"]["+1"], metier="Potier"))
        self.assertEqual(self.s.ecrire("/api/propositions/retirer", {"id": a["proposition"]}, self.ZOE)[0], 409)
        self.assertEqual(len(self.decider("refuser", a["proposition"], attendu=409)["suites"]), 1)
        self.assertEqual(len(self.decider("refuser", a["proposition"], avec_suites=True)["refusees"]), 2)

    def test_conflit_jamais_ecrase_en_silence(self):
        p = self.proposer(self.ZOE, P("cyr", metier="Potier"))["proposition"]
        self.corriger(metier="Berger")
        self.assertEqual(self.a_voir()[0]["gestes"][0]["ecarts"], [{"champ": "metier", "vu": None, "propose": "Potier", "maintenant": "Berger"}])
        r = self.decider("accepter", p, attendu=409)
        self.assertEqual([(c["maintenant"], c["propose"]) for c in r["conflits"]], [("Berger", "Potier")])
        self.assertEqual(self.gens((), "cyr")["metier"], "Berger")
        self.decider("accepter", p, remplacer=True)
        self.assertEqual(self.gens((), "cyr")["metier"], "Potier")
        self.assertEqual(self.s.lire("/api/journal", ADMIN)[1]["entrees"][0]["gestes"][0]["avant"], {"metier": "Berger"})
        # et le proche qui n'avait pas vu le dernier changement est prévenu, sans apprendre qui l'a fait
        code, r = self.s.ecrire("/api/propositions", {"gestes": [P("cyr", metier="Tisserand")], "version": 0}, self.ZOE)
        self.assertEqual(code, 409)
        self.assertNotIn("qui", r["conflits"][0])

    def test_retoucher_puis_accepter(self):
        p = self.proposer(self.ZOE, P("cyr", metier="Potier", naissance__date="1931"))["proposition"]
        for retouche in ({"i": 0, "champs": {"nom": "X"}}, {"i": 9, "champs": {}}, {"i": 0, "champs": {"naissance.date": "hier"}}):
            self.decider("accepter", p, retouches=[{"proposition": p, **retouche}], attendu=400)
        self.decider("accepter", p, retouches=[{"proposition": p, "i": 0, "champs": {"metier": "Potier d’étain"}}])
        self.assertEqual(self.gens((), "cyr")["metier"], "Potier d’étain")
        self.assertEqual(self.s.lire("/api/propositions", self.ZOE)[1]["propositions"][0]["etat"], "acceptee_modifiee")

    def test_permissions(self):
        p = self.proposer(self.ZOE, P("cyr", metier="Potier"))["proposition"]
        geste = {"version": 0, "gestes": [P("gus", metier="X")]}
        for chemin, d in (("/api/modifs", geste), ("/api/annuler", {"ns": [1]}), ("/api/revenir", {"n": 0}),
                          ("/api/propositions/decider", {"action": "accepter", "ids": [p]}), ("/api/comptes", {})):
            self.assertEqual(self.s.ecrire(chemin, d, self.ZOE)[0], 403, chemin)
        for chemin in ("/api/journal", "/api/visites", "/api/comptes", "/api/photos?id=cyr", "/api/avant?n=0"):
            self.assertEqual(self.s.lire(chemin, self.ZOE)[0], 403, chemin)
        # sans connexion nette, on ne propose rien
        sans = [(a, b) for a, b in self.ZOE.items() if a != "X-Forwarded-Groups"]
        for entetes in ([], sans, [*self.ZOE.items(), ("X-Forwarded-Preferred-Username", "yann")], [*sans, ("X-Forwarded-Groups", "role:autre")]):
            self.assertEqual(self.s.ecrire("/api/propositions", geste, entetes)[0], 403, entetes)
            self.assertEqual(self.s.lire("/api/propositions", entetes)[0], 403, entetes)
        self.assertEqual(self.s.ecrire("/api/propositions", geste, self.ZOE, sans=("Origin",))[0], 403)
        self.assertEqual(self.s.ecrire("/api/propositions", geste, self.ZOE, sans=("X-Genealogie",))[0], 403)
        self.assertEqual(self.s.ecrire("/api/propositions", geste, ADMIN)[0], 400)  # l'administration enregistre directement
        self.assertEqual(self.s.ecrire("/api/propositions", corps=b"x" * 200_001, entetes=self.ZOE)[0], 413)
        for chemin in ("/propositions.jsonl", "/donnees/modifs/propositions.jsonl", "/donnees/modifs/export/famille.json", "/export/famille.json"):
            self.assertEqual(self.s.demander("GET", chemin, entetes=ADMIN)[0], 404, chemin)

    def test_texte_hostile_et_souvenirs(self):
        hostile = '<img src=x onerror=alert(1)>\x00\ud800"'
        r = self.proposer(self.ZOE, {"g": "souvenir", "id": "cyr", "neuf": True, "champs": {"texte": hostile, "auteur": "<b>Zoé</b>"}})
        self.proposer(self.ZOE, {"g": "souvenir", "id": "cyr", "neuf": True, "champs": {"texte": "", "auteur": "Zoé"}}, attendu=400)
        self.proposer(self.ZOE, {"g": "souvenir", "id": "cyr", "neuf": True, "champs": {"texte": "a" * 5001, "auteur": "Zoé"}}, attendu=400)
        self.assertNotIn("souvenirs", self.gens((), "cyr"))
        self.decider("accepter", r["proposition"])
        x = self.gens((), "cyr")["souvenirs"]
        self.assertEqual((x[0]["texte"], x[0]["auteur"], len(x)), ('<img src=x onerror=alert(1)>"', "<b>Zoé</b>", 1))  # gardé tel quel, sans caractère interdit
        self.assertEqual(self.s.demander("GET", "/donnees/famille.json")[1]["content-type"], "application/json; charset=utf-8")
        code, _ = self.s.ecrire("/api/modifs", {"gestes": [{"g": "souvenir", "id": "cyr", "cle": x[0]["cle"], "champs": None}], "version": 1}, ADMIN)
        self.assertEqual(code, 200)
        self.assertNotIn("souvenirs", self.gens((), "cyr"))
        for gestes in ([{"g": "personne"}], [{"g": "eval", "id": "cyr"}], "x", [], [P("cyr", metier="x")] * 101):
            self.assertEqual(self.s.ecrire("/api/propositions", {"gestes": gestes, "version": 2}, self.ZOE)[0], 400)

    def test_document_et_reutilisation_identifiant(self):
        etat = modifs.Etat({"famille": modifs.dumps(FAMILLE)})
        geste = {"g": "document", "fichier": "doc-test.pdf", "references": ["cyr", "dora"], "champs": {"titre": "Acte", "dit": "Vente"}}
        etat.appliquer(geste, set())
        etat.appliquer({"g": "retirer", "type": "personne", "id": "dora"}, set())
        self.assertEqual(etat.document("famille")["documents"][0]["references"], ["cyr"])
        etat.appliquer({"g": "import", "mode": "remplacer", "personnes": []}, set())
        etat.appliquer({"g": "import", "mode": "remplacer", **FAMILLE}, set())
        self.assertNotIn("documents", etat.document("famille"))

    def test_document_commun(self):
        pdf = b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\nstartxref\n9\n%%EOF\n"
        envoyer = lambda b, mime="application/pdf": self.s.ecrire("/api/documents", entetes=ADMIN, corps=b, genre=mime)
        for faux in (b"<html>", b"%PDF-1.4\n", PNG):
            self.assertEqual(envoyer(faux)[0], 400)
        self.assertEqual(envoyer(pdf, "image/png")[0], 400)
        self.assertEqual(envoyer(pdf + bytes(10 * 1024 * 1024))[0], 413)
        self.assertEqual(self.s.ecrire("/api/documents", corps=pdf, genre="application/pdf")[0], 403)
        self.assertEqual(self.s.ecrire("/api/documents", entetes=ADMIN, corps=pdf, genre="application/pdf", sans=["Origin"])[0], 403)
        code, r = envoyer(pdf)
        self.assertEqual(code, 200, r)
        f = r["fichier"]
        url = "/donnees/documents/" + f
        self.assertEqual(self.s.demander("GET", url, entetes=ADMIN)[0], 404)
        g = {"g": "document", "fichier": f, "references": ["cyr", "dora", "cyr"],
             "champs": {"titre": "Acte de vente", "dit": "Achètent une maison", "date": "vers 1960"}}
        def joindre(**plus):
            return self.s.ecrire("/api/modifs", {"gestes": [{**g, **plus}], "version": 0}, ADMIN)
        for invalide in ({"references": []}, {"references": ["cyr", "absent"]}, {"champs": {"titre": "Acte"}},
                         {"fichier": "../" + f}, {"champs": {"titre": " ", "dit": "x"}}):
            self.assertEqual(joindre(**invalide)[0], 400)
        self.assertEqual(joindre()[0], 200)
        doc, = self.famille()[0]["documents"]
        self.assertEqual(doc["references"], ["cyr", "dora"])
        self.assertEqual(self.gens((), "dora")["sources"], [])
        self.assertEqual(self.s.lire("/api/journal?cible=dora", ADMIN)[1]["total"], 1)
        self.assertEqual(self.s.lire("/api/revenir?n=0", ADMIN)[1]["compte"]["personnes"], 2)
        code, h, corps = self.s.demander("GET", url)
        self.assertEqual((code, h["content-type"], corps), (200, "application/pdf", pdf))
        self.assertIn("no-store", h["cache-control"])
        self.assertEqual(self.s.demander("GET", "/donnees/modifs/documents/" + f)[0], 404)
        self.assertEqual(self.s.ecrire("/api/annuler", {"ns": [1]}, ADMIN)[0], 200)
        self.assertNotIn("documents", self.famille()[0])
        self.assertEqual(self.s.demander("GET", url)[0], 404)
        self.assertEqual(self.s.ecrire("/api/annuler", {"ns": [2]}, ADMIN)[0], 200)
        self.assertEqual(self.s.demander("GET", url)[2], pdf)

    def test_document_prive_avant_validation(self):
        for decision in ("refuser", "retirer", "accepter"):
            png = PNG[:8] + b"\0\0\0\rIHDR" + b"IDAT" + b"IEND\xaeB`\x82"
            code, r = self.s.ecrire("/api/documents", entetes=self.ZOE, corps=png, genre="image/png")
            self.assertEqual(code, 200)
            f = r["fichier"]
            g = {"g": "document", "fichier": f, "references": ["cyr", "dora"], "champs": {"titre": "Lettre", "dit": "Un voyage"}}
            self.proposer(self.YANN, g, attendu=400)
            pid = self.proposer(self.ZOE, g)["proposition"]
            self.assertEqual(self.famille(self.ZOE)[0]["documents"][0]["fichier"], f)
            self.assertNotIn("documents", self.famille(self.YANN)[0])
            voir = lambda qui: self.s.demander("GET", "/donnees/documents/" + f, entetes=qui)[0]
            self.assertEqual([voir(q) for q in (self.ZOE, ADMIN, self.YANN, ())], [200, 200, 404, 404])
            if decision == "retirer":
                self.assertEqual(self.s.ecrire("/api/propositions/retirer", {"id": pid}, self.ZOE)[0], 200)
            elif decision == "accepter":
                self.decider(decision, pid, retouches=[{"proposition": pid, "i": 0, "champs": {"titre": "Lettre de voyage"}}])
                self.assertEqual(self.famille()[0]["documents"][0]["titre"], "Lettre de voyage")
            else:
                self.decider(decision, pid)
            self.assertEqual([voir(q) for q in (self.ZOE, ADMIN, self.YANN, ())], [200 if decision == "accepter" else 404] * 4)

    def test_photos_en_attente(self):
        envoi = lambda qui, octets, **h: self.s.ecrire("/api/photos", entetes={**qui, "X-Taille": "grande", **h}, corps=octets, genre="image/png")
        code, r = envoi(self.ZOE, PNG)
        self.assertEqual(code, 200)
        f = r["fichier"]
        self.assertEqual(envoi(self.YANN, PNG, **{"X-Taille": "petite", "X-Pour": f})[0], 400)  # pas la vignette d'une autre
        self.assertEqual(envoi(self.ZOE, b"pas une image")[0], 400)
        photo = {"g": "photo", "id": "cyr", "action": "ajouter", "fichier": f}
        self.proposer(self.YANN, photo, attendu=400)  # ni son nom
        voir = lambda qui: self.s.demander("GET", f"/donnees/photos/{f}", entetes=qui)[0]
        self.assertEqual((voir(self.ZOE), voir(ADMIN)), (404, 404))  # rien ne la nomme encore
        p = self.proposer(self.ZOE, photo)["proposition"]
        self.assertEqual((voir(self.ZOE), voir(ADMIN), voir(self.YANN), voir(())), (200, 200, 404, 404))
        self.decider("accepter", p)
        self.assertEqual((voir(self.YANN), voir(())), (200, 200))
        self.assertEqual([json.loads(x)["qui"] for x in (self.dossier / "photos.jsonl").read_text().splitlines()], ["zoe"])

    def test_limites(self):
        for i in range(40):
            self.proposer(self.ZOE, P("cyr", metier=f"m{i}"))
        self.proposer(self.ZOE, P("cyr", metier="de trop"), attendu=429)
        self.proposer(self.YANN, P("cyr", metier="à part"))

    def test_redemarrage_ligne_coupee_et_en_meme_temps(self):
        resultats = []

        def venir(qui):
            for i in range(5):
                resultats.append(self.s.ecrire("/api/propositions", {"gestes": [P("+1", True, prenom="Nino", nom="Testevuide")], "version": 0, "confirme": True}, proche(qui)))

        fils = [threading.Thread(target=venir, args=(f"gens{i}",)) for i in range(4)]
        for f in fils:
            f.start()
        for f in fils:
            f.join()
        self.assertEqual([c for c, _ in resultats], [200] * 20)
        self.assertEqual(len({r["ids"]["+1"] for _, r in resultats}), 20)
        ids = [r["proposition"] for _, r in resultats]
        self.decider("accepter", *ids[:2])
        self.s.fermer()
        with open(self.dossier / "propositions.jsonl", "ab") as f:
            f.write(b'{"type":"decision","proposit')
        self.s = self.en_ligne()
        self.assertEqual(len(self.a_voir()), 18)
        self.decider("refuser", ids[2])
        self.assertEqual(len(self.a_voir()), 17)
        # arrêt entre le journal et la décision : le journal suffit à la dire acceptée
        lignes = (self.dossier / "propositions.jsonl").read_bytes().split(b"\n")
        (self.dossier / "propositions.jsonl").write_bytes(b"\n".join(x for x in lignes if b'"acceptee"' not in x))
        self.assertEqual(len(self.a_voir()), 17)

    def test_copie_a_jour(self):
        export = self.dossier / "export"

        def attendre(version):
            for _ in range(100):
                try:
                    if json.loads((export / "version.json").read_text())["version"] == version:
                        return
                except (OSError, ValueError):
                    pass
                time.sleep(0.05)
            self.fail("la copie n'est pas à jour")

        attendre(0)
        self.proposer(self.ZOE, P("cyr", metier="Potier"))
        self.assertNotIn("Potier", (export / "famille.json").read_text("utf-8"))  # ce qui attend n'y est pas
        self.corriger(metier="Berger")
        attendre(1)
        note = json.loads((export / "version.json").read_text())
        self.assertEqual(sorted(note["fichiers"]), ["armes.json", "famille.json", "noms.json", "vies.json"])
        for nom, empreinte in note["fichiers"].items():
            self.assertEqual(hashlib.sha256((export / nom).read_bytes()).hexdigest(), empreinte)
            self.assertEqual((export / nom).stat().st_mode & 0o777, 0o600)
        self.assertIn("Berger", (export / "famille.json").read_text("utf-8"))

    def test_sans_journal(self):
        s = self.lancer(GENEALOGIE_HOTE=self.HOTE, GENEALOGIE_ECOUTE="127.0.0.1", GENEALOGIE_MODIFS="aucune")
        self.assertNotIn("proposer", s.lire("/api/moi", self.ZOE)[1])
        self.assertEqual(s.ecrire("/api/propositions", {"gestes": [], "version": 0}, self.ZOE)[0], 403)
        self.assertEqual(s.lire("/api/moi", ADMIN)[1]["modifiable"], False)


class FauxKeycloak(ThreadingHTTPServer):
    """Ce que Keycloak 26.7 répond aux appels dont le service se sert, rien de plus."""

    def __init__(self, secret="secret-inventé"):
        super().__init__(("127.0.0.1", 0), _Kc)
        self.secret, self.appels, self.groupe, self.lecture = secret, [], "/genealogie-invites", True
        self.comptes = {"maison": {"id": "maison", "username": "proprietaire", "firstName": "Pro", "lastName": "Priétaire", "email": "p@exemple.invalid", "enabled": True,
                                   "createdTimestamp": 1700000000000, "groupes": []}}
        threading.Thread(target=self.serve_forever, daemon=True).start()

    @property
    def url(self):
        return f"http://127.0.0.1:{self.server_port}"


class _Kc(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def dire(self, code, d=None, plus=()):
        corps = b"" if d is None else json.dumps(d).encode()
        self.send_response(code)
        for k, v in plus:
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(corps)))
        self.end_headers()
        self.wfile.write(corps)

    def faire(self):
        k, url = self.server, urlsplit(self.path)
        chemin = unquote(url.path)
        corps = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        if chemin == "/realms/maison/protocol/openid-connect/token":
            f = {a: b[0] for a, b in parse_qs(corps.decode()).items()}
            ok = f == {"grant_type": "client_credentials", "client_id": "genealogie-comptes", "client_secret": k.secret}
            return self.dire(200, {"access_token": "jeton", "expires_in": 60}) if ok else self.dire(401, {"error": "unauthorized_client"})
        if self.headers.get("Authorization") != "Bearer jeton":
            return self.dire(401, {"error": "HTTP 401 Unauthorized"})
        d = json.loads(corps) if corps else None
        base = "/admin/realms/maison"
        k.appels.append((self.command, chemin.removeprefix(base), url.query, d))
        morceaux = chemin.removeprefix(base).strip("/").split("/")
        if morceaux == ["group-by-path", k.groupe.strip("/")]:
            return self.dire(200, {"id": "g1", "path": k.groupe})
        if morceaux == ["groups", "g1", "members"] or (morceaux == ["users"] and self.command == "GET"):
            if morceaux == ["users"] and not k.lecture:
                return self.dire(403, {"error": "HTTP 403 Forbidden"})
            q = parse_qs(url.query)
            membres = [{a: b for a, b in u.items() if a != "groupes"} for u in k.comptes.values() if morceaux == ["users"] or k.groupe in u["groupes"]]
            return self.dire(200, membres[int(q["first"][0]):][:int(q["max"][0])])
        if morceaux == ["users"] and self.command == "POST":
            if d.get("groups") != [k.groupe]:
                return self.dire(403, {"error": "HTTP 403 Forbidden"})
            for champ, mot in (("username", "username"), ("email", "email")):
                if any(u[champ] == d[champ] for u in k.comptes.values()):
                    return self.dire(409, {"errorMessage": f"User exists with same {mot}"})
            i = f"compte-{len(k.comptes)}"
            k.comptes[i] = {"id": i, **{a: d[a] for a in ("username", "firstName", "lastName", "email", "enabled")}, "createdTimestamp": 1766600000000,
                            "groupes": d["groups"]}
            return self.dire(201, plus=[("Location", f"{k.url}{base}/users/{i}")])
        u = k.comptes.get(morceaux[1]) if len(morceaux) > 1 and morceaux[0] == "users" else None
        if not u:
            return self.dire(404, {"error": "User not found"})
        reste = morceaux[2:]
        if not reste and self.command == "GET":
            return self.dire(200, {a: b for a, b in u.items() if a != "groupes"})
        if reste == ["role-mappings", "realm", "composite"]:
            return self.dire(200, [{"id": x, "name": x} for x in u.get("roles", [])])
        if reste == ["groups"]:
            return self.dire(200, [{"id": "g1", "path": p} for p in u["groupes"]])
        if not reste and self.command == "PUT":
            u.update(d)
        elif reste not in (["reset-password"], ["logout"]):
            return self.dire(404, {"error": "?"})
        return self.dire(204)

    do_GET = do_POST = do_PUT = do_DELETE = faire


def env_comptes(kc: FauxKeycloak, jeton: str, port="0") -> dict:
    return {"KEYCLOAK_URL": kc.url, "KEYCLOAK_REALM": "maison", "COMPTES_CLIENT_ID": "genealogie-comptes", "COMPTES_CLIENT_SECRET": kc.secret,
            "COMPTES_GROUPE": kc.groupe, "COMPTES_JETON": jeton, "COMPTES_PORT": port}


class Comptes(AvecServeur):
    JETON = "jeton-partage-inventé-0123456789".replace("é", "e")

    def setUp(self):
        super().setUp()
        self.kc = FauxKeycloak("secret")
        self.addCleanup(self.kc.server_close)
        self.addCleanup(self.kc.shutdown)
        self.service = Serveur(self.tmp / "p" / "maquettes" / "comptes.py", env_comptes(self.kc, self.JETON), args=())
        self.addCleanup(self.service.fermer)
        self.app = self.lancer(GENEALOGIE_MODIFS=str(self.dossier), COMPTES_URL=f"http://127.0.0.1:{self.service.port}", COMPTES_JETON=self.JETON)

    def test_cycle_complet(self):
        a = self.app
        self.assertEqual(a.lire("/api/comptes"), (200, {"disponible": True, "mode": "keycloak", "comptes": [], "entiere": True, "bloques": {}, "actions": []}))
        code, r = a.ecrire("/api/comptes", {"prenom": "Zoé", "nom": "Testevuide", "email": "Zoe@Exemple.invalid"})
        self.assertEqual((code, r["identifiant"], r["compte"]["actif"]), (201, "zoe.testevuide", True))
        passe, i = r["motDePasse"], r["compte"]["id"]
        self.assertRegex(passe, r"^[A-Z][a-z]{3}(-[a-z]{4}){2}-\d{3}$")
        cree = next(x for x in self.kc.appels if x[:2] == ("POST", "/users"))[3]
        self.assertEqual(cree, {"username": "zoe.testevuide", "email": "zoe@exemple.invalid", "firstName": "Zoé", "lastName": "Testevuide", "enabled": True,
                                "emailVerified": True, "groups": ["/genealogie-invites"], "requiredActions": ["UPDATE_PASSWORD"],
                                "credentials": [{"type": "password", "value": passe, "temporary": True}]})
        code, r = a.ecrire("/api/comptes", {"prenom": "Zoé", "nom": "Testevuide", "email": "zoe2@exemple.invalid"})
        self.assertEqual(r["identifiant"], "zoe.testevuide2")
        for d, mot in (({"prenom": "A", "nom": "B", "email": "zoe@exemple.invalid"}, "e-mail"),
                       ({"prenom": "A", "nom": "B", "email": "c@exemple.invalid", "identifiant": "zoe.testevuide"}, "identifiant")):
            code, r = a.ecrire("/api/comptes", d)
            self.assertEqual(code, 409)
            self.assertIn(mot, r["erreur"])
        for d in ({"prenom": "A", "nom": "B", "email": "x@exemple.invalid", "groups": ["/admins"]},
                  {"prenom": "A", "nom": "B", "email": "x@exemple.invalid", "realmRoles": ["admin"]},
                  {"prenom": "A", "nom": "B", "email": "pas une adresse"}, {"prenom": "", "nom": "B", "email": "x@exemple.invalid"},
                  {"prenom": "A", "nom": "B", "email": "x@exemple.invalid", "identifiant": "../x"}):
            self.assertEqual(a.ecrire("/api/comptes", d)[0], 400, d)
        self.kc.appels.clear()
        r = a.ecrire(f"/api/comptes/{i}/mot-de-passe", {})[1]
        self.assertNotEqual(r["motDePasse"], passe)
        self.assertEqual([x[:2] for x in self.kc.appels], [("GET", f"/users/{i}"), ("GET", f"/users/{i}/groups"), ("PUT", f"/users/{i}/reset-password")])
        self.assertEqual(self.kc.appels[-1][3], {"type": "password", "value": r["motDePasse"], "temporary": True})
        self.assertEqual(a.ecrire(f"/api/comptes/{i}/mot-de-passe", {"value": "choisi"})[0], 400)
        self.kc.appels.clear()
        self.assertEqual(a.ecrire("/api/comptes/maison/mot-de-passe", {}), (404, {"erreur": "Ce compte ne fait pas partie des invités."}))
        self.assertTrue(all(x[0] == "GET" for x in self.kc.appels))
        self.assertEqual(a.ecrire("/api/comptes/inconnu/mot-de-passe", {})[0], 404)
        # rien ne supprime ni ne désactive un compte
        self.kc.appels.clear()
        for action in ("retirer", "suspendre", "reprendre", "supprimer", "roles"):
            self.assertEqual(a.ecrire(f"/api/comptes/{i}/{action}", {"confirme": "zoe.testevuide"})[0], 404, action)
        self.assertEqual(self.kc.appels, [])
        self.assertIn(i, self.kc.comptes)
        self.assertNotIn("DELETE", (self.tmp / "p" / "maquettes" / "comptes.py").read_text("utf-8"))
        # bloquer se fait sans Keycloak, et ne se redit pas
        self.assertEqual(a.ecrire("/api/acces", {"identifiant": "Zoe.testevuide", "bloque": True})[0], 200)
        a.ecrire("/api/acces", {"identifiant": "zoe.testevuide", "bloque": True})
        self.assertEqual(self.kc.appels, [])
        self.assertEqual(list(a.lire("/api/comptes")[1]["bloques"]), ["zoe.testevuide"])
        self.assertEqual(a.ecrire("/api/acces", {"identifiant": "zoe.testevuide", "bloque": False}), (200, {"identifiant": "zoe.testevuide", "bloque": None}))
        for d in ({}, {"identifiant": "x"}, {"identifiant": "x", "bloque": 1}, {"identifiant": "", "bloque": True}, {"identifiant": "a b", "bloque": True},
                  {"identifiant": "x", "bloque": True, "plus": 1}, {"identifiant": "local", "bloque": True}):
            self.assertEqual(a.ecrire("/api/acces", d)[0], 400, d)
        r = a.lire("/api/comptes")[1]
        self.assertEqual([x["action"] for x in r["actions"]], ["debloquer", "bloquer", "mot-de-passe", "creer", "creer"])
        self.assertEqual({x["qui"] for x in r["actions"]}, {"local"})
        self.assertEqual({x["identifiant"]: x["gere"] for x in r["comptes"]}, {"zoe.testevuide": True, "zoe.testevuide2": True})
        notes = (self.dossier / "comptes.jsonl").read_text("utf-8")
        for secret in (passe, "exemple.invalid", "secret"):
            self.assertNotIn(secret, notes)
        for trace in (a.journal(), self.service.journal()):
            self.assertNotIn(passe, trace)
            self.assertNotIn("zoe", trace.lower())

    def test_acces_coupe_tout_de_suite(self):
        """En ligne, bloquer ferme le site à la personne sans attendre la fin de sa session."""
        app = self.lancer(GENEALOGIE_HOTE="genealogie.exemple.invalid", GENEALOGIE_ECOUTE="127.0.0.1", GENEALOGIE_MODIFS=str(self.dossier),
                          COMPTES_URL=f"http://127.0.0.1:{self.service.port}", COMPTES_JETON=self.JETON)

        def entetes(qui, role="role:genealogie-user"):
            return {"X-Forwarded-Preferred-Username": qui, "X-Forwarded-User": "u-1", "X-Forwarded-Email": "z@exemple.invalid", "X-Forwarded-Groups": role}

        r = app.ecrire("/api/comptes", {"prenom": "Zoé", "nom": "Testevuide", "email": "z@exemple.invalid"}, ADMIN)[1]
        i, lui = r["compte"]["id"], entetes("Zoe.TesteVuide")  # la casse ne compte pas
        chemins = ("/", "/admin", "/personne/cyr", "/donnees/famille.json", "/donnees/armes/testevuide.png", "/donnees/maisons/manoir.jpg", "/cartes/monde.pmtiles", "/api/moi", "/robots.txt")
        voir = lambda: {app.demander("GET", c, entetes=lui)[0] for c in chemins}
        bloquer = lambda oui, qui="zoe.testevuide", e=ADMIN: app.ecrire("/api/acces", {"identifiant": qui, "bloque": oui}, e)[0]
        self.assertEqual(voir(), {200})
        self.assertEqual(bloquer(True, e=lui), 403)  # seulement qui administre
        self.assertEqual(voir(), {200})
        self.assertEqual(bloquer(True), 200)
        self.assertEqual(voir(), {403})
        code, e, o = app.demander("GET", "/donnees/famille.json", entetes=lui)
        self.assertEqual((e["content-type"], e["cache-control"]), ("text/html; charset=utf-8", "private, no-store, no-transform"))
        self.assertIn("L’arbre vous est fermé", o.decode())
        self.assertNotIn("Testevuide", o.decode())
        self.assertEqual(app.demander("HEAD", "/", entetes=lui)[::2], (403, b""))
        self.assertEqual(app.demander("POST", "/api/modifs", b"{}", [*lui.items(), ("Host", app.hote)])[0], 403)
        self.assertEqual(app.demander("GET", "/", entetes=entetes("autre.personne"))[0], 200)
        self.assertEqual((bloquer(True, ADMIN["X-Forwarded-Preferred-Username"].upper()), app.demander("GET", "/api/journal", entetes=ADMIN)[0]), (400, 200))  # jamais soi-même
        self.assertEqual(app.ecrire(f"/api/comptes/{i}/mot-de-passe", {}, ADMIN)[0], 200)  # un nouveau mot de passe ne rouvre rien
        self.assertEqual(voir(), {403})
        self.assertEqual((bloquer(False), voir()), (200, {200}))
        self.assertEqual((bloquer(True, "jamais.vu"), app.demander("GET", "/", entetes=entetes("jamais.vu"))[0]), (200, 403))  # un compte que l'on n'a pas créé
        bloquer(True)
        app.fermer()  # et cela tient après un redémarrage
        app = self.lancer(GENEALOGIE_HOTE="genealogie.exemple.invalid", GENEALOGIE_ECOUTE="127.0.0.1", GENEALOGIE_MODIFS=str(self.dossier),
                          COMPTES_URL=f"http://127.0.0.1:{self.service.port}", COMPTES_JETON=self.JETON)
        self.assertEqual(voir(), {403})
        self.assertEqual((bloquer(False), voir()), (200, {200}))

    def test_comptes_de_la_maison(self):
        """Quiconque a le droit dans Keycloak paraît aussitôt, d'où que lui vienne le rôle, sans qu'on puisse toucher à son compte."""
        bon = {"Authorization": f"Bearer {self.JETON}", "Content-Type": "application/json"}
        lu = lambda: (lambda d: (d["entiere"], [(c["identifiant"], c["nom"], c["email"], c["gere"]) for c in d["comptes"]]))(json.loads(self.service.demander("GET", "/comptes", entetes=bon)[2]))
        maison = self.kc.comptes["maison"]
        maison.update(lastName="-", email="proprietaire@exemple.invalid")
        self.assertEqual(lu(), (True, []))
        maison["roles"] = ["autre-chose", "genealogie-user"]  # donné dans Keycloak, sans rien relancer
        self.assertEqual(lu(), (True, [("proprietaire", "", "", False)]))
        self.assertEqual(self.service.demander("POST", "/comptes/maison/mot-de-passe", b"{}", bon)[0], 404)
        for n in range(230):
            self.kc.comptes[f"m{n}"] = {**maison, "id": f"m{n}", "username": f"m{n:03}", "roles": ["genealogie-user"] if n % 2 else []}
        self.assertEqual(len(lu()[1]), 116)  # au-delà d'une page
        self.kc.lecture = False  # sans le droit de lire les autres : les invités seuls, et on le sait
        self.assertEqual(lu(), (False, []))
        self.kc.lecture = True
        maison["roles"] = []
        self.assertNotIn("proprietaire", [x[0] for x in lu()[1]])

    def test_service_protege(self):
        for entetes in ({}, {"Authorization": "Bearer faux"}, {"Authorization": self.JETON}):
            self.assertEqual(self.service.demander("GET", "/comptes", entetes=entetes)[0], 401)
        self.assertEqual(self.service.demander("GET", "/sante")[0], 200)
        bon = {"Authorization": f"Bearer {self.JETON}", "Content-Type": "application/json", "X-Genealogie-Qui": "zoe.testevuide"}
        d = json.dumps({"prenom": "Zoé", "nom": "Testevuide", "email": "z@exemple.invalid"}).encode()
        i = json.loads(self.service.demander("POST", "/comptes", d, bon)[2])["compte"]["id"]
        for methode, suite in (("POST", "/suspendre"), ("POST", "/retirer"), ("POST", ""), ("DELETE", "")):
            self.assertIn(self.service.demander(methode, f"/comptes/{i}{suite}", b"{}", bon)[0], (404, 501), suite)
        self.assertIn(i, self.kc.comptes)

    def test_keycloak_en_panne(self):
        self.kc.secret = "changé"
        code, r = self.app.lire("/api/comptes")
        self.assertEqual(code, 503)
        self.assertIn("Keycloak", r["erreur"])
        self.service.fermer()
        self.assertEqual(self.app.lire("/api/comptes"), (503, {"erreur": "Le service des comptes ne répond pas."}))


# ---------------------------------------------------------------- GEDCOM, import en masse et auth locale

GEDCOM_ESSAI = """0 HEAD
1 GEDC
2 VERS 5.5.1
1 CHAR UTF-8
0 @I1@ INDI
1 NAME Arthur /Mercier/
1 SEX M
1 BIRT
2 DATE 14 MAY 1892
2 PLAC Rouen
1 DEAT
2 DATE 22 NOV 1967
1 OCCU Menuisier
0 @I2@ INDI
1 NAME Louise /Bernard/
1 SEX F
1 BIRT
2 DATE ABT 1895
0 @I3@ INDI
1 NAME Marc /Mercier/
1 SEX M
1 BIRT
2 DATE BET 1920 AND 1922
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 CHIL @I3@
1 MARR
2 DATE 12 JUN 1920
2 PLAC Rouen
0 TRLR
"""


class GedcomEtImport(AvecServeur):
    def test_gedcom_lecture_et_export(self):
        import gedcom
        d = gedcom.lire_gedcom(GEDCOM_ESSAI.encode("utf-8"))
        self.assertEqual((len(d["personnes"]), len(d["unions"])), (3, 1))
        arthur = d["personnes"][0]
        self.assertEqual((arthur["prenom"], arthur["nom"], arthur["sexe"], arthur["naissance"]["date"], arthur["deces"]["date"]),
                         ("Arthur", "Mercier", "M", "1892-05-14", "1967-11-22"))
        self.assertEqual(d["personnes"][1]["naissance"]["date"], "vers 1895")
        self.assertEqual(d["personnes"][2]["naissance"]["date"], "entre 1920 et 1922")
        self.assertEqual(d["unions"][0]["date"], "1920-06-12")
        sortie = gedcom.exporter_gedcom(d)
        relus = gedcom.lire_gedcom(sortie)
        self.assertEqual((len(relus["personnes"]), len(relus["unions"])), (3, 1))
        self.assertEqual(relus["personnes"][0]["naissance"]["date"], "1892-05-14")

    def test_import_apercu_journal_et_annulation(self):
        s = self.lancer(GENEALOGIE_MODIFS=str(self.dossier))
        etat0 = s.lire("/api/donnees/etat")[1]
        self.assertEqual((etat0["personnes"], etat0["unions"], etat0["est_exemple"]), (7, 2, False))

        # Aperçu sans écriture
        code, ap = s.ecrire("/api/donnees/apercevoir", {"fichier": "essai.ged", "format": "gedcom", "contenu": GEDCOM_ESSAI})
        self.assertEqual((code, ap["personnes"], ap["unions"]), (200, 3, 1))
        self.assertEqual(s.lire("/api/donnees/etat")[1]["personnes"], 7)

        # Fusion GEDCOM
        code, r = s.ecrire("/api/donnees/importer", {"fichier": "essai.ged", "format": "gedcom", "mode": "fusionner", "contenu": GEDCOM_ESSAI})
        self.assertEqual((code, r["personnes"], r["unions"]), (200, 3, 1))
        self.assertEqual(s.lire("/api/donnees/etat")[1]["personnes"], 10)
        j = s.lire("/api/journal")[1]["entrees"][0]
        self.assertEqual(j["gestes"][0]["g"], "import")
        self.assertNotIn("personnes", j["gestes"][0])  # allégé à la lecture

        # Export GEDCOM et JSON
        code_g, _, body_g = s.demander("GET", "/api/donnees/export?format=gedcom")
        self.assertEqual(code_g, 200)
        self.assertIn(b"Arthur /Mercier/", body_g)
        code_j, _, body_j = s.demander("GET", "/api/donnees/export?format=json")
        self.assertEqual((code_j, len(json.loads(body_j)["personnes"])), (200, 10))

        # Annulation de l'import : retour exact à 7 personnes
        self.assertEqual(s.ecrire("/api/annuler", {"ns": [r["n"]]})[0], 200)
        self.assertEqual(s.lire("/api/donnees/etat")[1]["personnes"], 7)

        # Remplacement complet puis vidage
        code, r2 = s.ecrire("/api/donnees/importer", {"fichier": "essai.ged", "format": "gedcom", "mode": "remplacer", "contenu": GEDCOM_ESSAI})
        self.assertEqual((code, s.lire("/api/donnees/etat")[1]["personnes"]), (200, 3))
        self.assertEqual(s.ecrire("/api/donnees/vider", {})[0], 200)
        self.assertEqual(s.lire("/api/donnees/etat")[1]["personnes"], 0)

    def test_repli_donnees_exemple(self):
        shutil.copytree(RACINE / "exemple", self.tmp / "p" / "exemple")
        donnees_dir = self.tmp / "p" / "donnees"
        shutil.rmtree(donnees_dir)
        donnees_dir.mkdir()
        s = self.lancer(GENEALOGIE_MODIFS=str(self.dossier))
        etat = s.lire("/api/donnees/etat")[1]
        self.assertTrue(etat["est_exemple"])
        self.assertGreater(etat["personnes"], 10)
        # Avant remplacement, la carte et les récits d'exemple sont présents
        self.assertEqual(s.demander("GET", "/donnees/carte.json")[0], 200)
        self.assertGreater(len(s.lire("/donnees/vies.json")[1]["recits"]), 0)
        self.assertGreater(len(s.lire("/donnees/personnalites.json")[1].get("familles", [])), 0)

        # Après un import en mode « remplacer », toute la démo disparaît proprement (y compris familles connues, groupes et points)
        code, r = s.ecrire("/api/donnees/importer", {"fichier": "essai.ged", "format": "gedcom", "mode": "remplacer", "contenu": GEDCOM_ESSAI})
        self.assertEqual(code, 200)
        etat2 = s.lire("/api/donnees/etat")[1]
        self.assertFalse(etat2["est_exemple"])
        self.assertEqual(etat2["personnes"], 3)
        vies_apres = s.lire("/donnees/vies.json")[1]
        self.assertEqual(vies_apres["recits"], [])
        self.assertEqual(vies_apres.get("maisons", []), [])
        self.assertEqual(vies_apres.get("groupes", []), [])
        self.assertEqual(vies_apres.get("points", {}), {})
        self.assertEqual(s.lire("/donnees/noms.json")[1]["noms"], [])
        self.assertEqual(s.lire("/donnees/armes.json")[1]["armes"], [])
        vip_apres = s.lire("/donnees/personnalites.json")[1]
        self.assertEqual((vip_apres["personnes"], vip_apres.get("familles", [])), ([], []))
        self.assertEqual(s.demander("GET", "/donnees/carte.json")[0], 404)
        self.assertEqual(s.demander("GET", "/donnees/sources/catalogue.json")[0], 404)
        self.assertEqual(s.demander("GET", "/donnees/armes/moreau.png")[0], 404)
        self.assertEqual(s.demander("GET", "/donnees/portraits/charles-moreau-1822.jpg")[0], 404)
        self.assertEqual(s.demander("GET", "/donnees/maisons/atelier-tours.jpg")[0], 404)

        # Tutoriel blasons / maisons / personnalités : déposer ses propres fichiers dans donnees/
        # fonctionne immédiatement même sans donnees/famille.json (arbre issu d'un import GEDCOM)
        pid_ged = s.lire("/donnees/famille.json")[1]["personnes"][0]["id"]
        (donnees_dir / "armes").mkdir()
        (donnees_dir / "armes" / "valois.png").write_bytes(b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR")
        (donnees_dir / "armes.json").write_text(json.dumps({"armes": [{"nom": "Dupont", "fichier": "valois.png"}], "portraits": []}), "utf-8")
        (donnees_dir / "maisons").mkdir()
        (donnees_dir / "maisons" / "manoir-test.jpg").write_bytes(b"\xff\xd8\xff\xe0\x00\x10JFIF\x00")
        (donnees_dir / "vies.json").write_text(json.dumps({"recits": [], "groupes": [], "metiers": [], "honneurs": [], "maisons": [{"id": "manoir-test", "nom": "Manoir Test", "photos": [{"fichier": "manoir-test.jpg"}]}]}), "utf-8")
        (donnees_dir / "portraits").mkdir()
        (donnees_dir / "portraits" / f"{pid_ged}.jpg").write_bytes(b"\xff\xd8\xff\xe0\x00\x10JFIF\x00")
        (donnees_dir / "personnalites.json").write_text(json.dumps({"personnes": [{"id": pid_ged, "portrait": True, "titre": "Figure"}], "familles": []}), "utf-8")

        self.assertEqual(len(s.lire("/donnees/armes.json")[1]["armes"]), 1)
        self.assertEqual(s.demander("GET", "/donnees/armes/valois.png")[0], 200)
        self.assertEqual(len(s.lire("/donnees/vies.json")[1]["maisons"]), 1)
        self.assertEqual(s.demander("GET", "/donnees/maisons/manoir-test.jpg")[0], 200)
        self.assertEqual(len(s.lire("/donnees/personnalites.json")[1]["personnes"]), 1)
        self.assertEqual(s.demander("GET", f"/donnees/portraits/{pid_ged}.jpg")[0], 200)

        # Ajout d'une photo dans l'interface : elle survit aussi à un réimport GEDCOM pour le même identifiant
        code_up, res_up = s.ecrire("/api/photos", entetes={"X-Taille": "grande"}, corps=PNG, genre="image/png")
        self.assertEqual(code_up, 200, res_up)
        code_ph, res_ph = s.ecrire("/api/modifs", {"version": r["n"], "gestes": [
            {"g": "photo", "id": pid_ged, "action": "ajouter", "fichier": res_up["fichier"], "champs": {"legende": "Portrait"}}
        ]})
        self.assertEqual(code_ph, 200, res_ph)
        self.assertEqual(len(s.lire(f"/api/photos?id={pid_ged}")[1]["photos"]), 1)

        # Un second import GEDCOM en mode « remplacer » conserve les fichiers personnels dans donnees/ et les photos des identifiants inchangés
        code2, r2 = s.ecrire("/api/donnees/importer", {"fichier": "essai2.ged", "format": "gedcom", "mode": "remplacer", "contenu": GEDCOM_ESSAI})
        self.assertEqual(code2, 200)
        self.assertEqual(len(s.lire("/donnees/armes.json")[1]["armes"]), 1)
        self.assertEqual(len(s.lire("/donnees/vies.json")[1]["maisons"]), 1)
        self.assertEqual(len(s.lire("/donnees/personnalites.json")[1]["personnes"]), 1)
        self.assertEqual(len(s.lire(f"/api/photos?id={pid_ged}")[1]["photos"]), 1)

        # Retrait des fichiers perso + annulation des remplacements : retour à la démo
        for f in ("armes.json", "vies.json", "personnalites.json"):
            (donnees_dir / f).unlink()
        self.assertEqual(s.ecrire("/api/annuler", {"ns": [r["n"], res_ph["n"], r2["n"]]})[0], 200)
        self.assertTrue(s.lire("/api/donnees/etat")[1]["est_exemple"])
        self.assertEqual(s.demander("GET", "/donnees/carte.json")[0], 200)

    def test_gedcom_encodages_b64_et_balises_ignorees(self):
        import base64
        s = self.lancer(GENEALOGIE_MODIFS=str(self.dossier))
        # GEDCOM Windows-1252 (ANSI) avec accents, sources sur événements, 2 métiers, alias, PEDI adopted, MAP et sous-balises ignorées
        ged_ansi = (
            "0 HEAD\r\n1 CHAR ANSI\r\n"
            "0 @S1@ SOUR\r\n1 TITL Archives de Rouen\r\n1 REPO @R1@\r\n1 PUBL Mairie de Rouen\r\n"
            "0 @I1@ INDI\r\n1 NAME Hélène /Lefèvre/\r\n2 NPFX Mme\r\n2 NSFX aînée\r\n1 NAME Nelly /Lefèvre/\r\n1 SEX F\r\n"
            "1 BIRT\r\n2 DATE 14 JUL 1890\r\n2 PLAC Rouen\r\n3 MAP\r\n4 LATI N49.44\r\n4 LONG E1.10\r\n2 SOUR @S1@\r\n3 PAGE Acte 42\r\n2 NOTE Née à midi\r\n"
            "1 BIRT\r\n2 DATE 15 JUL 1890\r\n"
            "1 DEAT\r\n2 DATE 10 MAY 1965\r\n2 CAUS Vieillesse\r\n2 AGE 74y\r\n"
            "1 DEAT\r\n2 DATE 11 MAY 1965\r\n"
            "1 OCCU Couturière\r\n2 DATE 1920\r\n1 OCCU Brodeuse\r\n"
            "1 RESI\r\n2 ADDR\r\n3 ADR1 12 rue des Lilas\r\n3 POST 69001\r\n3 CITY Lyon\r\n2 NOTE Rue des Fleurs\r\n"
            "1 RESI\r\n2 DATE 1930\r\n"
            "1 BAPM\r\n2 DATE 18 JUL 1890\r\n"
            "1 BURI\r\n2 DATE 12 MAY 1965\r\n"
            "1 CREM\r\n2 DATE 11 MAY 1965\r\n"
            "1 _MILT\r\n2 DATE 1914\r\n"
            "1 OBJE\r\n2 FILE portrait.jpg\r\n"
            "1 FAMC @F1@\r\n2 PEDI adopted\r\n"
            "0 @I2@ INDI\r\n1 NAME Paul /Martin/\r\n1 SEX M\r\n2 SOUR @S1@\r\n"
            "0 @I3@ INDI\r\n1 NAME Luc /Martin/\r\n1 SEX M\r\n"
            "0 @F2@ FAM\r\n1 HUSB @I2@\r\n2 AGE 25y\r\n1 WIFE @I1@\r\n1 CHIL @I3@\r\n2 _FREL Adopted\r\n"
            "1 MARR\r\n2 DATE 10 JUN 1912\r\n2 SOUR @S1@\r\n3 PAGE Mariage 7\r\n"
            "1 MARR\r\n2 DATE 11 JUN 1912\r\n"
            "0 TRLR\r\n"
        ).encode("cp1252")
        code, ap = s.ecrire("/api/donnees/apercevoir", {
            "fichier": "ansi.ged", "format": "gedcom",
            "contenu_b64": base64.b64encode(ged_ansi).decode("ascii"),
        })
        self.assertEqual((code, ap["personnes"], ap["unions"]), (200, 3, 1))
        self.assertEqual((ap["echantillon"][0]["prenom"], ap["echantillon"][0]["nom"]), ("Hélène", "Lefèvre"))
        avert = " ".join(ap["avertissements"])
        for mot_attendu in ("OBJE", "BAPM", "BURI", "CREM", "_MILT", "MAP", "NAME", "PEDI adopted", "CAUS", "AGE", "NPFX", "NSFX", "REPO", "PUBL", "OCCU.DATE", "RESI.NOTE", "MARR", "BIRT", "DEAT", "RESI", "_FREL", "SEX.SOUR"):
            self.assertIn(mot_attendu, avert)

        # Aller-retour GEDCOM : adresse structurée (ADR1/POST/CITY), sources d'événements, notes et deux métiers conservés
        import gedcom
        lu = gedcom.lire_gedcom(ged_ansi)
        self.assertEqual(lu["personnes"][0]["metier"], "Couturière, Brodeuse")
        self.assertEqual(lu["personnes"][0]["adresses"][0]["adresse"], "12 rue des Lilas, 69001, Lyon")
        self.assertEqual(lu["personnes"][0]["sources"], [{"titre": "Archives de Rouen", "dit": "Acte 42"}])
        self.assertIn("Née à midi", lu["personnes"][0]["notes"] or "")
        self.assertEqual(lu["unions"][0]["sources"], [{"titre": "Archives de Rouen", "dit": "Mariage 7"}])
        exporte = gedcom.exporter_gedcom(lu)
        relu = gedcom.lire_gedcom(exporte)
        self.assertEqual(relu["personnes"][0]["sources"], [{"titre": "Archives de Rouen", "dit": "Acte 42"}])
        self.assertEqual(relu["unions"][0]["sources"], [{"titre": "Archives de Rouen", "dit": "Mariage 7"}])

        # JSON mal typé (unions ou enfants non liste) : erreur 400 propre, jamais 500
        bad_u = json.dumps({"personnes": [{"id": "a", "prenom": "A"}], "unions": 5}).encode("utf-8")
        self.assertEqual(s.ecrire("/api/donnees/apercevoir", {"fichier": "bad.json", "format": "json", "contenu_b64": base64.b64encode(bad_u).decode("ascii")})[0], 400)
        bad_e = json.dumps({"personnes": [{"id": "a", "prenom": "A"}, {"id": "b", "prenom": "B"}], "unions": [{"pere": "a", "mere": "b", "enfants": 5}]}).encode("utf-8")
        self.assertEqual(s.ecrire("/api/donnees/apercevoir", {"fichier": "bad2.json", "format": "json", "contenu_b64": base64.b64encode(bad_e).decode("ascii")})[0], 200)

        # Aller-retour JSON complet via /api/donnees/export -> /api/donnees/apercevoir -> /api/donnees/importer
        demo_json = (RACINE / "exemple" / "famille.json").read_bytes()
        code_ja, ap_j = s.ecrire("/api/donnees/apercevoir", {
            "fichier": "famille.json", "format": "json",
            "contenu_b64": base64.b64encode(demo_json).decode("ascii"),
        })
        self.assertEqual((code_ja, ap_j["personnes"], ap_j["unions"]), (200, 307, 131))
        code_ji, res_j = s.ecrire("/api/donnees/importer", {
            "fichier": "famille.json", "format": "json", "mode": "remplacer",
            "contenu_b64": base64.b64encode(demo_json).decode("ascii"),
        })
        self.assertEqual((code_ji, res_j["personnes"], res_j["unions"]), (200, 307, 131))
        code_je, _, body_je = s.demander("GET", "/api/donnees/export?format=json")
        self.assertEqual(code_je, 200)
        export_j = json.loads(body_je)
        self.assertEqual((len(export_j["personnes"]), len(export_j["unions"])), (307, 131))
        lucas = next(p for p in export_j["personnes"] if p["id"] == "lucas-moreau-1996")
        self.assertTrue(lucas["vivant"])
        self.assertEqual(lucas["confiance"], "sure")
        self.assertIn("démonstration", lucas.get("biographie", ""))

        # GEDCOM UTF-16 avec BOM
        ged_u16 = (
            "0 HEAD\n1 CHAR UNICODE\n"
            "0 @I1@ INDI\n1 NAME Émile /Château/\n1 SEX M\n"
            "0 TRLR\n"
        ).encode("utf-16")
        code2, ap2 = s.ecrire("/api/donnees/apercevoir", {
            "fichier": "u16.ged", "format": "gedcom",
            "contenu_b64": base64.b64encode(ged_u16).decode("ascii"),
        })
        self.assertEqual((code2, ap2["personnes"]), (200, 1))
        self.assertEqual((ap2["echantillon"][0]["prenom"], ap2["echantillon"][0]["nom"]), ("Émile", "Château"))

    def test_sante_avec_hote_public(self):
        s = self.lancer(GENEALOGIE_HOTE="genealogie.exemple.fr", GENEALOGIE_AUTH="local", GENEALOGIE_MODIFS=str(self.dossier))
        # /api/sante répond 200 sur loopback même sans l'en-tête Host public (HEALTHCHECK Docker)
        code, _, body = s.demander("GET", "/api/sante")
        self.assertEqual((code, json.loads(body)), (200, {"ok": True}))


class AuthLocaleHttp(AvecServeur):
    def test_login_setup_comptes_et_blocage(self):
        s = self.lancer(GENEALOGIE_AUTH="local", GENEALOGIE_MODIFS=str(self.dossier))

        # Sans session : redirection vers /login et 401 sur l'API et les données
        code, ent, _ = s.demander("GET", "/")
        self.assertEqual((code, ent["location"].startswith("/login")), (302, True))
        self.assertEqual(s.demander("GET", "/api/moi")[0], 401)
        self.assertEqual(s.demander("GET", "/donnees/famille.json")[0], 401)
        code_l, _, page_l = s.demander("GET", "/login")
        self.assertEqual(code_l, 200)
        self.assertIn(b"administrateur", page_l)

        # Premier lancement : création du compte administrateur
        base = {"Origin": s.site, "X-Genealogie": "1", "Content-Type": "application/json"}
        code, ent, body = s.demander("POST", "/api/setup", json.dumps({"identifiant": "admin", "prenom": "Admin", "mot_de_passe": "Secret1234!"}).encode(), base)
        self.assertEqual(code, 200)
        cookie_admin = ent["set-cookie"].split(";", 1)[0]
        self.assertIn("genealogie_session=", cookie_admin)

        # Accès authentifié admin
        moi = s.lire("/api/moi", {"Cookie": cookie_admin})[1]
        self.assertEqual((moi["admin"], moi["modifiable"], moi["auth"]), (True, True, "local"))
        self.assertEqual(s.demander("GET", "/donnees/famille.json", entetes={"Cookie": cookie_admin})[0], 200)

        # Mauvais mot de passe refusé
        self.assertEqual(s.ecrire("/api/login", {"identifiant": "admin", "mot_de_passe": "faux"})[0], 401)

        # Création d'un proche invité depuis /api/comptes
        code_c, res_c = s.ecrire("/api/comptes", {"prenom": "Marie", "nom": "Invite", "email": ""}, entetes={"Cookie": cookie_admin})
        self.assertEqual(code_c, 201)
        ident_p, passe_p = res_c["identifiant"], res_c["motDePasse"]

        # Connexion du proche : doit changer son mot de passe provisoire
        code_p, ent_p, body_p = s.demander("POST", "/api/login", json.dumps({"identifiant": ident_p, "mot_de_passe": passe_p}).encode(), base)
        self.assertEqual((code_p, json.loads(body_p)["doit_changer"]), (200, True))
        cookie_p = ent_p["set-cookie"].split(";", 1)[0]
        self.assertEqual(s.demander("GET", "/donnees/famille.json", entetes={"Cookie": cookie_p})[0], 403)

        # Changement de mot de passe
        code_ch, ent_ch, _ = s.demander("POST", "/api/mot-de-passe", json.dumps({"ancien": passe_p, "nouveau": "NouveauPass99!"}).encode(), {**base, "Cookie": cookie_p})
        self.assertEqual(code_ch, 200)
        cookie_p = ent_ch["set-cookie"].split(";", 1)[0]
        self.assertEqual(s.demander("GET", "/donnees/famille.json", entetes={"Cookie": cookie_p})[0], 200)
        self.assertEqual(s.lire("/api/journal", {"Cookie": cookie_p})[0], 403)  # non-admin

        # Blocage immédiat par l'admin
        self.assertEqual(s.ecrire("/api/acces", {"identifiant": ident_p, "bloque": True}, entetes={"Cookie": cookie_admin})[0], 200)
        self.assertEqual(s.demander("GET", "/donnees/famille.json", entetes={"Cookie": cookie_p})[0], 403)
        self.assertEqual(s.ecrire("/api/acces", {"identifiant": ident_p, "bloque": False}, entetes={"Cookie": cookie_admin})[0], 200)
        self.assertEqual(s.demander("GET", "/donnees/famille.json", entetes={"Cookie": cookie_p})[0], 200)


# ---------------------------------------------------------------- les vraies données, en lecture

@unittest.skipUnless((RACINE / "donnees" / "famille.json").is_file(), "pas de données ici")
class VraiesDonnees(unittest.TestCase):
    def test_journal_vide_et_annule(self):
        donnees = RACINE / "donnees"
        brut = {n: (donnees / f"{n}.json").read_bytes() if (donnees / f"{n}.json").is_file() else None for n in modifs.Modifs.FICHIERS}
        with tempfile.TemporaryDirectory() as tmp:
            m = modifs.Modifs(donnees, Path(tmp))
            for nom in ("famille", "noms", "armes"):
                self.assertEqual(m.document(nom)[0], brut[nom], nom)
            etat = modifs.rejouer(brut, [])
            for nom in ("famille", "noms", "armes", "vies"):  # même relu puis réécrit, rien ne bouge
                d = etat.document(nom)
                if nom == "vies":
                    self.assertEqual(len({h.pop("cle") for h in d["honneurs"]}), len(d["honneurs"]))
                self.assertEqual(d, json.loads(brut[nom]), nom)
            p = json.loads(brut["famille"])["personnes"][0]
            debut = time.monotonic()
            m.ecrire({"version": 0, "gestes": [P(p["id"], metier="Essai")]}, "essai", "Essai")
            apres = json.loads(m.document("famille")[0])
            duree = time.monotonic() - debut
            self.assertEqual(apres["personnes"][0]["metier"], "Essai")
            m.annuler([1], False, "essai", "Essai")
            self.assertEqual(m.document("famille")[0], brut["famille"])
            print(f"\n  {len(apres['personnes'])} personnes : écrire puis relire en {duree:.2f} s", file=sys.stderr)


def faux_comptes():
    import comptes  # dans ce même processus : l'arrêter arrête tout
    kc = FauxKeycloak("secret")
    jeton = "jeton-d-essai-pour-les-ecrans-seulement"
    os.environ.update(env_comptes(kc, jeton, os.environ.get("COMPTES_PORT", "4190")))
    print(f"COMPTES_URL=http://127.0.0.1:{os.environ['COMPTES_PORT']} COMPTES_JETON={jeton}", flush=True)
    comptes.main()


if __name__ == "__main__":
    if "--faux-comptes" in sys.argv:
        faux_comptes()
    else:
        unittest.main()
