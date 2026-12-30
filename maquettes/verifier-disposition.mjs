// Vérifie l'écart entre voisins et le tracé des familles inventées :
//   node maquettes/verifier-disposition.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ici = path.dirname(fileURLToPath(import.meta.url));
const lire = (f) => fs.readFileSync(path.join(ici, f), 'utf8');
const ctx = vm.createContext({ console });
vm.runInContext(['var self = globalThis;', lire('vendor/d3.min.js'), lire('famille.js'), lire('parente.js'), lire('monde.js'),
  'Object.assign(globalThis, { construireDonneesFamille, disposer, espacer, melanges, ECARTS, gensDescendants, ancetres, calculerChemins, melange, teinte, teinteDe, marquesDe, courbeDe });'].join('\n;\n'), ctx);

const personnes = [], unions = [];
const naitre = (sexe, ne) => { const id = `p${personnes.length}`; personnes.push({ id, prenom: `Prénom${personnes.length}`, nom: `Nom${personnes.length}`, sexe, naissance: { date: String(ne) } }); return id; };
const unir = (pere, mere, enfants) => unions.push({ id: `u${unions.length}`, pere, mere, enfants });

// Une descendance : trois enfants par couple sur quatre générations, pour avoir des cousins à tous les degrés.
const descendre = (id, ne, reste) => { if (!reste) return; const conjoint = naitre('F', ne), enfants = [0, 1, 2].map((i) => naitre('M', ne + 28 + i)); unir(id, conjoint, enfants); for (const e of enfants) descendre(e, ne + 28, reste - 1); };
const souche = naitre('M', 1800); descendre(souche, 1800, 4);
// Des ancêtres : un arbre complet de six générations au-dessus d'une personne.
const remonter = (id, ne, reste) => { if (!reste) return; const pere = naitre('M', ne - 30), mere = naitre('F', ne - 28); unir(pere, mere, [id]); remonter(pere, ne - 30, reste - 1); remonter(mere, ne - 28, reste - 1); };
const moi = naitre('M', 1990); remonter(moi, 1990, 6);

const { P, F } = ctx.construireDonneesFamille({ personnes, unions, sources: [] });
ctx.P = P; ctx.F = F;

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };

// Générations jusqu'au plus proche parent commun, en montant ou en descendant : 1 pour des frères, 2 pour des cousins germains.
const lignee = (id, pas) => { const m = new Map([[id, 0]]); for (const [x, k] of m) for (const y of pas(x)) if (!m.has(y)) m.set(y, k + 1); return m; };
const degre = (a, b, pas) => { const A = lignee(a, pas), B = lignee(b, pas); return Math.min(...[...A].filter(([x]) => B.has(x)).map(([x, k]) => Math.max(k, B.get(x)))); };
const haut = (x) => P.get(x).parents, bas = (x) => P.get(x).unions.flatMap((u) => u.enfants);

for (const [nom, centre, S, mode, pas] of [['descendance', souche, ctx.gensDescendants(souche), 'descendants', haut], ['ancêtres', moi, new Set(ctx.ancetres(moi).keys()), 'ancetres', bas]]) {
  const options = { mode }, d = ctx.disposer(centre, S, options), q = ctx.espacer(d, S, options, ctx.ECARTS.normal, () => null);
  ok(q.pos.size === S.size, `${nom} : tout le monde`);
  ok(q.ordre === d.ordre, `${nom} : même ordre`);
  ok(ctx.melanges(q).length <= ctx.melanges(d).length, `${nom} : pas un fil emmêlé de plus`);
  const vides = new Map();
  for (const r of new Set(q.cartes.map((c) => c.r))) {
    const cs = q.cartes.filter((c) => c.r === r).sort((a, b) => a.x - b.x);
    for (let i = 1; i < cs.length; i++) {
      const a = cs[i - 1], b = cs[i]; if (b.x - a.x < 1) continue; const e = b.x - b.w / 2 - a.x - a.w / 2; ok(e >= 15.9, `${nom} : deux fiches ne se touchent pas`);
      const n = degre(a.bouts[1], b.bouts[0], pas); vides.set(n, Math.min(vides.get(n) ?? Infinity, e));
    }
  }
  const degres = [...vides.keys()].sort((a, b) => a - b), texte = degres.map((n) => `${n}: ${Math.round(vides.get(n))}`).join(', ');
  ok(degres.length >= 4, `${nom} : des parentés à plusieurs degrés (${texte})`);
  for (let i = 1; i < degres.length; i++) ok(vides.get(degres[i]) >= vides.get(degres[i - 1]) - 0.1, `${nom} : plus la parenté est lointaine, plus le vide est grand (${texte})`);
  const [pres, loin] = [vides.get(degres[0]), vides.get(degres.at(-1))];
  ok(loin >= 1.7 * pres && loin <= 3 * 56, `${nom} : les branches lointaines nettement à part, sans s'étirer (${texte})`);
}
// Deux cousins de deux côtés se marient : chacun reste avec les siens, et revient en pointillé auprès de l'autre ; leurs enfants tiennent des deux branches.
{
  const gens = [], us = [], g = (id, sexe, ne) => { gens.push({ id, prenom: id, nom: 'Essai', sexe, naissance: { date: String(ne) } }); return id; }, u = (pere, mere, ...enfants) => us.push({ id: `v${us.length}`, pere, mere, enfants });
  for (const [id, s, ne] of [['moi', 'M', 1990], ['pere', 'M', 1960], ['mere', 'F', 1960], ['a', 'M', 1930], ['b', 'F', 1930], ['c', 'M', 1930], ['d', 'F', 1930], ['oncle', 'M', 1962], ['x', 'F', 1962], ['tante', 'F', 1962], ['y', 'M', 1962], ['cousin', 'M', 1991], ['cousine', 'F', 1991], ['e1', 'M', 2018], ['e2', 'F', 2020], ['z', 'M', 2019], ['f', 'F', 2045]]) g(id, s, ne);
  u('pere', 'mere', 'moi'); u('a', 'b', 'pere', 'oncle'); u('c', 'd', 'mere', 'tante'); u('oncle', 'x', 'cousin'); u('y', 'tante', 'cousine'); u('cousin', 'cousine', 'e1', 'e2'); u('z', 'e2', 'f');
  const r = ctx.construireDonneesFamille({ personnes: gens, unions: us, sources: [] }); ctx.P = r.P; ctx.F = r.F; const S = new Set(r.P.keys()), { chemins } = ctx.calculerChemins('moi'), m = (id, n) => ctx.melange(chemins.get(id), n)?.map(([c, v]) => `${c} ${v}`).join(' ');
  for (const id of ['e1', 'e2', 'f']) ok(m(id, 1) === 'p 0.5 m 0.5', `${id} tient des deux côtés : ${m(id, 1)}`); // et leurs enfants aussi, le conjoint n'étant pas des nôtres
  for (const id of ['moi', 'pere', 'oncle', 'cousin', 'cousine', 'x', 'z']) ok(!m(id, 1), `${id} n’est pas mêlé`);
  const p = ctx.teinte('p', 1, false), q = ctx.teinte('m', 1, false); assert.deepEqual([...ctx.teinteDe(chemins.get('e1'), 1, false)], [0, 1, 2].map((i) => Math.round((p[i] + q[i]) / 2)), 'une seule couleur : la moyenne'); checks++;
  const d = ctx.disposer('moi', S, {}), doubles = d.cartes.flatMap((c) => c.doubles.map((x) => ({ ...x, c })));
  ok(d.pos.size === S.size, 'les doubles ne comptent pas comme des personnes'); ok(doubles.map((x) => `${x.de} ${x.id}`).sort().join() === 'cousin cousine,cousine cousin', `chacun revient auprès de l’autre : ${doubles.map((x) => x.id)}`);
  for (const x of doubles) { const h = d.pos.get(x.de); ok(x.x === h.x && x.y >= h.y + h.h && x.y + x.h <= x.c.y + x.c.h + 0.01, 'juste sous son conjoint, dans la même fiche'); }
  const l = d.liens.find((v) => v.u.enfants.includes('e1')); ok(l.sy >= doubles.find((x) => x.de === l.ps[0]).y + 38, 'les enfants partent de sous le couple');
  const ms = ctx.marquesDe(d, S).filter((v) => v.double); ok(ms.length === 2 && ms.every((v) => v.type === 'ailleurs' && d.pos.has(v.but) && v.t), 'un double mène à l’original'); ok(d.noces.length === 1, 'un seul pointillé pour les relier');
  for (const m of ms) {
    const [x0, y0, , , , , x1, y1] = ctx.courbeDe(d.noces[0], m), original = d.pos.get(m.but);
    const bouts = [[x0, y0], [x1, y1]];
    ok(bouts.some(([x, y]) => x === m.x && y === m.y) &&
      bouts.some(([x, y]) => x === original.x + original.w / 2 && y === original.y + original.h / 2), 'le pointillé relie le double survolé à son original');
  }
}
// Une descendante épouse un cousin lointain. Ses parents ne sont pas forcément dessinés.
{
  const personnes = ['centre', 'pere', 'mere', 'grand-pere', 'grand-mere', 'tante', 'cousin', 'conjoint', 'descendante', 'enfant'].map((id, i) => ({ id, prenom: id, nom: 'Essai', sexe: [2, 4, 5, 8, 9].includes(i) ? 'F' : 'M', naissance: { date: String([1960, 1930, 1930, 1900, 1900, 1932, 1962, 1990, 1989, 2020][i]) } }));
  const unions = [
    ['pere', 'mere', 'centre'], ['grand-pere', 'grand-mere', 'mere'], ['grand-pere', null, 'tante'],
    [null, 'tante', 'cousin'], ['cousin', null, 'conjoint'],
    ['centre', null, 'descendante'], ['conjoint', 'descendante', 'enfant'],
  ].map(([pere, mere, ...enfants], i) => ({ id: `proche${i}`, pere, mere, enfants }));
  const { P, F } = ctx.construireDonneesFamille({ personnes, unions, sources: [] }); ctx.P = P; ctx.F = F;

  for (const famille of [false, true]) {
    const S = new Set([...P.keys()].filter((id) => id !== 'tante' && (famille || id !== 'cousin')));
    const disposer = () => ctx.disposer('centre', S, { mode: 'tout' });
    const d = disposer(), a = d.pos.get('descendante'), b = d.pos.get('conjoint'), e = d.pos.get('enfant');
    const places = (d) => [...d.pos.values()].map(({ id, x, y }) => [id, x, y]);
    assert.deepEqual(places(disposer()), places(d), 'la même vue donne les mêmes places'); checks++;
    const l = d.liens.find((l) => l.u.enfants.includes('enfant'));
    ok(d.pos.size === S.size, 'chacun est dessiné une fois');
    ok(e?.c.r < a?.c.r && e?.c.r < b?.c.r, 'l’enfant reste sous ses parents');
    if (famille) {
      ok(a.c !== b.c && a.c.doubles.some((q) => q.id === b.id), 'le conjoint garde sa fiche auprès de son parent');
      ok(l?.a === a && e.b === a.b && Math.abs(l.sx - l.es[0].x) < 1, 'le fil part de la fiche sous laquelle est l’enfant');
    } else {
      ok(a.c === b.c && !a.c.doubles.length && !d.noces.length, 'sans famille dessinée, les conjoints partagent une seule fiche');
      ok(l?.meme && Math.abs(l.sx - l.es[0].x) < 1, 'le fil descend tout droit de la fiche commune');
      ok(!ctx.marquesDe(d, S).some((q) => q.double), 'une fiche commune ne renvoie pas vers un conjoint');
    }
  }
}
// Sans enfant, on reste sous ses parents, même entre des frères et sœurs aux familles très larges.
{
  const gens = [], us = [], g = (sexe, ne) => { const id = `s${gens.length}`; gens.push({ id, prenom: id, nom: 'Essai', sexe, naissance: { date: String(ne) } }); return id; }, u = (pere, n, ne) => { const enfants = Array.from({ length: n }, () => g('M', ne + 28)); us.push({ id: `w${us.length}`, pere, mere: g('F', ne), enfants }); return enfants; };
  const aieul = g('M', 1800), enfants = u(aieul, 6, 1800), seuls = enfants.slice(0, 2); for (const e of enfants.slice(2)) for (const x of u(e, 5, 1828)) for (const y of u(x, 5, 1856)) u(y, 1, 1884);
  const r = ctx.construireDonneesFamille({ personnes: gens, unions: us, sources: [] }); ctx.P = r.P; ctx.F = r.F;
  const d = ctx.disposer(aieul, ctx.gensDescendants(aieul), { mode: 'descendants' }), l = d.liens.find((x) => x.ps.includes(aieul)), dx = Math.max(...l.es.filter((e) => seuls.includes(e.id)).map((e) => Math.abs(e.x - l.sx)));
  ok(d.x1 - d.x0 > 8000 && dx < 1200 && !d.croisements, `Sans enfant : à ${Math.round(dx)} de leurs parents, ${d.croisements} croisements, dans un arbre de ${Math.round(d.x1 - d.x0)}`);
}
console.log(`OK — ${checks} vérifications réussies sur la disposition`);
