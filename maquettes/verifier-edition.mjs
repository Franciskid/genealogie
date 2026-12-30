#!/usr/bin/env node
// Vérifie les calculs de la modification (editer-calculs.js), avec des noms inventés.
// Le principal : ce que le navigateur applique chez lui doit donner exactement ce que le serveur (modifs.py) donnera au prochain chargement.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const ICI = fileURLToPath(new URL('.', import.meta.url));
const { lireDate, doublons, rejouerLocalement, changeLesLiens } = new Function(`${readFileSync(`${ICI}editer-calculs.js`, 'utf8')}; return { lireDate, doublons, rejouerLocalement, changeLesLiens };`)();
let faits = 0;
const essai = (nom, f) => { try { f(); faits++; } catch (e) { console.error(`ÉCHEC ${nom}\n${e.message}`); process.exitCode = 1; } };

/* ---------- Les dates qu'on tape ---------- */

const jour = new Date(2026, 11, 24);
essai('dates comprises', () => {
  for (const [saisie, valeur] of [
    ['', null], ['12 mars 1887', '1887-03-12'], ['le 1er mai 1887', '1887-05-01'], ['12/03/1887', '1887-03-12'], ['3.7.1901', '1901-07-03'], ['1887-03-12', '1887-03-12'],
    ['mars 1887', '1887-03'], ['en 1887', '1887'], ['Août 1914', '1914-08'], ['févr. 1900', '1900-02'], ['29/02/1904', '1904-02-29'], ['556', '556'],
    ['vers 1650', 'vers 1650'], ['v. 1650', 'vers 1650'], ['~1650', 'vers 1650'], ['avant 1700', 'avant 1700'], ['après le 2 mai 1700', null], ['ap. 1501', 'après 1501'],
    ['avant mars 1700', 'avant 1700-03'], ['entre 1700 et 1710', 'entre 1700 et 1710'], ['1700-1710', 'entre 1700 et 1710'], ['1700 ou 1701', '1700 ou 1701'],
  ]) {
    const r = lireDate(saisie, jour);
    if (saisie === 'après le 2 mai 1700') assert.ok(r.erreur, saisie); else assert.deepEqual(r, { valeur }, saisie);
  }
});
essai('dates refusées', () => {
  for (const s of ['30/02/1968', '29/02/1900', '12 brumaire 1800', '31/04/1900', '13/13/1900', 'hier', 'entre 1710 et 1700', '25/12/2026', 'janvier 2027', '3000']) assert.ok(lireDate(s, jour).erreur, s);
});

/* ---------- Les doublons ---------- */

const gens = new Map([
  { id: 'a', prenom: 'Aldo', prenoms: 'Aldo Marius', nom: 'de Testevuide', ne: 1900 },
  { id: 'b', prenom: 'Aldo', prenoms: null, nom: 'Testevuide', ne: 1960 },
  { id: 'c', prenom: 'Berthe', prenoms: null, nom: 'Testevuide', ne: null },
  { id: 'd', prenom: 'Aldo', prenoms: null, nom: 'Fauxnom', ne: 1900 },
].map((p) => [p.id, p]));
essai('même nom, prénom voisin, dates proches', () => {
  assert.deepEqual(doublons(gens, { prenom: 'aldo', nom: 'Testevuide', annee: 1901 }), ['a']);
  assert.deepEqual(doublons(gens, { prenom: 'Aldo', nom: 'testevuide' }).sort(), ['a', 'b']);
  assert.deepEqual(doublons(gens, { prenom: 'Marius', nom: 'De Testevuide' }), ['a']);
  assert.deepEqual(doublons(gens, { prenom: 'Berte', nom: 'Testevuide', annee: 1910 }), ['c']);
  assert.deepEqual(doublons(gens, { prenom: 'Cyr', nom: 'Testevuide' }), []);
  assert.deepEqual(doublons(gens, { prenom: '', nom: 'Testevuide' }), []);
});

/* ---------- Appliquer chez soi comme le serveur ---------- */

const personne = (id, prenom, nom, sexe, ne = null) => ({ id, prenom, prenoms: null, nom, sexe, naissance: { date: ne, lieu: null }, deces: { date: null, lieu: null }, metier: null, vivant: null, confiance: 'sure', sources: [], notes: null });
const union = (id, pere, mere, enfants) => ({ id, pere, mere, date: null, lieu: null, enfants, confiance: 'sure', sources: [] });
const FAMILLE = {
  personnes: [personne('aldo', 'Aldo', 'Testevuide', 'M', '1900'), personne('berthe', 'Berthe', 'Fauxnom', 'F', '1905'), personne('cyr', 'Cyr', 'Testevuide', 'M', '1930'), personne('dora', 'Dora', 'Inventé', 'F', '1932'), personne('elie', 'Élie', 'Testevuide', 'M', '1960'), personne('fulbertine', 'Fulbertine', 'Testevuide', 'F', '1962'), personne('gus', 'Gus', 'Ailleurs', 'M')],
  unions: [union('u001', 'aldo', 'berthe', ['cyr']), union('u002', 'cyr', 'dora', ['elie', 'fulbertine'])],
};
// Chaque lot est un enregistrement ; les noms en « + » d'un lot sont renommés par le serveur.
const LOTS = [
  [{ g: 'personne', id: '+1', neuf: true, champs: { prenom: '  Nino ', nom: 'Testevuide', sexe: 'M', 'naissance.date': '1990', biographie: 'Un.\r\n\r\nDeux.' } }, { g: 'enfant', union: 'u002', id: '+1', present: true }, { g: 'ordre', union: 'u002', enfants: ['+1', 'elie'] }],
  [{ g: 'personne', id: 'cyr', champs: { surnom: 'Le grand', 'naissance.lieu': 'Lyon', vivant: false, 'deces.date': 'vers 2000', metier: 'Marin', notes: 'Une note.', adresses: [{ lieu: 'Lyon', date: '1950' }] } }],
  [{ g: 'personne', id: 'cyr', champs: { surnom: null, notes: null, adresses: [], metier: '' } }],
  [{ g: 'personne', id: '+m', neuf: true, champs: { prenom: 'Mina', nom: 'Ailleurs', sexe: 'F' } }, { g: 'union', id: '+u', neuf: true, champs: { pere: 'gus', mere: '+m', date: '1970', divorce: 'oui' } }],
  [{ g: 'union', id: 'u001', champs: { lieu: 'Albi', notes: 'Acte.' } }],
  [{ g: 'union', id: 'u001', champs: { notes: null, lieu: null, mere: null } }],
  [{ g: 'enfant', union: 'u002', id: 'fulbertine', present: false }],
  [{ g: 'retirer', type: 'personne', id: 'aldo' }],
  [{ g: 'retirer', type: 'personne', id: 'gus' }],
  [{ g: 'renommer', de: 'Testevuide', vers: 'Essayé' }],
  [{ g: 'retirer', type: 'union', id: 'u002' }],
];
const SERVEUR = `
import json, sys, tempfile
from pathlib import Path
sys.dont_write_bytecode = True
sys.path.insert(0, sys.argv[1])
import modifs
d = json.load(sys.stdin)
with tempfile.TemporaryDirectory() as t:
    donnees = Path(t) / "donnees"; donnees.mkdir()
    (donnees / "famille.json").write_text(json.dumps(d["famille"]), "utf-8")
    m = modifs.Modifs(donnees, Path(t) / "journal")
    sorties, version = [], 0
    for lot in d["lots"]:
        r = m.ecrire({"gestes": lot, "version": version, "confirme": True}, "essai", "Essai")
        version = r["version"]
        sorties.append({"ids": r.get("ids") or {}, "famille": json.loads(m.document("famille")[0])})
    print(json.dumps(sorties))
`;
const attendus = JSON.parse(execFileSync('python3', ['-c', SERVEUR, ICI], { input: JSON.stringify({ famille: FAMILLE, lots: LOTS }), encoding: 'utf8' }));
const ranger = (d) => ({ personnes: [...d.personnes].sort((a, b) => a.id.localeCompare(b.id)), unions: [...d.unions].sort((a, b) => a.id.localeCompare(b.id)) });
const chezSoi = structuredClone(FAMILLE);
LOTS.forEach((lot, i) => essai(`lot ${i + 1} comme le serveur`, () => {
  rejouerLocalement(chezSoi, structuredClone(lot), attendus[i].ids);
  assert.deepEqual(ranger(chezSoi), ranger(attendus[i].famille));
}));

essai('les liens qui changent', () => {
  assert.ok(changeLesLiens(LOTS[0]) && changeLesLiens(LOTS[6]) && changeLesLiens(LOTS[7]) && changeLesLiens(LOTS[5]));
  assert.ok(!changeLesLiens(LOTS[1]) && !changeLesLiens(LOTS[4]) && !changeLesLiens(LOTS[9]) && !changeLesLiens([{ g: 'retirer', type: 'recit', id: 'x' }]));
});

console.log(process.exitCode ? 'Des vérifications échouent.' : `${faits} vérifications réussies.`);
