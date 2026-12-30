"""Authentification locale intégrée : comptes, mots de passe scrypt, sessions signées.

Mode simple sans dépendance externe (bibliothèque standard Python uniquement).
Les comptes sont enregistrés dans <dossier_modifs>/utilisateurs.json (permissions 0600).
Keycloak / oauth2-proxy reste disponible en option (GENEALOGIE_AUTH=keycloak).
"""

from __future__ import annotations

from datetime import datetime
from http.cookies import SimpleCookie
from pathlib import Path
import base64
import hashlib
import hmac
import html as html_lib
import json
import os
import re
import secrets
import threading
import time
import unicodedata

COOKIE_NOM = "genealogie_session"
DUREE_SESSION = 7 * 24 * 3600  # 7 jours


class RefusAuth(Exception):
    def __init__(self, code: int, erreur: str):
        super().__init__(erreur)
        self.code, self.erreur = code, erreur


def _maintenant() -> str:
    return datetime.now().astimezone().isoformat(timespec="seconds")


def mot_de_passe_provisoire() -> str:
    """Mot de passe provisoire lisible et robuste, à changer à la première connexion."""
    syllabe = lambda: secrets.choice("bdfgjklmnprstv") + secrets.choice("aeiou")
    return f"{syllabe()}{syllabe()}-{syllabe()}{syllabe()}-{syllabe()}{syllabe()}-{secrets.randbelow(900) + 100}".capitalize()


def identifiant_propose(prenom: str, nom: str) -> str:
    def mot(s):
        s = unicodedata.normalize("NFD", s.lower().replace("œ", "oe").replace("æ", "ae"))
        return re.sub(r"[^a-z0-9]+", "-", "".join(c for c in s if not unicodedata.combining(c))).strip("-")
    r = ".".join(x for x in (mot(prenom), mot(nom)) if x)[:50].strip(".-")
    return r if len(r) >= 3 else f"invite.{r or secrets.token_hex(3)}"


def hacher_mot_de_passe(clair: str) -> str:
    sel = secrets.token_bytes(16)
    clef = hashlib.scrypt(clair.encode("utf-8"), salt=sel, n=16384, r=8, p=1, dklen=32)
    return f"scrypt$16384$8$1${sel.hex()}${clef.hex()}"


def verifier_mot_de_passe(clair: str, empreinte: str) -> bool:
    try:
        alg, n, r, p, sel_hex, clef_hex = empreinte.split("$")
        if alg != "scrypt":
            return False
        calcul = hashlib.scrypt(clair.encode("utf-8"), salt=bytes.fromhex(sel_hex), n=int(n), r=int(r), p=int(p), dklen=32)
        return hmac.compare_digest(calcul, bytes.fromhex(clef_hex))
    except (ValueError, TypeError):
        return False


def _b64e(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode("ascii")


def _b64d(s: str) -> bytes:
    pad = "=" * (-len(s) % 4)
    return base64.urlsafe_b64decode(s + pad)


class AuthLocale:
    """Gestion des utilisateurs locaux et des cookies de session signés."""

    def __init__(self, dossier: Path, secret_env: str = "", admin_user: str = "", admin_pass: str = ""):
        self.dossier = dossier
        self.dossier.mkdir(parents=True, exist_ok=True, mode=0o700)
        self.fichier = self.dossier / "utilisateurs.json"
        self.verrou = threading.RLock()
        self._secret = self._charger_secret(secret_env)
        self._echec_ip: dict[str, list[float]] = {}
        self._cache: tuple | None = None
        if admin_pass:
            self._assurer_admin(admin_user or "admin", admin_pass)

    def _charger_secret(self, env: str) -> bytes:
        if env and len(env) >= 16:
            return hashlib.sha256(env.encode("utf-8")).digest()
        chemin = self.dossier / ".session_secret"
        try:
            brut = chemin.read_text("ascii").strip()
            if len(brut) >= 32:
                return bytes.fromhex(brut)
        except (OSError, ValueError):
            pass
        clef = secrets.token_bytes(32)
        try:
            fd = os.open(chemin, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
            with os.fdopen(fd, "w", encoding="ascii") as f:
                f.write(clef.hex() + "\n")
                f.flush()
                os.fsync(f.fileno())
        except OSError:
            pass
        return clef

    def _lire(self) -> dict:
        with self.verrou:
            try:
                s = self.fichier.stat()
                cle = (s.st_ino, s.st_size, s.st_mtime_ns)
                if self._cache and self._cache[0] == cle:
                    return self._cache[1]
                data = json.loads(self.fichier.read_text("utf-8"))
                if not isinstance(data, dict) or not isinstance(data.get("utilisateurs"), list):
                    data = {"utilisateurs": []}
                self._cache = (cle, data)
                return data
            except (FileNotFoundError, ValueError, OSError):
                return {"utilisateurs": []}

    def _sauver(self, data: dict) -> None:
        with self.verrou:
            tmp = self.fichier.with_name(f".utilisateurs.{secrets.token_hex(6)}.tmp")
            fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            try:
                with os.fdopen(fd, "w", encoding="utf-8") as f:
                    json.dump(data, f, ensure_ascii=False, indent=2)
                    f.flush()
                    os.fsync(f.fileno())
                os.replace(tmp, self.fichier)
                self._cache = None
            except OSError:
                tmp.unlink(missing_ok=True)
                raise

    def _assurer_admin(self, identifiant: str, mot_de_passe: str) -> None:
        identifiant = identifiant.strip().lower()
        if not identifiant or len(mot_de_passe) < 4:
            return
        with self.verrou:
            data = self._lire()
            existant = next((u for u in data["utilisateurs"] if u["identifiant"].lower() == identifiant), None)
            if existant:
                return
            if any(u.get("role") == "admin" for u in data["utilisateurs"]):
                return
            data["utilisateurs"].append({
                "id": secrets.token_hex(12),
                "identifiant": identifiant,
                "prenom": "Administrateur",
                "nom": "",
                "email": "",
                "role": "admin",
                "actif": True,
                "doit_changer": False,
                "version": 1,
                "cree": _maintenant(),
                "hash": hacher_mot_de_passe(mot_de_passe),
            })
            self._sauver(data)

    def a_un_admin(self) -> bool:
        return any(u.get("role") == "admin" and u.get("actif", True) for u in self._lire()["utilisateurs"])

    def initialiser_admin(self, identifiant: str, mot_de_passe: str, prenom: str = "", nom: str = "") -> dict:
        """Premier lancement : crée le compte administrateur si aucun n'existe encore."""
        with self.verrou:
            if self.a_un_admin():
                raise RefusAuth(409, "Un compte administrateur existe déjà.")
            ident = (identifiant or "").strip().lower()
            if not re.fullmatch(r"[a-z0-9][a-z0-9._-]{2,59}", ident):
                raise RefusAuth(400, "Identifiant : 3 à 60 lettres sans accent, chiffres, points ou tirets.")
            if not isinstance(mot_de_passe, str) or len(mot_de_passe) < 8:
                raise RefusAuth(400, "Le mot de passe doit contenir au moins 8 caractères.")
            data = self._lire()
            u = {
                "id": secrets.token_hex(12),
                "identifiant": ident,
                "prenom": " ".join((prenom or "").split())[:100] or ident,
                "nom": " ".join((nom or "").split())[:100],
                "email": "",
                "role": "admin",
                "actif": True,
                "doit_changer": False,
                "version": 1,
                "cree": _maintenant(),
                "hash": hacher_mot_de_passe(mot_de_passe),
            }
            data["utilisateurs"].append(u)
            self._sauver(data)
            return self._fiche(u)

    def _verifier_limite(self, ip: str) -> None:
        maintenant = time.monotonic()
        fenetre = [t for t in self._echec_ip.get(ip, []) if maintenant - t < 300]
        self._echec_ip[ip] = fenetre
        if len(fenetre) >= 12:
            raise RefusAuth(429, "Trop de tentatives. Réessayez dans quelques minutes.")

    def _noter_echec(self, ip: str) -> None:
        self._echec_ip.setdefault(ip, []).append(time.monotonic())

    def connecter(self, identifiant: str, mot_de_passe: str, ip: str = "127.0.0.1") -> tuple[dict, str]:
        """Vérifie identifiant + mot de passe et renvoie (fiche_utilisateur, jeton_cookie)."""
        with self.verrou:
            self._verifier_limite(ip)
            ident = (identifiant or "").strip().lower()
            data = self._lire()
            u = next((x for x in data["utilisateurs"] if x["identifiant"].lower() == ident), None)
            if not u or not verifier_mot_de_passe(mot_de_passe or "", u.get("hash", "")):
                self._noter_echec(ip)
                raise RefusAuth(401, "Identifiant ou mot de passe incorrect.")
            if not u.get("actif", True):
                raise RefusAuth(403, "Ce compte est désactivé.")
            self._echec_ip.pop(ip, None)
            return self._fiche(u), self._signer(u)

    def changer_mot_de_passe(self, identifiant: str, ancien: str, nouveau: str) -> str:
        with self.verrou:
            if not isinstance(nouveau, str) or len(nouveau) < 8:
                raise RefusAuth(400, "Le nouveau mot de passe doit contenir au moins 8 caractères.")
            data = self._lire()
            u = next((x for x in data["utilisateurs"] if x["identifiant"].lower() == identifiant.lower()), None)
            if not u or not verifier_mot_de_passe(ancien or "", u.get("hash", "")):
                raise RefusAuth(401, "Mot de passe actuel incorrect.")
            u["hash"] = hacher_mot_de_passe(nouveau)
            u["doit_changer"] = False
            u["version"] = int(u.get("version", 1)) + 1
            self._sauver(data)
            return self._signer(u)

    def _signer(self, u: dict) -> str:
        maintenant = int(time.time())
        corps = _b64e(json.dumps({
            "u": u["identifiant"],
            "v": int(u.get("version", 1)),
            "iat": maintenant,
            "exp": maintenant + DUREE_SESSION,
        }, separators=(",", ":")).encode("utf-8"))
        sig = _b64e(hmac.new(self._secret, corps.encode("ascii"), hashlib.sha256).digest())
        return f"{corps}.{sig}"

    def lire_session(self, cookie_header: str | None) -> dict | None:
        """Retourne l'utilisateur connecté depuis l'en-tête Cookie, ou None."""
        if not cookie_header:
            return None
        c = SimpleCookie()
        try:
            c.load(cookie_header)
        except Exception:
            return None
        morsel = c.get(COOKIE_NOM)
        if not morsel or "." not in morsel.value:
            return None
        corps, sig = morsel.value.rsplit(".", 1)
        attendu = _b64e(hmac.new(self._secret, corps.encode("ascii"), hashlib.sha256).digest())
        if not hmac.compare_digest(sig, attendu):
            return None
        try:
            payload = json.loads(_b64d(corps).decode("utf-8"))
        except Exception:
            return None
        if int(payload.get("exp", 0)) < int(time.time()):
            return None
        ident = str(payload.get("u") or "").lower()
        u = next((x for x in self._lire()["utilisateurs"] if x["identifiant"].lower() == ident), None)
        if not u or not u.get("actif", True) or int(u.get("version", 1)) != int(payload.get("v", -1)):
            return None
        return self._fiche(u)

    @staticmethod
    def _fiche(u: dict) -> dict:
        return {
            "id": u["id"],
            "identifiant": u["identifiant"],
            "prenom": u.get("prenom") or "",
            "nom": u.get("nom") or "",
            "email": u.get("email") or "",
            "role": u.get("role") or "user",
            "actif": bool(u.get("actif", True)),
            "doit_changer": bool(u.get("doit_changer", False)),
            "cree": u.get("cree"),
            "gere": True,
        }

    def lister(self) -> list[dict]:
        data = self._lire()
        return sorted(
            (self._fiche(u) for u in data["utilisateurs"]),
            key=lambda u: (u["nom"] or u["prenom"] or u["identifiant"]).casefold(),
        )

    def creer(self, d: dict) -> dict:
        if set(d) - {"prenom", "nom", "email", "identifiant", "role"} or not all(isinstance(v, str) or v is None for v in d.values()):
            raise RefusAuth(400, "Champs acceptés : prénom, nom, adresse e-mail, identifiant.")
        prenom, nom, email, voulu = (" ".join((d.get(k) or "").split()) for k in ("prenom", "nom", "email", "identifiant"))
        email, voulu = email.lower(), voulu.lower()
        role = d.get("role") if d.get("role") in ("user", "admin") else "user"
        if not prenom or not nom or len(prenom) > 100 or len(nom) > 100:
            raise RefusAuth(400, "Il faut un prénom et un nom.")
        if email and (len(email) > 254 or not re.fullmatch(r"[^@\s,;<>\"]+@[^@\s,;<>\"]+\.[^@\s,;<>\"]+", email)):
            raise RefusAuth(400, "Cette adresse e-mail n’est pas valable.")
        if voulu and not re.fullmatch(r"[a-z0-9][a-z0-9._-]{2,59}", voulu):
            raise RefusAuth(400, "Identifiant : 3 à 60 lettres sans accent, chiffres, points ou tirets.")
        passe = mot_de_passe_provisoire()
        with self.verrou:
            data = self._lire()
            existants = {u["identifiant"].lower() for u in data["utilisateurs"]}
            emails = {u.get("email", "").lower() for u in data["utilisateurs"] if u.get("email")}
            if email and email in emails:
                raise RefusAuth(409, "Un compte existe déjà avec cette adresse e-mail.")
            racine = voulu or identifiant_propose(prenom, nom)
            if voulu and voulu in existants:
                raise RefusAuth(409, "Un compte existe déjà avec cet identifiant.")
            ident = racine
            n = 1
            while ident in existants:
                n += 1
                ident = f"{racine}{n}"
            u = {
                "id": secrets.token_hex(12),
                "identifiant": ident,
                "prenom": prenom,
                "nom": nom,
                "email": email,
                "role": role,
                "actif": True,
                "doit_changer": True,
                "version": 1,
                "cree": _maintenant(),
                "hash": hacher_mot_de_passe(passe),
            }
            data["utilisateurs"].append(u)
            self._sauver(data)
            return {"compte": self._fiche(u), "identifiant": ident, "motDePasse": passe}

    def nouveau_mot_de_passe(self, uid: str) -> dict:
        with self.verrou:
            data = self._lire()
            u = next((x for x in data["utilisateurs"] if x["id"] == uid), None)
            if not u:
                raise RefusAuth(404, "Compte introuvable.")
            passe = mot_de_passe_provisoire()
            u["hash"] = hacher_mot_de_passe(passe)
            u["doit_changer"] = True
            u["version"] = int(u.get("version", 1)) + 1
            self._sauver(data)
            return {"identifiant": u["identifiant"], "motDePasse": passe}


def cookie_header(valeur: str, secure: bool, max_age: int = DUREE_SESSION) -> str:
    parts = [f"{COOKIE_NOM}={valeur}", "Path=/", "HttpOnly", "SameSite=Lax", f"Max-Age={max_age}"]
    if secure:
        parts.append("Secure")
    return "; ".join(parts)


def page_login(setup: bool = False, changer: bool = False, suivant: str = "/", erreur: str = "", identifiant: str = "") -> bytes:
    """Page HTML autonome de connexion / premier démarrage / changement de mot de passe."""
    if not suivant.startswith("/") or suivant.startswith("//"):
        suivant = "/"
    e_html = f'<div class="err" role="alert">{html_lib.escape(erreur)}</div>' if erreur else ""
    if setup:
        titre = "Créer le compte administrateur"
        sous = "Premier lancement : choisissez un identifiant et un mot de passe pour protéger votre arbre."
        action = "/api/setup"
        bouton = "Créer et ouvrir l’arbre"
        champs = f"""
          <label>Identifiant<input name="identifiant" type="text" value="{html_lib.escape(identifiant or 'admin')}" autocomplete="username" autocapitalize="off" required></label>
          <label>Nom affiché <small>(optionnel)</small><input name="prenom" type="text" placeholder="Ex. Marie Dupont" autocomplete="name"></label>
          <label>Mot de passe <small>(8 caractères min.)</small><input name="mot_de_passe" type="password" minlength="8" autocomplete="new-password" required></label>
        """
    elif changer:
        titre = "Choisir votre mot de passe"
        sous = "Votre mot de passe actuel est provisoire. Choisissez-en un nouveau pour continuer."
        action = "/api/mot-de-passe"
        bouton = "Enregistrer le mot de passe"
        champs = """
          <label>Mot de passe provisoire<input name="ancien" type="password" autocomplete="current-password" required></label>
          <label>Nouveau mot de passe <small>(8 caractères min.)</small><input name="nouveau" type="password" minlength="8" autocomplete="new-password" required></label>
        """
    else:
        titre = "Connexion"
        sous = "Connectez-vous pour consulter l’arbre familial."
        action = "/api/login"
        bouton = "Se connecter"
        champs = f"""
          <label>Identifiant<input name="identifiant" type="text" value="{html_lib.escape(identifiant)}" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false" required></label>
          <label>Mot de passe<input name="mot_de_passe" type="password" autocomplete="current-password" required></label>
        """

    return f"""<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<link rel="icon" href="/icone.svg" type="image/svg+xml">
<title>{titre} — Généalogie</title>
<style>
:root {{
  color-scheme: light dark;
  --fond: #f7f7f8; --carte: #ffffff; --texte: #101214; --doux: #666c75;
  --trait: #e6e8ec; --champ: #f1f2f4; --accent: #a83759; --plein: #26292e; --sur: #ffffff;
}}
@media (prefers-color-scheme: dark) {{
  :root {{
    --fond: #0f1012; --carte: #17191d; --texte: #f3f4f5; --doux: #9ca2ab;
    --trait: #2a2d34; --champ: #202329; --accent: #d46283; --plein: #dcdfe4; --sur: #0f1012;
  }}
}}
* {{ box-sizing: border-box; }}
body {{
  margin: 0; min-height: 100vh; min-height: 100dvh; display: grid; place-items: center; padding: 24px;
  background: var(--fond); color: var(--texte);
  font: 15px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", ui-sans-serif, system-ui, sans-serif;
}}
main {{
  width: min(390px, 100%); padding: 32px 28px 28px; background: var(--carte);
  border: 1px solid var(--trait); border-radius: 16px;
  box-shadow: 0 8px 30px rgb(0 0 0 / .06);
}}
.marque {{ display: flex; align-items: center; gap: 11px; margin-bottom: 20px; }}
.marque svg {{ width: 34px; height: 34px; flex: none; color: var(--accent); }}
.marque span {{ font-weight: 600; font-size: 16px; letter-spacing: -.015em; }}
h1 {{ margin: 0 0 6px; font-size: 22px; font-weight: 600; letter-spacing: -.025em; line-height: 1.25; }}
p.sous {{ margin: 0 0 22px; font-size: 14px; color: var(--doux); }}
label {{ display: block; margin-bottom: 14px; font-size: 13.5px; font-weight: 500; }}
label small {{ font-weight: 400; color: var(--doux); }}
input {{
  display: block; width: 100%; height: 42px; margin-top: 5px; padding: 0 12px;
  background: var(--champ); border: 1px solid transparent; border-radius: 10px;
  color: var(--texte); font: inherit; font-size: 15px;
}}
input:focus {{ outline: 2px solid var(--accent); outline-offset: -1px; background: var(--carte); }}
button {{
  width: 100%; height: 42px; margin-top: 6px; border: 0; border-radius: 10px;
  background: var(--texte); color: var(--sur); font: inherit; font-weight: 600; font-size: 14.5px;
  cursor: pointer; user-select: none;
}}
button:hover {{ background: var(--plein); }}
button:disabled {{ opacity: .6; cursor: progress; }}
.err {{
  margin: 0 0 14px; padding: 10px 12px; border-radius: 10px; font-size: 13.5px;
  border: 1px solid var(--accent); color: var(--texte); background: color-mix(in srgb, var(--accent) 10%, transparent);
}}
</style>
</head>
<body>
<main>
  <div class="marque">
    <svg viewBox="0 0 512 512" aria-hidden="true"><g fill="currentColor"><circle cx="256" cy="256" r="228" fill="none" stroke="currentColor" stroke-width="24"/><g transform="translate(256 262) scale(6.1) translate(-32 -31.1)"><path fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" d="M26.1 43.8H20.2A7.4 7.4 0 0 1 15.7 30.4A8.2 8.2 0 0 1 23.2 16.5A9 9 0 0 1 40.8 16.5A8.2 8.2 0 0 1 48.3 30.4A7.4 7.4 0 0 1 43.8 43.8H37.9M32 54.7V21.8M32 40.2C25.7 38.5 21.8 34.8 21.8 29.3M32 40.2C38.3 38.5 42.2 34.8 42.2 29.3"/><circle cx="32" cy="21.8" r="3.5"/><circle cx="21.8" cy="28.5" r="3.2"/><circle cx="42.2" cy="28.5" r="3.2"/></g></g></svg>
    <span>Généalogie</span>
  </div>
  <h1>{titre}</h1>
  <p class="sous">{sous}</p>
  <div id="err-zone">{e_html}</div>
  <form id="f" data-action="{action}" data-next="{html_lib.escape(suivant)}">
    {champs}
    <button type="submit">{bouton}</button>
  </form>
</main>
<script src="/login.js" defer></script>
</body>
</html>""".encode("utf-8")
