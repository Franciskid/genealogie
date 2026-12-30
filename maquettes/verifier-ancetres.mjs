// Vérifie l'éventail des ancêtres, sans écran, sur des familles inventées : qui tient quelle place, quel angle, ce qu'on parcourt, ce qu'on lit dans une case, les mots et l'adresse.
//   node maquettes/verifier-ancetres.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ici = path.dirname(fileURLToPath(import.meta.url)), lire = (f) => fs.readFileSync(path.join(ici, f), 'utf8');
const ctx = vm.createContext({ console, performance, URLSearchParams });
const couronnes = lire('app.js').match(/const COURONNES = [\s\S]*?function couronnesDe[\s\S]*?\n\}/)?.[0]; assert.ok(couronnes, 'repères introuvables dans app.js');
vm.runInContext(['var self = globalThis;', lire('vendor/d3.min.js'), lire('famille.js'), lire('parente.js'), lire('monde.js').match(/^const enfantsDe = .*$/m)[0], lire('ancetres-calculs.js'), couronnes].join('\n;\n'), ctx);
const js = (code) => vm.runInContext(code, ctx), pareil = (a, b, quoi) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, quoi), proche = (a, b, quoi, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${quoi} : ${a} au lieu de ${b}`);

// « 'a+b:c d' » : a et b ont les enfants c et d. Un « - » à la place d'un parent : on ne le connaît pas.
function famille(unions, sexes = {}) {
  const personnes = new Map(), liste = unions.map((s, i) => {
    const [couple, enfants = ''] = s.split(':'), [pere, mere] = couple.split('+').map((x) => (x === '-' ? null : x)), es = enfants.split(' ').filter(Boolean);
    for (const x of [pere, mere, ...es]) if (x && !personnes.has(x)) personnes.set(x, { id: x, prenom: x, nom: 'Essai', sexe: sexes[x] || (x === mere ? 'F' : x === pere ? 'M' : null) });
    return { id: `u${i}`, pere, mere, enfants: es };
  });
  ctx.brut = { personnes: [...personnes.values()], unions: liste }; js('({ P, F } = construireDonneesFamille(brut)); var ev = new Eventail("moi");');
}
const chemins = (id) => js(`ev.placesDe('${id}').map((n) => ev.chemin(n))`);

/* ---------- Les places ---------- */

famille(['p+m:moi', 'gp+gm:p', 'gq+gn:m', 'z+-:gp', 'z+-:gn', 'y+x:z']);
pareil(chemins('moi'), [''], 'la personne du milieu'); pareil(chemins('gm'), ['pm'], 'une place'); pareil(chemins('inconnu'), [], 'quelqu’un qui n’est pas un ancêtre');
pareil(chemins('z'), ['ppp', 'mmp'], 'un ancêtre par deux lignes tient deux places'); pareil(chemins('x'), ['pppm', 'mmpm'], 'et ses parents avec lui');
pareil(js(`[ev.savoir('z'), ev.profondeur('z'), ev.savoir('moi'), ev.profondeur('moi')]`), [3, 1, 13, 4], 'compter les places derrière quelqu’un');
assert.equal(js(`ev.chemin(ev.placeDe('mmpm'))`), 'mmpm'); assert.equal(js(`ev.placeDe('pmp')`), null, 'une place que personne ne tient'); assert.equal(js(`ev.placeDe('mmpm').g`), 4);
for (const [c, sens, voulu] of [['p', 1, 'm'], ['m', 1, null], ['pp', -1, null], ['pm', 1, 'mp'], ['mp', -1, 'pm'], ['ppp', 1, 'mmp'], ['mmp', -1, 'ppp']]) assert.equal(js(`(() => { const v = ev.voisine(ev.placeDe('${c}'), ${sens}); return v && ev.chemin(v); })()`), voulu, `la voisine de ${c}`);
assert.equal(js(`ev.contient(ev.placeDe('m'), ev.placeDe('mmp'))`), true); assert.equal(js(`ev.contient(ev.placeDe('p'), ev.placeDe('mmp'))`), false);
assert.equal(js(`{ ev.placeDe('pppm'); ev.elaguer(1); ev.places; }`), 1, 'ce qu’on ne regarde plus est oublié'); assert.equal(js(`ev.chemin(ev.placeDe('pppm'))`), 'pppm', 'et revient à la demande');

// Une boucle dans les données (quelqu'un parmi ses propres ancêtres) s'arrête, elle ne tourne pas.
famille(['p+m:moi', 'a+-:p', 'b+-:a', 'p+-:b']); pareil(chemins('b'), ['ppp']); pareil(js(`ev.haut(ev.placeDe('ppp')).map((n) => n && n.id)`), [null, null], 'la boucle est coupée');
assert.ok(js(`parcourirEventail(ev, ev.racine, -DEMI, DEMI, { o: 0, k: 100, a0: -DEMI, a1: DEMI, r0: 0, r1: 1e4, max: 1e4, seuil: 1, egales: 0, vu: 1 }, () => {})`) < 10);

/* ---------- Les angles et les rayons ---------- */

famille(['p+m:moi', 'gp+gm:p', 'gq+gn:m', 'z+-:gp', 'z+-:gn', 'y+x:z']);
for (const e of [0, 0.4, 1]) { // les parents remplissent exactement la case de leur enfant, sans trou ni chevauchement
  for (const c of ['', 'p', 'm', 'pp', 'mm']) { const [n, a, b] = js(`['', 'p', 'm'].map((x) => { const n = ev.placeDe('${c}' + x); return n && ev.intervalle(n, ev.racine, ${e}); })`); if (a) proche(a[0], n[0], 'le père commence avec l’enfant'); if (b) proche(b[1], n[1], 'la mère finit avec lui'); if (a && b) proche(a[1], b[0], 'l’un touche l’autre'); }
}
pareil(js(`ev.intervalle(ev.placeDe('mm'), ev.racine, 1)`), [0.75, 1], 'à parts égales, chacun son quart'); assert.equal(js(`ev.intervalle(ev.placeDe('p'), ev.placeDe('m'))`), null);
famille(['p+m:moi', 'a+b:p', 'c+d:a', 'e+f:b', 'g+h:c']); assert.ok(js(`ev.part(ev.racine)`) > 0.6 && js(`ev.part(ev.racine)`) < 0.98, 'le côté le mieux connu est plus large, l’autre reste visible');
for (let h = 0; h < 60; h++) assert.ok(js(`rayonDe(${h + 1}) > rayonDe(${h})`), `l’anneau ${h + 1} a une largeur`); assert.equal(js('rayonDe(-1)'), 0); for (const h of [1, 2, 7, 30]) assert.equal(js(`generationA((rayonDe(${h - 1}) + rayonDe(${h})) / 2)`), h);
// Les anneaux de la page : ceux d'origine à huit, plus fins au-delà, le même bord pour tous.
const bords = (n) => { const r = js(`couronnesDe(${n})`); return [...r.bords]; };
pareil(bords(8), [...js('[...COURONNES].reduce((l, x) => [...l, l.at(-1) + x], [CREUX_EVENTAIL])')], 'huit générations : les anneaux d’origine');
for (const n of [2, 3, 5, 8, 10, 15, 53]) { const b = bords(n); assert.equal(b.length, n + 1); proche(b.at(-1), js('BORD_EVENTAIL'), `le bord à ${n} générations`, 1e-6); b.forEach((x, i) => assert.ok(!i || x > b[i - 1], `anneau ${i} sur ${n}`)); }

/* ---------- Parcourir et toucher ---------- */

// Vingt générations sans un seul inconnu, chacun tenu par deux personnes : un million de places au bord, quarante personnes. On n'en suit que ce qui se voit.
famille(['p1+m1:moi', ...Array.from({ length: 19 }, (_, i) => `p${i + 2}+m${i + 2}:p${i + 1} m${i + 1}`)]);
assert.equal(js("placeAuFil(ev, ev.placeDe('ppp'), 18).g"), 18, 'un fil conduit à la génération touchée');
assert.equal(js(`ev.savoir('moi')`), 2 ** 21 - 1); assert.equal(js(`ev.profondeur('moi')`), 20);
const parcours = (o) => js(`(() => { const l = [], fils = []; const n = parcourirEventail(ev, ev.racine, -DEMI, DEMI, { o: 0, k: 60, a0: -DEMI, a1: DEMI, r0: 0, r1: 900, max: 900, seuil: 2, egales: 1, vu: 1, fil: (x, a, ri, re) => fils.push([x.g, a, ri, re]), ${o} }, (x, u, v, ri, re) => l.push([ev.chemin(x), u, v, ri, re])); return { n, l, fils }; })()`);
{ const r = parcours(''); assert.ok(r.n < 6000, `${r.n} places suivies`); assert.ok(r.fils.length > 0 && r.fils.length < 4000, `${r.fils.length} fils`); const bout = js('rayonDe(20) * 60'); for (const f of r.fils) proche(f[3], bout, 'un fil va jusqu’à la dernière génération connue', 1e-6); }
{ const r = parcours('n: 3'); assert.equal(r.n, 15, 'trois générations, pas une de plus'); assert.equal(r.fils.length, 0); }
{ const r = parcours('n: 12'); for (const f of r.fils) assert.ok(f[3] <= js('rayonDe(12) * 60') + 1e-6, 'un fil ne dépasse pas la dernière génération montrée'); }
{ const r = parcours('a0: 0.2, a1: 0.3'); assert.ok(r.n < 900); for (const [c, u, v] of r.l) assert.ok(v >= 0.2 && u <= 0.3, `${c} se voit`); }
for (const [c, u, v, ri, re] of parcours('n: 5').l) { // chaque case, touchée en son milieu, rend sa place
  const t = js(`(() => { const t = toucherEventail(ev, ev.racine, -DEMI, DEMI, { o: 0, k: 60, egales: 1, n: 5 }, ${(ri + re) / 2}, ${(u + v) / 2}); return t && t.n && ev.chemin(t.n); })()`); assert.equal(t, c);
}
assert.equal(js(`toucherEventail(ev, ev.racine, -DEMI, DEMI, { o: 0, k: 60, egales: 1, n: 5 }, rayonDe(6) * 60, 0.1)`), null, 'au-delà du bord, rien');
famille(['p+-:moi']); pareil(js(`(() => { const t = toucherEventail(ev, ev.racine, -DEMI, DEMI, { o: 0, k: 60, egales: 1 }, rayonDe(0.5) * 60, 1); return [t.vide.id, t.cote]; })()`), ['moi', 1], 'le parent qu’on ne connaît pas');

/* ---------- Ce qu'on lit dans une case ---------- */

const T = { pre: 3, nom: 5, une: 8.4, ans: 4.6 }, modes = [6, 14, 22, 40, 70, 110, 200, 400].map((l) => { ctx.T = T; return js(`contenuDeCase(T, ${l}, ${l * 0.6}, false)`).mode; });
modes.forEach((m, i) => assert.ok(!i || m >= modes[i - 1], `plus la case est grande, plus on en dit : ${modes}`)); assert.equal(modes[0], 0); assert.ok(modes.at(-1) >= 5, 'une grande case donne les années');
for (const [l, h] of [[30, 12], [60, 20], [90, 40], [300, 200]]) for (const armes of [false, true]) { const r = js(`contenuDeCase(T, ${l}, ${h}, ${armes})`); assert.ok(r.mode < 2 || r.w * r.f <= l, `les mots tiennent dans ${l} × ${h}`); assert.ok(armes || !r.ecu, 'pas de blason sans l’avoir demandé'); assert.ok(r.ecu <= h, 'le blason aussi'); }
assert.equal(js('contenuDeCase(T, 14, 12, true)').mode, 1, 'petite case : le blason seul'); assert.equal(js('lireCouche(T, 200, 20)'), false); assert.equal(js('lireCouche(T, 20, 200)'), true);

for (const couche of [true, false]) for (const l of [3, 10, 30, 70, 130, 300]) for (const h of [3, 12, 21, 60, 120]) {
  const r = js(`contenuDeCase(T, ${l}, ${h}, true, ${couche})`);
  assert.ok(r.ecu > 0 && r.ecu <= Math.min(l, h), 'le blason reste dans la case');
  if (r.mode >= 2) assert.ok(r.w >= T.nom, 'jamais le prénom seul');
}
assert.equal(js('contenuDeCase(T, 42, 12, false)').mode, 2, 'le nom seul avant le prénom');

// Un nom et un titre longs doivent pouvoir tenir chacun sur deux lignes.
const papier = lire('app.js').split('const enDeux = ')[1].split('const milieuDeCase')[0];
js(`var monde = { opt: {} }, Titres = { actif: () => true, mot: () => 'Marquis de Bellerive de Montfalcor' };
function largeurMot(mot, genre) { return mot.length * (genre === 't' ? 0.41 : 0.5); }
const enDeux = ${papier}`);
js("Object.assign(P.get('moi'), { nom: 'de Bellerive de Montfalcor', prenom: 'Hector' })");
for (const g of [3, 4, 5, 6, 7]) {
  const m = js(`(() => { const { bords, f } = couronnesDe(8); return motsDeCase('moi', ${g}, bords[${g - 1}] + 1.5, bords[${g}], f, true); })()`);
  assert.ok(m.ecu > 0);
  assert.equal(m.mots.filter((q) => q.gras).map((q) => q.mot).join(' '), 'de Bellerive de Montfalcor');
  assert.equal(m.mots.filter((q) => q.noble).map((q) => q.mot).join(' '), 'Marquis de Bellerive de Montfalcor');
}
// Titré d'une terre : le titre vient en tête, à la place du nom, que la terre dit déjà ; abrégé quand la case est étroite.
js("Titres.tete = () => ({ long: 'Comte de Valmorin', court: 'Cte de Valmorin', nom: '' }); P.get('moi').nom = 'de Valmorin'");
for (const g of [2, 3, 4, 5, 6]) {
  const m = js(`(() => { const { bords, f } = couronnesDe(8); return motsDeCase('moi', ${g}, bords[${g - 1}] + 1.5, bords[${g}], f, false); })()`);
  assert.ok(m.mots[0].noble && /^(Comte|Cte)\b/.test(m.mots[0].mot), `le titre en tête, couronne ${g}`); assert.ok(!m.mots.some((q) => q.mot === 'de Valmorin'), 'le nom n’est pas redit');
}
js('delete Titres.tete');
// Jamais des armes sans le nom, même très long.
js("Titres.mot = () => ''");
for (const nom of ['de La Haute-Bruyère de Valmorin', 'de Montmorenval-Luxanbourg de Rochequard de Mortebrune', 'Anticonstitutionnellement-Anticonstitutionnellement', 'Li']) for (const g of [1, 2, 3, 4, 5, 6, 7, 8]) for (const armes of [true, false]) {
  js(`P.get('moi').nom = ${JSON.stringify(nom)}`); const m = js(`(() => { const { bords, f } = couronnesDe(8); return motsDeCase('moi', ${g}, bords[${g - 1}] + 1.5, bords[${g}], f, ${armes}); })()`);
  assert.equal(m.mots.filter((q) => q.gras).map((q) => q.mot).join('').replace(/[ ]|Hector/g, ''), nom.replaceAll(' ', ''), `${nom}, couronne ${g}`); assert.ok(!armes || m.ecu > 0);
}

/* ---------- Combien de générations ---------- */

const choix = (n) => [...js(`choixGens(${n})`)];
assert.deepEqual(choix(0), [8]); assert.deepEqual(choix(4), [2, 3, 4, 8]); assert.deepEqual(choix(8), [2, 3, 4, 5, 6, 7, 8]); assert.deepEqual(choix(11), [2, 3, 4, 5, 6, 7, 8, 10, Infinity]); assert.deepEqual(choix(53), [2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, Infinity]);
for (const [c, fond, explore, voulu] of [[null, 53, false, 8], [null, 53, true, 53], [null, 3, false, 8], ['Infinity', 53, false, 53], [15, 53, true, 15], [15, 12, false, 12], [3, 53, false, 3]]) assert.equal(js(`gensMontrees(${c}, ${fond}, ${explore})`), voulu, `montrer ${c} sur ${fond}`);
assert.equal(js('gensPour(14, 53)'), 15); assert.equal(js('gensPour(20, 53)'), 20); assert.equal(js('gensPour(33, 53)'), Infinity); assert.equal(js('gensPour(3, 53)'), 3);
for (const n of [2, 8, 20, Infinity]) assert.equal(js(`lireGens(ecrireGens(${n}))`), n); for (const t of ['9', '-2', 'x', '', '1e9']) assert.equal(js(`lireGens('${t}')`), null, `« ${t} » n’est pas un choix`);

/* ---------- L'adresse ---------- */

const V0 = { explore: false, gens: null, blasons: false, armes: false, descendants: false, gensBas: null, largeur: 'utile', couleurs: 'branches' }, ecrire = (v, o = {}) => { ctx.v = { ...V0, ...v }; ctx.o = o; return js(`(() => { const q = new URLSearchParams(); ecrireAncetres(q, v, o); return String(q); })()`); };
assert.equal(ecrire({}), '', 'la page d’origine n’écrit rien'); assert.equal(ecrire({ gens: 8 }), '', 'huit générations non plus'); assert.equal(ecrire({ gens: 12, blasons: true }), 'gens=12&blasons=1'); assert.equal(ecrire({ explore: true }), 'explorer=1'); assert.equal(ecrire({ explore: true, gens: 8 }), 'explorer=1&gens=8'); assert.equal(ecrire({ descendants: true }), '', 'qui l’on montre est un filtre commun : la page ne l’écrit pas'); assert.equal(ecrire({ descendants: true, gensBas: 3 }), 'descendants=3'); assert.equal(ecrire({ haut: false, descendants: true, gens: 12 }), '', 'ses descendants seuls : les générations d’ancêtres n’ont rien à dire');
for (const v of [{}, { gens: 3 }, { gens: 20, armes: true }, { descendants: true, gensBas: 3 }, { descendants: true, gensBas: Infinity }, { explore: true, largeur: 'egale', couleurs: 'epoques', blasons: true, descendants: true, gensBas: 12 }, { explore: true, gens: 10 }]) { ctx.t = ecrire(v); const l = js('lireAncetres(new URLSearchParams(t))'), w = { ...V0, ...v }; for (const k of ['gens', 'blasons', 'armes', 'gensBas', 'largeur', 'couleurs']) assert.equal(l[k], w[k], `${k} revient de « ${ctx.t} »`); }
pareil(js(`lireAncetres(new URLSearchParams('gens=999&largeur=x&couleurs=&blasons=oui'))`), { gens: null, blasons: false, armes: false, gensBas: null, largeur: 'utile', couleurs: 'branches' }, 'une adresse abîmée donne la page d’origine');
{ const o = js(`lireOeil(ecrireOeil({ z: 123.456, x: -2.25, y: 3.5 }))`); proche(o.z, 123.46, 'le grossissement', 0.01); proche(o.x, -2.25, 'la place'); } for (const t of ['1.5_20_-30', '', 'x_y_z_u', '1_2_3_4_u', '0_1_1_u']) assert.equal(js(`lireOeil('${t}')`), null, `ancien lien « ${t} » : la vue entière`);
assert.equal(js(`cheminValable('pmmp')`), 'pmmp'); for (const t of ['pmx', '', '../p']) assert.equal(js(`cheminValable('${t}')`), '');
{ const c = `(...x) => x.join('/')`; assert.equal(js(`adresseAncetres(${c}, 'moi')`), 'ancetres/moi'); assert.equal(js(`adresseAncetres(${c}, 'moi', { choisi: 'z' })`), 'ancetres/moi/personne/z'); assert.equal(js(`adresseAncetres(${c}, 'moi', { nom: 'Essai' })`), 'ancetres/moi/nom/Essai'); }

/* ---------- Les mots : toutes les générations où l'on trouve quelqu'un ---------- */

// z est à la 7e génération par le père, à la 8e par la mère ; w, un étage plus haut.
const ligne = (n, l) => Array.from({ length: n - 1 }, (_, i) => `${l}${i + 2}+-:${l}${i + 1}`);
famille(['a1+b1:moi', ...ligne(6, 'a'), ...ligne(7, 'b'), 'z+-:a6', 'z+-:b7', 'y+w:z'], { z: 'M', w: 'F' });
pareil(js(`rangsAscendance('moi').get('z')`), [7, 8]); assert.equal(js(`lien('moi', 'z').nom`), 'ancêtre à la 7e et à la 8e génération'); assert.equal(js(`lien('moi', 'w').nom`), 'ancêtre à la 8e et à la 9e génération');
assert.equal(js(`nomPlace('z', 7, [7, 8])`), 'ancêtre à la 7e génération, et aussi à la 8e'); assert.equal(js(`nomPlace('z', 8, [7, 8])`), 'ancêtre à la 8e génération, et aussi à la 7e'); assert.equal(js(`nomPlace('z', 7)`), 'ancêtre à la 7e génération'); assert.equal(js(`lien('moi', 'a6').nom`), js(`nomPlace('a6', 6)`), 'une seule place : rien de plus');
assert.equal(js(`auxGenerations([14, 15, 16])`), 'à la 14e, à la 15e et à la 16e génération'); assert.equal(js(`auxGenerations([14, 15, 16, 17, 18])`), 'à la 14e, à la 15e et à 3 autres générations');
famille(['p+m:moi', 'gp+-:p', 'gp+-:x', 'x+-:m'], { gp: 'M' }); pareil(js(`rangsAscendance('moi').get('gp')`), [2, 3]); assert.equal(js(`lien('moi', 'gp').nom`), 'grand-père, et ancêtre à la 3e génération');
// Le nombre de chemins ne compte pas : soixante générations de cousins, 2^60 lignées, un instant.
famille(['p1+m1:moi', ...Array.from({ length: 59 }, (_, i) => `p${i + 2}+m${i + 2}:p${i + 1} m${i + 1}`)]);
{ const t = performance.now(); pareil(js(`rangsAscendance('moi').get('p60')`), [60]); js(`lien('moi', 'p60')`); js(`ev.savoir('moi')`); assert.equal(chemins('p60').length <= 400, true); js(`parcourirEventail(ev, ev.racine, -DEMI, DEMI, { o: 0, k: 60, a0: -DEMI, a1: DEMI, r0: 0, r1: 900, max: 900, seuil: 2, egales: 1, vu: 1, fil() {} }, () => {})`); assert.ok(performance.now() - t < 2000, `${Math.round(performance.now() - t)} ms`); }

/* ---------- Compter : une personne à chacune de ses places ---------- */

// Les parents de moi sont cousins germains, et z est aussi l'arrière-grand-parent d'un autre côté : deux générations différentes.
famille(['p+m:moi', 'gp+gm:p', 'gq+gn:m', 'z+y:gp gq', 'w+-:z', 'x+z:gn', 'v+-:gm']);
const naif = (garde = () => true, max = Infinity) => { let places = 0; const vus = new Set(); const voir = (n) => { if (n.g >= max) return; for (const y of js('ev').haut(n)) if (y) { if (garde(y.id)) { places++; vus.add(y.id); } voir(y); } }; voir(js('ev').racine); return { places, personnes: vus.size }; };
js(`var suite = (x) => ev.parents(x).filter(Boolean), rangs = placesParGeneration('moi', suite, ev.profondeur('moi'))`);
assert.ok(naif().places > naif().personnes, 'quelqu’un revient');
for (const max of [1, 2, 3, 4, Infinity]) pareil(js(`compterPlaces(rangs, undefined, ${max})`), naif(undefined, max), `les places jusqu’à la génération ${max}`);
pareil(js(`compterPlaces(rangs, (x) => x !== 'z')`), naif((x) => x !== 'z'), 'ce qu’un filtre garde');
assert.equal(js(`compterPlaces(rangs).places`), js(`ev.savoir('moi') - 1`));
// Les branches de l'éventail, chacune avec sa tête, et les premières cases font le total.
for (const n of [1, 2, 3]) for (const garde of [() => true, (x) => x !== 'w']) {
  ctx.garde = garde; const tetes = js(`(() => { let r = [ev.racine]; for (let i = 0; i < ${n}; i++) r = r.flatMap((x) => ev.haut(x).filter(Boolean)); return r.map((x) => x.id); })()`);
  const branches = tetes.reduce((s, id) => s + js(`compteurDeBranche(suite, garde)('${id}')`), 0);
  assert.equal(branches + naif(garde, n - 1).places, naif(garde).places, `les branches à la génération ${n}`);
}
assert.equal(js(`compteurDeBranche(suite)('z', 0)`), 1, 'à la dernière génération montrée, la tête seule');
assert.equal(js(`dontPersonnes({ places: 3, personnes: 3 })`), '', 'personne ne revient : un seul nombre'); assert.equal(js(`dontPersonnes({ places: 5, personnes: 3 })`), ', dont 3 personnes différentes'); assert.equal(js(`dontPersonnes({ places: 2, personnes: 1 })`), ', une seule et même personne');
// Cinquante générations de cousins : des millions de milliards de places, comptées sans les parcourir.
famille(['p1+m1:moi', ...Array.from({ length: 49 }, (_, i) => `p${i + 2}+m${i + 2}:p${i + 1} m${i + 1}`)]);
{ const t = performance.now(); pareil(js(`compterPlaces(placesParGeneration('moi', (x) => ev.parents(x).filter(Boolean), ev.profondeur('moi')))`), { places: 2 ** 51 - 2, personnes: 100 }); assert.ok(performance.now() - t < 500); }

/* ---------- Générations et doublons : une personne compte une fois, à la génération la plus proche ---------- */

famille(['p+m:moi', 'gp+gm:p', 'gq+gn:m', 'z+y:gp gq', 'w+-:z', 'z+-:gm']);
js(`var suite = (x) => ev.parents(x).filter(Boolean), rangs = placesParGeneration('moi', suite, ev.profondeur('moi'))`);
{ const l = js(`nouveauxParGeneration(rangs)`); pareil([...l].slice(0, 2), [{ places: 2, nouveaux: 2 }, { places: 4, nouveaux: 4 }], 'personne ne revient encore');
  assert.equal([...l].reduce((s, x) => s + x.nouveaux, 0), js('compterPlaces(rangs).personnes'), 'chacun compté une seule fois'); assert.equal([...l].reduce((s, x) => s + x.places, 0), js('compterPlaces(rangs).places')); assert.ok(l[2].places > l[2].nouveaux, 'z est là deux fois à la 3e'); }
pareil(js(`[...nouveauxParGeneration(rangs, (x) => x !== 'z')].map((x) => x.places)`), JSON.parse(js(`JSON.stringify(rangs.map((r) => compterPlaces([r], (x) => x !== 'z').places))`)), 'un filtre comme pour les places');
assert.equal(js(`foisParPersonne(rangs).get('z')`), 3); assert.equal(js(`foisParPersonne(rangs, 2).get('z')`), undefined, 'au-delà des générations montrées');
for (const [k, i] of [[1, 0], [2, 1], [3, 2], [4, 2], [5, 3], [9, 3], [10, 4], [49, 4], [50, 5], [731, 5]]) assert.equal(js(`palierFois(${k})`), i, `${k} fois`);
{ const b = js(`bilanFois(foisParPersonne(rangs))`); assert.equal([...b.paliers].reduce((a, x) => a + x, 0), b.personnes); assert.equal(b.personnes, js('compterPlaces(rangs).personnes')); assert.equal(b.plusieurs, b.personnes - b.paliers[0]); assert.ok(b.plusieurs > 0); }
pareil(js(`bilanFois(foisParPersonne(rangs), () => false)`), { paliers: [0, 0, 0, 0, 0, 0], personnes: 0, plusieurs: 0 });

console.log('Ancêtres : places, angles, anneaux, cases, mots et adresse tiennent');

// Avec un serveur local en lecture seule et playwright-core installé :
// GENEALOGIE_URL=http://127.0.0.1:8080 GENEALOGIE_QUI=<identifiant d’une personne> node maquettes/verifier-ancetres.mjs
// PLAYWRIGHT_CORE peut indiquer son chemin si le paquet est installé hors du projet.
if (process.env.GENEALOGIE_URL && process.env.GENEALOGIE_QUI) {
  const qui = encodeURIComponent(process.env.GENEALOGIE_QUI);
  const { chromium } = await import(process.env.PLAYWRIGHT_CORE || 'playwright-core');
  const executablePath = process.env.CHROME || [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome', '/usr/bin/chromium',
  ].find((f) => fs.existsSync(f));
  const navigateur = await chromium.launch({ executablePath });
  try {
    for (const [width, height, telephone] of [[1280, 800, false], [390, 844, true]]) {
      const taille = `${width} × ${height}`;
      const page = await navigateur.newPage({ viewport: { width, height }, isMobile: telephone, hasTouch: telephone });
      await page.addInitScript(() => localStorage.setItem('genealogie-moi', '""'));
      await page.goto(new URL(`/ancetres/${qui}?explorer=1&gens=toutes&voir=ad.${qui}`, process.env.GENEALOGIE_URL).href);
      await page.locator('.sujet-an p [aria-hidden=true]').waitFor();
      await page.evaluate(() => document.fonts.ready);
      const mesures = await page.locator('.sujet-an').evaluate((panneau) => {
        const { left, right, bottom, height, width } = panneau.getBoundingClientRect();
        const outils = document.querySelector('.outils-an').getBoundingClientRect();
        const lignes = [...panneau.querySelectorAll('h2 span, p [aria-hidden=true]')].map((e) => {
          const texte = document.createRange();
          texte.selectNodeContents(e);
          return new Set([...texte.getClientRects()].map((rect) => rect.top)).size;
        });
        return { height, width, left, right, lignes, chevauche: right > outils.left && bottom > outils.top };
      });
      assert.ok(mesures.height > 0 && mesures.height <= 64 && mesures.width <= 480, `panneau compact : ${taille}`);
      assert.ok(mesures.left >= 0 && mesures.right <= width && !mesures.chevauche, `panneau entier et dégagé : ${taille}`);
      assert.deepEqual(mesures.lignes, [1, 1], `titre et bilan sur une ligne chacun : ${taille}`);
      await page.locator('#b-qui').click();
      const cible = (await page.locator('#p-qui [data-a="gens"][data-v="toutes"]').boundingBox()).height;
      if (telephone) assert.ok(cible >= 32, 'les générations, dans « Qui » : cible tactile d’au moins 32 px');
      await page.close();
    }
  } finally {
    await navigateur.close();
  }
  console.log('Panneau Ancêtres : 64 px maximum et texte sur deux lignes à 1280 × 800 et 390 × 844');
}
