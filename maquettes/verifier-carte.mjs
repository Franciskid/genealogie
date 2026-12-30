// Vérifie les calculs de la carte, avec des personnes et des lieux inventés :
//   node maquettes/verifier-carte.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = vm.createContext({});
vm.runInContext(`${fs.readFileSync(new URL('./carte/calcul.js', import.meta.url), 'utf8')}
;globalThis.f = { platLieu, lecteurDeLieux, viesEtLieux, principal, deduireLieux, lieuEnAnnee, mercator, rayonNuage, grouper, tournesol, PAS_MAX, kmEntre, etapesAvecMaisons };`, ctx);
const f = ctx.f, ANS = 2026, plat = (x) => JSON.parse(JSON.stringify(x)); // les objets du bac à sable, comparables ici

/* Lire un lieu */
const carte = {
  lieux: { 'Bourg-Fictif (Aisne)': { id: 'a' }, 'St-Invente': { id: 'b' } },
  points: { a: { nom: 'Bourg-Fictif', lat: 49, lon: 3, precision: 'commune' }, b: { nom: 'Saint-Inventé', lat: 45, lon: 1, precision: 'commune' }, c: { nom: 'Val-Imaginaire', lat: 45.02, lon: 1.02, precision: 'commune' } },
  residences: [{ personne: 'alba', id: 'c', adresse: '3 rue Rêvée', date: '1930' }],
};
const lire = f.lecteurDeLieux(carte);
assert.equal(lire('Bourg-Fictif (Aisne)'), 'a', 'écriture exacte');
assert.equal(lire('saint invente'), 'b', 'accents, tirets et « St »');
assert.equal(lire('Val-Imaginaire, chez ses parents'), 'c', 'ce qui précise ne gêne pas');
assert.equal(lire('Nulle-Part'), null);
assert.equal(lire(''), null);

/* Les vies */
const personne = (id, plus) => ({ id, ne: null, yPos: 1900, mort: null, unions: [], parents: [], famille: null, ...plus });
const union = { pere: 'bruno', mere: 'alba', annee: 1925, lieu: 'St-Invente', enfants: ['carla'] };
const P = new Map([
  personne('alba', { ne: 1900, yPos: 1900, mort: 1980, lieu: 'Bourg-Fictif (Aisne)', lieuMort: 'Nulle-Part', unions: [union] }),
  personne('bruno', { ne: 1898, yPos: 1898, unions: [union] }),
  personne('carla', { yPos: 1928, parents: ['alba', 'bruno'] }),
  personne('dino', { yPos: 1960, parents: ['carla'], lieu: 'Contrat devant maître Fictif' }),
  personne('seul', { yPos: 1700 }),
].map((p) => [p.id, p]));
P.get('carla').unions = [{ pere: null, mere: 'carla', enfants: ['dino'] }];
const { vies, aSituer } = f.viesEtLieux(P, carte, ANS);
assert.deepEqual(plat(vies.get('alba').map((e) => [e.k, e.id])), [['naissance', 'a'], ['mariage', 'b'], ['residence', 'c']], 'dans l’ordre ; un décès au lieu inconnu manque');
assert.deepEqual(plat([...aSituer]), [['Nulle-Part', 1]], 'à situer, sans les contrats');
assert.equal(f.principal(vies.get('alba')).id, 'a');
assert.equal(f.principal(vies.get('bruno')).id, 'b', 'sans naissance : le mariage');

const installe = f.viesEtLieux(new Map([['elio', personne('elio', { yPos: 1950, adresses: [{ lieu: 'Val-Imaginaire', date: 'vers 1980' }] })]]), carte, ANS).vies.get('elio');
assert.deepEqual(plat(installe.map((e) => [e.k, e.id, e.an])), [['residence', 'c', 1980]], 'une adresse ajoutée à la fiche');

/* Deviner d'après les siens */
const { deduits, sans } = f.deduireLieux(P, vies);
assert.equal(deduits.get('carla').id, 'a', 'd’un parent : son lieu de naissance');
assert.equal(deduits.get('carla').source, 'alba');
assert.equal(deduits.get('dino').pas, 2);
assert.equal(deduits.get('dino').source, 'alba', 'la source reste la personne dont le lieu est connu');
assert.deepEqual(plat(sans), ['seul']);
assert.equal(f.deduireLieux(P, vies, 1).deduits.has('dino'), false, 'on ne devine pas trop loin');

/* Une année donnée */
const alba = P.get('alba'), e = vies.get('alba');
assert.equal(f.lieuEnAnnee(alba, e, null, 1890, ANS), null, 'pas encore née');
assert.equal(f.lieuEnAnnee(alba, e, null, 1910, ANS), 'a');
assert.equal(f.lieuEnAnnee(alba, e, null, 1927, ANS), 'b');
assert.equal(f.lieuEnAnnee(alba, e, null, 1950, ANS), 'c');
assert.equal(f.lieuEnAnnee(alba, e, null, 1990, ANS), null, 'morte');
assert.equal(f.lieuEnAnnee(P.get('carla'), undefined, deduits.get('carla'), 1950, ANS), 'a');

/* Rassembler */
const lieux = ['a', 'b', 'c'].map((id) => { const q = carte.points[id], [x, y] = f.mercator(q.lon, q.lat); return { id, x, y, n: id === 'c' ? 9 : 2 }; });
const loin = f.grouper(lieux, 4, 44);
assert.deepEqual(plat(loin.map((g) => [g.tete, g.n, g.lieux.length])), [['c', 11, 2], ['a', 2, 1]], 'de loin, le nuage se pose sur le plus peuplé');
const pres = f.grouper(lieux, 12, 44);
assert.equal(pres.length, 3);
assert.ok(pres.every((g) => g.place >= 44), 'jamais plus serrés que la distance demandée');
const t = f.tournesol(50, 10, 5);
assert.equal(t.length, 50);
const rayon = (q) => Math.hypot(q.x, q.y);
assert.ok(Math.max(...t.slice(0, 10).map(rayon)) <= Math.min(...t.slice(10).map(rayon)), 'les premiers au cœur');
assert.ok(Math.max(...t.map(rayon)) <= f.rayonNuage(50, 5));

/* Terres + Maisons ensemble, et aucune option n'en éteint une autre */
{
  const lire = (nom) => fs.readFileSync(new URL(nom, import.meta.url), 'utf8');
  const d3Js = 'var self = globalThis, window = globalThis;' + lire('./vendor/d3.min.js');
  const c2 = vm.createContext({ console, URLSearchParams, performance, requestAnimationFrame: () => 0, cancelAnimationFrame: () => {}, matchMedia: () => ({ matches: false }), addEventListener: () => {} });
  const stubEl = () => {
    const cls = new Set();
    return { hidden: false, textContent: 'Test', offsetWidth: 42, classList: { toggle(k, v) { v == null ? (cls.has(k) ? cls.delete(k) : cls.add(k)) : v ? cls.add(k) : cls.delete(k); }, contains: (k) => cls.has(k), add: (k) => cls.add(k), remove: (k) => cls.delete(k) }, style: { setProperty() {} }, dataset: {}, children: [], addEventListener() {}, querySelector: () => stubEl(), querySelectorAll: () => [], getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }), setAttribute() {}, remove() {}, append() {} };
  };
  c2.document = { documentElement: stubEl(), addEventListener() {}, createElement: () => stubEl(), dispatchEvent() {}, activeElement: null };
  c2.$ = () => stubEl(); c2.$$ = () => []; c2.contenu = stubEl();
  c2.html = (s) => String(s ?? ''); c2.maj = (s) => (s ? s[0].toUpperCase() + s.slice(1) : ''); c2.typo = (s) => String(s ?? '');
  c2.nombre = (n) => String(n); c2.pluriel = (n, m) => `${n} ${m}`; c2.petit = () => false; c2.relire = () => null; c2.retenir = () => {};
  c2.nomComplet = (id) => id; c2.prenomDe = (id) => id; c2.lienCourt = () => ''; c2.lienDit = () => ''; c2.filDe = () => ''; c2.loinDeSoi = () => 1;
  c2.couleurDe = () => '#888'; c2.ligne = () => ''; c2.sourcesHtml = () => ''; c2.remplir = () => {}; c2.ecrire = () => {}; c2.eclairer = () => {}; c2.volet = () => {};
  c2.porteNom = (p, nom) => p?.nom === nom;
  c2.Affichage = { suivre() {} };
  c2.Titres = { actif: () => Boolean(c2.monde.opt.titres), encre: () => '#7a5a18' };
  c2.PARAMETRES_VUE = [];
  c2.VIES = { terres: 2, maisons: [{ id: 'm1', nom: 'Château de Test', lat: 46, lon: 2, personnes: [{ id: 'a' }] }], titres: { a: { titre: 'Comte de Test', rang: 'comte', terre: 'Test' } } };
  c2.P = new Map([['a', { id: 'a', nom: 'Alpha', ne: 1850, yPos: 1850 }], ['b', { id: 'b', nom: 'Beta', ne: 1860, yPos: 1860 }]]);
  c2.VIP = new Map([['a', { id: 'a' }]]);
  c2.etat = { vue: 'carte', choisi: null, nom: null, seul: false, moi: 'a' };
  c2.monde = { opt: { maisons: true, personnalites: true, blasons: true, titres: true, jusque: 1800 }, sombre: false, repere: new Set(['a', 'b']) };
  let terresFermees = 0;
  c2.LaCarte = { G: { map: { getZoom: () => 9, project: ([x, y]) => ({ x: 200 + x * 10, y: 200 + y * 10 }), flyTo() {}, triggerRepaint() {}, getSource: () => null, getStyle: () => null, on() {} }, an: null, commandes: [], noms: [], l: 1000, h: 700, ml: { Marker: class { constructor(o) { this.el = o.element; } setLngLat() { return this; } addTo() { return this; } getElement() { return this.el; } remove() {} } } }, montres: () => new Set(['a', 'b']), retenu: () => (id) => c2.VIP.has(id) && (!c2.etat.nom || c2.porteNom(c2.P.get(id), c2.etat.nom)) && (!c2.monde.repere || c2.monde.repere.has(id)), enAnnee: () => true, marges: () => ({ top: 80, bottom: 80, left: 40, right: 40 }), titrer() {}, redessiner() {}, demander() {} };
  vm.runInContext(`${d3Js}\n${lire('./maisons.js')}\n${lire('./terres.js')}`, c2);
  // Allumer les terres alors que les maisons sont déjà allumées : les deux restent actifs ensemble.
  vm.runInContext(`PARAMETRES_VUE.at(-1).lire(new URLSearchParams('terres=1'), { exact: true });`, c2);
  assert.equal(vm.runInContext('Maisons.ouvert()', c2), true, 'Maisons reste actif');
  assert.equal(vm.runInContext('Terres.actif()', c2), true, 'Terres reste actif avec Maisons allumé');
  // Toutes les autres options restent actives ensemble sans s'éteindre mutuellement.
  assert.deepEqual(plat(vm.runInContext('[monde.opt.personnalites, monde.opt.blasons, monde.opt.titres, monde.opt.maisons, Terres.actif()]', c2)), [true, true, true, true, true], 'toutes les options cohabitent');
  // Maisons.boites() réserve aussi le nom de la maison quand elle est nommée (pour que les noms des terres ne la couvrent pas).
  vm.runInContext(`Maisons.peindre();`, c2);
  assert.equal(vm.runInContext('Maisons.boites().length', c2), 2, 'une boîte pour le repère et une pour son nom');
  // Ouvrir une maison ferme proprement la fiche d'une terre si elle était ouverte.
  vm.runInContext(`const f = Terres.fermer; Terres.fermer = (...a) => { globalThis.__tf = (globalThis.__tf || 0) + 1; return f(...a); }; Maisons.voir('m1', { bouge: false });`, c2);
  assert.equal(c2.__tf, 1, 'ouvrir une maison ferme la fiche d’une terre');
  assert.equal(vm.runInContext('Terres.actif()', c2), true, 'ouvrir une maison ne coupe pas les terres');
  // Basculer Maisons ne coupe pas Terres, et inversement.
  vm.runInContext(`Maisons.basculer(false); Maisons.basculer(true);`, c2);
  assert.equal(vm.runInContext('Terres.actif() && Maisons.ouvert()', c2), true, 'basculer Maisons laisse Terres actif');
  // Retenu combine personnalites + nom + repere sans qu'un filtre en éteigne un autre.
  c2.etat.nom = 'Beta';
  assert.equal(vm.runInContext('LaCarte.retenu()("a")', c2), false, 'personnalites + nom : Alpha exclu');
  assert.equal(vm.runInContext('LaCarte.retenu()("b")', c2), false, 'personnalites + nom : Beta non VIP exclu');
  c2.etat.nom = 'Alpha';
  assert.equal(vm.runInContext('LaCarte.retenu()("a")', c2), true, 'personnalites + nom + repere : Alpha retenu');
  c2.monde.repere = new Set(['b']);
  assert.equal(vm.runInContext('LaCarte.retenu()("a")', c2), false, 'personnalites + nom + repere : Alpha hors repere exclu');
}

/* Maisons à leur seule place géographique, et trajets de vie avec maisons */
{
  const carteJs = fs.readFileSync(new URL('./carte.js', import.meta.url), 'utf8');
  assert.equal(carteJs.includes('Maisons.vignettes'), false, 'carte.js ne pose plus de vignettes de maisons hors de leurs coordonnées');
  const pts = {
    valmorin: { nom: 'Valmorin', lat: 43.5, lon: 1.6 },
    toulouse: { nom: 'Toulouse', lat: 43.6047, lon: 1.4442 },
    brecheEv: { nom: 'Brècheville (château de Brèche)', lat: 44.60003, lon: 1.30007 },
  };
  const breche = { id: 'breche', nom: 'Château de Brèche', lat: 44.6, lon: 1.3 };
  const fief = { id: 'fief', nom: 'Château du Fief', lat: 45.8, lon: 0.9 };
  const manoir = { id: 'manoir', nom: 'Manoir sans date', lat: 44.2, lon: 0.5 };
  const etapes = [
    { k: 'naissance', an: 1860, date: '1860', id: 'valmorin' },
    { k: 'mariage', an: 1882, date: '1882', id: 'toulouse' },
    { k: 'deces', an: 1923, date: '1923', id: 'brecheEv' },
  ];
  const r = plat(f.etapesAvecMaisons(etapes, [
    { c: breche, x: { lien: 'décès', debut: null, fin: 1923 } },
    { c: fief, x: { lien: 'propriétaire', debut: 1890, fin: 1910 } },
    { c: manoir, x: { lien: 'habite', debut: null, fin: null } },
  ], (id) => pts[id]));
  assert.equal(r.chemin.length, 3, 'décès à la maison fusionné avec le même événement, pas de doublon');
  assert.equal(r.chemin[2].maison.id, 'breche', 'le décès prend les coordonnées exactes de la maison');
  assert.equal(r.chemin[2].lat, breche.lat);
  assert.equal(r.attaches.length, 2, 'propriétaire et lien non daté hors du chemin ordonné');
  assert.equal(r.attaches.find((a) => a.maison.id === 'fief').tirete, true, 'propriétaire en pointillé');
  assert.equal(r.attaches.find((a) => a.maison.id === 'manoir').tirete, false, 'habite non daté sans flèche ni pointillé');
  const avant = plat(f.etapesAvecMaisons(etapes, [{ c: breche, x: { lien: 'décès', debut: null, fin: 1923 } }], (id) => pts[id], 1885));
  assert.deepEqual(avant.chemin.map((e) => e.id), ['valmorin', 'toulouse'], 'le curseur d’année masque les étapes ultérieures');
  // Une résidence datée à la maison s'intercale à sa vraie date.
  const avecHabite = plat(f.etapesAvecMaisons(etapes.slice(0, 1), [{ c: breche, x: { lien: 'habite', debut: 1895, fin: 1915 } }], (id) => pts[id]));
  assert.deepEqual(avecHabite.chemin.map((e) => [e.id, e.an]), [['valmorin', 1860], ['maison:breche', 1895]]);
}

/* ---------- Dans la vraie page : « Points », « Noms des familles », « Régions de France » (famille et lieux inventés) ---------- */

const { chrome, ouvrirSite } = await import('./essai-site.mjs');
if (!chrome) { console.log('La carte : tous les calculs sont justes. La page n’est pas vérifiée : il faut Chrome'); process.exit(0); }

// Des villes connues, pour savoir dans quelle région chacune tombe ; la famille qui y vit est inventée.
const VILLES = { Paris: [48.8566, 2.3522, 'Île-de-France'], Rennes: [48.1173, -1.6778, 'Bretagne'], Toulouse: [43.6047, 1.4442, 'Occitanie'], Lyon: [45.764, 4.8357, 'Auvergne-Rhône-Alpes'], Dijon: [47.322, 5.0415, 'Bourgogne-Franche-Comté'], Bordeaux: [44.8378, -0.5792, 'Nouvelle-Aquitaine'],
  Caen: [49.1829, -0.3707, 'Normandie'], Lille: [50.6292, 3.0573, 'Hauts-de-France'], Strasbourg: [48.5734, 7.7521, 'Grand Est'], Orleans: [47.9029, 1.9093, 'Centre-Val de Loire'], Nantes: [47.2184, -1.5536, 'Pays de la Loire'], Marseille: [43.2965, 5.3698, 'Provence-Alpes-Côte d’Azur'], Ajaccio: [41.9192, 8.7386, 'Corse'],
  'Pointe-à-Pitre': [16.2411, -61.5331, 'Guadeloupe'], 'Fort-de-France': [14.6161, -61.0588, 'Martinique'], Cayenne: [4.9224, -52.3135, 'Guyane'], 'Saint-Denis': [-20.8823, 55.4504, 'La Réunion'], Mamoudzou: [-12.7806, 45.2279, 'Mayotte'], Vertou: [47.1689, -1.4696, 'Pays de la Loire'] }; // Vertou touche Nantes : de loin, les deux se réunissent
const AILLEURS = { 'Genève': [46.2044, 6.1432, 'Suisse'], Londres: [51.5074, -0.1278, 'Royaume-Uni'] };
const personnes = [], unions = [];
const gens = (id, prenom, nom, ne, lieu, sexe = 'M') => { personnes.push({ id, prenom, nom, sexe, naissance: { date: String(ne), lieu }, ...(ne < 1940 ? { deces: { date: String(ne + 60) } } : {}) }); return id; };
const foyer = (pere, mere, ...enfants) => unions.push({ pere, mere, enfants });
gens('zoe', 'Zoé', 'Valbrune', 1990, 'Paris', 'F');
gens('p', 'Aubin', 'Valbrune', 1960, 'Rennes'); gens('m', 'Iris', 'Castelor', 1962, 'Toulouse', 'F'); foyer('p', 'm', 'zoe');
gens('pp', 'Basile', 'Valbrune', 1930, 'Rennes'); gens('pm', 'Clio', 'Morandel', 1932, 'Bordeaux', 'F'); gens('mp', 'Dorian', 'Castelor', 1931, 'Toulouse'); gens('mm', 'Elise', 'Ferrandel', 1933, 'Lyon', 'F');
foyer('pp', 'pm', 'p'); foyer('mp', 'mm', 'm');
gens('ppp', 'Florent', 'Valbrune', 1900, 'Rennes'); gens('ppm', 'Gaia', 'Ostrel', 1902, 'Bordeaux', 'F'); foyer('ppp', 'ppm', 'pp');
for (let i = 1; i <= 6; i++) foyer('ppp', 'ppm', gens(`r${i}`, `Frère${i}`, 'Valbrune', 1920 + i, 'Rennes')); // beaucoup de monde au même endroit
for (let i = 1; i <= 4; i++) foyer('ppp', 'ppm', gens(`b${i}`, `Sœur${i}`, 'Valbrune', 1928 + i, 'Bordeaux', 'F')); // Bordeaux : une branche surtout
foyer('ppp', 'ppm', gens('n1', 'Lou', 'Valbrune', 1921, 'Nantes'), gens('v1', 'Noa', 'Valbrune', 1923, 'Vertou'));
gens('mmp', 'Hector', 'Ferrandel', 1905, 'Dijon'); gens('mmm', 'Ilse', 'Quenneville', 1907, 'Genève', 'F'); foyer('mmp', 'mmm', 'mm', gens('tante', 'Judith', 'Ferrandel', 1935, 'Londres', 'F'), gens('cous', 'Kilian', 'Ferrandel', 1937, 'Bordeaux'));
const DONNEES = {
  famille: { depart: 'zoe', personnes, unions },
  carte: { lieux: Object.fromEntries(Object.keys({ ...VILLES, ...AILLEURS }).map((v) => [v, { id: v }])), points: Object.fromEntries(Object.entries(VILLES).map(([v, [lat, lon]]) => [v, { nom: v, lat, lon, precision: 'commune', pays: 'France' }]).concat(Object.entries(AILLEURS).map(([v, [lat, lon, pays]]) => [v, { nom: v, lat, lon, precision: 'commune', pays }]))), residences: [], sans: [] },
  personnalites: { personnes: [], familles: [] },
  vies: { recits: [], groupes: [], metiers: [], honneurs: [], points: {}, conflits: [], guerres: [], terres: 1, maisons: [], titres: { ppp: { rang: 'comte', titre: 'Comte', terre: 'Valbrune', confiance: 'à confirmer' } } },
  terres: [],
};

const site = await ouvrirSite(DONNEES, 'zoe'), { egal, ok, js, calme, aller, jusqua, attendre, fin, compte } = site;
try {
  const carte = async (q = '', prefs = {}) => { await aller(`/carte?v=5.2/46.5/2.5${q}`, prefs); await jusqua('la carte se dessine', 'Boolean(LaCarte.G.map && LaCarte.G.disques.length && LaCarte.G.apres.size)'); await attendre(350); };
  const regions = () => jusqua('les régions sont comptées', '[...Array(18).keys()].some((i) => Regions.compte(i))');
  // Ce qu'écrit la toile des gens pendant une image.
  const ecrits = () => js(`(() => { const l = [], f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { l.push(String(t)); return f.call(this, t, ...a); }; try { LaCarte.G.map.fire('render'); } finally { CanvasRenderingContext2D.prototype.fillText = f; } return l; })()`);
  const lieuxMontres = () => js(`new Set([...gensMontres()].map((id) => LaCarte.G.apres.get(id)?.g.tete).filter(Boolean)).size`);
  const tailles = () => js(`Object.fromEntries(LaCarte.G.groupes.map((g) => [g.n, +g.R.toFixed(3)]))`);

  /* Un point par lieu, à sa place exacte */
  await carte(); ok((await js('LaCarte.G.groupes.some((g) => g.lieux.length > 1)')), 'regroupés : des lieux voisins sont réunis');
  await carte('&points=lieu'); egal(await js('Affichage.etiquettes().map((x) => [x.id, x.t])'), [['points', 'Points à leur place']]);
  egal(await js('LaCarte.G.groupes.length'), await lieuxMontres(), 'autant de points que de lieux');
  ok(await js('LaCarte.G.groupes.every((g) => g.lieux.length === 1)'), 'aucun lieu réuni à un autre');
  for (const zoom of [4.2, 7, 11]) {
    await js(`LaCarte.G.map.jumpTo({ center: [${VILLES.Rennes[1]}, ${VILLES.Rennes[0]}], zoom: ${zoom} }); 0`); await attendre(120);
    const ecart = await js(`(() => { const m = LaCarte.G.map; return Math.max(...LaCarte.G.disques.map((d) => { const q = LaCarte.G.donnees.points[d.g.tete], p = m.project([q.lon, q.lat]); return Math.hypot(p.x - d.x, p.y - d.y); })); })()`);
    ok(ecart < 0.01 && await js('LaCarte.G.disques.length > 0'), `à leur place au zoom ${zoom}`);
    ok(await js('[...LaCarte.G.apres.values()].every((b) => !b.ox && !b.oy)'), 'personne n’est écarté');
    const r = Object.values(await tailles()); ok(r.every((x) => x >= 3 && x <= 10.5 * 1.15 + 0.001), `tailles de 3 à 12 : ${r}`);
    const t = await tailles(); ok(t[1] < Math.max(...Object.entries(t).filter(([n]) => n > 1).map((e) => e[1])), 'plus gros quand il y a plus de monde');
  }
  await carte('&points=lieu'); const toutes = await tailles();
  await carte('&points=lieu&voir=a.zoe'); const ancetresSeuls = await tailles();
  for (const [n, r] of Object.entries(ancetresSeuls)) if (toutes[n]) egal(r, toutes[n], `${n} personnes : la même taille avec ou sans filtre`);
  egal(await js('LaCarte.G.groupes.length'), await lieuxMontres(), 'et toujours un point par lieu montré');

  // Le survol et le clic disent et ouvrent ce lieu-là ; un petit point sur un gros reste atteignable.
  await carte('&points=lieu');
  const sur = (lieu, quoi) => js(`(() => { const q = LaCarte.G.donnees.points[${JSON.stringify(lieu)}], point = LaCarte.G.map.project([q.lon, q.lat]); LaCarte.G.map.fire('${quoi}', { point, originalEvent: { target: document.body, pointerType: 'mouse' } }); })()`);
  await sur('Rennes', 'mousemove'); ok((await js(`document.querySelector('#bulle2').textContent`)).startsWith('Rennes'), 'la bulle dit le lieu');
  await sur('Rennes', 'click'); egal(await js('LaCarte.G.lieu.lieux'), ['Rennes']);
  await carte('&points=lieu'); // Nantes et Vertou se touchent : le centre le plus proche gagne
  for (const lieu of ['Nantes', 'Vertou']) { await sur(lieu, 'mousemove'); ok((await js(`document.querySelector('#bulle2').textContent`)).startsWith(lieu), `sur ${lieu}, c’est ${lieu}`); }

  // Gardé dans les préférences et dans l'adresse ; un ancien lien s'ouvre comme avant.
  await carte('', { 'genealogie-affichage': '{"points":"lieu","familles":false,"regions":true}' }); egal(await js('[monde.opt.points, monde.opt.familles, monde.opt.regions]'), ['lieu', false, true], 'les préférences');
  await carte('&exact=1', { 'genealogie-affichage': '{"points":"lieu","familles":false,"regions":true}' }); egal(await js('[monde.opt.points, monde.opt.familles, monde.opt.regions]'), ['groupes', true, false], 'un lien copié sans ces réglages');
  await carte('&points=lieu&familles=0&regions=1'); egal(await js(`['points', 'familles', 'regions'].map((k) => new URL(adresse({ copie: true }), location.origin).searchParams.get(k))`), ['lieu', '0', '1'], 'le lien copié les porte');
  egal(await js('Affichage.etiquettes().map((x) => x.t).sort()'), ['Points à leur place', 'Régions de France', 'Sans les noms de famille']);
  for (const id of ['points', 'regions', 'familles']) await site.clic(`#vues [data-raz="${id}"]`);
  egal(await js('[monde.opt.points, monde.opt.familles, monde.opt.regions, Affichage.etiquettes().length]'), ['groupes', true, false, 0], '× rend la valeur d’origine');
  egal(await js(`new URLSearchParams(location.search).has('points')`), false);

  /* Sans les noms des familles : seuls les points */
  const DE_GROUPE = /Valbrune|Castelor|Ferrandel|Morandel|Ostrel|Quenneville|Comte| · \d| et \d+ lieu/;
  for (const points of ['groupes', 'lieu']) {
    await carte(`&points=${points}&blasons=1`);
    ok((await ecrits()).some((t) => DE_GROUPE.test(t)) && await js('LaCarte.G.noms.length > 0'), `${points} : des noms au départ`);
    const dessins = await js('LaCarte.G.groupes.length');
    await js(`Affichage.changer('familles', false); 0`); await attendre(200);
    egal((await ecrits()).filter((t) => DE_GROUPE.test(t)), [], `${points} : plus aucun nom, titre ni compte`);
    egal(await js('[LaCarte.G.noms.length, LaCarte.G.groupes.length, monde.opt.blasons, monde.opt.titres]'), [0, dessins, true, true], 'les points restent, Blasons et Titres gardent leur valeur');
    egal(await js(`[...document.querySelectorAll('#vues [data-raz]')].map((b) => b.dataset.raz).sort()`), points === 'lieu' ? ['familles', 'points'] : ['familles'], 'ni « Blasons » sous le titre tant que les noms sont ôtés');
    await js(`LaCarte.choisir('p'); 0`); await attendre(1800); ok((await ecrits()).some((t) => t.includes('Aubin')), 'la personne choisie garde son nom');
    await js(`Affichage.changer('familles', true); 0`); await attendre(200);
    egal(await js(`[...document.querySelectorAll('#vues [data-raz]')].map((b) => b.dataset.raz).includes('blasons')`), true, 'les noms revenus, « Blasons » se dit de nouveau');
  }

  /* Les régions */
  await carte('&regions=1'); await regions();
  for (const [ville, [lat, lon, nom]] of Object.entries(VILLES)) egal(await js(`Regions.nom(Regions.deLieu({ lat: ${lat}, lon: ${lon}, pays: 'France' }))`), nom.replace('Côte d’Azur', "Côte d'Azur"), ville);
  for (const [ville, [lat, lon, pays]] of Object.entries(AILLEURS)) egal(await js(`Regions.deLieu({ lat: ${lat}, lon: ${lon}, pays: '${pays}' })`), -1, `${ville} : à l’étranger`);
  egal(await js(`Regions.deLieu({ lat: 46, lon: -8, pays: 'France' })`), -1, 'en pleine mer');
  // Un lieu de la côte qui tombe juste en dehors du contour : la région la plus proche.
  egal(await js(`(() => { const lat = 44.5; let lon = -1; while (Regions.deLieu({ lat, lon, pays: 'Suisse' }) >= 0 && lon > -3) lon -= 0.002; return [Regions.nom(Regions.deLieu({ lat, lon: lon - 0.02, pays: 'France' })), Regions.deLieu({ lat, lon: lon - 0.3, pays: 'France' })]; })()`), ['Nouvelle-Aquitaine', -1]);
  const R = (nom) => `Regions.indice(${JSON.stringify(nom)})`;
  // Chacun compte une fois : les régions et l'étranger font tout le monde.
  await carte('&regions=1&points=lieu'); await regions();
  egal(await js(`[...Array(18).keys()].reduce((n, i) => n + (Regions.compte(i)?.n || 0), 0) + [...LaCarte.G.apres.values()].filter((b) => ['Genève', 'Londres'].includes(b.g.tete)).length`), await js('LaCarte.G.apres.size'));
  await carte('&regions=1'); await regions();
  // Une seule personne : exactement sa couleur, à la force la plus faible.
  egal(await js(`[Regions.compte(${R('Bourgogne-Franche-Comté')}).n, Regions.couleur(${R('Bourgogne-Franche-Comté')}).join()]`), [1, await js(`couleurDe('mmp').match(/\\d+/g).slice(0, 3).join()`)]);
  const plein = await js('Math.max(...[...Array(18).keys()].map((i) => Regions.compte(i)?.n || 0))'), forces = await js(`[1, 2, 5, ${plein}].map((n) => Regions.force(n))`), fort = forces.at(-1);
  ok(forces.every((x, i) => !i || x > forces[i - 1]) && Math.abs(fort - 0.72) < 1e-9, `la force croît avec le nombre : ${forces}`);
  ok(await js(`Regions.force(${plein} / 10)`) < fort / 4, 'peu de monde : presque le gris du fond');
  // Quatre pour un : plus près de la couleur la plus nombreuse.
  ok(await js(`(() => { const a = [213, 50, 75], b = [13, 154, 134], c = Regions.melanger([[a, 4], [b, 1]]), d = (x, y) => Math.hypot(...x.map((v, i) => v - y[i])); return d(c, a) < d(c, b) / 2 && Regions.melanger([[a, 1]]) === a; })()`), '80 / 20 : proche de la couleur dominante');
  { const i = R('Nouvelle-Aquitaine'); ok(await js(`(() => { const c = Regions.couleur(${i}), de = (id) => couleurDe(id).match(/\\d+/g).slice(0, 3).map(Number), d = (x) => Math.hypot(...c.map((v, k) => v - x[k])); return d(de('ppp')) < d(de('cous')); })()`), 'à Bordeaux, la branche la plus nombreuse l’emporte'); }
  // Les filtres et l'année changent ce qui est compté.
  const n = (nom) => js(`Regions.compte(${R(nom)})?.n || 0`);
  const avant = [await n('Bretagne'), await n('Nouvelle-Aquitaine')];
  await carte('&regions=1&voir=a.zoe'); await regions(); ok(await n('Bretagne') < avant[0], '« Mes ancêtres » : moins de monde');
  await carte('&regions=1&an=1910'); await regions(); ok(await n('Nouvelle-Aquitaine') < avant[1], 'en 1910, ceux qui vivaient alors');
  // Un clic là où il n'y a personne sous le doigt : la colonne liste ceux de la région ; le survol donne les parts.
  await carte('&regions=1');  await regions();
  await js(`LaCarte.G.map.jumpTo({ center: [-3.2, 48.2], zoom: 7 }); 0`); await attendre(400);
  const dans = (quoi) => js(`(() => { const point = LaCarte.G.map.project([-3.2, 48.2]); LaCarte.G.map.fire('${quoi}', { point, originalEvent: { target: document.body, pointerType: 'mouse' } }); })()`);
  await dans('mousemove'); ok(/Bretagne.*personne.*%/s.test(await js(`document.querySelector('#bulle2').textContent`)), 'la bulle de la région');
  await dans('click'); await calme(); egal(await js(`[LaCarte.G.lieu.region, document.querySelector('#contenu h2').textContent]`), ['Bretagne', 'Bretagne']);
  ok((await js(`document.querySelector('#contenu').textContent`)).includes('Aubin'), 'ses personnes');
  egal(await js(`new URL(adresse({ copie: true }), location.origin).searchParams.get('region')`), 'Bretagne');
  await aller(await js(`(() => { const u = new URL(adresse({ copie: true }), location.origin); return u.pathname + u.search; })()`)); await jusqua('la région se rouvre', `LaCarte.G.lieu?.region === 'Bretagne'`);

  // Les régions et les terres d'Ancien Régime ne se mêlent pas : l'une éteint l'autre.
  await carte(); await js(`Affichage.changer('terres', true); 0`); egal(await js('Terres.montre()'), true);
  await js(`Affichage.changer('regions', true); 0`); egal(await js('[Terres.montre(), Terres.actif(), monde.opt.regions]'), [false, false, true]);
  await js(`Affichage.changer('terres', true); 0`); egal(await js('[Terres.montre(), monde.opt.regions]'), [true, false]);
  egal(await js('Affichage.etiquettes().map((x) => x.id)'), ['terres']);

  egal(await js('__erreurs'), [], 'aucune erreur dans la page');
  console.log(`La carte : tous les calculs sont justes, et ${compte()} vérifications dans la page sur les points, les noms et les régions.`);
} catch (e) { console.error(e); process.exitCode = 1; } finally { fin(); }
