# Généalogie : arbre généalogique open source et auto-hébergé (self-hosted family tree)

> **English:** Généalogie is a free, open-source, self-hosted family tree app and GEDCOM viewer/editor. It draws ancestor and descendant fan charts with coats of arms, a zoomable family tree, an offline map of France with family houses, and a relationship finder. It imports GEDCOM 5.5, 5.5.1 and 7.0 files from Ancestry, MyHeritage, Geneanet, Gramps or Heredis, and keeps every change in a reversible history. It runs with Python 3 or Docker, with no database, no subscription and no third-party service: your family data stays on your machine. **The web interface is in French.** [Quick start](#démarrage-rapide)

**Généalogie** est un logiciel de généalogie gratuit et open source, sans abonnement, à installer chez soi. C'est à la fois un visualiseur GEDCOM et un éditeur : importez votre fichier et votre arbre généalogique devient un atlas familial interactif : éventails d'ancêtres et de descendants, blasons, portraits, carte de France, maisons de famille et récits. Un seul serveur Python 3 (bibliothèque standard uniquement) et du JavaScript natif, sans base de données ni étape de compilation.

<p align="center">
  <img src="docs/screenshots/descendants.png" alt="Double éventail ancêtres et descendants en mode sombre avec blasons héraldiques" width="760">
</p>

Trois partis pris distinguent cette application des logiciels de généalogie classiques :
- Un rendu pensé pour la lecture familiale plutôt que la saisie par formulaires : toile fluide sur des milliers de fiches, coloration par branche, blasons dans les éventails et sur les noms, médaillons de portraits, maisons géolocalisées et thème sombre.
- Une exploitation réduite au minimum : `python3 maquettes/serveur.py` (ou un seul conteneur Docker) démarre en moins d'une seconde sur de simples fichiers JSON, avec un journal en ajout seul (`donnees/modifs/journal.jsonl`) qui rend chaque import, édition ou suppression annulable en un clic et permet de revoir l'arbre à une date antérieure.
- Un partage familial maîtrisé : comptes locaux à mots de passe hachés (`scrypt`, ou Keycloak en option), navigation adaptée au téléphone, et file **À valider** pour relire les corrections ou souvenirs proposés par vos proches avant écriture.

## Démarrage rapide

### En local avec Python 3.10+ (zéro dépendance)

```sh
git clone https://github.com/Franciskid/genealogie.git
cd genealogie
python3 maquettes/serveur.py
```

Ouvrez `http://127.0.0.1:4180`. Tant qu'aucun fichier `donnees/famille.json` n'existe, l'application charge automatiquement un arbre de démonstration 100 % fictif (307 personnes sur 13 générations dessinées depuis 1665, dont 11 générations d'ancêtres directs pour Lucas, 131 unions, 38 villes, 14 blasons, 4 maisons de famille, 4 portraits de personnalités, 7 récits et 52 métiers ; les portraits et photos de maisons de la démo sont des illustrations fictives générées par IA). Au premier lancement, saisissez **Lucas Moreau** lorsque la page demande qui vous êtes dans la famille. Passez un port en argument si 4180 est occupé (`python3 maquettes/serveur.py 4200`).

### Avec Docker Compose

```sh
git clone https://github.com/Franciskid/genealogie.git
cd genealogie
cp .env.example .env
# Renseignez GENEALOGIE_ADMIN_PASSWORD dans .env avant toute exposition réseau
# Sur Linux, alignez PUID et PGID sur votre utilisateur : printf "PUID=%s\nPGID=%s\n" "$(id -u)" "$(id -g)" >> .env
docker compose up -d --build
```

Ouvrez `http://127.0.0.1:4180`. Docker Compose active la page de connexion intégrée (`GENEALOGIE_AUTH=local`), écoute uniquement sur `127.0.0.1` et stocke vos données dans `./donnees`. Le point d'entrée crée `./donnees/modifs`, applique `PUID:PGID` puis abandonne `root` (avec `Groups:` vide) avant de lancer le serveur.

## Visite visuelle de l'application

### Éventails (ancêtres et descendants)

L'onglet **Éventails** dessine la roue d'ascendance (ou roue généalogique, *fan chart* en anglais) et la descendance dans une même vue, autour de n'importe quel membre. En mode **Ancêtres et descendants** (en tête de page, en thème sombre avec blasons), 8 générations d'ancêtres se déploient vers le haut tandis que 5 branches de descendants s'ouvrent vers le bas sur 4 générations. La vue **Ensemble** affiche le demi-cercle d'ascendance avec les armoiries intégrées dans chaque secteur (192 ancêtres sur 11 générations pour Lucas), et la vue **Exploration** déplie librement les branches sur la toile en signalant les implexes.

![Éventail des ancêtres avec blasons héraldiques en vue Ensemble](docs/screenshots/ancetres.png)

### Arbre zoomable, blasons et portraits de personnalités

La vue **Arbre** dessine toutes les générations sur une toile zoomable : coloration par lignée (2, 4, 8 ou 16 branches), blasons sur chaque fiche, raccourci `/` pour la recherche instantanée et changement de point de vue ("Vu depuis...") pour recalculer les liens autour de n'importe quel membre.

![Arbre zoomé avec fiches nommées, dates et blasons héraldiques](docs/screenshots/arbre.png)

En activant **Portraits des personnalités** dans **Apparence**, des médaillons photographiques apparaissent au-dessus des lignées correspondantes, avec une frise chronologique et une visite guidée (**Commencer la visite**) d'une figure marquante à l'autre.

![Portraits de personnalités flottant sur l'arbre généalogique et blasons](docs/screenshots/personnalites.png)

### Maisons de famille et carte géographique hors-ligne

Sans aucun téléchargement de tuiles, l'onglet **Carte** colore les régions françaises (IGN, Licence Ouverte) selon les lignées présentes, affiche des nuages de points proportionnels et offre un curseur chronologique pour parcourir les siècles. En activant **Maisons de famille**, chaque demeure ancestrale apparaît comme repère photographique géolocalisé : un clic ouvre sa galerie, son histoire, ses transmissions successives et ses résidents reliés à l'arbre.

![Carte de France avec maisons de famille et fiche architecturale](docs/screenshots/maisons.png)

### Familles, Lien de parenté, Vies et Preuves

L'onglet **Familles** classe tous les patronymes avec leurs armoiries, leur frise chronologique colorée par branche, leurs dates extrêmes et leurs notices historiques. L'onglet **Vies** regroupe les récits familiaux par siècle (avec rédaction directe depuis le navigateur), les métiers classés par domaines, les honneurs et les personnalités. L'onglet **Preuves** recense les sources d'archives et ouvre les copies numérisées (images, PDF ou pages HTML isolées en sandbox sans script) depuis `donnees/sources/`. Toutes les vues s'adaptent aux écrans de téléphone.

![Onglet Familles avec blasons héraldiques](docs/screenshots/familles.png)

L'onglet **Lien** calcule le chemin de parenté le plus court et les ancêtres communs entre deux personnes quelconques :

![Calcul du lien de parenté](docs/screenshots/lien.png)

### Administration, import GEDCOM et journal réversible

L'icône roue crantée en haut à droite ouvre **Administration**, divisé en sept onglets :
- **Vue d'ensemble** relève les incohérences éventuelles (dates inversées, personnes isolées, fiches incomplètes).
- **Données** centralise l'ajout individuel, l'import en masse GEDCOM/JSON avec aperçu, l'export complet, le tableau des fiches et le sous-onglet **Journal des données** (chaque import, ajout, modification ou suppression annulable en un clic).
- **À valider** rassemble les propositions des proches (corrections, ajouts, souvenirs) à accepter ou refuser avant écriture.
- **Historique** détaille les modifications champ par champ, avec filtres par personne, auteur ou type d'opération.
- **Revenir en arrière** permet de parcourir l'arbre tel qu'il existait à n'importe quelle étape du journal, puis de restaurer cet état.
- **Visites** indique quand chaque compte connecté a consulté l'arbre (sans conserver d'adresse IP).
- **Accès** crée, suspend ou réinitialise les comptes des proches.

Après un import GEDCOM (`exemple/exemple.ged`) et deux éditions manuelles, chaque opération figure dans le journal avec son bouton **Annuler** :

![Journal des données avec retour arrière en un clic](docs/screenshots/admin-journal.png)

## Tutoriel : importer et enrichir vos propres données

Ouvrez **Administration** (icône roue crantée en haut à droite), puis sélectionnez **Données**.

### 1. Importer un fichier GEDCOM 5.5, 5.5.1 ou 7.0 (`.ged`), ou JSON

Cette méthode convient pour migrer un arbre depuis Geneanet, Filae, Gramps, Heredis, Ancestry, MyHeritage ou tout logiciel qui exporte en GEDCOM. Un fichier de démonstration est fourni dans `exemple/exemple.ged`.

1. Exportez votre arbre au format `.ged` depuis votre logiciel actuel.
2. Dans **Administration > Données**, cliquez sur **Importer GEDCOM / JSON**.
3. Déposez votre fichier `.ged` ou `.json` (jusqu'à 14 Mo). Le serveur lit les octets bruts pour décoder automatiquement l'UTF-8, l'UTF-16, l'ANSI/Windows-1252 et l'ANSEL, puis affiche le nombre de personnes, de familles et les avertissements avant toute écriture.
4. Choisissez le mode (tant que la démo est active, **Remplacer les données de démonstration** est présélectionné par défaut) :
   - **Remplacer les données de démonstration / toutes les données** remplace l'arbre actuel et fait disparaître toutes les données fictives (récits, familles, familles connues, groupes de métiers, blasons, maisons, portraits, carte et preuves de démo). Les onglets **Vies** (alimenté par vos métiers `OCCU`, avec le bouton **+ Écrire un récit**) et **Carte** restent accessibles. Lors des réimports ultérieurs, les fichiers personnels placés dans `donnees/` (`armes.json`, `vies.json`, `personnalites.json`, `noms.json`), les récits saisis et les photos ajoutées pour des identifiants inchangés sont conservés. L'opération reste annulable depuis l'historique.
   - **Ajouter aux données existantes** ajoute les personnes et familles du fichier sans effacer l'arbre existant, sans dédoublonnage automatique des personnes déjà présentes.
5. Cliquez sur **Importer**. L'arbre se met à jour immédiatement et l'import apparaît dans le **Journal des données**.

#### Ce que l'import et l'export GEDCOM conservent ou signalent

| Élément GEDCOM | Comportement |
| :--- | :--- |
| Identité (`INDI`, premier `NAME`, `GIVN`, `SURN`, `NICK`, `SEX`) | Importé et réexporté |
| Naissance et décès (`BIRT`, `DEAT` : `DATE` exactes, `ABT`, `BET`, `BEF`, `AFT`, et `PLAC`) | Importé et réexporté |
| Métiers (`OCCU`, plusieurs métiers fusionnés) et résidences (`RESI` avec `PLAC`, `ADDR` simple ou structuré `ADR1..3`/`POST`/`CITY`/`STAE`/`CTRY`, `DATE`) | Importé et réexporté ; les métiers alimentent aussi **Vies > Métiers** |
| Familles (`FAM`, `HUSB`, `WIFE`, `CHIL`, `MARR`, `DIV`) | Importé et réexporté |
| Notes (`NOTE`, `CONT`, `CONC`) et citations de sources (`SOUR`, `TITL`, `AUTH`, `PAGE`), y compris sous `BIRT`, `DEAT` et `MARR` | Importé et réexporté |
| Encodages UTF-8, UTF-16, ANSI / Windows-1252 et ANSEL | Décodé automatiquement côté serveur (export en UTF-8) |
| Filiations non biologiques (`FAMC` > `PEDI adopted` / `foster`) | Importées comme filiations ordinaires, avec avertissement chiffré dans l'aperçu |
| Toute autre balise ou sous-balise (`OBJE`, `BAPM`, `BURI`, `CREM`, `ADOP`, `TITL`, `EVEN`, `MAP`, `CAUS`, `AGE`, `NPFX`/`NSFX`, `_FREL`, date/lieu sur `OCCU`, note sur `RESI`, seconds `NAME`/`BIRT`/`DEAT`/`MARR`, `REPO`/`PUBL`, `SNOTE` partagées de GEDCOM 7, `_MILT`, etc.) | Non importée ; chaque balise rencontrée est comptée et signalée dans l'aperçu avant validation (jusqu'à 50 avertissements affichés) |

Pour une sauvegarde ou une migration sans perte entre deux instances (conservant biographies séparées, statut vivant, niveau de confiance et métadonnées exactes), utilisez **Exporter JSON** plutôt que **Exporter GEDCOM** (qui regroupe notes et biographies dans `NOTE` et ne transporte pas les niveaux de confiance internes). Le format GEDCOM ne renseignant pas non plus le statut `vivant`, les anniversaires des proches vivants n'apparaissent pas après un import tant que leurs fiches ne sont pas marquées vivantes ; ceux des ancêtres directs à date exacte restent affichés.

### 2. Ajouter des personnes, photos, blasons, maisons et personnalités

Les fichiers déposés dans `donnees/` (`armes.json`, `vies.json`, `personnalites.json`, `noms.json`, `sources/catalogue.json`) sont lus immédiatement par le serveur, y compris lorsque votre arbre provient d'un import GEDCOM (sans `donnees/famille.json`). Pour lier une maison ou une personnalité à une personne, récupérez son identifiant `id` dans l'adresse `/personne/<id>` de sa fiche ou via **Exporter JSON** (à l'import GEDCOM, cet identifiant est construit à partir du prénom, du nom et de l'année de naissance ; modifier une année de naissance avant un réimport change donc cet identifiant).

| Contenu à enrichir | Comment l'ajouter |
| :--- | :--- |
| Personnes individuelles | Cliquez sur **+ Ajouter une personne** dans **Administration > Données** pour saisir une fiche et la rattacher à des parents ou à un conjoint. |
| Photos de personnes | Ouvrez n'importe quelle fiche dans l'arbre et cliquez sur **Photo** (JPEG, PNG ou WebP, jusqu'à 12 Mo ; images et miniatures stockées dans `donnees/modifs/photos/`). |
| Blasons héraldiques | Ajoutez un blason depuis la fiche d'une famille dans **Familles** (**Armoiries**), ou déclarez vos écus dans `donnees/armes.json` + `donnees/armes/` (modèle dans `exemple/armes.json`). |
| Maisons de famille et récits | Rédigez vos récits depuis **Vies > + Écrire un récit**. Pour afficher vos maisons dans **Carte > Maisons de famille**, générez d'abord `donnees/carte.json` (voir la section Carte hors-ligne), puis déclarez chaque maison dans `donnees/vies.json` (`maisons`, avec au moins un résident dans `personnes: [{"id": "..."}]`) et placez ses photos dans `donnees/maisons/` (modèle dans `exemple/vies.json`). |
| Personnalités | Renseignez `donnees/personnalites.json` (avec les `id` de vos fiches) + `donnees/portraits/` pour activer les médaillons sur l'arbre (modèle dans `exemple/personnalites.json`). |
| Preuves et documents (acte de naissance, acte de vente, lettre) | Voir [Joindre un document à une personne](#3-joindre-un-document-à-une-personne-preuves). |

### 3. Joindre un document à une personne (preuves)

Une preuve est un document qui établit un fait : acte de naissance, contrat de mariage, acte de vente d'une maison, lettre. Elle apparaît sur la fiche de la personne et dans l'onglet **Preuves**, et s'ouvre dans la visionneuse.

**Citer une source sans fichier** se fait dans le navigateur : ouvrez la fiche, modifiez-la, puis remplissez **Sources et certitude** (une adresse web facultative et ce que dit la source).

**Joindre une copie** (scan ou PDF) se fait pour l'instant sur le disque, il n'y a pas encore de bouton d'envoi :

1. Copiez le fichier dans `donnees/sources/`, par exemple `achat-maison-1912.pdf`. Formats affichés : `.jpg`, `.png` et `.pdf`, avec l'extension en minuscules (renommez `.jpeg` en `.jpg`).
2. Décrivez-le dans `donnees/sources/catalogue.json` (créez le fichier s'il n'existe pas) :

   ```json
   [
     {
       "id": "achat-maison-1912",
       "titre": "Acte de vente de la maison de Tours, 1912",
       "url": "https://archives.famille.invalid/achat-maison-1912",
       "date": "2026-01-15",
       "etat": "Original conservé dans les papiers de famille",
       "fichier": "achat-maison-1912.pdf",
       "references": ["henri-moreau-1878"]
     }
   ]
   ```

   `references` liste les `id` des personnes concernées et `date` est le jour où vous avez consulté le document.
3. Sur la fiche de chaque personne, ajoutez une source dans **Sources et certitude** avec exactement la même adresse, et ce que le document établit (« Achète la maison de Tours en 1912 »).
4. Rechargez la page.

L'adresse `url` est obligatoire, car c'est elle qui relie la fiche au document. Pour un papier de famille qui n'est pas en ligne, inventez-en une, unique par document. Si le nom de domaine contient `archives`, la preuve est classée dans **Acte d'archives**, sinon le plus souvent dans **Publication ou notice**.

Pour une vignette, ajoutez une petite image JPEG dans `donnees/sources/vignettes/`, nommée comme le fichier suivi de `.jpg` (`achat-maison-1912.pdf.jpg`). Toute personne qui a accès à l'arbre peut ouvrir ces documents.

### 4. Déposer directement `donnees/famille.json` sur disque (facultatif)

Vous pouvez aussi placer directement votre arbre dans `donnees/famille.json` (format illustré dans `exemple/famille.json`). Les modifications faites dans l'interface ne réécrivent jamais ce fichier : elles s'ajoutent dans `donnees/modifs/journal.jsonl` et sont rejouées à la lecture.

## Sauvegarde, restauration et mise à jour

### Sauvegarde et restauration

En local comme avec Docker Compose, l'intégralité de vos données (arbre de base, journal des modifications et imports, photos, comptes locaux et historique des visites) réside dans `./donnees`.

```sh
# Sauvegarde complète
tar czf sauvegarde-genealogie-$(date +%F).tar.gz donnees/

# Restauration
docker compose down
tar xzf sauvegarde-genealogie-2026-01-15.tar.gz
docker compose up -d
```

Comme `./donnees` est monté depuis l'hôte (et non dans un volume anonyme), `docker compose down -v` ne supprime pas vos données.

### Mise à jour

```sh
git pull
docker compose up -d --build
```

### Mot de passe administrateur oublié (mode `local`)

- Pour réinitialiser le mot de passe d'un proche, ouvrez **Administration > Accès** et générez un nouveau mot de passe temporaire.
- Si vous avez perdu le seul accès administrateur, arrêtez le serveur, supprimez `donnees/modifs/utilisateurs.json` (vos données généalogiques restent intactes), renseignez `GENEALOGIE_ADMIN_PASSWORD` dans `.env` et redémarrez.

## Authentification et exposition HTTPS

Trois modes sont disponibles via `GENEALOGIE_AUTH` :

| Mode | Comportement | Cas d'usage |
| :--- | :--- | :--- |
| `none` | Accès sans connexion ; les droits d'administration ne sont accordés que depuis `127.0.0.1` (mode lecture seule dans Docker) | Travail local sur votre machine |
| `local` | Page `/login` intégrée, mots de passe hachés `scrypt`, cookie HttpOnly signé HMAC-SHA256, comptes proches gérés dans **Administration > Accès** | Auto-hébergement privé (défaut dans `docker-compose.yml`) |
| `keycloak` | Délégation à `oauth2-proxy` + Keycloak via les en-têtes `X-Forwarded-*` (service optionnel `maquettes/comptes.py`) | Serveur disposant déjà d'un SSO Keycloak |

Précautions importantes :
- En mode `local`, si `GENEALOGIE_ADMIN_PASSWORD` est vide, le premier visiteur crée le compte administrateur sur `/login`. Définissez ce mot de passe dans `.env` avant d'ouvrir l'accès sur un réseau.
- En mode `keycloak`, ne publiez jamais le port 4180 sur `0.0.0.0` : gardez le réglage par défaut `127.0.0.1:4180:4180` afin que seul `oauth2-proxy` puisse transmettre les en-têtes `X-Forwarded-*`.

### Exemple de reverse proxy HTTPS avec Caddy

Définissez `GENEALOGIE_HOTE=genealogie.exemple.fr` dans `.env` (le contrôle de santé `/api/sante` continue de répondre sur loopback), puis configurez Caddy :

```caddy
genealogie.exemple.fr {
    reverse_proxy 127.0.0.1:4180
}
```

Avec Nginx ou Traefik, transmettez `Host` et `X-Forwarded-Proto: https` afin que les cookies de session portent l'attribut `Secure`.

### Variables d'environnement

| Variable | Défaut | Rôle |
| :--- | :--- | :--- |
| `PUID` / `PGID` | `1000` / `1000` | UID et GID utilisés dans Docker pour que `./donnees` reste lisible et sauvegardable par votre utilisateur hôte |
| `GENEALOGIE_AUTH` | `none` (ou `local` si mot de passe défini, `keycloak` si `GENEALOGIE_HOTE` défini sans `GENEALOGIE_AUTH`) | Mode d'authentification (`none`, `local`, `keycloak`) |
| `GENEALOGIE_ADMIN_USER` | `admin` | Identifiant du compte administrateur initial en mode `local` |
| `GENEALOGIE_ADMIN_PASSWORD` | vide | Mot de passe initial de l'administrateur en mode `local` |
| `GENEALOGIE_SESSION_SECRET` | persisté dans `donnees/modifs/.session_secret` | Clé HMAC des cookies (minimum 16 caractères, 32 recommandés) |
| `GENEALOGIE_DONNEES` | `./donnees` (`/app/donnees` dans Docker) | Dossier racine contenant l'arbre, le journal, les photos et les comptes |
| `GENEALOGIE_MODIFS` | `<donnees>/modifs` | Chemin absolu du journal, ou `lecture` / `aucune` pour désactiver l'écriture |
| `GENEALOGIE_ECOUTE` | `127.0.0.1` (`0.0.0.0` dans Docker) | Interface d'écoute HTTP |
| `GENEALOGIE_HOTE` | vide | Domaine public derrière reverse proxy HTTPS (active `Secure` et vérification `Host`/`Origin`) |
| `GENEALOGIE_CARTES` | `./cartes` (`/app/cartes` dans Docker) | Dossier des tuiles PMTiles hors-ligne |
| `GENEALOGIE_ROLE_ADMIN` / `GENEALOGIE_ROLE_USER` | `genealogie-admin` / `genealogie-user` | Noms de rôles Keycloak (mode `keycloak` uniquement) |
| `COMPTES_URL` / `COMPTES_JETON` / `KEYCLOAK_ADMIN_URL` | vides | Lien optionnel vers `maquettes/comptes.py` en mode `keycloak` |

## Carte généalogique hors-ligne (pour votre propre arbre)

Dans l'arbre de démonstration, la carte est déjà pré-géocodée (`exemple/carte.json`) et affiche immédiatement les régions françaises sans rien télécharger. Après avoir importé votre propre arbre, générez `donnees/carte.json` en local (aucun lieu de votre famille n'est envoyé à un service externe) :

```sh
# 1. Géocoder vos lieux en local (lit donnees/famille.json et rejoue donnees/modifs/journal.jsonl)
python3 maquettes/outils/carte.py --repertoires ./repertoires-geo --telecharger
```

Rechargez **Carte** : vos lieux et les régions françaises colorées par lignée s'affichent immédiatement. Pour ajouter le fond vectoriel détaillé (données OpenStreetMap via Protomaps, ~6 Go pour monde + Europe + France détaillée) :

```sh
# 2. Vérifier la taille puis télécharger les tuiles PMTiles locales
./scripts/cartes.sh --voir
./scripts/cartes.sh
```

Avec Docker Compose, décommentez `- ./cartes:/app/cartes:ro` dans `docker-compose.yml` puis relancez `docker compose up -d`.

## Alternative à Geneanet, MyHeritage, Ancestry ou Filae ?

Oui pour consulter, enrichir et partager votre arbre en privé : exportez-le en GEDCOM depuis votre service actuel et hébergez-le vous-même. Non pour la recherche d'actes : l'application ne contient aucune archive numérisée, aucun test ADN et ne compare pas votre arbre à ceux des autres.

| Vous cherchez | Outil adapté |
| :--- | :--- |
| Un arbre généalogique privé, visuel et auto-hébergé, simple à installer | **Généalogie** |
| Une conformité GEDCOM exhaustive et un portail collaboratif (PHP, MySQL ou SQLite) | [Webtrees](https://webtrees.net/) |
| La synchronisation avec Gramps Desktop | [Gramps Web](https://www.grampsweb.org/) |
| Des archives indexées et des millions d'arbres en ligne | Geneanet, Filae, MyHeritage, Ancestry |

## Confidentialité, sécurité et limites

Sécurité intégrée :
- Le dossier `donnees/` est exclu de Git via `.gitignore`.
- Toutes les réponses envoient `X-Robots-Tag: noindex, nofollow, noarchive`, `Content-Security-Policy` stricte (`default-src 'self'`), `Referrer-Policy: no-referrer` et `X-Content-Type-Options: nosniff`.
- Les requêtes d'écriture contrôlent `Origin`, `Sec-Fetch-Site` et l'en-tête `X-Genealogie: 1`.
- Les journaux HTTP du serveur n'enregistrent aucune donnée personnelle ; seul l'onglet **Administration > Visites** enregistre la date de passage des comptes connectés (fichier `donnees/modifs/connexions.jsonl`).

Limites connues et périmètre :
- L'interface est uniquement en français.
- L'application vise un arbre familial privé (testé sur plus de 15 000 personnes en moins d'une seconde à la lecture et à l'écriture) plutôt qu'un portail collaboratif public à centaines d'utilisateurs simultanés.
- Les médias GEDCOM (`OBJE`) ne sont pas importés automatiquement, et le mode ajout ne dédoublonne pas les fiches existantes.

## Vérification et tests

Avec Python 3.10+ et Node.js 20+ :

```sh
python3 maquettes/verifier-modifs.py
node maquettes/verifier-admin.mjs
node maquettes/verifier-edition.mjs
node maquettes/verifier-gestes.mjs
node maquettes/verifier-ancetres.mjs
node maquettes/verifier-descendance.mjs
node maquettes/verifier-anniversaires.mjs
node maquettes/verifier-couleurs.mjs
node maquettes/verifier-cousins.mjs
node maquettes/verifier-disposition.mjs
node maquettes/verifier-epoque.mjs
node maquettes/verifier-selection.mjs
```

## Licence

MIT (voir [LICENSE](LICENSE)). Les bibliothèques embarquées dans `maquettes/vendor/` (D3, MapLibre GL, PMTiles, Geist, EB Garamond) conservent leurs licences d'origine.
