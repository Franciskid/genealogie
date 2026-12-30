// Vérifie les dates d'anniversaire et le fichier .ics, sur des personnes inventées :
//   node maquettes/verifier-anniversaires.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ici = path.dirname(fileURLToPath(import.meta.url));
const ctx = vm.createContext({ console });
vm.runInContext(['famille.js', 'parente.js', 'anniversaires.js'].map((f) => fs.readFileSync(path.join(ici, f), 'utf8')).join('\n;\n'), ctx);
const js = (code) => vm.runInContext(code, ctx);
const eg = (a, b, quoi) => assert.equal(JSON.stringify(a), JSON.stringify(b), quoi);

const gens = (id, ne, plus = {}) => ({ id, prenom: id, nom: 'Essai', sexe: 'F', naissance: { date: ne }, ...plus });
ctx.brut = {
  personnes: [
    gens('vive', '1992-12-25', { vivant: true }), gens('vif', '1990-12-28', { vivant: true }), gens('doute', '1991-12-25'),
    gens('ancienne', '1813-12-25'), gens('julienne', '1500-12-25'), gens('vague', 'vers 1800'), gens('mois', '1800-12'), gens('annee', '1800'),
    gens('partie', '1930-02-28', { vivant: false, deces: { date: '2001-12-25' } }), gens('bissexte', '1996-02-29', { vivant: true }),
    gens('tres-vieux', '1850-01-02', { vivant: true }),
  ],
  unions: [{ pere: 'vif', mere: 'vive', date: '2015-12-26' }, { pere: 'ancienne', mere: 'partie', date: '1950-06-01' }, { pere: 'doute', mere: 'vive', date: '2010-05-05' }],
};
js('({ P, F } = construireDonneesFamille(brut));');
const tout = js('Anniversaires.evenements(P, F, { an: 2026, m: 12, j: 25 })');
const de1 = (id, sorte) => tout.find((e) => e.sorte === sorte && e.ids.includes(id));

assert.equal(de1('vive', 'naissance').vivant, true);
assert.equal(de1('doute', 'naissance'), undefined, 'sans savoir s’il est en vie, pas d’anniversaire');
assert.equal(de1('ancienne', 'naissance').vivant, false);
for (const x of ['julienne', 'vague', 'mois', 'annee', 'tres-vieux']) assert.equal(de1(x, 'naissance'), undefined, x);
assert.equal(de1('partie', 'deces').an, 2001);
assert.equal(de1('vive', 'mariage').vivant, true);
assert.equal(de1('partie', 'mariage').vivant, false);
assert.ok(!tout.some((e) => e.sorte === 'mariage' && e.an === 2010), 'couple dont on ne sait rien de récent : rien');

const prochain = (e, a, m, j) => js(`Anniversaires.prochaine(${JSON.stringify(e)}, { an: ${a}, m: ${m}, j: ${j} })`);
eg(prochain(de1('vive', 'naissance'), 2026, 12, 25), { dans: 0, ans: 34, an: 2026 });
eg(prochain(de1('vif', 'naissance'), 2026, 12, 25), { dans: 3, ans: 36, an: 2026 });
eg(prochain(de1('partie', 'naissance'), 2026, 12, 25), { dans: 65, ans: 97, an: 2027 });
const b = de1('bissexte', 'naissance');
eg(prochain(b, 2027, 2, 28), { dans: 0, ans: 31, an: 2027 }, '29 février : le 28 les années ordinaires');
eg(prochain(b, 2028, 2, 28), { dans: 1, ans: 32, an: 2028 }, '29 février : à sa date les années bissextiles');

/* Le fichier */
const fichier = js(`Anniversaires.ics(Anniversaires.evenements(P, F, { an: 2026, m: 12, j: 25 }), { nom: (x) => x === 'vive' ? 'Éléonore Aux-Très-Longs; Prénoms, et « un nom » qui n’en finit pas du tout \\\\ vraiment' : x, maintenant: new Date(Date.UTC(2027, 0, 15, 10, 30)) })`);
assert.ok(fichier.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n') && fichier.endsWith('END:VCALENDAR\r\n'));
assert.ok(!/[^\r]\n/.test(fichier), 'fins de ligne CRLF');
for (const l of fichier.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75, `ligne trop longue : ${l}`);
const lignes = fichier.replace(/\r\n /g, '').split('\r\n');
assert.ok(lignes.includes('SUMMARY:Anniversaire d’Éléonore Aux-Très-Longs\; Prénoms\\, et « un nom » qui n’en finit pas du tout \\\\ vraiment (1992)'), 'échappement et pliage');
assert.ok(lignes.includes('DTSTAMP:20270115T103000Z'));
assert.ok(lignes.includes('DTSTART;VALUE=DATE:20271225') && lignes.includes('DTEND;VALUE=DATE:20271226'));
assert.ok(lignes.includes('DTSTART;VALUE=DATE:20270228') && lignes.includes('RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1'), '29 février');
assert.ok(lignes.includes('SUMMARY:Mort de partie (2001)'));
const uids = lignes.filter((l) => l.startsWith('UID:'));
assert.equal(new Set(uids).size, uids.length, 'identifiants distincts');
assert.ok(uids.includes('UID:mariage-vif-vive-20151226@genealogie') && uids.includes('UID:naissance-vive@genealogie'), 'identifiants stables');
assert.equal(lignes.filter((l) => l === 'BEGIN:VEVENT').length, tout.length);
console.log('anniversaires : les dates et le fichier .ics sont conformes');
