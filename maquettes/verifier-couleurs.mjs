// Vérifie les couleurs par génération, de 2 à 256, sans écran ni données de famille :
//   node maquettes/verifier-couleurs.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const lire = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
const passage = (s, debut, fin) => { const a = s.indexOf(debut), b = s.indexOf(fin); assert.ok(a >= 0 && b > a, `repères introuvables : ${debut}`); return s.slice(a, b); };
const ctx = vm.createContext({});
vm.runInContext([
  passage(lire('./monde.js'), 'const PALETTES', '// Tous ceux qui nous sont liés par une personne'),
  passage(lire('./couleurs.js'), '// On travaille en OKLab', '/* ---------- La bande'),
].join('\n;\n'), ctx);
const js = (code) => vm.runInContext(code, ctx);
const chemins = (n) => Array.from({ length: 2 ** n }, (_, i) => i.toString(2).padStart(n, '0').replace(/0/g, 'p').replace(/1/g, 'm'));
const couleur = (c, n, sombre = false) => String(js(`teinte(${JSON.stringify(c)}, ${n}, ${sombre})`));
const ecart = (a, b) => js(`ecartLab(oklab([${a}]), oklab([${b}]))`);

// Les seize teintes d'origine ne bougent pas, ni celles des générations plus proches.
for (let n = 1; n <= 4; n++) for (const c of chemins(n)) assert.equal(couleur(c, n), String(js(`rvb(PALETTES[${n}]['${c}'])`)), c);
assert.equal(couleur(null, 8), '140,146,156');
assert.equal(couleur('mmmmmmmmmm', 2), couleur('mm', 2));

// De 32 à 256 : toutes différentes, et deux voisines de l'arbre se distinguent, de jour comme de nuit.
for (let n = 5; n <= 8; n++) for (const sombre of [false, true]) {
  const t = chemins(n).map((c) => couleur(c, n, sombre));
  if (!sombre) assert.equal(new Set(t).size, 2 ** n, `${2 ** n} teintes différentes`);
  for (let i = 1; i < t.length; i++) assert.ok(ecart(t[i - 1], t[i]) > 0.045, `${2 ** n} ${sombre ? 'sombre' : 'clair'} : les voisines ${i - 1} et ${i} se ressemblent trop`);
}
// Un côté reste dans sa famille de couleurs : la teinte s'éloigne peu de celle des seize.
const angle = (c) => js(`(() => { const [, a, b] = oklab([${c}]); return Math.atan2(b, a) * 180 / Math.PI; })()`);
for (const c of chemins(8)) assert.ok(Math.abs(((angle(couleur(c, 8)) - angle(couleur(c, 4)) + 540) % 360) - 180) < 30, `${c} reste dans sa famille`);

// Une teinte choisie à la main passe à toute la branche, sauf là où l'on en a choisi une autre.
const avant = couleur('mmmmmm', 8), ailleurs = couleur('mmmmmmmm', 8);
js(`COULEURS_PERSO.pp = '#00aa55'; oublierNuances()`);
assert.equal(couleur('pp', 2), '0,170,85');
assert.equal(couleur('ppmm', 2), '0,170,85');
for (const c of ['ppp', 'pppp', 'ppmpm', 'ppmmmmmm']) assert.ok(Math.abs(((angle(couleur(c, c.length)) - angle('0,170,85') + 540) % 360) - 180) < 30, `${c} tient sa couleur de sa branche`);
assert.equal(couleur('mmmmmmmm', 8), ailleurs, 'l’autre côté ne change pas');
js(`COULEURS_PERSO.ppmm = '#aa00cc'; oublierNuances()`);
assert.equal(couleur('ppmm', 4), '170,0,204');
assert.ok(Math.abs(((angle(couleur('ppmmpm', 8)) - angle('170,0,204') + 540) % 360) - 180) < 30, 'la sous-branche suit sa propre couleur');
js(`delete COULEURS_PERSO.pp; delete COULEURS_PERSO.ppmm; oublierNuances()`);
assert.equal(couleur('mmmmmm', 8), avant);
assert.equal(couleur('ppmm', 4), String(js(`rvb(PALETTES[4].ppmm)`)));

// Vite calculé : les huit générations en une fraction de seconde.
js('oublierNuances()'); const t = performance.now(); js('teintesDe(8)'); assert.ok(performance.now() - t < 500);

console.log('Couleurs : les 256 teintes se distinguent, et une branche garde sa couleur.');
