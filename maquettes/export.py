"""La copie à jour : après chaque changement, l'arbre tel qu'on le lit, écrit dans export/ du dossier des
modifications, avec version.json. Un fil à part : personne n'attend. Chaque fichier est remplacé d'un coup."""

from __future__ import annotations

import hashlib
import json
import os
import sys
import threading

import modifs


class Export:
    def __init__(self, m: modifs.Modifs):
        self.m, self.dossier = m, m.dossier / "export"
        self.a_faire, self.arret, self.fil = threading.Event(), threading.Event(), None

    def signaler(self) -> None:
        self.a_faire.set()

    def lancer(self) -> None:
        def veiller():
            while not self.arret.is_set():
                self.a_faire.wait()
                self.a_faire.clear()
                try:
                    self.ecrire()
                except Exception as e:  # disque plein, fichier abîmé : la copie précédente reste entière
                    sys.stderr.write(f"[erreur] export {type(e).__name__}\n")

        self.m.apres_ecriture = self.signaler
        self.signaler()  # au démarrage : les données ont pu être redéployées
        self.fil = threading.Thread(target=veiller, daemon=True)
        self.fil.start()

    def fermer(self) -> None:
        self.arret.set()
        self.a_faire.set()
        if self.fil:
            self.fil.join(5)

    def _remplacer(self, nom: str, octets: bytes) -> None:
        attente = self.dossier / f".{nom}"
        fd = os.open(attente, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "wb") as f:
            f.write(octets)
            f.flush()
            os.fsync(f.fileno())
        os.replace(attente, self.dossier / nom)

    def ecrire(self) -> None:
        self.dossier.mkdir(mode=0o700, exist_ok=True)
        with self.m.verrou:  # une seule version pour tous les fichiers
            documents = {nom: self.m.document(nom)[0] for nom in self.m.FICHIERS}
            version = self.m.version()
        documents = {f"{n}.json": o for n, o in documents.items() if o is not None}
        for nom, octets in documents.items():
            self._remplacer(nom, octets)
        note = {"version": version, "quand": modifs.datetime.now().astimezone().isoformat(timespec="seconds"),
                "fichiers": {n: hashlib.sha256(o).hexdigest() for n, o in documents.items()}}
        self._remplacer("version.json", (json.dumps(note, ensure_ascii=False) + "\n").encode("utf-8"))
        modifs.synchroniser_dossier(self.dossier)
