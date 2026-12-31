"""Les propositions des proches : vérifiées comme un changement, gardées à part, jamais appliquées à l'arbre de
tous tant que la personne qui administre ne les a pas acceptées. Acceptée, une proposition devient une entrée
ordinaire du journal, au nom de son auteur. Tout ce qu'on écrit ici s'ajoute (voir la trace dans modifs.py).

Une proposition est « acceptée » si le journal la nomme : un arrêt entre les deux écritures ne la rejoue pas.
Ce module ne connaît pas HTTP (voir serveur.py).
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import copy
import json
import os
import secrets

import modifs
from modifs import Impossible, Refus, dumps, rejouer

MAXI_GESTES = 100            # par envoi
MAXI_ATTENTE = 60            # par compte
MAXI_ATTENTE_TOUS = 1000
MAXI_HEURE = 40              # envois par compte
PHOTOS_JOUR = 60             # par compte, petites comprises : le double de fichiers
OCTETS_JOUR = 150 * 1024 * 1024

FORMES = {"document": modifs.DOCUMENT, "personne": modifs.PERSONNE, "union": modifs.UNION, "nom": modifs.NOM, "recit": modifs.RECIT, "honneur": modifs.HONNEUR,
          "photo": modifs.PHOTO, "souvenir": modifs.SOUVENIR, "raison": modifs.RAISON, "celebre": modifs.CELEBRE, "armes": {k: modifs.ARMES[k] for k in ("source", "texte")},
          "metier": {"groupe": modifs.T(100), "quoi": modifs.T(500)}}
LIENS = ("pere", "mere", "personnes")  # on ne retouche pas qui est lié à qui : on refuse, ou l'on corrige après


def maintenant() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _recent(quand: str, **duree) -> bool:
    try:
        return datetime.fromisoformat(quand) > datetime.now(timezone.utc) - timedelta(**duree)
    except (ValueError, TypeError):
        return False


def _lignes(chemin):
    try:
        octets = chemin.read_bytes()
    except FileNotFoundError:
        return
    for x in octets.split(b"\n"):
        try:
            d = json.loads(x)
        except (ValueError, RecursionError):
            continue  # une ligne coupée ou abîmée reste dans le fichier, et ne compte pas
        if isinstance(d, dict):
            yield d


def _ajouter(chemin, *objets) -> None:
    bloc = "".join(json.dumps(o, ensure_ascii=False, separators=(",", ":")) + "\n" for o in objets).encode("utf-8")
    try:
        with open(chemin, "rb") as f:
            f.seek(-1, os.SEEK_END)
            if f.read(1) != b"\n":
                bloc = b"\n" + bloc
    except (FileNotFoundError, OSError):
        pass
    try:
        modifs.ajouter_ligne(chemin, bloc)
    except OSError:
        raise Refus(503, "Impossible d’écrire sur le disque du serveur.")


def crees(p) -> set:
    """Ce qu'une proposition fait naître, et dont une autre peut avoir besoin."""
    r = set(p.get("ids", {}).values()) | set(p.get("cles") or [])
    r |= {("photo", g["id"], g["fichier"]) for g in p["gestes"] if g["g"] == "photo" and g["action"] == "ajouter"}
    return r


def employes(p) -> set:
    r = set()
    for g in p["gestes"]:
        c = g.get("champs") or {}
        r.update(g.get("references") or [])
        r |= {g.get("union"), c.get("pere"), c.get("mere"), *(g.get("enfants") or []), *(x.get("id") for x in c.get("personnes") or [])}
        if not g.get("neuf"):
            r |= {g.get("id"), g.get("cle")}
        else:
            r |= {g.get("id")} if g["g"] in ("honneur", "souvenir") else set()
        if g["g"] == "photo" and g["action"] != "ajouter":
            r.add(("photo", g["id"], g["fichier"]))
    return r - {None}


def court(p) -> dict:
    return {k: p.get(k) for k in ("id", "quand", "qui", "nom", "resume")}


class Propositions:
    def __init__(self, m: modifs.Modifs):
        self.m = m
        self.chemin, self.depots = m.dossier / "propositions.jsonl", m.dossier / "photos.jsonl"
        self._lu, self._tout, self._vues, self._revue = None, ({}, {}), {}, (None, None)
        m.reserves = lambda: self._pseudo(self.en_attente(), m.version())

    # --- lire

    def _signature(self):
        try:
            s = self.chemin.stat()
            return s.st_ino, s.st_size, s.st_mtime_ns
        except FileNotFoundError:
            return None

    def _lire(self):
        """({id: proposition}, {id: dernière décision}), relus quand le fichier change."""
        s = self._signature()
        if s != self._lu:
            props, decisions = {}, {}
            for d in _lignes(self.chemin):
                try:
                    if d.get("type") == "proposition" and isinstance(d["qui"], str) and all(isinstance(g, dict) and "g" in g for g in d["gestes"]):
                        props[d["id"]] = d
                    elif d.get("type") == "decision":
                        decisions[d["proposition"]] = d
                except (KeyError, TypeError):
                    continue
            self._lu, self._tout = s, (props, decisions)
        return self._tout

    def etats(self) -> list:
        """[(proposition, état, ce qui a été décidé)], dans l'ordre où elles sont arrivées."""
        with self.m.verrou:
            props, decisions = self._lire()
            prises = {e["proposition"]: e for e in self.m._entrees() if e.get("proposition")}
            r = []
            for i, p in props.items():
                if i in prises:
                    e = prises[i]
                    d = decisions.get(i) or {"quand": e["quand"]}
                    r.append((p, "acceptee_modifiee" if e.get("modifiee") else "acceptee", d))
                elif i in decisions:
                    r.append((p, decisions[i]["decision"], decisions[i]))
                else:
                    r.append((p, "attente", None))
            return r

    def en_attente(self, qui: str | None = None) -> list:
        return [p for p, etat, _ in self.etats() if etat == "attente" and (qui is None or p["qui"].casefold() == qui.casefold())]

    @staticmethod
    def _pseudo(liste, version) -> list:
        """Des propositions en attente, comme des entrées qui suivraient le journal."""
        return [{"n": version + 1 + i, "gestes": p["gestes"], "qui": p["qui"], "nom": p["nom"], "quand": p["quand"], "resume": p["resume"]} for i, p in enumerate(liste)]

    def document(self, nom: str, qui: str):
        """L'arbre avec ses propres propositions, pour leur auteur seul : (octets, version), ou rien s'il n'en a pas."""
        with self.m.verrou:
            siennes = self.en_attente(qui)
            if not siennes:
                return None
            base, entrees, *_ = self.m._courant()
            cle = (self.m._cache[0], self._signature())
            vue = self._vues.get(qui)
            if not vue or vue[0] != cle:
                version = entrees[-1]["n"] if entrees else 0
                etat = rejouer(base, [*entrees, *self._pseudo(siennes, version)])
                if len(self._vues) > 8:
                    self._vues.clear()
                vue = self._vues[qui] = (cle, etat, version, {})
            _, etat, version, faits = vue
            if nom not in faits:
                faits[nom] = dumps(etat.document(nom)) if nom in etat.touche or (nom == "vies" and base[nom]) else base[nom]
            return faits[nom], version

    def images(self, qui: str | None) -> set:
        """Les images de propositions : toutes pour qui administre (qui = None), les siennes en attente pour un proche."""
        with self.m.verrou:
            l = [p for p, etat, _ in self.etats() if qui is None or (etat == "attente" and p["qui"].casefold() == qui.casefold())]
            return {f for p in l for g in p["gestes"] for f in (g.get("fichier"), (g.get("champs") or {}).get("photo"), (g.get("champs") or {}).get("fichier")) if f}

    # --- proposer, retirer

    def proposer(self, demande: dict, qui: str, nom: str) -> dict:
        m = self.m
        m._exige_ecriture()
        if not isinstance(demande, dict) or set(demande) - {"gestes", "version", "resume", "confirme"}:
            raise Refus(400, "Demande mal formée.")
        brut, v = demande.get("gestes"), demande.get("version")
        if not isinstance(brut, list) or not 1 <= len(brut) <= MAXI_GESTES or not all(isinstance(g, dict) for g in brut):
            raise Refus(400, f"Il faut entre 1 et {MAXI_GESTES} changements par envoi.")
        if type(v) is not int or v < 0:
            raise Refus(400, "La version manque.")
        resume = modifs.T(300)(demande.get("resume"), "resume")
        with m.verrou:
            toutes, miennes = self.en_attente(), self.en_attente(qui)
            if len(miennes) >= MAXI_ATTENTE or len(toutes) >= MAXI_ATTENTE_TOUS:
                raise Refus(429, "Beaucoup de propositions attendent déjà d’être examinées. Réessayez plus tard.")
            if sum(1 for p in self._lire()[0].values() if p["qui"].casefold() == qui.casefold() and _recent(p.get("quand"), hours=1)) >= MAXI_HEURE:
                raise Refus(429, "Vous avez envoyé beaucoup de propositions en peu de temps. Réessayez dans une heure.")
            m.journal.reparer()
            base, entrees, courant, _ = m._courant()
            version = entrees[-1]["n"] if entrees else 0
            attente = self._pseudo(miennes, version)
            vue = rejouer(base, [*entrees, *attente]) if attente else courant
            try:
                faits, ids, cles, avertissements = m._composer(brut, v, base, entrees, vue, self._pseudo(toutes, version), demande.get("confirme") is True, attente)
            except Refus as r:  # l'historique, et qui l'a écrit, ne regarde pas les proches
                for c in r.plus.get("conflits", []):
                    for k in ("qui", "nom", "quand", "n"):
                        c.pop(k, None)
                raise
            self._exige_depots(faits, qui, vue)
            p = {"type": "proposition", "id": f"p-{secrets.token_hex(8)}", "quand": maintenant(), "qui": qui, "nom": nom, "version": version,
                 "resume": resume or m._resumer(faits), "gestes": faits, "ids": ids, "cles": cles}
            _ajouter(self.chemin, p)
            return {"proposition": p["id"], "version": version, "ids": ids, "cles": cles, "resume": p["resume"], "avertissements": avertissements}

    def _exige_depots(self, faits, qui, vue) -> None:
        """Un proche peut citer ses propres dépôts et les photos visibles de tous."""
        siennes = {d.get("fichier") for d in _lignes(self.depots) if str(d.get("qui", "")).casefold() == qui.casefold()}
        vues = {x["fichier"] for pid in vue.photos for x in vue.photos_de(pid)} | vue.fichiers_armes
        for g in faits:
            c = g.get("champs") or {}
            if g["g"] == "document" and g["fichier"] not in siennes:
                raise Refus(400, "Ce document n’a pas été envoyé par votre compte.")
            voulues = [g.get("fichier")] if g["g"] == "photo" else [c.get("photo"), c.get("fichier")] if g["g"] == "armes" else []
            if any(f and f not in siennes and f not in vues for f in voulues):
                raise Refus(400, "Cette photo n’a pas été envoyée.")

    def chemin_document(self, fichier, qui, admin):
        """Une pièce publiée ou, en attente, réservée à son auteur et à la modération."""
        if not modifs.DOCUMENT_RE.fullmatch(fichier):
            return None
        with self.m.verrou:
            etat = self.m._courant()[2]
            visible = fichier in etat.documents
            if not visible and (admin or qui):
                visible = any(g["g"] == "document" and g["fichier"] == fichier
                              for p in self.en_attente(None if admin else qui) for g in p["gestes"])
            return self.m.dossier / "documents" / fichier if visible else None

    def _quota(self, qui, octets):
        jour = [d for d in _lignes(self.depots) if str(d.get("qui", "")).casefold() == qui.casefold() and _recent(d.get("quand"), days=1)]
        if len(jour) >= 2 * PHOTOS_JOUR or sum(int(d.get("octets") or 0) for d in jour) + len(octets) > OCTETS_JOUR:
            raise Refus(429, "Vous avez envoyé beaucoup de fichiers aujourd’hui. Continuez demain.")

    def recevoir_document(self, octets, mime, qui, admin):
        with self.m.verrou:
            if not admin:
                self._quota(qui, octets)
            r = self.m.document_recevoir(octets, mime)
            _ajouter(self.depots, {"type": "document", "id": secrets.token_hex(8), "quand": maintenant(), "qui": qui, **r, "octets": len(octets)})
            return r

    def recevoir_photo(self, octets: bytes, taille: str, pour: str, qui: str, admin: bool) -> dict:
        m = self.m
        with m.verrou:
            if not admin:
                self._quota(qui, octets)
                # la vignette d'une image qu'on n'a pas envoyée soi-même ne se choisit pas
                if taille == "petite" and not any(d.get("fichier") == pour and str(d.get("qui", "")).casefold() == qui.casefold() for d in _lignes(self.depots)):
                    raise Refus(400, "Envoyez d’abord la grande image.")
            r = m.photo_recevoir(octets, taille, pour)
            _ajouter(self.depots, {"type": "photo", "id": secrets.token_hex(8), "quand": maintenant(), "qui": qui, "fichier": r["fichier"], "taille": taille, "octets": len(octets)})
            return r

    @staticmethod
    def _suites(p, liste) -> list:
        """Celles qui ne tiennent pas sans « p »."""
        nes, r = crees(p), []
        for q in liste:
            if q["id"] != p["id"] and q["qui"] == p["qui"] and employes(q) & nes:
                r.append(q)
                nes |= crees(q)
        return r

    @staticmethod
    def _besoins(choisies, liste) -> list:
        """Celles, encore en attente, sans lesquelles les choisies ne tiennent pas."""
        prises = {p["id"] for p in choisies}
        voulus = {(p["qui"], x) for p in choisies for x in employes(p)}
        r = []
        for q in reversed(liste):
            if q["id"] not in prises and any((q["qui"], x) in voulus for x in crees(q)):
                r.append(q)
                voulus |= {(q["qui"], x) for x in employes(q)}
        return r[::-1]

    def _choisir(self, ids, attente) -> list:
        if not isinstance(ids, list) or not 1 <= len(ids) <= MAXI_ATTENTE_TOUS or not all(isinstance(i, str) for i in ids):
            raise Refus(400, "Il faut dire quelles propositions.")
        choisies = [p for p in attente if p["id"] in set(ids)]
        if len(choisies) != len(set(ids)):
            raise Refus(409, "Cette proposition a déjà été traitée.")
        return choisies

    def _decider(self, liste, decision, qui, nom, mot=None, entrees=None) -> None:
        _ajouter(self.chemin, *[{"type": "decision", "id": f"d-{secrets.token_hex(8)}", "quand": maintenant(), "proposition": p["id"], "qui": qui, "nom": nom,
                                 "decision": decision, "mot": mot, "entree": (entrees or {}).get(p["id"])} for p in liste])

    def retirer(self, ident, avec_suites: bool, qui: str, nom: str) -> dict:
        with self.m.verrou:
            miennes = self.en_attente(qui)
            p = next((x for x in miennes if x["id"] == ident), None)
            if not p:  # celle d'un autre n'existe pas davantage
                raise Refus(404, "Proposition introuvable, ou déjà examinée.")
            suites = self._suites(p, miennes)
            if suites and not avec_suites:
                raise Refus(409, "D’autres propositions en dépendent.", suites=[court(x) for x in suites])
            self._decider([p, *suites], "retiree", qui, nom)
            return {"retirees": [x["id"] for x in [p, *suites]]}

    # --- décider

    def refuser(self, ids, mot, avec_suites: bool, qui: str, nom: str) -> dict:
        self.m._exige_ecriture()
        mot = modifs.T(500)(mot, "mot")
        with self.m.verrou:
            attente = self.en_attente()
            choisies = self._choisir(ids, attente)
            prises = {p["id"] for p in choisies}
            suites = []
            for p in choisies:
                suites += [q for q in self._suites(p, attente) if q["id"] not in prises and q not in suites]
            if suites and not avec_suites:
                raise Refus(409, "D’autres propositions en dépendent.", suites=[court(x) for x in suites])
            self._decider([*choisies, *suites], "refusee", qui, nom, mot)
            return {"refusees": [p["id"] for p in [*choisies, *suites]]}

    @staticmethod
    def _ecarts(g, actuel) -> list:
        """Ce qui a changé depuis que la personne a proposé, là où la proposition écrirait par-dessus."""
        if g.get("neuf"):
            return []
        vu, champs, t = g.get("avant") or {}, g.get("champs"), g["g"]
        if t in ("personne", "union", "nom", "recit"):
            return [{"champ": k, "vu": vu.get(k), "propose": v, "maintenant": actuel.get(k)}
                    for k, v in champs.items() if actuel.get(k) != vu.get(k) and actuel.get(k) != v]
        if t == "enfant":
            change = actuel.get("union") != vu.get("union") and actuel.get("present") != g["present"]
            return [{"champ": "union", "vu": vu.get("union"), "propose": g["union"], "maintenant": actuel.get("union")}] if change else []
        if actuel == vu or (champs is not None and actuel.get("champs") == champs):
            return []
        return [{"champ": "", "vu": vu, "propose": champs, "maintenant": actuel}]

    @staticmethod
    def _retoucher(p, gestes, retouches) -> bool:
        change = False
        for r in retouches:
            if not isinstance(r, dict) or r.get("proposition") != p["id"]:
                continue
            i, c = r.get("i"), r.get("champs")
            if type(i) is not int or not 0 <= i < len(gestes) or not isinstance(c, dict):
                raise Refus(400, "Retouche mal formée.")
            g = gestes[i]
            if not isinstance(g.get("champs"), dict) or set(c) - set(g["champs"]) or set(c) - set(FORMES.get(g["g"], {})) or set(c) & set(LIENS):
                raise Refus(400, "Ce champ ne se retouche pas.")
            for k, v in c.items():
                v = v if v == g["champs"][k] else FORMES[g["g"]][k](v, modifs.LIBELLES.get(k, k))
                if v != g["champs"][k]:
                    g["champs"][k], change = v, True
            obliges = {"document": ("titre", "dit"), "personne": (), "recit": ("titre", "texte"), "honneur": ("quoi",), "souvenir": ("texte", "auteur"), "raison": ("texte",)}.get(g["g"], ())
            if any(k in g["champs"] and not g["champs"][k] for k in obliges) or (g.get("neuf") and g["g"] == "personne" and not (g["champs"].get("prenom") or g["champs"].get("nom"))):
                raise Refus(400, "Il manque un champ qu’on ne peut pas laisser vide.")
        return change

    def accepter(self, ids, avec_suites: bool, remplacer: bool, retouches, qui: str, nom: str) -> dict:
        m = self.m
        m._exige_ecriture()
        if not isinstance(retouches, list):
            raise Refus(400, "Retouche mal formée.")
        with m.verrou:
            m.journal.reparer()
            base, entrees, *_ = m._courant()
            attente = self.en_attente()
            choisies = self._choisir(ids, attente)
            manquantes = self._besoins(choisies, attente)
            if manquantes and not avec_suites:
                raise Refus(409, "Elle dépend d’une proposition encore en attente.", suites=[court(p) for p in manquantes])
            voulues = {p["id"] for p in [*choisies, *manquantes]}
            choisies = [p for p in attente if p["id"] in voulues]

            etat = rejouer(base, entrees)
            touchees, preparees, conflits = set(), [], []
            for p in choisies:
                gestes = copy.deepcopy(p["gestes"])
                modifiee = self._retoucher(p, gestes, retouches)
                faits = []
                for g in gestes:
                    try:
                        libelle = m._libelle(etat, g)
                        avant = etat.remplace(g)
                        actuel = m._avant(g, avant)
                        ecarts = self._ecarts(g, actuel)
                        etat.appliquer(g, touchees)
                    except (Impossible, KeyError, TypeError, ValueError, AttributeError) as x:
                        raison = str(x) if isinstance(x, Impossible) else "Un changement est illisible."
                        raise Refus(409, f"« {p['resume']} » ne peut plus s’appliquer. {raison}", impossible=p["id"])
                    conflits += [{**c, "proposition": p["id"], "objet": libelle or g.get("libelle")} for c in ecarts]
                    if not g.get("neuf") and [a[2] for a in etat.remplace(g)] == [a[2] for a in avant]:
                        continue  # c'est déjà comme proposé
                    g["libelle"], g["avant"] = libelle or m._libelle(etat, g), actuel
                    faits.append(g)
                preparees.append((p, faits, modifiee))
            if conflits and not remplacer:
                raise Refus(409, "L’arbre a changé depuis que cela a été proposé.", conflits=conflits)
            for _, faits, _m in preparees:
                for g in faits:
                    u = g["g"] == "union" and etat.unions.get(g["id"])
                    if u and bool(u["pere"]) + bool(u["mere"]) + len(u["enfants"]) < 2:
                        raise Refus(400, "Une union réunit au moins deux personnes.")
            etat.nettoyer(touchees)
            m._verifier_dates([g for _, faits, _m in preparees for g in faits], etat)

            n, faites = entrees[-1]["n"] if entrees else 0, {}
            for p, faits, modifiee in preparees:
                if faits:
                    n += 1
                    resume = m._resumer(faits) if modifiee else p["resume"]
                    m._noter(n, p["qui"], p["nom"], resume, gestes=faits, proposition=p["id"], approuve={"qui": qui, "nom": nom}, **({"modifiee": True} if modifiee else {}))
                    faites[p["id"]] = n
            self._decider([p for p, _, x in preparees if not x], "acceptee", qui, nom, entrees=faites)
            modifiees = [p for p, _, x in preparees if x]
            if modifiees:
                self._decider(modifiees, "acceptee_modifiee", qui, nom, entrees=faites)
            return {"version": n, "acceptees": [p["id"] for p, _, _ in preparees], "entrees": list(faites.values())}

    # --- les listes

    def pour_auteur(self, qui: str) -> dict:
        with self.m.verrou:
            tout = [(p, e, d) for p, e, d in self.etats() if p["qui"].casefold() == qui.casefold()]
            return {"propositions": [{**court(p), "etat": e, "mot": (d or {}).get("mot"), "decide": (d or {}).get("quand"), "gestes": p["gestes"]}
                                     for p, e, d in reversed(tout[-200:])]}

    def pour_admin(self) -> dict:
        """Ce qui attend, rejoué dans l'ordre pour chaque auteur : ce que vaut l'arbre aujourd'hui, ce qui coince, ce qu'il faut vérifier."""
        m = self.m
        with m.verrou:
            tout = self.etats()
            base, entrees, courant, _ = m._courant()
            cle = (m._cache[0], self._signature())
            if self._revue[0] != cle:
                attente = [p for p, e, _ in tout if e == "attente"]
                sims, r = {}, []
                for p in attente:
                    etat = sims.get(p["qui"]) or sims.setdefault(p["qui"], rejouer(base, entrees))
                    gestes, bloque, touchees = copy.deepcopy(p["gestes"]), None, set()
                    for g in gestes:
                        try:
                            actuel = m._avant(g, etat.remplace(g))
                            ecarts = self._ecarts(g, actuel)
                            etat.appliquer(copy.deepcopy(g), touchees)
                            if ecarts:
                                g["ecarts"] = ecarts
                        except Impossible as x:
                            bloque = str(x)
                        except (KeyError, TypeError, ValueError, AttributeError):
                            bloque = "Un changement est illisible."
                    try:
                        avertissements = m._avertir(p["gestes"], courant, etat) if not bloque else []
                    except (KeyError, TypeError, ValueError, AttributeError):
                        avertissements = []
                    r.append({**court(p), "gestes": gestes, "bloque": bloque, "avertissements": avertissements,
                              "besoins": [x["id"] for x in self._besoins([p], attente)]})
                self._revue = (cle, r)
            decidees = [{**court(p), "etat": e, "mot": (d or {}).get("mot"), "decide": (d or {}).get("quand")} for p, e, d in tout if e != "attente"]
            return {"propositions": self._revue[1], "decidees": decidees[::-1][:30]}
