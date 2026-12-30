"""Qui est venu, et quand : connexions.jsonl, dans le dossier des modifications, à part du journal.

Une visite est l'activité d'une personne sans pause de plus de 30 minutes. On garde son compte, son
nom, le début, la dernière activité, le nombre de pages ouvertes et le genre d'appareil. Jamais
l'adresse IP, la signature complète du navigateur, ni ce qui a été regardé.

Tout se passe en mémoire ; un fil à part écrit au plus une fois par minute, pour qu'un disque qui
refuse ne fasse attendre ni échouer aucune page. Le fichier ne fait que s'allonger : chaque écriture
redit la visite entière, et la dernière ligne d'une visite l'emporte.
"""

from __future__ import annotations

from datetime import datetime
from pathlib import Path
import json
import os
import re
import secrets
import sys
import threading
import time

import modifs

PAUSE = 30 * 60          # au-delà, c'est une autre visite
CADENCE = 60             # entre deux écritures d'une même visite
EN_MEMOIRE = 20_000      # les plus anciennes au-delà ne comptent plus que dans le total de chacun
GRAPHE = 90 * 86400
MOIS = 30 * 86400


def appareil(agent: str | None) -> str:
    """« iPhone, Safari » : assez pour reconnaître, trop peu pour suivre quelqu'un."""
    a = (agent or "")[:500]
    machine = next((n for motif, n in (("iPad", "iPad"), ("iPhone|iPod", "iPhone"), ("Android", "Android"), ("Windows", "Windows"),
                                       ("Macintosh|Mac OS X", "Mac"), ("CrOS", "Chromebook"), ("Linux|X11", "Linux")) if re.search(motif, a)), "")
    navigateur = next((n for motif, n in ((r"Edg(e|A|iOS)?/", "Edge"), (r"OPR/|Opera", "Opera"), (r"SamsungBrowser/", "Samsung Internet"),
                                          (r"Firefox/|FxiOS/", "Firefox"), (r"Chrome/|CriOS/|Chromium/", "Chrome"), (r"Safari/|AppleWebKit/", "Safari")) if re.search(motif, a)), "")
    return ", ".join(x for x in (machine, navigateur) if x) or "Appareil inconnu"


def _iso(t: float) -> str:
    return datetime.fromtimestamp(t).astimezone().isoformat(timespec="seconds")


def _lire_ligne(ligne: bytes):
    """(identifiant, visite), ou rien si la ligne est coupée ou abîmée."""
    try:
        d = json.loads(ligne)
        debut, fin = (datetime.fromisoformat(d[k]).timestamp() for k in ("debut", "fin"))
        if not (isinstance(d["id"], str) and isinstance(d["qui"], str) and d["qui"]):
            return None
        return d["id"], {"id": d["id"], "qui": d["qui"], "nom": str(d.get("nom") or d["qui"]), "debut": debut, "fin": max(debut, fin),
                         "vues": max(0, int(d.get("vues") or 0)), "appareils": [str(x) for x in d.get("appareils") or []][:3]}
    except (ValueError, KeyError, TypeError, AttributeError, OverflowError, OSError, RecursionError):
        return None


class Visites:
    def __init__(self, dossier: Path | None, enregistrer: bool = True, horloge=time.time):
        """dossier : celui des modifications, ou rien. enregistrer : faux sur l'ordinateur, où l'on ne fait que lire."""
        self.chemin = dossier / "connexions.jsonl" if dossier else None
        self.enregistre = bool(dossier) and enregistrer
        self.horloge = horloge
        self.verrou, self.ecriture = threading.Lock(), threading.Lock()
        self.visites: dict[str, dict] = {}   # par identifiant, dans l'ordre de leur première ligne
        self.courantes: dict[str, str] = {}  # compte -> sa dernière visite
        self.anciennes: dict[str, list] = {}  # compte -> [nombre, première, dernière, nom, secondes, pages] de ce qui est sorti de la mémoire
        self.rang = 0
        self.coupee = False                  # la dernière ligne n'est pas finie : la suivante repart à la ligne
        self.arret, self.reveil, self.fil = threading.Event(), threading.Event(), None
        self._charger()

    def _charger(self) -> None:
        if not self.chemin:
            return
        try:
            with open(self.chemin, "rb") as f:
                for ligne in f:
                    self.coupee = not ligne.endswith(b"\n")
                    lu = _lire_ligne(ligne)
                    if lu:
                        self._ranger(lu[1], ecrite=True)
        except FileNotFoundError:
            pass
        except OSError:
            sys.stderr.write("[erreur] visites illisibles\n")

    def _ranger(self, v: dict, ecrite: bool) -> dict:
        deja = self.visites.get(v["id"])
        if deja:  # une écriture plus récente de la même visite
            deja.update(fin=max(deja["fin"], v["fin"]), vues=max(deja["vues"], v["vues"]), appareils=v["appareils"] or deja["appareils"])
            v = deja
        else:
            self.rang += 1
            v.update(n=self.rang, sale=not ecrite, ecrite=v["fin"] if ecrite else None)
            self.visites[v["id"]] = v
            if len(self.visites) > EN_MEMOIRE:
                self._oublier()
        courante = self.visites.get(self.courantes.get(v["qui"].casefold(), ""))
        if not courante or v["fin"] >= courante["fin"]:
            self.courantes[v["qui"].casefold()] = v["id"]
        return v

    def _oublier(self) -> None:
        v = next(iter(self.visites.values()))
        if v["sale"]:
            return
        del self.visites[v["id"]]
        a = self.anciennes.setdefault(v["qui"].casefold(), [0, v["debut"], v["fin"], v["nom"], 0, 0])
        a[0], a[1], a[2] = a[0] + 1, min(a[1], v["debut"]), max(a[2], v["fin"])
        a[4], a[5] = a[4] + v["fin"] - v["debut"], a[5] + v["vues"]

    # --- ce qui arrive

    def noter(self, qui: str, nom: str, agent: str | None, vues: int = 0) -> None:
        """Une personne connectée vient de faire quelque chose. En mémoire seulement : rien à attendre."""
        if not self.enregistre or not qui:
            return
        ici, maintenant = appareil(agent), self.horloge()
        with self.verrou:
            v = self.visites.get(self.courantes.get(qui.casefold(), ""))
            if not v or maintenant - v["fin"] > PAUSE:
                self._ranger({"id": secrets.token_hex(8), "qui": qui, "nom": nom or qui, "debut": maintenant, "fin": maintenant,
                              "vues": vues, "appareils": [ici]}, ecrite=False)
                self.reveil.set()
                return
            neuf = ici not in v["appareils"] and len(v["appareils"]) < 3
            if neuf:
                v["appareils"] = [*v["appareils"], ici]
            if neuf or vues or maintenant - v["fin"] >= 1:
                v.update(fin=max(v["fin"], maintenant), vues=v["vues"] + vues, sale=True)

    # --- le disque

    def vider(self, tout: bool = False) -> None:
        """Écrit les visites neuves, celles qui ont changé depuis une minute, et celles qui viennent de finir."""
        if not (self.enregistre and self.chemin):
            return
        with self.ecriture:
            maintenant = self.horloge()
            with self.verrou:
                dues = [v for v in self.visites.values() if v["sale"] and (tout or v["ecrite"] is None
                        or maintenant - v["ecrite"] >= CADENCE or maintenant - v["fin"] > PAUSE)]
                lignes = [json.dumps({"id": v["id"], "qui": v["qui"], "nom": v["nom"], "debut": _iso(v["debut"]), "fin": _iso(v["fin"]),
                                      "vues": v["vues"], "appareils": v["appareils"]}, ensure_ascii=False, separators=(",", ":")) for v in dues]
                avant = [v["ecrite"] for v in dues]
                for v in dues:
                    v.update(sale=False, ecrite=maintenant)
            if not dues:
                return
            bloc = (("\n" if self.coupee else "") + "\n".join(lignes) + "\n").encode("utf-8", "replace")
            try:
                modifs.ajouter_ligne(self.chemin, bloc)
                if os.stat(self.chemin).st_mode & 0o077:
                    os.chmod(self.chemin, 0o600)
                self.coupee = False
            except OSError:  # disque plein ou refusé : on le redira plus tard, les pages n'en savent rien
                sys.stderr.write("[erreur] visites non écrites\n")
                with self.verrou:
                    for v, t in zip(dues, avant):
                        v.update(sale=True, ecrite=t)

    def lancer(self) -> None:
        if not self.enregistre:
            return

        def veiller():
            while not self.arret.is_set():
                self.reveil.wait(10)
                self.reveil.clear()
                try:
                    self.vider()
                except Exception as e:  # le fil ne doit pas mourir
                    sys.stderr.write(f"[erreur] visites {type(e).__name__}\n")

        self.fil = threading.Thread(target=veiller, daemon=True)
        self.fil.start()

    def fermer(self) -> None:
        self.arret.set()
        self.reveil.set()
        if self.fil:
            self.fil.join(5)
        self.vider(tout=True)

    # --- ce qu'on relit

    def lire(self, avant: int | None = None, nombre: int = 50, qui: str = "", graphe: bool = False) -> dict:
        """Les visites, de la plus récente à la plus ancienne, et ce qu'on sait de chacun."""
        nombre, cle, mois = max(1, min(nombre, 200)), qui.casefold(), self.horloge() - MOIS
        with self.verrou:
            toutes = list(self.visites.values())
            personnes = {k: {"qui": k, "nom": nom, "visites": n, "premiere": p, "derniere": d, "duree": s, "vues": x, "mois": [0, 0], "appareils": []}
                         for k, (n, p, d, nom, s, x) in self.anciennes.items()}
            for v in toutes:
                p = personnes.setdefault(v["qui"].casefold(), {"qui": v["qui"], "nom": v["nom"], "visites": 0, "premiere": v["debut"], "derniere": v["fin"], "duree": 0, "vues": 0, "mois": [0, 0], "appareils": []})
                p.update(qui=v["qui"], nom=v["nom"], visites=p["visites"] + 1, premiere=min(p["premiere"], v["debut"]), derniere=max(p["derniere"], v["fin"]),
                         duree=p["duree"] + v["fin"] - v["debut"], vues=p["vues"] + v["vues"], appareils=list(v["appareils"]))
                if v["debut"] >= mois:
                    p["mois"] = [p["mois"][0] + 1, p["mois"][1] + v["fin"] - v["debut"]]
            choisies = [v for v in reversed(toutes) if not cle or v["qui"].casefold() == cle]
            page = [v for v in choisies if not avant or v["n"] < avant]
            r = {"enregistre": self.enregistre, "total": len(choisies), "suite": len(page) > nombre,
                 "visites": [{"n": v["n"], "qui": v["qui"], "nom": v["nom"], "debut": _iso(v["debut"]), "fin": _iso(v["fin"]),
                              "vues": v["vues"], "appareils": list(v["appareils"])} for v in page[:nombre]]}
            if graphe:
                depuis = self.horloge() - GRAPHE - 86400
                r["debuts"] = [_iso(v["debut"]) for v in choisies if v["debut"] >= depuis]
        # duree et mois [visites, secondes sur 30 jours] : du premier au dernier signe de chaque visite
        r["personnes"] = [{**p, "duree": round(p["duree"]), "mois": [p["mois"][0], round(p["mois"][1])], "premiere": _iso(p["premiere"]), "derniere": _iso(p["derniere"])}
                          for p in sorted(personnes.values(), key=lambda p: -p["derniere"])]
        return r
