// Vérifie les chemins multiples et la consanguinité sur des familles inventées, et les compare à un calcul naïf :
//   node maquettes/verifier-chemins.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ici = path.dirname(fileURLToPath(import.meta.url));
const ctx = vm.createContext({ console, performance });
vm.runInContext(['famille.js', 'parente.js', 'chemins.js'].map((f) => fs.readFileSync(path.join(ici, f), 'utf8')).join('\n;\n'), ctx);
const js = (code) => vm.runInContext(code, ctx);
const proche = (a, b, quoi) => assert.ok(Math.abs(a - b) < 1e-12, `${quoi} : ${a} au lieu de ${b}`);

// « 'a+b:c d' » : a et b ont les enfants c et d. Un « - » à la place d'un parent : on ne le connaît pas.
function famille(unions) {
  const personnes = new Map(), liste = unions.map((s, i) => {
    const [couple, enfants = ''] = s.split(':'), [pere, mere] = couple.split('+').map((x) => (x === '-' ? null : x)), es = enfants.split(' ').filter(Boolean);
    for (const x of [pere, mere, ...es]) if (x && !personnes.has(x)) personnes.set(x, { id: x, prenom: x, nom: 'Essai', sexe: null });
    return { id: `u${i}`, pere, mere, enfants: es };
  });
  ctx.brut = { personnes: [...personnes.values()], unions: liste };
  js('({ P, F } = construireDonneesFamille(brut)); MAISONS = construireMaisons(P, F);');
}
const entre = (a, b) => js(`Chemins.entre('${a}', '${b}')`);
const f = (x) => js(`Chemins.consanguinite('${x}')`);

/* ---------- Ce qui compte pour un chemin ---------- */

const etapes = (r, cote = 'A', k = 0) => { ctx.r = r; return js(`Chemins.etapes(r.parts[${k}], '${cote}')`); };
const reunir = (r, k = 0, cote = null, cle = '') => { ctx.r = r; ctx.arg = [cote, cle]; return js(`Chemins.reunir(r.parts[${k}], ...arg)`); };
// Un itinéraire en une ligne : « a b (c | d e) f », ce qui est commun une seule fois.
const dire = (l) => l.map((e) => (e.gens ? e.gens.join(' ') : `(${e.branches.map((x) => dire(x.suite)).sort().join(' | ')})`)).filter(Boolean).join(' ');

// Frères et sœurs par le même couple : un seul chemin, pas deux.
famille(['p+m:moi soeur']);
{ const r = entre('moi', 'soeur'); assert.equal(r.n, 1); assert.equal(r.plusieurs, false); assert.equal([...r.parts[0].communs].sort().join(), 'm,p'); const u = reunir(r); assert.equal([...u.gens].sort().join(), 'm,moi,p,soeur'); assert.equal(u.liens.size, 4, 'les quatre liens vers les deux parents'); }
// Demi-frères : par le seul parent commun.
famille(['p+m:moi', 'p+n:demi']);
{ const r = entre('moi', 'demi'), u = reunir(r); assert.equal(r.n, 1); assert.ok(!u.gens.has('m') && !u.gens.has('n')); }
// Cousins germains : un couple de grands-parents.
famille(['a+b:p oncle', 'p+m:moi', 'oncle+t:cousin']);
{ const r = entre('moi', 'cousin'); assert.equal(r.plusieurs, false); assert.equal(r.liste[0].communs.length, 2); }
// Cousins germains doubles : deux couples, deux rubriques.
famille(['a+b:p oncle', 'c+d:m tante', 'p+m:moi', 'oncle+tante:cousin']);
{ const r = entre('moi', 'cousin'); assert.equal(r.parts.length, 2); assert.equal(r.liste.length, 2); assert.equal(r.plusieurs, true); }
// Deux lignes vers un même ancêtre, une par chaque parent.
famille(['z+y:g h', 'g+-:p', 'h+-:m', 'p+m:moi']);
{ const r = entre('moi', 'z'); assert.equal(r.n, 2); assert.equal(r.sens, 'ancetre'); assert.equal(dire(etapes(r)), 'moi (m h | p g)'); }
{ const r = entre('z', 'moi'); assert.equal(r.n, 2); assert.equal(r.sens, 'descendant'); assert.equal(etapes(r), null); assert.equal(dire(etapes(r, 'B')), 'moi (m h | p g)'); assert.equal(r.liste[0].chemin[0], 'z'); }
// Des bouts communs, une fourche, puis une autre : rien n'est répété, et le compte se multiplie.
famille(['p+-:moi', 'a+b:p', 'c+-:a', 'c+-:b', 'd+-:c', 'e+f:d', 'z+-:e', 'z+-:f']);
{ const r = entre('moi', 'z'); assert.equal(r.n, 4); assert.equal(dire(etapes(r)), 'moi p (a | b) c d (e | f)'); }
// L'ancêtre qui est aussi, par son père, un grand-oncle : la ligne directe seule compte, pas le détour.
famille(['z+-:x frere', 'x+-:p', 'frere+-:m', 'p+m:moi']);
{ const r = entre('moi', 'x'); assert.equal(r.n, 1); assert.equal(r.plusieurs, false); assert.equal([...reunir(r).gens].sort().join(), 'moi,p,x'); }
// Des cousins ont d'autres ancêtres communs plus haut, par les mêmes : on s'arrête aux plus proches.
famille(['y+-:a', 'y+-:b', 'a+b:p oncle', 'p+-:moi', 'oncle+-:cousin']);
{ const r = entre('moi', 'cousin'); assert.equal(r.parts.length, 1); assert.equal([...r.parts[0].communs].sort().join(), 'a,b'); assert.ok(!reunir(r).gens.has('y')); }
// Fratrie aux parents inconnus : un chemin, sans ancêtre commun nommé.
famille(['-+-:x y', 'x+-:moi', 'y+-:c']);
{ const r = entre('moi', 'c'); assert.equal(r.n, 1); assert.equal(r.fratrie, true); assert.equal(r.liste[0].chemin.join(), 'moi,x,y,c'); assert.equal(r.liste[0].haut, 2); assert.equal([...reunir(r).gens].sort().join(), 'c,moi,x,y'); }
// Aucun lien de sang, puis par alliance : les chemins vers l'époux, le mariage en plus.
famille(['z+-:g h', 'g+-:p', 'h+-:m', 'p+m:moi', 'z+w:k', 'k+-:cousin', 'cousin+femme:']);
assert.equal(entre('moi', 'femme'), null);
{ const r = js(`Chemins.vers('moi', 'femme')`); assert.equal(r.vers, 'cousin'); assert.equal(r.sang.n, 2); assert.equal(r.apres.join(), 'cousin,femme'); }

/* ---------- Consanguinité : les cas des manuels ---------- */

const cas = (nom, unions, enfant, attendu, comment) => {
  famille(unions); proche(f(enfant), attendu, nom);
  const parts = js(`Chemins.apports('${enfant}')`); proche(parts.reduce((s, x) => s + x.part, 0), attendu, `${nom}, somme des parts`);
  if (comment) assert.equal(parts.length, comment, `${nom}, ancêtres ou couples`);
};
cas('frère et sœur', ['a+b:f s', 'f+s:x'], 'x', 1 / 4, 1);
cas('demi-frère et demi-sœur', ['a+b:f', 'a+c:s', 'f+s:x'], 'x', 1 / 8, 1);
cas('oncle et nièce', ['a+b:o s', 's+t:n', 'o+n:x'], 'x', 1 / 8, 1);
cas('cousins germains', ['a+b:p q', 'p+-:c', 'q+-:d', 'c+d:x'], 'x', 1 / 16, 1);
cas('doubles cousins germains', ['a+b:p q', 'c+d:r s', 'p+r:y', 'q+s:z', 'y+z:x'], 'x', 1 / 8, 2);
cas('cousins issus de germains', ['a+b:p q', 'p+-:c', 'q+-:d', 'c+-:g', 'd+-:h', 'g+h:x'], 'x', 1 / 64, 1);
// Un ancêtre lui-même consanguin : sa part compte pour 1 + la sienne.
cas('ancêtre consanguin', ['a+b:f s', 'f+s:z', 'z+-:p', 'z+-:q', 'p+q:x'], 'x', (1 / 8) * (1 + 1 / 4));
famille(['a+b:f s', 'f+s:x', 'x+-:e']);
proche(f('e'), 0, 'un seul parent connu'); proche(js(`Chemins.parente('f', 's')`), 1 / 4, 'parenté de deux germains'); proche(js(`Chemins.parente('x', 'x')`), (1 + 1 / 4) / 2, 'parenté avec soi');
famille(['a+b:p', 'c+d:m', 'p+m:x', 'x+-:y']);
proche(js(`Chemins.completude('x')`), 2, 'quatre grands-parents connus'); proche(js(`Chemins.completude('y')`), 1.5, 'un seul parent');
famille(['a+b:p q', 'p+-:c', 'q+-:d', 'c+d:x']);
{ const r = js(`Chemins.implexe('x')`); assert.equal(r.rangs.map((l) => `${l.g}:${l.connus}/${l.differents}`).join(' '), '1:2/2 2:2/2 3:4/2'); assert.equal(r.differents, 6); assert.equal(js(`Chemins.repetes('x')`).map((e) => `${[...e.ids].sort().join('+')} ${e.lignes}`).join(), 'a+b 2'); }

/* ---------- Au hasard, contre le calcul naïf ---------- */

let graine = 7; const hasard = (n) => { graine = (graine * 48271) % 2147483647; return graine % n; };
// Quelques générations mêlées, avec des mariages entre parents et parfois un seul parent connu.
function auHasard() {
  const gens = ['i0', 'i1', 'i2', 'i3', 'i4'], unions = new Map(), taille = 10 + hasard(14);
  while (gens.length < taille) {
    const id = `i${gens.length}`, recents = gens.slice(-9), a = recents[hasard(recents.length)]; let b = recents[hasard(recents.length)];
    const cle = a === b || hasard(7) === 0 ? `${a}+-` : `${a}+${b}`; if (!unions.has(cle)) unions.set(cle, []);
    unions.get(cle).push(id); gens.push(id);
  }
  famille([...unions].map(([c, es]) => `${c}:${es.join(' ')}`));
  return js('[...P.keys()]');
}
js(`
var lignees2 = (x) => { const r = [], pile = [[x]]; while (pile.length) { const c = pile.pop(); r.push(c); for (const p of P.get(c.at(-1)).parents) pile.push([...c, p]); } return r; };
var naif = (a, b) => { // les lignes de a et de b vers leurs ancêtres communs les plus proches, un couple comptant pour un
  const A = lignees2(a), B = lignees2(b), hautA = new Set(A.map((l) => l.at(-1))), hautB = new Set(B.map((l) => l.at(-1)));
  let buts = hautA.has(b) ? [b] : hautB.has(a) ? [a] : [...hautA].filter((z) => hautB.has(z)).filter((z, i, l) => !l.some((y) => P.get(y).parents.includes(z)));
  const parts = new Map(), jusque = (l, z) => l.filter((x) => x.at(-1) === z && !x.slice(0, -1).some((q) => buts.includes(q) && q !== z));
  for (const z of buts) { const la = jusque(A, z), lb = jusque(B, z), cle = [la, lb].map((l) => l.map((x) => x.slice(0, -1).join('>')).sort().join()).join('|'), p = parts.get(cle) || { z: [], la, lb, gens: new Set(), liens: new Set() }; p.z.push(z); parts.set(cle, p); for (const c of [...la, ...lb]) c.forEach((q, i) => { p.gens.add(q); if (i) p.liens.add(c[i - 1] + '>' + q); }); }
  return [...parts.values()].map((p) => ({ z: p.z.sort().join(), n: p.la.length * p.lb.length, gens: [...p.gens].sort().join(), liens: [...p.liens].sort().join(), long: Math.min(...p.la.map((x) => x.length)) + Math.min(...p.lb.map((x) => x.length)) - 2, la: p.la.map((x) => x.slice(0, -1).join(' ')).sort().join('/') })).sort((x, y) => x.z < y.z ? -1 : 1);
};
var parenteNaive = (a, b, memo = new Map()) => { // la définition de proche en proche
  const rang = new Map(), de = (x) => { if (!rang.has(x)) rang.set(x, 1 + Math.max(0, ...P.get(x).parents.map(de))); return rang.get(x); };
  const phi = (x, y) => {
    if (!x || !y) return 0; const cle = x < y ? x + '|' + y : y + '|' + x; let v = memo.get(cle); if (v != null) return v;
    if (x === y) { const [p, m] = P.get(x).parents; v = (1 + phi(p, m)) / 2; }
    else { const [j, v2] = de(x) >= de(y) ? [x, y] : [y, x]; v = P.get(j).parents.reduce((s, p) => s + phi(p, v2) / 2, 0); }
    memo.set(cle, v); return v;
  };
  return phi(a, b);
};
`);
let paires = 0, multiples = 0;
for (let essai = 0; essai < 1500; essai++) {
  const gens = auHasard();
  for (let t = 0; t < 12; t++) {
    const a = gens[hasard(gens.length)], b = gens[hasard(gens.length)]; if (a === b) continue;
    const r = entre(a, b), n = js(`naif('${a}', '${b}')`), quoi = `essai ${essai}, ${a} et ${b}`;
    proche(js(`Chemins.parente('${a}', '${b}')`), js(`parenteNaive('${a}', '${b}')`), `${quoi}, parenté`);
    assert.equal(r?.parts.length || 0, n.length, `${quoi}, ancêtres communs proches`); if (!r) continue;
    paires++; if (r.plusieurs) multiples++;
    r.parts.forEach((p, k) => {
      const m = n.find((x) => x.z === [...p.communs].sort().join()); assert.ok(m, `${quoi}, ${p.communs}`);
      assert.equal(p.n, m.n, `${quoi}, lignes`); assert.equal(p.long, m.long, `${quoi}, la plus courte`);
      const u = reunir(r, k); assert.equal([...u.gens].sort().join(), m.gens, `${quoi}, personnes`); assert.equal([...u.liens].sort().join(), m.liens, `${quoi}, liens`);
      if (!p.A) return;
      // L'itinéraire déplié redonne exactement les lignes, et chaque branche allume les siennes.
      const deplier = (l) => l.reduce((t, e) => (e.gens ? t.map((x) => [...x, ...e.gens]) : t.flatMap((x) => e.branches.flatMap((y) => deplier(y.suite).map((z) => [...x, ...z])))), [[]]).map((x) => x.filter((q, i) => q !== x[i - 1])), it = etapes(r, 'A', k), l = deplier(it);
      assert.equal(l.map((x) => x.filter((q) => !p.communs.includes(q)).join(' ')).sort().join('/'), m.la, `${quoi}, itinéraire`);
      for (const e of it) for (const x of e.branches || []) { const v = reunir(r, k, 'A', x.cle); assert.ok([...v.liens].every((q) => u.liens.has(q)) && v.liens.has(`${e.de}>${x.par ?? p.communs[0]}`), `${quoi}, branche`); if (e.branches.length > 1) assert.ok(v.liens.size < u.liens.size || p.communs.length > 1, `${quoi}, branche plus petite`); }
      const caches = new Set(gens.filter((x) => x !== a && x !== b && !p.communs.includes(x) && !hasard(5))); ctx.caches = caches; ctx.r = r;
      const vues = (cote, depart) => (p[cote] ? js(`lignees2('${depart}')`).filter((x) => p.communs.includes(x.at(-1)) && !x.slice(0, -1).some((q) => p.communs.includes(q)) && !x.some((q) => caches.has(q))) : [['']]), unis = (l2) => new Set(l2.map((x) => x.slice(0, -1).join())).size;
      assert.equal(js(`Chemins.visibles(r.parts[${k}], (x) => !caches.has(x))`), unis(vues('A', a)) * unis(vues('B', b)), `${quoi}, visibles`);
    });
    for (const f2 of r.liste) assert.equal(new Set(f2.chemin).size, f2.chemin.length, `${quoi}, personne en double`);
  }
  for (const x of gens) {
    const [p, m] = js(`P.get('${x}').parents`); const attendu = p && m ? js(`parenteNaive('${p}', '${m}')`) : 0;
    proche(f(x), attendu, `essai ${essai}, consanguinité de ${x}`);
    proche(js(`Chemins.apports('${x}')`).reduce((s, v) => s + v.part, 0), attendu, `essai ${essai}, parts de ${x}`);
  }
}
assert.ok(multiples > 500, `trop peu de cas à plusieurs chemins (${multiples})`);
console.log(`chemins : ${paires} paires dont ${multiples} à plusieurs chemins, et la consanguinité, d’accord avec le calcul naïf`);
