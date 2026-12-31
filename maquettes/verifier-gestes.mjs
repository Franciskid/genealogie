// Vérifie ce qu'on montre ou masque, la recherche et le menu contextuel, sur une famille inventée :
//   node maquettes/verifier-gestes.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ici = path.dirname(fileURLToPath(import.meta.url));
const lire = (f) => fs.readFileSync(path.join(ici, f), 'utf8');
// Le début d'un fichier, ou un passage : tout ce qui ne touche pas à la page.
const passage = (f, fin, debut = null) => {
  const s = lire(f), a = debut ? s.indexOf(debut) : 0, b = s.indexOf(fin);
  assert.ok(a >= 0 && b > a, `repères introuvables dans ${f}`);
  return s.slice(a, b);
};
const appJs = lire('app.js');
const ligneDe = (motif) => appJs.match(motif)[0];

const ctx = vm.createContext({ console, URLSearchParams, encodeURIComponent, decodeURIComponent });
vm.runInContext([
  'var self = globalThis;', lire('vendor/d3.min.js'), lire('famille.js'), lire('parente.js'), lire('monde.js'),
  ligneDe(/^const html = .*$/m), ligneDe(/^const plat = .*$/m), ligneDe(/^const gensDuNom = .*$/m),
  'var parNom = new Map(), VIES = { recits: [] }, etat = { moi: null }, CENTRE = null, MOI = null, monde = { chemins: new Map() }, filtreDe = new Map(), calculerReperes = () => null;',
  passage('vues.js', '/* ---------- Sous la bannière'),
  passage('chercher.js', 'let numeroZone'),
  passage('menu.js', 'const ICONES'),
  passage('menu.js', 'const rangGroupe', 'const actionsDe ='),
].join('\n;\n'), ctx);
const js = (code) => vm.runInContext(code, ctx);
const liste = (code) => js(`[...${code}].sort().join(' ')`);
const attendu = (code, ...ids) => assert.equal(liste(code), ids.sort().join(' '), code);

// Trois générations : les grands-parents Morvandel et de Verlune, leurs enfants, puis « hugo » qui regarde.
const gens = (id, prenom, nom, sexe, ne, extra = {}) => ({ id, prenom, nom, sexe, naissance: { date: String(ne) }, ...extra });
ctx.brut = {
  personnes: [
    gens('aime', 'Aimé', 'Morvandel', 'M', 1900), gens('berthe', 'Berthe', 'Quercine', 'F', 1903),
    gens('denis', 'Denis', 'de Verlune', 'M', 1901), gens('elise', 'Élise', 'Pralong', 'F', 1905),
    gens('come', 'Côme', 'Morvandel', 'M', 1930), gens('jade', 'Jade', 'Morvandel', 'F', 1933),
    gens('flore', 'Flore', 'de Verlune', 'F', 1932), gens('gaston', 'Gaston', 'de Verlune', 'M', 1929),
    gens('karl', 'Karl', 'Brisac', 'M', 1931), gens('odile', 'Odile', 'Savelin', 'F', 1931),
    gens('lou', 'Lou', 'Brisac', 'F', 1958), gens('paul', 'Fils (prénom inconnu)', 'de Verlune', 'M', 1956),
    gens('hugo', 'Hugo', 'Morvandel', 'M', 1960), gens('iris', 'Iris', 'Morvandel', 'F', 1962),
    gens('mona', 'Mona', 'Savelin', 'F', 1961), gens('nils', 'Nils', 'Morvandel', 'M', 1990),
  ],
  unions: [
    { pere: 'aime', mere: 'berthe', enfants: ['come', 'jade'] }, { pere: 'denis', mere: 'elise', enfants: ['flore', 'gaston'] },
    { pere: 'come', mere: 'flore', date: '1958', enfants: ['hugo', 'iris'] }, { pere: 'karl', mere: 'jade', date: '1957', enfants: ['lou'] },
    { pere: 'gaston', mere: 'odile', enfants: ['paul'] }, { pere: 'hugo', mere: 'mona', date: '1988', enfants: ['nils'] },
  ],
};
js(`({ P, F } = construireDonneesFamille(brut)); MAISONS = construireMaisons(P, F); parNom = d3.group([...P.values()].filter((p) => p.nom), (p) => p.nom);
  etat.moi = CENTRE = 'hugo'; monde.chemins = calculerChemins('hugo').chemins;`);
const voir = (v, s = []) => js(`poserVue(${JSON.stringify(v)}, ${JSON.stringify(s)})`);
const tout = liste('P.keys()');

// Sans filtre, tout le monde est montré.
voir([]);
assert.equal(liste('gensMontres()'), tout);
assert.equal(js('filtre()'), false);

// Une lignée, puis deux filtres qui se croisent.
voir(['d.aime']);
attendu('gensMontres()', 'aime', 'berthe', 'come', 'jade', 'flore', 'karl', 'hugo', 'iris', 'mona', 'lou', 'nils');
assert.equal(js('masque("gaston")'), true);
assert.deepEqual(js('genreVue().join()'), 'descendants,aime');
voir(['d.aime', 'nom.Brisac']);
attendu('gensMontres()', 'karl', 'lou');
voir(['nom.Brisac', 'nom.Savelin']); // deux familles s'ajoutent
attendu('gensMontres()', 'karl', 'lou', 'mona', 'odile');

// Masquer des ancêtres ou des descendants garde la personne ; masquer une branche ne retire que ce qu'on ne rejoint pas autrement.
voir([], ['d.jade']); // son mari reste avec elle
attendu('new Set([...P.keys()].filter(masque))', 'lou');
voir([], ['a.come']);
attendu('new Set([...P.keys()].filter(masque))', 'aime', 'berthe');
voir([], ['b.aime']);
attendu('new Set([...P.keys()].filter(masque))', 'aime');
voir([], ['b.come']);
attendu('new Set([...P.keys()].filter(masque))', 'come', 'aime', 'berthe', 'jade', 'karl', 'lou');
voir([], ['d.come']); // celui qui regarde disparaît s'il fait partie de ce qu'on masque
attendu('new Set([...P.keys()].filter(masque))', 'hugo', 'iris', 'mona', 'nils');

// L'arbre reste d'un seul tenant : ceux qui ne font que relier sont à part.
voir(['nom.Brisac', 'nom.Savelin']);
js('var A = ensembleArbre("tout", null)');
assert.ok(js('["karl", "lou", "mona", "odile"].every((x) => A.tous.has(x))'));
assert.ok(js('[...A.liaisons].every((x) => !gensMontres().has(x) && x !== etat.moi) && A.liaisons.size > 0'));

// L'adresse : ce qui n'existe pas est ignoré, le filtre porté par le chemin n'est pas répété.
voir(['d.aime', 'd.personne', 'nom.Inconnu', 'x.y', 'lieu.'], ['nom.Brisac', 'a.fantome']);
assert.equal(js('JSON.stringify(VUE)'), '{"voir":["d.aime"],"sans":["nom.Brisac"]}');
assert.equal(js('const q = new URLSearchParams(); parametresVue(q, "d.aime"); String(q)'), 'sans=nom.Brisac');
js(ligneDe(/function decoder\(\{[\s\S]*?\n\}/));
assert.equal(js('const r = decoder({ pathname: "/noms", search: "?voir=d.aime&voir=nom.Brisac&sans=a.come", hash: "" }); JSON.stringify([r.voir, r.sans])'), '[["d.aime","nom.Brisac"],["a.come"]]');

// « N'afficher que » : une lignée remplace l'autre, les familles s'ajoutent, et l'on ne reste jamais devant un arbre vide.
js('changerVue = (v, s) => poserVue(v, s)');
const seulement = (sorte, v) => { js(`montrerSeulement("${sorte}", "${v}", {})`); return js('JSON.stringify(VUE)'); };
voir([]);
assert.equal(seulement('d', 'aime'), '{"voir":["d.aime"],"sans":[]}');
assert.equal(seulement('a', 'nils'), '{"voir":["a.nils"],"sans":[]}');
voir(['nom.Brisac']);
assert.equal(seulement('nom', 'Savelin'), '{"voir":["nom.Brisac","nom.Savelin"],"sans":[]}');
voir(['nom.Brisac'], ['d.gaston']);
assert.equal(seulement('d', 'denis'), '{"voir":["d.denis"],"sans":["d.gaston"]}');

// La recherche : les mots soulignés avec ou sans accents, les familles, les proches, les prénoms inconnus.
assert.equal(js('marquer("Élise Pralong", motsDe("elise"))'), '<mark>Élise</mark> Pralong');
assert.equal(js('marquer("Vendée, Aimé de Verlune", motsDe("aime de"))'), 'Vendée, <mark>Aimé</mark> de Verlune');
assert.equal(js('marquer("de Verlune", motsDe("de ver"))'), '<mark>de</mark> <mark>Ver</mark>lune');
assert.equal(js('marquer("<b>", motsDe("b"))'), '&lt;<mark>b</mark>&gt;');
assert.equal(js('trouverFamilles(motsDe("verl")).map((f) => `${f.nom} ${f.n}`).join()'), 'de Verlune 4');
assert.equal(js('trouverFamilles(motsDe("de")).length'), 0);
assert.equal(js('sesProches(P.get("iris"))'), 'fille de Côme et Flore de Verlune');
assert.equal(js('sesProches(P.get("mona"))'), 'épouse d’Hugo Morvandel');
assert.equal(js('prenomEcrit(P.get("paul"))'), '<i>Fils, prénom inconnu</i>');

// Le registre du menu : « si » filtre les actions, « plus » les range à part.
js(`ajouterActions('essai', ({ n }) => [{ groupe: 'ouvrir', texte: 'A' }, { groupe: 'copier', texte: 'B', si: n > 1 }, { plus: true, groupe: 'copier', texte: 'C' },
  { groupe: 'montrer', texte: 'D', sous: [{ texte: 'E', si: () => false }] }]);
  ajouterActions('essai', () => [{ groupe: 'modifier', texte: 'F' }]);`);
assert.equal(js('preparer({ sorte: "essai", n: 1 }).map((a) => a.texte).join()'), 'A,F,Plus');
assert.equal(js('preparer({ sorte: "essai", n: 2 }).map((a) => a.texte).join()'), 'A,B,F,Plus');
assert.equal(js('preparer({ sorte: "rien" }).length'), 0);

// La page charge les nouveaux fichiers dans le bon ordre, et « celebres.js » démarre toujours en dernier.
// Une pièce partagée sans URL ne se dédouble pas et ne certifie pas la filiation.
js(`${passage('reperer.js', 'const motsDuNom')}; ${lire('preuves.js')}`);
js(`chargerFamille.lu = { documents: [{ id: 'vente', titre: 'Maison', date: '1997', dit: 'Achat', fichier: 'doc-test.pdf', references: ['hugo', 'mona'] }] }; poserDocuments()`);
assert.equal(js("preuvesDe('hugo')[0].piece === preuvesDe('mona')[0].piece"), true);
assert.equal(js("preuvesFiliation('hugo').length"), 0);
assert.equal(js("piecesVisibles().length"), 1);
assert.ok(js("piecesVisibles()[0].t.includes('1997')"));
js('chargerFamille.lu.documents = []; poserDocuments()');
assert.equal(js("preuvesDe('hugo').length + piecesVisibles().length"), 0);

const index = lire('index.html'), scripts = [...index.matchAll(/<script src="\/([^"]+)"/g)].map((m) => m[1].split('?')[0]);
assert.ok(scripts.indexOf('chercher.js') < scripts.indexOf('app.js'));
for (const f of ['eventail.js', 'vues.js', 'menu.js']) assert.ok(scripts.indexOf(f) > scripts.indexOf('app.js'), f);
assert.equal(scripts.at(-1), 'celebres.js');
assert.ok(index.includes('href="/menu.css"'));

console.log('Vues, recherche et menu : tout est conforme.');
