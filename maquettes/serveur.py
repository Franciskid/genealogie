#!/usr/bin/env python3
"""Serveur HTTP pour l'application Généalogie.

Sert uniquement :
  - les fichiers statiques de maquettes/ (à la racine / et sous /maquettes/)
  - donnees/famille.json (ou exemple/famille.json par défaut) à /donnees/famille.json
  - donnees/noms.json, armes.json, terres.json, personnalites.json, vies.json, carte.json
  - les copies de preuves, portraits, armoiries et photos nommées par le journal
  - les fonds de carte, sous /cartes/ (dossier GENEALOGIE_CARTES), par morceaux
  - l'API d'administration, d'import/export GEDCOM & JSON, de propositions et de comptes sous /api/

Modes d'authentification (variable GENEALOGIE_AUTH) :
  - none     : défaut en local (127.0.0.1), sans connexion ; l'utilisateur local administre l'arbre
  - local    : page de connexion intégrée (/login), mots de passe hachés scrypt, sessions signées
  - keycloak : derrière oauth2-proxy (en-têtes X-Forwarded-*), avec comptes.py en option

Usage : python3 maquettes/serveur.py [port]

Variables utiles :
  - GENEALOGIE_AUTH           : none | local | keycloak
  - GENEALOGIE_ADMIN_USER     : identifiant admin initial en mode local (défaut : admin)
  - GENEALOGIE_ADMIN_PASSWORD : mot de passe admin initial en mode local (active le mode local)
  - GENEALOGIE_SESSION_SECRET : clé secrète des sessions en mode local (générée sinon)
  - GENEALOGIE_HOTE           : nom de domaine public (ex. genealogie.exemple.fr)
  - GENEALOGIE_ECOUTE         : adresse d'écoute (défaut : 127.0.0.1 ; 0.0.0.0 en conteneur)
  - GENEALOGIE_MODIFS         : dossier du journal (défaut : donnees/modifs ; « lecture » ou « aucune »)
  - GENEALOGIE_CARTES         : dossier des fonds de carte PMTiles (optionnel)
  - COMPTES_URL / COMPTES_JETON : service des comptes Keycloak (optionnel)
"""

from __future__ import annotations

from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, unquote, urlsplit
import base64
import json
import mimetypes
import os
import re
import signal
import sys
import traceback
import urllib.error
import urllib.request

sys.path.append(str(Path(__file__).resolve().parent))  # « python -I » ne l'ajoute pas tout seul
import auth  # noqa: E402
import export  # noqa: E402
import gedcom  # noqa: E402
import modifs  # noqa: E402
import propositions  # noqa: E402
import visites  # noqa: E402

HOTE_EN_LIGNE = os.environ.get("GENEALOGIE_HOTE", "").lower()
ADMIN_USER_ENV = os.environ.get("GENEALOGIE_ADMIN_USER", "").strip()
ADMIN_PASS_ENV = os.environ.get("GENEALOGIE_ADMIN_PASSWORD", "")


def _detecter_auth() -> str:
    voulu = os.environ.get("GENEALOGIE_AUTH", "").strip().lower()
    if voulu in ("none", "local", "keycloak"):
        return voulu
    if ADMIN_PASS_ENV:
        return "local"
    if HOTE_EN_LIGNE:
        return "keycloak"
    return "none"


AUTH_MODE = _detecter_auth()
EN_LIGNE = bool(HOTE_EN_LIGNE) or AUTH_MODE in ("local", "keycloak")
HOST = os.environ.get("GENEALOGIE_ECOUTE", "127.0.0.1") if (HOTE_EN_LIGNE or os.environ.get("GENEALOGIE_ECOUTE")) else "127.0.0.1"
DEFAULT_PORT = 4180

MAQUETTES_DIR = Path(__file__).resolve().parent
ROOT_DIR = MAQUETTES_DIR.parent
EXEMPLE_DIR = (ROOT_DIR / "exemple").resolve()
DONNEES_DIR = Path(os.environ.get("GENEALOGIE_DONNEES") or ROOT_DIR / "donnees").resolve()
FAMILLE_JSON = (DONNEES_DIR / "famille.json").resolve()
SOURCES_DIR = (DONNEES_DIR / "sources").resolve()
PERSONNALITES_JSON = (DONNEES_DIR / "personnalites.json").resolve()
PORTRAITS_DIR = (DONNEES_DIR / "portraits").resolve()
NOMS_JSON = (DONNEES_DIR / "noms.json").resolve()
VIES_JSON = (DONNEES_DIR / "vies.json").resolve()
ARMES_JSON = (DONNEES_DIR / "armes.json").resolve()
TERRES_JSON = (DONNEES_DIR / "terres.json").resolve()
ARMES_DIR = (DONNEES_DIR / "armes").resolve()
MAISONS_DIR = (DONNEES_DIR / "maisons").resolve()
CARTES_DIR = Path(os.environ.get("GENEALOGIE_CARTES") or ROOT_DIR / "cartes").resolve()

# Les cinq fichiers sur lesquels le journal est rejoué
DOCUMENTS = {f"/donnees/{n}.json": n for n in modifs.Modifs.FICHIERS}
ROLE_ADMIN = "role:" + (os.environ.get("GENEALOGIE_ROLE_ADMIN") or "genealogie-admin")
ROLE_PROCHE = "role:" + (os.environ.get("GENEALOGIE_ROLE_USER") or "genealogie-user")
ENTETES_CONNEXION = ("X-Forwarded-Preferred-Username", "X-Forwarded-Email", "X-Forwarded-User", "X-Forwarded-Groups")
CSP = ("default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self'; "
       "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
IMAGES_ENVOYEES = ("image/jpeg", "image/png", "image/webp")
TYPES_CARTES = {".pmtiles": "application/octet-stream", ".pbf": "application/x-protobuf",
                ".json": "application/json; charset=utf-8", ".png": "image/png"}
MAXI_JSON, MAXI_PHOTO, MAXI_IMPORT = 1_000_000, 12 * 1024 * 1024, 22 * 1024 * 1024
MAXI_PROPOSITION = 200_000
PUBLIC_AUTH_LOCAL = frozenset({
    "/login", "/logout", "/login.js", "/icone.svg", "/icone-180.png", "/icone-192.png", "/icone-512.png",
    "/icone-pleine-512.png", "/manifest.webmanifest", "/robots.txt",
    "/api/login", "/api/setup", "/api/logout",
})


def _page_suspendu(lien_sortie: str) -> bytes:
    return f"""<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>Accès fermé</title>
<style>:root{{color-scheme:light dark}}body{{display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;box-sizing:border-box;background:#f7f7f8;color:#101214;font:16px/1.5 ui-sans-serif,system-ui,sans-serif;text-align:center}}
h1{{margin:0 0 8px;font-size:24px;letter-spacing:-.02em}}p{{margin:0 0 20px;color:#666c75;max-width:36ch}}a{{color:inherit;font-size:14px}}
@media(prefers-color-scheme:dark){{body{{background:#0f1012;color:#f3f4f5}}p{{color:#9ca2ab}}}}</style>
<main><h1>L’arbre vous est fermé pour l’instant</h1><p>Pour le retrouver, demandez à la personne qui s’occupe de l’arbre.</p><a href="{lien_sortie}">Se connecter avec un autre compte</a></main></html>""".encode("utf-8")


PAGE_SUSPENDU = _page_suspendu("/oauth2/sign_out")
PAGE_SUSPENDU_LOCAL = _page_suspendu("/logout")

COMPTES_URL = os.environ.get("COMPTES_URL", "").rstrip("/")
COMPTES_JETON = os.environ.get("COMPTES_JETON", "")
KEYCLOAK_ADMIN_URL = os.environ.get("KEYCLOAK_ADMIN_URL", "").strip()
SANS_MANDATAIRE = urllib.request.build_opener(urllib.request.ProxyHandler({}))
CARTE_JSON = (DONNEES_DIR / "carte.json").resolve()

MIME_OVERRIDES = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".woff2": "font/woff2",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",  # MapLibre
    ".pbf": "application/x-protobuf",  # les lettres de la carte
}
PREUVES_MIME = {".jpg": "image/jpeg", ".png": "image/png", ".pdf": "application/pdf", ".html": "text/html; charset=utf-8",
                ".json": "application/json; charset=utf-8", ".xml": "text/plain; charset=utf-8", ".csv": "text/plain; charset=utf-8", ".txt": "text/plain; charset=utf-8"}


def resolve_preuve(path: str, en_demo: bool = True) -> Path | None:
    """Une copie du catalogue, sa vignette, ou le catalogue lui-même. Rien d'autre."""
    nom = path[len("/donnees/sources/"):]
    if nom == "catalogue.json":
        if (SOURCES_DIR / nom).is_file():
            return SOURCES_DIR / nom
        if en_demo and not FAMILLE_JSON.is_file() and (EXEMPLE_DIR / "sources" / nom).is_file():
            return EXEMPLE_DIR / "sources" / nom
        return None
    vignette = nom.startswith("vignettes/")
    base = nom[len("vignettes/"):] if vignette else nom
    if "/" in base or "\\" in base or base.startswith("."):
        return None
    try:
        connus = {e["fichier"] for e in json.loads((SOURCES_DIR / "catalogue.json").read_text("utf-8")) if e.get("fichier")}
    except (OSError, ValueError):
        return None
    if (base[:-4] if vignette else base) not in connus:
        return None
    cible = SOURCES_DIR / nom
    return cible if cible.is_file() and cible.suffix.lower() in PREUVES_MIME else None


def resolve_portrait(path: str, en_demo: bool = True) -> Path | None:
    """Le portrait d'une personnalité, en grand ou en petit. Seulement ceux que personnalites.json annonce."""
    nom = path[len("/donnees/portraits/"):]
    base = nom.removeprefix("petit/")
    if not base.endswith(".jpg") or "/" in base or "\\" in base or base.startswith("."):
        return None
    for json_p, dossier in (
        (PERSONNALITES_JSON, PORTRAITS_DIR),
        *([(EXEMPLE_DIR / "personnalites.json", EXEMPLE_DIR / "portraits")] if en_demo and not FAMILLE_JSON.is_file() else []),
    ):
        try:
            connus = {e["id"] for e in json.loads(json_p.read_text("utf-8"))["personnes"] if e.get("portrait")}
        except (OSError, ValueError, KeyError):
            continue
        cible = dossier / nom
        if base[:-4] in connus and cible.is_file():
            return cible
    return None


def resolve_armes(path: str, en_demo: bool = True) -> Path | None:
    """Un blason ou un portrait de famille. Seulement ceux que armes.json annonce."""
    nom = path[len("/donnees/armes/"):]
    if "/" in nom or "\\" in nom or nom.startswith(".") or Path(nom).suffix not in (".png", ".jpg"):
        return None
    for json_p, dossier in (
        (ARMES_JSON, ARMES_DIR),
        *([(EXEMPLE_DIR / "armes.json", EXEMPLE_DIR / "armes")] if en_demo and not FAMILLE_JSON.is_file() else []),
    ):
        try:
            lu = json.loads(json_p.read_text("utf-8"))
            connus = {e["fichier"] for e in [*lu.get("armes", []), *lu.get("portraits", [])]}
        except (OSError, ValueError, KeyError):
            continue
        cible = dossier / nom
        if nom in connus and cible.is_file():
            return cible
    return None


def resolve_maison(path: str, en_demo: bool = True) -> Path | None:
    """Une photo d'une maison de famille, en grand ou en petit. Seulement celles que vies.json annonce."""
    nom = path[len("/donnees/maisons/"):]
    base = nom.removeprefix("petit/")
    if not re.fullmatch(r"[a-z0-9-]+\.jpg", base):
        return None
    for json_p, dossier in (
        (VIES_JSON, MAISONS_DIR),
        *([(EXEMPLE_DIR / "vies.json", EXEMPLE_DIR / "maisons")] if en_demo and not FAMILLE_JSON.is_file() else []),
    ):
        try:
            lu = json.loads(json_p.read_text("utf-8"))
            connus = {p["fichier"] for m in lu.get("maisons", []) for p in m.get("photos", []) if isinstance(p, dict) and p.get("fichier")}
        except (OSError, ValueError, KeyError, TypeError):
            continue
        cible = dossier / nom
        if base in connus and cible.is_file():
            return cible
    return None


def resolve_carte(path: str) -> Path | None:
    """Un fichier de carte, ses polices ou ses images, et rien hors du dossier des cartes."""
    morceaux = path[len("/cartes/"):].split("/")
    if len(morceaux) > 4 or not all(re.fullmatch(r"[A-Za-z0-9_,@-][A-Za-z0-9 _.,@-]*", m) for m in morceaux):
        return None
    cible = CARTES_DIR.joinpath(*morceaux).resolve()
    if CARTES_DIR not in cible.parents:
        return None
    return cible if cible.suffix in TYPES_CARTES and cible.is_file() else None


# Les adresses que l'application lit elle-même : /personne/…, /ancetres/… (voir adresse() dans app.js)
PAGES = {"personne", "nom", "noms", "familles", "vies", "ancetres", "arbre", "lien", "preuves", "carte", "admin"}


def resolve_target(raw_path: str, en_demo: bool = True) -> tuple[Path | None, bool]:
    """Retourne (chemin_fichier, est_donnee) ou (None, False) si refusé."""
    path = unquote(urlsplit(raw_path).path)
    if "\x00" in path:
        return None, False

    if path == "/donnees/famille.json":
        return (FAMILLE_JSON if FAMILLE_JSON.is_file() else None), True
    if path == "/donnees/personnalites.json":
        return (PERSONNALITES_JSON if PERSONNALITES_JSON.is_file() else None), True
    if path == "/donnees/noms.json":
        return (NOMS_JSON if NOMS_JSON.is_file() else None), True
    if path == "/donnees/vies.json":
        return (VIES_JSON if VIES_JSON.is_file() else None), True
    if path == "/donnees/armes.json":
        return (ARMES_JSON if ARMES_JSON.is_file() else None), True
    if path == "/donnees/terres.json":
        if TERRES_JSON.is_file():
            return TERRES_JSON, True
        return (EXEMPLE_DIR / "terres.json" if en_demo and not FAMILLE_JSON.is_file() and (EXEMPLE_DIR / "terres.json").is_file() else None), True
    if path == "/donnees/carte.json":
        if CARTE_JSON.is_file():
            return CARTE_JSON, True
        return (EXEMPLE_DIR / "carte.json" if en_demo and not FAMILLE_JSON.is_file() and (EXEMPLE_DIR / "carte.json").is_file() else None), True
    if path.startswith("/donnees/portraits/"):
        return resolve_portrait(path, en_demo), False
    if path.startswith("/donnees/armes/"):
        return resolve_armes(path, en_demo), False
    if path.startswith("/donnees/maisons/"):
        return resolve_maison(path, en_demo), False

    # /carte et /carte/… sont des pages ; /carte/style.js et les lettres sont les fichiers de maquettes/carte/
    fichier_de_carte = path.startswith("/carte/") and (Path(path).suffix in (".js", ".pbf") or path == "/carte/regions.json")
    if path in ("/", "/maquettes", "/maquettes/") or (path.split("/")[1] in PAGES and not fichier_de_carte):
        rel = "index.html"
    elif path.startswith("/maquettes/"):
        rel = path[len("/maquettes/"):]
    else:
        rel = path.lstrip("/")

    if not rel or rel.endswith("/"):
        rel = rel + "index.html"

    candidate = (MAQUETTES_DIR / rel).resolve()
    try:
        candidate.relative_to(MAQUETTES_DIR)
    except ValueError:
        return None, False

    if candidate.suffix not in MIME_OVERRIDES or not candidate.is_file():
        return None, False

    return candidate, False


def utf8(v) -> str:
    """http.client lit les en-têtes en latin-1 alors qu'ils arrivent en UTF-8."""
    try:
        return str(v).encode("latin-1").decode("utf-8")
    except UnicodeError:
        return str(v)


class LocalGenealogieHandler(BaseHTTPRequestHandler):
    timeout = 60

    def _hote_valide(self) -> bool:
        hote = (self.headers.get("Host") or "").lower()
        if HOTE_EN_LIGNE:
            return hote == HOTE_EN_LIGNE
        port = self.server.server_port
        if HOST == "0.0.0.0":
            return bool(hote) and not re.search(r"[\s\x00-\x1f/\\]", hote)
        return hote in {f"{HOST}:{port}", f"localhost:{port}", f"127.0.0.1:{port}"}

    def _cookie_securise(self) -> bool:
        return bool(HOTE_EN_LIGNE) or (self.headers.get("X-Forwarded-Proto", "").lower() == "https")

    def _rediriger(self, vers: str, plus: dict | None = None) -> None:
        self._entetes(302, "text/plain; charset=utf-8", 0, "no-store", plus={"Location": vers, **(plus or {})})

    def _session_locale(self) -> dict | None:
        if AUTH_MODE != "local" or not self.server.auth_locale:
            return None
        if not hasattr(self, "_cache_session"):
            self._cache_session = self.server.auth_locale.lire_session(self.headers.get("Cookie"))
        return self._cache_session

    def _garde_locale(self, chemin: str, methode: str, head_only: bool = False) -> bool:
        """En mode auth=local, vérifie la session avant de servir l'application ou les données."""
        if AUTH_MODE != "local":
            return False
        u = self._session_locale()
        if chemin == "/logout":
            self._rediriger("/login", plus={"Set-Cookie": auth.cookie_header("", self._cookie_securise(), max_age=0)})
            return True
        if chemin == "/login":
            if u and not u.get("doit_changer"):
                self._rediriger("/")
                return True
            q = parse_qs(urlsplit(self.path).query)
            suivant = q.get("next", ["/"])[0]
            changer = bool(u and u.get("doit_changer"))
            setup = not self.server.auth_locale.a_un_admin()
            body = auth.page_login(setup=setup, changer=changer, suivant=suivant)
            self._entetes(200, "text/html; charset=utf-8", len(body), "private, no-store, no-transform")
            if not head_only:
                self.wfile.write(body)
            return True
        if chemin in PUBLIC_AUTH_LOCAL:
            return False
        if not u:
            if chemin.startswith(("/api/", "/donnees/", "/cartes/")):
                self._json(401, {"erreur": "Connexion requise.", "login": "/login"})
            else:
                suivant = quote(self.path if self.path.startswith("/") else "/", safe="/?=&")
                self._rediriger(f"/login?next={suivant}")
            return True
        if u.get("doit_changer") and chemin != "/api/mot-de-passe":
            if chemin.startswith(("/api/", "/donnees/", "/cartes/")):
                self._json(403, {"erreur": "Vous devez d’abord choisir un nouveau mot de passe.", "changer": "/login?changer=1"})
            else:
                self._rediriger("/login?changer=1")
            return True
        return False

    def _serve(self, head_only: bool = False) -> None:
        chemin = unquote(urlsplit(self.path).path)
        if chemin == "/api/sante" and self.client_address[0] in ("127.0.0.1", "::1"):
            body = b'{"ok":true}'
            self._entetes(200, "application/json; charset=utf-8", len(body), "no-store")
            if not head_only:
                self.wfile.write(body)
            return
        if not self._hote_valide():
            self.send_error(403, "Hôte inconnu")
            return
        if self._garde_locale(chemin, "HEAD" if head_only else "GET", head_only):
            return
        if self._suspendu(head_only):
            return
        if chemin not in ("/robots.txt", "/login", "/logout"):
            self._noter()
        if chemin.startswith("/api/"):
            self._api("HEAD" if head_only else "GET")
            return
        if chemin == "/robots.txt":
            self._robots(head_only)
            return
        if chemin.startswith("/cartes/"):
            self._carte(chemin, head_only)
            return
        if chemin in DOCUMENTS:
            qui = self._proche()
            siens = qui and self.server.propositions.document(DOCUMENTS[chemin], qui)  # avec ses propositions, pour son auteur seul
            body, version = siens or self.server.modifs.document(DOCUMENTS[chemin])
            if body is None:
                self.send_error(404, "Not Found")
                return
            self._envoyer(body, "application/json; charset=utf-8", head_only, donnee=True,
                          plus={"X-Genealogie-Version": str(version)})
            return
        nom = chemin.rsplit("/", 1)[-1]
        if chemin == f"/donnees/documents/{nom}":
            cible = self.server.propositions.chemin_document(nom, self._proche(), self._qui()[2])
            try:
                if not cible or cible.is_symlink() or not cible.is_file():
                    self.send_error(404, "Not Found")
                    return
                body = cible.read_bytes()
            except OSError:
                self.send_error(404, "Not Found")
                return
            self._entetes(200, PREUVES_MIME[cible.suffix], len(body), "private, no-store, no-transform",
                          "default-src 'none'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'",
                          {"Content-Disposition": f'inline; filename="{nom}"'})
            if not head_only:
                self.wfile.write(body)
            return
        if chemin.startswith("/donnees/photos/") or (chemin == f"/donnees/armes/{nom}" and modifs.PHOTO_RE.fullmatch(nom)):
            self._photo(chemin, nom, head_only)
            return
        preuve = chemin.startswith("/donnees/sources/")
        en_demo = self.server.modifs.en_demo()
        target, is_data = (resolve_preuve(chemin, en_demo), True) if preuve else resolve_target(self.path, en_demo)
        if target is None:
            self.send_error(404, "Not Found")
            return

        try:
            body = target.read_bytes()
        except OSError:
            self.send_error(500, "Read Error")
            return

        ctype = (PREUVES_MIME.get(target.suffix.lower()) if preuve else None) or MIME_OVERRIDES.get(target.suffix.lower()) or mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        csp = CSP
        if preuve and target.suffix.lower() == ".html":  # page copiée : ni script, ni requête vers l'extérieur
            csp = "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:; frame-ancestors 'self'"
        elif preuve:
            csp = "default-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'"
        self._envoyer(body, ctype, head_only, donnee=is_data, csp=csp, vendor=target.parent.name == "vendor")

    def _suspendu(self, head_only: bool = False) -> bool:
        """Un compte bloqué est refusé tout de suite, partout, sans attendre la fin de sa session."""
        if AUTH_MODE == "none":
            return False
        coupes = self.server.modifs.coupes()
        if not coupes:
            return False
        if AUTH_MODE == "local":
            u = self._session_locale()
            if not u or u["identifiant"].casefold() not in coupes:
                return False
            page = PAGE_SUSPENDU_LOCAL
        else:
            if not any(utf8(v).casefold() in coupes for v in self.headers.get_all("X-Forwarded-Preferred-Username") or []):
                return False
            page = PAGE_SUSPENDU
        self._entetes(403, "text/html; charset=utf-8", len(page), "private, no-store, no-transform")
        if not head_only:
            self.wfile.write(page)
        return True

    def _noter(self, vues: int = 0) -> None:
        """Une visite, si la connexion dit clairement qui c'est. Ne fait jamais échouer la demande."""
        try:
            journal = self.server.visites
            if not journal.enregistre:
                return
            if AUTH_MODE == "keycloak" and any(len(self.headers.get_all(h) or []) > 1 for h in ENTETES_CONNEXION):
                return
            qui, nom, _ = self._qui()
            if not qui:
                return
            journal.noter(qui, nom or qui, self.headers.get("User-Agent"), vues)
        except Exception as e:
            sys.stderr.write(f"[erreur] visite {type(e).__name__}\n")

    def _entetes(self, code: int, ctype: str, longueur: int, cache: str, csp: str = CSP, plus: dict | None = None) -> None:
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(longueur))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Security-Policy", csp)
        self.send_header("X-Robots-Tag", "noindex, nofollow, noarchive")
        self.send_header("Cache-Control", cache)
        for k, v in (plus or {}).items():
            self.send_header(k, v)
        self.end_headers()

    def _envoyer(self, body: bytes, ctype: str, head_only: bool, donnee: bool = False, csp: str = CSP,
                 vendor: bool = False, plus: dict | None = None) -> None:
        if HOTE_EN_LIGNE:  # jamais de copie dans un cache partagé, ni de page modifiée en route
            garde = "max-age=900" if ctype.startswith("image/") else "max-age=86400" if vendor else "no-store"
            cache = f"private, {garde}, no-transform"
        else:
            cache = "no-store" if donnee else "no-cache"
        self._entetes(200, ctype, len(body), cache, csp, plus)
        if not head_only:
            self.wfile.write(body)

    # --- photos et fonds de carte

    def _photo(self, chemin: str, nom: str, head_only: bool) -> None:
        petit = chemin == f"/donnees/photos/petit/{nom}"
        cible = None
        if petit or chemin in (f"/donnees/photos/{nom}", f"/donnees/armes/{nom}"):
            admin, qui = self._qui()[2], self._proche()
            attendues = self.server.propositions.images(None if admin else qui) if admin or qui else frozenset()
            cible = self.server.modifs.photo_chemin(nom, petit, admin, attendues)
        try:
            body = cible.read_bytes() if cible else None
        except OSError:
            body = None
        genre = body and modifs.genre_image(body[:16])
        if not genre:
            self.send_error(404, "Not Found")
            return
        self._envoyer(body, genre[1], head_only)

    def _carte(self, chemin: str, head_only: bool) -> None:
        cible = resolve_carte(chemin)
        try:
            f = cible.open("rb") if cible else None
        except OSError:
            f = None
        if not f:
            self.send_error(404, "Not Found")
            return
        with f:
            s = os.fstat(f.fileno())
            taille, marque = s.st_size, f'"{s.st_size:x}-{s.st_mtime_ns:x}"'
            debut, fin, code = 0, taille - 1, 200
            g = re.fullmatch(r"bytes=(\d{0,18})-(\d{0,18})", self.headers.get("Range", "").strip())
            if g and (g[1] or g[2]) and self.headers.get("If-Range", marque) == marque and not (g[1] and g[2] and int(g[2]) < int(g[1])):
                if g[1]:
                    debut, fin = int(g[1]), min(int(g[2]) if g[2] else fin, fin)
                else:  # les n derniers octets
                    debut = max(taille - int(g[2]), 0) if int(g[2]) else taille
                code = 206
            garde = "no-cache" if cible.suffix == ".json" else "max-age=604800"  # la liste des fonds change quand on les refait
            cache = f"private, {garde}" + (", no-transform" if HOTE_EN_LIGNE else "")
            plus = {"Accept-Ranges": "bytes", "ETag": marque}
            if code == 206 and debut >= taille:
                self._entetes(416, "text/plain; charset=utf-8", 0, "no-store", plus={**plus, "Content-Range": f"bytes */{taille}"})
                return
            if code == 206:
                plus["Content-Range"] = f"bytes {debut}-{fin}/{taille}"
            reste = fin - debut + 1
            self._entetes(code, TYPES_CARTES[cible.suffix], reste, cache, plus=plus)
            if head_only:
                return
            f.seek(debut)
            try:  # par tranches : ces fichiers pèsent parfois des gigaoctets
                while reste > 0:
                    bloc = f.read(min(65536, reste))
                    if not bloc:
                        break
                    self.wfile.write(bloc)
                    reste -= len(bloc)
            except (BrokenPipeError, ConnectionResetError, TimeoutError):
                self.close_connection = True

    # --- l'API

    def _qui(self) -> tuple[str | None, str | None, bool]:
        """(utilisateur, nom à afficher, administre-t-il)."""
        if AUTH_MODE == "none":
            admin = self.server.modifs.ecriture and self.client_address[0] == "127.0.0.1"
            return "local", "local", admin
        if AUTH_MODE == "local":
            u = self._session_locale()
            if not u:
                return None, None, False
            nom_affiche = " ".join(x for x in (u.get("prenom"), u.get("nom")) if x) or u["identifiant"]
            return u["identifiant"], nom_affiche, u.get("role") == "admin"
        lus = {h: self.headers.get_all(h) or [] for h in ENTETES_CONNEXION}

        def un(h):  # présent une fois, sinon rien
            if len(lus[h]) != 1:
                return None
            return utf8(lus[h][0])

        utilisateur, groupes = un("X-Forwarded-Preferred-Username"), un("X-Forwarded-Groups")
        admin = bool(all(len(v) <= 1 for v in lus.values()) and utilisateur and groupes and ROLE_ADMIN in groupes.split(","))
        nom = (utilisateur or un("X-Forwarded-Email") or un("X-Forwarded-User") or "")[:200] or None
        return nom, nom, admin

    def _proche(self) -> str | None:
        """Le compte d'un proche qui peut proposer : connecté sans ambiguïté, qui n'administre pas, là où l'on écrit."""
        if not self.server.modifs.ecriture:
            return None
        if AUTH_MODE == "local":
            u = self._session_locale()
            return u["identifiant"][:200] if u and u.get("role") != "admin" else None
        if AUTH_MODE != "keycloak":
            return None
        lus = {h: self.headers.get_all(h) or [] for h in ENTETES_CONNEXION}
        if any(len(v) > 1 for v in lus.values()) or self._qui()[2]:
            return None
        utilisateur, groupes = (utf8(lus[h][0]) if lus[h] else "" for h in ("X-Forwarded-Preferred-Username", "X-Forwarded-Groups"))
        return utilisateur[:200] if utilisateur and ROLE_PROCHE in groupes.split(",") else None

    def _json(self, code: int, d: dict | bytes, plus: dict | None = None) -> None:
        body = d if isinstance(d, bytes) else modifs.dumps(d)
        cache = "private, no-store, no-transform" if EN_LIGNE else "no-store"
        self._entetes(code, "application/json; charset=utf-8", len(body), cache, plus=plus)
        if self.command != "HEAD":
            self.wfile.write(body)

    def _api(self, methode: str) -> None:
        self._lu = False
        try:
            self._router(methode)
        except modifs.Refus as r:
            self._json(r.code, {"erreur": r.erreur, **r.plus})
        except auth.RefusAuth as r:
            self._json(r.code, {"erreur": r.erreur})
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            self.close_connection = True
            return
        except Exception as e:  # ni chemin ni trace dans la réponse, aucune donnée dans le journal
            ou = traceback.extract_tb(e.__traceback__)[-1]
            sys.stderr.write(f"[erreur] {type(e).__name__} {Path(ou.filename).name}:{ou.lineno}\n")
            self._json(500, {"erreur": "Le serveur n’a pas pu faire cela."})
        if methode == "POST":
            self._vider()

    def _auth_api(self, methode: str, chemin: str) -> bool:
        if chemin not in ("/api/login", "/api/setup", "/api/logout", "/api/mot-de-passe"):
            return False
        if AUTH_MODE != "local" or not self.server.auth_locale:
            raise modifs.Refus(404, "Authentification locale non activée.")
        if methode != "POST":
            raise modifs.Refus(405, "Méthode refusée.")
        al = self.server.auth_locale
        if chemin == "/api/logout":
            self._controle(("application/json",))
            self._corps(200)
            self._json(200, {"ok": True}, plus={"Set-Cookie": auth.cookie_header("", self._cookie_securise(), max_age=0)})
            return True
        d, _ = self._demande(4096)
        if chemin == "/api/setup":
            u = al.initialiser_admin(d.get("identifiant", ""), d.get("mot_de_passe", ""), d.get("prenom", ""), d.get("nom", ""))
            _, jeton = al.connecter(u["identifiant"], d.get("mot_de_passe", ""), self.client_address[0])
            self._json(200, {"ok": True, "utilisateur": u["identifiant"]}, plus={"Set-Cookie": auth.cookie_header(jeton, self._cookie_securise())})
            return True
        if chemin == "/api/login":
            u, jeton = al.connecter(d.get("identifiant", ""), d.get("mot_de_passe", ""), self.client_address[0])
            self._json(200, {"ok": True, "utilisateur": u["identifiant"], "doit_changer": u.get("doit_changer", False)},
                       plus={"Set-Cookie": auth.cookie_header(jeton, self._cookie_securise())})
            return True
        u = self._session_locale()
        if not u:
            raise modifs.Refus(401, "Connexion requise.")
        jeton = al.changer_mot_de_passe(u["identifiant"], d.get("ancien", ""), d.get("nouveau", ""))
        self._json(200, {"ok": True}, plus={"Set-Cookie": auth.cookie_header(jeton, self._cookie_securise())})
        return True

    def _donnees_api(self, methode: str, chemin: str, demande: dict, utilisateur: str, nom: str) -> None:
        m = self.server.modifs
        if methode == "GET":
            if chemin == "/api/donnees/etat":
                self._json(200, m.etat_donnees())
                return
            if chemin == "/api/donnees/export":
                fmt = (demande.get("format", ["gedcom"])[0] or "gedcom").lower()
                raw, _ = m.document("famille")
                famille = json.loads(raw) if raw else {"personnes": [], "unions": []}
                if fmt == "json":
                    body = json.dumps(famille, ensure_ascii=False, indent=2).encode("utf-8")
                    ctype, fname = "application/json; charset=utf-8", "genealogie.json"
                elif fmt == "gedcom":
                    body = gedcom.exporter_gedcom(famille)
                    ctype, fname = "text/plain; charset=utf-8", "genealogie.ged"
                else:
                    raise modifs.Refus(400, "Format d’export inconnu : gedcom ou json.")
                self._entetes(200, ctype, len(body), "private, no-store, no-transform",
                              plus={"Content-Disposition": f'attachment; filename="{fname}"'})
                self.wfile.write(body)
                return
            raise modifs.Refus(404, "Adresse inconnue.")

        if chemin == "/api/donnees/vider":
            self._demande(1024)
            self._json(200, m.importer({"personnes": [], "unions": []}, "remplacer", "json", "", utilisateur, nom))
            return

        d, _ = self._demande(MAXI_IMPORT)
        contenu_b64 = d.get("contenu_b64")
        contenu = d.get("contenu")
        if isinstance(contenu_b64, str) and contenu_b64.strip():
            try:
                octets = base64.b64decode(contenu_b64, validate=True)
            except (ValueError, TypeError):
                raise modifs.Refus(400, "Contenu encodé invalide.")
            if not octets.strip():
                raise modifs.Refus(400, "Le fichier est vide.")
        elif isinstance(contenu, str) and contenu.strip():
            octets = contenu.encode("utf-8")
        else:
            raise modifs.Refus(400, "Le fichier est vide.")
        fichier = str(d.get("fichier") or "")[:120]
        fmt = str(d.get("format") or "").lower().strip()
        if not fmt:
            debut = octets.lstrip()[:1]
            fmt = "json" if (fichier.lower().endswith(".json") or debut in (b"{", b"[")) else "gedcom"
        if fmt not in ("gedcom", "json"):
            raise modifs.Refus(400, "Format non reconnu. Utilisez un fichier GEDCOM (.ged) ou JSON (.json).")
        try:
            parse = gedcom.lire_gedcom(octets) if fmt == "gedcom" else gedcom.lire_json(octets)
        except ValueError as e:
            raise modifs.Refus(400, str(e))

        if chemin == "/api/donnees/apercevoir":
            ps, us = parse["personnes"], parse["unions"]
            sans_date = sum(1 for p in ps if not (p.get("naissance") or {}).get("date") and not (p.get("deces") or {}).get("date"))
            sans_lieu = sum(1 for p in ps if not (p.get("naissance") or {}).get("lieu") and not (p.get("deces") or {}).get("lieu"))
            echantillon = [{
                "prenom": p.get("prenom"), "nom": p.get("nom"), "sexe": p.get("sexe"),
                "naissance": (p.get("naissance") or {}).get("date"),
                "deces": (p.get("deces") or {}).get("date"),
                "lieu": (p.get("naissance") or {}).get("lieu") or (p.get("deces") or {}).get("lieu"),
            } for p in ps[:12]]
            self._json(200, {
                "format": fmt, "fichier": fichier, "personnes": len(ps), "unions": len(us),
                "sans_date": sans_date, "sans_lieu": sans_lieu,
                "echantillon": echantillon, "avertissements": parse.get("avertissements") or [],
            })
            return

        mode = str(d.get("mode") or "fusionner").lower().strip()
        res = m.importer(parse, mode, fmt, fichier, utilisateur, nom)
        self._json(200, {**res, "avertissements": parse.get("avertissements") or []})

    def _router(self, methode: str) -> None:
        url = urlsplit(self.path)
        chemin, demande = unquote(url.path), parse_qs(url.query)
        if self._auth_api(methode, chemin):
            return
        utilisateur, nom, admin = self._qui()
        m = self.server.modifs

        def texte(k):
            return demande.get(k, [""])[0][:200]

        def entier(k, defaut=None):
            v = texte(k)
            if not v and defaut is not None:
                return defaut
            if not re.fullmatch(r"\d{1,9}", v):
                raise modifs.Refus(400, f"Il manque un nombre : {k}.")
            return int(v)

        action = re.fullmatch(r"/api/comptes/([A-Za-z0-9-]{1,64})/mot-de-passe", chemin)
        lectures = ("/api/moi", "/api/journal", "/api/revenir", "/api/avant", "/api/photos", "/api/comptes", "/api/visites", "/api/propositions",
                    "/api/donnees/etat", "/api/donnees/export")
        ecritures = ("/api/documents", "/api/modifs", "/api/photos", "/api/annuler", "/api/revenir", "/api/comptes", "/api/acces", "/api/presence",
                     "/api/propositions", "/api/propositions/retirer", "/api/propositions/decider",
                     "/api/donnees/apercevoir", "/api/donnees/importer", "/api/donnees/vider")
        if not (chemin in lectures or chemin in ecritures or action):
            raise modifs.Refus(404, "Adresse inconnue.")
        if methode == "HEAD" or (methode == "GET" and chemin not in lectures) or (methode == "POST" and not (chemin in ecritures or action)):
            raise modifs.Refus(405, "Méthode refusée.")
        proche, props = self._proche(), self.server.propositions
        if methode == "GET" and chemin == "/api/moi":
            attente = len(props.en_attente()) if admin and m.ecriture else 0
            self._json(200, {"utilisateur": utilisateur, "nom": nom, "admin": admin, "modifiable": admin and m.ecriture, "version": m.version(),
                             **({"proposer": True} if proche else {}), **({"attente": attente} if attente else {}),
                             **({"auth": AUTH_MODE} if AUTH_MODE != "none" else {})})
            return
        if methode == "POST" and chemin == "/api/presence":  # pour tous : « je suis toujours là », avec un nombre de pages
            self._controle(("application/json",))
            try:
                vues = json.loads(self._corps(200))["vues"]
            except (ValueError, KeyError, TypeError, RecursionError):
                raise modifs.Refus(400, "Demande illisible.")
            self._noter(min(max(vues, 0), 500) if type(vues) is int else 0)
            self._json(200, {})
            return
        if chemin == "/api/documents" and (admin or proche):
            self._controle(("application/pdf", "image/jpeg", "image/png"))
            self._json(200, props.recevoir_document(self._corps(modifs.MAXI_DOCUMENT), self.headers.get_content_type(), proche or utilisateur, admin))
            return
        if proche and self._proposer(methode, chemin, proche):
            return
        if not admin:
            raise modifs.Refus(403, "Réservé à la personne qui administre l’arbre.")

        if chemin.startswith("/api/donnees/"):
            self._donnees_api(methode, chemin, demande, utilisateur, nom)
            return

        if methode == "GET":
            if chemin == "/api/journal":
                self._json(200, m.journal_lire(entier("avant", 0) or None, entier("nombre", 50), texte("cible"), texte("qui")))
            elif chemin == "/api/revenir":
                self._json(200, m.revenir_apercu(entier("n")))
            elif chemin == "/api/avant":
                n = entier("n")
                self._json(200, m.avant(n), plus={"X-Genealogie-Version": str(n)})
            elif chemin == "/api/photos":
                self._json(200, m.photos_de(texte("id")))
            elif chemin == "/api/propositions":
                self._json(200, props.pour_admin())
            elif chemin == "/api/visites":
                self._json(200, self.server.visites.lire(entier("avant", 0) or None, entier("nombre", 50), texte("qui"), texte("graphe") == "1"))
            else:
                self._comptes("GET", "", None, utilisateur)
            return

        if chemin == "/api/photos":
            self._photo_recue(utilisateur, True)
            return
        d, brut = self._demande(MAXI_JSON)
        if chemin == "/api/propositions/decider":
            action = d.get("action")
            if action == "accepter":
                self._json(200, props.accepter(d.get("ids"), d.get("avec_suites") is True, d.get("remplacer") is True, d.get("retouches", []), utilisateur, nom))
            elif action == "refuser":
                self._json(200, props.refuser(d.get("ids"), d.get("mot"), d.get("avec_suites") is True, utilisateur, nom))
            else:
                raise modifs.Refus(400, "Accepter, ou refuser.")
        elif chemin in ("/api/propositions", "/api/propositions/retirer"):
            raise modifs.Refus(400, "Vos changements s’enregistrent directement.")
        elif chemin == "/api/modifs":
            self._json(200, m.ecrire(d, utilisateur, nom))
        elif chemin == "/api/annuler":
            self._json(200, m.annuler(d.get("ns"), d.get("avec_suites"), utilisateur, nom))
        elif chemin == "/api/acces":
            self._acces(d, utilisateur)
        elif chemin == "/api/revenir":
            self._json(200, m.revenir(d.get("n"), utilisateur, nom, d.get("version")))
        else:
            self._comptes("POST", chemin[len("/api/comptes"):], brut, utilisateur)

    def _demande(self, maxi: int) -> tuple[dict, bytes]:
        self._controle(("application/json",))
        brut = self._corps(maxi)
        try:
            d = json.loads(brut.decode("utf-8"))
        except (ValueError, RecursionError):
            d = None
        if not isinstance(d, dict):
            raise modifs.Refus(400, "Demande illisible.")
        return d, brut

    def _photo_recue(self, qui: str, admin: bool) -> None:
        self._controle(IMAGES_ENVOYEES)
        octets = self._corps(MAXI_PHOTO)
        self._json(200, self.server.propositions.recevoir_photo(octets, self.headers.get("X-Taille", ""), self.headers.get("X-Pour", ""), qui, admin))

    def _proposer(self, methode: str, chemin: str, qui: str) -> bool:
        """Ce qu'un proche peut demander en plus de regarder : ses propositions, et rien de celles des autres."""
        props = self.server.propositions
        if chemin == "/api/propositions":
            if methode == "GET":
                self._json(200, props.pour_auteur(qui))
            else:
                self._json(200, props.proposer(self._demande(MAXI_PROPOSITION)[0], qui, qui))
        elif chemin == "/api/propositions/retirer":
            d = self._demande(1000)[0]
            self._json(200, props.retirer(d.get("id"), d.get("avec_suites") is True, qui, qui))
        elif chemin == "/api/photos" and methode == "POST":
            self._photo_recue(qui, False)
        else:
            return False
        return True

    def _controle(self, types: tuple) -> None:
        """Une écriture doit venir de l'application elle-même."""
        hote = (self.headers.get("Host") or "").lower()
        sites_permis = {f"https://{HOTE_EN_LIGNE}"} if HOTE_EN_LIGNE else {f"http://{hote}", f"https://{hote}"}
        origine = self.headers.get_all("Origin") or []
        if (len(origine) != 1 or origine[0].lower() not in sites_permis or self.headers.get("X-Genealogie") != "1"
                or any(v != "same-origin" for v in self.headers.get_all("Sec-Fetch-Site") or [])):
            raise modifs.Refus(403, "Demande refusée : elle ne vient pas de l’application.")
        if self.headers.get_content_type() not in types:
            raise modifs.Refus(400, "Ce genre de contenu n’est pas accepté.")

    def _longueur(self) -> int | None:
        v = self.headers.get_all("Content-Length") or []
        return int(v[0]) if len(v) == 1 and re.fullmatch(r"\d{1,12}", v[0]) else None

    def _corps(self, maxi: int) -> bytes:
        n = self._longueur()
        if n is None or self.headers.get("Transfer-Encoding"):
            raise modifs.Refus(400, "La taille de l’envoi manque.")
        if n > maxi:  # refusé avant d'être lu
            raise modifs.Refus(413, "Envoi trop lourd.")
        octets = self.rfile.read(n)
        self._lu = True
        if len(octets) != n:
            raise modifs.Refus(400, "Envoi interrompu.")
        return octets

    def _vider(self) -> None:
        """Après un refus, on laisse passer ce qui arrive encore, pour que la réponse soit reçue."""
        self.close_connection = True
        reste = 0 if self._lu else min(self._longueur() or 0, 2 * MAXI_PHOTO)
        try:
            self.connection.settimeout(5)
            while reste > 0:
                bloc = self.rfile.read1(min(65536, reste))
                if not bloc:
                    break
                reste -= len(bloc)
        except OSError:
            pass

    def _acces(self, d: dict, qui: str) -> None:
        """Ferme ou rouvre le site à quelqu'un, d'où que vienne son droit. Son compte Keycloak n'est pas touché."""
        identifiant, bloque = d.get("identifiant"), d.get("bloque")
        if set(d) != {"identifiant", "bloque"} or type(bloque) is not bool or not isinstance(identifiant, str) or not re.fullmatch(r"[^\s\x00-\x1f]{1,200}", identifiant):
            raise modifs.Refus(400, "Il faut un identifiant, et dire s’il est bloqué.")
        if identifiant.casefold() == (qui or "").casefold():
            raise modifs.Refus(400, "Vous ne pouvez pas vous bloquer vous-même.")
        m = self.server.modifs
        if (identifiant.casefold() in m.coupes()) != bloque:
            m.compte_noter(qui, "bloquer" if bloque else "debloquer", identifiant, None)
        self._json(200, {"identifiant": identifiant, "bloque": m.coupes().get(identifiant.casefold())})

    def _comptes(self, methode: str, suite: str, corps: bytes | None, qui: str) -> None:
        """Gère les comptes localement (mode local) ou via le service Keycloak optionnel."""
        m = self.server.modifs
        if AUTH_MODE == "local" and self.server.auth_locale and m.ecriture:
            al = self.server.auth_locale
            if methode == "GET":
                self._json(200, {"disponible": True, "mode": "local", "comptes": al.lister(), "entiere": True,
                                 "bloques": m.coupes(), "actions": m.comptes_actions()})
                return
            try:
                d_in = json.loads((corps or b"{}").decode("utf-8"))
            except ValueError:
                raise modifs.Refus(400, "Demande illisible.")
            parties = suite.strip("/").split("/")
            if len(parties) == 2 and parties[1] == "mot-de-passe":
                res = al.nouveau_mot_de_passe(parties[0])
                code = 200
            else:
                res = al.creer(d_in)
                code = 201
            try:
                m.compte_noter(qui, parties[-1] or "creer", res.get("identifiant"), parties[0] or (res.get("compte") or {}).get("id"))
            except OSError:
                sys.stderr.write("[erreur] action de compte non notée\n")
            self._json(code, res)
            return

        if not (COMPTES_URL and COMPTES_JETON and m.ecriture):
            if methode == "GET":
                self._json(200, {"disponible": False, "mode": AUTH_MODE})
                return
            raise modifs.Refus(404, "La gestion des comptes n’est pas installée ici.", disponible=False)
        demande = urllib.request.Request(f"{COMPTES_URL}/comptes{suite}", data=corps, method=methode, headers={
            "Authorization": f"Bearer {COMPTES_JETON}", "Content-Type": "application/json", "X-Genealogie-Qui": quote(qui or "")})
        try:
            with SANS_MANDATAIRE.open(demande, timeout=30) as r:
                code, d = r.status, json.load(r)
        except urllib.error.HTTPError as e:
            try:
                erreur = json.load(e)["erreur"]
            except (ValueError, KeyError, TypeError):
                erreur = "Le service des comptes a refusé."
            raise modifs.Refus(e.code if e.code in (400, 403, 404, 409, 413) else 503, erreur)
        except (OSError, ValueError):
            raise modifs.Refus(503, "Le service des comptes ne répond pas.")
        if methode == "GET":
            self._json(200, {"disponible": True, "mode": "keycloak", "comptes": d["comptes"], "entiere": d.get("entiere", False),
                             "bloques": m.coupes(), "actions": m.comptes_actions(),
                             **({"keycloak_url": KEYCLOAK_ADMIN_URL} if KEYCLOAK_ADMIN_URL else {})})
            return
        parties = suite.strip("/").split("/")
        try:  # le mot de passe ne s'affiche qu'une fois : il part même si la note échoue
            m.compte_noter(qui, parties[-1] or "creer", d.get("identifiant"), parties[0] or (d.get("compte") or {}).get("id"))
        except OSError:
            sys.stderr.write("[erreur] action de compte non notée\n")
        self._json(code, d)

    def _robots(self, head_only: bool) -> None:
        corps = b"User-agent: *\nDisallow: /\n"
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(corps)))
        self.end_headers()
        if not head_only:
            self.wfile.write(corps)

    def do_GET(self) -> None:
        self._serve(head_only=False)

    def do_HEAD(self) -> None:
        self._serve(head_only=True)

    def do_POST(self) -> None:
        chemin = unquote(urlsplit(self.path).path)
        if not self._hote_valide():
            self.send_error(403, "Hôte inconnu")
        elif self._garde_locale(chemin, "POST"):
            self._lu = False
            self._vider()
        elif self._suspendu():
            self._lu = False
            self._vider()
        elif chemin.startswith("/api/"):
            if chemin not in ("/api/login", "/api/setup", "/api/logout"):
                self._noter()
            self._api("POST")
        else:
            self.send_error(405, "Method Not Allowed")

    def do_PUT(self) -> None:
        self.send_error(405, "Method Not Allowed")

    do_DELETE = do_PATCH = do_OPTIONS = do_PUT

    def log_message(self, fmt: str, *args) -> None:
        # Journal discret sans données personnelles
        sys.stderr.write(f"[local] {self.command}\n")


class Serveur(ThreadingHTTPServer):
    request_queue_size = 64  # une carte demande beaucoup de morceaux à la fois

    def handle_error(self, request, client_address) -> None:
        sys.stderr.write(f"[erreur] {sys.exc_info()[0].__name__}\n")


def ouvrir_modifs() -> modifs.Modifs:
    voulu = os.environ.get("GENEALOGIE_MODIFS", "")
    if voulu == "aucune":
        return modifs.Modifs(DONNEES_DIR, None, ignorer=True, exemple=EXEMPLE_DIR)
    if voulu == "lecture":
        return modifs.Modifs(DONNEES_DIR, None, exemple=EXEMPLE_DIR)
    if voulu and not os.path.isabs(voulu):
        sys.exit("GENEALOGIE_MODIFS doit être un chemin absolu.")
    dossier = Path(voulu) if voulu else (DONNEES_DIR / "modifs")
    try:
        m = modifs.Modifs(DONNEES_DIR, dossier, exemple=EXEMPLE_DIR)
        if m.ecriture and not os.access(m.dossier, os.W_OK):
            raise PermissionError
    except OSError:
        sys.exit("Le dossier GENEALOGIE_MODIFS n’est pas utilisable en écriture.")
    return m


def main() -> None:
    port = DEFAULT_PORT
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            sys.exit(f"Port invalide : {sys.argv[1]}")

    etat = ouvrir_modifs()
    server = Serveur((HOST, port), LocalGenealogieHandler)
    server.modifs = etat
    server.propositions = propositions.Propositions(etat)
    server.auth_locale = (
        auth.AuthLocale(etat.dossier, os.environ.get("GENEALOGIE_SESSION_SECRET", ""), ADMIN_USER_ENV, ADMIN_PASS_ENV)
        if AUTH_MODE == "local" and etat.ecriture
        else None
    )
    copie = export.Export(etat) if etat.ecriture else None
    if copie:
        copie.lancer()
    server.visites = visites.Visites(etat.dossier if etat.ecriture else None, enregistrer=EN_LIGNE)
    server.visites.lancer()
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))  # arrêt du conteneur : les visites en mémoire sont écrites
    port = server.server_port
    src, est_exemple = etat._source_dir()
    print(f"Généalogie en ligne, port {port}" if HOTE_EN_LIGNE else f"Généalogie : http://{HOST}:{port}/", flush=True)
    print(f"Source de données             : {'exemple/famille.json (démonstration)' if est_exemple else src / 'famille.json'}", flush=True)
    print(f"Authentification              : {AUTH_MODE}", flush=True)
    print(f"Modifications                 : {'activées' if etat.ecriture else 'lecture seule'}", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nArrêt du serveur.", flush=True)
    finally:
        if copie:
            copie.fermer()
        server.visites.fermer()
        server.server_close()


if __name__ == "__main__":
    main()
