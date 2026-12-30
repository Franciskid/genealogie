#!/usr/bin/env python3
"""Service des comptes : le seul à connaître le secret de Keycloak, joignable par l'application seule.

Il ne sait faire que cela : lister ceux qui ont le droit de voir le site, créer un compte dans le
groupe des invités, y donner un mot de passe provisoire. Il n'a aucune fonction qui donne un rôle,
et aucune qui supprime ou désactive un compte : fermer le site à quelqu'un se fait dans le site
(voir modifs.py). Le compte de service Keycloak n'a lui-même de droits (« fine-grained admin
permissions ») que sur le groupe des invités, et celui de lire les autres comptes sans y toucher : la
liste se refait dans Keycloak à chaque demande, un droit donné ou enlevé là-bas s'y voit aussitôt.

Environnement : KEYCLOAK_URL, KEYCLOAK_REALM, COMPTES_CLIENT_ID, COMPTES_CLIENT_SECRET,
COMPTES_GROUPE (chemin, comme /genealogie-invites), COMPTES_ROLE (le rôle qui ouvre le site,
genealogie-user), COMPTES_JETON (partagé avec l'application),
COMPTES_ECOUTE (127.0.0.1), COMPTES_PORT (4190).
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import quote, urlencode
import hmac
import json
import os
import re
import secrets
import sys
import threading
import time
import traceback
import unicodedata
import urllib.error
import urllib.request


class Refus(Exception):
    def __init__(self, code: int, erreur: str):
        super().__init__(erreur)
        self.code, self.erreur = code, erreur


def mot_de_passe() -> str:
    """Facile à taper, difficile à deviner, et changé à la première connexion : « Bamo-tiku-reva-482 »."""
    syllabe = lambda: secrets.choice("bdfgjklmnprstv") + secrets.choice("aeiou")
    return f"{syllabe()}{syllabe()}-{syllabe()}{syllabe()}-{syllabe()}{syllabe()}-{secrets.randbelow(900) + 100}".capitalize()


def identifiant_propose(prenom: str, nom: str) -> str:
    def mot(s):
        s = unicodedata.normalize("NFD", s.lower().replace("œ", "oe").replace("æ", "ae"))
        return re.sub(r"[^a-z0-9]+", "-", "".join(c for c in s if not unicodedata.combining(c))).strip("-")
    r = ".".join(x for x in (mot(prenom), mot(nom)) if x)[:50].strip(".-")
    return r if len(r) >= 3 else f"invite.{r or secrets.token_hex(3)}"


class Keycloak:
    def __init__(self, url: str, royaume: str, client: str, secret: str, groupe: str, role: str = "genealogie-user"):
        self.url, self.royaume, self.client, self.secret = url.rstrip("/"), royaume, client, secret
        self.groupe = "/" + groupe.strip("/")
        self.admin = f"{self.url}/admin/realms/{quote(royaume, safe='')}"
        self.role = role
        self._jeton, self._fin, self._groupe_id = None, 0.0, None
        self.verrou = threading.Lock()
        self.ouvreur = urllib.request.build_opener(urllib.request.ProxyHandler({}))

    def jeton(self) -> str:
        with self.verrou:
            if self._jeton and time.monotonic() < self._fin:
                return self._jeton
            corps = urlencode({"grant_type": "client_credentials", "client_id": self.client, "client_secret": self.secret}).encode()
            demande = urllib.request.Request(f"{self.url}/realms/{quote(self.royaume, safe='')}/protocol/openid-connect/token", data=corps,
                                             headers={"Content-Type": "application/x-www-form-urlencoded"})
            try:
                with self.ouvreur.open(demande, timeout=15) as r:
                    d = json.load(r)
                self._jeton, self._fin = d["access_token"], time.monotonic() + max(int(d.get("expires_in", 60)) - 20, 0)
            except (OSError, ValueError, KeyError):
                raise Refus(503, "Keycloak ne répond pas au service des comptes.")
            return self._jeton

    def appel(self, methode: str, chemin: str, corps=None, encore=True):
        """(réponse décodée, en-têtes). Les refus de Keycloak deviennent des phrases."""
        if methode not in ("GET", "POST", "PUT"):  # rien ici ne supprime un compte, jamais
            raise ValueError("méthode interdite")
        demande = urllib.request.Request(self.admin + chemin, method=methode,
                                         data=None if corps is None else json.dumps(corps).encode(),
                                         headers={"Authorization": f"Bearer {self.jeton()}", "Content-Type": "application/json"})
        try:
            with self.ouvreur.open(demande, timeout=20) as r:
                lu = r.read()
                return (json.loads(lu) if lu else None), r.headers
        except urllib.error.HTTPError as e:
            if e.code == 401 and encore:
                self._jeton = None
                return self.appel(methode, chemin, corps, encore=False)
            try:
                d = json.load(e)
                dit = str(d.get("errorMessage") or d.get("error") or "")
            except (ValueError, AttributeError):
                dit = ""
            if e.code == 409:
                if "email" in dit and "username" not in dit:
                    raise Refus(409, "Un compte existe déjà avec cette adresse e-mail.")
                if "username" in dit and "email" not in dit:
                    raise Refus(409, "Un compte existe déjà avec cet identifiant.")
                raise Refus(409, "Un compte existe déjà avec cet identifiant ou cette adresse e-mail.")
            if e.code == 404:
                raise Refus(404, "Compte introuvable.")
            if e.code == 400:
                raise Refus(400, "Keycloak refuse ces informations. Vérifiez le nom et l’adresse e-mail.")
            raise Refus(503 if e.code >= 500 else 403, "Keycloak refuse cette action au service des comptes.")
        except (OSError, ValueError):
            raise Refus(503, "Keycloak ne répond pas au service des comptes.")

    def groupe_id(self) -> str:
        if not self._groupe_id:
            try:
                d, _ = self.appel("GET", "/group-by-path/" + quote(self.groupe.strip("/")))
            except Refus as r:
                raise Refus(503, "Le groupe des invités est introuvable dans Keycloak.") if r.code == 404 else r
            self._groupe_id = d["id"]
        return self._groupe_id

    @staticmethod
    def fiche(u: dict) -> dict:
        cree, nom, email = u.get("createdTimestamp"), u.get("lastName") or "", u.get("email") or ""
        return {"id": u["id"], "identifiant": u.get("username"), "prenom": u.get("firstName") or "", "nom": "" if nom == "-" else nom,  # « - » : Keycloak exige un nom
                "email": "" if email.endswith("@exemple.invalid") else email, "actif": bool(u.get("enabled")),  # adresse de remplissage, quand on n'en a pas donné
                "cree": datetime.fromtimestamp(cree / 1000).astimezone().isoformat(timespec="seconds") if cree else None}

    def _tous(self, chemin: str) -> list:
        r, debut = [], 0
        while True:
            lot, _ = self.appel("GET", f"{chemin}first={debut}&max=100&briefRepresentation=false")
            r += lot
            if len(lot) < 100:
                return r
            debut += 100

    def _a_le_role(self, u: dict) -> bool:
        """Donné à la personne elle-même, par un groupe ou par un autre rôle : tout ce qui ouvre le site."""
        try:
            roles, _ = self.appel("GET", f"/users/{u['id']}/role-mappings/realm/composite")
        except Refus as r:
            if r.code == 404:  # supprimé entre-temps
                return False
            raise
        return any(x.get("name") == self.role for x in roles)

    def membres(self) -> tuple[list, bool]:
        """(ceux qui ont le droit de voir le site, la liste est-elle entière). « gere » : invité, on peut lui refaire un mot de passe."""
        r, entiere = {u["id"]: {**self.fiche(u), "gere": True} for u in self._tous(f"/groups/{self.groupe_id()}/members?")}, True
        try:
            autres = [u for u in self._tous("/users?") if u["id"] not in r]
            with ThreadPoolExecutor(8) as fils:
                r.update((u["id"], {**self.fiche(u), "gere": False}) for u, oui in zip(autres, fils.map(self._a_le_role, autres)) if oui)
        except Refus as e:  # pas le droit de lire les autres comptes : les invités, et la page le dit
            if e.code != 403:
                raise
            entiere = False
        return sorted(r.values(), key=lambda u: (u["nom"] or u["prenom"] or u["identifiant"] or "").casefold()), entiere

    def membre(self, i: str) -> dict:
        """Relit le compte et vérifie qu'il est bien du groupe, avant tout geste sur lui."""
        u, _ = self.appel("GET", f"/users/{i}")
        groupes, _ = self.appel("GET", f"/users/{i}/groups?max=500")
        if not any(g.get("path") == self.groupe for g in groupes):
            raise Refus(404, "Ce compte ne fait pas partie des invités.")
        return u

    def creer(self, d: dict) -> dict:
        if set(d) - {"prenom", "nom", "email", "identifiant"} or not all(isinstance(v, str) or v is None for v in d.values()):
            raise Refus(400, "Seuls le prénom, le nom, l’adresse e-mail et l’identifiant sont acceptés.")
        prenom, nom, email, voulu = (" ".join((d.get(k) or "").split()) for k in ("prenom", "nom", "email", "identifiant"))
        email, voulu = email.lower(), voulu.lower()
        if not prenom or not nom or len(prenom) > 100 or len(nom) > 100:
            raise Refus(400, "Il faut un prénom et un nom.")
        if len(email) > 254 or not re.fullmatch(r"[^@\s,;<>\"]+@[^@\s,;<>\"]+\.[^@\s,;<>\"]+", email):
            raise Refus(400, "Cette adresse e-mail n’est pas valable.")
        if voulu and not re.fullmatch(r"[a-z0-9][a-z0-9._-]{2,59}", voulu):
            raise Refus(400, "Identifiant : 3 à 60 lettres sans accent, chiffres, points ou tirets.")
        self.groupe_id()  # sans le groupe, on ne crée rien
        passe = mot_de_passe()
        racine = voulu or identifiant_propose(prenom, nom)
        for essai in range(1, 10):
            identifiant = racine if essai == 1 else f"{racine}{essai}"
            try:
                _, entetes = self.appel("POST", "/users", {
                    "username": identifiant, "email": email, "firstName": prenom, "lastName": nom,
                    "enabled": True, "emailVerified": True, "groups": [self.groupe], "requiredActions": ["UPDATE_PASSWORD"],
                    "credentials": [{"type": "password", "value": passe, "temporary": True}]})
                break
            except Refus as r:  # un identifiant proposé par nous et déjà pris : le suivant
                if r.code != 409 or voulu or "identifiant." not in r.erreur or essai == 9:
                    raise
        i = entetes.get("Location", "").rstrip("/").rsplit("/", 1)[-1]
        try:
            compte = self.fiche(self.membre(i))
        except Refus:  # créé quand même : on rend le mot de passe
            compte = {"id": i, "identifiant": identifiant, "prenom": prenom, "nom": nom, "email": email, "actif": True, "cree": None}
        return {"compte": compte, "identifiant": compte["identifiant"], "motDePasse": passe}

    def nouveau_mot_de_passe(self, i: str) -> dict:
        identifiant, passe = self.membre(i).get("username"), mot_de_passe()
        self.appel("PUT", f"/users/{i}/reset-password", {"type": "password", "value": passe, "temporary": True})
        return {"identifiant": identifiant, "motDePasse": passe}


class Demande(BaseHTTPRequestHandler):
    timeout = 30

    def _repondre(self, code: int, d: dict) -> None:
        corps = json.dumps(d, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(corps)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(corps)

    def _traiter(self) -> None:
        try:
            if self.command == "GET" and self.path == "/sante":
                self._repondre(200, {"ok": True})
                return
            recu = (self.headers.get("Authorization") or "").encode("latin-1")
            if not hmac.compare_digest(recu, f"Bearer {self.server.jeton}".encode()):
                self._repondre(401, {"erreur": "Jeton refusé."})
                return
            kc = self.server.keycloak
            action = re.fullmatch(r"/comptes/([A-Za-z0-9-]{1,64})/mot-de-passe", self.path)
            if self.command == "GET" and self.path == "/comptes":
                comptes, entiere = kc.membres()
                self._repondre(200, {"comptes": comptes, "entiere": entiere})
                return
            if self.command != "POST" or not (self.path == "/comptes" or action):
                self._repondre(404, {"erreur": "Adresse inconnue."})
                return
            n = self.headers.get("Content-Length", "")
            if not n.isdigit() or int(n) > 4096 or self.headers.get_content_type() != "application/json":
                raise Refus(400, "Demande mal formée.")
            try:
                d = json.loads(self.rfile.read(int(n)).decode("utf-8"))
            except (ValueError, RecursionError):
                d = None
            if not isinstance(d, dict):
                raise Refus(400, "Demande illisible.")
            if action:
                if d:
                    raise Refus(400, "Cette action ne prend aucune autre information.")
                self._repondre(200, kc.nouveau_mot_de_passe(action[1]))
            else:
                self._repondre(201, kc.creer(d))
        except Refus as r:
            self._repondre(r.code, {"erreur": r.erreur})
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            self.close_connection = True
        except Exception as e:  # rien de personnel, ni mot de passe, dans le journal
            ou = traceback.extract_tb(e.__traceback__)[-1]
            sys.stderr.write(f"[erreur] {type(e).__name__} {ou.lineno}\n")
            self._repondre(500, {"erreur": "Le service des comptes n’a pas pu faire cela."})

    do_GET = do_POST = _traiter

    def log_message(self, fmt: str, *args) -> None:
        sys.stderr.write(f"[comptes] {self.command}\n")


def main() -> None:
    noms = ("KEYCLOAK_URL", "KEYCLOAK_REALM", "COMPTES_CLIENT_ID", "COMPTES_CLIENT_SECRET", "COMPTES_GROUPE", "COMPTES_JETON")
    manquants = [n for n in noms if not os.environ.get(n)]
    if manquants:
        sys.exit(f"Variables manquantes : {', '.join(manquants)}")
    url, royaume, client, secret, groupe, jeton = (os.environ[n] for n in noms)
    if len(jeton) < 24:
        sys.exit("COMPTES_JETON est trop court (24 caractères au moins).")
    serveur = ThreadingHTTPServer((os.environ.get("COMPTES_ECOUTE", "127.0.0.1"), int(os.environ.get("COMPTES_PORT", "4190"))), Demande)
    serveur.keycloak, serveur.jeton = Keycloak(url, royaume, client, secret, groupe, os.environ.get("COMPTES_ROLE") or "genealogie-user"), jeton
    print(f"Service des comptes, port {serveur.server_port}", flush=True)
    try:
        serveur.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        serveur.server_close()


if __name__ == "__main__":
    main()
