// Repérer (« Certaines personnes ») : un seul filtre pour l'arbre, les noms et les statistiques. Dans un même groupe les choix s'ajoutent, d'un groupe à l'autre ils se croisent.

const TYPES = { document: 'Document familial', acte: 'Acte d’archives', insee: 'Fichier de l’Insee', livre: 'Publication ou notice', avis: 'Avis de décès', arbre: 'Arbre en ligne', temoin: 'Sources familiales' };
const ORDRE_PREUVES = ['document', 'acte', 'insee', 'livre', 'avis', 'temoin', 'arbre'];
let CATALOGUE = [], parUrl = new Map(), parFiche = new Map();

function typeDe(url) { // la nature d'une preuve se lit dans son adresse
  if (!url) return 'temoin';
  const [, h, reste] = url.match(/^https?:\/\/([^/]+)(.*)$/) || ['', '', ''];
  if (/avis|dansnoscoeurs|libramemoria|carnetdujour/.test(h)) return 'avis';
  if (/matchid|acte-de-naissance|acte-deces|data\.gouv|geneafrance/.test(h) || /personnes-decedees/.test(reste)) return 'insee';
  if (/archives|memoiredeshommes|leonore/.test(h)) return 'acte';
  if (/geneanet|geneall|rodovid|man8rove|gallian|decarne|tournemire|geni\.com|filae|wikitree|webgenealogies|geneawiki|thierryprouvost|racineshistoire/.test(h)) return 'arbre';
  return 'livre';
}
async function chargerCatalogue() {
  try { const r = await fetch('/donnees/sources/catalogue.json', { cache: 'no-store' }); if (r.ok) CATALOGUE = await r.json(); } catch {}
  parUrl = new Map(CATALOGUE.map((e) => [e.url, e])); parFiche = new Map(CATALOGUE.map((e) => [e.id, e]));
}
// Les pièces jointes suivent la version du journal, y compris les propositions de l’auteur.
const documentsParPersonne = new Map();
function poserDocuments() {
  CATALOGUE = CATALOGUE.filter((e) => !e.joint);
  documentsParPersonne.clear();
  for (const d of chargerFamille.lu.documents || []) {
    const e = { ...d, joint: true };
    CATALOGUE.push(e);
    for (const id of e.references) {
      if (!P.has(id)) continue;
      if (!documentsParPersonne.has(id)) documentsParPersonne.set(id, []);
      documentsParPersonne.get(id).unshift({ type: 'document', piece: e, dit: e.dit, de: 'elle' });
    }
  }
  parFiche = new Map(CATALOGUE.map((e) => [e.id, e]));
  piecesVisibles.m = paire.m = null;
}
const pieceDe = (s) => (s.url ? parUrl.get(s.url) || null : null);
// Les preuves d'une personne : les siennes, puis celles de ses unions et de sa filiation.
function preuvesDe(id) {
  const p = P.get(id), vues = new Map(), prendre = (s, de) => { const k = s.url || `t:${s.dit}`; if (!vues.has(k)) vues.set(k, { ...s, type: typeDe(s.url), piece: pieceDe(s), de }); };
  p.sources.forEach((s) => prendre(s, 'elle')); p.famille?.sources.forEach((s) => prendre(s, 'filiation')); p.unions.forEach((u) => u.sources.forEach((s) => prendre(s, 'union')));
  return trierPreuves([...(documentsParPersonne.get(id) || []), ...vues.values()]);
}
const trierPreuves = (t) => t.sort((a, b) => ORDRE_PREUVES.indexOf(a.type) - ORDRE_PREUVES.indexOf(b.type) || Boolean(b.piece?.fichier) - Boolean(a.piece?.fichier));
// Ce qui établit qu'un enfant est bien celui de ses parents. Le fichier de l'Insee n'en dit rien.
const preuvesFiliation = (enfant) => {
  const p = P.get(enfant), f = p.famille; if (!f) return []; const dites = (l) => l.filter((s) => typeDe(s.url) !== 'insee'), vu = new Set();
  const parle = (s) => /\b(fils|fille|filles|enfants?|parents?|père|mère|filiation|ascendance|descendance|sœurs?|frères?)\b/i.test(s.dit || '') || (s.dit || '').includes(p.prenom); // celles qui parlent de l'enfant passent devant
  return trierPreuves([...dites(f.sources), ...dites(p.sources)].filter((s) => { const k = s.url || s.dit; return !vu.has(k) && vu.add(k); }).map((s) => ({ ...s, type: typeDe(s.url), piece: pieceDe(s) }))).sort((a, b) => parle(b) - parle(a));
};

const typesDe = (id) => { typesDe.m ||= new Map(); if (!typesDe.m.has(id)) typesDe.m.set(id, new Set([...P.get(id).sources.map((s) => typeDe(s.url)), ...(documentsParPersonne.has(id) ? ['document'] : [])])); return typesDe.m.get(id); };
const motsDuNom = (nom) => plat(nom).split(/\s+/).filter((m) => m.length > 2 && !['des', 'les', 'del'].includes(m));
const memeNom = (id, ref) => { const a = motsDuNom(P.get(ref).nom), b = motsDuNom(P.get(id).nom); return b.length > 0 && b.every((x) => a.includes(x)); };
const parente = (id) => { parente.m ||= new Map(); if (!parente.m.has(id)) parente.m.set(id, lienDeSang(etat.moi, id)); return parente.m.get(id); };
const cousin = (h, b) => (id) => { const l = id !== etat.moi && parente(id); return Boolean(l) && l.haut === h && l.bas === b; };
const role = (id) => monde.chemins.get(id)?.role, siecle = (a, b) => (id) => { const y = P.get(id).ne; return y != null && y >= a && y < b; };

// « Certaines personnes » : [groupe, [[clé, son nom, qui en est, ancien]]], un choix par ligne.
// Un « ancien » n'est plus proposé (le réglage « Cousins » le dit), mais les liens qui le portent s'ouvrent toujours.
const FILTRES = [
  ['Famille', [
    ['nom', () => `Même nom que ${estMoi() ? 'moi' : prenomDe(etat.moi)}`, (id) => id === etat.moi || memeNom(id, etat.moi)],
    ['direct', () => 'Ancêtres directs', (id) => role(id) === 'direct', true],
    ['cousins', () => 'Cousins germains', cousin(2, 2), true],
    ['issus', () => 'Cousins issus de germains', cousin(3, 3), true],
    ['sang', () => 'Même sang', (id) => role(id) !== 'allie'],
    ['allie', () => 'Par alliance', (id) => role(id) === 'allie'],
  ]],
  ['Personnes', [
    ['celebre', () => 'Personnalités', (id) => Boolean(P.get(id).celebre) && (!domaineVip || VIP.get(id)?.domaine === domaineVip)],
    ['metier', () => 'Métier connu', (id) => Boolean(P.get(id).metier)],
    ['femme', () => 'Femmes', (id) => P.get(id).sexe === 'F'],
    ['homme', () => 'Hommes', (id) => P.get(id).sexe === 'M'],
  ]],
  ['Blasons', [
    ['armes', () => 'Avec blason', (id) => Boolean(armesDe(P.get(id).nom)[0])],
  ]],
  ['Titres', [
    ['titre', () => 'Titrées', (id) => Boolean(VIES.titres?.[id])],
  ]],
  ['Maisons de famille', [
    ['maison', () => 'Avec maison de famille', (id) => Boolean(Maisons.pour(id))],
  ]],
  ['Preuves', [
    ['acte', () => 'Acte d’archives', (id) => typesDe(id).has('acte')],
    ['copie', () => 'Copie du document', (id) => documentsParPersonne.has(id) || P.get(id).sources.some((s) => pieceDe(s)?.fichier)],
    ['insee', () => 'Fichier de l’Insee', (id) => typesDe(id).has('insee')],
    ['arbre', () => 'Arbre en ligne seulement', (id) => typesDe(id).size === 1 && typesDe(id).has('arbre')],
    ['temoin', () => 'Sources familiales uniquement', (id) => typesDe(id).size > 0 && [...typesDe(id)].every((t) => t === 'temoin' || t === 'document')],
  ]],
  ['À compléter', [
    ['doute', () => 'À confirmer', (id) => P.get(id).confiance === 'possible'],
    ['sansne', () => 'Sans année de naissance', (id) => P.get(id).ne == null],
    ['sansparents', () => 'Sans parents connus', (id) => !P.get(id).parents.length],
  ]],
  ['Naissance', [
    ['s0', () => 'Avant 1700', (id) => P.get(id).ne != null && P.get(id).ne < 1700],
    ['s18', () => '1700 à 1799', siecle(1700, 1800)],
    ['s19', () => '1800 à 1899', siecle(1800, 1900)],
    ['s20', () => '1900 à 1949', siecle(1900, 1950)],
    ['s21', () => 'Depuis 1950', siecle(1950, 3000)],
  ]],
];
// Ceux qui n'ont de sens que vu depuis quelqu'un : sans personne, ni proposés ni appliqués.
const REPERES_PERSONNELS = new Set(['nom', 'direct', 'cousins', 'issus', 'sang', 'allie']);
const oublierReperesPersonnels = () => { for (const c of REPERES_PERSONNELS) choixFiltres.delete(c); };
const filtreDe = new Map(FILTRES.flatMap(([, fs]) => fs.map((f) => [f[0], f])));
const choixFiltres = new Set(); let texteFiltre = '';

function calculerReperes(cles = choixFiltres, texte = texteFiltre) { // null : rien à repérer
  const mots = plat(texte).split(/\s+/).filter(Boolean); if (!cles.size && !mots.length) return null;
  const groupes = FILTRES.map(([, fs]) => fs.filter(([k]) => cles.has(k) && (etat.moi || !REPERES_PERSONNELS.has(k))).map((f) => f[2])).filter((g) => g.length);
  return new Set([...P.keys()].filter((id) => groupes.every((g) => g.some((f) => f(id))) && mots.every((m) => (fiches.get(id) || '').includes(m))));
}
function appliquerFiltres() {
  monde.repere = calculerReperes(); celebresChange();
  monde.demander(); if (etat.vue === 'noms') montrerNoms(); else if (etat.vue === 'vies') montrerVies(); else if (etat.vue === 'stats') montrerStats(); peindreVues(); ecrire();
}
const caches = () => (monde.d && monde.repere ? [...monde.repere].filter((id) => planCourant.tous.has(id) && !monde.d.pos.has(id)) : []); // repérés, mais plus anciens que le réglage
function effacerFiltres() { choixFiltres.clear(); texteFiltre = ''; appliquerFiltres(); }
function reperer(...cles) { choixFiltres.clear(); texteFiltre = ''; cles.forEach((k) => choixFiltres.add(k)); appliquerFiltres(); }
function voirReperes() {
  if (!monde.repere?.size) return; if (etat.vue === 'carte' || etat.vue === 'ancetres') { (etat.vue === 'carte' ? LaCarte : Ancetres).voirReperes(); fermerVolets(); return; } if (etat.vue !== 'arbre') { montrer('arbre'); marges(); monde.mesurer(); }
  if (etat.choisi || etat.nom) eteindre(); const c = caches(); if ((c.length && c.length <= 150) || ![...monde.repere].some((id) => monde.d.pos.has(id))) rendreVisibles([...monde.repere]);
  if (petit() || COUCHE.matches) marges(); monde.vers([...monde.repere], 750, 0.85); fermerVolets(); ecrire();
}
