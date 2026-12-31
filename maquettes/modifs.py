"""Les modifications faites dans l'application : un journal qu'on complète, jamais qu'on efface.

Les fichiers de donnees/ restent tels qu'ils ont été déployés. Ce que l'application lit, c'est
ces fichiers plus le journal rejoué, sans les entrées annulées. Annuler ajoute une entrée.
Ce module ne connaît pas HTTP (voir serveur.py).

LA TRACE, dans le dossier des modifications. Des fichiers qu'on ne fait qu'allonger, un JSON par ligne, en UTF-8 ;
chaque date porte son décalage (les fichiers neufs sont en UTC). Rien n'y est jamais effacé ni réécrit.

journal.jsonl : ce qui a changé l'arbre. Identifiant : n (1, 2, 3…).
  n, quand, qui (compte de l'auteur), nom, resume
  gestes : un changement. Chacun a g (personne, union, enfant, ordre, retirer, nom, renommer, armes, recit, metier,
    honneur, photo, souvenir), sa cible (id, union, nom, de…), champs (après), avant (avant), libelle (son nom à lire)
  annule : une annulation (les n annulés) ; annuler une annulation rétablit
  proposition, approuve {qui, nom}, modifiee : une proposition acceptée, par qui, et si elle a été retouchée

propositions.jsonl (propositions.py) : ce que les proches proposent, et ce qu'on en fait.
  type « proposition » : id, quand, qui, nom, version (du journal quand on l'a faite), resume, gestes (comme ci-dessus), ids, cles
  type « decision » : id, quand, proposition, qui, nom, decision (acceptee, acceptee_modifiee, refusee, retiree), mot, entree (n)

photos.jsonl : chaque image reçue. type « photo », id, quand, qui, fichier (son empreinte, dans photos/), taille (grande
  ou petite), octets. Les dépôts de pièces portent le type « document » et un nom aléatoire dans documents/.
  Le geste « document » du journal lie une seule copie à plusieurs fiches, sans en déduire une filiation.

comptes.jsonl : les comptes des proches. id, quand, qui, action (creer, mot-de-passe, bloquer, debloquer ; autrefois
  suspendre, reprendre, retirer), identifiant, compte. Bloquer ne touche pas à Keycloak : c'est le site qui refuse.

connexions.jsonl (visites.py) : les visites. id, qui, nom, debut, fin, vues, appareils. La dernière ligne d'un id l'emporte.

export/ (export.py) : l'arbre tel qu'il est après le dernier changement (famille, personnalites, noms, vies, armes) et
  version.json. Refait à chaque changement ; c'est une copie, pas une trace.
"""

from __future__ import annotations

from datetime import date, datetime
from pathlib import Path
import copy
import fcntl
import hashlib
import json
import os
import re
import secrets
import threading
import unicodedata


class Refus(Exception):
    """Une demande refusée, avec la phrase à montrer et le code HTTP."""

    def __init__(self, code: int, erreur: str, **plus):
        super().__init__(erreur)
        self.code, self.erreur, self.plus = code, erreur, plus


class Impossible(Exception):
    """Un geste qui ne peut pas s'appliquer à l'arbre tel qu'il est."""


# ---------------------------------------------------------------- dates

_J = r"\d{3,4}(?:-\d{2}(?:-\d{2})?)?"
# Les formes que lit analyserDate dans famille.js
_FORMES = [(k, re.compile(m, re.I)) for k, m in (
    ("exacte", rf"({_J})"), ("vers", r"vers\s+(\d{3,4})"), ("ou", r"(\d{3,4})\s+ou\s+(\d{3,4})"),
    ("borne", rf"(avant|apr[èe]s)\s+({_J})"), ("entre", r"entre\s+(\d{3,4})\s+et\s+(\d{3,4})"))]


def _jour(s: str):
    """(plus tôt, plus tard) d'une date AAAA, AAAA-MM ou AAAA-MM-JJ, ou None si elle n'existe pas."""
    a, m, j = ([int(x) for x in s.split("-")] + [None, None])[:3]
    if a < 1 or (m is not None and not 1 <= m <= 12):
        return None
    if j is not None:
        try:
            date(a, m, j)
        except ValueError:
            return None
    return (a, m or 1, j or 1), (a, m or 12, j or 31)


def intervalle(s):
    """(plus tôt, plus tard), chaque borne pouvant manquer. None si la date est absente ou illisible."""
    if not isinstance(s, str):
        return None
    for forme, motif in _FORMES:
        g = motif.fullmatch(s.strip())
        if not g:
            continue
        if forme == "exacte":
            return _jour(g[1])
        if forme == "vers":
            a = int(g[1])
            return (a - 5, 1, 1), (a + 5, 12, 31)
        if forme == "borne":
            j = _jour(g[2])
            return None if not j else ((None, j[1]) if g[1].lower().startswith("av") else (j[0], None))
        a, b = sorted((int(g[1]), int(g[2]))) if forme == "ou" else (int(g[1]), int(g[2]))
        return None if a > b or a < 1 else ((a, 1, 1), (b, 12, 31))
    return None


def _ecart(debut, fin):
    """Années entre deux dates : (au moins, au plus), chacune pouvant être inconnue."""
    if not debut or not fin:
        return None, None
    return (fin[0][0] - debut[1][0] if fin[0] and debut[1] else None,
            fin[1][0] - debut[0][0] if fin[1] and debut[0] else None)


# ---------------------------------------------------------------- formes des champs

CONFIANCE = ("sure", "probable", "possible")
FAMILLES_HONNEUR = ("Maréchal de France", "Mort pour la France", "Légion d’honneur", "Croix de guerre",
                    "Académie", "Prix", "Médaille", "Saint-Louis", "Malte", "Autre")


def propre(s: str) -> str:
    """Texte en NFC, sans caractère de contrôle ni demi-paire."""
    s = unicodedata.normalize("NFC", s.replace("\r\n", "\n").replace("\r", "\n"))
    return "".join(c for c in s if c in "\n\t" or unicodedata.category(c) not in ("Cc", "Cs")).strip()


def T(maxi):  # un texte, ou rien
    def lire(v, nom):
        if v is None:
            return None
        if not isinstance(v, str):
            raise Refus(400, f"{nom} : un texte est attendu.")
        v = propre(v)
        if len(v) > maxi:
            raise Refus(400, f"{nom} : {maxi} caractères au plus.")
        return v or None
    return lire


def CHOIX(*permis, vide=True):
    def lire(v, nom):
        if v in (None, "") and vide:
            return None
        if not isinstance(v, str) or v not in permis:
            raise Refus(400, f"{nom} : valeur inconnue.")
        return v
    return lire


def OUINON(v, nom):
    if v is None or isinstance(v, bool):
        return v
    raise Refus(400, f"{nom} : oui, non ou rien.")


def DATE(v, nom):
    v = T(60)(v, nom)
    if v is None:
        return None
    i = intervalle(v)
    if not i:
        raise Refus(400, f"{nom} : date non comprise. Exemples : 1902, 1902-04-02, vers 1902, avant 1902, entre 1901 et 1903.")
    if i[0] and i[0][:3] > date.today().timetuple()[:3]:
        raise Refus(400, f"{nom} : cette date est dans le futur.")
    return v


def DIVORCE(v, nom):
    return v if v in (None, "oui") else DATE(v, nom)


def URL(v, nom):
    v = T(2000)(v, nom)
    if v is not None and not re.match(r"https?://[^\s]+$", v, re.I):
        raise Refus(400, f"{nom} : une adresse qui commence par http:// ou https://.")
    return v


def LISTE(un, maxi):
    def lire(v, nom):
        if v is None:
            return []
        if not isinstance(v, list) or len(v) > maxi:
            raise Refus(400, f"{nom} : une liste de {maxi} éléments au plus.")
        return [un(x, nom) for x in v]
    return lire


def OBJET(formes, requis=(), vide=False):
    def lire(v, nom):
        if v is None and vide:
            return None
        if not isinstance(v, dict) or set(v) - set(formes):
            raise Refus(400, f"{nom} : champs attendus : {', '.join(formes)}.")
        r = {k: formes[k](v[k], nom) for k in formes if k in v}
        if any(not r.get(k) for k in requis):
            raise Refus(400, f"{nom} : il manque {', '.join(requis)}.")
        return r
    return lire


def REPERE(v, nom):
    if not isinstance(v, list) or len(v) != 2:
        raise Refus(400, f"{nom} : chaque repère est [année, texte].")
    return [T(40)(v[0], nom) or "", T(1000)(v[1], nom) or ""]


_SOURCE = OBJET({"url": URL, "dit": T(3000)})
_SOURCE_TITREE = OBJET({"url": URL, "titre": T(500), "dit": T(3000)})

PERSONNE = {"prenom": T(120), "prenoms": T(300), "nom": T(160), "surnom": T(120), "sexe": CHOIX("M", "F"), "metier": T(300),
            "notes": T(20000), "vivant": OUINON, "confiance": CHOIX(*CONFIANCE, vide=False), "naissance.date": DATE,
            "naissance.lieu": T(300), "deces.date": DATE, "deces.lieu": T(300), "sources": LISTE(_SOURCE, 100),
            "biographie": T(60000), "adresses": LISTE(OBJET({"lieu": T(300), "adresse": T(500), "date": T(100), "note": T(1000)}), 50)}
UNION = {"pere": T(120), "mere": T(120), "date": DATE, "lieu": T(300), "divorce": DIVORCE, "notes": T(20000),
         "confiance": CHOIX(*CONFIANCE, vide=False), "sources": LISTE(_SOURCE, 100)}
NOM = {"accroche": T(1000), "origine": T(20000), "histoire": T(60000), "doutes": T(5000), "sens": T(5000), "devise": T(1000),
       "armes": T(5000), "confiance": CHOIX(*CONFIANCE, vide=False), "eteinte": OUINON,
       "lieu": OBJET({"nom": T(300), "commune": T(300), "departement": T(100)}, vide=True),
       "lieux": LISTE(OBJET({"nom": T(300), "commune": T(300), "note": T(1000)}), 100),
       "reperes": LISTE(REPERE, 200), "sources": LISTE(_SOURCE_TITREE, 100)}
RECIT = {"titre": T(300), "accroche": T(1000), "texte": T(60000), "epoque": T(100), "lieux": LISTE(T(300), 30),
         "personnes": LISTE(OBJET({"id": T(120), "role": T(500)}, requis=("id",)), 100),
         "confiance": CHOIX(*CONFIANCE, vide=False), "doutes": T(5000), "sources": LISTE(_SOURCE_TITREE, 100)}
HONNEUR = {"quoi": T(500), "famille": CHOIX(*FAMILLES_HONNEUR, vide=False), "annee": T(20), "pour": T(2000),
           "confiance": CHOIX(*CONFIANCE, vide=False), "sources": LISTE(_SOURCE_TITREE, 100)}
DOCUMENT = {"titre": T(300), "date": T(100), "dit": T(3000)}
MAXI_DOCUMENT = 10 * 1024 * 1024
DOCUMENT_RE = re.compile(r"doc-[0-9a-f]{32}\.(jpg|png|pdf)")
PHOTO = {"legende": T(500), "annee": T(20), "source": T(500)}
ARMES = {"fichier": T(200), "photo": T(100), "source": T(500), "texte": T(500)}
SOUVENIR = {"texte": T(5000), "auteur": T(120)}
# pourquoi quelqu'un porte ce nom, et ce qu'on dit d'une personnalité
RAISON = {"titre": T(300), "texte": T(20000), "confiance": CHOIX(*CONFIANCE, vide=False), "doutes": T(5000), "sources": LISTE(_SOURCE_TITREE, 100)}
CELEBRE = {"court": T(120), "accroche": T(1000), "faits": LISTE(REPERE, 60), "wiki": URL}

LIBELLES = {"prenom": "prénom", "prenoms": "prénoms", "nom": "nom", "surnom": "surnom", "sexe": "sexe", "metier": "métier", "notes": "notes",
            "vivant": "en vie", "confiance": "confiance", "naissance.date": "date de naissance", "naissance.lieu": "lieu de naissance",
            "deces.date": "date de décès", "deces.lieu": "lieu de décès", "sources": "sources", "biographie": "biographie",
            "adresses": "adresses", "pere": "père", "mere": "mère", "date": "date", "lieu": "lieu", "divorce": "divorce"}

# Les clés permises pour chaque geste
GESTES = {"personne": {"id", "neuf", "champs"}, "union": {"id", "neuf", "champs"}, "enfant": {"union", "id", "present"},
          "ordre": {"union", "enfants"}, "retirer": {"type", "id"}, "nom": {"nom", "champs"}, "renommer": {"de", "vers"},
          "armes": {"nom", "champs"}, "recit": {"id", "neuf", "champs"}, "metier": {"id", "champs"},
          "honneur": {"id", "cle", "neuf", "champs"}, "photo": {"id", "action", "fichier", "champs", "principale"},
          "document": {"references", "fichier", "champs"},
          "souvenir": {"id", "cle", "neuf", "champs"}, "raison": {"id", "champs"}, "celebre": {"id", "champs"}}
PHOTO_RE = re.compile(r"[0-9a-f]{64}\.(jpg|png|webp)")
LISTES = {"sources", "adresses", "lieux", "reperes", "personnes", "faits"}


def mot(s: str) -> str:
    """« Zoé d'Exemple » -> « zoe-d-exemple », comme les identifiants des données."""
    s = unicodedata.normalize("NFD", (s or "").lower().replace("œ", "oe").replace("æ", "ae"))
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def de(s: str) -> str:
    return f"d’{s}" if mot(s[:1]) in ("a", "e", "i", "o", "u", "y", "h") else f"de {s}"


# ---------------------------------------------------------------- l'arbre et le journal rejoué

class Etat:
    """Les fichiers de données, modifiables en mémoire."""

    def __init__(self, base: dict):
        def lu(nom, defaut):
            return json.loads(base[nom]) if base.get(nom) else defaut
        self.base_exemple = set(base.get("_exemple") or ())
        self.famille = lu("famille", {"personnes": [], "unions": []})
        self.personnes = {p["id"]: p for p in self.famille["personnes"]}
        self.documents = {}  # uniquement les pièces jointes par le journal
        self.unions = {u["id"]: u for u in self.famille["unions"]}
        noms = lu("noms", {"noms": [], "personnes": []})
        self.noms = noms
        self.fiches = {c["nom"]: c for c in noms.get("noms", [])}
        self.raisons = {x["id"]: x for x in noms.get("personnes", []) if x.get("id")}
        self.vip = lu("personnalites", {"personnes": [], "familles": []})
        self.celebres = {x["id"]: x for x in self.vip.get("personnes", []) if x.get("id")}
        vies = lu("vies", {"recits": [], "groupes": [], "metiers": [], "honneurs": []})
        self.vies = vies
        self.recits = {r["id"]: r for r in vies.get("recits", [])}
        self.metiers = {m["id"]: m for m in vies.get("metiers", [])}
        self.honneurs = {}
        for h in vies.get("honneurs", []):  # une clé stable, tirée de la fiche d'origine
            racine = cle = "h" + hashlib.sha1(f"{h.get('id')}\n{h.get('quoi')}\n{h.get('annee')}".encode()).hexdigest()[:12]
            n = 1
            while (h.get("id"), cle) in self.honneurs:
                n += 1
                cle = f"{racine}-{n}"
            self.honneurs[h.get("id"), cle] = {**h, "cle": cle}
        self.armes = lu("armes", {"armes": [], "portraits": []})
        self.fichiers_armes = {e["fichier"] for e in [*self.armes.get("armes", []), *self.armes.get("portraits", [])]}
        self.photos = {}       # id -> {fichier: {legende, annee, source, masquee}}
        self.choisies = {}     # id -> fichiers désignés comme principaux, le dernier en tête
        self.retires = set()
        self.touche = set()    # les fichiers qui diffèrent de la base
        self.remplace_base = False  # vrai dès qu'un import en mode « remplacer » a vidé la base d'origine
        self.sans_effet = {}   # n -> [{geste, raison}]
        self.enfant_de, self.unions_de = {}, {}
        for u in self.unions.values():
            for p in (u.get("pere"), u.get("mere")):
                if p:
                    self.unions_de.setdefault(p, set()).add(u["id"])
            for e in u.get("enfants", []):
                self.enfant_de.setdefault(e, u["id"])

    # --- lecture

    def nom_de(self, pid) -> str:
        p = self.personnes.get(pid)
        return " ".join(x for x in (p.get("prenom"), p.get("nom")) if x) or pid if p else str(pid)

    def nom_union(self, u) -> str:
        r = self.unions.get(u)
        parents = [self.nom_de(x) for x in (r.get("pere"), r.get("mere")) if x] if r else []
        return " et ".join(parents) or str(u)

    def parents(self, pid):
        u = self.unions.get(self.enfant_de.get(pid))
        return [x for x in (u.get("pere"), u.get("mere")) if x] if u else []

    def ascendance(self, pid) -> set:
        """La personne et tous ses ancêtres."""
        vus, file = {pid}, [pid]
        while file:
            for q in self.parents(file.pop()):
                if q not in vus:
                    vus.add(q)
                    file.append(q)
        return vus

    def principale(self, pid):
        visibles = [f for f, x in self.photos.get(pid, {}).items() if not x.get("masquee")]
        for f in reversed(self.choisies.get(pid, [])):
            if f in visibles:
                return f
        return visibles[-1] if visibles else None

    def photos_de(self, pid, toutes=False) -> list:
        chef = self.principale(pid)
        return [{"fichier": f, "legende": x.get("legende"), "annee": x.get("annee"), "source": x.get("source"), "principale": f == chef,
                 **({"masquee": bool(x.get("masquee"))} if toutes else {})}
                for f, x in self.photos.get(pid, {}).items() if toutes or not x.get("masquee")]

    def _exige(self, pid):
        if pid not in self.personnes:
            raise Impossible("Cette personne n’est plus dans l’arbre." if pid in self.retires else "Personne inconnue.")
        return self.personnes[pid]

    def _exige_union(self, uid):
        if uid not in self.unions:
            raise Impossible("Cette famille n’existe pas ou plus.")
        return self.unions[uid]

    # --- ce qu'un geste remplace : [(clé, libellé, valeur)]

    def remplace(self, g: dict) -> list:
        t, champs = g["g"], g.get("champs")
        absent = "(absent)"
        if t == "personne":
            p = self.personnes.get(g["id"])
            return [(("personne", g["id"], f), f, absent if p is None else valeur(p, f)) for f in champs]
        if t == "union":
            u = self.unions.get(g["id"])
            return [(("union", g["id"], f), f, absent if u is None else valeur(u, f)) for f in champs]
        if t == "enfant":
            return [(("enfant", g["id"]), "union", self.enfant_de.get(g["id"]))]
        if t == "ordre":
            u = self.unions.get(g["union"])
            return [(("ordre", g["union"]), "enfants", list(u["enfants"]) if u else absent)]
        if t == "retirer":
            d = {"personne": self.personnes, "union": self.unions, "recit": self.recits}[g["type"]]
            return [(("retirer", g["type"], g["id"]), "fiche", copy.deepcopy(d.get(g["id"], absent)))]
        if t == "nom":
            c = self.fiches.get(g["nom"], {})
            return [(("nom", g["nom"], f), f, copy.deepcopy(c.get(f))) for f in champs]
        if t == "renommer":
            return [(("renommer", g["de"]), "ids", sorted(i for i, p in self.personnes.items() if p.get("nom") == g["de"])),
                    (("renommer", g["de"], "fiche"), "fiche", g["de"] in self.fiches)]
        if t == "armes":
            return [(("armes", g["nom"]), "armes", [dict(a) for a in self.armes.get("armes", []) if a.get("nom") == g["nom"]])]
        if t == "recit":
            r = self.recits.get(g["id"])
            return [(("recit", g["id"], f), f, absent if r is None else copy.deepcopy(r.get(f))) for f in champs]
        if t == "metier":
            return [(("metier", g["id"]), "champs", copy.copy(self.metiers.get(g["id"])))]
        if t == "honneur":
            return [(("honneur", g["id"], g["cle"]), "champs", copy.copy(self.honneurs.get((g["id"], g["cle"]))))]
        if t in ("raison", "celebre"):
            r = (self.raisons if t == "raison" else self.celebres).get(g["id"])
            return [((t, g["id"]), "champs", copy.deepcopy(r))] if champs is None else [((t, g["id"], f), f, copy.deepcopy((r or {}).get(f))) for f in champs]
        if t == "souvenir":
            l = (self.personnes.get(g["id"]) or {}).get("souvenirs") or []
            return [(("souvenir", g["id"], g["cle"]), "champs", next((dict(x) for x in l if x.get("cle") == g["cle"]), None))]
        if t == "document":
            return [(("document", g["fichier"]), "document", g["fichier"] in self.documents)]
        if t == "import":
            return [(("import",), "compte", {"personnes": len(self.personnes), "unions": len(self.unions)})]
        pid, f, action = g["id"], g["fichier"], g["action"]
        x = self.photos.get(pid, {}).get(f)
        r = []
        if action == "principale" or (action == "ajouter" and g.get("principale", True)):
            r.append((("photo", pid, "principale"), "principale", self.principale(pid)))
        if action == "ajouter":
            r.append((("photo", pid, f, "masquee"), "masquee", None if x is None else bool(x.get("masquee"))))
        if action == "masquer":
            r.append((("photo", pid, f, "masquee"), "masquee", bool(x.get("masquee")) if x else absent))
        if action in ("ajouter", "legender"):
            r += [(("photo", pid, f, k), k, x.get(k) if x else None) for k in champs or {}]
        return r

    # --- application. Chaque geste vérifie tout avant de toucher quoi que ce soit.

    def appliquer(self, g: dict, touchees: set) -> None:
        getattr(self, "_" + g["g"])(g, touchees)

    def _personne(self, g, touchees):
        pid = g["id"]
        if g.get("neuf"):
            if pid in self.personnes or pid in self.unions:
                raise Impossible("Une personne porte déjà cet identifiant.")
            p = {"id": pid, "prenom": None, "prenoms": None, "nom": None, "sexe": None, "naissance": {"date": None, "lieu": None},
                 "deces": {"date": None, "lieu": None}, "metier": None, "vivant": None, "confiance": "probable", "sources": [], "notes": None}
            self.personnes[pid] = p
            self.retires.discard(pid)
        else:
            p = self._exige(pid)
        for f, v in g["champs"].items():
            poser(p, f, copy.deepcopy(v))
        self.touche.add("famille")

    def _union(self, g, touchees):
        uid, champs = g["id"], g["champs"]
        if g.get("neuf"):
            if uid in self.unions or uid in self.personnes:
                raise Impossible("Cette famille existe déjà.")
            u = {"id": uid, "pere": None, "mere": None, "date": None, "lieu": None, "enfants": [], "confiance": "probable", "sources": []}
        else:
            u = self._exige_union(uid)
        pere, mere = champs.get("pere", u["pere"]), champs.get("mere", u["mere"])
        for x in (pere, mere):
            if x:
                self._exige(x)
        if pere and pere == mere:
            raise Impossible("Le père et la mère sont la même personne.")
        for x in (pere, mere):
            if x and x not in (u["pere"], u["mere"]) and self.ascendance(x) & set(u["enfants"]):
                raise Impossible("Personne ne peut être son propre ancêtre.")
        for x in (u["pere"], u["mere"]):
            if x:
                self.unions_de.get(x, set()).discard(uid)
        for f, v in champs.items():
            if f in ("notes", "divorce") and v is None:
                u.pop(f, None)
            else:
                u[f] = copy.deepcopy(v)
        for x in (u["pere"], u["mere"]):
            if x:
                self.unions_de.setdefault(x, set()).add(uid)
        self.unions[uid] = u
        self.touche.add("famille")

    def _enfant(self, g, touchees):
        u, pid = self._exige_union(g["union"]), g["id"]
        if not g["present"]:
            if pid not in u["enfants"]:
                raise Impossible(f"{self.nom_de(pid)} n’est pas enfant de cette famille.")
            u["enfants"].remove(pid)
            self.enfant_de.pop(pid, None)
            touchees.add(u["id"])
        else:
            self._exige(pid)
            if pid in u["enfants"]:
                return
            if pid in self.enfant_de:
                raise Impossible(f"{self.nom_de(pid)} est déjà enfant d’une autre famille.")
            if any(pid in self.ascendance(x) for x in (u["pere"], u["mere"]) if x):
                raise Impossible("Personne ne peut être son propre ancêtre.")
            u["enfants"].append(pid)
            self.enfant_de[pid] = u["id"]
        self.touche.add("famille")

    def _ordre(self, g, touchees):
        u = self._exige_union(g["union"])
        voulu = [e for e in g["enfants"] if e in u["enfants"]]
        u["enfants"] = voulu + [e for e in u["enfants"] if e not in voulu]
        self.touche.add("famille")

    def _defaire_union(self, uid):
        u = self.unions.pop(uid)
        for x in (u.get("pere"), u.get("mere")):
            if x:
                self.unions_de.get(x, set()).discard(uid)
        for e in u.get("enfants", []):
            if self.enfant_de.get(e) == uid:
                del self.enfant_de[e]

    def _retirer(self, g, touchees):
        t, i = g["type"], g["id"]
        if t == "recit":
            if self.recits.pop(i, None) is None:
                raise Impossible("Ce récit n’existe pas ou plus.")
            self.touche.add("vies")
            return
        if t == "union":
            self._exige_union(i)
            self._defaire_union(i)
        else:
            self._exige(i)
            for uid in list(self.unions_de.pop(i, ())):
                u = self.unions[uid]
                for k in ("pere", "mere"):
                    if u[k] == i:
                        u[k] = None
                touchees.add(uid)
            uid = self.enfant_de.pop(i, None)
            if uid:
                self.unions[uid]["enfants"].remove(i)
                touchees.add(uid)
            del self.personnes[i]
            self._filtrer_documents()
            self.retires.add(i)
            self.touche |= {"noms", "vies", "armes"}
        self.touche.add("famille")

    def nettoyer(self, touchees: set) -> None:
        """Une famille vidée par un retrait disparaît."""
        for uid in touchees:
            u = self.unions.get(uid)
            if u and bool(u["pere"]) + bool(u["mere"]) + len(u["enfants"]) < 2:
                self._defaire_union(uid)

    def _nom(self, g, touchees):
        nom = g["nom"]
        c = self.fiches.get(nom)
        if c is None:
            c = self.fiches[nom] = {"nom": nom, "accroche": None, "origine": None, "histoire": None, "reperes": [], "lieux": [],
                                    "sources": [], "confiance": "probable"}
        c.update(copy.deepcopy(g["champs"]))
        self.touche.add("noms")

    def _renommer(self, g, touchees):
        avant, apres = g["de"], g["vers"]
        porteurs = [p for p in self.personnes.values() if p.get("nom") == avant]
        armes = [a for a in self.armes.get("armes", []) if a.get("nom") == avant]
        if not porteurs and avant not in self.fiches and not armes:
            raise Impossible(f"Personne ne porte le nom « {avant} ».")
        for p in porteurs:
            p["nom"] = apres
        if porteurs:
            self.touche.add("famille")
        # la fiche suit le nom, sauf si le nouveau nom a déjà la sienne
        if avant in self.fiches and apres not in self.fiches:
            self.fiches = {(apres if k == avant else k): ({**c, "nom": apres} if k == avant else c) for k, c in self.fiches.items()}
            self.touche.add("noms")
        for a in armes:
            a["nom"] = apres
        if armes:
            self.touche.add("armes")

    def _armes(self, g, touchees):
        nom, champs = g["nom"], g["champs"]
        liste = self.armes.setdefault("armes", [])
        anciennes = [a for a in liste if a.get("nom") == nom]
        if champs is None and not anciennes:
            raise Impossible(f"« {nom} » n’a pas d’armoiries.")
        reste = [a for a in liste if a.get("nom") != nom]
        if champs is not None:
            a = {"nom": nom, "fichier": champs.get("photo") or champs.get("fichier") or (anciennes and anciennes[0].get("fichier"))}
            if not a["fichier"]:
                raise Impossible("Il faut une image pour ces armoiries.")
            a["source"] = champs.get("source", anciennes[0].get("source") if anciennes else None)
            legende = champs.get("texte", anciennes[0].get("legende") if anciennes else None)
            if legende:
                a["legende"] = legende
            if PHOTO_RE.fullmatch(a["fichier"]):
                a["photo"] = a["fichier"]
            reste.append(a)
        self.armes["armes"] = reste
        self.touche.add("armes")

    def _recit(self, g, touchees):
        rid = g["id"]
        champs = copy.deepcopy(g["champs"])
        gens = champs.get("personnes")
        if gens and not any(x["id"] in self.personnes for x in gens):
            raise Impossible("Aucune des personnes de ce récit n’est dans l’arbre.")
        if g.get("neuf"):
            if rid in self.recits:
                raise Impossible("Un récit porte déjà cet identifiant.")
            self.recits[rid] = {"id": rid, "titre": None, "accroche": "", "texte": None, "epoque": "", "lieux": [], "personnes": [],
                                "confiance": "probable", "sources": []}
        elif rid not in self.recits:
            raise Impossible("Ce récit n’existe pas ou plus.")
        self.recits[rid].update(champs)
        self.touche.add("vies")

    def _metier(self, g, touchees):
        pid, champs = g["id"], g["champs"]
        self._exige(pid)
        if champs is None:
            if self.metiers.pop(pid, None) is None:
                raise Impossible("Aucun métier n’est noté dans Vies pour cette personne.")
        else:
            m = {**self.metiers.get(pid, {"id": pid}), **champs}
            if not m.get("groupe") or not m.get("quoi"):
                raise Impossible("Un métier demande un groupe et une description.")
            self.metiers[pid] = m
        self.touche.add("vies")

    def _honneur(self, g, touchees):
        k, champs = (g["id"], g["cle"]), g["champs"]
        self._exige(g["id"])
        if g.get("neuf"):
            self.honneurs[k] = {"id": g["id"], "quoi": None, "famille": "Autre", "confiance": "sure", "sources": [], **copy.deepcopy(champs), "cle": g["cle"]}
        elif k not in self.honneurs:
            raise Impossible("Cet honneur n’existe pas ou plus.")
        elif champs is None:
            del self.honneurs[k]
        else:
            self.honneurs[k] = {**self.honneurs[k], **copy.deepcopy(champs)}
        self.touche.add("vies")

    def _raison(self, g, touchees):  # pourquoi il porte ce nom
        if g["champs"] is not None and not {**self.raisons.get(g["id"], {}), **g["champs"]}.get("texte"):
            raise Impossible("L’explication est vide.")
        self._sur(self.raisons, g, {"titre": None, "texte": None, "confiance": "probable", "sources": []}, "Cette explication n’existe pas ou plus.")
        self.touche.add("noms")

    def _celebre(self, g, touchees):  # ce qu'on dit d'une personnalité
        self._sur(self.celebres, g, {"rang": 3, "faits": []}, "Cette personne n’est pas parmi les personnalités.")
        self.touche.add("personnalites")

    def _sur(self, fiches, g, neuve, absente):
        pid, champs = g["id"], g["champs"]
        self._exige(pid)
        if champs is None:
            if fiches.pop(pid, None) is None:
                raise Impossible(absente)
        else:
            fiches[pid] = {**fiches.get(pid, {"id": pid, **neuve}), **copy.deepcopy(champs)}

    def _photo(self, g, touchees):
        pid, f, action = g["id"], g["fichier"], g["action"]
        self._exige(pid)
        photos = self.photos.get(pid, {})
        if action == "ajouter":
            x = self.photos.setdefault(pid, {}).setdefault(f, {})
            x.update(g.get("champs") or {})
            x["masquee"] = False
            if g.get("principale", True):
                self.choisies.setdefault(pid, []).append(f)
        else:
            if f not in photos or (action == "principale" and photos[f].get("masquee")):
                raise Impossible("Cette photo n’est pas sur la fiche.")
            if action == "principale":
                self.choisies.setdefault(pid, []).append(f)
            elif action == "masquer":
                photos[f]["masquee"] = True
            else:
                photos[f].update(g.get("champs") or {})
        self.touche.add("famille")

    def _document(self, g, touchees):
        for pid in g["references"]:
            self._exige(pid)
        f = g["fichier"]
        if f in self.documents:
            raise Impossible("Ce document est déjà joint.")
        self.documents[f] = {"id": f.rsplit(".", 1)[0], "fichier": f, "references": g["references"], **g["champs"]}
        self.touche.add("famille")

    def _filtrer_documents(self):
        # Un identifiant réutilisé après suppression ne doit pas hériter d’une pièce.
        for f, d in list(self.documents.items()):
            ids = [i for i in d["references"] if i in self.personnes]
            if not ids:
                del self.documents[f]
            elif ids != d["references"]:
                self.documents[f] = {**d, "references": ids}

    def _souvenir(self, g, touchees):  # un récit court qu'un proche attache à une personne
        p = self._exige(g["id"])
        l = [x for x in p.get("souvenirs") or [] if x.get("cle") != g["cle"]]
        if g["champs"] is None:
            if len(l) == len(p.get("souvenirs") or []):
                raise Impossible("Ce souvenir n’est plus sur la fiche.")
        else:
            l.append({"cle": g["cle"], **g["champs"]})
        self.personnes[g["id"]] = {**{k: v for k, v in p.items() if k != "souvenirs"}, **({"souvenirs": l} if l else {})}
        self.touche.add("famille")

    def _import(self, g, touchees):
        """Import en masse (GEDCOM ou JSON) : fusion ou remplacement, rejouable et annulable."""
        mode = g.get("mode", "fusionner")
        if mode == "remplacer":
            premier_remplacement = not self.remplace_base
            self.remplace_base = True
            self.personnes = {}
            self.unions = {}
            self.enfant_de = {}
            self.unions_de = {}
            self.retires = set()
            if premier_remplacement and "famille" in self.base_exemple:
                self.photos = {}
                self.choisies = {}
                self.documents = {}
            if premier_remplacement:
                if "noms" in self.base_exemple:
                    self.noms = {"noms": [], "personnes": []}
                    self.fiches = {}
                    self.raisons = {}
                    self.touche.add("noms")
                if "vies" in self.base_exemple:
                    self.vies = {"recits": [], "groupes": [], "metiers": [], "honneurs": [], "points": {}, "maisons": []}
                    self.recits = {}
                    self.metiers = {}
                    self.honneurs = {}
                    self.touche.add("vies")
                if "personnalites" in self.base_exemple:
                    self.vip = {"personnes": [], "familles": []}
                    self.celebres = {}
                    self.touche.add("personnalites")
                if "armes" in self.base_exemple:
                    self.armes = {"armes": [], "portraits": []}
                    self.fichiers_armes = set()
                    self.touche.add("armes")
        for p in g.get("personnes") or []:
            pid = p.get("id")
            if not pid or pid in self.personnes:
                continue
            self.personnes[pid] = copy.deepcopy(p)
            self.retires.discard(pid)
        if mode == "remplacer":
            self._filtrer_documents()
        for u in g.get("unions") or []:
            uid = u.get("id")
            if not uid or uid in self.unions:
                continue
            copie = copy.deepcopy(u)
            copie["pere"] = copie.get("pere") if copie.get("pere") in self.personnes else None
            copie["mere"] = copie.get("mere") if copie.get("mere") in self.personnes else None
            enfants = []
            for cid in copie.get("enfants") or []:
                if cid in self.personnes and cid not in self.enfant_de and cid not in enfants:
                    enfants.append(cid)
                    self.enfant_de[cid] = uid
            copie["enfants"] = enfants
            if bool(copie["pere"]) + bool(copie["mere"]) + len(enfants) < 2:
                for cid in enfants:
                    self.enfant_de.pop(cid, None)
                continue
            self.unions[uid] = copie
            for k in ("pere", "mere"):
                if copie[k]:
                    self.unions_de.setdefault(copie[k], set()).add(uid)
        self.touche.add("famille")

    # --- les documents tels que l'application les lit

    def document(self, nom: str) -> dict:
        absent = self.retires
        if nom == "famille":
            d = {**self.famille, "personnes": list(self.personnes.values()), "unions": list(self.unions.values())}
            photos = {pid: self.photos_de(pid) for pid in self.photos if pid in self.personnes}
            photos = {k: v for k, v in photos.items() if v}
            if photos:
                d["photos"] = photos
            if self.documents:
                d["documents"] = list(self.documents.values())
            return d
        if nom == "noms":
            return {**self.noms, "noms": list(self.fiches.values()), "personnes": [x for i, x in self.raisons.items() if i not in absent]}
        if nom == "personnalites":
            return {**self.vip, "personnes": [x for i, x in self.celebres.items() if i not in absent]}
        if nom == "vies":
            recits = [{**r, "personnes": [x for x in r.get("personnes", []) if x.get("id") not in absent]} for r in self.recits.values()]
            return {**self.vies, "recits": recits, "metiers": [m for i, m in self.metiers.items() if i not in absent],
                    "honneurs": [h for (i, _), h in self.honneurs.items() if i not in absent]}
        return {**self.armes, "portraits": [x for x in self.armes.get("portraits", []) if x.get("id") not in absent]}


def valeur(rec: dict, champ: str):
    if "." in champ:
        a, b = champ.split(".")
        return (rec.get(a) or {}).get(b)
    v = rec.get(champ)
    return copy.deepcopy(v if v is not None else [] if champ in LISTES else None)


def poser(rec: dict, champ: str, v) -> None:
    if "." in champ:
        a, b = champ.split(".")
        rec[a] = {**(rec.get(a) or {"date": None, "lieu": None}), b: v}
    elif champ in ("surnom", "biographie", "adresses") and v in (None, []):
        rec.pop(champ, None)
    else:
        rec[champ] = v


# ---------------------------------------------------------------- qui est annulé

def annulations(entrees: list) -> dict:
    """{n annulée: n de l'annulation qui agit}. Annuler une annulation rétablit."""
    r = {}
    for e in reversed(entrees):
        if e["n"] not in r:
            for m in e.get("annule", []):
                r.setdefault(m, e["n"])
    return r


def rejouer(base: dict, entrees: list, jusqu: int | None = None) -> Etat:
    if jusqu is not None:
        entrees = [e for e in entrees if e["n"] <= jusqu]
    annulees = annulations(entrees)
    etat = Etat(base)
    for e in entrees:
        if "gestes" not in e or e["n"] in annulees:
            continue
        touchees = set()
        for i, g in enumerate(e["gestes"]):
            try:
                etat.appliquer(g, touchees)
            except Impossible as x:
                etat.sans_effet.setdefault(e["n"], []).append({"geste": i, "raison": str(x)})
            except (KeyError, TypeError, ValueError, AttributeError):  # ligne abîmée ou données de base changées
                etat.sans_effet.setdefault(e["n"], []).append({"geste": i, "raison": "Geste illisible."})
        etat.nettoyer(touchees)
    return etat


# ---------------------------------------------------------------- le fichier du journal

class Journal:
    """Une entrée JSON par ligne, ajoutée puis forcée sur le disque."""

    def __init__(self, dossier: Path, ecriture: bool):
        self.dossier, self.ecriture = dossier, ecriture
        self.chemin = dossier / "journal.jsonl"
        self._lu, self._entrees = None, []
        if ecriture:
            (dossier / "photos" / "petit").mkdir(parents=True, exist_ok=True, mode=0o700)
            self.reparer()

    def signature(self):
        try:
            s = self.chemin.stat()
            return s.st_ino, s.st_size, s.st_mtime_ns
        except FileNotFoundError:
            return None

    def reparer(self) -> None:
        """Une dernière ligne coupée est mise de côté, pas effacée."""
        try:
            f = open(self.chemin, "r+b")
        except FileNotFoundError:
            return
        with f:
            fcntl.flock(f, fcntl.LOCK_EX)
            tout = f.read()
            if not tout:
                return
            debut = tout.rfind(b"\n", 0, len(tout) - 1) + 1
            if tout.endswith(b"\n") and lire_ligne(tout[debut:]) is not None:
                return
            with open(self.dossier / "journal.rejets", "ab") as r:
                r.write(tout[debut:].rstrip(b"\n") + b"\n")
                r.flush()
                os.fsync(r.fileno())
            f.truncate(debut)
            f.flush()
            os.fsync(f.fileno())

    def entrees(self) -> list:
        s = self.signature()
        if s != self._lu:
            lignes = self.chemin.read_bytes().split(b"\n") if s else []
            self._entrees = sorted((e for e in map(lire_ligne, lignes) if e is not None), key=lambda e: e["n"])
            self._lu = s
        return self._entrees

    def ajouter(self, entree: dict) -> None:
        ligne = (json.dumps(entree, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
        self.reparer()
        ajouter_ligne(self.chemin, ligne)


def lire_ligne(ligne: bytes):
    try:
        e = json.loads(ligne)
        return e if isinstance(e["n"], int) and isinstance(e.get("gestes", e.get("annule")), list) else None
    except (ValueError, KeyError, TypeError, AttributeError):
        return None


def ajouter_ligne(chemin: Path, ligne: bytes) -> None:
    neuf = not chemin.exists()
    fd = os.open(chemin, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o600)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX)
        taille = os.fstat(fd).st_size
        try:
            reste = memoryview(ligne)
            while reste:
                reste = reste[os.write(fd, reste):]
            os.fsync(fd)
        except OSError:
            os.ftruncate(fd, taille)  # rien à moitié : la demande est refusée
            raise
    finally:
        os.close(fd)
    if neuf:
        synchroniser_dossier(chemin.parent)


def synchroniser_dossier(dossier: Path) -> None:
    fd = os.open(dossier, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


# ---------------------------------------------------------------- photos

def genre_image(debut: bytes):
    """Le type d'après les premiers octets, jamais d'après ce que dit l'envoyeur."""
    if debut[:3] == b"\xff\xd8\xff":
        return "jpg", "image/jpeg"
    if debut[:8] == b"\x89PNG\r\n\x1a\n":
        return "png", "image/png"
    if debut[:4] == b"RIFF" and debut[8:12] == b"WEBP":
        return "webp", "image/webp"
    return None


# ---------------------------------------------------------------- la façade

class Modifs:
    FICHIERS = ("famille", "noms", "vies", "armes", "personnalites")

    def __init__(self, donnees: Path, dossier: Path | None, ignorer: bool = False, exemple: Path | None = None):
        self.donnees = donnees
        self.exemple = exemple
        self.ecriture = dossier is not None and not ignorer
        self.dossier = dossier or donnees / "modifs"
        self.ignorer = ignorer
        self.journal = Journal(self.dossier, self.ecriture)
        self.verrou = threading.RLock()
        self._cache = None
        self._coupes = (None, {})
        self.reserves = lambda: []          # les propositions en attente (propositions.py)
        self.apres_ecriture = lambda: None  # pour la copie à jour (export.py)

    # --- état courant

    def _source_dir(self) -> tuple[Path, bool]:
        """Utilise donnees/ si famille.json y est présent, sinon le dossier d'exemple s'il existe."""
        if (self.donnees / "famille.json").is_file():
            return self.donnees, False
        if self.exemple and (self.exemple / "famille.json").is_file():
            return self.exemple, True
        return self.donnees, False

    def _chemin_base(self, nom: str) -> tuple[Path, bool]:
        """Un fichier dans donnees/ prime toujours, même sans donnees/famille.json (import GEDCOM)."""
        local = self.donnees / f"{nom}.json"
        if local.is_file():
            return local, False
        if self.exemple and not (self.donnees / "famille.json").is_file():
            ex = self.exemple / f"{nom}.json"
            if ex.is_file():
                return ex, True
        return local, False

    def _base(self) -> dict:
        base = {"_exemple": set()}
        for nom in self.FICHIERS:
            chemin, est_ex = self._chemin_base(nom)
            try:
                base[nom] = chemin.read_bytes()
                if est_ex:
                    base["_exemple"].add(nom)
            except FileNotFoundError:
                base[nom] = None
        return base

    def _entrees(self) -> list:
        return [] if self.ignorer else self.journal.entrees()

    def _courant(self):
        """(base, entrées, état rejoué, documents déjà écrits), gardés tant que les fichiers ne bougent pas."""
        dates = []
        for nom in self.FICHIERS:
            chemin, est_ex = self._chemin_base(nom)
            try:
                s = chemin.stat()
                dates.append((est_ex, s.st_mtime_ns, s.st_size))
            except FileNotFoundError:
                dates.append((est_ex, None))
        cle = (tuple(dates), None if self.ignorer else self.journal.signature())
        if not self._cache or self._cache[0] != cle:
            base, entrees = self._base(), list(self._entrees())
            self._cache = (cle, base, entrees, rejouer(base, entrees), {})
        return self._cache[1:]

    def version(self) -> int:
        with self.verrou:
            e = self._entrees()
            return e[-1]["n"] if e else 0

    def document(self, nom: str):
        """(octets ou None, version). Sans changement, le fichier déployé est servi tel quel."""
        with self.verrou:
            if not self._entrees():  # rien à rejouer : on ne relit même pas l'arbre
                chemin, _ = self._chemin_base(nom)
                try:
                    octets = chemin.read_bytes()
                except FileNotFoundError:
                    return None, 0
                return (dumps(Etat({"vies": octets}).document("vies")) if nom == "vies" else octets), 0
            base, entrees, etat, faits = self._courant()
            version = entrees[-1]["n"] if entrees else 0
            if nom not in faits:
                if nom in etat.touche or (nom == "vies" and base[nom]):  # vies : chaque honneur reçoit sa clé
                    faits[nom] = dumps(etat.document(nom))
                else:
                    faits[nom] = base[nom]
            return faits[nom], version

    def avant(self, n: int) -> bytes:
        with self.verrou:
            base, entrees, *_ = self._courant()
            self._exige_entree(n, entrees)
            etat = rejouer(base, entrees, n)
            return dumps(etat.document("famille")) if "famille" in etat.touche else base["famille"]

    # --- écrire

    def _exige_ecriture(self):
        if not self.ecriture:
            raise Refus(403, "La modification n’est pas activée ici.")

    def _noter(self, n, qui, nom, resume, **corps) -> dict:
        e = {"n": n, "quand": maintenant(), "qui": qui, "nom": nom, "resume": resume, **corps}
        try:
            self.journal.ajouter(e)
        except OSError:
            raise Refus(503, "Impossible d’écrire sur le disque du serveur.")
        self.apres_ecriture()
        return e

    def en_demo(self) -> bool:
        """Vrai uniquement tant que le jeu de démonstration reste actif (non remplacé)."""
        with self.verrou:
            _, est_exemple = self._source_dir()
            if not est_exemple:
                return False
            _, _, etat, _ = self._courant()
            return not etat.remplace_base

    def etat_donnees(self) -> dict:
        """Résumé de la source active, du nombre de fiches et de la dernière modification."""
        with self.verrou:
            src, est_exemple = self._source_dir()
            _, entrees, etat, _ = self._courant()
            en_demo = est_exemple and not etat.remplace_base
            fichier = src / "famille.json"
            base_mtime = None
            if fichier.is_file() and (en_demo or not est_exemple):
                base_mtime = datetime.fromtimestamp(fichier.stat().st_mtime).astimezone().isoformat(timespec="seconds")
            annulees = annulations(entrees)
            actives = [e for e in entrees if "gestes" in e and e["n"] not in annulees]
            imports = sum(1 for e in actives if any(g.get("g") == "import" for g in e.get("gestes", [])))
            source = "Données de démonstration" if en_demo else ("Import local (journal)" if est_exemple else "donnees/famille.json")
            return {
                "est_exemple": en_demo,
                "source": source,
                "base_modifiee": base_mtime,
                "personnes": len(etat.personnes),
                "unions": len(etat.unions),
                "version": entrees[-1]["n"] if entrees else 0,
                "modifications": len(actives),
                "imports": imports,
                "derniere": entrees[-1]["quand"] if entrees else base_mtime,
            }

    def importer(self, donnees: dict, mode: str, fmt: str, fichier: str, qui: str, nom: str) -> dict:
        """Enregistre un import bulk (GEDCOM ou JSON) comme une entrée atomique et annulable du journal."""
        self._exige_ecriture()
        if mode not in ("fusionner", "remplacer"):
            raise Refus(400, "Mode d’import invalide : fusionner ou remplacer.")
        if fmt not in ("gedcom", "json"):
            raise Refus(400, "Format d’import invalide : gedcom ou json.")
        personnes_brutes = donnees.get("personnes") or []
        unions_brutes = donnees.get("unions") or []
        if mode == "fusionner" and not personnes_brutes:
            raise Refus(400, "Aucune personne à importer.")
        nom_fichier = re.sub(r"[\x00-\x1f/\\]+", "", str(fichier or "")).strip()[:120]
        with self.verrou:
            self.journal.reparer()
            _, entrees, courant, _ = self._courant()
            version = entrees[-1]["n"] if entrees else 0
            avant = {"personnes": len(courant.personnes), "unions": len(courant.unions)}

            # Remapper les identifiants en cas de fusion pour éviter toute collision avec l'existant
            pris_p = set() if mode == "remplacer" else set(courant.personnes) | set(courant.unions) | courant.retires
            pris_u = set() if mode == "remplacer" else set(courant.unions) | set(courant.personnes)
            corresp = {}
            personnes = []
            for p in personnes_brutes:
                p = copy.deepcopy(p)
                ancien = p["id"]
                racine = ancien
                pid, k = racine, 1
                while pid in pris_p:
                    k += 1
                    pid = f"{racine}-{k}"
                pris_p.add(pid)
                corresp[ancien] = pid
                p["id"] = pid
                personnes.append(p)

            unions = []
            for idx, u in enumerate(unions_brutes, 1):
                u = copy.deepcopy(u)
                racine = u.get("id") or f"ui-{idx}"
                uid, k = racine, 1
                while uid in pris_u or uid in pris_p:
                    k += 1
                    uid = f"{racine}-{k}"
                pris_u.add(uid)
                u["id"] = uid
                u["pere"] = corresp.get(u.get("pere")) if u.get("pere") else None
                u["mere"] = corresp.get(u.get("mere")) if u.get("mere") else None
                u["enfants"] = [corresp[c] for c in (u.get("enfants") or []) if c in corresp]
                if bool(u["pere"]) + bool(u["mere"]) + len(u["enfants"]) >= 2:
                    unions.append(u)

            apercu = [" ".join(x for x in (p.get("prenom"), p.get("nom")) if x) or p["id"] for p in personnes[:8]]
            etiquette = "GEDCOM" if fmt == "gedcom" else "JSON"
            src_txt = f" ({nom_fichier})" if nom_fichier else ""
            np, nu = len(personnes), len(unions)
            mot_p = f"{np} {'personnes' if np > 1 else 'personne'}"
            mot_u = f"{nu} {'familles' if nu > 1 else 'famille'}"
            if mode == "remplacer" and np == 0:
                resume = "Réinitialisation des données : arbre vidé"
            elif mode == "remplacer":
                resume = f"Import {etiquette}{src_txt} : remplacement par {mot_p} et {mot_u}"
            else:
                resume = f"Import {etiquette}{src_txt} : {mot_p} et {mot_u} ajoutées"

            geste = {
                "g": "import",
                "mode": mode,
                "format": fmt,
                "fichier": nom_fichier or None,
                "compte": {"personnes": np, "unions": nu},
                "apercu": apercu,
                "avant": avant,
                "libelle": nom_fichier or etiquette,
                "personnes": personnes,
                "unions": unions,
            }
            n = version + 1
            e = self._noter(n, qui, nom, resume[:300], gestes=[geste])
            return {"n": n, "version": n, "resume": e["resume"], "personnes": np, "unions": nu, "mode": mode}

    def ecrire(self, demande: dict, qui: str, nom: str) -> dict:
        self._exige_ecriture()
        if not isinstance(demande, dict) or set(demande) - {"gestes", "version", "resume", "confirme"}:
            raise Refus(400, "Demande mal formée.")
        brut, v = demande.get("gestes"), demande.get("version")
        if not isinstance(brut, list) or not 1 <= len(brut) <= 500 or not all(isinstance(g, dict) for g in brut):
            raise Refus(400, "Il faut entre 1 et 500 gestes.")
        if type(v) is not int or v < 0:
            raise Refus(400, "La version manque.")
        resume = T(300)(demande.get("resume"), "resume")
        with self.verrou:
            self.journal.reparer()
            base, entrees, courant, _ = self._courant()
            version = entrees[-1]["n"] if entrees else 0
            faits, ids, cles, avertissements = self._composer(brut, v, base, entrees, courant, self.reserves(), demande.get("confirme") is True)
            n = version + 1
            e = self._noter(n, qui, nom, resume or self._resumer(faits), gestes=faits)
            return {"n": n, "version": n, "ids": ids, "cles": cles, "resume": e["resume"], "avertissements": avertissements}

    def _composer(self, brut, v, base, entrees, courant, reserves, confirme, attente=()):
        """Vérifie des gestes comme s'ils allaient s'écrire : (gestes propres avec ce qu'ils remplacent, ids, clés, avertissements).
        « attente » : les propositions de la même personne, déjà prises en compte dans « courant ». « reserves » : toutes celles en
        attente, dont les identifiants ne doivent pas resservir."""
        version = entrees[-1]["n"] if entrees else 0
        if v > version:
            raise Refus(409, "L’arbre a changé. Rechargez la page.", version=version, conflits=[])
        gestes, ids, cles = self._preparer(copy.deepcopy(brut), courant, [*entrees, *reserves])
        ancien = rejouer(base, [*(e for e in entrees if e["n"] <= v), *attente]) if v < version else None
        if ancien:
            self._conflits(gestes, courant, ancien, entrees, v, version)

        etat = rejouer(base, [*entrees, *attente])
        faits, touchees = [], set()
        for i, g in enumerate(gestes):
            libelle = self._libelle(etat, g)
            avant = etat.remplace(g)
            try:
                etat.appliquer(g, touchees)
            except Impossible as x:
                if ancien:  # possible quand on a lu, plus maintenant : quelqu'un est passé avant
                    try:
                        ancien.appliquer(copy.deepcopy(g), set())
                        raise Refus(409, f"Quelqu’un a changé l’arbre entre-temps. {x}", version=version, conflits=[])
                    except Impossible:
                        pass
                raise Refus(400, str(x))
            if not g.get("neuf") and [a[2] for a in etat.remplace(g)] == [a[2] for a in avant]:
                continue  # ne change rien
            g["libelle"] = libelle or self._libelle(etat, g)
            g["avant"] = self._avant(g, avant)
            faits.append(g)
        if not faits:
            raise Refus(400, "Rien n’a changé.")
        for g in faits:
            if g["g"] == "union":
                u = etat.unions.get(g["id"])
                if u and bool(u["pere"]) + bool(u["mere"]) + len(u["enfants"]) < 2:
                    raise Refus(400, "Une union réunit au moins deux personnes.")
        etat.nettoyer(touchees)
        self._verifier_dates(faits, etat)
        avertissements = self._avertir(faits, courant, etat)
        if avertissements and not confirme:
            raise Refus(409, "À vérifier avant d’enregistrer.", confirmer=True, avertissements=avertissements)
        return faits, ids, cles, avertissements

    def _preparer(self, gestes: list, etat: Etat, entrees: list):
        """Vérifie la forme de chaque geste et donne aux nouveautés leur identifiant."""
        pris = set(etat.personnes) | set(etat.unions) | set(etat.recits) | etat.retires
        numero = 0
        for u in [*etat.unions, *(g.get("id") for e in entrees for g in e.get("gestes", []) if g.get("g") == "union")]:
            m = re.fullmatch(r"um-(\d+)", str(u))
            numero = max(numero, int(m[1])) if m else numero
        for e in entrees:
            pris.update(g["id"] for g in e.get("gestes", []) if g.get("neuf") and g.get("g") in ("personne", "recit"))

        ids, cles = {}, []

        def libre(racine):
            racine = racine[:60].strip("-")
            i, n = racine, 1
            while i in pris:
                n += 1
                i = f"{racine}-{n}"
            pris.add(i)
            return i

        def ref(v):
            if not isinstance(v, str) or not v or len(v) > 120:
                raise Refus(400, "Identifiant manquant ou mal formé.")
            if v.startswith("+"):
                if v not in ids:
                    raise Refus(400, f"L’identifiant provisoire {v} doit être créé avant d’être employé.")
                return ids[v]
            return v

        def champs_de(g, formes, nom, obligatoire=True):
            c = g.get("champs")
            if c is None and not obligatoire:
                return None
            if not isinstance(c, dict) or not c or set(c) - set(formes):
                raise Refus(400, f"{nom} : champ inconnu ou aucun champ.")
            return c

        propres = []
        for g in gestes:
            t = g.get("g")
            if not isinstance(t, str) or t not in GESTES or set(g) - GESTES[t] - {"g"}:
                raise Refus(400, "Geste inconnu ou mal formé.")
            neuf = g.get("neuf", False)
            if type(neuf) is not bool:
                raise Refus(400, "« neuf » vaut oui ou non.")
            if not neuf:
                g.pop("neuf", None)

            def lus(formes, actuel, nom, obligatoire=True):
                c = champs_de(g, formes, nom, obligatoire)
                if c is None:
                    return None
                r = {}
                for f, x in c.items():
                    ancienne = valeur(actuel, f) if actuel else None
                    # une valeur ancienne et inhabituelle peut revenir telle quelle
                    r[f] = x if actuel and type(x) is type(ancienne) and x == ancienne else formes[f](x, LIBELLES.get(f, f))
                return r

            if t in ("personne", "union", "recit") and neuf:
                tmp = g.get("id")
                if not isinstance(tmp, str) or not tmp.startswith("+") or len(tmp) > 40 or tmp in ids:
                    raise Refus(400, "Une nouveauté porte un identifiant provisoire unique, comme « +1 ».")
            if t == "personne":
                c = lus(PERSONNE, None if neuf else etat.personnes.get(ref(g.get("id"))), "personne")
                if neuf:
                    if not (c.get("prenom") or c.get("nom")):
                        raise Refus(400, "Il faut au moins un prénom ou un nom.")
                    annee = (re.search(r"\d{3,4}", c.get("naissance.date") or "") or [""])[0]
                    ids[g["id"]] = libre("-".join(x for x in (mot(c.get("prenom")), mot(c.get("nom")), annee) if x) or "personne")
                g["id"], g["champs"] = ref(g["id"]), c
            elif t == "union":
                actuel = None if neuf else etat.unions.get(ref(g.get("id")))
                if isinstance(g.get("champs"), dict):
                    for k in ("pere", "mere"):
                        if g["champs"].get(k):
                            g["champs"][k] = ref(g["champs"][k])
                elif neuf and g.get("champs") is None:
                    g["champs"] = {"pere": None}
                c = lus(UNION, actuel, "union")
                if neuf:
                    numero += 1
                    ids[g["id"]] = f"um-{numero}"
                g["id"], g["champs"] = ref(g["id"]), c
            elif t == "enfant":
                g["union"], g["id"] = ref(g.get("union")), ref(g.get("id"))
                if type(g.get("present")) is not bool:
                    raise Refus(400, "« present » vaut oui ou non.")
            elif t == "ordre":
                g["union"] = ref(g.get("union"))
                if not isinstance(g.get("enfants"), list):
                    raise Refus(400, "La liste des enfants manque.")
                g["enfants"] = [ref(x) for x in g["enfants"]]
            elif t == "retirer":
                if g.get("type") not in ("personne", "union", "recit"):
                    raise Refus(400, "On retire une personne, une union ou un récit.")
                g["id"] = ref(g.get("id"))
            elif t == "nom":
                g["nom"] = T(160)(g.get("nom"), "nom")
                if not g["nom"]:
                    raise Refus(400, "Le nom de famille manque.")
                g["champs"] = lus(NOM, etat.fiches.get(g["nom"]), "nom")
            elif t == "renommer":
                g["de"], g["vers"] = g.get("de"), T(160)(g.get("vers"), "vers")
                if not isinstance(g["de"], str) or not g["de"] or not g["vers"] or g["de"] == g["vers"]:
                    raise Refus(400, "Il faut l’ancien nom et un nouveau nom différent.")
            elif t == "armes":
                g["nom"] = T(160)(g.get("nom"), "nom")
                if not g["nom"] or "champs" not in g:
                    raise Refus(400, "Il faut un nom et « champs ».")
                c = g["champs"] = lus(ARMES, None, "armoiries", obligatoire=False)
                if c:
                    if c.get("photo") and c.get("fichier"):
                        raise Refus(400, "Une image à la fois : « fichier » ou « photo ».")
                    if c.get("photo") and not self._photo_existe(c["photo"]):
                        raise Refus(400, "Cette image n’a pas été envoyée.")
                    if c.get("fichier") and c["fichier"] not in etat.fichiers_armes and not self._photo_existe(c["fichier"]):
                        raise Refus(400, "Fichier d’armoiries inconnu.")
            elif t == "recit":
                actuel = None if neuf else etat.recits.get(ref(g.get("id")))
                if isinstance(g.get("champs"), dict) and isinstance(g["champs"].get("personnes"), list):
                    for x in g["champs"]["personnes"]:
                        if isinstance(x, dict):
                            x["id"] = ref(x.get("id"))
                c = lus(RECIT, actuel, "récit")
                for k in ("titre", "texte", "personnes"):
                    if (neuf or k in c) and not c.get(k):
                        raise Refus(400, "Un récit demande un titre, un texte et au moins une personne.")
                deja = {x.get("id") for x in (actuel or {}).get("personnes", [])}
                for x in c.get("personnes") or []:
                    if x["id"] not in etat.personnes and x["id"] not in ids.values() and x["id"] not in deja:
                        raise Refus(400, "Une personne du récit n’est pas dans l’arbre.")
                if neuf:
                    ids[g["id"]] = libre(mot(c["titre"]) or "recit")
                g["id"], g["champs"] = ref(g["id"]), c
            elif t == "metier":
                g["id"] = ref(g.get("id"))
                if "champs" not in g:
                    raise Refus(400, "« champs » manque.")
                groupes = [x["cle"] for x in etat.vies.get("groupes", [])]
                g["champs"] = lus({"groupe": CHOIX(*groupes, vide=False), "quoi": T(500)}, etat.metiers.get(g["id"]), "métier", obligatoire=False)
            elif t == "honneur":
                g["id"] = ref(g.get("id"))
                if "champs" not in g:
                    raise Refus(400, "« champs » manque.")
                if neuf:
                    if "cle" in g:
                        raise Refus(400, "La clé d’un nouvel honneur est donnée par le serveur.")
                    g["cle"] = "hm-" + secrets.token_hex(5)
                    cles.append(g["cle"])
                elif not isinstance(g.get("cle"), str) or len(g["cle"]) > 60:
                    raise Refus(400, "La clé de l’honneur manque.")
                c = g["champs"] = lus(HONNEUR, etat.honneurs.get((g["id"], g["cle"])), "honneur", obligatoire=neuf)
                if (neuf and not (c and c.get("quoi"))) or (c and "quoi" in c and not c["quoi"]):
                    raise Refus(400, "Il faut dire de quel honneur il s’agit.")
            elif t in ("raison", "celebre"):
                g["id"] = ref(g.get("id"))
                if "champs" not in g:
                    raise Refus(400, "« champs » manque.")
                fiche = (etat.raisons if t == "raison" else etat.celebres).get(g["id"])
                c = g["champs"] = lus(RAISON if t == "raison" else CELEBRE, fiche, "explication" if t == "raison" else "personnalité", obligatoire=False)
                if t == "raison" and c is not None and not (c["texte"] if "texte" in c else (fiche or {}).get("texte")):
                    raise Refus(400, "Écrivez pourquoi cette personne porte ce nom.")
            elif t == "document":
                f, refs = g.get("fichier"), g.get("references")
                if not isinstance(f, str) or not DOCUMENT_RE.fullmatch(f) or not (self.dossier / "documents" / f).is_file():
                    raise Refus(400, "Ce document n’a pas été envoyé.")
                if not isinstance(refs, list) or not 1 <= len(refs) <= 100:
                    raise Refus(400, "Choisissez de 1 à 100 personnes.")
                g["references"] = list(dict.fromkeys(ref(i) for i in refs))
                c = g["champs"] = lus(DOCUMENT, None, "document")
                if not c.get("titre") or not c.get("dit"):
                    raise Refus(400, "Indiquez le titre et ce que le document établit.")
            elif t == "souvenir":
                g["id"] = ref(g.get("id"))
                if neuf:
                    if "cle" in g:
                        raise Refus(400, "La clé d’un nouveau souvenir est donnée par le serveur.")
                    c = lus(SOUVENIR, None, "souvenir")
                    if not c.get("texte") or not c.get("auteur"):
                        raise Refus(400, "Il faut le souvenir et le nom de la personne qui le raconte.")
                    g["cle"] = "s-" + secrets.token_hex(5)
                    g["champs"] = {**c, "quand": date.today().isoformat()}
                    cles.append(g["cle"])
                elif not isinstance(g.get("cle"), str) or len(g["cle"]) > 60 or "champs" not in g or g["champs"] is not None:
                    raise Refus(400, "Un souvenir se retire ou s’ajoute, il ne se corrige pas.")
            else:
                g["id"] = ref(g.get("id"))
                if g.get("action") not in ("ajouter", "principale", "legender", "masquer"):
                    raise Refus(400, "Action de photo inconnue.")
                if not isinstance(g.get("fichier"), str) or not PHOTO_RE.fullmatch(g["fichier"]):
                    raise Refus(400, "Nom de photo mal formé.")
                if g["action"] == "ajouter" and not self._photo_existe(g["fichier"]):
                    raise Refus(400, "Cette photo n’a pas été envoyée.")
                if "principale" in g and (type(g["principale"]) is not bool or g["action"] != "ajouter"):
                    raise Refus(400, "« principale » ne sert qu’à l’ajout, et vaut oui ou non.")
                if g.get("champs") is not None:
                    if g["action"] not in ("ajouter", "legender"):
                        raise Refus(400, "Ce geste ne prend pas de champs.")
                    g["champs"] = lus(PHOTO, None, "photo")
                elif g["action"] == "legender":
                    raise Refus(400, "La légende manque.")
            propres.append(g)
        return propres, ids, cles

    def _conflits(self, gestes, courant, ancien, entrees, v, version):
        """Ce qu'on remplace a-t-il changé depuis la version lue ?"""
        trouves = []
        for g in gestes:
            avant, apres = ancien.remplace(g), courant.remplace(g)
            voulu = g.get("champs") or {}
            for (cle, champ, a), (_, _, b) in zip(avant, apres):
                if a == b or (g["g"] in ("personne", "union", "nom", "recit", "raison", "celebre") and voulu.get(champ, a) == b):
                    continue
                if g["g"] == "enfant" and (b == g["union"]) == g["present"]:
                    continue  # c'est déjà comme on le veut
                trouves.append((cle, champ, a, b, self._libelle(courant, g) or self._libelle(ancien, g)))
            # une fiche retirée entre-temps
            for i in {g.get("id"), *[(g.get("champs") or {}).get(k) for k in ("pere", "mere")]} - {None}:
                if g["g"] != "recit" and i in ancien.personnes and i not in courant.personnes:
                    trouves.append((("retirer", "personne", i), "retrait", None, None, ancien.nom_de(i)))
            uid = g.get("union") or (g["g"] == "union" and g.get("id"))
            if uid and uid in ancien.unions and uid not in courant.unions:
                trouves.append((("retirer", "union", uid), "retrait", None, None, ancien.nom_union(uid)))
        if not trouves:
            return
        par_n = {e["n"]: e for e in entrees}

        def cles(e, vus):
            if "annule" in e:
                return set().union(*(cles(par_n[m], vus | {m}) for m in e["annule"] if m in par_n and m not in vus), set())
            r = set()
            for g in e["gestes"]:
                i = g.get("id")
                r |= {(g["g"], i, f) for f in (g.get("champs") or {})} | {(g["g"], i), ("retirer", g.get("type"), i)}
                r |= {("ordre", g.get("union")), ("armes", g.get("nom")), ("renommer", g.get("de"))}
                r |= {("nom", g.get("nom"), f) for f in (g.get("champs") or {})}
                r |= {("photo", i, "principale"), ("photo", i, g.get("fichier"), "masquee")} if g["g"] == "photo" else set()
                r |= {("honneur", i, g.get("cle"))} if g["g"] == "honneur" else set()
                r |= {("souvenir", i, g.get("cle"))} if g["g"] == "souvenir" else set()
                if g["g"] == "renommer":
                    r |= {("personne", x, "nom") for x in (g.get("avant") or {}).get("ids", [])}
            return r

        recentes = [(e, cles(e, {e["n"]})) for e in reversed(entrees) if e["n"] > v]
        conflits = []
        for cle, champ, a, b, objet in trouves:
            e = next((e for e, k in recentes if cle in k), recentes[0][0])
            conflits.append({"objet": objet, "champ": champ, "avant": a, "maintenant": b, "n": e["n"], "qui": e["qui"], "nom": e["nom"], "quand": e["quand"]})
        raise Refus(409, "Quelqu’un a changé ces informations entre-temps.", version=version, conflits=conflits)

    def _libelle(self, etat: Etat, g: dict) -> str | None:
        t = g["g"]
        if t == "document":
            return ", ".join(etat.nom_de(i) for i in g["references"])
        if t in ("nom", "armes"):
            return g["nom"]
        if t == "renommer":
            return g["de"]
        if t == "union" or t == "ordre" or (t == "retirer" and g["type"] == "union"):
            uid = g.get("union") or g["id"]
            return etat.nom_union(uid) if uid in etat.unions else None
        if t == "recit" or (t == "retirer" and g["type"] == "recit"):
            r = etat.recits.get(g["id"])
            return r.get("titre") if r else (g.get("champs") or {}).get("titre")
        return etat.nom_de(g["id"]) if g.get("id") in etat.personnes else None

    def _avant(self, g: dict, avant: list) -> dict:
        d = {champ: a for _, champ, a in avant if a != "(absent)"}
        if g.get("neuf"):
            return {}
        if g["g"] == "souvenir":
            return {"champs": d.get("champs")}
        if g["g"] == "enfant":
            return {"union": d.get("union"), "present": d.get("union") == g["union"]}
        return d

    def _verifier_dates(self, gestes, etat: Etat):
        for g in gestes:
            if g["g"] != "personne" or g["id"] not in etat.personnes or not {"naissance.date", "deces.date"} & set(g["champs"]):
                continue
            p = etat.personnes[g["id"]]
            ne, mort = intervalle(valeur(p, "naissance.date")), intervalle(valeur(p, "deces.date"))
            if ne and mort and ne[0] and mort[1] and mort[1] < ne[0]:
                raise Refus(400, f"{etat.nom_de(g['id'])} serait mort avant d’être né." if p.get("sexe") != "F"
                            else f"{etat.nom_de(g['id'])} serait morte avant d’être née.")

    # --- l'improbable mais possible

    def _avertir(self, gestes, avant: Etat, apres: Etat) -> list:
        gens, familles = set(), set()
        for g in gestes:
            if g["g"] == "personne":
                gens.add(g["id"])
            elif g["g"] in ("union", "ordre"):
                familles.add(g.get("union") or g["id"])
            elif g["g"] == "enfant":
                familles.add(g["union"])
                gens.add(g["id"])
        for p in list(gens):
            familles |= apres.unions_de.get(p, set()) | avant.unions_de.get(p, set())
            familles.add(apres.enfant_de.get(p))
        familles.discard(None)
        for u in familles:
            r = apres.unions.get(u)
            if r:
                gens.update(x for x in (r["pere"], r["mere"]) if x)

        def regards(etat: Etat) -> list:
            r = []
            annee = date.today().year
            for pid in sorted(gens):
                p = etat.personnes.get(pid)
                if not p:
                    continue
                ne, mort = intervalle(valeur(p, "naissance.date")), intervalle(valeur(p, "deces.date"))
                age = _ecart(ne, mort)[0]
                if age is not None and age > 110:
                    r.append(f"{etat.nom_de(pid)} aurait vécu {age} ans.")
                if p.get("vivant") is True and (valeur(p, "deces.date") or valeur(p, "deces.lieu")):
                    r.append(f"{etat.nom_de(pid)} est à la fois en vie et avec un décès noté.")
                if p.get("vivant") is True and ne and ne[1] and annee - ne[1][0] > 110:
                    r.append(f"{etat.nom_de(pid)} aurait plus de 110 ans aujourd’hui.")
            for uid in sorted(familles):
                u = etat.unions.get(uid)
                if not u:
                    continue
                mariage = intervalle(u.get("date"))
                for role, sexe, mini, maxi in (("pere", "F", 15, 80), ("mere", "M", 15, 50)):
                    pid = u[role]
                    if pid not in etat.personnes:
                        continue
                    p, qui = etat.personnes[pid], etat.nom_de(pid)
                    if p.get("sexe") == sexe:
                        r.append(f"{qui} est {'une femme' if sexe == 'F' else 'un homme'} et serait noté comme {'père' if role == 'pere' else 'mère'}.")
                    ne, mort = intervalle(valeur(p, "naissance.date")), intervalle(valeur(p, "deces.date"))
                    moins, plus = _ecart(ne, mariage)
                    if plus is not None and plus < 14:
                        r.append(f"{qui} aurait eu {max(plus, 0)} ans au mariage.")
                    if mort and mariage and mort[1] and mariage[0] and mort[1] < mariage[0]:
                        r.append(f"Le mariage suivrait la mort de {qui}.")
                    for e in u["enfants"]:
                        ce = intervalle(valeur(etat.personnes.get(e) or {}, "naissance.date"))
                        moins, plus = _ecart(ne, ce)
                        if plus is not None and plus < mini:
                            r.append(f"{qui} aurait eu {max(plus, 0)} ans à la naissance {de(etat.nom_de(e))}.")
                        elif moins is not None and moins > maxi:
                            r.append(f"{qui} aurait eu {moins} ans à la naissance {de(etat.nom_de(e))}.")
                        apres_mort = _ecart(mort, ce)[0]
                        if mort and ce and mort[1] and ce[0]:
                            limite = mort[1] if role == "mere" else (mort[1][0] + 1, mort[1][1], mort[1][2])
                            if ce[0] > limite:
                                r.append(f"{etat.nom_de(e)} naîtrait {f'{apres_mort} ans ' if apres_mort and apres_mort > 1 else ''}après la mort de {qui}.")
            return r

        anciens = set(regards(avant))
        r = [x for x in regards(apres) if x not in anciens]
        for g in gestes:  # la même personne saisie deux fois
            if g["g"] == "personne" and g.get("neuf") and g["id"] in apres.personnes:
                p = apres.personnes[g["id"]]
                cle = lambda x: (mot(x.get("prenom")), mot(x.get("nom")), str(valeur(x, "naissance.date") or "")[:4])
                double = next((i for i, x in avant.personnes.items() if p.get("prenom") and p.get("nom") and cle(x)[:2] == cle(p)[:2]
                               and (not cle(x)[2] or not cle(p)[2] or cle(x)[2] == cle(p)[2])), None)
                if double:
                    r.append(f"Une personne appelée {avant.nom_de(double)} est déjà dans l’arbre.")
            if g["g"] == "renommer" and g["de"] in avant.fiches and g["vers"] in avant.fiches:
                r.append(f"« {g['vers']} » a déjà sa propre histoire : c’est elle qui restera.")
        return list(dict.fromkeys(r))

    def _resumer(self, gestes: list) -> str:
        def une(g):
            t, x, c = g["g"], g.get("libelle") or g.get("id") or "", g.get("champs")
            if t == "personne":
                if g.get("neuf"):
                    return f"Ajout {de(x)}"
                if len(c) == 1:
                    return f"{LIBELLES[next(iter(c))].capitalize()} {de(x)}"
                return f"{x} : {', '.join(LIBELLES[f] for f in c)}"
            if t == "union":
                return f"Union de {x}" if g.get("neuf") else f"Union de {x} : {', '.join(LIBELLES[f] for f in c)}"
            if t == "enfant":
                return f"Enfant {'ajouté' if g['present'] else 'retiré'} : {x}"
            if t == "ordre":
                return f"Ordre des enfants de {x}"
            if t == "retirer":
                return f"Retrait {'de l’union de' if g['type'] == 'union' else 'du récit' if g['type'] == 'recit' else 'de'} {x}"
            if t == "nom":
                return f"Histoire du nom {x}"
            if t == "renommer":
                n = len(g["avant"].get("ids", []))
                return f"Nom {x} changé en {g['vers']} ({n} {'personnes' if n > 1 else 'personne'})"
            if t == "armes":
                return f"Armoiries {de(x)}{' masquées' if c is None else ''}"
            if t == "recit":
                return f"Nouveau récit : {x}" if g.get("neuf") else f"Récit « {x} »"
            if t == "metier":
                return f"Métier {de(x)}"
            if t == "honneur":
                return f"Honneur {de(x)}"
            if t == "raison":
                return f"Pourquoi ce nom : {x}"
            if t == "celebre":
                return f"Personnalité : {x}"
            if t == "souvenir":
                return f"Souvenir {'ajouté à la fiche' if c else 'retiré de la fiche'} {de(x)}"
            if t == "document":
                return f"Document ajouté pour {x} : {c['titre']}"
            if t == "import":
                c_imp = g.get("compte") or {}
                return f"Import {g.get('format', '').upper()} ({c_imp.get('personnes', 0)} personnes)"
            return {"ajouter": "Photo ajoutée pour ", "principale": "Photo principale de ", "legender": "Légende d’une photo de ",
                    "masquer": "Photo masquée de "}[g["action"]] + x

        r = une(gestes[0])
        if len(gestes) > 1:
            n = len(gestes) - 1
            r += f" et {n} autre{'s' if n > 1 else ''} changement{'s' if n > 1 else ''}"
        return r[:300]

    # --- historique

    def journal_lire(self, avant: int | None = None, nombre: int = 50, cible: str = "", qui: str = "") -> dict:
        with self.verrou:
            _, entrees, etat, _ = self._courant()
            annulees = annulations(entrees)
            cherche, nu = cible.strip().casefold(), mot(cible)  # « elie » trouve « Élie »

            def touche(e):
                if "annule" in e:
                    return bool(nu) and nu in mot(e["resume"])
                for g in e["gestes"]:
                    if g.get("g") == "import":
                        if nu and (nu in mot(e.get("resume") or "") or nu in mot(str(g.get("fichier") or "")) or nu in mot(" ".join(g.get("apercu") or []))):
                            return True
                        continue
                    if g["g"] == "document" and nu and nu in mot(g["champs"]["titre"]):
                        return True
                    refs = [*(g.get("references") or []), g.get("id"), g.get("union"), g.get("nom"), g.get("de"), g.get("vers"), *(g.get("enfants") or []),
                            *[(g.get("champs") or {}).get(k) for k in ("pere", "mere")]]
                    if any(isinstance(x, str) and x.casefold() == cherche for x in refs) or (nu and nu in mot(str(g.get("libelle") or ""))):
                        return True
                return False

            def alleger_entree(e):
                if "gestes" not in e:
                    return e
                if not any(g.get("g") == "import" for g in e["gestes"]):
                    return e
                gestes_legers = [{k: v for k, v in g.items() if k not in ("personnes", "unions")} if g.get("g") == "import" else g for g in e["gestes"]]
                return {**e, "gestes": gestes_legers}

            choisies = [e for e in entrees if (not qui or e["qui"] == qui) and (not cherche or touche(e))]
            page = [e for e in reversed(choisies) if avant is None or e["n"] < avant]
            nombre = max(1, min(nombre, 200))
            return {"version": entrees[-1]["n"] if entrees else 0, "total": len(choisies), "suite": len(page) > nombre,
                    "entrees": [{**alleger_entree(e), "annulee": e["n"] in annulees, "annulee_par": annulees.get(e["n"]),
                                 "sans_effet": etat.sans_effet.get(e["n"], [])} for e in page[:nombre]]}

    def annuler(self, ns, avec_suites: bool, qui: str, nom: str) -> dict:
        self._exige_ecriture()
        if not isinstance(ns, list) or not 1 <= len(ns) <= 500 or not all(type(x) is int for x in ns):
            raise Refus(400, "Il faut la liste des numéros à annuler.")
        with self.verrou:
            self.journal.reparer()
            base, entrees, etat, _ = self._courant()
            par_n = {e["n"]: e for e in entrees}
            annulees = annulations(entrees)
            if any(x not in par_n for x in ns):
                raise Refus(404, "Entrée inconnue.")
            if any(x in annulees for x in ns):
                raise Refus(409, "C’est déjà annulé.")
            n = entrees[-1]["n"] + 1
            cibles = set(ns)
            while True:  # ce qui ne tient plus sans elles
                essai = rejouer(base, [*entrees, {"n": n, "annule": sorted(cibles)}])
                restent = annulations([*entrees, {"n": n, "annule": sorted(cibles)}])
                suites = {m for m, l in essai.sans_effet.items() if m not in annulees and m not in restent
                          and {x["geste"] for x in l} - {x["geste"] for x in etat.sans_effet.get(m, [])}}
                if not suites:
                    break
                cibles |= suites
            autres = sorted(cibles - set(ns))
            if autres and avec_suites is not True:
                raise Refus(409, "D’autres changements dépendent de celui-ci.", suites=[court(par_n[m]) for m in autres])
            if len(cibles) == 1:  # annuler une annulation, c'est rétablir : on le dit sans emboîter les guillemets
                e, fois = par_n[ns[0]], 0
                while len(e.get("annule", [])) == 1:
                    e, fois = par_n[e["annule"][0]], fois + 1
                resume = f"{'Rétablissement' if fois % 2 else 'Annulation'} : « {e['resume']} »"
            else:
                resume = f"Annulation de {len(cibles)} entrées"
            self._noter(n, qui, nom, resume[:300], annule=sorted(cibles))
            return {"n": n, "version": n, "annulees": sorted(cibles), "resume": resume[:300]}

    def _retour(self, n: int, entrees: list):
        """Ce qu'il faut annuler pour revenir à l'état d'après l'entrée n."""
        cibles = [e["n"] for e in entrees if e["n"] > n and ("gestes" in e or any(m <= n for m in e["annule"]))]
        suite = (entrees[-1]["n"] if entrees else 0) + 1
        avant, apres = annulations(entrees), annulations([*entrees, {"n": suite, "annule": cibles}])
        defaites = [e for e in entrees if "gestes" in e and e["n"] not in avant and e["n"] in apres]
        retablies = [e for e in entrees if "gestes" in e and e["n"] in avant and e["n"] not in apres]
        return cibles, defaites, retablies, suite

    def revenir_apercu(self, n: int) -> dict:
        with self.verrou:
            base, entrees, etat, _ = self._courant()
            self._exige_entree(n, entrees)
            _, defaites, retablies, _ = self._retour(n, entrees)
            alors = rejouer(base, entrees, n)
            objets = {"personnes": set(), "unions": set(), "noms": set(), "recits": set(), "photos": set()}
            for e in defaites + retablies:
                for g in e["gestes"]:
                    t = g["g"]
                    if t in ("personne", "metier", "honneur"):
                        objets["personnes"].add(g["id"])
                    elif t in ("union", "ordre", "enfant"):
                        objets["unions"].add(g.get("union") or g["id"])
                    elif t in ("nom", "armes", "renommer"):
                        objets["noms"].add(g.get("nom") or g["de"])
                    elif t == "recit":
                        objets["recits"].add(g["id"])
                    elif t == "document":
                        objets["personnes"].update(g["references"])
                    elif t == "photo":
                        objets["photos"].add(g["fichier"])
                    elif t == "import":
                        for p in g.get("personnes") or []:
                            objets["personnes"].add(p.get("id"))
                        for u in g.get("unions") or []:
                            objets["unions"].add(u.get("id"))
                    else:
                        objets[g["type"] + "s"].add(g["id"])
            return {"n": n, "version": entrees[-1]["n"] if entrees else 0, "entrees": [court(e) for e in reversed(defaites)],
                    "personnes": len(alors.personnes), "personnes_maintenant": len(etat.personnes),
                    "retablies": [court(e) for e in reversed(retablies)],
                    "compte": {"entrees": len(defaites) + len(retablies), "gestes": sum(len(e["gestes"]) for e in defaites + retablies),
                               **{k: len(v) for k, v in objets.items()}}}

    def _exige_entree(self, n, entrees):
        if type(n) is not int or (n != 0 and n not in {e["n"] for e in entrees}):
            raise Refus(404, "Entrée inconnue.")

    def revenir(self, n, qui: str, nom: str, version=None) -> dict:
        self._exige_ecriture()
        with self.verrou:
            self.journal.reparer()
            _, entrees, *_ = self._courant()
            self._exige_entree(n, entrees)
            if version is not None and version != (entrees[-1]["n"] if entrees else 0):
                raise Refus(409, "D’autres changements sont arrivés. Regardez de nouveau avant de revenir.")
            cibles, defaites, retablies, suite = self._retour(n, entrees)
            if not defaites and not retablies:
                raise Refus(400, "Il n’y a rien à annuler après cette entrée.")
            resume = f"Retour à l’entrée n° {n}" if n else "Retour à l’arbre sans aucune modification"
            self._noter(suite, qui, nom, resume, annule=cibles)
            return {"n": suite, "version": suite, "annulees": cibles, "resume": resume}

    # --- photos

    def _photo_existe(self, fichier: str) -> bool:
        return bool(PHOTO_RE.fullmatch(fichier)) and (self.dossier / "photos" / fichier).is_file()

    def photos_de(self, pid: str) -> dict:
        with self.verrou:
            etat = self._courant()[2]
            if pid not in etat.personnes:
                raise Refus(404, "Personne inconnue.")
            return {"id": pid, "photos": etat.photos_de(pid, toutes=True)}

    def photo_recevoir(self, octets: bytes, taille: str, pour: str) -> dict:
        self._exige_ecriture()
        genre = genre_image(octets[:16])
        if not genre:
            raise Refus(400, "Ce fichier n’est pas une image JPEG, PNG ou WebP.")
        if taille == "grande":
            nom = f"{hashlib.sha256(octets).hexdigest()}.{genre[0]}"
            cible = self.dossier / "photos" / nom
        elif taille == "petite" and self._photo_existe(pour or ""):
            nom, cible = pour, self.dossier / "photos" / "petit" / pour
        else:
            raise Refus(400, "Il faut « grande », ou « petite » avec le nom de la grande déjà envoyée.")
        self._deposer(cible, octets)
        return {"fichier": nom}

    def document_recevoir(self, octets: bytes, mime: str) -> dict:
        self._exige_ecriture()
        # Le nom original ne sert ni de chemin ni d'identifiant. Deux envois identiques
        # doivent rester indépendants, notamment si l'un est encore à valider.
        if len(octets) > MAXI_DOCUMENT:
            raise Refus(413, "Le document dépasse 10 Mo.")
        if (mime == "application/pdf" and re.match(rb"%PDF-[12]\.\d", octets)
                and b"startxref" in octets[-1024:] and octets.rstrip().endswith(b"%%EOF")):
            ext = "pdf"
        elif (mime == "image/png" and octets.startswith(b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR")
              and b"IDAT" in octets and octets.endswith(b"IEND\xae\x42\x60\x82")):
            ext = "png"
        elif (mime == "image/jpeg" and octets.startswith(b"\xff\xd8\xff")
              and b"\xff\xda" in octets and octets.endswith(b"\xff\xd9")):
            ext = "jpg"
        else:
            raise Refus(400, "Document illisible ou incomplet. Choisissez un PDF, un JPEG ou un PNG.")
        nom = f"doc-{secrets.token_hex(16)}.{ext}"
        self._deposer(self.dossier / "documents" / nom, octets)
        return {"fichier": nom}

    def _deposer(self, cible: Path, octets: bytes) -> None:
        with self.verrou:
            if not cible.exists():
                attente = cible.with_name(f".{secrets.token_hex(8)}")
                try:
                    cible.parent.mkdir(mode=0o700, exist_ok=True)
                    fd = os.open(attente, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
                    with os.fdopen(fd, "wb") as f:
                        f.write(octets)
                        f.flush()
                        os.fsync(f.fileno())
                    os.replace(attente, cible)
                    synchroniser_dossier(cible.parent)
                except OSError:
                    attente.unlink(missing_ok=True)
                    raise Refus(503, "Impossible d’écrire sur le disque du serveur.")

    def photo_chemin(self, fichier: str, petit: bool, admin: bool, attendues=frozenset()) -> Path | None:
        """Seulement les images que le journal nomme ; hors administration, celles qu'on montre.
        « attendues » : celles de propositions que cette personne a le droit de voir."""
        if not PHOTO_RE.fullmatch(fichier):
            return None
        with self.verrou:
            _, entrees, etat, faits = self._courant()
            cle = "photos-toutes" if admin else "photos-vues"
            if cle not in faits:
                if admin:
                    noms = {g.get("fichier") for e in entrees for g in e.get("gestes", []) if g["g"] == "photo"}
                    noms |= {(g.get("champs") or {}).get(k) for e in entrees for g in e.get("gestes", []) if g["g"] == "armes" for k in ("photo", "fichier")}
                else:
                    noms = {x["fichier"] for p in etat.photos if p in etat.personnes for x in etat.photos_de(p)}
                    noms |= {a.get("fichier") for a in etat.armes.get("armes", [])}
                faits[cle] = noms
            if fichier not in faits[cle] and fichier not in attendues:
                return None
        dossier = self.dossier / "photos"
        cible = dossier / "petit" / fichier if petit else dossier / fichier
        if petit and not cible.is_file():
            cible = dossier / fichier
        return cible if cible.is_file() else None

    # --- les actions sur les comptes, notées à part

    def compte_noter(self, qui: str, action: str, identifiant: str, compte: str) -> None:
        ligne = json.dumps({"id": secrets.token_hex(8), "quand": maintenant(), "qui": qui, "action": action, "identifiant": identifiant, "compte": compte}, ensure_ascii=False)
        with self.verrou:
            ajouter_ligne(self.dossier / "comptes.jsonl", ligne.encode("utf-8") + b"\n")

    def coupes(self) -> dict:
        """Les identifiants, en minuscules, bloqués depuis la page des accès, et depuis quand.
        Demandé à chaque requête : le fichier n'est relu que s'il a changé."""
        chemin = self.dossier / "comptes.jsonl"
        try:
            s = chemin.stat()
            cle = (s.st_ino, s.st_size, s.st_mtime_ns)
            if self._coupes[0] != cle:
                etat = {}
                for x in chemin.read_bytes().split(b"\n"):
                    try:
                        d = json.loads(x)
                        action, qui = d["action"], d["identifiant"].casefold()
                    except (ValueError, KeyError, TypeError, AttributeError):
                        continue
                    if action in ("bloquer", "suspendre", "retirer"):
                        etat[qui] = d.get("quand")
                    elif action in ("debloquer", "reprendre", "creer"):  # un mot de passe neuf ne rouvre rien
                        etat.pop(qui, None)
                self._coupes = (cle, etat)
        except FileNotFoundError:
            return {}
        except OSError:  # fichier illisible un instant : on garde ce qu'on savait
            pass
        return self._coupes[1]

    def comptes_actions(self, nombre: int = 200) -> list:
        try:
            lignes = (self.dossier / "comptes.jsonl").read_bytes().split(b"\n")
        except FileNotFoundError:
            return []
        r = []
        for x in reversed(lignes):
            try:
                r.append(json.loads(x))
            except ValueError:
                continue
            if len(r) >= nombre:
                break
        return r


def court(e: dict) -> dict:
    return {k: e.get(k) for k in ("n", "quand", "qui", "nom", "resume")}


def maintenant() -> str:
    return datetime.now().astimezone().isoformat(timespec="seconds")


def dumps(d) -> bytes:
    return json.dumps(d, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
