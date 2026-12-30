#!/usr/bin/env bash
# Découpe les fonds de carte dans la carte publique de Protomaps (données © OpenStreetMap).
#
#   ./scripts/cartes.sh                     le monde de loin, l'Europe à mi-distance, la France en détail (environ 6 Go)
#   ./scripts/cartes.sh --voir              dit seulement ce qui serait téléchargé, et combien
#
# Relancer reprend là où ça s'est arrêté : un fichier fini n'est pas retéléchargé, et la France se télécharge
# niveau par niveau avant d'être réunie. Pour repartir d'une carte plus récente, vider le dossier.
#
# Réglages (variables d'environnement) :
#   DEST            dossier des cartes (défaut : <projet>/cartes, celui que le serveur lit ; voir GENEALOGIE_CARTES)
#   BUILD           jour de la carte Protomaps, 20261223 (défaut : la plus récente)
#   MONDE_ZOOM      détail maximal du monde (défaut 6 ; vide : pas de fichier)
#   EUROPE          emprise ouest,sud,est,nord ; EUROPE_ZOOM (défaut 9 ; vide : pas de fichier)
#   FRANCE          emprise, ou « contour » : la métropole et la Corse au plus juste ; FRANCE_ZOOM (défaut 15 ; vide : pas de fichier)
#   ZONES           autres endroits en détail : « nom:ouest,sud,est,nord nom:ouest,sud,est,nord »
#   PMTILES         la commande pmtiles (sinon celle du PATH, sinon la version officielle est téléchargée)
set -euo pipefail
cd "$(dirname "$0")/.."

DEST=${DEST:-$PWD/cartes}
MONDE_ZOOM=${MONDE_ZOOM-6}
EUROPE=${EUROPE:--12,34,42,62}
EUROPE_ZOOM=${EUROPE_ZOOM-9}
FRANCE=${FRANCE:-contour}
FRANCE_ZOOM=${FRANCE_ZOOM-15}
ZONES=${ZONES:-}
VERSION_CLI=1.31.2
VOIR=; [ "${1:-}" = --voir ] && VOIR=1
mkdir -p "$DEST/.morceaux"

dire() { printf '%s\n' "$*" >&2; }
taille() { du -h "$1" | cut -f1; }

# La commande pmtiles, de la page officielle des versions.
if [ -z "${PMTILES:-}" ]; then
  if command -v pmtiles >/dev/null 2>&1; then PMTILES=pmtiles; else
    PMTILES=$DEST/.morceaux/pmtiles
    if [ ! -x "$PMTILES" ]; then
      case "$(uname -s)-$(uname -m)" in
        Linux-x86_64) f=go-pmtiles_${VERSION_CLI}_Linux_x86_64.tar.gz ;;
        Linux-aarch64|Linux-arm64) f=go-pmtiles_${VERSION_CLI}_Linux_arm64.tar.gz ;;
        Darwin-arm64) f=go-pmtiles-${VERSION_CLI}_Darwin_arm64.zip ;;
        Darwin-x86_64) f=go-pmtiles-${VERSION_CLI}_Darwin_x86_64.zip ;;
        *) dire "Installer pmtiles à la main : https://github.com/protomaps/go-pmtiles/releases"; exit 1 ;;
      esac
      dire "Téléchargement de pmtiles ${VERSION_CLI}…"
      curl -fSL --retry 3 -o "$DEST/.morceaux/$f" "https://github.com/protomaps/go-pmtiles/releases/download/v${VERSION_CLI}/$f"
      case $f in *.zip) unzip -oq "$DEST/.morceaux/$f" pmtiles -d "$DEST/.morceaux" ;; *) tar xzf "$DEST/.morceaux/$f" -C "$DEST/.morceaux" pmtiles ;; esac
      rm "$DEST/.morceaux/$f"; chmod +x "$PMTILES"
    fi
  fi
fi

# La carte du jour : la même pour tous les fichiers, même si l'on reprend un autre jour.
if [ -z "${BUILD:-}" ] && [ -f "$DEST/.morceaux/build" ]; then BUILD=$(cat "$DEST/.morceaux/build"); fi
if [ -z "${BUILD:-}" ]; then
  for i in 1 2 3 4 5 6 7 8 9; do
    j=$(date -u -d "-$i day" +%Y%m%d 2>/dev/null || date -u -v-"$i"d +%Y%m%d)
    if curl -fsI --retry 2 "https://build.protomaps.com/$j.pmtiles" >/dev/null; then BUILD=$j; break; fi
  done
fi
[ -n "${BUILD:-}" ] || { dire "Aucune carte récente sur build.protomaps.com. Donner BUILD=AAAAMMJJ."; exit 1; }
SOURCE=https://build.protomaps.com/$BUILD.pmtiles
[ -n "$VOIR" ] || echo "$BUILD" > "$DEST/.morceaux/build"
dire "Carte du $BUILD, vers $DEST"

# Le contour de la métropole, large de quelques kilomètres : l'emprise rectangulaire prendrait la moitié des voisins (10 Go au lieu de 5).
CONTOUR=$DEST/.morceaux/france.geojson
cat > "$CONTOUR" <<'GEO'
{"type":"MultiPolygon","coordinates":[[[[2.5,51.15],[1.5,50.9],[1.45,50.1],[0.0,49.75],[-1.35,49.75],[-2.0,49.75],[-1.9,48.75],[-3.1,48.9],[-4.85,48.75],[-5.2,48.35],[-4.4,47.75],[-3.2,47.55],[-3.3,47.25],[-2.4,46.95],[-2.35,46.45],[-1.6,46.2],[-1.3,45.7],[-1.45,43.55],[-1.85,43.35],[-1.3,43.0],[-0.3,42.75],[0.7,42.65],[1.8,42.4],[3.2,42.4],[3.2,43.15],[4.0,43.45],[5.0,43.25],[6.2,42.95],[6.9,43.35],[7.6,43.72],[7.75,44.1],[7.05,44.25],[7.15,45.0],[6.75,45.2],[7.1,45.95],[6.8,46.45],[6.0,46.15],[6.1,46.6],[7.05,47.35],[7.65,47.55],[7.65,48.1],[8.25,48.98],[6.35,49.5],[5.9,49.55],[4.85,49.8],[4.8,50.18],[4.15,50.0],[2.9,50.75],[2.5,51.15]]],[[[8.5,42.0],[9.2,41.3],[9.6,41.9],[9.55,42.9],[9.3,43.05],[8.55,42.4],[8.5,42.0]]]]}
GEO

# un fichier : nom, zoom de départ, zoom maximal, puis l'emprise (--bbox=… ou --region=…)
extraire() {
  local cible=$1 z0=$2 z1=$3; shift 3
  if [ -f "$cible" ]; then dire "  déjà là : ${cible#"$DEST"/} ($(taille "$cible"))"; return; fi
  if [ -n "$VOIR" ]; then dire "  ${cible#"$DEST"/}, niveaux $z0 à $z1 :"; "$PMTILES" extract "$SOURCE" "$cible.essai" --minzoom="$z0" --maxzoom="$z1" "$@" --dry-run 2>&1 | grep -o 'archive size of .*' >&2 || true; return; fi
  dire "  ${cible#"$DEST"/}, niveaux ${z0} à ${z1}…"
  local essai
  for essai in 1 2 3; do
    rm -f "$cible.partiel"
    if "$PMTILES" extract "$SOURCE" "$cible.partiel" --minzoom="$z0" --maxzoom="$z1" --download-threads=8 "$@"; then mv "$cible.partiel" "$cible"; dire "  fini : ${cible#"$DEST"/} ($(taille "$cible"))"; return; fi
    dire "  coupé, on recommence ($essai sur 3)"; sleep 5
  done
  dire "Impossible de découper ${cible#"$DEST"/}. Relancer la commande reprendra ici."; exit 1
}

# Une grande emprise, niveau par niveau : une coupure ne fait perdre qu'un niveau. Les niveaux ne se recouvrent pas, pmtiles les réunit.
reunir() {
  local nom=$1 z0=$2 z1=$3; shift 3
  if [ -f "$DEST/$nom.pmtiles" ]; then dire "  déjà là : $nom.pmtiles ($(taille "$DEST/$nom.pmtiles"))"; return; fi
  local bas=$(( z1 - 2 )) morceaux=() z
  if [ "$bas" -le "$z0" ]; then extraire "$DEST/$nom.pmtiles" "$z0" "$z1" "$@"; return; fi
  extraire "$DEST/.morceaux/$nom-$z0.pmtiles" "$z0" "$bas" "$@"; morceaux+=("$DEST/.morceaux/$nom-$z0.pmtiles")
  for (( z = bas + 1; z <= z1; z++ )); do extraire "$DEST/.morceaux/$nom-$z.pmtiles" "$z" "$z" "$@"; morceaux+=("$DEST/.morceaux/$nom-$z.pmtiles"); done
  [ -n "$VOIR" ] && return
  dire "  réunion de $nom.pmtiles…"
  rm -f "$DEST/$nom.partiel.pmtiles"
  "$PMTILES" merge "${morceaux[@]}" "$DEST/$nom.partiel.pmtiles"
  mv "$DEST/$nom.partiel.pmtiles" "$DEST/$nom.pmtiles"; rm -f "${morceaux[@]}"
  dire "  fini : $nom.pmtiles ($(taille "$DEST/$nom.pmtiles"))"
}

LISTE=()   # « nom|zoom de départ|zoom maximal|emprise » : ce que l'application empilera, du plus grossier au plus fin
SUIVANT=0
if [ -n "$MONDE_ZOOM" ]; then extraire "$DEST/monde.pmtiles" 0 "$MONDE_ZOOM" --bbox=-180,-85,180,85; LISTE+=("monde|0|$MONDE_ZOOM|-180,-85,180,85"); SUIVANT=$(( MONDE_ZOOM + 1 )); fi
if [ -n "$EUROPE_ZOOM" ]; then reunir europe "$SUIVANT" "$EUROPE_ZOOM" --bbox="$EUROPE"; LISTE+=("europe|$SUIVANT|$EUROPE_ZOOM|$EUROPE"); SUIVANT=$(( EUROPE_ZOOM + 1 )); fi
if [ -n "$FRANCE_ZOOM" ]; then
  if [ "$FRANCE" = contour ]; then reunir france "$SUIVANT" "$FRANCE_ZOOM" --region="$CONTOUR"; else reunir france "$SUIVANT" "$FRANCE_ZOOM" --bbox="$FRANCE"; fi
  LISTE+=("france|$SUIVANT|$FRANCE_ZOOM|$FRANCE"); SUIVANT=$(( FRANCE_ZOOM < 10 ? FRANCE_ZOOM + 1 : 10 ))
fi
for zone in $ZONES; do
  nom=${zone%%:*}; emprise=${zone#*:}; z=$(( SUIVANT > 15 ? 15 : SUIVANT ))
  extraire "$DEST/$nom.pmtiles" "$z" 15 --bbox="$emprise"; LISTE+=("$nom|$z|15|$emprise")
done

if [ -n "$VOIR" ]; then rm -f "$DEST"/*.essai; exit 0; fi

# L'index que l'application lit : les fichiers présents, leurs niveaux et leur emprise.
python3 - "$DEST" "$BUILD" "$CONTOUR" "${LISTE[@]}" <<'PY'
import json, os, sys
dest, build, contour, *liste = sys.argv[1:]
fonds = []
for ligne in liste:
    nom, z0, z1, emprise = ligne.split("|")
    fond = {"fichier": f"{nom}.pmtiles", "minzoom": int(z0), "maxzoom": int(z1)}
    if emprise == "contour":
        fond["zone"] = json.load(open(contour))
        points = [p for poly in fond["zone"]["coordinates"] for anneau in poly for p in anneau]
        fond["bbox"] = [min(p[0] for p in points), min(p[1] for p in points), max(p[0] for p in points), max(p[1] for p in points)]
    else:
        fond["bbox"] = [float(x) for x in emprise.split(",")]
    fonds.append(fond)
with open(os.path.join(dest, "index.json.partiel"), "w") as f:
    json.dump({"build": build, "fonds": fonds}, f, separators=(",", ":"))
os.replace(os.path.join(dest, "index.json.partiel"), os.path.join(dest, "index.json"))
PY
rm -f "$CONTOUR"

# Les communes de France avec leur centre (geo.api.gouv.fr, en entier) : l'application y cherche un lieu ajouté depuis le site.
if [ ! -f "$DEST/communes.json" ]; then
  dire "  communes.json…"
  python3 - "$DEST" <<'PY'
import json, os, sys, urllib.request
lire = lambda u: json.load(urllib.request.urlopen(u, timeout=120))
api, dest = "https://geo.api.gouv.fr", sys.argv[1]
deps = {d["code"]: d["nom"] for d in lire(f"{api}/departements?fields=nom,code")}
l = [[c["nom"], c["code"], c["codeDepartement"], deps.get(c["codeDepartement"], ""), round(c["centre"]["coordinates"][1], 4), round(c["centre"]["coordinates"][0], 4), c.get("population") or 0]
     for c in lire(f"{api}/communes?fields=nom,code,centre,codeDepartement,population&format=json") if c.get("centre") and c.get("codeDepartement")]
with open(os.path.join(dest, "communes.json.partiel"), "w") as f:
    json.dump(l, f, ensure_ascii=False, separators=(",", ":"))
os.replace(os.path.join(dest, "communes.json.partiel"), os.path.join(dest, "communes.json"))
PY
fi
dire ""
dire "Cartes prêtes dans $DEST :"
for f in "$DEST"/*.pmtiles "$DEST/index.json"; do dire "  $(taille "$f")  ${f#"$DEST"/}"; done
dire "  $(du -sh "$DEST" | cut -f1)  au total"
