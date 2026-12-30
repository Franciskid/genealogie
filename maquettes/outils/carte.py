#!/usr/bin/env python3
"""Place les lieux de l'arbre sur la carte : donnees/carte.json.

    python3 maquettes/outils/carte.py --repertoires <dossier> [--telecharger] [--rapport <fichier.md>]

Tout se fait sur cet ordinateur. Les répertoires publics (communes de geo.api.gouv.fr, GeoNames, Base adresse
nationale) sont pris en entier puis lus ici : aucun lieu de la famille n'est envoyé à un service de recherche.

--telecharger va chercher les fichiers qui manquent dans le dossier.
donnees/carte-choix.json, s'il existe, tranche à la main les cas difficiles (jamais dans git) :
    {"lieux": {"<écrit ainsi>": {"comme": "<autre écriture>"} | {"nom", "lat", "lon", "precision", "pays"?, "departement"?, "incertain"?} | null}}
null veut dire : ce n'est pas un lieu.

Sortie : {"lieux": {"<écrit ainsi>": {"id", "incertain"?}}, "points": {id: {"nom", "lat", "lon", "precision":
"adresse|lieu-dit|commune|region", "pays", "departement"}}, "residences": [{"personne", "id", "adresse", "date"}], "sans": [...]}
"""
from __future__ import annotations

import argparse
import csv
import gzip
import io
import json
import math
import re
import sys
import unicodedata
import urllib.request
import zipfile
from collections import defaultdict
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent.parent
API = "https://geo.api.gouv.fr"
GEONAMES = "https://download.geonames.org/export/dump"
BAN = "https://adresse.data.gouv.fr/data/ban/adresses/latest/csv"
PAYS_DETAIL = ("BE", "ES", "IT", "RU")  # leurs villages entiers, en plus des villes du monde
FICHIERS = {
    "communes.json": f"{API}/communes?fields=nom,code,centre,codeDepartement,population&format=json",
    "arrondissements.json": f"{API}/communes?type=arrondissement-municipal&fields=nom,code,centre,codeDepartement,population&format=json",
    "anciennes.json": f"{API}/communes_associees_deleguees?fields=nom,code,centre,codeDepartement,chefLieu",
    "departements.json": f"{API}/departements?fields=nom,code",
    "cities500.zip": f"{GEONAMES}/cities500.zip",
    "FR.zip": f"{GEONAMES}/FR.zip",
    **{f"{c}.zip": f"{GEONAMES}/{c}.zip" for c in PAYS_DETAIL},
}

# Ce qui ne dépend d'aucune famille : les noms d'autrefois et les grandes régions.
PAYS = {"france": "FR", "italie": "IT", "italia": "IT", "espagne": "ES", "espana": "ES", "belgique": "BE", "allemagne": "DE", "suisse": "CH",
        "royaume uni": "GB", "angleterre": "GB", "england": "GB", "russie": "RU", "pologne": "PL", "turquie": "TR", "grc": "TR", "israel": "IL",
        "palestine": "IL", "liban": "LB", "syrie": "SY", "egypte": "EG", "algerie": "DZ", "tunisie": "TN", "maroc": "MA", "haiti": "HT",
        "saint domingue": "HT", "navarre": "ES", "lombardie": "IT", "piemont": "IT", "toscane": "IT", "cote d ivoire": "CI", "paraguay": "PY", "chili": "CL", "colombie": "CO", "perou": "PE", "martinique": "MQ",
        "guadeloupe": "GP", "reunion": "RE", "canada": "CA", "portugal": "PT", "pays bas": "NL", "autriche": "AT", "pays de galles": "GB"}
NOMS_PAYS = {"FR": "France", "IT": "Italie", "ES": "Espagne", "BE": "Belgique", "DE": "Allemagne", "CH": "Suisse", "GB": "Royaume-Uni", "RU": "Russie",
             "PL": "Pologne", "TR": "Turquie", "IL": "Israël", "PS": "Palestine", "LB": "Liban", "SY": "Syrie", "EG": "Égypte", "DZ": "Algérie",
             "TN": "Tunisie", "MA": "Maroc", "HT": "Haïti", "CI": "Côte d’Ivoire", "PY": "Paraguay", "CL": "Chili", "CO": "Colombie", "PE": "Pérou",
             "MQ": "Martinique", "GP": "Guadeloupe", "RE": "Réunion", "CA": "Canada", "PT": "Portugal", "NL": "Pays-Bas", "AT": "Autriche",
             "SN": "Sénégal", "NE": "Niger", "MY": "Malaisie", "AE": "Émirats arabes unis", "DO": "République dominicaine", "SA": "Arabie saoudite",
             "GR": "Grèce", "MC": "Monaco", "UA": "Ukraine", "BY": "Biélorussie", "JO": "Jordanie", "US": "États-Unis", "HU": "Hongrie", "SE": "Suède",
             "DK": "Danemark", "FI": "Finlande", "MT": "Malte", "CY": "Chypre", "RO": "Roumanie", "CZ": "Tchéquie", "GY": "Guyana", "GF": "Guyane"}
REGIONS = {  # un pays ou une province seuls : le milieu, et c'est dit
    "italie": (42.8, 12.8, "IT"), "egypte": (26.8, 30.0, "EG"), "palestine": (31.9, 35.2, "PS"), "terre sainte": (31.9, 35.2, "PS"), "royaume uni": (53.0, -1.6, "GB"),
    "angleterre": (52.6, -1.4, "GB"), "espagne": (40.2, -3.6, "ES"), "allemagne": (51.0, 10.0, "DE"), "russie": (55.7, 45.0, "RU"), "belgique": (50.6, 4.6, "BE"),
    "saint domingue": (19.3, -72.4, "HT"), "haiti": (19.0, -72.4, "HT"), "reunion": (-21.11, 55.53, "RE"), "martinique": (14.65, -61.0, "MQ"),
    "guadeloupe": (16.2, -61.55, "GP"), "corse": (42.15, 9.1, "FR"), "bretagne": (48.2, -2.9, "FR"), "normandie": (49.1, 0.2, "FR"), "picardie": (49.7, 2.8, "FR"),
    "perigord": (45.1, 0.75, "FR"), "quercy": (44.55, 1.55, "FR"), "aragon": (41.6, -0.7, "ES"), "pays de soule": (43.15, -0.88, "FR"), "argonne": (49.2, 5.0, "FR"),
    "republique dominicaine": (18.8, -70.2, "DO"), "algerie": (36.6, 3.0, "DZ")}
AUTREFOIS_PAYS = {"constantinople": "TR", "nicee": "TR", "heraclee": "TR", "ascalon": "IL", "acre": "IL", "saint jean d acre": "IL", "alep": "SY",
                  "magence": "DE", "regensbourg": "DE", "saragosse": "ES", "cordoue": "ES", "cordoba": "ES", "sverdlovsk": "RU", "oukhta": "RU",
                  "vyszogrod": "PL", "xativa": "ES", "llorca": "ES", "lunenbourg": "DE", "cap francais": "HT", "atapuerca": "ES"}
AUTREFOIS = {  # nom d'alors -> nom d'aujourd'hui, ou les coordonnées quand le lieu n'est plus une ville
    "constantinople": "Istanbul", "nicee": "Iznik", "heraclee": "Eregli", "cesaree": (32.5, 34.892, "IL", "Césarée"), "ascalon": "Ashkelon",
    "acre": "Akko", "saint jean d acre": "Akko", "alep": "Aleppo", "magence": "Mainz", "regensbourg": "Regensburg", "saragosse": "Zaragoza",
    "mont pelerin": (34.4341, 35.8441, "LB", "Mont-Pèlerin (Tripoli)"), "cordoue": "Córdoba", "cordoba": "Córdoba", "sverdlovsk": "Yekaterinburg",
    "oukhta": "Ukhta", "vyszogrod": "Wyszogród", "xativa": "Xàtiva", "llorca": "Lorca", "lunenbourg": "Lüneburg", "cap francais": "Cap-Haïtien",
    "cephalonie": (38.18, 20.49, "GR", "Céphalonie"), "atapuerca": "Atapuerca", "aboukir": (31.32, 30.06, "EG", "Aboukir"),
    "bataille de fontenoy": (50.564, 3.481, "BE", "Fontenoy"), "monte cassino": (41.49, 13.814, "IT", "Mont-Cassin"), "muradal": (38.37, -3.52, "ES", "Muradal")}
# Ce qui précise sans déplacer : il reste à trouver la commune.
DETAIL = re.compile(r"^(chateau|manoir|abbaye|prieure|domaine|hameau|village|maison|eglise|cathedrale|chapelle|paroisse|monastere|camp|prison|hotel)\b")
CONTRAT = re.compile(r"^(contrat|mariage)\b")
DOUTE = re.compile(r"\?|\bprobable|a confirmer|selon\b|snippet|non verifie")
TRAIT = re.compile(r"\s*[—–]\s*")


def plat(s: str) -> str:
    s = unicodedata.normalize("NFD", str(s or "").replace("’", "'")).encode("ascii", "ignore").decode().lower()
    s = re.sub(r"['’\-./]", " ", s)
    s = re.sub(r"\bste\b", "sainte", re.sub(r"\bst\b", "saint", s))
    return " ".join(s.split())


def sans_article(s: str) -> str:
    return re.sub(r"^(le|la|les|l) ", "", s)


def km(a, b) -> float:
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    d = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 12742 * math.asin(math.sqrt(d))


def slug(s: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", plat(s)).strip("-")


class Repertoires:
    def __init__(self, dossier: Path):
        self.dossier = dossier
        lire = lambda n: json.loads((dossier / n).read_text("utf-8"))
        self.departements = {d["code"]: d["nom"] for d in lire("departements.json")}
        self.departement_de = {plat(n): c for c, n in self.departements.items()}
        self.communes = defaultdict(list)  # nom -> [candidats]
        self.par_code = {}
        for source, sorte in (("communes.json", "commune"), ("arrondissements.json", "arrondissement"), ("anciennes.json", "ancienne")):
            for c in lire(source):
                if not c.get("centre"):
                    continue
                lon, lat = c["centre"]["coordinates"]
                dep = c.get("codeDepartement") or c["code"][:2]
                x = {"id": f"c-{c['code']}", "nom": re.sub(r"\s+Arrondissement$", "", c["nom"]), "lat": round(lat, 4), "lon": round(lon, 4), "pays": "FR", "dep": dep,
                     "pop": c.get("population") or 0, "sorte": sorte, "precision": "commune"}
                self.communes[plat(c["nom"])].append(x)
                if sans_article(plat(c["nom"])) != plat(c["nom"]):
                    self.communes[sans_article(plat(c["nom"]))].append(x)
                self.par_code.setdefault(c["code"], x)
        # Les anciennes communes des bases n'ont pas de population : la commune d'aujourd'hui reste devant à nom égal.
        self.pays_fr = defaultdict(list)  # châteaux et hameaux de France
        for r in self._geonames("FR.zip", "FR.txt"):
            classe, code = r[6], r[7]
            if not (classe == "P" or code in ("CSTL", "LCTY", "EST", "FRM", "ABBY", "MSTY")):
                continue
            x = {"nom": r[1], "lat": float(r[4]), "lon": float(r[5]), "dep": r[11], "code": code, "gid": r[0], "pop": int(r[14] or 0), "insee": r[13]}
            for n in {plat(r[1]), *(plat(a) for a in r[3].split(",") if a)}:
                if n:
                    self.pays_fr[n].append(x)
        self.monde = defaultdict(list)
        vus = set()
        for archive, nom, villages in [("cities500.zip", "cities500.txt", False), *[(f"{c}.zip", f"{c}.txt", True) for c in PAYS_DETAIL]]:
            for r in self._geonames(archive, nom):
                if r[8] == "FR" or r[0] in vus or r[6] != "P":
                    continue
                vus.add(r[0])
                x = {"id": f"w-{r[0]}", "nom": r[1], "lat": round(float(r[4]), 4), "lon": round(float(r[5]), 4), "pays": r[8], "dep": "",
                     "pop": int(r[14] or 0), "precision": "commune"}
                for n in {plat(r[1]), plat(r[2]), *(plat(a) for a in r[3].split(",") if a)}:
                    if n:
                        self.monde[n].append(x)

    def _geonames(self, archive, nom):
        chemin = self.dossier / archive
        if not chemin.is_file():
            return
        with zipfile.ZipFile(chemin) as z, z.open(nom) as f:
            for ligne in io.TextIOWrapper(f, "utf-8"):
                yield ligne.rstrip("\n").split("\t")

    def centre_departement(self, code):
        l = list({c["id"]: c for cs in self.communes.values() for c in cs if c["dep"] == code and c["sorte"] == "commune"}.values())
        return (round(sum(c["lat"] for c in l) / len(l), 4), round(sum(c["lon"] for c in l) / len(l), 4)) if l else None


class Lecture:
    """Ce qu'une écriture dit : le nom, les indices (département, pays, commune voisine), le détail, le doute."""

    def __init__(self, texte: str, rep: Repertoires):
        t = texte.strip()
        self.texte = t
        self.doute = bool(DOUTE.search(plat(t) + (" ?" if "?" in t else "")))
        self.dep = self.pays = self.region = None
        self.detail = []
        self.voisins = []  # d'autres noms de lieux écrits à côté
        entre = re.findall(r"\(([^()]*)\)?", t)
        corps = re.sub(r"\([^()]*\)?", " ", t)
        corps = TRAIT.split(corps)[0]
        corps = re.sub(r"^\s*(probablement |inhumée? (au|à) |en |sur la route de |[ée]chafaud r[ée]volutionnaire de )", "", corps, flags=re.I)
        corps = corps.split(" / ")[-1]
        corps = re.split(r"\s+ou\s+", corps)[0]  # « Tel-Bourg ou Tel-Ville » : la première, et c'est dit plus haut
        corps = re.sub(r",?\s+près de\s+", ", près de ", corps)
        parties = [p.strip(" ?.;") for p in re.split(r"[,;]", corps) if p.strip(" ?.;")]
        entre = entre + [p.split(" ", 2)[2] for p in parties if re.match(r"(près|paroisse|commune) de ", p, re.I)] + [p[len("près "):] for p in parties if p.startswith("près ")]
        entre = [re.sub(r"^(paroisse|commune|près) (de |d['’])", "", e, flags=re.I) for e in entre]
        parties = [p for p in parties if not re.match(r"(près|commune) de ", p, re.I)]
        # « Château des Ormeaux à Val-Imaginaire » : la commune après « à »
        if parties and DETAIL.match(plat(parties[0])) and " à " in parties[0]:
            avant, apres = parties[0].rsplit(" à ", 1)
            parties[0] = avant
            entre = entre + [apres]
        indices = [p.strip(" ?.") for e in entre for p in re.split(r"[,;]", e) if p.strip(" ?.")]
        if len(parties) > 1 or indices:
            for p in list(parties[1:]):
                if self._indice(p, rep):
                    parties.remove(p)
        for p in indices:
            if self._indice(p, rep):
                continue
            n = plat(p)
            if n.startswith("aujourd hui "):  # « Saint-Domingue, aujourd'hui Haïti »
                self._indice(p.split(" ", 1)[1], rep)
            elif DETAIL.match(n) or CONTRAT.match(n) or len(n.split()) > 6:
                self.detail.append(p)
            else:
                self.voisins.append(re.sub(r"^(commune|juridiction|diocese) (de |d')", "", p, flags=re.I))
        self.parties = parties

    def _indice(self, p: str, rep: Repertoires) -> bool:
        n = plat(p)
        if re.fullmatch(r"\d{2}", n) and n in rep.departements:
            self.dep = n
        elif n in rep.departement_de:
            self.dep = rep.departement_de[n]
        elif n in PAYS:
            self.pays = PAYS[n]
        elif n in REGIONS and REGIONS[n][2] == "FR":
            self.region = n
        elif " " in n and n.split()[-1] in PAYS and len(n.split()) == 2:  # « Israël Palestine »
            self.pays = PAYS[n.split()[0]] if n.split()[0] in PAYS else PAYS[n.split()[-1]]
        else:
            return False
        return True


class Placeur:
    def __init__(self, rep: Repertoires):
        self.rep = rep
        self.chateaux, self.connus = {}, {}

    def approchants(self, nom: str, dep=None):
        """Une écriture voisine : le nom sans sa rivière, une lettre de différence, un « sur » en trop."""
        n = plat(nom)
        if len(n) < 5:
            return []
        if not hasattr(self, "noms_fr"):
            self.noms_fr = list(self.rep.communes)
        voulus = {n.replace(" sur ", " "), n.replace("y", "i"), n.replace("die", "dye")}

        def proche(x):
            if x in voulus or (dep and x.startswith(n + " ")):
                return True
            if len(n) < 7 or abs(len(x) - len(n)) > 1 or x[0] != n[0]:
                return False
            i = next((i for i, (a, b) in enumerate(zip(x, n)) if a != b), min(len(x), len(n)))
            return x[i + 1:] == n[i + 1:] or x[i:] == n[i + 1:] or x[i + 1:] == n[i:]

        l = {c["id"]: c for x in self.noms_fr if proche(x) for c in self.rep.communes[x] if not dep or c["dep"] == dep}
        return list(l.values())

    def candidats_fr(self, nom: str, dep=None):
        n = plat(nom)
        l = self.rep.communes.get(n) or self.rep.communes.get(sans_article(n)) or []
        l = list({c["id"]: c for c in l}.values())
        if dep:
            l = [c for c in l if c["dep"] == dep]
        courantes = [c for c in l if c["sorte"] != "ancienne"]
        codes = {c["id"] for c in courantes}
        return courantes + [c for c in l if c["sorte"] == "ancienne" and c["id"] not in codes]

    def hameau(self, nom: str, pres=None, dep=None, rayon=12, chateau=False):
        """Un château ou un lieu-dit de ce nom, près d'une commune ou dans un département."""
        n = plat(nom)
        l = list(self.rep.pays_fr.get(n, []))
        court = re.sub(r"^(chateau|manoir|abbaye|domaine|hameau|village) (de |d |du |de la |des )?", "", n)
        if court != n:
            l += [x for x in self.rep.pays_fr.get(court, []) if not chateau or x["code"] in ("CSTL", "ABBY")]
            l += self.rep.pays_fr.get("chateau de " + court, []) if chateau else []
        if chateau:
            l = [x for x in l if x["code"] in ("CSTL", "ABBY", "MSTY", "PPL", "PPLL", "LCTY", "EST", "FRM")]
            l.sort(key=lambda x: x["code"] != "CSTL")
        if dep:
            l = [x for x in l if x["dep"] == dep]
        if pres:
            l = [x for x in l if km((x["lat"], x["lon"]), pres) <= rayon]
            l.sort(key=lambda x: (chateau and x["code"] != "CSTL", km((x["lat"], x["lon"]), pres)))
        return l

    def choisir(self, candidats, contexte):
        """Parmi des homonymes : la grande ville si elle écrase les autres, sinon la plus proche de la famille."""
        if len(candidats) == 1:
            return candidats[0], None
        tri = sorted(candidats, key=lambda c: -c["pop"])
        if tri[0]["pop"] > 15000 and tri[0]["pop"] > 8 * max(1, tri[1]["pop"]):
            return tri[0], None
        if contexte:
            def ecart(c):
                d = sorted((km((c["lat"], c["lon"]), p), p) for p in contexte)
                proches = [x for x, _ in d[: max(1, len(d) // 3)]]
                return sum(proches) / len(proches)
            notes = sorted((ecart(c) - 8 * math.log10(1 + c["pop"]), c) if len(candidats) < 2 else (ecart(c) - 8 * math.log10(1 + c["pop"]), i, c) for i, c in enumerate(candidats))
            (a, _, c), (b, _, autre) = notes[0], notes[1]
            sur = a < 60 and b - a > 60
            return c, None if sur else f"{len(candidats)} communes portent ce nom ; choisie d’après les autres lieux de la famille"
        return tri[0], f"{len(candidats)} communes portent ce nom ; la plus peuplée est retenue"

    def etranger(self, nom: str, pays=None, contexte=()):
        n = plat(nom)
        l = self.rep.monde.get(n, []) or self.rep.monde.get(sans_article(n), [])
        if pays:
            l = [x for x in l if x["pays"] == pays or (pays == "IL" and x["pays"] == "PS")]
        if not l:
            return None, None
        exacts = [x for x in l if plat(x["nom"]) == n]
        ici = list(contexte) or [(46.6, 2.4)]
        poids = lambda x: (x["pop"] + 500) / (1 + min(km((x["lat"], x["lon"]), p) for p in ici) / 300) ** 2
        tri = sorted(l, key=lambda x: -poids(x))
        best = tri[0]
        if exacts and max(poids(x) for x in exacts) * 20 > poids(best):
            best = max(exacts, key=poids)
        doute = None
        autres = [x for x in tri if x is not best and km((x["lat"], x["lon"]), (best["lat"], best["lon"])) > 30]
        if not pays and autres and poids(autres[0]) * 4 > poids(best):
            doute = "Plusieurs villes du monde portent ce nom ; la plus peuplée est retenue"
        return best, doute

    def region(self, cle, nom=None):
        lat, lon, pays = REGIONS[cle]
        return {"id": f"r-{slug(cle)}", "nom": nom or cle.title(), "lat": lat, "lon": lon, "pays": pays, "dep": "", "precision": "region"}

    def autrefois(self, n):
        a = AUTREFOIS.get(n)
        if a is None:
            return None, None
        if isinstance(a, tuple):
            lat, lon, pays, nom = a
            return {"id": f"h-{slug(nom)}", "nom": nom, "lat": lat, "lon": lon, "pays": pays, "dep": "", "precision": "lieu-dit"}, None
        return self.etranger(a, AUTREFOIS_PAYS.get(n))

    def chateau(self, texte, contexte):
        """Un château déjà situé à la main dans lieux.json, cité ici plus court."""
        t = plat(texte)
        for cle, p in self.chateaux.items():
            if (re.search(rf"\bchateau (de |d |du )?{cle}\b", t) or t == cle) and (not contexte or min(km((p["lat"], p["lon"]), x) for x in contexte) < 200):
                return p
        return None

    def placer(self, texte: str, contexte=()):
        """(point, doute) ou (None, raison)."""
        lu = Lecture(texte, self.rep)
        n_tout = plat(texte)
        doute = "La source le donne sans certitude" if lu.doute else None

        def rendre(p, d=None):
            return p, d or doute

        if re.match(r"^\d+$", n_tout) or re.match(r"^contrat\b", n_tout):  # un acte, un numéro : pas un lieu
            return None, "pas un lieu"
        connu = self.chateau(texte, contexte)
        if connu:
            return rendre(connu)
        if lu.region:  # la province écrite à côté aide à choisir entre homonymes
            contexte = [REGIONS[lu.region][:2]] * 4 + list(contexte)

        # « contrat de mariage », « contrat devant … » : un acte, pas un lieu (sauf « contrat à X »)
        parties = [p for p in lu.parties if not CONTRAT.match(plat(p))]
        if not parties:
            if lu.voisins:
                parties, lu.voisins = [lu.voisins[0]], lu.voisins[1:]
            elif lu.pays:
                return rendre(self.region(next(k for k, v in REGIONS.items() if v[2] == lu.pays)) if any(v[2] == lu.pays for v in REGIONS.values()) else None)
            else:
                return None, "pas un lieu"

        # des phrases : « bataille de X », « mort devant X »
        for cle in AUTREFOIS:
            if re.search(rf"\b{cle}\b", n_tout) and (" " in cle or any(plat(p) == cle for p in parties) or re.search(rf"\b(devant|bataille d|bataille de) {cle}\b", n_tout)):
                p, d = self.autrefois(cle)
                if p:
                    return rendre(p, d)
        parties = [re.sub(r"\s+et\s+.*$", "", p) if " et " in p and not self.candidats_fr(p) else p for p in parties]
        if re.search(r"\b(ou)\b", n_tout) or n_tout.startswith("sur la route"):
            doute = doute or "Deux lieux possibles, ou un lieu seulement approché"
        nom = parties[0]
        n = plat(nom)

        m = re.match(r"^code (\d{5})", n)
        if m and m.group(1) in self.rep.par_code:
            return rendre(self.rep.par_code[m.group(1)])
        # Paris, Lyon, Marseille et leurs arrondissements
        m = re.match(r"^(paris|lyon|marseille) (\d{1,2})\s*(e|er|eme)?\b|^(paris) ([xvi]+)\b|^(paris) (10e) ancien", n)
        if m and "ancien" not in n:
            ville = (m.group(1) or m.group(4)).title()
            num = int(m.group(2)) if m.group(2) else {"v": 5, "vi": 6, "vii": 7, "viii": 8, "xi": 11, "xv": 15, "xvi": 16, "xvii": 17, "xviii": 18}.get(m.group(5))
            base = {"Paris": 75100, "Lyon": 69380, "Marseille": 13200}[ville]
            code = str(base + num) if num else None
            if code in self.rep.par_code:
                return rendre(self.rep.par_code[code])
        if n.startswith("saint louis des invalides"):
            return rendre(self.rep.par_code.get("75107"))
        if re.match(r"^(paris|lyon|marseille)\b", n):
            return rendre(self.candidats_fr(n.split()[0])[0])

        if n in REGIONS and not lu.voisins and not lu.dep and not self.candidats_fr(nom):
            return rendre(self.region(n, nom))
        if len(parties) == 1 and not lu.voisins and n in self.rep.departement_de and not self.candidats_fr(nom):
            code = self.rep.departement_de[n]
            c = self.rep.centre_departement(code)
            return rendre({"id": f"d-{code}", "nom": self.rep.departements[code], "lat": c[0], "lon": c[1], "pays": "FR", "dep": code, "precision": "region"})
        if n in REGIONS and n not in self.rep.communes:
            return rendre(self.region(n, nom))
        su = self.connus.get(n)
        if su and not lu.pays and (not lu.dep or su[0]["dep"] == lu.dep):
            return rendre(su[0], su[1])
        if n in AUTREFOIS:
            p, d = self.autrefois(n)
            if p:
                return rendre(p, d)

        if lu.pays and lu.pays not in ("FR", "MQ", "GP", "RE", "GF"):
            for essai in [*parties, *lu.voisins]:
                p, d = self.autrefois(plat(essai))
                if not p:
                    p, d = self.etranger(essai, lu.pays, contexte)
                if not p and " de " in essai:  # « Saint-Inventé de Grande-Ville »
                    p, d = self.etranger(essai.rsplit(" de ", 1)[1], lu.pays, contexte)
                if p:
                    return rendre(p, d)
            if n in AUTREFOIS or plat(lu.parties[0]) in REGIONS:
                return rendre(self.region(plat(lu.parties[0])))
            r = next((k for k, v in REGIONS.items() if v[2] == lu.pays), None)
            return (self.region(r), f"« {nom} » introuvable : placé au milieu du pays") if r else (None, "introuvable")

        # Un château, une abbaye, un domaine : la commune écrite à côté, puis le lieu exact s'il est connu.
        castel = bool(DETAIL.match(n)) or n.startswith("sermet") or n.startswith("abbaye")
        autres = [*parties[1:], *lu.voisins]
        communes_dites = [(a, self.candidats_fr(a, lu.dep)) for a in autres]
        communes_dites = [(a, c) for a, c in communes_dites if c and not DETAIL.match(plat(a)) and plat(a) not in ("", n)]
        principale = self.candidats_fr(nom, lu.dep)
        grande = principale and max(c["pop"] for c in principale) > 20000
        if communes_dites and not grande:
            # « Lieu-dit (Commune) » ou « Lieu-dit, Commune » : d'abord le lieu dans cette commune
            for _, cands in communes_dites:
                c, d = self.choisir(cands, contexte)
                h = self.hameau(nom, pres=(c["lat"], c["lon"]), chateau=castel)
                if h and (castel or not principale or plat(nom) != plat(c["nom"])):
                    return rendre(self.lieudit(h[0], c), d)
                if not principale or castel or all(km((x["lat"], x["lon"]), (c["lat"], c["lon"])) > 40 for x in principale):
                    return rendre(c, d)
        if castel:
            h = self.hameau(nom, dep=lu.dep, chateau=True)
            if len(h) > 1 and contexte:
                h.sort(key=lambda x: min(km((x["lat"], x["lon"]), p) for p in contexte))
            if h:
                d = "Plusieurs lieux portent ce nom ; le plus proche de la famille est retenu" if len(h) > 1 and km((h[0]["lat"], h[0]["lon"]), (h[-1]["lat"], h[-1]["lon"])) > 30 else None
                return rendre(self.lieudit(h[0]), d)
            # « Château de Val-Imaginaire » : la commune du même nom
            reste = re.sub(r"^(Château|château|Abbaye|abbaye|Domaine|Manoir)\s+(de la |de |d['’]|du |des )?", "", nom)
            c = self.candidats_fr(reste, lu.dep)
            if c:
                p, d = self.choisir(c, contexte)
                return rendre(p, d or "Le château n’est pas localisé : placé sur la commune de même nom")
        if principale and not lu.dep and not lu.voisins and max(c["pop"] for c in principale) < 2000 and (not contexte or min(km((c["lat"], c["lon"]), q) for c in principale for q in contexte) > 120):
            p, _ = self.etranger(nom, contexte=contexte)
            if p and p["pop"] > 40000:
                return rendre(p, f"Un village de France porte aussi ce nom ; la ville ({NOMS_PAYS.get(p['pays'], p['pays'])}) est retenue")
        if principale:
            c, d = self.choisir(principale, contexte)
            for detail in [*parties[1:], *lu.detail]:  # « Val-Imaginaire (hameau des Ormeaux) »
                if DETAIL.match(plat(detail)):
                    mot = re.sub(r"^\w+\s+(de la |de |d['’]|du |des )?", "", detail)
                    h = self.hameau(mot, pres=(c["lat"], c["lon"]), chateau=plat(detail).startswith(("chateau", "abbaye")))
                    if h:
                        return rendre(self.lieudit(h[0], c), d)
            return rendre(c, d)
        # « Val (Val-Imaginaire) », « Val-Imaginaire, paroisse … » : une écriture plus longue ou plus courte
        for a, cands in communes_dites:
            c, d = self.choisir(cands, contexte)
            return rendre(c, d)
        if lu.dep:
            a = self.approchants(nom, lu.dep)
            if a:
                c, _ = self.choisir(a, contexte)
                return rendre(c, f"Écriture approchée : « {c['nom']} »")
        elif not self.hameau(nom, pres=contexte[0] if contexte else None, rayon=60):
            # une grande ville étrangère du même nom passe devant une écriture voisine : « Bruxelles » n'est pas Brutelles
            p, d = self.etranger(nom, contexte=contexte)
            if p and p["pop"] > 8000:
                return rendre(p, d)
            a = self.approchants(nom)
            if contexte:  # un nom écourté : la commune plus longue près de la famille
                pres = [c for x in self.noms_fr if x.startswith(plat(nom) + " ") for c in self.rep.communes[x] if min(km((c["lat"], c["lon"]), q) for q in contexte) < 60]
                a = pres or a
            if a and len(a) < 4:
                c, _ = self.choisir(a, contexte)
                return rendre(c, f"Écriture approchée : « {c['nom']} »")
        h = self.hameau(nom, dep=lu.dep)
        if not h and lu.dep:
            ailleurs = self.candidats_fr(nom) or self.hameau(nom)
            if ailleurs:
                if "pop" in ailleurs[0] and "id" in ailleurs[0]:
                    c, _ = self.choisir(ailleurs, contexte)
                else:
                    c = self.lieudit(ailleurs[0])
                return rendre(c, "Le département écrit ne correspond pas")
        if h:
            if contexte:
                h.sort(key=lambda x: min(km((x["lat"], x["lon"]), p) for p in contexte))
            loin = len(h) > 1 and not lu.dep and (not contexte or min(km((h[0]["lat"], h[0]["lon"]), p) for p in contexte) > 60)
            return rendre(self.lieudit(h[0]), "Plusieurs lieux portent ce nom" if loin else None)
        p, d = (None, None) if lu.dep else self.etranger(nom, contexte=contexte)
        if not p and not lu.dep and " de " in nom:  # « Notre-Dame de Val-Imaginaire »
            suite = self.candidats_fr(nom.rsplit(" de ", 1)[1])
            if suite:
                c, _ = self.choisir(suite, contexte)
                return rendre(c, f"Placé à {c['nom']}")
        if p:
            return rendre(p, d or (None if p["pop"] > 20000 else "Lieu hors de France, à vérifier"))
        for a in [*autres, *([] if not lu.dep else [None])]:
            if a is None:
                code = lu.dep
                c = self.rep.centre_departement(code)
                return ({"id": f"d-{code}", "nom": self.rep.departements[code], "lat": c[0], "lon": c[1], "pays": "FR", "dep": code, "precision": "region"},
                        f"« {nom} » introuvable : placé au milieu du département")
            p, d = self.etranger(a, contexte=contexte)
            if p:
                return rendre(p, d)
        return None, "introuvable"

    def lieudit(self, h, commune=None):
        nom = h["nom"]
        if commune and plat(commune["nom"]) not in plat(nom):
            nom = f"{nom} ({commune['nom']})"
        return {"id": f"l-{h['gid']}", "nom": nom, "lat": round(h["lat"], 5), "lon": round(h["lon"], 5), "pays": "FR", "dep": h["dep"], "precision": "lieu-dit"}


def personnes_et_lieux(famille):
    """Chaque écriture, avec ceux qui l'emploient ; et qui est proche de qui."""
    usages = defaultdict(list)
    proches = defaultdict(set)
    for p in famille["personnes"]:
        for k in ("naissance", "deces"):
            l = ((p.get(k) or {}).get("lieu") or "").strip()
            if l:
                usages[l].append(p["id"])
        for a in p.get("adresses") or []:  # les adresses ajoutées dans l'application
            l = (a.get("lieu") or "").strip()
            if l:
                usages[l].append(p["id"])
    for u in famille["unions"]:
        parents = [x for x in (u.get("pere"), u.get("mere")) if x]
        groupe = parents + list(u.get("enfants") or [])
        for x in groupe:
            proches[x].update(y for y in groupe if y != x)
        l = (u.get("lieu") or "").strip()
        if l:
            usages[l].extend(parents or groupe[:1])
    return usages, proches


def adresses(residences, lieux, points, rep):
    """Les adresses des résidences, au numéro près quand la base du département est là."""
    bans = {}

    def base(dep):
        if dep not in bans:
            f = rep.dossier / f"ban-{dep}.csv.gz"
            rues = defaultdict(list)
            if f.is_file():
                with gzip.open(f, "rt", encoding="utf-8") as g:
                    for r in csv.DictReader(g, delimiter=";"):
                        rues[(r["code_insee"], plat(r["nom_voie"]))].append((r["numero"], float(r["lat"]), float(r["lon"])))
            bans[dep] = rues
        return bans[dep]

    faites = []
    for r in residences:
        ou = lieux.get(r.get("lieu", "").strip())
        if not ou or not r.get("personne"):
            continue
        point = points[ou["id"]]
        adresse = (r.get("adresse") or "").strip()
        ident = ou["id"]
        if adresse and point["id_dep"]:
            m = re.match(r"^\s*(\d+)\s*(bis|ter)?\s*,?\s+(.*)$", adresse)
            num, voie = (m.group(1), m.group(3)) if m else (None, adresse)
            rues = base(point["id_dep"])
            code = ou["id"][2:] if ou["id"].startswith("c-") else None
            codes = {code} if code else set()
            if code and code.startswith("693"):
                codes.add("69123")
            v = plat(voie)
            mots = v.split()
            trouve = None
            for (insee, nom), numeros in rues.items():
                if codes and insee not in codes:
                    continue
                t = nom.split()
                # « rue J.-Inventé » est la « rue Jeanne Inventé » : une initiale vaut le prénom
                if nom == v or (len(t) == len(mots) and all(a == b or (len(a) == 1 and b.startswith(a)) for a, b in zip(mots, t))):
                    trouve = numeros
                    break
            if trouve:
                exact = [x for x in trouve if x[0] == num]
                l = exact or sorted(trouve, key=lambda x: int(x[0] or 0))[len(trouve) // 2:][:1]
                ident = f"a-{slug(point['nom'])}-{slug(adresse)}"
                points[ident] = {"nom": f"{adresse}, {point['nom']}", "lat": round(l[0][1], 5), "lon": round(l[0][2], 5),
                                 "precision": "adresse" if exact else "lieu-dit", "pays": point["pays"], "departement": point["departement"], "id_dep": point["id_dep"]}
        faites.append({"personne": r["personne"], "id": ident, "adresse": adresse, "date": r.get("date")})
    return faites


def _charger_famille(donnees: Path) -> dict:
    """Lit donnees/famille.json en rejouant donnees/modifs/journal.jsonl si présent."""
    journal = donnees / "modifs" / "journal.jsonl"
    if journal.is_file():
        sys.path.insert(0, str(RACINE / "maquettes"))
        import modifs as _modifs
        m = _modifs.Modifs(donnees, donnees / "modifs")
        brut, _ = m.document("famille")
        if brut:
            return json.loads(brut)
    return json.loads((donnees / "famille.json").read_text("utf-8"))


def construire(donnees: Path, rep: Repertoires):
    famille = _charger_famille(donnees)
    lire = lambda n: json.loads((donnees / n).read_text("utf-8")) if (donnees / n).is_file() else {}
    connus, choix = lire("lieux.json"), lire("carte-choix.json").get("lieux", {})
    usages, proches = personnes_et_lieux(famille)
    residences = connus.get("residences", [])
    for r in residences:
        l = (r.get("lieu") or "").strip()
        if l:
            usages[l].append(r.get("personne"))
    place = Placeur(rep)
    resultats = {}  # texte -> (point, doute)

    def point_connu(texte, v):
        precision = {"commune": "commune", "ville": "commune", "arrondissement": "commune", "ancienne commune": "commune",
                     "château": "lieu-dit", "pays": "region"}.get(v.get("precision"), v.get("precision") or "commune")
        if v.get("lat") is None:
            return None
        pays = v.get("pays") or "France"
        code = next((c for c, n in NOMS_PAYS.items() if n == pays), pays)
        dep = rep.departement_de.get(plat(v.get("departement") or ""), "")
        if code == "FR" and v.get("insee") and precision == "commune":
            ident = f"c-{v['insee']}"
        else:
            ident = f"k-{slug(v.get('commune') or '')}-{slug(texte)}" if precision == "lieu-dit" else f"k-{slug(texte)}"
        nom = v.get("commune") or re.sub(r"\s*\(.*\)", "", texte)
        if precision == "lieu-dit":
            m = re.search(r"\((château (?:de|du|d['’])[^)]*)\)", texte)
            nom = f"{m.group(1)[0].upper()}{m.group(1)[1:]} ({v.get('commune')})" if m else f"Château de {v.get('commune')}" if "(château)" in texte else texte
        if v.get("precision") == "arrondissement":
            nom = nom.replace(" Arrondissement", "")
        return {"id": ident, "nom": nom, "lat": round(v["lat"], 5), "lon": round(v["lon"], 5), "pays": code, "dep": dep, "precision": precision}

    for texte in usages:
        if texte in choix:
            continue
        v = connus.get("lieux", {}).get(texte)
        if v:
            p = point_connu(texte, v)
            if p:
                resultats[texte] = (p, v.get("reserve"))

    coords = lambda t: (resultats[t][0]["lat"], resultats[t][0]["lon"])
    par_personne = defaultdict(list)

    def noter(texte):
        p, d = resultats[texte]
        if p and p["precision"] != "region" and not d:
            for x in usages[texte]:
                par_personne[x].append(coords(texte))

    for t in resultats:
        noter(t)

    def contexte(texte):
        vus = set(usages[texte])
        pts = []
        front = set(vus)
        for _ in range(3):  # la personne, puis ses proches, puis les leurs
            for x in front:
                pts.extend(par_personne.get(x, []))
            if len(pts) >= 4:
                break
            front = {y for x in front for y in proches.get(x, ())} - vus
            vus |= front
        return pts

    for texte, v in connus.get("lieux", {}).items():
        if v.get("precision") == "château" and v.get("lat") is not None:
            m = re.search(r"(?:château (?:de |d['’]|du )?)([^),]+)", texte, re.I)
            cle = plat(m.group(1) if m else re.split(r"[,(]", texte)[0])
            if cle:
                place.chateaux[cle] = point_connu(texte, v)
    for texte, v in connus.get("lieux", {}).items():
        p = point_connu(texte, v)
        if p and not re.search(r"[,(]", texte):
            place.connus[plat(texte)] = (p, v.get("reserve"))
    restants = [t for t in usages if t not in resultats and t not in choix]
    # d'abord ce qui ne fait pas de doute, pour que les homonymes aient un voisinage
    for tour in (1, 2):
        for t in sorted(restants):
            if t in resultats:
                continue
            p, d = place.placer(t, contexte(t))
            if tour == 1 and (p is None or d):
                continue
            resultats[t] = (p, d)
            if p:
                noter(t)
    for t, v in choix.items():
        if t not in usages:
            continue
        if v is None:
            resultats[t] = (None, "pas un lieu")
        elif "comme" in v:
            p, d = resultats.get(v["comme"]) or place.placer(v["comme"], contexte(t))
            resultats[t] = (p, v.get("incertain") or d)
        else:
            resultats[t] = ({"id": f"m-{slug(v['nom'])}", "nom": v["nom"], "lat": v["lat"], "lon": v["lon"], "pays": v.get("pays", "FR"),
                             "dep": v.get("departement", ""), "precision": v.get("precision", "commune")}, v.get("incertain"))

    lieux, points, sans = {}, {}, []
    for t in sorted(resultats):
        p, d = resultats[t]
        if p is None:
            sans.append({"lieu": t, "raison": d or "introuvable"})
            continue
        lieux[t] = {"id": p["id"], **({"incertain": d} if d else {})}
        if p["id"] not in points:
            dep = p.get("dep", "")
            points[p["id"]] = {"nom": p["nom"], "lat": p["lat"], "lon": p["lon"], "precision": p["precision"],
                               "pays": NOMS_PAYS.get(p["pays"], p["pays"]), "departement": rep.departements.get(dep, ""), "id_dep": dep}
    faites = adresses(residences, lieux, points, rep)
    utiles = {v["id"] for v in lieux.values()} | {r["id"] for r in faites}
    points = {k: {a: b for a, b in v.items() if a != "id_dep"} for k, v in points.items() if k in utiles}
    return {"lieux": lieux, "points": points, "residences": faites, "sans": sans}, usages


def rapport(carte, usages):
    lieux, points = carte["lieux"], carte["points"]
    doutes = [(t, v) for t, v in lieux.items() if v.get("incertain")]
    par = defaultdict(int)
    for v in lieux.values():
        par[points[v["id"]]["precision"]] += 1
    r = [f"# Carte : {len(lieux)} écritures placées sur {len(points)} points, {len(carte['sans'])} non placées",
         "", "Précision (par écriture) : " + ", ".join(f"{k} {n}" for k, n in sorted(par.items(), key=lambda x: -x[1])),
         "", f"## Non placées ({len(carte['sans'])})", ""]
    r += [f"- « {x['lieu']} » : {x['raison']}" for x in carte["sans"]]
    r += ["", f"## Incertaines ({len(doutes)}), les plus employées d’abord", ""]
    for t, v in sorted(doutes, key=lambda x: -len(usages[x[0]])):
        p = points[v["id"]]
        r.append(f"- « {t} » ({len(usages[t])}) → {p['nom']}{', ' + p['departement'] if p['departement'] else ''}, {p['pays']} : {v['incertain']}")
    return "\n".join(r) + "\n"


def main() -> None:
    a = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    a.add_argument("--repertoires", required=True, type=Path, help="dossier des répertoires publics téléchargés")
    a.add_argument("--telecharger", action="store_true", help="prendre ce qui manque dans ce dossier")
    a.add_argument("--donnees", type=Path, default=RACINE / "donnees")
    a.add_argument("--sortie", type=Path)
    a.add_argument("--rapport", type=Path)
    o = a.parse_args()
    o.repertoires.mkdir(parents=True, exist_ok=True)

    def prendre(nom, url):
        cible = o.repertoires / nom
        if cible.is_file():
            return
        if not o.telecharger:
            if nom.startswith("ban-"):
                print(f"Sans {nom}, les adresses restent au centre de la commune (--telecharger).", file=sys.stderr)
                return
            sys.exit(f"Il manque {cible}. Relancer avec --telecharger.")
        print(f"Téléchargement de {nom}…", file=sys.stderr)
        requete = urllib.request.Request(url, headers={"User-Agent": "carte/1.0"})
        with urllib.request.urlopen(requete, timeout=300) as r, open(f"{cible}.partiel", "wb") as f:
            while bloc := r.read(1 << 20):
                f.write(bloc)
        Path(f"{cible}.partiel").rename(cible)

    for nom, url in FICHIERS.items():
        prendre(nom, url)
    rep = Repertoires(o.repertoires)
    carte, usages = construire(o.donnees, rep)
    # Les bases d'adresses : seulement les départements où une résidence a une rue, pris en entier.
    deps = {d for r in carte["residences"] if r["adresse"] for c, d in rep.departements.items() if d == carte["points"][r["id"]]["departement"] for d in [c]}
    if any(not (o.repertoires / f"ban-{d}.csv.gz").is_file() for d in deps):
        for d in sorted(deps):
            prendre(f"ban-{d}.csv.gz", f"{BAN}/adresses-{d}.csv.gz")
        carte, usages = construire(o.donnees, rep)
    sortie = o.sortie or o.donnees / "carte.json"
    sortie.write_text(json.dumps(carte, ensure_ascii=False, separators=(",", ":")), "utf-8")
    if o.rapport:
        o.rapport.write_text(rapport(carte, usages), "utf-8")
    print(f"{sortie.name} : {len(carte['lieux'])} écritures, {len(carte['points'])} points, {len(carte['sans'])} non placées, "
          f"{sum(1 for v in carte['lieux'].values() if v.get('incertain'))} incertaines")


if __name__ == "__main__":
    main()
