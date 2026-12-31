#!/usr/bin/env node
// Vérifie l'état des données de la page d'administration (admin-controles.js), sur une famille inventée :
//   node maquettes/verifier-admin.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const ICI = fileURLToPath(new URL('.', import.meta.url));
const { controlerDonnees, bornesDate } = new Function(`${readFileSync(`${ICI}famille.js`, 'utf8')}\n${readFileSync(`${ICI}admin-controles.js`, 'utf8')}; return { controlerDonnees, bornesDate };`)();

/* ---------- Entre quelles années ---------- */

assert.deepEqual(bornesDate('1900'), [1900, 1900.999]);
assert.deepEqual(bornesDate('vers 1900'), [1895, 1905.999]);
assert.deepEqual(bornesDate('entre 1901 et 1903'), [1901, 1903.999]);
assert.deepEqual(bornesDate('1901 ou 1902'), [1901, 1902.999]);
assert.deepEqual(bornesDate('avant 1900'), [-Infinity, 1900]);
assert.deepEqual(bornesDate('après 1900'), [1900, Infinity]);
assert.equal(bornesDate('au printemps'), null);
assert.ok(bornesDate('1900-03-02')[0] > bornesDate('1900-02')[0]);

/* ---------- Ce qui manque ---------- */

const gens = (id, ne, mort, plus = {}) => ({ id, prenom: id, nom: 'Testevuide', sexe: null, naissance: { date: ne, lieu: 'Exemple' }, deces: { date: mort, lieu: null }, sources: [{ titre: 'Invention' }], ...plus });
const union = (pere, mere, enfants, date = null) => ({ id: `${pere}-${mere}`, pere, mere, enfants, date });
const vide = { naissance: { date: null, lieu: null }, deces: { date: null, lieu: null }, sources: [] };
let r = controlerDonnees({ personnes: [gens('a', '1900', null), gens('b', null, null, vide), gens('c', null, '1950', { sources: null }), gens('d', '1900', null, { naissance: { date: '1900', lieu: null }, adresses: [{ adresse: '1 rue Inventée' }] })], unions: [] });
assert.deepEqual([r.personnes, r.familles, r.sansDate, r.sansLieu, r.sansSource, r.erreurs], [4, 0, ['b'], ['b'], ['b', 'c'], []]);
assert.equal(controlerDonnees({}).personnes, 0);
assert.deepEqual(controlerDonnees({ personnes: [gens('a', null, null, vide), gens('b', null, null, vide)], documents: [{ references: ['b'] }] }).sansSource, ['a']);

/* ---------- Ce qui ne peut pas être ---------- */

const erreurs = (personnes, unions = [], annee = 2026) => Object.fromEntries(controlerDonnees({ personnes, unions }, annee).erreurs.map((e) => [e.id, e.motifs.map((m) => m.quoi)]));
const famille = (pere, mere, enfant) => erreurs([gens('p', ...pere), gens('m', ...mere), gens('e', ...enfant)], [union('p', 'm', ['e'])]);

assert.deepEqual(famille(['1900', '1980'], ['1902', '1980'], ['1925', '1990']), {});
assert.deepEqual(famille(['1900', null], ['1902', null], ['1910', null]), { e: ['Naissance avant les 12 ans de son père', 'Naissance avant les 12 ans de sa mère'] });
assert.deepEqual(famille(['1900', null], ['1900', null], ['1913', null]), {});
assert.deepEqual(famille(['vers 1900', null], ['vers 1900', null], ['1912', null]), {}); // à cinq ans près, c'est possible
assert.deepEqual(famille(['1880', null], ['1880', null], ['1936', null]), { e: ['Naissance après les 55 ans de sa mère'] });
assert.deepEqual(famille(['1880', null], ['1880', null], ['1935', null]), {});
assert.deepEqual(famille(['1880', '1920'], ['1890', null], ['1922', null]), { e: ['Naissance plus d’un an après la mort de son père'] });
assert.deepEqual(famille(['1880', '1920'], ['1890', null], ['1921', null]), {});
assert.deepEqual(famille(['1880', 'après 1920'], ['avant 1890', null], ['1930', null]), {});
assert.deepEqual(erreurs([gens('a', '1900', '1899')]), { a: ['Décès avant la naissance'] });
assert.deepEqual(erreurs([gens('a', '1900', '1900'), gens('b', '1900-05-02', '1900-05-01'), gens('c', '1900', 'avant 1950')]), { b: ['Décès avant la naissance'] });
assert.deepEqual(erreurs([gens('a', '1800', '1912'), gens('b', '1800', '1910'), gens('c', '1900', null, { vivant: true }), gens('d', '1900', null), gens('e', '1930', null, { vivant: true })]), { a: ['Plus de 110 ans'], c: ['Plus de 110 ans'] });
assert.deepEqual(erreurs([gens('p', '1900', null), gens('m', '1920', null)], [union('p', 'm', [], '1930')]), { m: ['Mariage avant ses 12 ans'] });
r = controlerDonnees({ personnes: [gens('p', '1900', null), gens('e', '1905', null)], unions: [union('p', null, ['e'])] });
assert.deepEqual(r.erreurs, [{ id: 'e', motifs: [{ quoi: 'Naissance avant les 12 ans de son père', avec: 'p' }] }]);

console.log('administration : tout va bien');
