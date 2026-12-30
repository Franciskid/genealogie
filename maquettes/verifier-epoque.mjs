// Vérifie l'époque : qui est né, en vie ou mort une année donnée, les âges, les dates qui manquent. Personnes inventées.
// node maquettes/verifier-epoque.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ici = path.dirname(fileURLToPath(import.meta.url));
const lire = (f) => fs.readFileSync(path.join(ici, f), 'utf8');
const epoque = lire('epoque.js'), famille = lire('famille.js');
const estimer = famille.slice(famille.indexOf('function calculerPositionsVerticales'), famille.indexOf('function construireDonneesFamille'));
const ctx = vm.createContext({});
vm.runInContext(`${estimer}\n${epoque.slice(0, epoque.indexOf('/* ---------- À l\'écran'))}\nthis.api = { calculerPositionsVerticales, vieDe, etatEn, motAge, bilanEn, lieuConnu, contexteDe, avancerEveils };`, ctx);
const { calculerPositionsVerticales, vieDe, etatEn, motAge, bilanEn, lieuConnu, contexteDe, avancerEveils } = ctx.api;
const ANS = 2026, json = (x) => JSON.parse(JSON.stringify(x));

const gens = (l) => {
  const P = new Map(l.map((p) => [p.id, { parents: [], unions: [], ne: null, mort: null, vivant: null, decede: p.mort != null, ...p }]));
  for (const p of P.values()) for (const q of p.parents) P.get(q).unions.push({ enfants: [p.id], conjoints: [q] });
  calculerPositionsVerticales(P); return P;
};
const P = gens([
  { id: 'aieul', ne: 1740, mort: 1810 },
  { id: 'fils', ne: 1770, parents: ['aieul'] },            // ni décès ni nouvelles
  { id: 'fille', parents: ['aieul'], decede: true },       // ni naissance ni date de décès, mais morte
  { id: 'veuve', mort: 1850 },                             // naissance inconnue
  { id: 'doyenne', ne: 1925, vivant: true },
  { id: 'recent', ne: 1990 },
  { id: 'vers', ne: 1760, neInfo: { approx: true }, mort: 1800 },
  { id: 'inconnu' },                                       // aucun repère
]);
const vies = new Map([...P.values()].flatMap((p) => { const v = vieDe(p, ANS); return v ? [[p.id, v]] : []; }));
const en = (id, an) => json(etatEn(vies.get(id), an));

// Dates sûres
assert.deepEqual(en('aieul', 1739), { etat: 0, estime: false });
assert.deepEqual(en('aieul', 1740), { etat: 1, estime: false, age: 0 });
assert.deepEqual(en('aieul', 1810), { etat: 1, estime: false, age: 70 });
assert.deepEqual(en('aieul', 1811), { etat: 2, estime: false });
// Sans date de décès : au plus 90 ans, et dit comme une estimation
assert.deepEqual(en('fils', 1789), { etat: 1, estime: true, age: 19 });
assert.equal(en('fils', 1860).etat, 1);
assert.deepEqual(en('fils', 1861), { etat: 2, estime: true });
assert.equal(en('fils', 1769).estime, false); // sa naissance, elle, est sûre
// Sans naissance : estimée d'après les parents ou le décès, jamais tenue pour sûre
assert.equal(P.get('fille').sansEpoque, false);
assert.deepEqual(en('fille', P.get('fille').yPos + 30), { etat: 1, estime: true, age: 30 });
assert.equal(en('fille', P.get('fille').yPos + 71).etat, 2);
assert.equal(vies.get('veuve').neEstime, true); assert.equal(vies.get('veuve').fin, 1850); assert.equal(en('veuve', 1840).estime, true);
assert.equal(en('veuve', 1851).estime, false); // son décès est daté
// Les vivants ne sont pas présumés morts ; les autres s'arrêtent à 90 ans ou aujourd'hui
assert.deepEqual(en('doyenne', ANS), { etat: 1, estime: false, age: ANS - 1925 });
assert.deepEqual(en('recent', ANS), { etat: 1, estime: true, age: ANS - 1990 });
assert.equal(vies.get('vers').neEstime, true);
// Aucun repère : neutre
assert.equal(P.get('inconnu').sansEpoque, true); assert.equal(P.get('inconnu').yPos, 1950); assert.equal(vies.has('inconnu'), false);

assert.equal(motAge(34, false), '34 ans'); assert.equal(motAge(34, true), 'vers 34 ans'); assert.equal(motAge(1, false), '1 an'); assert.equal(motAge(0, false), 'moins d’un an'); assert.equal(motAge(0, true), 'vers un an');

const lieux = { aieul: [{ k: 'naissance', an: 1740, id: 'ici' }, { k: 'mariage', an: 1765, id: 'la' }, { k: 'residence', an: 1795, id: 'ailleurs' }, { k: 'deces', an: 1810, id: 'fin' }] };
assert.equal(lieuConnu(lieux.aieul, 1750), 'ici'); assert.equal(lieuConnu(lieux.aieul, 1789), 'la'); assert.equal(lieuConnu(lieux.aieul, 1810), 'ailleurs'); assert.equal(lieuConnu(lieux.aieul, 1700), null); assert.equal(lieuConnu(undefined, 1789), null);

const b = json(bilanEn(1789, P.keys(), vies, new Map([['aieul', 'p'], ['fils', 'pp']]), 'doyenne', (id, an) => lieuConnu(lieux[id], an)));
assert.equal(b.n, 5); assert.equal(b.ancetresDirects, 2); assert.equal(b.sansDate, 1);
assert.deepEqual([b.doyen.id, b.doyen.age, b.doyen.estime], ['aieul', 49, false]); // une date sûre passe devant une plus vieille estimation
assert.equal(b.cadet.estime, false); // de même pour le plus jeune
assert.deepEqual(b.lieux, [['la', 1]]);
assert.equal(bilanEn(1500, P.keys(), vies, new Map(), 'doyenne').n, 0);

assert.equal(contexteDe(1789), 'La Révolution'); assert.equal(contexteDe(1780), 'Règne de Louis XVI'); assert.equal(contexteDe(1916), 'La IIIe République, pendant la Grande Guerre');
assert.equal(contexteDe(1350), 'Règne de Jean le Bon, pendant la guerre de Cent Ans'); assert.equal(contexteDe(900), '');

// L'année dans l'adresse : écrite sur l'arbre seulement, relue telle quelle, une valeur douteuse est ignorée.
let entree = null, ouverte = null; const etat = { vue: 'arbre' };
vm.runInNewContext(epoque.slice(epoque.indexOf('PARAMETRES_VUE.push(')), { etat, URLSearchParams, PARAMETRES_VUE: { push: (x) => { entree = x; } }, Epoque: { ouvert: () => ouverte != null, an: () => ouverte, ouvrir: (a) => { ouverte = a; }, fermer: () => { ouverte = null; } } });
const ecrit = () => { const q = new URLSearchParams(); entree.ecrire(q); return q.toString(); }, lu = (s, vue = 'tout') => { entree.lire(new URLSearchParams(s), { vue }); return ouverte; };
assert.equal(ecrit(), ''); ouverte = 1789; assert.equal(ecrit(), 'an=1789'); ouverte = null; assert.equal(lu('an=1789'), 1789); assert.equal(lu(''), null);
for (const mal of ['an=999', 'an=99999', 'an=1789.5', 'an=abc', 'an=', 'an=-1']) { ouverte = 1800; assert.equal(lu(mal), null, mal); }
ouverte = null; assert.equal(lu('an=1789', 'carte'), null); etat.vue = 'carte'; ouverte = 1789; assert.equal(ecrit(), ''); // sur la carte, c'est elle qui l'écrit

// Les branches se colorent à la naissance, avancent puis s'arrêtent, et se décolorent quand on revient en arrière
{
  const ne = { a: 1700, b: 1750, c: null }, e = new Map(), pas = (an, ms) => avancerEveils(e, Object.keys(ne), (id) => ne[id], an, ms, 100), lu = () => ['a', 'b', 'c'].map((id) => e.get(id));
  assert.equal(pas(1699, 40), false); assert.deepEqual(lu(), [0, 0, 0]);
  assert.equal(pas(1700, 40), true); assert.deepEqual(lu(), [0.4, 0, 0]);
  pas(1700, 40); assert.equal(pas(1700, 40), false); assert.deepEqual(lu(), [1, 0, 0], 'une fois peint, plus rien ne bouge');
  assert.equal(pas(1800, 50), true); assert.deepEqual(lu(), [1, 0.5, 0], 'sans aucun repère de date, le fil reste gris');
  assert.equal(pas(1700, 200), false); assert.deepEqual(lu(), [1, 0, 0]);
  assert.equal(avancerEveils(e, ['a', 'b'], (id) => ne[id], 1800, 1, 0), false); assert.deepEqual(lu(), [1, 1, 0], 'sans mouvement : tout de suite');
}

console.log('OK : époque, âges et dates manquantes');
