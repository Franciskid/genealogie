// Vérifie les numéros, les vivants, la mise en pages et les renvois du livre, sur une famille inventée :
//   node maquettes/verifier-livre.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ici = path.dirname(fileURLToPath(import.meta.url));
const lire = (f) => fs.readFileSync(path.join(ici, f), 'utf8');
const ctx = vm.createContext({ console, Intl, Date });
vm.runInContext(['var self = globalThis;', lire('vendor/d3.min.js'), lire('famille.js'), lire('parente.js'), lire('livre.js'), 'Object.assign(globalThis, { construireDonneesFamille, Livre });'].join('\n;\n'), ctx);
const { Livre } = ctx;

// Une souche, deux fils, leurs enfants qui se marient entre cousins germains, et l'enfant de ce mariage, vivant.
const g = (id, prenom, nom, sexe, ne, mort = null, extra = {}) => ({ id, prenom, nom, sexe, naissance: { date: ne && String(ne), lieu: `Lieu-${id}` }, deces: { date: mort && String(mort) }, ...extra });
const personnes = [
  g('souche', 'Anselme', 'Morvandel', 'M', 1850, 1920), g('femme', 'Ursule', 'Quercine', 'F', 1855, 1930),
  g('a', 'Basile', 'Morvandel', 'M', 1880, 1950), g('b', 'Cyprien', 'Morvandel', 'M', 1882, 1960),
  g('ea', 'Delphine', 'Pralong', 'F', 1884, 1970), g('eb', 'Eudoxie', 'de Verlune', 'F', 1888, 1975),
  g('fils', 'Firmin', 'Morvandel', 'M', 1910, 1990), g('fille', 'Garance', 'Morvandel', 'F', 1912, 2001),
  g('moi', 'Hilaire', 'Morvandel', 'M', 1945), g('epouse', 'Zénobie', 'Quillevère', 'F', 1948, null, { metier: 'Luthière' }),
];
const unions = [
  { id: 'u1', pere: 'souche', mere: 'femme', enfants: ['b', 'a'], date: '1878' },
  { id: 'u2', pere: 'a', mere: 'ea', enfants: ['fils'] }, { id: 'u3', pere: 'b', mere: 'eb', enfants: ['fille'] },
  { id: 'u4', pere: 'fils', mere: 'fille', enfants: ['moi'], date: '1940' },
  { id: 'u5', pere: 'moi', mere: 'epouse', enfants: [], date: '1972-06-03' },
];
const { P, F } = ctx.construireDonneesFamille({ personnes, unions });
ctx.P = P; ctx.F = F;
let checks = 0;
const ok = (c, m) => { assert.ok(c, m); checks++; }, pareil = (a, b, m) => { assert.deepEqual(JSON.parse(JSON.stringify(a)), b, m); checks++; };

// Sosa : les arrière-grands-parents communs reviennent deux fois et gardent le plus petit numéro.
const A = Livre.ascendance('moi', 5);
pareil([...A.sosa], [[1, 'moi'], [2, 'fils'], [3, 'fille'], [4, 'a'], [5, 'ea'], [6, 'b'], [7, 'eb'], [8, 'souche'], [9, 'femme'], [12, 'souche'], [13, 'femme']], 'Sosa');
pareil([...A.renvoi], [[12, 8], [13, 9]], 'Sosa des ancêtres retrouvés par deux chemins');
pareil(Livre.ascendance('moi', 2).sosa.size, 3, 'deux générations : les parents');
pareil(Livre.ascendance('moi', 5, true).sosa.size, A.sosa.size, 'rien au-dessus de la souche : autant de places');
pareil([1, 2, 3, 4, 8, 15].map(Livre.generationDe), [1, 2, 2, 3, 4, 4], 'générations');

// D'Aboville : dans l'ordre des naissances, et l'enfant des deux cousins n'a qu'un numéro.
const D = Livre.descendance('souche', 9);
pareil(D.liste.map((x) => [x.num, x.id]), [['1', 'souche'], ['1.1', 'a'], ['1.1.1', 'fils'], ['1.1.1.1', 'moi'], ['1.2', 'b'], ['1.2.1', 'fille']], 'd’Aboville');
pareil(D.liste.at(-1).enfants, [{ id: 'moi', num: '1.1.1.1', deja: true }], 'le descendant par deux lignes renvoie à son numéro');
pareil(Livre.descendance('souche', 2).liste.map((x) => x.num), ['1', '1.1', '1.2'], 'deux générations');

// Les vivants : le prénom seul, ou rien.
ok(Livre.vivant('moi', 2026) && !Livre.vivant('souche', 2026) && !Livre.vivant('fille', 2026), 'qui est vivant');
P.set('x', { ...P.get('moi'), id: 'x', ne: null, parents: [], unions: [] }); ok(!Livre.vivant('x', 2026), 'sans date ni proche : pas protégé à tort'); P.delete('x');
pareil([Livre.fiche('epouse', { vivants: 'prenom', annee: 2026 }).entier, Livre.fiche('epouse', { vivants: 'prenom', annee: 2026 }).etat], ['Zénobie', ''], 'vivante masquée');

// La mise en pages : une notice ne se coupe pas si elle tient ailleurs, un titre suit ce qu'il annonce, un chapitre commence à droite.
const m = (h, plus = {}) => ({ h, groupe: null, ...plus });
pareil(Livre.paginer([m(60), m(30, { groupe: 1 }), m(30, { groupe: 1 })], 100).pages, [[0], [1, 2]], 'notice entière à la page suivante');
pareil(Livre.paginer([m(90), m(10, { garde: true }), m(20)], 100).pages, [[0], [1, 2]], 'pas de titre orphelin');
pareil(Livre.paginer([m(10, { saut: 'page' }), m(10, { saut: 'droite' })], 100).pages, [[0], [], [1]], 'page de droite');
const longue = Livre.paginer(Array.from({ length: 9 }, () => m(30, { groupe: 2 })), 100); ok(longue.pages.every((p) => p.length <= 3) && longue.pages.flat().length === 9, 'une notice trop longue se coupe entre ses lignes');
pareil(Livre.suite([3, 4, 5, 8, 9, 12]), '3–5, 8, 9, 12', 'suites de pages');

// Un livre entier : chaque renvoi a sa cible, l'index dit les bonnes pages, et rien d'un vivant ne passe.
const o = { centre: 'moi', portee: 'b', generations: 5, vivants: 'prenom', portraits: true, armes: true, recits: true, sources: true, date: new Date(2026, 11, 25), annee: 2026 };
for (const centre of ['moi', 'souche']) for (const vivants of ['prenom', 'omettre']) {
  const livre = Livre.composerLivre({ ...o, centre, vivants }); livre.M.forEach((x) => (x.h = x.nue ? 100 : 22));
  const { pages, pageDe } = Livre.paginer(livre.M, 100), html = [...livre.M, ...Livre.composerFin(livre, pageDe, { ...o, vivants })].map((x) => x.html).join('');
  for (const [, cle] of html.matchAll(/data-ref="([^"]+)"/g)) ok(pageDe[livre.cibles.get(cle)] >= 1, `${centre}, ${vivants} : le renvoi ${cle} a sa page`);
  for (const g2 of Livre.indexNoms(livre.mentions, pageDe)) for (const n of g2.pages) ok(pages[n - 1].some((i) => livre.M[i].html.includes(g2.prenom)), `${g2.prenom} est bien page ${n}`);
  for (const secret of ['Quillevère', 'Luthière', 'Lieu-epouse', 'Lieu-moi', '1948', '1972', '3 juin']) ok(!html.includes(secret), `${centre}, ${vivants} : rien des vivants (${secret})`);
  if (vivants === 'prenom') ok(html.includes('Hilaire'), `${centre} : le prénom seul`); else if (centre === 'souche') ok(!html.includes('Hilaire'), 'un vivant omis ne figure pas'); // au titre, on nomme toujours la personne choisie
}
const livre = Livre.composerLivre(o); livre.M.forEach((x) => (x.h = 10));
ok(Livre.indexNoms(livre.mentions, Livre.paginer(livre.M, 100).pageDe).some((x) => x.entree === 'Verlune (de)'), 'la particule suit le nom dans l’index');
ok(livre.M.some((x) => x.html.includes('Voir les n°s')), 'un ancêtre retrouvé renvoie à son premier numéro');
ok(Livre.composerLivre({ ...o, vivants: 'montrer' }).M.some((x) => x.html.includes('Quillevère') || x.html.includes('Hilaire')), 'montrés en entier quand on le demande');

// L'affiche : tout le monde y est, et l'on refuse de descendre sous six points.
for (const [portee, style] of [['a', 'eventail'], ['a', 'tableau'], ['d', 'tableau'], ['b', 'tableau']]) {
  const r = Livre.composerAffiche({ ...o, centre: portee === 'd' ? 'souche' : 'moi', portee, style, taille: 'A2' });
  ok(r.svg.startsWith('<svg') && !r.illisible && !r.svg.includes('Quillevère') && !/NaN|undefined/.test(r.svg), `affiche ${portee} ${style}`);
}
console.log(`OK — ${checks} vérifications réussies sur le livre`);
