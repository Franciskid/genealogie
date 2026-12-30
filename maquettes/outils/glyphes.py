#!/usr/bin/env python3
"""Les lettres de la carte, dessinées à partir de Geist : maquettes/carte/polices/<graisse>/<plage>.pbf.

La carte écrit avec des « glyphes » : pour chaque lettre, une petite image qui dit à quelle distance on est de son
bord (format des cartes vectorielles MapLibre). À relancer seulement si la police change :

    python3 -m venv /tmp/v && /tmp/v/bin/pip install fonttools brotli numpy
    /tmp/v/bin/python maquettes/outils/glyphes.py
"""
import io
import math
from pathlib import Path

import numpy as np
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ICI = Path(__file__).resolve().parent.parent
TAILLE, MARGE, RAYON, SEUIL = 24, 3, 8, 0.25  # les conventions de MapLibre : corps 24, marge 3, bord à 192
PLAGES = (0, 256, 1024, 8192)  # latin, latin étendu, cyrillique, ponctuation (’ « » – …)
GRAISSES = {"Geist-Regular": 420, "Geist-SemiBold": 600}


def segments(glyphes, nom, echelle):
    """Le contour en petits segments droits, en pixels."""
    stylo = DecomposingRecordingPen(glyphes)
    glyphes[nom].draw(stylo)
    segs, debut, ici = [], None, None

    def droite(a, b):
        if a != b:
            segs.append((a[0], a[1], b[0], b[1]))

    def courbe(points, pas=8):
        a = points[0]
        for i in range(1, pas + 1):
            t, p = i / pas, list(points)
            while len(p) > 1:
                p = [((1 - t) * u[0] + t * v[0], (1 - t) * u[1] + t * v[1]) for u, v in zip(p, p[1:])]
            droite(a, p[0])
            a = p[0]

    for op, args in stylo.value:
        pts = [(x * echelle, y * echelle) if x is not None else None for x, y in (a if a is not None else (None, None) for a in args)]
        if op == "moveTo":
            debut = ici = pts[0]
        elif op == "lineTo":
            droite(ici, pts[0])
            ici = pts[0]
        elif op == "curveTo":
            courbe([ici, *pts])
            ici = pts[-1]
        elif op == "qCurveTo":  # des quadratiques enchaînées : les points sur la courbe sont au milieu
            controles = pts[:-1]
            fin = pts[-1] or debut
            for i, c in enumerate(controles):
                suite = fin if i == len(controles) - 1 else ((c[0] + controles[i + 1][0]) / 2, (c[1] + controles[i + 1][1]) / 2)
                courbe([ici, c, suite])
                ici = suite
        elif op in ("closePath", "endPath"):
            droite(ici, debut)
            ici = debut
    return np.array(segs, dtype=np.float64)


def champ(segs, x0, y1, l, h):
    """Pour chaque pixel : la distance au contour, négative dedans."""
    xs = x0 - MARGE + np.arange(l) + 0.5
    ys = y1 + MARGE - np.arange(h) - 0.5
    px, py = np.meshgrid(xs, ys)
    px, py = px.ravel()[:, None], py.ravel()[:, None]
    ax, ay, bx, by = segs.T
    dx, dy = bx - ax, by - ay
    t = np.clip(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy), 0, 1)
    d = np.sqrt(((px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2).min(axis=1))
    monte = (ay <= py) & (by > py)
    descend = (ay > py) & (by <= py)
    cote = dx * (py - ay) - (px - ax) * dy
    tours = (monte & (cote > 0)).sum(axis=1) - (descend & (cote < 0)).sum(axis=1)
    d = np.where(tours != 0, -d, d)
    return np.clip(np.round(255 - 255 * (d / RAYON + SEUIL)), 0, 255).astype(np.uint8).tobytes()


def varint(n):
    r = bytearray()
    while True:
        r.append(n & 0x7F | (0x80 if n > 0x7F else 0))
        n >>= 7
        if not n:
            return bytes(r)


def nombre(cle, n):
    return varint(cle << 3) + varint(n)


def octets(cle, b):
    return varint(cle << 3 | 2) + varint(len(b)) + b


signe = lambda n: (n << 1) ^ (n >> 31)


def main():
    variable = io.BytesIO((ICI / "vendor" / "Geist-Variable.woff2").read_bytes())
    for nom, graisse in GRAISSES.items():
        variable.seek(0)
        police = instantiateVariableFont(TTFont(variable), {"wght": graisse})
        echelle = TAILLE / police["head"].unitsPerEm
        montee = round(police["hhea"].ascent * echelle)
        cmap, glyphes, chasses = police.getBestCmap(), police.getGlyphSet(), police["hmtx"]
        dossier = ICI / "carte" / "polices" / nom
        dossier.mkdir(parents=True, exist_ok=True)
        for debut in PLAGES:
            faits = []
            for code in range(debut, debut + 256):
                g = cmap.get(code)
                if g is None:
                    continue
                avance = round(chasses[g][0] * echelle)
                segs = segments(glyphes, g, echelle)
                if not len(segs):
                    faits.append(nombre(1, code) + nombre(3, 0) + nombre(4, 0) + nombre(5, 0) + nombre(6, signe(-montee)) + nombre(7, avance))
                    continue
                x0, x1 = math.floor(segs[:, [0, 2]].min()), math.ceil(segs[:, [0, 2]].max())
                y0, y1 = math.floor(segs[:, [1, 3]].min()), math.ceil(segs[:, [1, 3]].max())
                l, h = x1 - x0, y1 - y0
                faits.append(nombre(1, code) + octets(2, champ(segs, x0, y1, l + 2 * MARGE, h + 2 * MARGE)) + nombre(3, l) + nombre(4, h)
                             + nombre(5, signe(x0)) + nombre(6, signe(y1 - montee)) + nombre(7, avance))
            pile = octets(1, nom.encode()) + octets(2, f"{debut}-{debut + 255}".encode()) + b"".join(octets(3, f) for f in faits)
            (dossier / f"{debut}-{debut + 255}.pbf").write_bytes(octets(1, pile))
            print(nom, f"{debut}-{debut + 255}", len(faits), "lettres")


if __name__ == "__main__":
    main()
