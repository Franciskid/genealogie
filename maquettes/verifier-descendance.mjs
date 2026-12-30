// Vérifie l'éventail des descendants, sans écran, sur des familles inventées : angles qui s'additionnent,
// ordre de naissance et demi-frères par union, personne répétée (mariage entre cousins), boucle coupée,
// absence de descendants, limite de générations, couleurs, adresse et vitesse.
//   node maquettes/verifier-descendance.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ici = path.dirname(fileURLToPath(import.meta.url)), lire = (f) => fs.readFileSync(path.join(ici, f), 'utf8');
const ctx = vm.createContext({ console, performance, URLSearchParams });
const couronnes = lire('app.js').match(/const COURONNES = [\s\S]*?function couronnesDe[\s\S]*?\n\}/)?.[0];
assert.ok(couronnes, 'repères introuvables dans app.js');
const couleurs = lire('couleurs.js').split('/* ---------- La bande des générations')[0];
vm.runInContext([
  'var self = globalThis;',
  lire('vendor/d3.min.js'),
  lire('famille.js'),
  lire('parente.js'),
  lire('monde.js').match(/^const conjointDe = .*$/m)[0],
  lire('monde.js').match(/^const enfantsDe = .*$/m)[0],
  lire('monde.js').match(/^const rvb = .*$/m)[0],
  lire('monde.js').match(/^const eclaircir = .*$/m)[0],
  couleurs,
  lire('ancetres-calculs.js'),
  couronnes,
  lire('descendance-calculs.js'),
].join('\n;\n'), ctx);

const js = (code) => vm.runInContext(code, ctx);
const pareil = (a, b, quoi) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, quoi);
const proche = (a, b, quoi, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${quoi} : ${a} au lieu de ${b}`);

function famille(unions, naissances = {}, sexes = {}) {
  const personnes = new Map(), liste = unions.map((s, i) => {
    const [gauche, enfants = ''] = s.split(':');
    const [couple, anUnion] = gauche.split('@');
    const [pere, mere] = couple.split('+').map((x) => (x === '-' ? null : x));
    const es = enfants.split(' ').filter(Boolean);
    for (const x of [pere, mere, ...es]) {
      if (x && !personnes.has(x)) {
        personnes.set(x, {
          id: x, prenom: x, nom: 'Essai',
          sexe: sexes[x] || (x === mere ? 'F' : x === pere ? 'M' : null),
          naissance: { date: naissances[x] != null ? String(naissances[x]) : null },
        });
      }
    }
    return { id: `u${i}`, pere, mere, date: anUnion || null, enfants: es };
  });
  ctx.brut = { personnes: [...personnes.values()], unions: liste };
  js('({ P, F } = construireDonneesFamille(brut)); var ev = new EventailDescendance("souche");');
}

/* ---------- Ordre des enfants : demi-frères groupés par union, naissance de gauche à droite ---------- */

famille(
  ['souche+u2@1930:c4 c3', 'souche+u1@1915:c2 c1'],
  { souche: 1890, c1: 1916, c2: 1920, c3: 1931, c4: 1935 },
);
pareil(js('ev.bas(ev.racine).map((n) => n.id)'), ['c1', 'c2', 'c3', 'c4'], 'unions en ordre chronologique, enfants par naissance');
pareil(js('ev.bas(ev.racine).map((n) => n.rang)'), [0, 1, 2, 3]);

// Même si un enfant de la première union naît après un enfant de la seconde (dates manquantes ou chevauchantes), chaque union reste groupée.
famille(
  ['souche+m1@1900:a2 a1', 'souche+m2@1910:b2 b1'],
  { souche: 1875, a1: 1901, a2: 1912, b1: 1911, b2: 1914 },
);
pareil(js('ev.bas(ev.racine).map((n) => n.id)'), ['a1', 'a2', 'b1', 'b2'], 'les demi-frères restent groupés par union');

/* ---------- Angles qui s'additionnent, adoucissement près du centre ---------- */

famille(['souche+m:e1 e2 e3', 'e1+c1:p1 p2 p3 p4', 'p1+c2:ap1 ap2 ap3', 'e3+c3:q1'], {
  souche: 1850, e1: 1880, e2: 1882, e3: 1885, p1: 1910, p2: 1912, p3: 1914, p4: 1916,
  ap1: 1940, ap2: 1942, ap3: 1944, q1: 1915,
});
for (const egales of [0, 0.4, 1]) {
  const ps = js(`ev.parts(ev.racine, ${egales})`);
  proche(ps[0], 0, 'commence à 0');
  proche(ps.at(-1), 1, 'finit à 1');
  for (let i = 1; i < ps.length; i++) assert.ok(ps[i] > ps[i - 1], 'strictement croissant');
  // Somme des intervalles des enfants = intervalle du parent exactement
  for (const ch of ['', 'd0', 'd0.0']) {
    const ivP = js(`ev.intervalle(ev.placeDe('${ch}'), ev.racine, ${egales})`);
    const ivs = js(`ev.bas(ev.placeDe('${ch}')).map((c) => ev.intervalle(c, ev.racine, ${egales}))`);
    proche(ivs[0][0], ivP[0], `premier enfant commence avec ${ch}`);
    proche(ivs.at(-1)[1], ivP[1], `dernier enfant finit avec ${ch}`);
    for (let i = 1; i < ivs.length; i++) proche(ivs[i][0], ivs[i - 1][1], `enfants contigus sous ${ch}`);
  }
}
// e1 (8 places) a plus de place que e3 (2 places), qui a plus que e2 (1 place) ; mais e2 garde une case lisible (> 12 %).
{
  const ps = js('ev.parts(ev.racine, 0)');
  const w1 = ps[1] - ps[0], w2 = ps[2] - ps[1], w3 = ps[3] - ps[2];
  assert.ok(w1 > w3 && w3 > w2, `parts ordonnées selon descendance : ${w1}, ${w2}, ${w3}`);
  assert.ok(w2 > 0.12 && w1 < 0.75, `enfant sans descendance reste lisible : ${w2}`);
}

/* ---------- Personne répétée (mariage entre cousins) ---------- */

famille([
  'souche+m:e1 e2',
  'e1+x1:k1',
  'e2+x2:k2',
  'k1+k2:enfantCommun',
  'enfantCommun+x3:petitCommun',
], { souche: 1800, e1: 1830, e2: 1832, k1: 1860, k2: 1862, enfantCommun: 1890, petitCommun: 1920 });
pareil(js("ev.placesDe('enfantCommun').map((n) => ev.chemin(n))"), ['d0.0.0', 'd1.0.0'], 'mariage entre cousins : deux places');
pareil(js("ev.placesDe('petitCommun').map((n) => ev.chemin(n))"), ['d0.0.0.0', 'd1.0.0.0'], 'et ses enfants avec lui');
assert.equal(js("ev.savoir('souche')"), 9, 'savoir compte chaque place (1 + 2 + 2 + 2 + 2)');
assert.equal(js("ev.profondeur('souche')"), 4);

/* ---------- Voisines sur le même anneau ---------- */

for (const [c, sens, voulu] of [
  ['d0', 1, 'd1'], ['d1', -1, 'd0'], ['d0', -1, null], ['d1', 1, null],
  ['d0.0', 1, 'd1.0'], ['d1.0', -1, 'd0.0'],
  ['d0.0.0', 1, 'd1.0.0'], ['d1.0.0', -1, 'd0.0.0'],
]) {
  assert.equal(js(`(() => { const v = ev.voisine(ev.placeDe('${c}'), ${sens}); return v && ev.chemin(v); })()`), voulu, `voisine de ${c} (${sens})`);
}

/* ---------- Boucle dans les données ---------- */

famille(['souche+m:a', 'a+-:b', 'b+-:souche']);
assert.equal(js("ev.profondeur('souche')"), 2, 'la boucle ne tourne pas dans profondeur');
assert.equal(js("ev.savoir('souche')"), 3, 'la boucle ne tourne pas dans savoir');
pareil(js("ev.bas(ev.placeDe('d0.0')).map((n) => n.id)"), [], 'la boucle est coupée dans bas()');
assert.ok(js(`parcourirDescendance(ev, ev.racine, Math.PI + DEMI_DUO, Math.PI - DEMI_DUO, { o: 0, k: 100, a0: Math.PI - DEMI_DUO, a1: Math.PI + DEMI_DUO, r0: 0, r1: 1e4, max: 1e4, seuil: 1, egales: 0, vu: 1 }, () => {})`) === 2);

/* ---------- Aucun descendant ---------- */

famille(['p+m:souche']);
assert.equal(js("ev.profondeur('souche')"), 0);
assert.equal(js("ev.savoir('souche')"), 1);
pareil(js('ev.bas(ev.racine)'), []);
assert.equal(js('gensDescMontrees(null, 0)'), 0);
assert.equal(js(`parcourirDescendance(ev, ev.racine, Math.PI + DEMI_DUO, Math.PI - DEMI_DUO, { o: 0, k: 100, a0: Math.PI - DEMI_DUO, a1: Math.PI + DEMI_DUO, r0: 0, r1: 1e4, max: 1e4, seuil: 1, egales: 0, vu: 1 }, () => {})`), 0);

/* ---------- Limite de générations et couronnes ---------- */

assert.equal(js('gensDescMontrees(null, 4)'), 4, 'peu de générations : tout montrer');
assert.equal(js('gensDescMontrees(null, 11)'), 6, 'beaucoup de générations : limite lisible à l’ouverture');
assert.equal(js('gensDescMontrees(Infinity, 11)'), 11, 'en demandant tout : toutes');
assert.equal(js('gensDescMontrees(5, 11)'), 5, 'le choix commun s’applique');
assert.equal(js('gensDescMontrees(15, 4)'), 4, 'borné à ce qu’on connaît');
for (const n of [1, 2, 4, 6, 8, 12, 20]) {
  const b = js(`couronnesDescDe(${n}).bords`);
  assert.equal(b.length, n + 1);
  for (let i = 1; i < b.length; i++) assert.ok(b[i] > b[i - 1], `anneau ${i} sur ${n}`);
  if (n <= 6) assert.ok(b.at(-1) <= js('BORD_EVENTAIL') + 1e-6);
  else proche(b.at(-1), js('BORD_EVENTAIL'), `bord à ${n} générations`, 1e-6);
}
assert.ok(js('couronnesDescDe(1).bords.at(-1) < couronnesDescDe(4).bords.at(-1)'), 'hauteur adaptée à ce qui est connu');

/* ---------- Parcourir, toucher, fils et vitesse sur arbre massif (20 générations de cousins -> 2^21 places) ---------- */

famille(['souche+m0:a1 b1', ...Array.from({ length: 19 }, (_, i) => `a${i + 1}+b${i + 1}:a${i + 2} b${i + 2}`)]);
assert.equal(js("ev.profondeur('souche')"), 20);
assert.equal(js("ev.savoir('souche')"), 2 ** 21 - 1);
{
  const t0 = performance.now();
  const r = js(`(() => {
    const l = [], fils = [];
    const n = parcourirDescendance(ev, ev.racine, Math.PI + DEMI_DUO, Math.PI - DEMI_DUO, {
      o: 0, k: 60, a0: Math.PI - DEMI_DUO, a1: Math.PI + DEMI_DUO, r0: 0, r1: 900, max: 900, seuil: 2, egales: 0, vu: 1, n: 20,
      fil: (x, a, ri, re) => fils.push([x.g, a, ri, re]),
    }, (x, u, v, ri, re) => l.push([ev.chemin(x), u, v, ri, re]));
    return { n, l: l.slice(0, 40), fils };
  })()`);
  const dt = performance.now() - t0;
  assert.ok(dt < 200, `parcours massif trop lent : ${Math.round(dt)} ms`);
  assert.ok(r.n < 6000, `${r.n} places suivies`);
  assert.ok(r.fils.length > 0 && r.fils.length < 4000, `${r.fils.length} fils`);
  // Chaque case touchée en son milieu rend sa place exacte ; gauche = aîné (d0) > droite = benjamin (d1) en angle
  const g1 = js(`(() => {
    const l = [];
    parcourirDescendance(ev, ev.racine, Math.PI + DEMI_DUO, Math.PI - DEMI_DUO, {
      o: 0, k: 60, a0: Math.PI - DEMI_DUO, a1: Math.PI + DEMI_DUO, r0: 0, r1: 900, max: 900, seuil: 0.5, egales: 0, vu: 1, n: 4,
    }, (x, u, v, ri, re) => l.push([ev.chemin(x), u, v, ri, re]));
    return l;
  })()`);
  const d0 = g1.find((x) => x[0] === 'd0'), d1 = g1.find((x) => x[0] === 'd1');
  assert.ok(Math.sin((d0[1] + d0[2]) / 2) < 0, 'l’aîné est à gauche (sin < 0)');
  assert.ok(Math.sin((d1[1] + d1[2]) / 2) > 0, 'le benjamin est à droite (sin > 0)');
  for (const [c, u, v, ri, re] of g1) {
    const t = js(`(() => { const q = toucherDescendance(ev, ev.racine, Math.PI + DEMI_DUO, Math.PI - DEMI_DUO, { o: 0, k: 60, egales: 0, n: 4 }, ${(ri + re) / 2}, ${(u + v) / 2}); return q && ev.chemin(q.n); })()`);
    assert.equal(t, c, `toucher ${c}`);
  }
  assert.equal(js("placeAuFilDesc(ev, ev.placeDe('d0.0.0'), 18).g"), 18, 'fil conduit à la génération touchée');
  assert.equal(js("ev.placesDe('a20').length <= 400"), true);
}

/* ---------- Couleurs, rôles, adresse ---------- */

for (const sombre of [false, true]) {
  for (const niveau of [1, 2, 3, 4]) {
    const c0 = js(`teinteDescendance({ branche: 0, sous: 0, rang: 0, g: 2 }, 6, ${niveau}, ${sombre})`);
    const c1 = js(`teinteDescendance({ branche: 1, sous: 0, rang: 0, g: 2 }, 6, ${niveau}, ${sombre})`);
    assert.notDeepEqual(c0, c1, 'deux enfants ont des couleurs distinctes');
    assert.ok(c0.every((x) => x >= 0 && x <= 255));
  }
}
famille(['souche+m:f1', 'f1+-:pf1', 'pf1+-:apf1'], {}, { f1: 'M', pf1: 'F', apf1: 'M' });
assert.equal(js("nomPlaceDescendant('f1', 1)"), 'fils');
assert.equal(js("nomPlaceDescendant('pf1', 2)"), 'petite-fille');
assert.equal(js("nomPlaceDescendant('apf1', 3)"), 'arrière-petit-fils');
assert.equal(js("nomPlaceDescendant('apf1', 3, [3, 4])"), 'arrière-petit-fils, et aussi descendant à la 4e génération');
assert.equal(js("cheminDescValable('d0.2.1')"), 'd0.2.1');
assert.equal(js("cheminDescValable('pm')"), '');
assert.equal(js("cheminDescValable('../d0')"), '');

/* ---------- Points 1, 3 et 4 : prénom + nom obligatoires, anneaux 1 et 2 pleins, rien ne déborde ---------- */

{
  js(`
    var coupeMot = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
    var mesureEssai = (s, g) => s.length * (g === 't' ? 0.44 : g ? 0.56 : 0.51);
  `);
  function verifierDansCase(res, u, v, ri, re, ratio = 0.84, quoi = '') {
    if (!res.mode) return;
    const da = v - u, sinDemi = Math.sin(Math.min(Math.PI / 2, da / 2));
    const hTot = res.sommeH * res.f;
    if (res.couche) {
      const maxLen = Math.max(...res.lignes.map((l) => l.w * l.echelle * res.f));
      assert.ok(res.rStart >= ri - 0.1, `${quoi} : texte déborde vers le centre (${res.rStart.toFixed(1)} < ${ri.toFixed(1)})`);
      assert.ok(res.rStart + maxLen <= re + 0.1, `${quoi} : texte déborde vers l’extérieur`);
      const hMax = 2 * res.rStart * sinDemi;
      assert.ok(hTot <= hMax + 0.2, `${quoi} : hauteur radiale déborde (${hTot.toFixed(1)} > ${hMax.toFixed(1)})`);
    } else {
      assert.ok(res.rTop >= ri - 0.1, `${quoi} : arc déborde vers le centre (${res.rTop.toFixed(1)} < ${ri.toFixed(1)})`);
      assert.ok(res.rTop + hTot <= re + 0.1, `${quoi} : arc déborde vers l’extérieur`);
      let y = 0;
      for (const l of res.lignes) {
        const lh = l.echelle * 1.16 * res.f;
        const rInner = res.rTop + y + (lh - l.echelle * res.f) / 2;
        const w = l.w * l.echelle * res.f;
        assert.ok(w <= da * rInner + 0.2, `${quoi} : ligne déborde de l’angle (${w.toFixed(1)} > ${(da * rInner).toFixed(1)})`);
        y += lh;
      }
    }
    if (res.ecu > 0) {
      assert.ok(res.rEcu - res.ecu / 2 >= ri - 0.1 && res.rEcu + res.ecu / 2 <= re + 0.1, `${quoi} : blason déborde du rayon`);
      const rB = res.rEcu - res.ecu / 2;
      const lim = res.couche ? 2 * rB * sinDemi : da * rB;
      assert.ok(res.ecu * ratio <= lim + 0.2, `${quoi} : blason déborde de l’angle`);
    }
  }

  // Famille fictive dense (6 enfants, 29 petits-enfants, noms composés longs) :
  // anneaux 1 et 2 tous remplis avec prénom ET nom, avec et sans blasons, rien ne déborde.
  const uDense = ['souche+ep:e1 e2 e3 e4 e5 e6'];
  const tailles = [8, 4, 4, 4, 5, 4];
  tailles.forEach((nb, i) => {
    const ks = Array.from({ length: nb }, (_, j) => `p${i}_${j}`);
    uDense.push(`e${i + 1}+c${i}:${ks.join(' ')}`);
    for (let j = 0; j < nb; j++) {
      const m = (i === 0 && j < 4) ? 6 : (i === 4 && (j === 2 || j === 4)) ? 0 : 3;
      if (m) uDense.push(`p${i}_${j}+k${i}_${j}:${Array.from({ length: m }, (_, k) => `a${i}_${j}_${k}`).join(' ')}`);
    }
  });
  famille(uDense);
  js(`for (const p of P.values()) { p.nom = 'de Montfalcor de Bellerive'; p.prenom = p.id.startsWith('e') ? 'Amélie' : 'Théophile'; }`);
  const echelle = 1080 / 1160; // taille sur un écran 1440 px
  const bords = js('couronnesDescDe(4).bords');
  const cases = js(`(() => {
    const l = [];
    const b = couronnesDescDe(4).bords;
    parcourirDescendance(ev, ev.racine, Math.PI + DEMI_DUO, Math.PI - DEMI_DUO, {
      o: 0, k: ${echelle}, a0: Math.PI - DEMI_DUO, a1: Math.PI + DEMI_DUO, r0: 0, r1: 2000, max: 2000, seuil: 0.45, egales: 0, vu: 1, n: 4,
      rayon: (h) => b[Math.min(h, 4)],
    }, (x, u, v, ri, re) => l.push({ id: x.id, g: x.g, u, v, ri, re }));
    return l;
  })()`);
  for (const armes of [false, true]) {
    let vides1 = 0, vides2 = 0, ecrits = 0;
    for (const q of cases) {
      const res = js(`(() => {
        const p = P.get('${q.id}');
        const t = { sNom: p.nom, sPre: p.prenom, sAns: '1920–1995', noble: false, deuxNom: ['de Montfalcor', 'de Bellerive'] };
        return placerCaseDesc(t, ${q.u}, ${q.v}, ${q.ri}, ${q.re}, ${armes}, mesureEssai, { g: ${q.g} });
      })()`);
      if (res.mode > 0) {
        ecrits++;
        const texte = res.lignes.map((l) => l.bouts.map((b) => b[0]).join('')).join(' ');
        const preAttendu = q.id.startsWith('e') ? 'Amélie' : 'Théophile';
        assert.ok(texte.includes(preAttendu), `${q.id} (g${q.g}) doit montrer le prénom : « ${texte} »`);
        assert.ok(/Mont|Bell/.test(texte), `${q.id} (g${q.g}) doit montrer le nom (ou abrégé) : « ${texte} »`);
        verifierDansCase(res, q.u, q.v, q.ri, q.re, 0.84, `${q.id} g${q.g} armes=${armes}`);
      } else {
        assert.equal(res.ecu, 0, 'jamais de blason sans nom');
        if (q.g === 1) vides1++;
        if (q.g === 2) vides2++;
      }
    }
    assert.equal(vides1, 0, `anneau 1 sans case vide (armes=${armes})`);
    assert.equal(vides2, 0, `anneau 2 sans case vide (armes=${armes})`);
    assert.ok(ecrits > 35, `cases écrites : ${ecrits}`);
  }
  assert.ok(bords[1] - bords[0] >= 100, 'anneau 1 élargi quand peu de générations sont connues');
  assert.ok(js('couronnesDescDe(2).bords[1] - couronnesDescDe(2).bords[0]') >= 140, 'anneau 1 très large à 2 générations');
  assert.ok(js('rayonDescLibre(1, 4, 50) - DISQUE') > js('rayonDe(1) - DISQUE') * 1.6, 'Exploration élargit les anneaux du bas quand peu de générations sont connues');
}

// Ses descendants seuls : le centre en haut, des anneaux plus larges, et le même bord.
for (const n of [1, 2, 4, 6, 9, 14]) {
  const seul = js(`couronnesDescDe(${n}, undefined, true).bords`), deux = js(`couronnesDescDe(${n}).bords`); assert.equal(seul.length, n + 1);
  for (let i = 1; i < seul.length; i++) assert.ok(seul[i] > seul[i - 1], `seuls, anneau ${i} sur ${n}`); assert.ok(seul.at(-1) >= deux.at(-1) - 1e-6 && seul.at(-1) <= js('BORD_EVENTAIL') + 1e-6, `seuls, le bord à ${n} générations`);
}

// Adresse : combien de générations de descendants ; « descendants=1 » d'avant n'en dit rien (vues.js en fait « Les deux »).
{
  const ecrire = (v) => { ctx.v = { explore: false, gens: null, blasons: false, armes: false, descendants: true, gensBas: null, largeur: 'utile', couleurs: 'branches', ...v }; return js('(() => { const q = new URLSearchParams(); ecrireAncetres(q, v); return String(q); })()'); };
  assert.equal(ecrire({}), ''); assert.equal(ecrire({ gensBas: 4 }), 'descendants=4'); assert.equal(ecrire({ gensBas: Infinity }), 'descendants=toutes'); assert.equal(ecrire({ gensBas: 4, descendants: false }), '', 'pas montrés : rien à dire');
  assert.equal(ecrire({ explore: true, gensBas: 3, gens: 10 }), 'explorer=1&gens=10&descendants=3');
  for (const [q, n] of [['descendants=1', null], ['descendants=toutes', Infinity], ['descendants=4', 4], ['descendants=non', null]]) assert.equal(js(`lireAncetres(new URLSearchParams('${q}')).gensBas`), n, q);
}

/* ---------- Les couleurs hors de l'éventail : par enfant ---------- */

// Un seul enfant : les couleurs partent du premier plus bas qui en a plusieurs.
famille(['souche+x:seul', 'seul+y:a b', 'a+z:a1', 'b+w:b1', 'a1+b1:double']);
assert.equal(js('ev.tete.id'), 'seul', 'la tête des branches');
pareil(js(`(() => { const c = couleursDescendance('souche'), de = (id) => c.des.get(id).map(([k, v]) => [k.branche, v]);
  return [c.enfants, de('seul'), de('a1'), de('z'), de('double'), c.des.has('x'), c.des.has('souche')]; })()`),
[['a', 'b'], [[-1, 1]], [[0, 1]], [[0, 1]], [[0, 0.5], [1, 0.5]], false, false], 'une couleur par enfant ; le conjoint suit ; deux branches à parts égales');
pareil(js(`couleursDescendance('b1').enfants`), [], 'un seul enfant et rien dessous : une seule couleur');

/* ---------- Le titre à la place du nom ---------- */

js(`var monde = { opt: { titres: true } }, etat = { vue: 'arbre' }, VIES = { titres: { a: { rang: 'comte', titre: 'comte de Val-Essai', terre: 'Val-Essai' }, b: { rang: 'marquis', titre: 'marquis de Rocfort', terre: 'Rocfort' },
  a1: { rang: 'chevalier', titre: 'chevalier' }, b1: { rang: 'seigneur', titre: 'dame de Rocfort', terre: 'Rocfort' } } };`);
js(`var maj = (t) => t[0].toUpperCase() + t.slice(1);`);
js(lire('titres.js'));
js(`P.get('a').nom = 'de Val-Essai'; P.get('b').nom = 'de Beaulieu';`);
pareil(js(`[Titres.tete('a'), Titres.tete('b'), Titres.tete('a1'), Titres.tete('b1').court]`),
[{ long: 'Comte de Val-Essai', court: 'Cte de Val-Essai', nom: '' }, { long: 'Marquis de Rocfort', court: 'Mis de Rocfort', nom: 'de Beaulieu' }, null, 'Dame de Rocfort'], 'le nom n’est redit que si la terre ne le dit pas');

/* ---------- Compter : une personne à chacune de ses places ---------- */

// Deux enfants de la souche dont les petits-enfants s'épousent, et l'un d'eux qui épouse aussi un descendant d'une génération plus haute.
famille(['souche+x:a b', 'a+y:a1', 'b+w:b1', 'a1+b1:c1 c2', 'b+c1:d1', 'c2+-:e1']);
{
  const naif = (garde = () => true) => { let places = 0; const vus = new Set(); const voir = (n) => { for (const y of js('ev').bas(n)) { if (garde(y.id)) { places++; vus.add(y.id); } voir(y); } }; voir(js('ev').racine); return { places, personnes: vus.size }; };
  js(`var suite = (x) => ev.enfantsOrdonnes(x).map((e) => e.id), rangs = placesParGeneration('souche', suite, ev.profondeur('souche'))`);
  assert.ok(naif().places > naif().personnes, 'quelqu’un descend de deux enfants');
  pareil(js('compterPlaces(rangs)'), naif(), 'toutes les places'); ctx.garde = (x) => x !== 'c1'; pareil(js('compterPlaces(rangs, garde)'), naif(ctx.garde), 'ce qu’un filtre garde');
  assert.equal(js(`compteurDeBranche(suite)('a') + compteurDeBranche(suite)('b')`), naif().places, 'les branches font le total');
  assert.equal(js('compterPlaces(rangs).places'), js(`ev.savoir('souche') - 1`));
}

console.log('Descendance : ordre, angles, mariages entre cousins, boucles, limites, vitesse et adresse tiennent');
