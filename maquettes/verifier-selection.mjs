// Vérifie la sélection d’une zone sans écran : le cadre, ajouter et retirer, l’ancêtre commun, « Relier » et le filtre « sel » dans
// l’adresse, sur une famille inventée ; et, quand les données sont là, qu’aucune personne n’y partage les signes d’une autre.
//   node maquettes/verifier-selection.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const code = fs.readFileSync(new URL('./selection.js', import.meta.url), 'utf8'), fin = code.indexOf("/* ---------- L'état");
assert.ok(fin > 0, 'repère introuvable');
const ctx = vm.createContext({});
vm.runInContext(code.slice(0, fin), ctx);
const { codeSel, encoderSel, decoderSel, ajuster, dansCadre, ancetreDeTous, relierTous } = vm.runInContext('({ codeSel, encoderSel, decoderSel, ajuster, dansCadre, ancetreDeTous, relierTous })', ctx);
const liste = (s) => [...s].sort();

// Une famille inventée : deux aïeux, leurs deux enfants, les enfants de ceux-ci, et quelqu’un que rien ne relie.
const parents = { anselme: [], brune: [], cyprien: ['anselme', 'brune'], delphine: ['anselme', 'brune'], eloi: [], flore: [], gaspard: ['cyprien', 'eloi'], hermine: ['cyprien', 'eloi'], isaure: ['delphine', 'flore'], inconnu: [] };
const gens = new Map(Object.keys(parents).map((id) => [id, {}]));

// L’adresse : aller et retour, quel que soit l’ordre ; ce qu’on ne connaît pas est ignoré.
const v = encoderSel(['isaure', 'gaspard', 'anselme']);
assert.match(v, /^[\w-]{18}$/);
assert.equal(v, encoderSel(['anselme', 'isaure', 'gaspard']));
assert.deepEqual(liste(decoderSel(v, gens)), ['anselme', 'gaspard', 'isaure']);
assert.deepEqual(liste(decoderSel(`${codeSel('parti')}${v}xyz`, gens)), ['anselme', 'gaspard', 'isaure']);
for (const abime of ['', 'abc', 'ZZZZZZ', '......', '~perdue', '%%%%%%%%%%%%']) assert.equal(decoderSel(abime, gens).length, 0, abime);
assert.equal(decoderSel(v + v, gens).length, 3, 'chacun une fois');
// Le code ne dépend que de l’identifiant : d’autres gens en plus ne changent rien à un lien déjà copié.
assert.deepEqual(liste(decoderSel(v, new Map([['nouveau', {}], ...gens]))), ['anselme', 'gaspard', 'isaure']);

// Le cadre prend ceux dont le milieu de la fiche est dedans.
const pos = new Map([['a', { x: 0, y: 0, w: 10, h: 10 }], ['b', { x: 20, y: 0, w: 10, h: 10 }], ['c', { x: 0, y: 40, w: 10, h: 10 }]]);
assert.deepEqual(liste(dansCadre(pos, 0, 0, 24, 20)), ['a']);
assert.deepEqual(liste(dansCadre(pos, 5, 5, 25, 45)), ['a', 'b', 'c']);
assert.deepEqual(liste(dansCadre(pos, 100, 100, 200, 200)), []);

const base = new Set(['a', 'b']), pris = new Set(['b', 'c']);
assert.deepEqual(liste(ajuster(base, pris, 'remplacer')), ['b', 'c']);
assert.deepEqual(liste(ajuster(base, pris, 'ajouter')), ['a', 'b', 'c']);
assert.deepEqual(liste(ajuster(base, pris, 'retirer')), ['a']);
assert.deepEqual(liste(base), ['a', 'b'], 'la base ne bouge pas : on peut rétrécir le cadre');

// L’ancêtre commun le plus proche, ou le couple.
const couple = (a, b) => ['anselme brune', 'cyprien eloi'].includes([a, b].sort().join(' '));
const ancetre = (ids) => { const g = ancetreDeTous(ids, (x) => parents[x], couple); let r = g.next(); while (!r.done) r = g.next(); return [liste(r.value.ids), r.value.autres]; };
assert.deepEqual(ancetre(['gaspard', 'hermine']), [['cyprien', 'eloi'], 0]);
assert.deepEqual(ancetre(['gaspard', 'isaure']), [['anselme', 'brune'], 0]);
assert.deepEqual(ancetre(['gaspard', 'cyprien']), [['cyprien'], 0], 'quelqu’un de la sélection peut être cet ancêtre');
assert.deepEqual(ancetre(['gaspard', 'inconnu']), [[], 0]);

// « Relier » : eux, et ceux par qui ils se tiennent.
const voisins = (x) => [...parents[x], ...Object.keys(parents).filter((y) => parents[y].includes(x))];
const relies = relierTous(['gaspard', 'isaure'], voisins);
assert.ok(['gaspard', 'isaure', 'cyprien', 'delphine'].every((x) => relies.has(x)) && relies.size === 5, liste(relies).join(' '));
assert.deepEqual(liste(relierTous(['gaspard', 'inconnu'], voisins)), ['gaspard', 'inconnu']);
assert.deepEqual(liste(relierTous(['flore'], voisins)), ['flore']);

// Des milliers d’identifiants : pas deux fois les mêmes signes, et c’est vite fait.
const foule = new Map(Array.from({ length: 60000 }, (_, i) => [`p${i}`, {}]));
let t = performance.now();
assert.equal(new Set([...foule.keys()].map(codeSel)).size, foule.size);
assert.equal(decoderSel(encoderSel([...foule.keys()].slice(0, 900)), foule).length, 900);
assert.ok(performance.now() - t < 2000);

const vraies = new URL('../donnees/famille.json', import.meta.url);
if (fs.existsSync(vraies)) { // lecture seule, et rien de ces données n’est affiché
  const ids = JSON.parse(fs.readFileSync(vraies, 'utf8')).personnes.map((p) => p.id), connus = new Map(ids.map((id) => [id, {}]));
  assert.equal(new Set(ids.map(codeSel)).size, ids.length, 'deux personnes ont les mêmes signes');
  assert.equal(decoderSel(encoderSel(ids), connus).length, ids.length);
  console.log(`signes distincts pour les ${ids.length} personnes des données`);
}
// Les scripts de la page partagent leurs noms : déclaré deux fois, un nom empêche tout un fichier de se charger.
const page = fs.readFileSync(new URL('./index.html', import.meta.url), 'utf8');
const scripts = [...page.matchAll(/<script[^>]*src="\/?([\w-]+\.js)(?:\?[^"]*)?"/g)].map((m) => new URL(m[1], import.meta.url)).filter((f) => fs.existsSync(f));
assert.ok(scripts.length > 10);
new vm.Script(scripts.map((f) => fs.readFileSync(f, 'utf8')).join('\n;\n'));

console.log('sélection : tout est conforme');
