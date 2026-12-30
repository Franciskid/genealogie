"""Lecture et export GEDCOM (5.5 / 5.5.1 / 7.0) et JSON pour l'application Généalogie.

Aucune dépendance externe : bibliothèque standard Python uniquement.
Transforme un fichier .ged ou .json en {personnes, unions, avertissements}, au format
natif attendu par modifs.py et famille.js, et sait exporter un arbre au format GEDCOM UTF-8.
"""

from __future__ import annotations

from datetime import date
import json
import re
import unicodedata

MOIS_GED = {
    "JAN": 1, "FEB": 2, "MAR": 3, "APR": 4, "MAY": 5, "JUN": 6,
    "JUL": 7, "AUG": 8, "SEP": 9, "OCT": 10, "NOV": 11, "DEC": 12,
}
MOIS_VERS_GED = {v: k for k, v in MOIS_GED.items()}

# Caractères combinants ANSEL les plus fréquents en français (préfixe avant la lettre de base)
_ANSEL_DIACRITIQUES = {
    0xE1: "\u0300",  # grave
    0xE2: "\u0301",  # aigu
    0xE3: "\u0302",  # circonflexe
    0xE4: "\u0303",  # tilde
    0xE8: "\u0308",  # tréma
    0xF0: "\u0327",  # cédille
}
_ANSEL_SPECIAUX = {
    0xA5: "Æ", 0xB5: "æ", 0xA6: "Œ", 0xB6: "œ",
    0xA1: "Ł", 0xB1: "ł", 0xA2: "Ø", 0xB2: "ø",
}


def _slug(s: str) -> str:
    s = unicodedata.normalize("NFD", (s or "").lower().replace("œ", "oe").replace("æ", "ae"))
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")


def _propre(s: str | None, maxi: int = 300) -> str | None:
    if s is None:
        return None
    s = " ".join(str(s).split()).strip()
    return s[:maxi] if s else None


def _texte(s: str | None, maxi: int = 20000) -> str | None:
    if s is None:
        return None
    s = "\n".join(l.rstrip() for l in str(s).replace("\r\n", "\n").replace("\r", "\n").split("\n")).strip()
    return s[:maxi] if s else None


def _decoder_ansel(octets: bytes) -> str:
    out = []
    i, n = 0, len(octets)
    while i < n:
        b = octets[i]
        if b in _ANSEL_DIACRITIQUES and i + 1 < n:
            base = chr(octets[i + 1])
            out.append(unicodedata.normalize("NFC", base + _ANSEL_DIACRITIQUES[b]))
            i += 2
        elif b in _ANSEL_SPECIAUX:
            out.append(_ANSEL_SPECIAUX[b])
            i += 1
        elif b < 0x80:
            out.append(chr(b))
            i += 1
        else:
            out.append(bytes([b]).decode("cp1252", errors="replace"))
            i += 1
    return "".join(out)


def decoder_gedcom(octets: bytes) -> str:
    """Décode un fichier GEDCOM en UTF-8, UTF-16, ANSEL ou Windows-1252/Latin-1."""
    if octets.startswith((b"\xff\xfe", b"\xfe\xff")):
        return octets.decode("utf-16", errors="replace").lstrip("\ufeff")
    if octets.startswith(b"\xef\xbb\xbf"):
        return octets[3:].decode("utf-8", errors="replace")
    entete = octets[:2048].decode("ascii", errors="ignore").upper()
    m = re.search(r"^\s*1\s+CHAR\s+([^\r\n]+)", entete, re.M)
    enc = m.group(1).strip() if m else ""
    if "UTF-8" in enc or "UTF8" in enc:
        return octets.decode("utf-8", errors="replace")
    if "ANSEL" in enc:
        return _decoder_ansel(octets)
    if "ANSI" in enc or "WINDOWS" in enc or "1252" in enc or "LATIN" in enc or "ISO" in enc:
        return octets.decode("cp1252", errors="replace")
    try:
        return octets.decode("utf-8")
    except UnicodeDecodeError:
        return octets.decode("cp1252", errors="replace")


def _date_simple_gedcom(s: str) -> str | None:
    """Convertit une date GEDCOM simple (JJ MMM AAAA, MMM AAAA ou AAAA) en AAAA-MM-JJ / AAAA-MM / AAAA."""
    s = re.sub(r"@#[^@]+@", "", s).strip()
    s = re.sub(r"\s+", " ", s)
    # 12 MAR 1920 ou 2 MAR 1920
    m = re.fullmatch(r"(\d{1,2})\s+([A-Z]{3})\s+(\d{3,4})(?:/\d{1,2})?", s, re.I)
    if m:
        j, mois, an = int(m[1]), MOIS_GED.get(m[2].upper()), int(m[3])
        if mois and 1 <= an <= 2999:
            try:
                date(an, mois, j)
                return f"{an:04d}-{mois:02d}-{j:02d}" if an >= 1000 else f"{an}-{mois:02d}-{j:02d}"
            except ValueError:
                return f"{an:04d}-{mois:02d}" if an >= 1000 else f"{an}-{mois:02d}"
    # MAR 1920
    m = re.fullmatch(r"([A-Z]{3})\s+(\d{3,4})(?:/\d{1,2})?", s, re.I)
    if m:
        mois, an = MOIS_GED.get(m[1].upper()), int(m[2])
        if mois and 1 <= an <= 2999:
            return f"{an:04d}-{mois:02d}" if an >= 1000 else f"{an}-{mois:02d}"
    # 1920-03-12 ou 1920-03 (ISO déjà)
    m = re.fullmatch(r"(\d{3,4})(?:-(\d{2})(?:-(\d{2}))?)?", s)
    if m:
        an = int(m[1])
        if 1 <= an <= 2999:
            if m[3]:
                try:
                    date(an, int(m[2]), int(m[3]))
                    return s
                except ValueError:
                    return f"{m[1]}-{m[2]}" if 1 <= int(m[2]) <= 12 else m[1]
            if m[2]:
                return s if 1 <= int(m[2]) <= 12 else m[1]
            return m[1]
    return None


def convertir_date_gedcom(brut: str | None) -> str | None:
    """Convertit une date GEDCOM vers le format accepté par modifs.intervalle()."""
    if not brut:
        return None
    s = re.sub(r"@#[^@]+@", "", str(brut)).strip()
    s = re.sub(r"\s+", " ", s)
    if not s:
        return None
    u = s.upper()
    # BET ... AND ... ou FROM ... TO ...
    m = re.fullmatch(r"(?:BET|FROM)\s+(.+?)\s+(?:AND|TO)\s+(.+)", u)
    if m:
        a = _date_simple_gedcom(m[1])
        b = _date_simple_gedcom(m[2])
        if a and b:
            ya, yb = int(a.split("-")[0]), int(b.split("-")[0])
            if ya <= yb:
                return f"entre {ya} et {yb}" if ya != yb else str(ya)
    # ABT / EST / CAL
    m = re.fullmatch(r"(?:ABT|EST|CAL|CIRCA|CA\.?)\s+(.+)", u)
    if m:
        d = _date_simple_gedcom(m[1])
        if d:
            return f"vers {d.split('-')[0]}"
    # BEF
    m = re.fullmatch(r"BEF\s+(.+)", u)
    if m:
        d = _date_simple_gedcom(m[1])
        if d:
            return f"avant {d}"
    # AFT
    m = re.fullmatch(r"AFT\s+(.+)", u)
    if m:
        d = _date_simple_gedcom(m[1])
        if d:
            return f"après {d}"
    # Exacte
    d = _date_simple_gedcom(u)
    if d:
        return d
    # Année isolée en secours dans une phrase GEDCOM (ex. "INT 1850 (estimé)")
    m = re.search(r"\b(\d{4})\b", s)
    if m and 500 <= int(m[1]) <= date.today().year + 1:
        return f"vers {m[1]}"
    return None


def _noeud_texte(noeud: dict) -> str:
    """Texte d'un nœud GEDCOM avec ses sous-lignes CONT et CONC."""
    parts = [noeud["val"]] if noeud["val"] else []
    for sub in noeud["enfants"]:
        if sub["tag"] == "CONT":
            parts.append("\n" + sub["val"])
        elif sub["tag"] == "CONC":
            parts.append(sub["val"])
    return "".join(parts).strip()


def _analyser_nom_gedcom(val: str, enfants: list[dict]) -> tuple[str | None, str | None, str | None]:
    """Retourne (prenom, prenoms, nom) depuis un tag NAME GEDCOM."""
    givn = next((e["val"] for e in enfants if e["tag"] == "GIVN" and e["val"]), None)
    surn = next((e["val"] for e in enfants if e["tag"] == "SURN" and e["val"]), None)
    nom = surn
    prenom_brut = givn
    if "/" in val:
        m = re.match(r"^(.*?)/([^/]*)/(.*)$", val)
        if m:
            if not prenom_brut:
                prenom_brut = (m[1] + " " + m[3]).strip()
            if not nom:
                nom = m[2].strip()
    elif not prenom_brut and not nom:
        morceaux = val.strip().split()
        if len(morceaux) >= 2:
            prenom_brut, nom = " ".join(morceaux[:-1]), morceaux[-1]
        elif morceaux:
            prenom_brut = morceaux[0]
    prenom_brut = _propre(prenom_brut, 120)
    nom = _propre(nom, 120)
    prenoms = None
    prenom = prenom_brut
    if prenom_brut and len(prenom_brut.split()) > 1:
        mots = prenom_brut.split()
        # Si plus de 2 prénoms séparés par espace (sans trait d'union), le premier sert de prénom usuel
        if len(mots) >= 3:
            prenom = mots[0]
            prenoms = prenom_brut
    return prenom, prenoms, nom


def _parser_arbre_gedcom(texte: str) -> list[dict]:
    """Transforme les lignes GEDCOM en liste de nœuds de niveau 0."""
    racines: list[dict] = []
    pile: list[dict] = []
    ligne_re = re.compile(r"^\s*(\d+)\s+(?:(@[^@]+@)\s+)?([A-Za-z0-9_]+)(?:\s?(.*))?$")
    for brute in texte.replace("\r\n", "\n").replace("\r", "\n").split("\n"):
        if not brute.strip():
            continue
        m = ligne_re.match(brute)
        if not m:
            continue
        niveau = int(m[1])
        xref = m[2].strip() if m[2] else None
        tag = m[3].upper()
        val = (m[4] or "").rstrip()
        noeud = {"niveau": niveau, "xref": xref, "tag": tag, "val": val, "enfants": []}
        while pile and pile[-1]["niveau"] >= niveau:
            pile.pop()
        if not pile:
            racines.append(noeud)
        else:
            pile[-1]["enfants"].append(noeud)
        pile.append(noeud)
    return racines


def lire_gedcom(octets: bytes) -> dict:
    """Parse un fichier GEDCOM (.ged) et retourne {personnes, unions, avertissements}."""
    texte = decoder_gedcom(octets)
    racines = _parser_arbre_gedcom(texte)
    avertissements: list[str] = []
    if "\ufffd" in texte:
        avertissements.append("Certains caractères du fichier n’ont pas pu être décodés proprement (encodage inhabituel).")

    tags_ignores_lib = {
        "OBJE": "médias/photos",
        "BAPM": "baptêmes",
        "CHR": "baptêmes",
        "BURI": "inhumations",
        "CREM": "crémations",
        "ADOP": "adoptions",
        "NATU": "naturalisations",
        "RELI": "religions",
        "GRAD": "diplômes",
        "RETI": "retraites",
        "WILL": "testaments",
        "TITL": "titres",
        "EVEN": "événements personnalisés",
        "EMIG": "émigrations",
        "IMMI": "immigrations",
        "CENS": "recensements",
        "_MILT": "services militaires",
        "MARC": "contrats de mariage",
        "ENGA": "fiançailles",
        "MAP": "coordonnées géographiques",
        "CAUS": "causes de décès",
        "AGE": "âges sur événements",
        "NPFX": "préfixes de nom",
        "NSFX": "suffixes de nom",
        "REPO": "dépôts d’archives",
        "PUBL": "publications de sources",
    }
    tags_meta = {"CHAN", "RIN", "UID", "_UID", "REFN", "CONT", "CONC"}
    tags_indi_geres = {"NAME", "NICK", "SEX", "BIRT", "DEAT", "OCCU", "RESI", "NOTE", "SOUR", "FAMC", "FAMS"} | tags_meta
    tags_fam_geres = {"HUSB", "WIFE", "CHIL", "MARR", "DIV", "NOTE", "SOUR"} | tags_meta
    sous_geres = {
        "NAME": {"GIVN", "SURN", "NICK"} | tags_meta,
        "BIRT": {"DATE", "PLAC", "SOUR", "NOTE"} | tags_meta,
        "DEAT": {"DATE", "PLAC", "SOUR", "NOTE"} | tags_meta,
        "MARR": {"DATE", "PLAC", "SOUR", "NOTE"} | tags_meta,
        "DIV": {"DATE"} | tags_meta,
        "OCCU": tags_meta,
        "RESI": {"PLAC", "ADDR", "DATE"} | tags_meta,
        "PLAC": tags_meta,
        "ADDR": {"ADR1", "ADR2", "ADR3", "CITY", "STAE", "POST", "CTRY"} | tags_meta,
        "SOUR": {"PAGE", "TITL", "AUTH"} | tags_meta,
        "NOTE": tags_meta,
        "FAMC": {"PEDI"} | tags_meta,
        "FAMS": tags_meta,
    }
    ignores: dict[str, int] = {}
    noms_secondaires = 0
    naissances_secondaires = 0
    deces_secondaires = 0
    mariages_secondaires = 0
    resi_sans_lieu = 0
    pedi_non_bio: dict[str, int] = {}

    def compter_enfants(noeud: dict) -> None:
        autorises = sous_geres.get(noeud["tag"], tags_meta)
        for s in noeud["enfants"]:
            st = s["tag"]
            if st not in autorises:
                cle = f"{noeud['tag']}.{st}" if st in ("DATE", "PLAC", "ADDR", "NOTE", "SOUR") else st
                ignores[cle] = ignores.get(cle, 0) + 1
            elif s["enfants"]:
                compter_enfants(s)

    def compter_ignores(noeuds: list[dict], geres: set[str]) -> None:
        for e in noeuds:
            t = e["tag"]
            if t not in geres:
                ignores[t] = ignores.get(t, 0) + 1
            elif e["enfants"]:
                compter_enfants(e)

    notes_globales: dict[str, str] = {}
    sources_globales: dict[str, str] = {}
    indis_bruts: list[dict] = []
    fams_bruts: list[dict] = []

    for r in racines:
        if r["tag"] == "NOTE" and r["xref"]:
            t = _texte(_noeud_texte(r))
            if t:
                notes_globales[r["xref"]] = t
        elif r["tag"] == "SOUR" and r["xref"]:
            titl = next((_noeud_texte(e) for e in r["enfants"] if e["tag"] == "TITL"), "")
            auth = next((_noeud_texte(e) for e in r["enfants"] if e["tag"] == "AUTH"), "")
            label = " — ".join(x for x in (titl, auth) if x)
            if label:
                sources_globales[r["xref"]] = label[:300]
            compter_enfants(r)
        elif r["tag"] == "INDI" and r["xref"]:
            indis_bruts.append(r)
            compter_ignores(r["enfants"], tags_indi_geres)
        elif r["tag"] == "FAM":
            fams_bruts.append(r)
            compter_ignores(r["enfants"], tags_fam_geres)
        elif r["tag"] == "OBJE":
            ignores["OBJE"] = ignores.get("OBJE", 0) + 1

    if not indis_bruts:
        raise ValueError("Aucune personne (enregistrement INDI) trouvée dans ce fichier GEDCOM.")

    def resoudre_sources(enfants: list[dict]) -> list[dict]:
        res = []
        vus = set()
        for e in enfants:
            if e["tag"] != "SOUR":
                continue
            ref = e["val"].strip()
            titre = sources_globales.get(ref) if ref.startswith("@") and ref.endswith("@") else _propre(_noeud_texte(e), 300)
            page = next((_propre(_noeud_texte(s), 300) for s in e["enfants"] if s["tag"] == "PAGE"), None)
            if titre and (titre, page) not in vus:
                vus.add((titre, page))
                res.append({"titre": titre, **({"dit": page} if page else {})})
        return res[:40]

    def resoudre_notes(enfants: list[dict]) -> str | None:
        morceaux = []
        for e in enfants:
            if e["tag"] != "NOTE":
                continue
            ref = e["val"].strip()
            t = notes_globales.get(ref) if ref.startswith("@") and ref.endswith("@") else _texte(_noeud_texte(e))
            if t:
                morceaux.append(t)
        return _texte("\n\n".join(morceaux)) if morceaux else None

    xref_vers_id: dict[str, str] = {}
    ids_pris: set[str] = set()
    personnes: list[dict] = []

    def _adresse_gedcom(noeud: dict) -> str | None:
        brut = _noeud_texte(noeud) or ""
        segs = {_propre(s, 120).lower() for s in re.split(r"[\r\n,]+", brut) if _propre(s, 120)}
        base = _propre(brut, 240)
        parts: list[str] = [base] if base else []
        post = next((_propre(_noeud_texte(c), 40) for c in noeud["enfants"] if c["tag"] == "POST" and _noeud_texte(c)), None)
        for t in ("ADR1", "ADR2", "ADR3", "POST", "CITY", "STAE", "CTRY"):
            for c in noeud["enfants"]:
                if c["tag"] == t:
                    v = _propre(_noeud_texte(c), 120)
                    if not v:
                        continue
                    vl = v.lower()
                    deja = vl in segs or (t in ("POST", "CITY") and post and any(s.startswith(post.lower() + " ") and s.endswith(" " + vl) for s in segs))
                    if t == "POST" and any(s.startswith(vl + " ") for s in segs):
                        deja = True
                    if not deja and v not in parts:
                        parts.append(v)
                        segs.add(vl)
        return _propre(", ".join(parts), 240) if parts else None

    for r in indis_bruts:
        prenom = prenoms = nom = surnom = sexe = None
        metiers_liste: list[str] = []
        naiss = {"date": None, "lieu": None}
        deces = {"date": None, "lieu": None}
        a_birt = False
        a_deces = False
        adresses: list[dict] = []
        notes_extra: list[str] = []
        noeuds_sources_extra: list[dict] = []

        for e in r["enfants"]:
            tag = e["tag"]
            if tag == "NAME":
                if prenom is None and nom is None:
                    prenom, prenoms, nom = _analyser_nom_gedcom(e["val"], e["enfants"])
                    nick = next((_propre(s["val"], 80) for s in e["enfants"] if s["tag"] == "NICK" and s["val"]), None)
                    if nick:
                        surnom = nick
                else:
                    noms_secondaires += 1
            elif tag == "NICK" and not surnom:
                surnom = _propre(e["val"], 80)
            elif tag == "SEX":
                v = e["val"].strip().upper()
                if v in ("M", "F"):
                    sexe = v
            elif tag == "FAMC":
                for s in e["enfants"]:
                    if s["tag"] == "PEDI":
                        pv = s["val"].strip().lower()
                        if pv and pv != "birth":
                            pedi_non_bio[pv] = pedi_non_bio.get(pv, 0) + 1
            elif tag == "BIRT":
                if a_birt:
                    naissances_secondaires += 1
                    continue
                a_birt = True
                for s in e["enfants"]:
                    if s["tag"] == "DATE" and not naiss["date"]:
                        d = convertir_date_gedcom(s["val"])
                        if d:
                            naiss["date"] = d
                        elif s["val"].strip():
                            avertissements.append(f"Date de naissance ignorée ({r['xref']}) : « {s['val'].strip()[:60]} »")
                    elif s["tag"] == "PLAC" and not naiss["lieu"]:
                        naiss["lieu"] = _propre(s["val"], 240)
                    elif s["tag"] == "SOUR":
                        noeuds_sources_extra.append(s)
                    elif s["tag"] == "NOTE":
                        nt = resoudre_notes([s])
                        if nt:
                            notes_extra.append(nt)
            elif tag == "DEAT":
                if a_deces:
                    deces_secondaires += 1
                    continue
                a_deces = True
                for s in e["enfants"]:
                    if s["tag"] == "DATE" and not deces["date"]:
                        d = convertir_date_gedcom(s["val"])
                        if d:
                            deces["date"] = d
                        elif s["val"].strip():
                            avertissements.append(f"Date de décès ignorée ({r['xref']}) : « {s['val'].strip()[:60]} »")
                    elif s["tag"] == "PLAC" and not deces["lieu"]:
                        deces["lieu"] = _propre(s["val"], 240)
                    elif s["tag"] == "SOUR":
                        noeuds_sources_extra.append(s)
                    elif s["tag"] == "NOTE":
                        nt = resoudre_notes([s])
                        if nt:
                            notes_extra.append(nt)
            elif tag == "OCCU":
                m_val = _propre(_noeud_texte(e), 240)
                if m_val and m_val not in metiers_liste:
                    metiers_liste.append(m_val)
            elif tag == "RESI":
                lieu = next((_propre(s["val"], 240) for s in e["enfants"] if s["tag"] == "PLAC" and s["val"]), None)
                addr = next((a for s in e["enfants"] if s["tag"] == "ADDR" for a in [_adresse_gedcom(s)] if a), None)
                d_brut = next((s["val"] for s in e["enfants"] if s["tag"] == "DATE" and s["val"]), None)
                d = convertir_date_gedcom(d_brut) if d_brut else None
                if d_brut and d_brut.strip() and not d:
                    avertissements.append(f"Date de résidence ignorée ({r['xref']}) : « {d_brut.strip()[:60]} »")
                if lieu or addr:
                    adresses.append({"lieu": lieu, "adresse": addr, "date": d, "note": None})
                else:
                    resi_sans_lieu += 1

        metier = _propre(", ".join(metiers_liste), 240) if metiers_liste else None

        if not prenom and not nom:
            prenom = "Inconnu"
            avertissements.append(f"Personne sans nom ({r['xref']}), enregistrée comme « Inconnu ».")

        an = (naiss["date"] or "").split("-")[0] if naiss["date"] and re.match(r"^\d{3,4}", naiss["date"]) else ""
        racine = _slug("-".join(x for x in (prenom, nom, an) if x))[:70] or _slug(r["xref"]) or "personne"
        pid, n = racine, 1
        while pid in ids_pris:
            n += 1
            pid = f"{racine}-{n}"
        ids_pris.add(pid)
        xref_vers_id[r["xref"]] = pid

        notes = resoudre_notes(r["enfants"])
        if notes_extra:
            notes = _texte("\n\n".join(x for x in (notes, *notes_extra) if x))

        fiche = {
            "id": pid,
            "prenom": prenom,
            "prenoms": prenoms,
            "nom": nom,
            "sexe": sexe,
            "naissance": naiss,
            "deces": deces,
            "metier": metier,
            "vivant": False if (a_deces or deces["date"] or deces["lieu"]) else None,
            "confiance": "probable",
            "sources": resoudre_sources(r["enfants"] + noeuds_sources_extra),
            "notes": notes,
        }
        if surnom:
            fiche["surnom"] = surnom
        if adresses:
            fiche["adresses"] = adresses[:30]
        personnes.append(fiche)

    unions: list[dict] = []
    enfant_de: set[str] = set()
    uids_pris: set[str] = set()

    for idx, r in enumerate(fams_bruts, 1):
        pere = mere = date_m = lieu_m = divorce = None
        a_marr = False
        enfants_ids: list[str] = []
        fam_sources_extra: list[dict] = []
        fam_notes_extra: list[str] = []
        for e in r["enfants"]:
            tag = e["tag"]
            if tag == "HUSB" and not pere:
                pere = xref_vers_id.get(e["val"].strip())
            elif tag == "WIFE" and not mere:
                mere = xref_vers_id.get(e["val"].strip())
            elif tag == "CHIL":
                cid = xref_vers_id.get(e["val"].strip())
                if cid and cid not in enfants_ids and cid != pere and cid != mere:
                    if cid in enfant_de:
                        avertissements.append(f"Enfant rattaché à plusieurs familles ignoré en doublon ({cid}).")
                    else:
                        enfants_ids.append(cid)
                        enfant_de.add(cid)
            elif tag == "MARR":
                if a_marr:
                    mariages_secondaires += 1
                    continue
                a_marr = True
                for s in e["enfants"]:
                    if s["tag"] == "DATE" and not date_m:
                        d = convertir_date_gedcom(s["val"])
                        if d:
                            date_m = d
                        elif s["val"].strip():
                            avertissements.append(f"Date de mariage ignorée : « {s['val'].strip()[:60]} »")
                    elif s["tag"] == "PLAC" and not lieu_m:
                        lieu_m = _propre(s["val"], 240)
                    elif s["tag"] == "SOUR":
                        fam_sources_extra.append(s)
                    elif s["tag"] == "NOTE":
                        nt = resoudre_notes([s])
                        if nt:
                            fam_notes_extra.append(nt)
            elif tag == "DIV":
                d_brut = next((s["val"] for s in e["enfants"] if s["tag"] == "DATE" and s["val"]), None)
                divorce = convertir_date_gedcom(d_brut) or "oui"

        if pere and pere == mere:
            mere = None
        if (1 if pere else 0) + (1 if mere else 0) + len(enfants_ids) < 2:
            continue

        uid = f"ug-{idx}"
        while uid in uids_pris or uid in ids_pris:
            idx += 1
            uid = f"ug-{idx}"
        uids_pris.add(uid)

        union = {
            "id": uid,
            "pere": pere,
            "mere": mere,
            "date": date_m,
            "lieu": lieu_m,
            "enfants": enfants_ids,
            "confiance": "probable",
            "sources": resoudre_sources(r["enfants"] + fam_sources_extra),
        }
        if divorce:
            union["divorce"] = divorce
        notes = resoudre_notes(r["enfants"])
        if fam_notes_extra:
            notes = _texte("\n\n".join(x for x in (notes, *fam_notes_extra) if x))
        if notes:
            union["notes"] = notes
        unions.append(union)

    resume_ignores = []
    if pedi_non_bio:
        total_pedi = sum(pedi_non_bio.values())
        types_p = ", ".join(sorted(pedi_non_bio))
        resume_ignores.append(
            f"{total_pedi} lien{'s' if total_pedi > 1 else ''} parent-enfant non biologique{'s' if total_pedi > 1 else ''} "
            f"(PEDI {types_p}) importé{'s' if total_pedi > 1 else ''} comme filiation ordinaire."
        )
    if noms_secondaires:
        resume_ignores.append(
            f"{noms_secondaires} nom{'s' if noms_secondaires > 1 else ''} secondaire{'s' if noms_secondaires > 1 else ''} (NAME) non importé{'s' if noms_secondaires > 1 else ''}."
        )
    if naissances_secondaires:
        resume_ignores.append(
            f"{naissances_secondaires} seconde{'s' if naissances_secondaires > 1 else ''} naissance{'s' if naissances_secondaires > 1 else ''} (BIRT) non importée{'s' if naissances_secondaires > 1 else ''}."
        )
    if deces_secondaires:
        resume_ignores.append(
            f"{deces_secondaires} second{'s' if deces_secondaires > 1 else ''} décès (DEAT) non importé{'s' if deces_secondaires > 1 else ''}."
        )
    if mariages_secondaires:
        resume_ignores.append(
            f"{mariages_secondaires} second{'s' if mariages_secondaires > 1 else ''} mariage{'s' if mariages_secondaires > 1 else ''} (MARR) non importé{'s' if mariages_secondaires > 1 else ''}."
        )
    if resi_sans_lieu:
        resume_ignores.append(
            f"{resi_sans_lieu} résidence{'s' if resi_sans_lieu > 1 else ''} (RESI) sans lieu ni adresse ignorée{'s' if resi_sans_lieu > 1 else ''}."
        )
    for tag, n in sorted(ignores.items(), key=lambda kv: (-kv[1], kv[0])):
        lib = tags_ignores_lib.get(tag)
        desc = f"{tag} ({lib})" if lib else tag
        resume_ignores.append(f"{n} balise{'s' if n > 1 else ''} {desc} non importée{'s' if n > 1 else ''}.")
    return {"personnes": personnes, "unions": unions, "avertissements": (resume_ignores + avertissements)[:50]}


def lire_json(octets: bytes) -> dict:
    """Valide et normalise un fichier JSON ({personnes, unions} ou liste de personnes)."""
    try:
        brut = json.loads(octets.decode("utf-8-sig"))
    except (UnicodeDecodeError, ValueError) as e:
        raise ValueError(f"Fichier JSON illisible : {e}") from e

    if isinstance(brut, list):
        brut = {"personnes": brut, "unions": []}
    if not isinstance(brut, dict) or not isinstance(brut.get("personnes"), list):
        raise ValueError("Le fichier JSON doit contenir une clé « personnes » (liste).")

    avertissements: list[str] = []
    personnes: list[dict] = []
    ids_pris: set[str] = set()
    corresp: dict[str, str] = {}

    for i, x in enumerate(brut["personnes"], 1):
        if not isinstance(x, dict):
            avertissements.append(f"Entrée n° {i} ignorée (objet attendu).")
            continue
        prenom = _propre(x.get("prenom"), 120)
        nom = _propre(x.get("nom"), 120)
        if not prenom and not nom:
            avertissements.append(f"Personne n° {i} sans nom ni prénom ignorée.")
            continue
        ancien_id = str(x.get("id") or "").strip()
        racine = _slug(ancien_id) if ancien_id else _slug(f"{prenom or ''}-{nom or ''}") or f"p-{i}"
        racine = racine[:80] or f"p-{i}"
        pid, n = racine, 1
        while pid in ids_pris:
            n += 1
            pid = f"{racine}-{n}"
        ids_pris.add(pid)
        if ancien_id:
            corresp[ancien_id] = pid

        naiss = x.get("naissance") if isinstance(x.get("naissance"), dict) else {}
        deces = x.get("deces") if isinstance(x.get("deces"), dict) else {}
        sexe = x.get("sexe") if x.get("sexe") in ("M", "F") else None
        vivant = x.get("vivant") if isinstance(x.get("vivant"), bool) else None
        conf = x.get("confiance") if x.get("confiance") in ("sure", "probable", "possible") else "probable"

        fiche = {
            "id": pid,
            "prenom": prenom,
            "prenoms": _propre(x.get("prenoms"), 200),
            "nom": nom,
            "sexe": sexe,
            "naissance": {"date": _propre(naiss.get("date"), 40), "lieu": _propre(naiss.get("lieu"), 240)},
            "deces": {"date": _propre(deces.get("date"), 40), "lieu": _propre(deces.get("lieu"), 240)},
            "metier": _propre(x.get("metier"), 240),
            "vivant": vivant,
            "confiance": conf,
            "sources": x.get("sources") if isinstance(x.get("sources"), list) else [],
            "notes": _texte(x.get("notes")),
        }
        if x.get("surnom"):
            fiche["surnom"] = _propre(x.get("surnom"), 80)
        if x.get("biographie"):
            fiche["biographie"] = _texte(x.get("biographie"))
        if isinstance(x.get("adresses"), list) and x["adresses"]:
            fiche["adresses"] = x["adresses"][:30]
        personnes.append(fiche)

    if not personnes:
        raise ValueError("Aucune personne valide trouvée dans ce fichier JSON.")

    unions_brutes = brut.get("unions")
    if unions_brutes is not None and not isinstance(unions_brutes, list):
        raise ValueError("La clé « unions » du fichier JSON doit être une liste.")

    unions: list[dict] = []
    enfant_de: set[str] = set()
    uids_pris: set[str] = set()
    for idx, u in enumerate(unions_brutes or [], 1):
        if not isinstance(u, dict):
            continue
        pere = corresp.get(str(u.get("pere") or "")) if u.get("pere") else None
        mere = corresp.get(str(u.get("mere") or "")) if u.get("mere") else None
        if pere and pere == mere:
            mere = None
        enfants_bruts = u.get("enfants")
        if enfants_bruts is not None and not isinstance(enfants_bruts, list):
            avertissements.append(f"Union n° {idx} : liste d’enfants invalide ignorée.")
            enfants_bruts = []
        enfants = []
        for e in (enfants_bruts or []):
            cid = corresp.get(str(e))
            if cid and cid not in enfants and cid not in enfant_de and cid != pere and cid != mere:
                enfants.append(cid)
                enfant_de.add(cid)
        if (1 if pere else 0) + (1 if mere else 0) + len(enfants) < 2:
            continue
        racine = _slug(str(u.get("id") or ""))[:60] or f"uj-{idx}"
        uid, n = racine, 1
        while uid in uids_pris or uid in ids_pris:
            n += 1
            uid = f"{racine}-{n}"
        uids_pris.add(uid)
        item = {
            "id": uid,
            "pere": pere,
            "mere": mere,
            "date": _propre(u.get("date"), 40),
            "lieu": _propre(u.get("lieu"), 240),
            "enfants": enfants,
            "confiance": u.get("confiance") if u.get("confiance") in ("sure", "probable", "possible") else "probable",
            "sources": u.get("sources") if isinstance(u.get("sources"), list) else [],
        }
        if u.get("divorce"):
            item["divorce"] = _propre(u.get("divorce"), 40)
        if u.get("notes"):
            item["notes"] = _texte(u.get("notes"))
        unions.append(item)

    return {"personnes": personnes, "unions": unions, "avertissements": avertissements[:50]}


# ---------------------------------------------------------------- Export GEDCOM

def _date_vers_gedcom(s: str | None) -> str | None:
    if not s:
        return None
    s = str(s).strip()
    m = re.fullmatch(r"(\d{3,4})-(\d{2})-(\d{2})", s)
    if m:
        mois = MOIS_VERS_GED.get(int(m[2]))
        return f"{int(m[3])} {mois} {m[1]}" if mois else m[1]
    m = re.fullmatch(r"(\d{3,4})-(\d{2})", s)
    if m:
        mois = MOIS_VERS_GED.get(int(m[2]))
        return f"{mois} {m[1]}" if mois else m[1]
    m = re.fullmatch(r"\d{3,4}", s)
    if m:
        return s
    m = re.fullmatch(r"vers\s+(\d{3,4})", s, re.I)
    if m:
        return f"ABT {m[1]}"
    m = re.fullmatch(r"avant\s+(.+)", s, re.I)
    if m:
        d = _date_vers_gedcom(m[1])
        return f"BEF {d}" if d else None
    m = re.fullmatch(r"apr[èe]s\s+(.+)", s, re.I)
    if m:
        d = _date_vers_gedcom(m[1])
        return f"AFT {d}" if d else None
    m = re.fullmatch(r"entre\s+(\d{3,4})\s+et\s+(\d{3,4})", s, re.I)
    if m:
        return f"BET {m[1]} AND {m[2]}"
    return None


def _lignes_note(niveau: int, tag: str, texte: str) -> list[str]:
    lignes_brutes = texte.replace("\r\n", "\n").replace("\r", "\n").split("\n")
    out = []
    for idx, l in enumerate(lignes_brutes):
        t = tag if idx == 0 else "CONT"
        niv = niveau if idx == 0 else niveau + 1
        # Découpe les très longues lignes avec CONC (limite GEDCOM 248 caractères)
        morceau = l[:200]
        out.append(f"{niv} {t} {morceau}" if morceau else f"{niv} {t}")
        reste = l[200:]
        while reste:
            out.append(f"{niveau + 1} CONC {reste[:200]}")
            reste = reste[200:]
    return out


def _lignes_sources(sources: list | None) -> list[str]:
    out: list[str] = []
    for s in sources or []:
        if isinstance(s, str):
            t = _propre(s, 300)
            if t:
                out.append(f"1 SOUR {t}")
        elif isinstance(s, dict):
            titre = _propre(s.get("titre"), 300)
            if titre:
                out.append(f"1 SOUR {titre}")
                dit = _propre(s.get("dit"), 300)
                if dit:
                    out.append(f"2 PAGE {dit}")
    return out


def exporter_gedcom(famille: dict) -> bytes:
    """Exporte un document famille {personnes, unions} au format GEDCOM 5.5.1 UTF-8."""
    personnes = famille.get("personnes") or []
    unions = famille.get("unions") or []

    id_vers_indi = {p["id"]: f"@I{i}@" for i, p in enumerate(personnes, 1)}
    uid_vers_fam = {u["id"]: f"@F{i}@" for i, u in enumerate(unions, 1)}

    fams_par_p: dict[str, list[str]] = {}
    famc_par_p: dict[str, str] = {}
    for u in unions:
        fx = uid_vers_fam[u["id"]]
        for k in ("pere", "mere"):
            if u.get(k) in id_vers_indi:
                fams_par_p.setdefault(u[k], []).append(fx)
        for c in u.get("enfants") or []:
            if c in id_vers_indi and c not in famc_par_p:
                famc_par_p[c] = fx

    out = [
        "0 HEAD",
        "1 SOUR Genealogie",
        "2 NAME Genealogie",
        "1 GEDC",
        "2 VERS 5.5.1",
        "2 FORM LINEAGE-LINKED",
        "1 CHAR UTF-8",
    ]

    for p in personnes:
        ix = id_vers_indi[p["id"]]
        out.append(f"0 {ix} INDI")
        prenom = p.get("prenoms") or p.get("prenom") or ""
        nom = p.get("nom") or ""
        out.append(f"1 NAME {prenom} /{nom}/".strip())
        if prenom:
            out.append(f"2 GIVN {prenom}")
        if nom:
            out.append(f"2 SURN {nom}")
        if p.get("surnom"):
            out.append(f"2 NICK {p['surnom']}")
        if p.get("sexe") in ("M", "F"):
            out.append(f"1 SEX {p['sexe']}")
        naiss = p.get("naissance") or {}
        if naiss.get("date") or naiss.get("lieu"):
            out.append("1 BIRT")
            d = _date_vers_gedcom(naiss.get("date"))
            if d:
                out.append(f"2 DATE {d}")
            if naiss.get("lieu"):
                out.append(f"2 PLAC {naiss['lieu']}")
        deces = p.get("deces") or {}
        if deces.get("date") or deces.get("lieu") or p.get("vivant") is False:
            out.append("1 DEAT" + (" Y" if not (deces.get("date") or deces.get("lieu")) else ""))
            d = _date_vers_gedcom(deces.get("date"))
            if d:
                out.append(f"2 DATE {d}")
            if deces.get("lieu"):
                out.append(f"2 PLAC {deces['lieu']}")
        if p.get("metier"):
            out.append(f"1 OCCU {p['metier']}")
        for a in p.get("adresses") or []:
            if not isinstance(a, dict):
                continue
            if a.get("lieu") or a.get("adresse"):
                out.append("1 RESI")
                d = _date_vers_gedcom(a.get("date"))
                if d:
                    out.append(f"2 DATE {d}")
                if a.get("lieu"):
                    out.append(f"2 PLAC {a['lieu']}")
                if a.get("adresse"):
                    out.append(f"2 ADDR {a['adresse']}")
        notes_p = "\n\n".join(x for x in (p.get("notes"), p.get("biographie")) if x)
        if notes_p:
            out.extend(_lignes_note(1, "NOTE", notes_p))
        out.extend(_lignes_sources(p.get("sources")))
        for fx in fams_par_p.get(p["id"], []):
            out.append(f"1 FAMS {fx}")
        if p["id"] in famc_par_p:
            out.append(f"1 FAMC {famc_par_p[p['id']]}")

    for u in unions:
        fx = uid_vers_fam[u["id"]]
        out.append(f"0 {fx} FAM")
        if u.get("pere") in id_vers_indi:
            out.append(f"1 HUSB {id_vers_indi[u['pere']]}")
        if u.get("mere") in id_vers_indi:
            out.append(f"1 WIFE {id_vers_indi[u['mere']]}")
        for c in u.get("enfants") or []:
            if c in id_vers_indi:
                out.append(f"1 CHIL {id_vers_indi[c]}")
        if u.get("date") or u.get("lieu"):
            out.append("1 MARR")
            d = _date_vers_gedcom(u.get("date"))
            if d:
                out.append(f"2 DATE {d}")
            if u.get("lieu"):
                out.append(f"2 PLAC {u['lieu']}")
        if u.get("divorce"):
            out.append("1 DIV" + (" Y" if u["divorce"] == "oui" else ""))
            if u["divorce"] != "oui":
                d = _date_vers_gedcom(u["divorce"])
                if d:
                    out.append(f"2 DATE {d}")
        if u.get("notes"):
            out.extend(_lignes_note(1, "NOTE", u["notes"]))
        out.extend(_lignes_sources(u.get("sources")))

    out.append("0 TRLR")
    return ("\n".join(out) + "\n").encode("utf-8")
