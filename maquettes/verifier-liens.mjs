// Vérifie qu'un lien refait la vue : état → adresse → état, paramètre par paramètre, sur une famille inventée.
//   node maquettes/verifier-liens.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ici = path.dirname(fileURLToPath(import.meta.url));
const lire = (f) => fs.readFileSync(path.join(ici, f), 'utf8');
const passage = (f, fin, debut = null) => {
  const s = lire(f), a = debut ? s.indexOf(debut) : 0, b = s.indexOf(fin, a);
  assert.ok(a >= 0 && b > a, `repères introuvables dans ${f}`);
  return s.slice(a, b);
};
const ligneDe = (f, motif) => lire(f).match(motif)[0];

const ctx = vm.createContext({ console, URLSearchParams, encodeURIComponent, decodeURIComponent, performance });
vm.runInContext([
  'var self = globalThis, window = globalThis;', lire('vendor/d3.min.js'), lire('famille.js'), lire('parente.js'), lire('monde.js'),
  ligneDe('app.js', /^const html = .*$/m), ligneDe('app.js', /^const plat = .*$/m), ligneDe('app.js', /^const gensDuNom = .*$/m), ligneDe('app.js', /^const retenir = .*$/m),
  // ce que la page fournit d'ordinaire
  `var memoire = {}; var localStorage = { getItem: (c) => memoire[c] ?? null, setItem: (c, v) => { memoire[c] = String(v); } };
   var doigt = false, etroit = false; var TACTILE = { get matches() { return doigt; } }, petit = () => etroit;
   var parNom = new Map(), VIES = { recits: [], groupes: [], conflits: [] }, etat = { vue: 'arbre', type: 'tout', racine: null, niveau: 2, choisi: null, nom: null, seul: false, moi: null, a: null, b: null, plus: new Set() };
   var MOI = null, DEFAUT = null, CENTRE = null, JUSQUE = 0, AVEC_PARTICULE = true, monde = { chemins: new Map(), opt: {}, marges: { h: 0, b: 0, g: 0, d: 0 } };
   var pret = true, centre = () => etat.moi || CENTRE, depart = () => MOI || DEFAUT, COUPES = [1, 2, 3, 4, 5, 6, 7, 8], CLE_LEGENDE = 'genealogie-legende', legendeOuverte = true, communsOuverts = false;
   var choixFiltres = new Set(), texteFiltre = '', filtreDe = new Map(['celebre', 'femme', 'direct'].map((k) => [k, []])), calculerReperes = () => null, domaineVip = null, triVip = 'renom', DOMAINES = { armes: 1 }, TRIS = { renom: 1, epoque: 1 };
   var filtreNoms = '', nomOuvert = null, triNoms = 'nombre', avecHistoire = false, avecArmes = false, cleOuverte = false, communsVus = null, texteVies = '', aSoi = false, triVies = 'epoque', partVies = 'recits', ouvertsVies = new Set();
   var texteePreuves = '', filtrePreuves = 'tout', avecCopie = false, ORDRE_PREUVES = ['acte', 'arbre'], vueEventail = null, EVENTAIL = {};
   var fenetres = {}; var $ = (s) => fenetres[s] || null, document = {}, carteChoisie = null, parFiche = new Map(), MARQUES = [], galerie = {};
   var marquesMontrees = new Set(), encresDe = new Map(), rangerMarques = () => {}, CLE_MARQUES = 'genealogie-surlignes';
   var niveauMax = () => 8, oublierNuances = () => {}, limiteDe = () => monde.opt.jusque ?? JUSQUE, location = { origin: 'https://exemple.invalid' }, adresseAdmin = () => '/admin';
   var LaCarte = { G: { lieu: null, trajets: 'vie', seulConnus: false, connusLecteur: false }, adresse: (chemin) => (etat.choisi ? chemin('carte', 'personne', etat.choisi) : LaCarte.G.lieu ? chemin('carte', 'lieu', LaCarte.G.lieu.lieux[0]) : '/carte') };`,
  lire('ancetres-calculs.js'), lire('descendance-calculs.js'), `var Ancetres = { reglages: {}, adresse: (chemin) => adresseAncetres(chemin, etat.moi, etat) };`,
  passage('vues.js', '/* ---------- Sous la bannière'),
  ligneDe('vues.js', /^const marquesLecteur = .*$/m),
  ligneDe('vies.js', /^const adresseVies = .*$/m), ligneDe('vies.js', /^function lireVies.*$/m),
  passage('app.js', 'function ecrire()', 'const PARAMETRES_VUE = [];'),
  passage('liens.js', '/* ---------- Mise en place'),
  `PARAMETRES_VUE.push({ ecrire(q, c) { if (['stats', 'ancetres'].includes(etat.vue)) ecrireAncetres(q, { ...Ancetres.reglages, explore: etat.vue === 'ancetres' }, c); }, lire(q, c) { if (['stats', 'ancetres'].includes(c.vue)) Ancetres.reglages = lireAncetres(q); } });`, // comme ancetres.js, sans la toile
].join('\n;\n'), ctx);
const js = (code) => vm.runInContext(code, ctx);
const lu = (code) => JSON.parse(js(`JSON.stringify(${code})`));

// Trois générations inventées, avec un ancêtre né avant 1800.
const gens = (id, prenom, nom, sexe, ne) => ({ id, prenom, nom, sexe, naissance: { date: String(ne) } });
ctx.brut = {
  personnes: [gens('aime', 'Aimé', 'Morvandel', 'M', 1760), gens('berthe', 'Berthe', 'Quercine', 'F', 1765), gens('come', 'Côme', 'Morvandel', 'M', 1790),
    gens('jade', 'Jade', 'Morvandel', 'F', 1793), gens('flore', 'Flore', 'de Verlune', 'F', 1795), gens('hugo', 'Hugo', 'Morvandel', 'M', 1830), gens('iris', 'Iris', 'Morvandel', 'F', 1832), gens('nils', 'Nils', 'Morvandel', 'M', 1870)],
  unions: [{ pere: 'aime', mere: 'berthe', enfants: ['come', 'jade'] }, { pere: 'come', mere: 'flore', date: '1825', enfants: ['hugo', 'iris'] }, { pere: 'hugo', enfants: ['nils'] }],
};
js(`({ P, F } = construireDonneesFamille(brut)); MAISONS = construireMaisons(P, F); parNom = d3.group([...P.values()].filter((p) => p.nom), (p) => p.nom);
  etat.moi = CENTRE = DEFAUT = 'nils'; monde.chemins = calculerChemins('nils').chemins; var changerMoi = (id) => { etat.moi = id; oublierVue(); };
  `);

const URL_DE = (copie = true) => js(`adresse({ copie: ${copie} })`);
// Un autre lecteur : réglages à lui, tout l'écran à son origine, puis le lien.
function ouvrir(url, { affichage = null, niveau = null, moi = null } = {}) {
  js(`memoire = {}; ${affichage ? `retenir('genealogie-affichage', ${JSON.stringify(affichage)});` : ''} ${niveau ? `memoire['genealogie-niveau'] = '${niveau}';` : ''}
    MOI = ${JSON.stringify(moi)}; JUSQUE = 0; palierLecteur = null; monde.opt = { noms: 'complet', epouse: false, particule: true, dates: true, pays: true, generations: true, legende: true, titres: false, ecart: 'normal', ...relire('genealogie-affichage') };
    etat.niveau = ${niveau || 2}; etat.plus = new Set(); etat.choisi = etat.nom = null; etat.moi = depart(); choixFiltres.clear(); texteFiltre = ''; domaineVip = null; triVip = 'renom';
    legendeOuverte = !(petit() || TACTILE.matches); communsOuverts = false; for (const k in COULEURS_PERSO) delete COULEURS_PERSO[k]; MARQUES = []; poserVue([], []);
    filtreNoms = ''; nomOuvert = null; triNoms = 'nombre'; avecHistoire = avecArmes = cleOuverte = false; communsVus = null; texteVies = ''; aSoi = false; triVies = 'epoque'; texteePreuves = ''; filtrePreuves = 'tout'; avecCopie = false; vueEventail = null;
    Object.assign(LaCarte.G, { lieu: null, trajets: 'vie', seulConnus: false, connusLecteur: false });`);
  ctx.url = url;
  js(`{ const [chemin, q = ''] = url.replace(location.origin, '').split('?'), lu = decoder({ pathname: chemin, search: q && '?' + q, hash: '' });
    etat.moi = P.has(lu.depuis) ? lu.depuis : depart(); poserVue(lu.voir || [], lu.sans || []); etat.vue = ['noms', 'vies', 'stats', 'ancetres', 'lien', 'preuves', 'carte', 'admin'].includes(lu.vue) ? lu.vue : 'arbre';
    var dernier = { q: lu.q, contexte: { vue: lu.vue, exact: lu.q.has('exact'), premier: true }, lu }; lireParametres(lu.q, dernier.contexte); }`);
}
// Un aller-retour : on pose un état, on écrit le lien, un autre l'ouvre, et ce qui était à l'écran revient.
function retour(nom, poser, regarder, autre) {
  ouvrir('/', {}); js(poser); const avant = lu(regarder), url = URL_DE(true); ouvrir(url, autre); assert.deepEqual(lu(regarder), avant, `${nom} : ${url}`);
  return url;
}

// Une vue simple garde une adresse courte.
ouvrir('/', {});
assert.equal(URL_DE(false), '/');
assert.equal(URL_DE(true), '/?exact=1&depuis=nils&palier=0');

// Les réglages d'affichage, et chez un lecteur qui en a d'autres.
const autre = { affichage: { noms: 'prenom', dates: false, ecart: 'large', jusque: 1700, generations: false }, niveau: 4 };
for (const vue of ['arbre', 'stats', 'ancetres', 'carte']) {
  retour(`affichage commun, ${vue}`, `etat.vue = '${vue}'; Object.assign(monde.opt, { blasons: true, titres: true, personnalites: true, maisons: true });`, '[monde.opt.blasons, monde.opt.titres, monde.opt.personnalites, monde.opt.maisons]', autre);
}
retour('réglages', `monde.opt.noms = 'nom'; monde.opt.epouse = true; monde.opt.dates = false; monde.opt.pays = false; monde.opt.ecart = 'tres'; monde.opt.jusque = 1800; etat.niveau = 7;`, '[monde.opt, etat.niveau]', autre);
retour('réglages d’origine', '', '[monde.opt, etat.niveau]', autre); // ce qui n'est pas dit vaut l'origine, pas le réglage du lecteur
// Sans « exact », le lecteur garde les siens.
ouvrir('/', autre);
assert.equal(lu('monde.opt.noms'), 'prenom');
assert.equal(lu('etat.niveau'), 4);
// L'adresse de la barre dit ce qui diffère de ses réglages, pour qu'un rechargement montre la même chose.
ouvrir('/?exact=1', autre);
assert.equal(lu('monde.opt.noms'), 'complet');
for (const p of ['noms=complet', 'annees=1', 'ecart=normal', 'generations=1', 'jusque=auto', 'c=2']) assert.ok(URL_DE(false).includes(p), `${p} dans ${URL_DE(false)}`);
assert.deepEqual(lu("relire('genealogie-affichage')"), autre.affichage, 'un lien n’enregistre rien');

// Le palier automatique de celui qui envoie.
retour('palier', 'JUSQUE = 1700;', '[JUSQUE, monde.opt.jusque ?? null]');
// Ceux qu'on a fait venir, malgré le réglage.
retour('venus', `monde.opt.jusque = 1800; etat.plus = new Set(['aime', 'berthe', 'come']);`, '[...etat.plus].filter((x) => yDe(P.get(x)) < 1800).sort()');
assert.equal(js(`decoderGens(encoderGens(['aime', 'flore'])).join()`), 'aime,flore');
assert.equal(js(`decoderGens('zzzzz!!!!!').length`), 0);

// Repérer, personnalités, légende, teintes.
retour('repérer', `choixFiltres.add('femme').add('celebre'); texteFiltre = 'é <b>à</b> & co'; domaineVip = 'armes'; triVip = 'epoque';`, '[[...choixFiltres], texteFiltre, domaineVip, triVip]');
retour('légende', `legendeOuverte = false; communsOuverts = true; COULEURS_PERSO.pm = '#123abc'; COULEURS_PERSO[''] = '#ffffff';`, '[legendeOuverte, communsOuverts, COULEURS_PERSO]');

// Les surlignages : par leur clé, ou la liste des personnes ; ceux du lecteur restent rangés.
const marques = `MARQUES = [{ cle: 'p.come', titre: 'Côme Morvandel', ids: ['come'], c: 0 }, { cle: 'n.Morvandel', titre: 'x', ids: gensDuNom(chefDe('Morvandel')).map((p) => p.id), c: 1 }, { cle: 'g.Des gens*de là', titre: 'Des gens de là', ids: ['iris', 'flore'], c: 2 }];`;
const sansOrdre = 'MARQUES.map((m) => [m.c, [...m.ids].sort()])';
const urlMarques = retour('surlignages', marques, sansOrdre);
assert.ok(urlMarques.includes('s=0**p.come'), urlMarques);
ouvrir('/', {}); js(`retenir(CLE_MARQUES, [{ cle: 'p.iris', titre: 'Iris', ids: ['iris'], c: 3 }]);`); // ce que le lecteur avait gardé
js(`{ const garde = memoire[CLE_MARQUES]; const q = new URLSearchParams('exact=1&s=0**p.come'); PARAMETRES_VUE.forEach((p) => p.lire?.(q, { exact: true })); if (memoire[CLE_MARQUES] !== garde) throw new Error('enregistré'); }`);
assert.deepEqual(lu('MARQUES.map((m) => m.cle)'), ['p.come']);
js(`{ const q = new URLSearchParams(''); PARAMETRES_VUE.forEach((p) => p.lire?.(q, {})); }`);
assert.deepEqual(lu('MARQUES.map((m) => m.cle)'), ['p.iris']);

// Les filtres, qui ont leur propre écriture, et « depuis ».
retour('filtres', `poserVue(['nom.Morvandel'], ['d.hugo']);`, 'VUE');
retour('générations sur la carte', `etat.vue = 'carte'; poserVue(['a.nils', 'g.2'], []);`, '[etat.vue, VUE, [...gensFiltres()].sort()]');
retour('cousins et générations', `etat.vue = 'carte'; poserVue(['c.2', 'g.2'], []);`, '[VUE, [...gensFiltres()].sort()]');
retour('cousins et toutes les générations', `etat.vue = 'carte'; poserVue(['c.2', 'g.toutes'], []);`, '[VUE, [...gensFiltres()].sort()]');
retour('remonter jusqu’à sur la carte', `etat.vue = 'carte'; monde.opt.jusque = 1800;`, '[etat.vue, monde.opt.jusque, [...gensFiltres()].sort()]', autre);
retour('générations + remonter jusqu’à', `etat.vue = 'carte'; poserVue(['g.2'], []); monde.opt.jusque = 1800;`, '[VUE, monde.opt.jusque, [...gensFiltres()].sort()]', autre);
retour('depuis', `etat.moi = 'hugo';`, 'etat.moi', { moi: 'iris' });
retour('depuis soi', `etat.moi = 'nils';`, 'etat.moi', { moi: 'iris' });

// Les pages.
retour('noms', `etat.vue = 'noms'; filtreNoms = 'mor <i>'; nomOuvert = 'Morvandel'; triNoms = 'ancien'; avecHistoire = true; avecArmes = true; cleOuverte = true; communsVus = true;`, '[etat.vue, filtreNoms, nomOuvert, triNoms, avecHistoire, avecArmes, cleOuverte, communsVus]');
retour('vies', `etat.vue = 'vies'; texteVies = 'meunier'; aSoi = true; triVies = 'proche';`, '[etat.vue, texteVies, aSoi, triVies]');
retour('preuves', `etat.vue = 'preuves'; texteePreuves = '1825'; filtrePreuves = 'acte'; avecCopie = true;`, '[etat.vue, texteePreuves, filtrePreuves, avecCopie]');
retour('ancêtres', `etat.vue = 'stats'; vueEventail = { moi: etat.moi, t: d3.zoomIdentity.translate(120, -40).scale(2.5) };`, '[etat.vue, etat.moi, vueEventail?.t]');
assert.equal(new URL(retour('la page des ancêtres, telle quelle', `etat.vue = 'stats';`, '[etat.vue, Ancetres.reglages.gens]'), 'https://exemple.invalid').pathname, '/ancetres/nils');
retour('ancêtres, à vingt générations', `etat.vue = 'stats'; etat.choisi = null; Ancetres.reglages = lireAncetres(new URLSearchParams('gens=20&blasons=1'));`, '[etat.vue, Ancetres.reglages]');
retour('exploration', `etat.vue = 'ancetres'; Ancetres.reglages = lireAncetres(new URLSearchParams('gens=toutes&largeur=egale&couleurs=epoques&armes=1'));`, '[etat.vue, String(Ancetres.reglages.gens), Ancetres.reglages]', { moi: 'iris' });
for (const [a, b] of [['nils', 'iris'], ['come', null], [null, 'flore']]) {
  ouvrir('/', {}); js(`etat.vue = 'lien'; etat.a = ${JSON.stringify(a)}; etat.b = ${JSON.stringify(b)};`); const url = URL_DE(true); ouvrir(url);
  const { x, y, b: seul } = lu('({ x: dernier.lu.x, y: dernier.lu.y, b: dernier.q.get("b") })');
  assert.deepEqual([x || (a ? null : ''), y || seul || null], [a || '', b], url);
}
retour('carte', `etat.vue = 'carte'; LaCarte.G.trajets = 'ancetres'; LaCarte.G.seulConnus = true;`, '[LaCarte.G.trajets, LaCarte.G.seulConnus]');
retour('ses descendants, sur trois générations', `etat.moi = 'come'; poserVue(['d.come'], []); etat.vue = 'stats'; Ancetres.reglages = lireAncetres(new URLSearchParams('descendants=3'));`, '[etat.moi, porteeVue(), etat.vue]');

/* ---------- Le choix commun : tout le monde, ses ancêtres, ses descendants, les deux ---------- */

{
  js(`annoncer = redessiner = () => {}; var noter = () => {}, noterTout = () => {}, mots = [], signaler = (t) => mots.push(t), dispositions = new Map(), bulle = { dataset: {} }, fermerVolets = () => {}, planter = () => {}, eclairer = () => {}, appliquerFiltres = () => {}, regler = (k, v) => { monde.opt[k] = v; }, solder = () => {}, peindreVues = () => {}, plusTard = () => {};
    var estMoi = () => false, prenomDe = (id) => P.get(id).prenom, surAncetres = () => ['stats', 'ancetres'].includes(etat.vue), montrer = (v) => { etat.vue = v; };`);
  js(passage('app.js', '\nfunction changerMoi', 'function regarderDepuis')); // la vraie, avec « suite » à faux : sans les pages
  const etatDe = () => lu('[porteeVue(), porteeEventail(), VUE.voir, pucesVues()]'), montres = () => lu('[...gensMontres()].sort()'), depuis = (id) => { ouvrir(`/carte?depuis=${id}`); };
  // Les quatre choix, leur adresse, et ce qu'ils montrent : hugo a des parents et un fils.
  const attendu = { a: ['aime', 'berthe', 'come', 'flore', 'hugo'], d: ['hugo', 'nils'], ad: ['aime', 'berthe', 'come', 'flore', 'hugo', 'nils'] };
  depuis('hugo'); assert.deepEqual(etatDe(), ['', 'a', [], []], 'rien de choisi : tout le monde, et ses ancêtres sur la page Ancêtres'); assert.equal(montres().length, 8);
  for (const k of ['a', 'd', 'ad']) {
    js(`choisirPortee('${k}')`); assert.deepEqual(etatDe(), [k, k, [`${k}.hugo`], []], `${k} : le bouton le dit, pas les puces`); assert.deepEqual(montres(), attendu[k], k);
    for (const vue of ['carte', 'noms', 'vies', 'stats', 'ancetres', 'arbre']) { js(`etat.vue = '${vue}'`); ouvrir(URL_DE()); assert.deepEqual(etatDe(), [k, k, [`${k}.hugo`], []], `${k}, relu sur ${vue}`); assert.deepEqual(montres(), attendu[k]); }
  }
  js(`choisirPortee('')`); assert.deepEqual(etatDe(), ['', 'a', [], []]);
  // Passer par la page Ancêtres ne choisit rien.
  js(`etat.vue = 'stats'`); assert.ok(!URL_DE(false).includes('voir='), 'ses ancêtres y sont sous-entendus'); js(`etat.vue = 'carte'`); assert.equal(js('porteeVue()'), '');
  // Une lignée remplace l'autre et laisse le reste ; celle de quelqu'un d'autre n'est aucun des quatre choix.
  js(`changerVue(['nom.Morvandel'], []); choisirPortee('ad')`); assert.deepEqual(etatDe(), ['ad', 'ad', ['ad.hugo', 'nom.Morvandel'], ['nom.Morvandel']]); js(`choisirPortee('a')`); assert.deepEqual(lu('VUE.voir'), ['a.hugo', 'nom.Morvandel']);
  js(`changerVue([], []); montrerSeulement('d', 'come')`); assert.deepEqual(etatDe(), [null, 'a', ['d.come'], ['d.come']], 'les descendants de son père : la puce le dit'); js(`changerVue([], ['b.nils'])`); assert.equal(js('porteeVue()'), null);
  // Jusqu'à une génération : elle borne ses ancêtres, jamais ses descendants.
  depuis('nils'); js(`changerVue(['a.nils', 'g.2'], [])`); assert.deepEqual(montres(), ['come', 'flore', 'hugo', 'nils']);
  depuis('hugo'); for (const [k, voulu] of [['a', ['come', 'flore', 'hugo']], ['ad', ['come', 'flore', 'hugo', 'nils']]]) { js(`VUE.voir = ['${k}.hugo', 'g.1']; oublierVue()`); assert.deepEqual(montres(), voulu, `${k}, jusqu’aux parents`); }
  depuis('hugo'); js(`changerVue(['g.2'], [])`); assert.deepEqual(lu('VUE.voir'), ['g.2'], 'la génération seule conserve « Tout le monde »');
  js(`choisirPortee('d')`); assert.deepEqual(lu('VUE.voir'), ['d.hugo'], 'ses descendants seuls : plus rien à borner');
  // Personne d'un côté : le choix est refusé, avec la raison.
  depuis('nils'); js(`mots.length = 0; choisirPortee('d'); choisirPortee('ad')`); assert.deepEqual(etatDe(), ['', 'a', [], []]); assert.deepEqual(lu('mots'), ['Aucun descendant connu pour Nils.', 'Aucun descendant connu pour Nils.']);
  assert.deepEqual(lu(`['a', 'd', 'ad'].map(raisonPortee)`), ['', 'Aucun descendant connu pour Nils.', 'Aucun descendant connu pour Nils.']);
  depuis('aime'); assert.deepEqual(lu(`['a', 'd', 'ad'].map(raisonPortee)`), ['Aucun parent connu pour Aimé.', '', 'Aucun parent connu pour Aimé.']); assert.equal(js('porteeEventail()'), 'd', 'pas de parents : la page Ancêtres montre ses descendants');
  ouvrir('/carte?depuis=nils&voir=d.nils'); assert.equal(js('porteeVue()'), '', 'un lien vers une descendance qui n’existe pas montre tout le monde');
  // « Vu depuis » : le choix suit la personne ; s'il n'a pas de sens pour elle, on revient à tout le monde.
  depuis('hugo'); js(`choisirPortee('d'); regarderDepuis('come', false)`); assert.deepEqual(etatDe(), ['d', 'd', ['d.come'], []]);
  js(`regarderDepuis('nils', false)`); assert.deepEqual(etatDe(), ['', 'a', [], []]);
  js(`regarderDepuis('hugo', false); changerVue(['ad.hugo', 'g.2', 'nom.Morvandel'], []); regarderDepuis('come', false)`); assert.deepEqual(lu('VUE.voir'), ['ad.come', 'g.2', 'nom.Morvandel']);
  js(`changerVue(['d.aime'], []); regarderDepuis('hugo', false)`); assert.deepEqual(lu('VUE.voir'), ['d.aime'], 'la lignée de quelqu’un d’autre reste la sienne');
  // Les anciens liens.
  const page = (url) => { ouvrir(url); const { vue, q, voir } = lu('({ vue: dernier.lu.vue, q: String(dernier.lu.q), voir: dernier.lu.voir })'); return lu(`anciensDescendants(${JSON.stringify(vue)}, new URLSearchParams(${JSON.stringify(q)}), ${JSON.stringify(voir)})`); };
  assert.deepEqual(page('/ancetres/hugo?descendants=1'), ['ad.hugo']); assert.deepEqual(page('/ancetres/hugo?descendants=1&explorer=1'), ['ad.hugo']); assert.deepEqual(page('/ancetres/aime?descendants=1'), ['d.aime'], 'sans parents connus, ses descendants');
  assert.deepEqual(page('/ancetres/hugo?voir=d.hugo&descendants=4'), ['d.hugo'], 'le nombre de générations ne change pas le choix'); assert.deepEqual(page('/ancetres/hugo'), []);
  ouvrir('/', {});
}

// Le cadrage de l'arbre : la même personne au même endroit, au même zoom, sur un écran pareil, plus large ou bien plus étroit.
js(`var fiche = (id, x, y) => [id, { id, x, y, w: 100, h: 50 }];
  Object.assign(monde, { l: 1200, h: 800, kTout: 0.1, marges: { h: 100, b: 40, g: 40, d: 60 }, cadre: Monde.prototype.cadre,
    d: { x0: 0, y0: 0, x1: 6000, y1: 3000, pos: new Map([fiche('nils', 3000, 2800), fiche('hugo', 1000, 1500), fiche('iris', 4200, 1500)]) } });`);
const cadrage = js('ecrireCadrage(d3.zoomIdentity.translate(-500, -900).scale(0.8))');
assert.match(cadrage, /^0\.8_hugo_-?\d+_-?\d+_1200$/);
const centreSur = (t) => { ctx.t = t; return lu(`(() => { const c = transformDuCadrage(lireCadrage(t)), f = libre(), g = monde.d.pos.get('hugo'); return { k: c.k, dx: (f.x - c.x) / c.k - g.x, dy: (f.y - c.y) / c.k - g.y }; })()`); };
const depuisLe = centreSur(cadrage);
assert.ok(Math.abs(depuisLe.k - 0.8) < 1e-9);
assert.equal(js('ecrireCadrage(transformDuCadrage(lireCadrage(t)))'), cadrage, 'aller et retour');
js(`monde.d.pos.get('hugo').x += 250;`); // le rangement a un peu bougé : on suit la personne
assert.ok(Math.abs(centreSur(cadrage).dx - depuisLe.dx) < 1e-9);
js('Object.assign(monde, { l: 390, h: 700, marges: { h: 120, b: 160, g: 14, d: 14 } })');
const petitEcran = centreSur(cadrage);
assert.ok(petitEcran.k < 0.8 && petitEcran.k >= 0.45, `zoom raisonnable : ${petitEcran.k}`);
assert.ok(Math.abs(petitEcran.dx - depuisLe.dx) < 1e-9, 'même centre');
js('Object.assign(monde, { l: 1200, h: 800, marges: { h: 100, b: 40, g: 40, d: 60 } })');
assert.equal(js('ecrireCadrage(monde.cadre([0, 0, 6000, 3000], 1.2))'), '', 'tout l’arbre : rien à écrire');
assert.equal(js(`transformDuCadrage(lireCadrage('0.8_come_0_0_1200'))`), null); // connue, mais pas dessinée
assert.equal(js(`lireCadrage('0.8_parti_0_0_1200')`), null);
for (const t of ['NaN_hugo_0_0_1200', '1e999_hugo_0_0_1200', '0_hugo_0_0_1200', '-3_hugo_0_0_1200', 'abc', '', '1_hugo_1e9_0_1100', '1_<b>_0_0_1']) assert.equal(js(`lireCadrage(${JSON.stringify(t)})`), null, t);
assert.equal(js(`lireCadrage('999_hugo_0_0_1200').k`), 2.6);
js(`etat.vue = 'arbre'`); ctx.t = '999_hugo_9999999_-9999999_1';
assert.ok(lu('(() => { const c = transformDuCadrage(lireCadrage(t)); return [c.k, c.x, c.y].every(Number.isFinite) && Math.abs(c.x) < 1e5; })()'));

// Chargement direct de /carte sans jamais dessiner l'arbre (monde.d absent) : limite par générations et par année.
ouvrir('/carte?voir=a.nils&voir=g.2', {});
js('monde.d = null;');
assert.deepEqual(lu('[...gensFiltres()].sort()'), ['come', 'flore', 'hugo', 'nils'], '2 générations depuis nils : parents et grands-parents, sans Aimé ni Berthe (3e)');
assert.equal(js('genreVue().join()'), 'ancetres,nils');
ouvrir('/carte?voir=g.2&depuis=hugo', {});
js('monde.d = null;');
assert.deepEqual(lu('[...gensFiltres()].sort()'), ['aime', 'berthe', 'come', 'flore', 'hugo', 'iris', 'jade', 'nils'], 'le compte repart de « Vu depuis » (hugo)');
ouvrir('/carte?jusque=1800', {});
js('monde.d = null;');
assert.equal(js('gensFiltres().has("aime")'), false, 'Aimé (1760) écarté par jusque=1800 sans monde.d');
assert.equal(js('gensFiltres().has("hugo")'), true, 'Hugo (1830) gardé par jusque=1800 sans monde.d');

// Des adresses hostiles ne cassent rien.
const hostiles = ['exact=1&c=999&noms=__proto__&ecart=constructor&jusque=12&palier=abc&epouse=peut&plus=<script>&rep=__proto__,zzz&voir=g.999&voir=g.__proto__&voir=g.-1&texte=' + 'x'.repeat(5000)
  + '&dom=toString&rang=__proto__&teintes=zz.000000*pp.rouge*p.%3Cb%3E&s=x*y*z&s=1**p.inconnu&s=1**__proto__&s=1**c.a&s=999**p.come&pli=3&nature=%00&tri=hack&ouvert=__proto__&ev=NaN_1_2&trajets=x&depuis=constructor'];
for (const q of hostiles) for (const page of ['/', '/noms', '/preuves', '/ancetres', '/carte', '/arbre/__proto__/x', '/vies/__proto__', '/lien/constructor']) {
  ouvrir(`${page}?${q}`);
  assert.equal(lu('etat.niveau'), 2, page); assert.equal(lu('monde.opt.noms'), 'complet'); assert.equal(lu('monde.opt.ecart'), 'normal'); assert.equal(lu('monde.opt.jusque ?? null'), null); assert.equal(lu('limiteGens()'), 0, page);
  assert.equal(lu('etat.plus.size'), 0); assert.equal(lu('choixFiltres.size'), 0); assert.ok(lu('texteFiltre.length') <= 100); assert.deepEqual(lu('COULEURS_PERSO'), {}); assert.deepEqual(lu('MARQUES'), []);
}

// Une adresse trop longue perd le moins utile d'abord, et le dit.
js(`var q = new URLSearchParams({ def: 'x', plus: 'AAAAA'.repeat(2000), rep: 'femme' }); raccourcirAdresse('/', q);`);
assert.ok(js(`q.toString().length`) <= 6000); assert.equal(js('q.get("plus").length % 5'), 0); assert.equal(js('q.get("rep")'), 'femme'); assert.ok(lu('manquants').length);

// Ce qui fait un pas de plus pour « Précédent », et ce qui se corrige sur place.
assert.equal(js(`memePage('/personne/nils?z=1_nils_0_0_900&c=3', '/personne/nils')`), true);
assert.equal(js(`memePage('/noms?cherche=a&def=1', '/noms?cherche=ab')`), true);
assert.equal(js(`memePage('/', '/?rep=femme')`), false);
assert.equal(js(`memePage('/', '/?depuis=hugo')`), false);
assert.equal(js(`memePage('/', '/noms')`), false);
assert.equal(js(`memePage('/carte?v=5/1/2/900', '/carte?v=9/1/2/900&an=1850')`), true);
assert.equal(js(`memePage('/carte?jusque=1800', '/carte?jusque=1700')`), false, 'jusque fait un pas pour Précédent');
assert.equal(js(`memePage('/carte?voir=g.5', '/carte?voir=g.8')`), false, 'la limite de générations fait un pas pour Précédent');

// Revenir au panneau d'avant : le bouton du haut et Précédent partagent l'historique du navigateur.
{
  ouvrir('/', {});
  js(`var historique = [{ s: null, a: '/' }], ou = 0, avance = 0, lecture = false, modeCelebres = () => false; LaCarte.panneau = () => LaCarte.G.lieu && { cle: 'l.' + LaCarte.G.lieu.lieux[0], mot: 'Un lieu' };
    var refermes = 0, toutRefermer = () => { refermes++; return true; }, setTimeout = () => 1;
    var history = { get state() { return historique[ou].s; }, pushState(s, _, a) { historique.splice(++ou, 99, { s: JSON.parse(JSON.stringify(s)), a }); }, replaceState(s, _, a) { historique[ou] = { s: JSON.parse(JSON.stringify(s)), a }; }, go(n) { avance = n; ou += n; recul = 0; } };
    location = { origin: 'https://exemple.invalid', get pathname() { return historique[ou].a; }, search: '', hash: '' };
    var geste = (ouCa, type = 'click', key = '') => noterOrigine({ type, key, target: { closest: (s) => (s === '#contenu' ? ouCa !== 'dessin' : s.includes('.menu') ? ouCa === 'menu' : ouCa === 'cote') } });
    var montrerIci = (x) => { Object.assign(etat, { vue: 'arbre', choisi: null, nom: null, seul: false }); LaCarte.G.lieu = null; Object.assign(etat, x); }, aller = (x, ouCa) => { geste(ouCa); montrerIci(x); const a = adresse().split('?')[0]; ecrirePas(a, a !== historique[ou].a); };
    ecrirePas('/', false);`);
  const fil = () => lu('filIci().map((x) => x.mot)'), pas = (code) => { js(code); return fil(); };
  assert.deepEqual(pas(`aller({ choisi: 'nils' }, 'dessin')`), [], 'ouvert depuis le dessin : rien derrière');
  assert.deepEqual(pas(`aller({ nom: 'Morvandel' }, 'panneau')`), ['Nils Morvandel']);
  assert.deepEqual(pas(`geste('panneau'); geste('menu'); aller({ choisi: 'flore' }, 'menu')`), ['Nils Morvandel', 'Famille Morvandel'], 'par le menu d’une ligne du panneau');
  assert.deepEqual(pas(`aller({ vue: 'carte', choisi: 'flore' }, 'panneau')`), ['Nils Morvandel', 'Famille Morvandel'], 'la même personne sur la carte n’est pas un pas de plus');
  assert.deepEqual(pas(`montrerIci({ vue: 'carte' }); LaCarte.G.lieu = { lieux: ['x'] }; geste('panneau'); ecrirePas('/carte/lieu/x', true)`), ['Nils Morvandel', 'Famille Morvandel', 'Flore de Verlune']);
  assert.equal(js('reculer(); avance'), -1); js(`montrerIci({ vue: 'carte', choisi: 'flore' })`);
  assert.equal(js('reculer(); avance'), -2, 'retour à la famille, par-dessus l’arbre où Flore était déjà'); js(`montrerIci({ nom: 'Morvandel' })`);
  assert.deepEqual(fil(), ['Nils Morvandel']); assert.equal(js('historique[ou].a'), '/nom/Morvandel');
  assert.deepEqual(pas(`aller({ choisi: 'iris' }, 'cote')`), ['Nils Morvandel'], 'passer au voisin dans le panneau garde le pas d’avant');
  assert.deepEqual(pas(`geste('panneau', 'keydown', 'ArrowUp'); montrerIci({ choisi: 'hugo' }); ecrirePas('/personne/hugo', true)`), [], 'une flèche se promène dans l’arbre');
  assert.equal(js('reculer(); refermes'), 1, 'rien derrière : on ferme'); assert.deepEqual(pas(`aller({}, 'panneau')`), [], 'une liste n’a pas de pas d’avant');
  assert.deepEqual(pas(`aller({ choisi: 'come' }, 'panneau')`), ['Branches']);
}

console.log('Liens : chaque vue se refait depuis son adresse.');
