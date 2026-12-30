// L'arbre complet : une seule carte, la personne au centre, ses ancêtres au-dessus,
// toutes les branches collatérales à leur génération. Trois parties : couleurs, disposition, dessin.

const conjointDe = (u, id) => (u.pere === id ? u.mere : u.pere);
const enfantsDe = (id) => P.get(id)?.unions.flatMap((u) => u.enfants) || [];
const yDe = (p) => p.ne ?? p.yPos ?? 1950;

/* ---------- Branches et couleurs ---------- */

// Le chemin d'une personne dit par qui elle nous est liée : « mp » = par le père de la mère.
function directsDe(moi) {
  const direct = new Map([[moi, '']]);
  for (const [x, c] of direct) { const f = P.get(x).famille; if (f) for (const [q, l] of [[f.pere, 'p'], [f.mere, 'm']]) if (q && !direct.has(q)) direct.set(q, c + l); }
  return direct;
}
// Sur un éventail, la place compte et non la personne : un ancêtre atteint par plusieurs chemins les tient toutes, et ses parents avec lui.
function placesAncetres(moi, generations) {
  const places = new Map([['', moi]]);
  for (const [c, x] of places) { const f = c.length < generations && P.get(x).famille; if (f) for (const [q, l] of [[f.pere, 'p'], [f.mere, 'm']]) if (q) places.set(c + l, q); }
  places.delete('');
  return places; // chemin -> ancêtre
}
function calculerChemins(moi) {
  const direct = directsDe(moi), chemins = new Map(), communs = ancetresCommuns(direct);
  for (const id of P.keys()) {
    if (direct.has(id)) { chemins.set(id, { c: direct.get(id), role: id === moi ? 'moi' : 'direct' }); continue; }
    const xs = [...(communs.get(id)?.ids || [])].map((x) => direct.get(x)); if (!xs.length) continue;
    let c = xs[0];
    for (const x of xs) while (!x.startsWith(c)) c = c.slice(0, -1);
    chemins.set(id, { c, role: 'sang' });
  }
  for (let avant = -1; avant !== chemins.size && (avant = chemins.size);) for (const p of P.values()) { // de proche en proche, jusqu'au dernier parent par alliance
    if (chemins.has(p.id)) continue;
    const v = [...p.unions.map((u) => conjointDe(u, p.id)), ...p.unions.flatMap((u) => u.enfants), ...p.parents, ...(p.famille?.enfants || [])].find((x) => x && chemins.has(x));
    if (v) chemins.set(p.id, { c: chemins.get(v).c, role: 'allie' });
  }
  for (const id of P.keys()) if (!chemins.has(id)) chemins.set(id, { c: null, role: 'allie' });
  meler(chemins);
  return calculerChemins.dernier = { moi, chemins, direct };
}

// Quand le père et la mère nous sont tous deux liés par le sang, l'enfant tient des deux : « mele » garde ses chemins et leur part, le père d'abord.
// Un ancêtre direct garde la couleur de sa place, et les enfants de deux ancêtres directs celle du couple.
function meler(chemins) {
  const vus = new Map(), voir = (id) => {
    if (vus.has(id)) return vus.get(id); vus.set(id, null); const k = chemins.get(id); if (k.role === 'allie') return null; const seul = [[k.c, 1]]; if (k.role !== 'sang') { vus.set(id, seul); return seul; }
    const f = P.get(id).famille, ps = [f?.pere, f?.mere].filter((q) => q && chemins.get(q).role !== 'allie'); let r = seul;
    if (ps.some((q) => chemins.get(q).role === 'sang')) {
      const m = new Map(), l = ps.map(voir).filter(Boolean); for (const q of l) for (const [c, v] of q) m.set(c, (m.get(c) || 0) + v / l.length);
      const gros = [...m].filter(([, v]) => v >= 0.2), t = d3.sum(gros, ([, v]) => v); if (gros.length > 1) { r = gros.map(([c, v]) => [c, v / t]); k.mele = r; }
    }
    vus.set(id, r); return r;
  };
  for (const id of chemins.keys()) voir(id);
}
// Les couleurs de quelqu'un à ce niveau : deux ou plus s'il tient de plusieurs branches, sinon rien.
function melange(k, niveau) { // « des » : la descendance montrée ; ses branches sont des enfants, pas des chemins d'ancêtres
  const l = k?.des || k?.mele; if (!l || l.length < 2) return null; const m = new Map();
  for (const [c, v] of l) { const s = c.slice ? c.slice(0, niveau) : c, x = c.slice ? s : `${c.branche}.${niveau > 1 ? c.sous % 15 : ''}.${niveau > 2 && c.h > 2 ? c.rang % 2 : ''}`; m.set(x, [s, (m.get(x)?.[1] || 0) + v]); }
  return m.size > 1 ? [...m.values()] : null;
}
// Sa teinte en une seule couleur : la moyenne des siennes, là où deux ne tiennent pas (un fil, un point sur la carte).
function teinteDe(k, niveau, sombre) { const m = melange(k, niveau); if (!m) return teinte(k?.des ? k.des[0][0] : k?.c, niveau, sombre); const l = m.map(([c, v]) => [teinte(c, niveau, sombre), v]); return [0, 1, 2].map((i) => Math.round(d3.sum(l, ([t, v]) => t[i] * v))); }

// Pour chacun, l'ancêtre commun le plus proche (ou les deux, ou plus) : on le demande à ses parents, une seule fois par personne.
const communsGardes = new WeakMap();
function ancetresCommuns(direct) {
  const vu = communsGardes.get(direct); if (vu?.P === P) return vu.r;
  const r = new Map(), rien = { t: Infinity, ids: new Set() };
  const voir = (id) => {
    if (r.has(id)) return r.get(id); r.set(id, rien); let t = direct.has(id) ? direct.get(id).length : Infinity, ids = new Set(direct.has(id) ? [id] : []);
    for (const q of P.get(id).parents) { const v = voir(q); if (v.t + 1 < t) { t = v.t + 1; ids = new Set(v.ids); } else if (v.t + 1 === t && t < Infinity) for (const x of v.ids) ids.add(x); }
    const v = { t, ids }; r.set(id, v); return v;
  };
  for (const id of P.keys()) voir(id);
  communsGardes.set(direct, { P, r }); return r;
}

// Une palette par génération. Côté père dans les verts, bleus et violets, côté mère dans les roses, rouges et jaunes.
// À seize, chaque couple oppose une teinte foncée et une teinte claire, pour que deux voisins ne se confondent jamais.
const PALETTES = [null,
  { p: '#2f6fde', m: '#e2552c' },
  { pp: '#0d9a86', pm: '#5a57d6', mp: '#d5324b', mm: '#cc8a00' },
  { ppp: '#2a9d4a', ppm: '#0fa3c2', pmp: '#2a5fd8', pmm: '#9a4bd8', mpp: '#d8388f', mpm: '#c9271f', mmp: '#f0801c', mmm: '#a58e00' },
  { pppp: '#176b35', pppm: '#86c440', ppmp: '#0a6f7a', ppmm: '#46cddc', pmpp: '#1d3b9c', pmpm: '#63a0f6', pmmp: '#6322a8', pmmm: '#c493f4', mppp: '#97145f', mppm: '#f582bd', mpmp: '#951515', mpmm: '#f56d5c', mmpp: '#8f430e', mmpm: '#fba33f', mmmp: '#655b00', mmmm: '#dcc31c' }];
const COULEURS_PERSO = {}; // chemin -> teinte choisie à la main
const rvb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hexa = (c) => `#${c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`;
// Sur fond sombre, les teintes foncées s'éclaircissent.
const eclaircir = (c) => { const clarte = (0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]) / 255; return clarte < 0.5 ? c.map((x) => Math.round(x + (255 - x) * (0.5 - clarte) * 0.95)) : c; };
// Au-delà de seize, et sous une teinte choisie à la main, les nuances viennent de couleurs.js : une branche garde la couleur donnée à celle d'où elle vient.
function teinte(chemin, niveau, sombre) {
  if (chemin?.branche != null) return teinteDescendance(chemin, chemin.nb, niveau, sombre); // un descendant : la couleur de son enfant, comme dans l'éventail
  if (chemin == null) return sombre ? [130, 136, 146] : [140, 146, 156];
  const s = chemin.slice(0, niveau), perso = COULEURS_PERSO[s];
  if (perso) return rvb(perso);
  if (!s) return sombre ? [243, 244, 245] : [16, 18, 20];
  const c = PALETTES[s.length] && !Object.keys(COULEURS_PERSO).length ? rvb(PALETTES[s.length][s]) : nuance(s);
  return sombre ? eclaircir(c) : c;
}
const rgba = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

// Tous ceux qui nous sont liés par une personne : ses ancêtres, leurs descendants, et les conjoints.
function gensDeBranche(id) {
  const s = new Set(ancetres(id).keys()); for (const x of s) for (const e of enfantsDe(x)) s.add(e);
  return avecConjoints(s);
}
function avecConjoints(s) {
  const r = new Set(s);
  for (const x of s) for (const u of P.get(x).unions) { const c = conjointDe(u, x); if (c) r.add(c); }
  return r;
}
function gensDescendants(id) {
  const s = new Set([id]), pile = [id];
  while (pile.length) for (const e of enfantsDe(pile.pop())) if (!s.has(e)) { s.add(e); pile.push(e); }
  return avecConjoints(s);
}

/* ---------- Jusqu'où remonter ---------- */

// L'année du réglage « Remonter jusqu'à ». Zéro : tout. Une personne sans date a une époque estimée d'après ses proches.
const PALIERS = [1800, 1700, 1500, 1300, 0];
// L'arbre s'ouvre au palier le plus ancien qui tient dans ce nombre. Jusque-là il se range en quelques secondes, et les générations anciennes ajoutent de la hauteur, dont l'écran
// a de reste, bien plus que de la largeur. Le premier palier garde tous les proches et sert quand la famille grandit encore.
const LISIBLE = 2000;
const voisinsDe = (id) => { const p = P.get(id); return [...p.parents, ...p.unions.flatMap((u) => [conjointDe(u, id), ...u.enfants]), ...(p.famille?.enfants || [])].filter((x) => x && x !== id); };
let cheminsVus = {}; // du centre à quelqu'un de son sang : chaque palier redemande les mêmes
const cheminDuSang = (centre, id) => { if (cheminsVus.centre !== centre || cheminsVus.P !== P) cheminsVus = { centre, P, m: new Map() }; let c = cheminsVus.m.get(id); if (c === undefined) cheminsVus.m.set(id, c = lienDeSang(centre, id)?.chemin || null); return c; };
// Ceux qu'on dessine : tous ceux nés depuis cette année et leurs conjoints, le chemin entier entre le centre et chacun d'eux, et ceux de « plus ».
// Le reste est caché, jamais perdu : une marque le dit sur l'arbre. « parmi » borne à une branche. Tout reste d'un seul tenant.
function gensDepuis(centre, annee, plus = [], parmi = null, garderIsoles = false) {
  const tous = parmi || new Set(P.keys()), S = new Set([centre, ...[...plus].filter((x) => tous.has(x))]); if (!annee) return new Set(tous);
  for (const id of tous) if (yDe(P.get(id)) >= annee) S.add(id);
  const ancien = (id) => yDe(P.get(id)) < annee, ajouter = (x) => { if (tous.has(x)) S.add(x); }, { direct } = calculerChemins.dernier?.moi === centre ? calculerChemins.dernier : calculerChemins(centre);
  if (ancien(centre)) for (const [x, c] of direct) if (c.length < 4) ajouter(x); // vu depuis un ancêtre : ses propres parents, quand même
  const communs = ancetresCommuns(direct), avant = entourage(centre), relies = new Set([centre]);
  const relier = () => { for (const id of S) { // ceux qu'on ajoute en chemin passent à leur tour : le chemin de chacun est entier
    if (relies.has(id)) continue; relies.add(id); const { t, ids } = communs.get(id); if (t < Infinity) { if ([...ids].some(ancien)) cheminDuSang(centre, id)?.forEach(ajouter); continue; }
    const c = []; for (let x = avant.get(id); x; x = avant.get(x)) if (!S.has(x)) c.push(x); if (c.length) (cheminDuSang(centre, id) || c).forEach(ajouter);
  } };
  for (let n = 0; n !== S.size;) { n = S.size; relier(); for (const id of [...S]) for (const u of P.get(id).unions) ajouter(conjointDe(u, id)); }
  const vus = new Set(), etendre = (id) => { const pile = [id]; vus.add(id); while (pile.length) for (const v of voisinsDe(pile.pop())) if (S.has(v) && !vus.has(v)) { vus.add(v); pile.push(v); } };
  etendre(centre);
  while (vus.size < S.size) { // un groupe à part : on ajoute le plus court chemin qui le rattache
    const venu = new Map([...vus].map((x) => [x, null])), file = [...vus]; let but = null;
    for (const x of file) { for (const v of voisinsDe(x)) if (tous.has(v) && !venu.has(v)) { venu.set(v, x); if (S.has(v)) { but = v; break; } file.push(v); } if (but) break; }
    if (!but) { if (!garderIsoles) for (const x of S) if (!vus.has(x)) S.delete(x); break; }
    const pas = []; for (let x = venu.get(but); x && !vus.has(x); x = venu.get(x)) pas.push(x);
    for (const x of pas) { S.add(x); for (const u of P.get(x).unions) if (u.enfants.some((e) => S.has(e))) ajouter(conjointDe(u, x)); }
    etendre(but); for (const x of pas) etendre(x);
  }
  return S;
}
const palierParDefaut = (centre) => PALIERS.findLast((an) => gensDepuis(centre, an).size <= LISIBLE) ?? PALIERS[0]; // le plus ancien qui reste lisible
// Là où un fil s'arrête alors qu'on en sait plus, une marque le dit. Au-dessus d'une fiche : ses ancêtres cachés, ou des parents dessinés ailleurs.
// En dessous : des enfants cachés, ou dessinés ailleurs. « tous » : ceux que l'arbre montrerait sans le réglage.
function marquesDe(d, tous) {
  const r = [], cache = (x) => tous.has(x) && !d.pos.has(x), faits = new Set(), qui = (id) => (P.get(id).prenom || P.get(id).nom || '?').split(' ')[0], nb = (n, un, des = `${un}s`) => `+ ${n.toLocaleString('fr-FR')} ${n > 1 ? des : un}`;
  const caches = (ids) => { const s = new Set(ids.flatMap((x) => P.get(x).parents).filter(cache)); for (const x of s) for (const q of P.get(x).parents) if (cache(q)) s.add(q); return s; };
  const dessus = (g) => ({ x: g.c.direct ? g.x + g.w / 2 : g.c.x, y: g.c.direct ? g.y : g.c.y, sens: 1 }), aCote = LARGE / 2 - 16, relie = new Set(d.liens.flatMap((l) => l.es.map((e) => e.id)));
  const cote = (g) => (!g.c.direct && g.c.gens.some((q) => q !== g && relie.has(q.id)) ? aCote : 0); // un fil arrive déjà au milieu de la fiche
  const dessous = (g) => ({ x: g.c.direct ? g.x + g.w / 2 : g.c.x + aCote, y: g.c.y + g.c.h, sens: -1 });
  for (const { u, id, vers, g, o } of d.renvois) {
    const but = vers[0] ?? o?.id; if (!but) continue; const p = dessus(g);
    r.push({ ...p, x: p.x + cote(g), type: 'ailleurs', t: vers.length > 1 ? `Parents : ${qui(vers[0])} et ${qui(vers[1])}` : vers.length ? `${{ M: 'Père', F: 'Mère' }[P.get(but).sexe] || 'Parent'} : ${qui(but)}` : `Fratrie : ${qui(but)}`, ids: [id], but, g });
    if (vers.length) { const m = r.find((q) => q.u === u); if (m) { m.ids.push(id); m.t = `${m.ids.length} enfants : ${m.ids.slice(0, 2).map(qui).join(', ')}${m.ids.length > 2 ? '…' : ''}`; } else r.push({ ...dessous(o), type: 'ailleurs', t: `Enfant : ${qui(id)}`, ids: [id], but: id, u, g: o }); }
  }
  if (d.mode !== 'descendants') {
    for (const l of d.liens) if (!l.ps.length) { const ids = l.es.map((e) => e.id), s = caches(ids); if (!s.size) continue; ids.forEach((x) => faits.add(x)); r.push({ type: 'haut', x: (l.x0 + l.x1) / 2, y: l.by, sens: 1, ids, n: s.size, t: nb(s.size, 'ancêtre') }); } // une fratrie : une seule marque
    for (const c of d.cartes) for (const gens of c.direct ? c.gens.map((g) => [g]) : [c.gens]) {
      const gs = gens.filter((g) => !faits.has(g.id) && P.get(g.id).parents.some(cache)); if (!gs.length) continue;
      const ids = gs.map((g) => g.id), n = caches(ids).size, p = dessus(gs[0]); r.push({ ...p, x: p.x + cote(gs[0]), type: 'haut', ids, n, t: nb(n, 'ancêtre') });
    }
  }
  for (const u of F) { const ps = [u.pere, u.mere].filter((x) => d.pos.has(x)), es = u.enfants.filter(cache); if (ps.length && es.length) r.push({ ...dessous(d.pos.get(ps[0])), type: 'bas', ids: es, n: es.length, t: nb(es.length, 'enfant') }); }
  const poses = []; for (const m of r) { m.l = m.t.length * 5.9 + (m.type === 'ailleurs' ? 34 : 20); m.d = 22; while (poses.some((q) => Math.abs(q.x - m.x) < (q.l + m.l) / 2 + 4 && Math.abs(q.y - q.sens * q.d - m.y + m.sens * m.d) < 21)) m.d += 21; poses.push(m); } // jamais l'une sur l'autre
  for (const c of d.cartes) for (const q of c.doubles) r.push({ type: 'ailleurs', double: q, x: q.x + q.w / 2, y: q.y + q.h / 2, sens: -1, t: `${P.get(q.id).sexe === 'F' ? 'Épouse' : 'Mari'} : ${nomComplet(q.id)}`, ids: [q.de], but: q.id, g: d.pos.get(q.de) });
  return r;
}

/* ---------- Disposition ---------- */

const ISOLE = 1200; // plus loin que cela de ses parents, quelqu'un sans enfant est à rapprocher
const LOINTAIN = 1400; // au-delà, un fil qui fait double emploi devient une marque
const LARGE = 168, HAUT = 38, HAUT_DIRECT = 46, ENTRE = 8, PILE = 8;
// Trois distances : entre frères et sœurs, entre cousins d'une même branche, entre deux familles.
const ECART = 16, COUSINS = 28, SECTION = 56;
// L'écart choisi dans « Apparence » : entre cousins, entre deux familles d'une même branche, entre deux branches (0 : la couleur ne compte pas), et l'air permis entre deux générations.
const ECARTS = { serre: [20, 32, 0, 46], normal: [COUSINS, SECTION, 0, 46], large: [48, 120, 360, 80], tres: [72, 200, 800, 120] };

// Rang de chaque ancêtre direct : le plus long chemin, pour qu'un parent soit toujours au-dessus de son enfant.
function rangsDirects(centre, S, r0 = 0) {
  const g = new Map([[centre, r0]]), file = [centre], dedans = new Set(file);
  for (const id of file) { // on ne revoit que ceux dont le rang vient de monter ; une boucle dans les données s'arrête
    dedans.delete(id); let rp = g.get(id) + 1; const ps = P.get(id).parents; for (const x of ps) if (S.has(x)) rp = Math.max(rp, g.get(x) ?? r0); if (rp > r0 + 400) continue;
    for (const x of ps) if (S.has(x) && g.get(x) !== rp) { g.set(x, rp); for (const y of [x, ...enfantsDe(x)]) if (g.has(y) && !dedans.has(y)) { dedans.add(y); file.push(y); } } // l'autre parent de chaque enfant monte avec lui
  }
  return g;
}

// De la mémoire qu'on garde d'un essai à l'autre : la recherche en fait plus d'un millier, et chacun a besoin des mêmes grandes listes de nombres.
const MEMOIRE = {};
function tampon(nom, Sorte, n, v = 0) { let t = MEMOIRE[nom]; if (!t || t.length < n || t.length > 6 * n + 9999) t = MEMOIRE[nom] = new Sorte(Math.ceil(n * 1.3) + 16); if (v != null) t.fill(v, 0, n); return t; }

// Place des blocs dans l'ordre donné : la somme des distances entre parents et enfants est la plus petite possible.
// Les blocs tiennent par un arbre de contacts et de fils droits. On en défait un, on glisse le groupe tant qu'il y gagne, et on recommence (simplexe).
// Les fils de chaque bloc se suivent (debut, voisins) ; ceux de l'arbre sont chaînés dans l'ordre où ils sont entrés (tete, apres, avant : un maillon par bout de fil).
// « tirages » : { n, i, j, e, p, garde } en listes de nombres, « garde » dit lesquels comptent. « depuis » : une place de départ par bloc.
function ranger(suite, ecart, tirages, depuis = null, plus = [], ailleurs = null, tours = Infinity) {
  const n = suite.length, x = new Float64Array(n + 1), nul = 1e-7, dernier = new Map(), bi = [], bj = [], be = [], murs = [...plus].sort((a, b) => a.j - b.j); let m = 0;
  for (let j = 0; j < n; j++) {
    const premier = bi.length, pousser = (o, large, v) => { const e = Math.ceil(o.v.d + large - v.g); let k = premier; while (k < bi.length && bi[k] !== o.j) k++; if (k === bi.length) { bi.push(o.j); bj.push(j); be.push(e); } else if (!(be[k] >= e)) be[k] = e; }; // une seule butée par paire
    for (const v of suite[j].bords) {
      if (ailleurs) for (const q of [v.r - 1, v.r + 1]) { const o = dernier.get(q), large = o && o.j !== j && ailleurs(o.v, v); if (large) pousser(o, large, v); }
      const o = dernier.get(v.r); dernier.set(v.r, { j, v }); if (o) pousser(o, ecart(o.v, v), v);
    }
    for (; m < murs.length && murs[m].j === j; m++) { bi.push(murs[m].i); bj.push(j); be.push(murs[m].e); } // les murs ajoutés prennent leur rang parmi les butées
  }
  // Une butée (poids nul) impose x[j] - x[i] >= e ; un fil voudrait x[j] - x[i] = e. Un dernier fil, très léger, ramène chaque bloc au centre.
  const M = bi.length; if (depuis) for (let i = 0; i < n; i++) x[i] = depuis[i];
  for (let tour = 0, bouge = true; bouge; tour++) { if (tour > n) return null; bouge = false; for (let k = 0; k < M; k++) if (x[bj[k]] < x[bi[k]] + be[k]) { x[bj[k]] = x[bi[k]] + be[k]; bouge = plus.length > 0; } } // sans mur ajouté, un seul passage suffit
  if (!depuis) { const m = Math.round((x[n - 1] || 0) / 2); for (let i = 0; i < n; i++) x[i] -= m; }
  const max = M + tirages.n + n, I = tampon('I', Int32Array, max, null), J = tampon('J', Int32Array, max, null), W = tampon('W', Float64Array, max, null), E = tampon('E', Float64Array, max, null); let N = 0;
  const ajouter = (i, j, e, w) => { I[N] = i; J[N] = j; W[N] = w; E[N] = e - ((N * 0.618034) % 1) * 0.05; N++; }; // jamais deux distances égales : sinon on tourne en rond
  for (let k = 0; k < M; k++) ajouter(bi[k], bj[k], be[k], 0);
  for (let q = 0; q < tirages.n; q++) if (tirages.garde[q]) ajouter(tirages.i[q], tirages.j[q], tirages.e[q], tirages.p[q]);
  for (let j = 0; j < n; j++) ajouter(n, j, -suite[j].x, 0.1);
  const dans = tampon('dans', Uint8Array, n + 1), debut = tampon('debut', Int32Array, n + 2), voisins = tampon('voisins', Int32Array, 2 * N, null);
  for (let f = 0; f < N; f++) { debut[I[f] + 1]++; debut[J[f] + 1]++; } for (let a = 0; a <= n; a++) debut[a + 1] += debut[a];
  { const ou = tampon('ou', Int32Array, n + 1, null); for (let a = 0; a <= n; a++) ou[a] = debut[a]; for (let f = 0; f < N; f++) { voisins[ou[I[f]]++] = f; voisins[ou[J[f]]++] = f; } }
  const tete = tampon('tete', Int32Array, n + 1, -1), queue = tampon('queue', Int32Array, n + 1, -1), apres = tampon('apres', Int32Array, 2 * N, null), avant = tampon('avant', Int32Array, 2 * N, null); // le maillon 2f est au bout I du fil f, 2f + 1 au bout J
  const lier = (a, m) => { avant[m] = queue[a]; apres[m] = -1; if (queue[a] < 0) tete[a] = m; else apres[queue[a]] = m; queue[a] = m; }, delier = (a, m) => { const p = avant[m], q = apres[m]; if (p < 0) tete[a] = q; else apres[p] = q; if (q < 0) queue[a] = p; else avant[q] = p; };
  const tenir = (f) => { lier(I[f], 2 * f); lier(J[f], 2 * f + 1); };
  // Premier arbre : on attache un bloc après l'autre, en glissant tout le reste (de g) jusqu'au contact ou au fil droit le plus proche. Deux tas gardent les plus proches de chaque côté.
  const droite = tampon('droite', Float64Array, n + 1, Infinity), gauche = tampon('gauche', Float64Array, n + 1, Infinity), parD = tampon('parD', Int32Array, n), parG = tampon('parG', Int32Array, n), D = tas(droite, dans), G = tas(gauche, dans); // à gauche, les distances sont comptées à l'envers
  for (let m = n, a = n, g = 0; ; m--) {
    dans[a] = 1; if (!m) break; const xa = x[a];
    for (let q = debut[a]; q < debut[a + 1]; q++) { const f = voisins[q], versJ = I[f] === a, b = versJ ? J[f] : I[f]; if (dans[b]) continue; const s = xa - x[b] + (versJ ? E[f] : -E[f]); if (s >= g) { if (s < droite[b]) { droite[b] = s; parD[b] = f; D.poser(b); } } else if (-s < gauche[b]) { gauche[b] = -s; parG[b] = f; G.poser(b); } }
    const i = D.premier(), j = G.premier(), ed = i < 0 ? Infinity : droite[i] - g, eg = j < 0 ? Infinity : g + gauche[j];
    if (ed < eg || (ed === eg && i <= j)) { a = i; g = droite[i]; tenir(parD[i]); } else { a = j; g = -gauche[j]; tenir(parG[j]); }
    x[a] += g;
  }
  // Puis, tant qu'on y gagne, on détache une partie de l'arbre et on la pousse jusqu'au fil où elle cesse d'y gagner. On ne remet à jour que ce qui bouge.
  // pente[a] : ce que coûte de pousser vers la droite a et tout ce qui y tient ; gain[a] : le mieux qu'on y gagne, à droite ou à gauche.
  const pere = tampon('pere', Int32Array, n + 1, -1), par = tampon('par', Int32Array, n + 1), pente = tampon('pente', Float64Array, n + 1), gain = tampon('gain', Float64Array, n + 1), sous = tampon('sous', Int32Array, n + 1), garde = tampon('garde', Uint8Array, N), sens = tampon('sens', Int8Array, N), bouts = tampon('bouts', Int32Array, N, null), boutV = tampon('boutV', Float64Array, N, null), boutW = tampon('boutW', Float64Array, N, null); // garde : entré sans rien déplacer, il reste jusqu'au prochain mouvement
  const peser = (a) => { const f = par[a], g = pente[a], w = W[f]; gain[a] = w ? w - Math.abs(g) : J[f] === a ? g : -g; };
  const monter = (a, v) => { for (; a !== n; a = pere[a]) { pente[a] += v; peser(a); } };
  const signe = (f) => { if (!W[f]) return 0; const v = x[J[f]] - x[I[f]] - E[f]; return Math.abs(v) <= nul ? 0 : v > 0 ? 1 : -1; };
  { let z = 1; pere[n] = n; sous[0] = n; for (let k = 0; k < z; k++) { const a = sous[k]; for (let m = tete[a]; m >= 0; m = apres[m]) { const f = m >> 1, b = m & 1 ? I[f] : J[f]; if (pere[b] < 0) { pere[b] = a; par[b] = f; sous[z++] = b; } } }
    for (let f = M; f < N; f++) { const v = (sens[f] = signe(f)) * W[f]; pente[J[f]] += v; pente[I[f]] -= v; }
    for (let k = n; k > 0; k--) pente[pere[sous[k]]] += pente[sous[k]]; for (let a = 0; a < n; a++) peser(a); }
  for (let tour = 0; tour < 20 * n && tour < tours; tour++) {
    let qui = -1, cout = -1e-6;
    for (let a = 0; a < n; a++) if (gain[a] < cout && !garde[par[a]]) { cout = gain[a]; qui = a; }
    if (qui < 0) break;
    const sort = par[qui], T = pente[qui], vers = W[sort] ? (T > 0 ? -1 : 1) : J[sort] === qui ? 1 : -1;
    dans.fill(0, 0, n + 1); dans[qui] = 1; sous[0] = qui; let z = 1; for (let k = 0; k < z; k++) { const a = sous[k], p = pere[a]; for (let m = tete[a]; m >= 0; m = apres[m]) { const f = m >> 1, b = m & 1 ? I[f] : J[f]; if (b !== p) { dans[b] = 1; sous[z++] = b; } } }
    const petit = 2 * z < n, cote = petit ? 1 : 0; let m = 0, k = -1, pas = 0;
    for (let i = 0, fin = petit ? z : n + 1; i < fin; i++) { // les fils entre cette partie et le reste, relus du plus petit côté
      const a = petit ? sous[i] : i; if (!petit && dans[a]) continue;
      for (let q = debut[a]; q < debut[a + 1]; q++) {
        const f = voisins[q], i1 = I[f], j1 = J[f], b = i1 === a ? j1 : i1; if (dans[b] === cote || f === sort) continue;
        const v = x[j1] - x[i1] - E[f], s = dans[j1] ? vers : -vers, w = W[f]; // s : ce fil s'allonge ou se raccourcit
        if (!w) { if (s > 0) continue; boutV[m] = v; boutW[m] = Infinity; } else if (Math.abs(v) <= nul) { boutV[m] = 0; boutW[m] = w; } else if (v * s < 0) { boutV[m] = Math.abs(v); boutW[m] = 2 * w; } else continue;
        bouts[m++] = f;
      }
    }
    if (!m) break;
    for (let c = 0; c < m; c++) { k = -1; for (let i = 0; i < m; i++) if (boutW[i] && (k < 0 || boutV[i] < boutV[k])) k = i; pas = boutV[k]; cout += boutW[k]; if (cout >= -1e-9) break; boutW[k] = 0; } // du plus proche au plus lointain, jusqu'à celui qui l'arrête
    const entre = bouts[k], q = dans[I[entre]] ? I[entre] : J[entre], o = I[entre] === q ? J[entre] : I[entre];
    if (pas > nul) { garde.fill(0, 0, N); for (let i = 0; i < z; i++) x[sous[i]] += vers * pas; } else garde[entre] = 1;
    delier(I[sort], 2 * sort); delier(J[sort], 2 * sort + 1); tenir(entre);
    monter(pere[qui], -T); // la partie détachée se retourne, et pend désormais au fil qui entre
    for (let a = q, p = o, f = entre, g = 0; ;) { const p2 = pere[a], f2 = par[a], g2 = pente[a]; pere[a] = p; par[a] = f; pente[a] = T - g; peser(a); if (a === qui) break; p = a; a = p2; f = f2; g = g2; }
    monter(o, T);
    if (pas > nul) { const revoir = (f) => { const v = signe(f), e = (v - sens[f]) * W[f]; if (e) { sens[f] = v; monter(J[f], e); monter(I[f], -e); } }; revoir(sort); for (let i = 0; i < m; i++) if (boutV[i] <= pas + nul) revoir(bouts[i]); }
  }
  return x;
}
// Un tas : toujours le numéro de plus petite valeur, le plus petit à égalité. Une valeur ne peut que baisser ; ceux qui sont « dans » n'y comptent plus.
function tas(valeur, dans) {
  const l = [], v = []; const avant = (i, j) => v[i] < v[j] || (v[i] === v[j] && l[i] < l[j]), echanger = (i, j) => { const a = l[i], b = v[i]; l[i] = l[j]; v[i] = v[j]; l[j] = a; v[j] = b; };
  return {
    poser(a) { let i = l.length; l.push(a); v.push(valeur[a]); while (i) { const p = (i - 1) >> 1; if (!avant(i, p)) break; echanger(i, p); i = p; } },
    premier() { while (l.length && (dans[l[0]] || v[0] !== valeur[l[0]])) { const a = l.pop(), b = v.pop(); if (!l.length) break; l[0] = a; v[0] = b; for (let i = 0; ;) { let m = i; const g = 2 * i + 1; if (g < l.length && avant(g, m)) m = g; if (g + 1 < l.length && avant(g + 1, m)) m = g + 1; if (m === i) break; echanger(i, m); i = m; } } return l.length ? l[0] : -1; },
  };
}

// L'ordre des familles de gauche à droite se choisit couple par couple : on garde ce qui croise le moins de fils,
// puis ce qui laisse chacun le plus près de ses parents, puis le plus étroit. On part du meilleur de quelques ordres simples.
// La recherche rend la main après chaque essai avec le meilleur arbre trouvé : l'application peut le montrer et continuer plus tard.
const note = (d) => d.note; // comptée une seule fois, avec la disposition
let effort = (n) => Math.round(Math.max(80, Math.min(420, 3.5e5 / n))); // moins d'essais quand chacun coûte plus cher
// Les couples à revoir : ceux dont un fil en croise un autre, ou s'étire.
function aRevoir(d) {
  const u = d.coince;
  const gene = (cle) => d3.sum(cle.replace(/^[~^]/, '').split('+'), (id) => { const p = P.get(id); return d3.sum([p.famille, ...p.unions], (x) => u.get(x?.id) || 0); });
  return [...d.couples].reverse().map((c) => [c, gene(c[0])]).filter(([, n]) => n).sort((a, b) => b[1] - a[1]).map(([c]) => c);
}
function* chercher(centre, S, options = {}) {
  const recents = S.size > VASTE && !options.choix?.size && [1600, 1700, 1800, 1850, 1900].map((an) => gensDepuis(centre, an, [], S)).find((x) => x.size <= VASTE);
  if (recents) { // un très grand arbre : on range d'abord les générations récentes, le reste s'y ajoute
    const d = disposerUne(centre, S, options); let r; const c = chercher(centre, recents, options); yield { d, part: 0 };
    do { r = c.next(); if (!r.done) yield { d, part: r.value.part * 0.4 }; } while (!r.done);
    for (const v of chercherDepuis(centre, S, { ...options, choix: r.value.choix })) { if (v.fin) return v.fin; yield { d: v.d, part: 0.4 + v.part * 0.6 }; }
  }
  for (const v of chercherDepuis(centre, S, options)) { if (v.fin) return v.fin; yield v; }
}
// Un seul départ peut finir dans un mauvais ordre, et quelques personnes de plus suffisent à l'y mener. On tire donc beaucoup d'ordres au hasard, on améliore
// un peu les meilleurs, davantage ceux qui restent, puis on les mêle : ce que l'un a mieux rangé passe à l'autre. Toujours les mêmes tirages : le même arbre s'ouvre deux fois pareil.
const TIRAGES = 60, ETAPES = [[8, 15], [3, 40], [2, Infinity]], VASTE = 2600; // [arbres gardés, essais pour chacun]
function* chercherDepuis(centre, S, options) {
  const base = { ...options, memo: new Map() }, vus = new Map(), pistes = [], vaste = S.size > VASTE, max = effort(S.size), prevu = 2 * max + (vaste ? 0 : max + TIRAGES + d3.sum(ETAPES, ([n, e]) => (e < max ? n * e : 0)));
  let gagnant = null, essais = 0, hasard = 7; const tirer = (n) => (hasard = (hasard * 48271) % 2147483647) % n, ici = () => ({ d: gagnant, part: Math.min(0.98, essais / prevu) }); tirer(5); tirer(5);
  const garder = (d) => { if (d && (!gagnant || note(d) < note(gagnant))) gagnant = d; return d; }, un = (o) => { const d = disposerUne(centre, S, { ...base, ...o, leger: true }); if (d) essais++; return garder(d); }, entier = (d) => disposerUne(centre, S, { ...base, ...d.essai });
  const partir = (choix, tours) => { const d = un({ choix, tours, connus: vus, seuil: -Infinity }); if (d) { vus.set(d.ordre, 0); pistes.push({ d, connus: new Map([[d.ordre, note(d)]]) }); } return d; };
  const simple = partir(new Map()); yield ici(); if (!simple.croisements && !simple.eloignement) { yield { fin: entier(simple) }; return; }
  if (options.choix?.size) { partir(options.choix); yield ici(); } // ce qu'on savait déjà d'un arbre voisin
  for (const i of [3, 2]) { partir(new Map([...simple.couples].filter(([, n]) => n > i).map(([c]) => [c, i]))); yield ici(); }
  // Un couple change de sens ; on garde ce nouvel ordre s'il est meilleur.
  const essayer = (q, cle, i, coupes) => { const d = un({ choix: new Map(q.d.choix).set(cle, i), coupes, connus: q.connus, seuil: note(q.d) - 1, borne: note(q.d), depuis: q.d.places }); if (d) q.connus.set(d.ordre, note(d)); if (!d || note(d) >= note(q.d) - 1) return false; q.d = d; return true; };
  // On revoit un par un les couples où ça coince, tant qu'on y gagne ou qu'il reste des essais.
  function* descendre(q, n) {
    for (let bouge = true, fin = essais + n; bouge && essais < fin;) {
      bouge = false; for (const [cle, m] of aRevoir(q.d)) for (let i = 0; i < m && essais < fin; i++) if ((q.d.choix.get(cle) || 0) !== i) { if (essayer(q, cle, i, q.d.coupes)) bouge = true; yield ici(); }
      const d = un({ choix: q.d.choix, depuis: q.d.places }); if (d && note(d) < note(q.d)) q.d = d; yield ici(); // l'ordre a changé : les fils à retirer aussi, peut-être
    }
  }
  function* meler(q, autre) { for (const cle of new Set([...q.d.choix.keys(), ...autre.d.choix.keys()])) { const i = autre.d.choix.get(cle) || 0; if ((q.d.choix.get(cle) || 0) !== i) { essayer(q, cle, i, null); yield ici(); } } }
  const trier = () => pistes.sort((x, y) => note(x.d) - note(y.d));
  for (let k = 0; !vaste && k < TIRAGES; k++) {
    if (k === 15) { trier(); yield* descendre(pistes[0], 45); } // le premier arbre montré : déjà un peu rangé
    partir(new Map([...simple.couples].map(([c, n]) => [c, tirer(n)])), 40); yield ici();
  }
  trier(); if (vaste) pistes.length = 1;
  for (const [n, e] of ETAPES) { if (e < max) { if (vaste) continue; pistes.length = Math.min(pistes.length, n); } for (const q of pistes.slice(0, n)) yield* descendre(q, Math.min(e, max)); trier(); }
  for (const q of pistes.slice(1)) yield* meler(pistes[0], q);
  yield* descendre(pistes[0], max);
  const net = (d) => note(d) + 3000 * Math.max(0, melanges(d).length - d.croisements); // à la fin, deux fils qui se touchent comptent comme un croisement : à un autre écart, ils en feraient un
  yield { fin: [...new Set([gagnant, ...pistes.map((q) => q.d)])].map(entier).reduce((a, b) => (net(b) < net(a) ? b : a)) };
}
function disposer(centre, S, options) { const c = chercher(centre, S, options); for (;;) { const { value, done } = c.next(); if (done) return value; } }
// Les fils qui se croisent, ou qui se touchent au point de se confondre : [fil horizontal, fil vertical, rang du point dans ce fil].
const pointsDe = (l) => [...(l.a ? [{ g: l.a, x: l.sx }] : []), ...l.es];
function melanges(d) {
  const r = [], voir = verticaux(d.liens);
  for (const l of d.liens) if (l.x1 - l.x0 > 1) voir(l, l.x0 - 1, l.x1 + 1, (o, i) => r.push([l, o, i]));
  return r;
}
// Les traits verticaux rangés par étage puis de gauche à droite : pour un fil horizontal, on ne regarde que ceux qu'il peut rencontrer.
function verticaux(liens) {
  const etages = new Map(), n = liens.length;
  for (let q = 0; q < n; q++) { const o = liens[q], poser = (x, i, haut, bas) => { for (let r = haut; r >= bas; r--) { if (!etages.has(r)) etages.set(r, []); etages.get(r).push({ x, o, i }); } };
    if (o.a) poser(o.sx, 0, o.r - 1, o.rb); o.es.forEach((e, i) => poser(e.x, i + (o.a ? 1 : 0), o.rb, e.g.c.r)); }
  for (const t of etages.values()) t.sort((a, b) => a.x - b.x);
  return (l, x0, x1, vu) => {
    const t = etages.get(l.rb); if (!t) return; let a = 0, b = t.length; while (a < b) { const m = (a + b) >> 1; if (t[m].x > x0) b = m; else a = m + 1; }
    for (; a < t.length && t[a].x < x1; a++) { const { o, i, x } = t[a]; if (o !== l && (o.a && !i ? l.by > o.sy && (l.by < o.by || (l.by === o.by && o.x1 - o.x0 < 1)) : /* un fil tout droit n'a pas de coude */ l.by > o.by && l.by < o.es[i - (o.a ? 1 : 0)].y)) vu(o, i, x); }
  };
}
// Un autre écart garde l'ordre déjà trouvé : seules les distances changent. « branche » donne la couleur d'une personne.
function espacer(d, S, options, ecarts, branche) { // les distances choisies ne grandissent pas avec la largeur de l'arbre : sinon les familles finissent à des écrans les unes des autres
  const liens = new Map(d.liens.map((l) => [l.u.id, l])), voiesVues = new Map(d.liens.map((l) => [l.u.id, l.voie])), avant = melanges(d).length;
  const essai = (voisines, figees = false) => { // « figees » : chaque fil garde sa hauteur parmi les autres
    const impossibles = new Set(), commun = { finale: true, choix: d.choix, coupes: d.coupes, tires: d.tires, milieux: d.essai.milieux, voiesVues, figees }, murs = [];
    const avec = (murs) => { const r = disposerUne(d.centre, S, { ...options, ...commun, depuis: d.places, ecarts, branche, voisines, murs }); if (r) r.recette = { ...commun, glisses: r.decalages }; return r; };
    const poser = (groupes) => { const n = murs.length; murs.push(...groupes.flatMap((g) => g.murs)); const r = avec(murs); if (r) return r; murs.length = n; if (groupes.length < 2) { impossibles.add(groupes[0].cle); return null; } const m = groupes.length >> 1, a = poser(groupes.slice(0, m)); return poser(groupes.slice(m)) || a; }; // des murs qui se contredisent : on garde tous ceux qui tiennent ensemble
    let q = avec(murs), fils = melanges(q), mieux = { q, n: fils.length };
    // Un fil qui se met à en croiser un autre revient du côté où il était : on pose un mur entre les deux, et on recommence.
    for (let tour = 0; tour < 6 && fils.length && (mieux.n > avant || mieux.q.croisements > d.croisements); tour++) {
      const groupes = [];
      for (const [l, o, i] of fils) {
        const L = liens.get(l.u.id), x = pointsDe(liens.get(o.u.id))[i].x, v = pointsDe(o)[i], gauche = x < L.x0 - 1, cle = `${l.u.id} ${o.u.id} ${i}`, g = []; if ((!gauche && x < L.x1 + 1) || impossibles.has(cle)) continue;
        const mur = (a, b, vide) => { if (a.g.b !== b.g.b) g.push({ i: a.g.b, j: b.g.b, e: Math.ceil(a.x - q.decalages[a.g.b] - b.x + q.decalages[b.g.b] + vide) }); };
        for (const p of pointsDe(l)) if (gauche) mur(v, p, 2 * ECART); else mur(p, v, 2 * ECART);
        for (const f of [l, o]) if (f.a) { const F0 = liens.get(f.u.id), haut = { g: f.a, x: f.sx }; f.es.forEach((e, k) => { const la = F0.es[k].g.x + LARGE / 2 - F0.sx, ici = { g: e.g, x: e.g.x + LARGE / 2 }; if (la * (ici.x - f.sx) < 0) { if (la > 0) mur(haut, ici, 1); else mur(ici, haut, 1); } }); } // un enfant passé de l'autre côté de ses parents y revient
        if (g.length) groupes.push({ cle, murs: g });
      }
      const suivant = groupes.length && poser(groupes); if (!suivant) break; q = suivant; fils = melanges(q); mieux = plusClair(mieux, { q, n: fils.length });
    }
    return mieux;
  };
  const plusClair = (a, b) => { const p = Math.max(avant, a.n), r = Math.max(avant, b.n); return r < p || (r === p && b.q.croisements < a.q.croisements) ? b : a; };
  let a = essai(true); if (ecarts[0] < ECARTS.normal[0] && (a.n > avant || a.q.x1 - a.q.x0 > d.x1 - d.x0)) return d; // resserrer n'y gagne rien
  for (const [voisines, figees] of [[true, true], [false, false], [false, true]]) if (a.n > avant && (voisines || ecarts[2])) a = plusClair(a, essai(voisines, figees)); // si tenir les branches à distance embrouille les fils, on les sépare seulement à génération égale
  return a.q;
}
// Tout le travail long de l'arbre, pas à pas : chercher l'ordre, puis donner l'air. Rend la main souvent, avec { part } ou une « recette » : de quoi refaire cet arbre d'un coup, sans plus rien chercher.
// « su » : l'ordre déjà trouvé, ou en partie (fini : faux) ; « cle » : la recherche reprend où elle en était. Voir rangement.js, qui le fait tourner à côté de la page.
const PATIENCE = 160, recherches = { cle: null, c: null, fin: null };
function* arranger({ cle, moi, centre, S, options, ecart, niveau, su = null, fini = false, montre = false, choix = null }) {
  const { chemins } = calculerChemins.dernier?.moi === moi ? calculerChemins.dernier : calculerChemins(moi), branche = brancheDe(chemins, niveau), entier = (d) => disposerUne(centre, S, { ...options, ...d.essai });
  const rendre = (d) => { const q = espacer(d, S, options, ECARTS[ecart], branche); return { normal: { choix: d.choix, coupes: d.coupes, note: d.note, essai: d.essai }, recette: q.recette || q.essai }; };
  let normal = su && disposerUne(centre, S, { ...options, ...su }); if (normal && !montre) yield { ...rendre(normal), fini }; if (normal && fini) return;
  if (recherches.cle !== cle) Object.assign(recherches, { cle, c: chercher(centre, S, { ...options, choix: choix || undefined }), fin: null });
  const suivant = () => { if (recherches.fin) return recherches.fin; const r = recherches.c.next(); if (r.done) recherches.fin = r; return r; }, debut = performance.now(); let r;
  if (!normal) { do { r = suivant(); if (!r.done) yield { part: r.value.part }; } while (!r.done && performance.now() - debut < PATIENCE); normal = r.done ? r.value : entier(r.value.d); yield { ...rendre(normal), fini: r.done }; if (r.done) return; } // de quoi montrer l'arbre, avant de finir de le ranger
  while (!(r = suivant()).done) yield { part: r.value.part };
  if (r.value.note < normal.note - 1) yield { ...rendre(r.value), fini: true }; else yield { fini: true };
}
// Ce que « rangement.js » a besoin de savoir de la famille, en nombres : qui descend de qui, et l'année de chacun.
function plierGens() {
  const ids = [...P.keys()], num = new Map(ids.map((x, i) => [x, i])), rang = new Map(F.map((u, i) => [u, i])), n = (x) => num.get(x) ?? -1, gens = [...P.values()];
  return { ids, ans: Float64Array.from(gens, yDe), parents: gens.map((p) => p.parents.map(n)), unions: gens.map((p) => p.unions.map((u) => rang.get(u))), famille: gens.map((p) => rang.get(p.famille) ?? -1), couples: F.map((u) => [u.id, n(u.pere), n(u.mere), ...u.enfants.map(n)]) };
}
function deplierGens({ ids, ans, parents, unions, famille, couples }) {
  const F = couples.map(([id, a, b, ...es]) => ({ id, pere: ids[a] ?? null, mere: ids[b] ?? null, enfants: es.map((i) => ids[i]) }));
  return { F, P: new Map(ids.map((id, i) => [id, { id, ne: ans[i], parents: parents[i].map((k) => ids[k]), unions: unions[i].map((k) => F[k]), famille: F[famille[i]] ?? null }])) };
}
const brancheDe = (chemins, niveau) => (x) => chemins.get(x)?.c?.slice(0, niveau) ?? null;
// Combien de personnes passent par chaque pas « enfant parent » pour rejoindre le centre, par le sang ou par alliance. Les proches parents et les générations récentes comptent plus.
function foule(centre, S) {
  const pas = new Map(), n = new Map(), avant = entourage(centre), parente = ancetresCommuns(calculerChemins.dernier?.moi === centre ? calculerChemins.dernier.direct : directsDe(centre)), sang = [...S].filter((x) => parente.get(x).t < Infinity).sort((a, b) => parente.get(b).t - parente.get(a).t);
  const voix = (x) => (!S.has(x) ? 0 : yDe(P.get(x)) >= 1800 ? 3 : 0.2), compter = (x, q, v) => { const k = `${x} ${q}`; pas.set(k, (pas.get(k) || 0) + v); n.set(q, (n.get(q) || 0) + v); };
  for (const x of sang) { const t = parente.get(x).t, q = P.get(x).parents.find((y) => parente.get(y)?.t + 1 === t); if (q) compter(x, q, (n.get(x) || 0) + voix(x) + (t < 9 ? 1000 / t : 0)); }
  n.clear(); for (const x of [...avant.keys()].reverse()) { const q = avant.get(x), v = (n.get(x) || 0) + (parente.get(x).t === Infinity ? voix(x) : 0); if (q && v) compter(x, q, v); }
  return pas;
}
// De quel côté est chacun : les deux premiers pas du chemin qui donne aussi sa couleur (« m », puis « mp »).
let cotesVus = {};
function cotesDe(centre) {
  if (cotesVus.centre !== centre || cotesVus.P !== P) { const avant = calculerChemins.dernier; cotesVus = { centre, P, m: new Map([...(avant?.moi === centre ? avant : calculerChemins(centre)).chemins].map(([id, { c }]) => [id, c?.slice(0, 2)])) }; calculerChemins.dernier = avant; }
  return cotesVus.m;
}
// À combien de générations deux personnes se rejoignent sur le dessin : 1 pour des frères et sœurs, 2 pour des cousins germains… Les conjoints ne comptent pas.
// Cherché de proche en proche autour de chacun, une seule fois par personne et par ensemble dessiné.
const parentes = new WeakMap(), AIR = [[1, 1, 1.25, 1.75, 2.5], [0.6, 0.6, 0.8, 1.4, 2.4]]; // le vide entre deux voisins selon cette parenté : dans une famille, puis entre deux familles posées à part
function ecartParente(S) {
  if (parentes.has(S)) return parentes.get(S);
  const proches = new Map(), boules = new Map(), PORTEE = AIR[0].length - 1;
  const autour = (id) => { let v = proches.get(id); if (!v) { const p = P.get(id); proches.set(id, v = [p.unions.map((u) => conjointDe(u, id)).filter((x) => x && S.has(x)), [...p.parents, ...enfantsDe(id)].filter((x) => S.has(x))]); } return v; };
  const boule = (id) => { // à mi-chemin suffit : deux boules qui se touchent couvrent le double
    let m = boules.get(id); if (m) return m; m = new Map([[id, 0]]);
    for (let k = 0, rang = [id]; rang.length; k++) {
      const suivants = [];
      for (const x of rang) { const [joints, sang] = autour(x); for (const y of joints) if (!m.has(y)) { m.set(y, k); rang.push(y); } if (k < PORTEE - 1) suivants.push(...sang); }
      rang = []; for (const y of suivants) if (!m.has(y)) { m.set(y, k + 1); rang.push(y); }
    }
    boules.set(id, m); return m;
  };
  const paires = new Map(), air = (a, b) => {
    const cle = a < b ? `${a} ${b}` : `${b} ${a}`; let f = paires.get(cle); if (f !== undefined) return f;
    let A = boule(a), B = boule(b), mieux = 2 * PORTEE; if (B.size < A.size) [A, B] = [B, A];
    for (const [x, k] of A) { const q = B.get(x); if (q !== undefined && k + q < mieux) mieux = k + q; }
    paires.set(cle, f = Math.ceil(mieux / 2)); return f;
  };
  parentes.set(S, air); return air;
}
// Ce que chaque essai relit, une fois pour toutes par ensemble dessiné : chacun a un numéro, et les siens sont des listes de numéros. Seuls comptent ceux qui sont sur l'arbre.
// « couple » : son père et sa mère ; « parents » : tous ses parents connus ; « foyers » : ses unions et celle dont il vient, quand un enfant au moins est dessiné.
let terrains = new WeakMap(); const oublierTerrains = () => { terrains = new WeakMap(); }; // une année a changé
function terrainDe(S) {
  let T = terrains.get(S); if (T?.P === P && T.N === S.size) return T;
  const ids = [...S], N = ids.length, num = new Map(ids.map((id, i) => [id, i])), familles = new Map(), unions = new Map(), couples = new Map(), fratries = []; let fils = 0;
  const numeros = (l) => { const r = []; for (const id of l) { const i = id ? num.get(id) : undefined; if (i !== undefined && !r.includes(i)) r.push(i); } return r; }, gens = ids.map((id) => P.get(id));
  const foyer = (u) => { let f = unions.get(u); if (f === undefined) { const es = numeros(u.enfants); unions.set(u, f = es.length ? { u, vu: 0, tour: 0, ps: numeros([u.pere, u.mere]), es, tous: numeros([u.pere, u.mere, ...u.enfants]), cles: es.map((e) => `${u.id} ${ids[e]}`) } : null); fils += es.length; } return f; }; // « cles » nomme chaque fil
  T = {
    P, N, ids, num, essai: 0, tour: 0, rangs: new Map(), y: Float64Array.from(gens, yDe), enfants: ids.map((id) => numeros(enfantsDe(id))), parents: gens.map((p) => numeros(p.parents)), conjoints: gens.map((p) => numeros(p.unions.map((u) => conjointDe(u, p.id)))),
    souche: Int32Array.from(gens, (p, i) => { const f = p.famille; if (!f) return i; if (!familles.has(f)) familles.set(f, N + familles.size); return familles.get(f); }),
    couple: gens.map((p) => (p.famille ? numeros([p.famille.pere, p.famille.mere]) : [])), foyers: gens.map((p) => [...p.unions, p.famille].filter(Boolean).map(foyer).filter(Boolean)), sansEnfant: gens.map((p) => !p.unions.some((u) => u.enfants.length)), seul: ids.map((id) => `~${id}`),
    fratrie: (i) => (fratries[i] ||= gens[i].famille ? numeros([...gens[i].famille.enfants, ...T.couple[i].flatMap((q) => enfantsDe(ids[q]))]) : []),
    cle: (a, b) => { if (b === undefined) return ids[a]; const k = a < b ? a * N + b : b * N + a; let c = couples.get(k); if (!c) couples.set(k, c = [ids[a], ids[b]].sort().join('+')); return c; },
  };
  T.sansFamille = gens.map((p, i) => !T.parents[i].length &&
    !p.famille?.enfants.some((id) => id !== p.id && S.has(id)) &&
    !p.parents.some((id) => enfantsDe(id).some((e) => e !== p.id && S.has(e))));
  T.fils = fils; T.unions = unions.size; terrains.set(S, T); return T;
}
// Le côté de chacun et la zone où l'on place tiennent en un chiffre : 0 inconnu, 1 le centre, 2 et 3 le père et la mère, puis les quatre grands-parents.
const ZONES = [null, '', 'p', 'm', 'pp', 'pm', 'mp', 'mm'], LIGNE = [0, 0, 1, 2, 1, 1, 2, 2]; // LIGNE : côté du père ou de la mère
const DANS_ZONE = Uint8Array.from({ length: 64 }, (_, k) => { const zone = ZONES[k >> 3], c = ZONES[k & 7]; return zone == null || c == null || (zone ? c.startsWith(zone) || zone.startsWith(c) : c.length < 2); });
const HORS = -1e6; // pas un ancêtre direct
// Une disposition. La recherche en essaie des centaines : « leger » n'en rend que la note et de quoi la refaire (essai), sans fiches ni fils.
function disposerUne(centre, S, options = {}) {
  const { mode = 'tout', forme = 0, choix = new Map(), connus = null, seuil = 0, depuis = null, memo = new Map(), ecarts = ECARTS.normal, branche = () => null, voisines = true, murs = [], coupes = null, tires = null, milieux = null, tours = Infinity, voiesVues = null, figees = false, finale = false, leger = false, borne = Infinity, glisses = null } = options;
  const [cousins, section, entreBranches, airMax] = ecarts, T = terrainDe(S), { N, ids, num } = T, tout = mode === 'tout', moi = num.get(centre), essai = ++T.essai, couples = new Map(), auMilieu = new Map();
  // Chaque personne n (tampons « n… ») se tient dans une fiche c (tampons « c… »), à la suite des siens : cTete est la première, nSuite la suivante, -1 la fin.
  const pris = tampon('pris', Uint8Array, N), directs = tampon('directs', Int32Array, N, HORS), chez = tampon('chez', Int32Array, N, -1); let places = 0; // directs : le rang des ancêtres directs ; chez : au-dessus de quel enfant se place un ancêtre
  const nSuite = tampon('nSuite', Int32Array, N, null), nCarte = tampon('nCarte', Int32Array, N, null), nBloc = tampon('nBloc', Int32Array, N, null), nDx = tampon('nDx', Float64Array, N, null), nDy = tampon('nDy', Float64Array, N, null), nH = tampon('nH', Float64Array, N, null), nX = tampon('nX', Float64Array, N, null), nOy = tampon('nOy', Float64Array, N, null), nAllie = tampon('nAllie', Uint8Array, N);
  const cR = tampon('cR', Int32Array, N, null), cTete = tampon('cTete', Int32Array, N, null), cFin = tampon('cFin', Int32Array, N, null), cX = tampon('cX', Float64Array, N, null), cDy = tampon('cDy', Float64Array, N, null), cW = tampon('cW', Float64Array, N, null), cH = tampon('cH', Float64Array, N, null), cDe0 = tampon('cDe0', Int32Array, N, null), cDe1 = tampon('cDe1', Int32Array, N, null), cQ0 = tampon('cQ0', Int32Array, N, null), cQ1 = tampon('cQ1', Int32Array, N, null), cDirect = tampon('cDirect', Uint8Array, N), doubles = new Map(); let nC = 0; // cDe : de quelle fratrie sont ses deux bords ; cQ : qui s'y tient
  const prendre = (i) => { if (!pris[i]) { pris[i] = 1; places++; } };
  const rangs0 = (i, r) => { const k = i * 4096 + r + 2048; let l = T.rangs.get(k); if (!l) { const g = rangsDirects(ids[i], S, r); T.rangs.set(k, l = { q: Int32Array.from(g.keys(), (x) => num.get(x)), r: Int32Array.from(g.values()) }); } return l; };
  const classer = (i, r) => { const l = rangs0(i, r); for (let k = 0; k < l.q.length; k++) if (l.q[k] === i || !pris[l.q[k]]) directs[l.q[k]] = l.r[k]; };
  if (mode === 'descendants') directs[moi] = 0; else classer(moi, 0);
  // Le côté du père reste à gauche, celui de la mère à droite, et chaque grand-parent garde les siens d'un seul tenant : une personne ne s'ouvre que dans sa zone.
  if (!memo.has('~cotes')) { const c = tout && cotesDe(centre); memo.set('~cotes', Uint8Array.from(ids, (id) => (c ? ZONES.indexOf(c.get(id) ?? null) : 0))); }
  const cotes = memo.get('~cotes'); let zone = 0;
  let apres = false; // les familles des conjoints, ouvertes après les lignées : celle qui n'est que d'un côté n'emporte pas les gens d'un grand-parent
  const ici = (i) => DANS_ZONE[zone * 8 + cotes[i]] === 1 && !(apres && (zone === 2 || zone === 3) && cotes[i] > 3), libre = (i) => !pris[i] && directs[i] === HORS && ici(i);
  const enfants = (i) => T.enfants[i].filter(libre), aEnfants = (i) => { const l = T.enfants[i]; for (let k = 0; k < l.length; k++) if (libre(l[k])) return true; return false; };
  const joint = (i) => libre(i) || (T.sansFamille[i] && !pris[i] && directs[i] === HORS); // sans famille dessinée, le conjoint reste dans le ménage
  const foyer = (i) => { const g = [i]; for (const x of g) for (const c of T.conjoints[x]) if (joint(c) && !g.includes(c)) g.push(c); return g; }, ouvre = (i) => (T.conjoints[i].length ? foyer(i).some(aEnfants) : aEnfants(i)); // avec ses conjoints, et les leurs ; l'un d'eux a-t-il des enfants à placer
  const manque = (i) => { if (tout) for (const q of T.parents[i]) if (!pris[q] && ici(q)) return true; return false; }; // ses parents restent à placer

  const carte = (r, w, a, b, de0, de1, direct) => { const c = nC++; cR[c] = r; cX[c] = cDy[c] = cH[c] = 0; cW[c] = w; cQ0[c] = a; cQ1[c] = b; cDe0[c] = de0; cDe1[c] = de1; cDirect[c] = direct; cTete[c] = -1; return c; };
  const poser = (c, i, h, dx, dy) => { prendre(i); nCarte[i] = c; nH[i] = h; nDx[i] = dx; nDy[i] = dy; nSuite[i] = -1; if (cTete[c] < 0) cTete[c] = i; else nSuite[cFin[c]] = i; cFin[c] = i; }; // dy : NaN, sous la précédente
  // Un conjoint placé avec sa propre famille revient en double auprès du sien : la fiche garde sa place, sans que personne soit compté deux fois.
  const doubler = (c, n, dx, dy) => { for (const x of T.conjoints[n]) if (!(pris[x] && nCarte[x] === c)) { let l = doubles.get(c); if (!l) doubles.set(c, l = []); if (!l.some((q) => q.n === x && q.de === n)) { l.push({ n: x, de: n, dx, dy }); dy += HAUT; } } return dy; };
  // Un ménage : la personne, puis ses conjoints juste en dessous. « de » dit de quelle fratrie elle est.
  const menage = (i, r, de) => {
    const c = carte(r, LARGE, i, i, de, de, 0); poser(c, i, HAUT, 0, NaN); let h = HAUT;
    for (let m = i; m >= 0; m = nSuite[m]) for (const q of T.conjoints[m]) if (joint(q)) { poser(c, q, HAUT, 0, NaN); h += HAUT; } // et leurs autres conjoints
    for (let m = i; m >= 0; m = nSuite[m]) h = doubler(c, m, 0, h);
    cH[c] = h; return c;
  };
  // Un bloc se déplace d'une pièce. À chaque rang, ses bords et la fratrie qui s'y trouve. Ses sous-blocs ne le suivent qu'à la fin (« dec » : de combien il a glissé), quand on l'ouvre.
  const border = (bords, r, g, d, dg, dd, qg, qd) => { for (let k = 0; k < bords.length; k++) { const o = bords[k]; if (o.r === r) { if (g < o.g) { o.g = g; o.dg = dg; o.qg = qg; } if (d > o.d) { o.d = d; o.dd = dd; o.qd = qd; } return; } } bords.push({ r, g, d, dg, dd, qg, qd }); };
  const bloc = (cs, x, fils = null) => {
    const bords = []; for (const c of cs) border(bords, cR[c], cX[c] - cW[c] / 2, cX[c] + cW[c] / 2, cDe0[c], cDe1[c], cQ0[c], cQ1[c]); if (fils) for (const f of fils) for (const v of f.bords) border(bords, v.r, v.g, v.d, v.dg, v.dd, v.qg, v.qd);
    return { cartes: cs, fils, bords, x, dec: 0, suite: Boolean(fils?.length), seul: null, etendue: 0, zone };
  };
  const glisser = (b, dx) => { b.dec += dx; b.x += dx; for (const v of b.bords) { v.g += dx; v.d += dx; } };
  // Plus deux voisins sont parents de loin, plus ils s'écartent, même d'une couleur. Un fil qui longe une fiche s'en écarte d'autant.
  const parente = finale ? ecartParente(S) : null; // l'ordre des familles se cherche au plus serré ; l'air se donne ensuite, sur l'ordre trouvé
  const air = (a, b, base, entre) => (parente ? Math.max(Math.min(base, 2 * ECART), Math.min(base * AIR[entre][parente(ids[a.qd], ids[b.qg])], Math.max(base, 3 * SECTION))) : base); // jamais plus de trois fois l'écart entre deux familles
  const separer = (a, b, e) => (entreBranches && branche(ids[a.qd]) !== branche(ids[b.qg]) ? Math.max(entreBranches, e) : e), freres = (a, b) => a.dd >= 0 && a.dd === b.dg;

  const etrangers = (a, b) => { const p = branche(ids[a.qd]), q = branche(ids[b.qg]); return p != null && q != null && !p.startsWith(q) && !q.startsWith(p) ? entreBranches / 4 : 0; }; // deux branches se tiennent aussi à distance d'une génération à la suivante, moins que côte à côte : plus loin, chacune devenait une colonne isolée

  // Les frères et sœurs sans enfants s'empilent ; les autres ouvrent chacun leur sous-arbre.
  function fratrie(l, r, de) {
    if (!l.length) return l; const seuls = [], familles = [];
    for (const i of l.length > 1 ? [...l].sort((a, b) => T.y[a] - T.y[b]) : l) if (!pris[i]) (ouvre(i) ? familles : seuls).push(i);
    const blocs = [];
    for (let i = 0; i < seuls.length;) {
      const cs = []; let dy = 0;
      while (i < seuls.length && cs.length < PILE) { const x = seuls[i]; if (cs.length && T.conjoints[x].length && foyer(x).some((q, j) => j && manque(q))) break; i++; if (pris[x]) continue; const c = menage(x, r, de); cDy[c] = dy; dy += cH[c] + ENTRE; cs.push(c); }
      if (cs.length) blocs.push(bloc(cs, 0));
    }
    for (const i of familles) if (!pris[i]) blocs.push(sousArbre(i, r, de));
    return blocs;
  }
  function assembler(blocs) { // côte à côte, au plus serré, rang par rang
    if (blocs.length < 2) return blocs; const bord = [];
    for (const b of blocs) {
      let dx = -Infinity;
      for (const v of b.bords) for (const o of bord) if (o.r === v.r) { dx = Math.max(dx, o.d + (freres(o, v) ? ECART : separer(o, v, air(o, v, cousins, 0))) - v.g); break; }
      if (dx > -Infinity) glisser(b, dx);
      for (const v of b.bords) { let k = 0; while (k < bord.length && bord[k].r !== v.r) k++; if (k === bord.length || v.d > bord[k].d) bord[k] = v; }
    }
    return blocs;
  }
  // Entre des familles très larges, ceux qui n'ont pas d'enfant quittent le bord et viennent au milieu, sous leurs parents. « milieux » retient où, pour qu'un autre écart garde le même ordre.
  function rapprocher(blocs, i, r) {
    const milieu = () => (blocs[0].x + blocs.at(-1).x) / 2, bord = (b) => b.bords.find((v) => v.r === r), seuls = blocs.filter((b) => !b.suite), familles = blocs.filter((b) => b.suite);
    const k = milieux ? milieux.get(ids[i]) : seuls.length && familles.length > 1 && milieu() - blocs[0].x > ISOLE ? familles.findIndex((b) => b.x > milieu()) : 0; if (!k) return blocs;
    auMilieu.set(ids[i], k); blocs = assembler([...familles.slice(0, k), ...seuls, ...familles.slice(k)]);
    let max = bord(familles[k]).g; for (const b of seuls.reverse()) { const v = bord(b); glisser(b, Math.max(0, Math.min(milieu() - b.x, max - ECART - v.d))); max = v.g; } // puis ils glissent dans le vide qui reste
    return blocs;
  }
  function sousArbre(i, r, de) {
    const c = menage(i, r, de); let kids = enfants(i); for (let m = nSuite[i]; m >= 0; m = nSuite[m]) for (const e of enfants(m)) if (!kids.includes(e)) kids.push(e);
    const blocs = rapprocher(assembler(fratrie(kids, r - 1, i)), i, r - 1);
    if (blocs.length) cX[c] = (blocs[0].x + blocs.at(-1).x) / 2;
    const b = bloc([c], cX[c], blocs);
    // Quand la famille d'un conjoint doit s'ouvrir dans ce sous-arbre, ses blocs peuvent s'écarter pour lui faire place.
    let morceaux = blocs.some((q) => q.seul); for (let m = nSuite[i]; m >= 0 && !morceaux; m = nSuite[m]) morceaux = manque(m);
    if (morceaux) { b.seul = bloc([c], cX[c]); b.seul.etendue = b.etendue = 1 + d3.sum(blocs, (q) => (q.seul ? q.etendue : 1)); }
    return b;
  }
  // Un bloc entre dans la suite : d'un seul tenant, ou en morceaux si ses parties peuvent s'écarter. Chaque fiche prend alors sa place.
  const ouvrir = (blocs) => { if (!blocs.length) return blocs; const r = []; for (const b of blocs) ouvrirUn(b, 0, r); return r; };
  function ouvrirUn(b, dec, r) {
    if (b.seul) { const s = b.seul; dec += b.dec; if (dec) { glisser(s, dec); cX[s.cartes[0]] += dec; } r.push(s); for (const q of b.fils) ouvrirUn(q, dec, r); return; }
    if (dec) { b.x += dec; for (const v of b.bords) { v.g += dec; v.d += dec; } } if (b.fils || dec || b.dec) { const cs = []; aplatir(b, dec, cs); b.cartes = cs; b.fils = null; } r.push(b);
  }
  const aplatir = (b, dec, cs) => { dec += b.dec; for (const c of b.cartes) { cX[c] += dec; cs.push(c); } if (b.fils) for (const f of b.fils) aplatir(f, dec, cs); };

  // Toute la carte est une suite de blocs, de gauche à droite : à chaque rang, l'un reste toujours à gauche du suivant.
  let suite = [], siens = null, colonne = null; const lignes = (ps, e) => Boolean(siens) && ps.some((q) => siens[q] === e); // lignes : ce fil porte-t-il la lignée directe du centre ?
  // Un conjoint resté sans fiche prend la place de son double.
  const installerDoubles = () => {
    if (doubles.size) for (const b of suite) for (const c of b.cartes) {
      const l = doubles.get(c); if (!l) continue;
      doubles.set(c, l.filter((q) => {
        if (!pris[q.n]) poser(c, q.n, HAUT, q.dx, q.dy);
        return nCarte[q.n] !== c;
      }));
    }
  };
  if (mode === 'descendants') { directs[moi] = HORS; suite = ouvrir([sousArbre(moi, 0, -1)]); } else {
    const passer = (b, r, x, qui) => { const v = { r, g: x - ECART, d: x + ECART, dg: -1, dd: -1, qg: qui, qd: qui }, i = b.bords.findIndex((o) => o.r === r); if (i < 0) b.bords.push(v); else b.bords[i] = v; };
    const couple = (membres, r, bas, enfant) => { // deux ancêtres directs côte à côte
      const a = membres[0], z = membres.at(-1), c = carte(r, LARGE * membres.length, a, z, T.souche[a], T.souche[z], 1); let h = HAUT_DIRECT;
      membres.forEach((q, i) => poser(c, q, HAUT_DIRECT, i * LARGE, 0));
      membres.forEach((q, i) => { let dy = HAUT_DIRECT; const col = [q]; for (const s of T.conjoints[q]) if (joint(s)) { poser(c, s, HAUT, i * LARGE, dy); col.push(s); dy += HAUT; } for (const n of col) dy = doubler(c, n, i * LARGE, dy); h = Math.max(h, dy); });
      cH[c] = h; const b = bloc([c], 0);
      const passage = (x, r0, r1, q0) => { for (let q = r0 + 1; q < r1; q++) passer(b, q, x, q0); }; // un fil qui descend de plusieurs rangs garde sa place
      passage(0, bas, r, enfant); membres.forEach((q, i) => { const p = T.parents[q].find((x) => pris[x] && directs[x] !== HORS); if (p !== undefined) passage((i - (membres.length - 1) / 2) * LARGE, r, directs[p], q); }); // ses parents sont déjà placés plus haut, du côté d'un autre enfant
      return b;
    };
    const fratrieDe = (i) => (tout ? T.fratrie(i).filter(libre) : []), aSuite = (i) => fratrieDe(i).some(ouvre);

    // La lignée d'une personne, du plus proche au plus éloigné du centre (k = côté). « dedans » : ce qui se place entre elle et le centre.
    // « colonne » monte avec les ancêtres ; « branches », les familles des frères et sœurs, s'ouvrent ensuite, les plus récentes d'abord.
    const lignee = (i, k, interieur) => { const avant = zone; if (affiner && cotes[i]) zone = cotes[i]; const l = monterLignee(i, k, interieur); zone = avant; return l; };
    let affiner = tout;
    const monterLignee = (i, k, interieur = false) => {
      const r = directs[i], blocs = fratrie(fratrieDe(i), r, T.souche[i]); if (k < 0) blocs.reverse(); // toujours l'aîné à gauche
      const seuls = blocs.filter((b) => !b.suite), proches = blocs.filter((b) => b.suite), l = { dedans: interieur ? seuls : [], colonne: interieur ? [] : seuls, branches: proches };
      const nouveaux = T.couple[i].filter((q) => !pris[q] && chez[q] === i);
      if (!nouveaux.length) return l;
      const deux = affiner && nouveaux.length > 1 && (zone === 2 || zone === 3); // les grands-parents : les familles de l'un, puis celles de l'autre
      const cle = T.cle(nouveaux[0], nouveaux[1]), rp = directs[nouveaux[0]]; let n = 0;
      if (nouveaux.length > 1) {
        const q = k < 0 ? 1 : 0; if (aSuite(nouveaux[q]) && !aSuite(nouveaux[1 - q])) nouveaux.reverse();
        n = choix.get(cle) || 0; if (n % 2) nouveaux.reverse();
      }
      const c = couple(nouveaux, rp, r, i), dehors = k < 0 ? [...nouveaux].reverse() : nouveaux;
      const A = lignee(dehors[0], k, nouveaux.length > 1), B = dehors.length > 1 ? lignee(dehors[1], k) : { dedans: [], colonne: [], branches: [] }, suivie = (b) => b.suite;
      if (nouveaux.length > 1 && !deux && (A.branches.length || B.branches.length)) couples.set(cle, 4); else if ((A.colonne.length + A.dedans.length && B.colonne.length) || (nouveaux.length > 1 && (deux || A.colonne.some(suivie) || B.colonne.some(suivie)))) couples.set(cle, 2);
      const separe = n > 1 || deux, colonne = separe ? [...A.colonne, ...A.branches, ...B.colonne] : [...A.colonne, ...B.colonne];
      const branches = separe ? B.branches : [...A.branches, ...B.branches].sort((a, b) => cR[a.cartes[0]] - cR[b.cartes[0]]);
      const avant = [...A.dedans, c];
      if (colonne.some(suivie)) { l.colonne.push(...avant, ...proches, ...colonne); l.branches = branches; } else { l.colonne.push(...avant, ...colonne); l.branches = [...proches, ...branches]; }
      return l;
    };
    // Un ancêtre qui revient par plusieurs lignes se place une fois, au-dessus de l'enfant le plus proche du centre.
    const loger = (i) => { const file = [i]; for (const x of file) for (const q of T.couple[x]) if (!pris[q] && chez[q] < 0) { chez[q] = x; file.push(q); } };
    const vers = (i, k) => { const l = lignee(i, k), t = [...l.dedans, ...l.colonne, ...l.branches]; return ouvrir(k < 0 ? t.reverse() : t); };

    const parents = T.couple[moi].filter((x) => directs[x] !== HORS);
    if (tout) zone = 1; loger(moi); siens = chez.slice(0, N); directs[moi] = HORS;
    const rang0 = fratrie(!tout ? [moi] : [...new Set([moi, ...T.fratrie(moi)])], 0, T.souche[moi]), avecSuite = rang0.filter((b) => b.suite), i0 = avecSuite.findIndex((b) => cTete[b.cartes[0]] === moi);
    if (i0 > 0) rang0.splice(0, rang0.length, ...avecSuite.slice(0, i0), ...rang0.filter((b) => !b.suite), ...avecSuite.slice(i0)); // ses frères et sœurs sans enfants restent à côté du centre, sous leurs parents
    const bas = ouvrir(rang0); directs[moi] = 0;
    if (parents.length > 1) { const c = colonne = couple(parents, directs[parents[0]], 0, moi); const haut = Math.max(0, d3.max(rangs0(moi, 0).r) ?? 0);
      if (tout) for (let r = directs[parents[0]] + 1; r <= haut + 12; r++) passer(c, r, 0, moi); // au-dessus d'eux, une colonne vide sépare les deux côtés à toutes les générations
      const g = vers(parents[0], -1), d = vers(parents[1], 1); suite = [...g, ...bas, c, ...d]; }
    else suite = [...bas, ...vers(moi, 1)];

    // Les parents d'un conjoint, quand on les connaît : toute sa famille se tient d'un seul tenant, à côté de lui ou au bord de la carte.
    affiner = false; apres = tout; const vus = new Uint8Array(N), bord = (i, k) => { const chez = (z) => zone < 2 || (zone < 4 ? LIGNE[z] === LIGNE[zone] : z === zone); while (suite[i + k] && chez(suite[i + k].zone)) i += k; return i; }; // le bord de sa zone, avec celles des grands-parents de ce côté ; de la carte, pour qui n'est d'aucun des deux
    const attend = (b) => { for (const c of b.cartes) for (let n = cTete[c]; n >= 0; n = nSuite[n]) if (!vus[n] && manque(n)) return n; return -1; };
    // Où poser ces blocs, à partir de suite[i] et dans sa zone : là où ils écartent le moins les familles déjà posées, sans s'éloigner de leur conjoint (au rang « rq »).
    const auLarge = (i, l, rq) => {
      const large = new Map(); for (const b of l) for (const c of b.cartes) large.set(cR[c], (large.get(cR[c]) || 0) + cW[c]);
      if (d3.sum(large.values()) < 8 * LARGE) return i + (suite[i].etendue || 1); // une petite famille gêne peu : juste après, sans chercher
      const a = bord(i, -1), z = bord(i, 1), pousse = tampon('pousse', Float64Array, z - a + 3), sien = tampon('sien', Float64Array, z - a + 1), tour = ++T.tour, rangee = tampon('rangee', Int32Array, nC, -1); // rangee : le numéro du bloc de chaque fiche posée
      for (let j = 0; j < suite.length; j++) for (const c of suite[j].cartes) rangee[c] = j;
      for (let j = a; j <= z; j++) for (const c of suite[j].cartes) { if (cR[c] === rq) sien[j - a] += cW[c]; for (let n = cTete[c]; n >= 0; n = nSuite[n]) for (const f of T.foyers[n]) {
        if (f.tour === tour) continue; f.tour = tour;
        let de = j, fin = j; for (const m of f.tous) { const o = pris[m] ? rangee[nCarte[m]] : -1; if (o >= 0) { if (o < de) de = o; if (o > fin) fin = o; } }
        if (fin === de) continue;
        const rf = cR[c] + (f.es.includes(n) ? 1 : 0), w = Math.max(large.get(rf) || 0, large.get(rf - 1) || 0); pousse[Math.max(a, de + 1) - a] += w; pousse[Math.min(z + 1, fin) - a + 1] -= w;
      } }
      let mieux = i + 1, cout = Infinity, ecart = 0;
      for (let g = a, s = 0; g <= z + 1; g++) { s += pousse[g - a]; if (g > i && s + ecart < cout) { cout = s + ecart; mieux = g; } if (g > i && g <= z) ecart += sien[g - a]; }
      return mieux;
    };
    for (let i = 0; tout && i < suite.length;) {
      zone = suite[i].zone; const q = attend(suite[i]); if (q < 0) { i++; continue; }
      vus[q] = 1; classer(q, cR[nCarte[q]]); loger(q);
      const cle = T.seul[q], n = choix.get(cle) || 0, gauche = n % 2 === 1, l = vers(q, gauche ? -1 : 1); couples.set(cle, 4);
      const ou = n > 1 ? (gauche ? bord(i, -1) : bord(i, 1) + 1) : gauche ? i : auLarge(i, l, cR[nCarte[q]]); suite.splice(ou, 0, ...l);
      if (ou <= i) i = ou; // avant eux, plus personne n'attend
    }
    // Personne ne manque : les enfants d'un autre lit et les frères et sœurs d'un conjoint sans parents connus.
    // Au dernier passage, les conjoints restés en double ont pris place : on cherche aussi leurs parents.
    for (const [passage, strict] of [true, true, false, false].entries()) { if (passage === 3) installerDoubles();
      for (let i = 0; tout && places < N && i < suite.length; i++) for (const c of suite[i].cartes) for (let n = cTete[c]; n >= 0; n = nSuite[n]) {
      zone = strict ? suite[i].zone : 0;
      const absents = T.parents[n].some((q) => !pris[q]), monte = !absents || manque(n) || !strict;
      if (absents) classer(n, cR[c]); else directs[n] = cR[c];
      if (monte) loger(n); const l = ouvrir(fratrie(enfants(n), cR[c] - 1, n)), m = monte ? vers(n, 1) : []; if (l.length || m.length) suite.splice(i + 1, 0, ...l, ...m);
      }
    }
  }
  // Un groupe sans enfant resté loin de ses parents (« ^ ») peut quitter le reste de sa fratrie pour venir juste après eux (1), ou juste avant (2).
  for (const [cle, n] of choix) if (n && cle[0] === '^') {
    const x = num.get(cle.slice(1)), q = T.couple[x]?.find((y) => pris[y]), i = suite.findIndex((b) => cTete[b.cartes[0]] === x), b = suite[i]; if (q === undefined || !b || b.suite || b.cartes.includes(nCarte[q])) continue;
    suite.splice(i, 1); suite.splice(suite.findIndex((o) => o.cartes.includes(nCarte[q])) + (n === 1 ? 1 : 0), 0, b);
  }
  let h1 = 5381, h2 = 52711; for (const b of suite) { const n = cTete[b.cartes[0]] + 1; h1 = Math.imul(h1, 33) ^ n; h2 = (Math.imul(h2, 1597334677) + n) | 0; }
  const ordre = (h1 >>> 0) * 2 ** 21 + (h2 >>> 11); if (connus?.get(ordre) >= seuil) return null; // l'ordre des blocs, en un nombre ; déjà essayé, sans y gagner
  installerDoubles();

  // Liens, puis place exacte de chaque bloc : chacun va au plus près de ses parents, sans changer l'ordre ni serrer deux familles.
  const poses = tampon('poses', Int32Array, N, null), la = tampon('la', Uint8Array, N); let nP = 0; // ceux qu'on dessine, dans l'ordre
  suite.forEach((b, i) => { for (const c of b.cartes) { let dy = 0; for (let n = cTete[c]; n >= 0; n = nSuite[n]) { const y = nDy[n]; nX[n] = cX[c] - cW[c] / 2 + nDx[n]; nOy[n] = cDy[c] + (y === y ? y : dy); if (y !== y) dy += nH[n]; nBloc[n] = i; nAllie[n] = n !== cTete[c] && nOy[n] > cDy[c] ? 1 : 0; la[n] = 1; poses[nP++] = n; } } });
  // Un fil l (tampons « l… ») part d'un couple (lA, lB ; -1 : inconnu) et mène à ses enfants, les bouts lE0 à lE1 (tampons « e… »). lN compte ceux qui restent dessinés.
  const nU = T.unions, nE = T.fils, foyers = [], lA = tampon('lA', Int32Array, nU, null), lB = tampon('lB', Int32Array, nU, null), lMeme = tampon('lMeme', Uint8Array, nU, null), lR = tampon('lR', Int32Array, nU, null), lE0 = tampon('lE0', Int32Array, nU + 1), lN = tampon('lN', Int32Array, nU, null), lRb = tampon('lRb', Int32Array, nU, null), lVoie = tampon('lVoie', Int32Array, nU, 0), lCroise = tampon('lCroise', Int32Array, nU, 0), lPonts = tampon('lPonts', Int32Array, nU + 1), lSx = tampon('lSx', Float64Array, nU, null), lX0 = tampon('lX0', Float64Array, nU, null), lX1 = tampon('lX1', Float64Array, nU, null), lSy = tampon('lSy', Float64Array, nU, null), lBy = tampon('lBy', Float64Array, nU, null);
  const eN = tampon('eN', Int32Array, nE, null), eCle = tampon('eCle', Int32Array, nE, null), eVif = tampon('eVif', Uint8Array, nE, null), eX = tampon('eX', Float64Array, nE, null), ty = { n: 0, i: tampon('tI', Int32Array, nE, null), j: tampon('tJ', Int32Array, nE, null), e: tampon('tE', Float64Array, nE, null), p: tampon('tP', Float64Array, nE, null), l: tampon('tL', Int32Array, nE, null), de: tampon('tDe', Int32Array, nE, null), garde: tampon('tGarde', Uint8Array, nE, 1) }; let nL = 0;
  const aReancrer = [];
  for (let k = 0; k < nP; k++) for (const f of T.foyers[poses[k]]) {
    if (f.vu === essai) continue; f.vu = essai;
    const l = nL, e0 = lE0[l], c = (n) => nCarte[n]; let a = -1, b = -1, e1 = e0; for (const q of f.ps) if (la[q]) { if (a < 0) a = q; else b = q; }
    for (let i = 0; i < f.es.length; i++) { const n = f.es[i]; if (la[n]) { eN[e1] = n; eCle[e1] = i; eVif[e1] = 1; eX[e1++] = nX[n] + LARGE / 2; } }
    if (e1 === e0 || (a < 0 && e1 - e0 < 2)) continue;
    if (b >= 0) {
      let aA = false, aB = false, avecA = false, avecB = false, plusBas = -Infinity; for (let e = e0; e < e1; e++) { const n = eN[e]; aA ||= chez[a] === n; aB ||= chez[b] === n; avecA ||= nBloc[n] === nBloc[a]; avecB ||= nBloc[n] === nBloc[b]; plusBas = Math.max(plusBas, cR[c(n)]); }
      if (c(a) !== c(b)) {
        // Le fil part du bloc des enfants, sauf sur la lignée du centre.
        const direct = siens && (f.es.includes(siens[a]) || f.es.includes(siens[b]));
        const changer = direct || avecA === avecB ? !aA && aB : avecB;
        if (changer) [a, b] = [b, a];
        if (!direct && !avecA && !avecB) aReancrer.push(l);
      }
      if (cR[c(a)] <= plusBas && cR[c(b)] > plusBas) [a, b] = [b, a]; // un couple de deux générations : le fil descend de celui qui est au-dessus des enfants
    }
    const meme = b >= 0 && c(a) === c(b), sx = a < 0 ? NaN : meme && nX[a] !== nX[b] ? (nX[a] + nX[b] + LARGE) / 2 : nX[a] + LARGE / 2;
    nL++; foyers.push(f); lA[l] = a; lB[l] = b; lMeme[l] = meme ? 1 : 0; lSx[l] = sx; lR[l] = a < 0 ? cR[c(eN[e0])] + 1 : cR[c(a)]; lE0[nL] = e1; lN[l] = e1 - e0;
    let seul = -1; if (meme && nX[a] !== nX[b]) { const dessine = (q) => la[q], sa = T.parents[a].some(dessine), sb = T.parents[b].some(dessine); if (sa !== sb) seul = sa ? a : b; } // quand une seule des deux lignées continue, elle monte tout droit
    const o = nBloc[a < 0 ? eN[e0] : a], ox = seul >= 0 ? nX[seul] + LARGE / 2 : a < 0 ? eX[e0] : sx;
    for (let e = e0; e < e1; e++) { const n = eN[e]; if (nBloc[n] !== o) { const t = ty.n++; ty.i[t] = o; ty.j[t] = nBloc[n]; ty.e[t] = ox - eX[e]; ty.p[t] = nAllie[n] ? 0.5 : directs[n] !== HORS ? 3 : 1; ty.l[t] = l; ty.de[t] = e; } } // le couple reste auprès des siens, le fil du conjoint peut s'allonger
  }
  // Sous les parents du centre aussi, le côté du père reste à gauche de leur colonne et celui de la mère à droite : un mur pour le premier bloc de chaque génération suffit.
  const cloison = [...murs], axe = suite.indexOf(colonne);
  if (tout && axe >= 0 && !glisses) for (const k of [-1, 1]) { const vus = new Set(); for (let i = axe + k; suite[i]; i += k) if (LIGNE[suite[i].zone] === (k < 0 ? 1 : 2)) for (const v of suite[i].bords) if (v.r < cR[colonne.cartes[0]] && !vus.has(v.r)) { vus.add(v.r); cloison.push(k < 0 ? { i, j: axe, e: Math.ceil(v.d - colonne.x) } : { i: axe, j: i, e: Math.ceil(colonne.x - v.g) }); } }
  const placer = (d) => glisses || ranger(suite, (a, b) => (freres(a, b) ? ECART : a.dd < 0 || b.dg < 0 ? separer(a, b, cousins - ECART + air(a, b, cousins, 0) - cousins) : separer(a, b, air(a, b, section, 1))), ty, d, cloison, entreBranches && voisines ? etrangers : null, tours);
  const cle = (e, l) => foyers[l].cles[eCle[e]], tirages = d3.range(ty.n), renvois = [], renvoyer = (ts) => { // ces fils-là ne se dessinent plus : une marque dira où trouver la suite
    for (const t of ts) { const l = ty.l[t], e = ty.de[t]; eVif[e] = 0; lN[l]--; let o = lA[l]; for (let k = lE0[l]; o < 0 && k < lE0[l + 1]; k++) if (eVif[k]) o = eN[k]; renvois.push({ l, e, o, cle: cle(e, l) }); }
  };
  const envers = (t) => { const a = lA[ty.l[t]]; return a >= 0 && cR[nCarte[a]] <= cR[nCarte[eN[ty.de[t]]]]; }; // un enfant qui serait au-dessus de ses parents : pas de fil, une marque ; mais il se tient toujours près d'eux
  const tenir = () => { for (const t of tirages) ty.garde[t] = eVif[ty.de[t]] || envers(t) ? 1 : 0; };
  let decalages, boucles = [];
  if (coupes) { renvoyer(tirages.filter((t) => coupes.has(cle(ty.de[t], ty.l[t])))); tenir(); decalages = placer(depuis && suite.map((b) => depuis.get(ids[cTete[b.cartes[0]]]) ?? 0)); } else {
    decalages = placer(depuis && suite.map((b) => depuis.get(ids[cTete[b.cartes[0]]]) ?? 0)); if (!decalages) return null;
    // Quand deux familles se sont alliées plusieurs fois, des fils font le tour et l'un d'eux doit céder. On garde d'abord ceux par où passent
    // le plus de chemins vers le centre : le chemin de chacun, ou presque, reste un vrai fil. À service égal, le plus long cède. Et jamais un enfant au-dessus de ses parents.
    if (!memo.has('~pas')) memo.set('~pas', new Map([...foule(centre, S)].map(([k, v]) => { const i = k.indexOf(' '); return [num.get(k.slice(0, i)) * N + num.get(k.slice(i + 1)), v]; }))); const pas = memo.get('~pas');
    const long = (t) => Math.abs(decalages[ty.j[t]] - decalages[ty.i[t]] - ty.e[t]), poids = (t) => { const l = ty.l[t], e = eN[ty.de[t]], ps = [lA[l], lB[l]].filter((q) => q >= 0); if (envers(t)) return 1e9; if (lignes(ps, e)) return -1e6; let s = 0; for (const q of ps.length ? ps : [eN[lE0[l]]]) s += (pas.get(e * N + q) || 0) + (pas.get(q * N + e) || 0); return -s + long(t) / 30; };
    const tenus = new Map(), racine = suite.map((_, i) => i), tete = (i) => { while (racine[i] !== i) i = racine[i] = racine[racine[i]]; return i; };
    for (const [, t] of tirages.map((t) => [poids(t), t]).sort((a, b) => a[0] - b[0])) { const l = ty.l[t], a = tete(ty.i[t]), b = tete(ty.j[t]); if (a !== b) { racine[a] = b; tenus.set(l, (tenus.get(l) || new Set()).add(ty.j[t])); } else if (!tenus.get(l)?.has(ty.j[t])) boucles.push(t); }
    const loin = [...boucles.filter((t) => long(t) > LOINTAIN && !envers(t)), ...tirages.filter(envers)]; boucles = boucles.filter((t) => !loin.includes(t));
    if (loin.length) { renvoyer(loin); tenir(); decalages = placer(decalages); }
  }
  if (!decalages) return null;
  // Quelqu'un sans enfant qui reste loin de ses parents, alors que rien ne l'y oblige : son fil tire plus fort, et on replace.
  const loins = tirages.filter((t) => lA[ty.l[t]] >= 0 && eVif[ty.de[t]] && (tires ? tires.has(cle(ty.de[t], ty.l[t])) : Math.abs(decalages[ty.j[t]] - decalages[ty.i[t]] - ty.e[t]) > ISOLE && T.sansEnfant[eN[ty.de[t]]]));
  for (const t of loins) { const b = suite[ty.j[t]]; if (!b.suite) couples.set(`^${ids[cTete[b.cartes[0]]]}`, 3); } // et la recherche peut le changer de place
  if (loins.length) { for (const t of loins) ty.p[t] = 5; tenir(); decalages = placer(decalages) || decalages; }
  let g0 = Infinity, d1 = -Infinity, r1 = -Infinity, r0 = Infinity;
  for (let i = 0; i < suite.length; i++) { const dx = decalages[i]; for (const c of suite[i].cartes) { const x = cX[c] += dx, w = cW[c] / 2, r = cR[c]; for (let n = cTete[c]; n >= 0; n = nSuite[n]) nX[n] += dx; if (x - w < g0) g0 = x - w; if (x + w > d1) d1 = x + w; if (r > r1) r1 = r; if (r < r0) r0 = r; } }
  // Si les enfants ont leur propre bloc, la distance se lit une fois les blocs placés.
  for (const l of aReancrer) {
    if (!lN[l]) continue;
    const a = lA[l], b = lB[l], rang = cR[nCarte[b]]; let plusPres = true;
    for (let e = lE0[l]; plusPres && e < lE0[l + 1]; e++) {
      const n = eN[e], x = nX[n];
      plusPres = rang > cR[nCarte[n]] && Math.abs(x - nX[b]) + 1 < Math.abs(x - nX[a]);
    }
    if (!plusPres) continue;
    lA[l] = b; lB[l] = a; lR[l] = rang; lSx[l] = nX[b] + LARGE / 2 - decalages[nBloc[b]];
  }
  for (let l = 0; l < nL; l++) { const a = lA[l]; if (a >= 0) lSx[l] += decalages[nBloc[a]]; for (let e = lE0[l]; e < lE0[l + 1]; e++) if (eVif[e]) { const n = eN[e]; eX[e] += decalages[nBloc[n]]; if (a >= 0 && nAllie[n]) eX[e] += (lSx[l] < eX[e] ? -1 : 1) * (LARGE / 2 - 16); } } // il arrive au bord de la fiche, du côté de sa famille
  for (let l = 0; l < nL; l++) if (lR[l] - 1 < r0) r0 = lR[l] - 1; // un fil sous la dernière fiche a son rang aussi
  const x0 = g0, x1 = d1, rMax = r1, rMin = r0, vaste = nP > LISIBLE;
  // Ce que coûtent les fils trop longs et les marques, et la largeur : sans compter un seul croisement, c'est parfois déjà trop. Inutile alors de tracer les fils.
  const etirement = (e, l) => { const x = Math.abs(eX[e] - lSx[l]); return x > 800 ? x - 800 + (x > ISOLE && T.sansEnfant[eN[e]] ? 80 * (x - ISOLE) : 0) : 0; };
  const cout = (eloignement, n) => n * 1500 + (nP > VASTE ? 0 : Math.max(0, n - Math.max(3, nP / 110)) * 20000) + /* au-delà, trop de parentés ne se lisent plus que par une marque */ eloignement * (vaste ? 0.8 : 0.5) + x1 - x0; // dans les grandes vues, on préfère aussi les familles dont le trait reste continu
  if (borne < Infinity) {
    let s = 0; for (let l = 0; l < nL; l++) if (lA[l] >= 0) for (let e = lE0[l]; e < lE0[l + 1]; e++) if (eVif[e]) s += etirement(e, l);
    for (const t of boucles) if (lA[ty.l[t]] >= 0) s -= etirement(ty.de[t], ty.l[t]); // ceux-là peuvent encore céder la place à une marque
    const note = cout(s, renvois.length) - 1; if (note >= borne) return { note, ordre };
  }
  // Les générations, de la plus ancienne (rang « rMax ») à la plus jeune : ce qu'il faut de haut à chacune.
  const nR = rMax - rMin + 1, hauts = new Float64Array(nR).fill(-1), voies = new Int32Array(nR), yRang = new Float64Array(nR), avantRang = new Float64Array(nR); for (const b of suite) for (const c of b.cartes) hauts[cR[c] - rMin] = Math.max(hauts[cR[c] - rMin], cDy[c] + cH[c]);
  let y, croisements, ponts = []; // ponts : où chaque fil horizontal s'interrompt, à la suite (lPonts)
  for (;;) { // si un fil qui fait le tour en croise d'autres, il cède la place à une marque
    tracer(); const t = croisements ? boucles.filter((q) => { const l = ty.l[q]; return lPonts[l + 1] > lPonts[l] || lCroise[l]; }) : []; if (!t.length) break;
    boucles = boucles.filter((x) => !t.includes(x)); renvoyer(t);
  }
  function tracer() {
    const parRang = Array.from({ length: nR }, () => []);
    for (let l = 0; l < nL; l++) { if (!lN[l]) continue; const s = lSx[l]; let a = s === s ? s : Infinity, b = s === s ? s : -Infinity, rb = -1e9; for (let e = lE0[l]; e < lE0[l + 1]; e++) if (eVif[e]) { const x = eX[e], r = cR[nCarte[eN[e]]]; if (x < a) a = x; if (x > b) b = x; if (r > rb) rb = r; } lX0[l] = a; lX1[l] = b; lVoie[l] = 0; lRb[l] = Math.min(rb, lR[l] - 1); if (b - a >= 1) parRang[lRb[l] - rMin].push(l); }
    const bout = voiesVues ? 1 : 0.4, passe = (x, l) => (x > lX0[l] + 0.5 && x < lX1[l] - 0.5 ? 1 : x > lX0[l] - 1 && x < lX1[l] + 1 ? bout : 0), croise = (haut, bas) => { let n = 0; for (let e = lE0[haut]; e < lE0[haut + 1]; e++) if (eVif[e]) n += passe(eX[e], bas); return n + (lSx[bas] === lSx[bas] ? passe(lSx[bas], haut) : 0); }; // croisements si « haut » passe au-dessus de « bas » ; deux fils bout à bout comptent aussi, un peu dans la recherche, autant quand on fixe l'écart
    voies.fill(0);
    parRang.forEach((larges, r) => {
      const m = larges.length; if (!m) return; larges.sort((p, q) => (lX1[p] - lX0[p]) - (lX1[q] - lX0[q]));
      const g = Float64Array.from(larges, (l) => lX0[l]), d = Float64Array.from(larges, (l) => lX1[l]), bilans = new Float64Array(m * m).fill(NaN), ordre = new Int32Array(m); let n = 0; // les fils de ce rang, du moins large au plus large ; « ordre » les range de haut en bas
      const bilan = (p, q) => { if (!(g[q] < d[p] + 1 && d[q] > g[p] - 1)) return 0; const k = p * m + q; let v = bilans[k]; if (v !== v) { v = bilans[k] = croise(larges[p], larges[q]) - croise(larges[q], larges[p]); bilans[q * m + p] = -v; } return v; }; // ce que coûte de passer p au-dessus de q, compté une fois par paire
      const poser = (p) => { // chaque fil à la hauteur où il en coupe le moins, d'abord dans l'ordre, puis en les reprenant un par un
        let mieux = 0, cout = 0, c = 0; for (let i = 0; i < n; i++) { c += bilan(p, ordre[i]); if (c <= cout) { cout = c; mieux = i + 1; } }
        ordre.copyWithin(mieux + 1, mieux, n++); ordre[mieux] = p; return cout;
      };
      if (voiesVues) { d3.sort(d3.range(m), (p) => voiesVues.get(foyers[larges[p]].u.id) ?? 0).forEach((p, i) => { ordre[i] = p; }); n = m; } else for (let p = 0; p < m; p++) poser(p); // à un autre écart, on part des hauteurs déjà trouvées
      for (let tour = 0, bouge = !figees; bouge && tour < 3; tour++) { bouge = false; for (let p = 0; p < m; p++) { const i = ordre.indexOf(p); let c = 0; ordre.copyWithin(i, i + 1, n--); for (let j = 0; j < i; j++) c += bilan(p, ordre[j]); if (poser(p) < c - 0.01) bouge = true; } }
      let hautes = 0;
      for (let i = 0; i < m; i++) { const p = ordre[i]; let v = 0; for (let j = 0; j < i; j++) { const q = ordre[j], w = lVoie[larges[q]]; if (w >= v && g[q] < d[p] + 8 && d[q] > g[p] - 8) v = w + 1; } lVoie[larges[p]] = v; if (v >= hautes) hautes = v + 1; }
      voies[r] = hautes;
    });
    // Un arbre très large prend un peu de hauteur, pour mieux remplir l'écran.
    let hauteur = 0, rangs = 0; for (let r = nR - 1; r >= 0; r--) if (hauts[r] >= 0) { hauteur += 74 + voies[r] * 13 + hauts[r]; rangs++; }
    const air = forme ? Math.min(airMax, Math.max(0, ((x1 - x0) * forme - hauteur) / rangs)) : 0; y = 0;
    for (let r = nR - 1; r >= 0; r--) if (hauts[r] >= 0) { avantRang[r] = 74 + air + voies[r] * 13; y += avantRang[r]; yRang[r] = y; y += hauts[r]; }
    const segments = []; // les traits verticaux : fil, enfant (-1 : le couple), du rang « haut » au rang « bas »
    for (let l = 0; l < nL; l++) {
      if (!lN[l]) continue; const a = lA[l], c = nCarte[a], rb = lRb[l]; lCroise[l] = 0; lBy[l] = yRang[rb - rMin] - 18 - lVoie[l] * 13;
      if (a < 0) { lSy[l] = lBy[l]; lSx[l] = lX0[l]; } else { lSy[l] = lMeme[l] && nX[a] !== nX[lB[l]] ? yRang[cR[c] - rMin] + nOy[a] + HAUT_DIRECT / 2 : yRang[cR[c] - rMin] + cDy[c] + cH[c]; segments.push(lSx[l], l, -1, cR[c] - 1, rb); }
      for (let e = lE0[l]; e < lE0[l + 1]; e++) if (eVif[e]) segments.push(eX[e], l, e, rb, cR[nCarte[eN[e]]]);
    }
    // Là où un fil doit quand même en passer un autre, le fil horizontal s'interrompt : on voit lequel continue.
    croisements = 0; ponts = []; const etages = Array.from({ length: nR }, () => []); for (const k of trierSegments(segments)) for (let r = Math.min(segments[k + 3], rMax); r >= segments[k + 4]; r--) etages[r - rMin].push(k);
    for (let l = 0; l < nL; l++) {
      lPonts[l] = ponts.length; if (!lN[l] || lX1[l] - lX0[l] <= 1) continue; const t = etages[lRb[l] - rMin], fin = lX1[l] - 0.5, by = lBy[l]; let a = 0, b = t.length; while (a < b) { const m = (a + b) >> 1; if (segments[t[m]] > lX0[l] + 0.5) b = m; else a = m + 1; }
      for (; a < t.length && segments[t[a]] < fin; a++) { const k = t[a], o = segments[k + 1], e = segments[k + 2]; if (o === l || !(e < 0 ? by > lSy[o] && (by < lBy[o] || (by === lBy[o] && lX1[o] - lX0[o] < 1)) : /* un fil tout droit n'a pas de coude */ by > lBy[o] && by < yRang[cR[nCarte[eN[e]]] - rMin] + nOy[eN[e]])) continue;
        if (ponts.length === lPonts[l] || ponts.at(-1) !== segments[k]) { ponts.push(segments[k]); lCroise[o]++; croisements++; } }
    }
    lPonts[nL] = ponts.length;
  }
  let eloignement = 0, interrompus = 0; const coince = new Map(); // coince : les unions dont un fil en croise un autre, ou s'étire, et combien
  for (let l = 0; l < nL; l++) if (lN[l]) {
    let s = 0; for (let e = lE0[l]; e < lE0[l + 1]; e++) if (eVif[e]) s += etirement(e, l);
    if (lA[l] >= 0) eloignement += s; const coupe = lPonts[l + 1] > lPonts[l]; if (coupe) interrompus++; if (coupe || lCroise[l] || s) coince.set(foyers[l].u.id, lPonts[l + 1] - lPonts[l] + lCroise[l] + s / 800);
  }
  const tetes = suite.map((b) => cTete[b.cartes[0]]);
  const d = {
    essai: { choix, coupes, depuis, tours, milieux: auMilieu }, x0, x1, y0: 0, y1: y, centre, mode, croisements, eloignement, coince, couples, choix, ordre, coupes: new Set(renvois.map((x) => x.cle)),
    get places() { return (this.vues ||= new Map(tetes.map((n, i) => [ids[n], decalages[i]]))); }, // où chaque bloc a glissé : le départ de l'essai suivant
    note: croisements * 3000 + (vaste ? 6500 * interrompus : 0) + cout(eloignement, renvois.length),
  };
  if (leger) return d;

  // Et maintenant le dessin : les fiches, les fils, les générations.
  const pos = new Map(), fiches = new Array(N), parRang = new Map(), cartes = [];
  suite.forEach((b, i) => { for (const k of b.cartes) {
    const r = cR[k], haut = yRang[r - rMin], de = (q) => (q < 0 ? null : q), c = { r, x: cX[k], y: haut + cDy[k], dy: cDy[k], w: cW[k], h: cH[k], gens: [], doubles: [], direct: cDirect[k] === 1, de: [de(cDe0[k]), de(cDe1[k])], bouts: [ids[cQ0[k]], ids[cQ1[k]]] };
    for (let n = cTete[k]; n >= 0; n = nSuite[n]) { const g = fiches[n] = { id: ids[n], h: nH[n], dx: nDx[n], x: nX[n], y: haut + nOy[n], w: LARGE, oy: nOy[n], c, b: i }; c.gens.push(g); pos.set(g.id, g); }
    c.doubles = (doubles.get(k) || []).map((q) => ({ id: ids[q.n], de: ids[q.de], x: c.x - c.w / 2 + q.dx, y: c.y + q.dy, w: LARGE, h: HAUT, dx: q.dx, dy: q.dy, c })); // la place de chaque double
    cartes.push(c); if (!parRang.has(r)) parRang.set(r, []); parRang.get(r).push(c);
  } });
  const rangs = []; for (let r = rMax; r >= rMin; r--) if (parRang.has(r)) rangs.push({ r, y: yRang[r - rMin], h: hauts[r - rMin], avant: avantRang[r - rMin], gens: parRang.get(r).flatMap((c) => c.gens.map((g) => g.id)) });
  const parentsDe = (l) => [lA[l], lB[l]].filter((q) => q >= 0).map((q) => ids[q]), liens = [];
  for (let l = 0; l < nL; l++) if (lN[l]) {
    const a = fiches[lA[l]] || null, b = fiches[lB[l]] || null, es = []; for (let e = lE0[l]; e < lE0[l + 1]; e++) if (eVif[e]) { const g = fiches[eN[e]]; es.push({ id: g.id, g, x: eX[e], y: g.y }); }
    liens.push({ u: foyers[l].u, ps: parentsDe(l), r: lR[l], sx: lSx[l], a, b, meme: lMeme[l] === 1, es, x0: lX0[l], x1: lX1[l], rb: lRb[l], voie: lVoie[l], sy: lSy[l], by: lBy[l], ponts: ponts.slice(lPonts[l], lPonts[l + 1]), croise: lCroise[l] });
  }
  const ailleurs = new Map();
  for (const c of cartes) for (const q of c.doubles) {
    const cle = T.cle(num.get(q.de), num.get(q.id));
    if (!ailleurs.has(cle)) ailleurs.set(cle, { u: P.get(q.de).unions.find((u) => conjointDe(u, q.de) === q.id), id: q.de, vers: [q.id], g: pos.get(q.de), o: pos.get(q.id), noce: true });
  }
  return Object.assign(d, { cartes, pos, liens, rangs, decalages, renvois: renvois.map(({ l, e, o }) => ({ u: foyers[l].u, id: ids[eN[e]], vers: parentsDe(l), g: fiches[eN[e]], o: fiches[lA[l] < 0 ? o : lA[l]] })), noces: [...ailleurs.values()], tires: new Set(loins.map((t) => cle(ty.de[t], ty.l[t]))) });
}
// Les traits verticaux de gauche à droite, à égalité dans l'ordre où ils viennent. Cinq nombres par trait ; rend où chacun commence.
function trierSegments(s) {
  const n = s.length / 5, cles = tampon('cles', Float64Array, n, null).subarray(0, n), r = new Array(n); for (let k = 0; k < n; k++) cles[k] = Math.floor(s[5 * k] * 256) * 2 ** 20 + k;
  cles.sort(); for (let k = 0; k < n; k++) { const i = (cles[k] - Math.floor(cles[k] / 2 ** 20) * 2 ** 20) * 5, x = s[i]; let j = k; while (j && (s[r[j - 1]] > x || (s[r[j - 1]] === x && r[j - 1] > i))) { r[j] = r[j - 1]; j--; } r[j] = i; }
  return r;
}

/* ---------- Noms écrits sur la carte quand on est loin ---------- */

function pays(d) {
  const vus = new Set(), r = [];
  for (const id of d.pos.keys()) {
    const nom = P.get(id).nom; if (!nom || vus.has(id)) continue;
    const gr = [], pile = [id]; vus.add(id);
    while (pile.length) {
      const p = P.get(pile.pop()); gr.push(p.id);
      for (const v of [...p.parents, ...enfantsDe(p.id), ...(p.famille?.enfants || [])]) if (!vus.has(v) && d.pos.has(v) && P.get(v).nom === nom) { vus.add(v); pile.push(v); }
    }
    const xs = gr.map((x) => d.pos.get(x)), mx = d3.median(xs, (g) => g.x) + LARGE / 2, tete = xs.reduce((a, b) => (Math.abs(b.x + LARGE / 2 - mx) + b.y * 0.2 < Math.abs(a.x + LARGE / 2 - mx) + a.y * 0.2 ? b : a));
    r.push({ nom, n: gr.length, gens: gr, x: tete.x + LARGE / 2, y: tete.y + tete.h / 2, haut: tete.c.y, id: tete.id });
  }
  return r.sort((a, b) => b.n - a.n);
}

/* ---------- Dessin ---------- */

// Ce fil est-il sur le chemin allumé ? 2 : sur le plus court, 1 : sur un autre, 0 : non. Sans liste de liens, ses deux bouts allumés suffisent.
const surFil = (t, id, ps) => (!t.has(id) ? 0 : !ps.length ? 2 : t.liens ? Math.max(...ps.map((p) => t.liens.get(`${id}>${p}`) || 0)) : ps.some((p) => t.has(p)) ? 2 : 0);

// Le pointillé qui relie deux personnes dessinées loin l'une de l'autre : ses deux bouts et ses deux poignées. Il part de l'enfant, ou d'un conjoint.
function courbeDe(q, marque) {
  const double = q.noce && marque?.double;
  const g = double?.de === q.g.id && double.id === q.o.id ? double : q.g;
  const o = double?.de === q.o.id && double.id === q.g.id ? double : q.o;
  const x0 = g.x + g.w / 2, y0 = q.noce ? g.y + g.h / 2 : g.c.y, x1 = o.x + o.w / 2, y1 = q.noce ? o.y + o.h / 2 : o.c.y + o.c.h, h = Math.max(60, Math.min(400, Math.abs(x1 - x0) * 0.06));
  return [x0, y0, x0, y0 - h, x1, y1 + (q.noce ? -h : h), x1, y1];
}

class Monde {
  constructor(toile, { cliquer, survoler, bouger, chemin }) {
    Object.assign(this, { toile, cliquer, bouger, d: null, v: { x: 0, y: 0, k: 1 }, marges: { h: 0, b: 0, g: 0, d: 0 }, niveau: 2, chemins: new Map(), choisi: null, trace: null, repere: null, nom: null, survol: null, lienSurvol: null, sombre: false, marqueSurvol: null, mesures: new Map(), opt: { noms: 'complet', epouse: false, dates: true, pays: true, generations: true } });
    this.c = toile.getContext('2d');
    // Survol : la personne ou le nom visé grossit un peu, et son chemin jusqu'à « moi » se dessine par-dessus.
    Object.assign(this, { chemin, traces: new Map(), survolNom: null, grandi: new Map(), calme: matchMedia('(prefers-reduced-motion: reduce)') });
    this.zoom = d3.zoom().scaleExtent([0.02, 2.6]).clickDistance(6)
      .wheelDelta((e) => -e.deltaY * (e.deltaMode === 1 ? 0.05 : e.deltaMode ? 1 : 0.0022) * (e.ctrlKey ? 5 : 1))
      .on('zoom', (e) => { this.v = e.transform; if (e.sourceEvent) this.geste = performance.now(); if (!e.sourceEvent) this.survol = this.survolNom = null; this.demander(); });
    this.sel = d3.select(toile).call(this.zoom).on('dblclick.zoom', null);
    const lieu = (e) => { const r = toile.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }; let doigt = false; // un doigt vise moins bien qu'une souris
    toile.addEventListener('pointerdown', (e) => { doigt = e.pointerType !== 'mouse'; });
    this.sel.on('click', (e) => { if (!e.defaultPrevented && !this.attente) cliquer(this.sous(...lieu(e), doigt), lieu(e), doigt); });
    toile.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || e.buttons) { if (e.pointerType === 'mouse') this.viser(); survoler(null, e); return; } const q = this.sous(...lieu(e)); this.viser(q); survoler(q, e, lieu(e)); });
    toile.addEventListener('pointerleave', (e) => { this.viser(); survoler(null, e); });
  }
  viser(q = null) {
    const id = q?.id || null, nom = (!id && q?.nom) || null, m = q?.marque || null, lien = q?.lien || null, detour = q?.detour || null;
    if (id === this.survol && nom === this.survolNom && lien === this.lienSurvol && m === this.marqueSurvol && detour === this.detourSurvol) return;
    Object.assign(this, { survol: id, survolNom: nom, lienSurvol: lien, marqueSurvol: m, detourSurvol: detour }); this.demander();
  }
  cheminDe(id) { // calculé une fois par personne, jusqu'au prochain changement de point de vue
    if (!this.traces.has(id)) this.traces.set(id, this.chemin(id));
    return this.traces.get(id);
  }
  grandir() { // 120 ms pour grossir, autant pour revenir
    const vises = [this.survol, this.survolNom && `nom:${this.survolNom}`].filter(Boolean), t = performance.now(), pas = this.calme.matches ? 1 : Math.min(40, t - (this.tic ?? t - 16)) / 120;
    for (const x of vises) if (!this.grandi.has(x)) this.grandi.set(x, 0);
    let bouge = false;
    for (const [x, p] of this.grandi) {
      const but = vises.includes(x) ? 1 : 0, q = but ? Math.min(1, p + pas) : Math.max(0, p - pas);
      if (q) this.grandi.set(x, q); else this.grandi.delete(x);
      if (q !== but) bouge = true;
    }
    this.tic = bouge ? t : null; if (bouge) this.demander();
  }
  mesurer() {
    const { clientWidth: l, clientHeight: h } = this.toile, d = Math.min(3, devicePixelRatio || 1, Math.sqrt((TACTILE.matches ? 6e6 : 16e6) / Math.max(1, l * h))); // net, sans dépasser ce qu'un téléphone accepte pour une image
    if (!l || !h) return false;
    if (this.l !== l || this.h !== h || this.dpr !== d) { Object.assign(this, { l, h, dpr: d }); this.toile.width = l * d; this.toile.height = h * d; }
    this.borner(); this.demander(); return true;
  }
  borner() {
    if (!this.d || !this.l) return; const k = this.cadre([this.d.x0, this.d.y0, this.d.x1, this.d.y1], 9).k, m = 0.45 / k;
    this.kTout = k; this.zoom.scaleExtent([k * 0.7, 2.6]).extent([[0, 0], [this.l, this.h]]).translateExtent([[this.d.x0 - this.l * m, this.d.y0 - this.h * m], [this.d.x1 + this.l * m, this.d.y1 + this.h * m]]);
  }
  cadre([x0, y0, x1, y1], kMax = 1.15) {
    const m = this.marges, W = Math.max(60, this.l - m.g - m.d), H = Math.max(60, this.h - m.h - m.b), k = Math.min(kMax, W / Math.max(1, x1 - x0), H / Math.max(1, y1 - y0));
    return d3.zoomIdentity.translate(m.g + W / 2 - k * (x0 + x1) / 2, m.h + H / 2 - k * (y0 + y1) / 2).scale(k);
  }
  aller(t, ms = 650) {
    if (!this.l) return; this.but = { k: t.k, fin: performance.now() + ms };
    if (this.attente) { this.but.fin = Infinity; const c = [(this.l / 2 - t.x) / t.k, (this.h / 2 - t.y) / t.k], g = d3.least(this.d.pos.values(), (q) => Math.hypot(q.x - c[0], q.y - c[1])); this.attente.suite = () => { const n = this.d.pos.get(g?.id); this.aller(n ? d3.zoomIdentity.translate(t.x - (n.x - g.x) * t.k, t.y - (n.y - g.y) * t.k).scale(t.k) : t, ms); }; return; } // l'arbre se range encore : on ira quand il sera là, autour de la même personne
    const s = this.sel.interrupt(); if (ms && !matchMedia('(prefers-reduced-motion: reduce)').matches) s.transition().duration(ms).ease(d3.easeCubicInOut).call(this.zoom.transform, t); else s.call(this.zoom.transform, t); }
  tout(ms) { if (!this.d) return; this.aller(this.cadre([this.d.x0, this.d.y0, this.d.x1, this.d.y1], 1.2), ms); if (this.attente) this.attente.suite = () => this.tout(ms); }
  vers(ids, ms, kMax, id = null) { // si tout ne tient pas en restant lisible, on se centre sur la personne
    const g = ids.map((x) => this.d.pos.get(x)).filter(Boolean); if (!g.length) return; const t = this.cadre([d3.min(g, (a) => a.x) - 30, d3.min(g, (a) => a.y) - 40, d3.max(g, (a) => a.x + a.w) + 30, d3.max(g, (a) => a.y + a.h) + 40], kMax), q = id && this.d.pos.get(id), lisible = 0.5;
    this.aller(q && t.k < lisible ? this.cadre([q.x + q.w / 2 - 1, q.y + q.h / 2 - 1, q.x + q.w / 2 + 1, q.y + q.h / 2 + 1], lisible) : t, ms); if (this.attente) this.attente.suite = () => this.vers(ids, ms, kMax, id);
  }
  grossir(f) { if (this.attente) return; // vers la personne la plus proche du centre, pour ne jamais finir dans le vide
    const { x, y, k } = this.v, c = [this.l / 2, this.h / 2], g = this.d.pos.get(this.choisi) || d3.least(this.d.pos.values(), (q) => Math.hypot(x + (q.x + q.w / 2) * k - c[0], y + (q.y + q.h / 2) * k - c[1]));
    const p = f > 1 && g ? [x + (g.x + g.w / 2) * k, y + (g.y + g.h / 2) * k] : c, dedans = p[0] > 0 && p[0] < this.l && p[1] > this.marges.h && p[1] < this.h - this.marges.b;
    if (dedans) this.sel.interrupt().transition().duration(260).call(this.zoom.scaleBy, f, p); else this.aller(d3.zoomIdentity.translate(c[0], c[1]).scale(Math.min(2.6, k * f)).translate(-g.x - g.w / 2, -g.y - g.h / 2), 400);
  }
  kVise() { return this.but && performance.now() < this.but.fin ? this.but.k : this.v.k; } // l'échelle où mène le mouvement en cours
  // Une ébauche dit qui est là, le temps que l'arbre se range ailleurs : on ne la dessine pas, l'ancien arbre reste à l'écran. « arriver » : le vrai est prêt.
  annoncer(d, anime, ancre) { this.attente = { ancien: this.attente ? this.attente.ancien : this.d, anime, ancre, suite: this.attente?.suite ?? null }; this.d = d; this.borner(); }
  arriver(d, avant) { const { anime, ancre, suite } = this.attente; this.montrer(d, anime, ancre); avant(); suite?.(); }
  montrer(d, anime = true, ancre = null) { // les personnes glissent de leur ancienne place à la nouvelle ; « ancre » ne bouge pas à l'écran
    if (this.attente) { this.d = this.attente.ancien; this.attente = this.but = null; }
    const avant = this.d && anime && !matchMedia('(prefers-reduced-motion: reduce)').matches ? new Map([...this.d.pos].map(([id, g]) => [id, this.place?.(g) || [g.x, g.y]])) : null;
    const o = this.d?.pos.get(ancre), n = d.pos.get(ancre), [ox, oy] = avant?.get(ancre) || [o?.x, o?.y];
    this.d = d; this.pays = pays(d); this.avant = avant; this.debut = avant ? performance.now() : 0; this.borner(); this.demander();
    if (!o || !n) return; const dx = n.x - ox, dy = n.y - oy, { x, y, k } = this.v; if (avant) for (const p of avant.values()) { p[0] += dx; p[1] += dy; }
    this.but = null; this.sel.interrupt().call(this.zoom.transform, d3.zoomIdentity.translate(x - dx * k, y - dy * k).scale(k));
  }
  demander() { if (!this.image) this.image = requestAnimationFrame(() => { this.image = 0; if (!this.cachee?.()) this.dessiner(); }); } // une autre page est ouverte : rien à dessiner
  trouver(px, py, tolerance = 5, nomDevant = false) {
    if (!this.d || this.attente) return null; const bord = Math.max(3, tolerance - 6), z = this.zones?.find((q) => px > q.x0 - bord && px < q.x1 + bord && py > q.y0 - bord && py < q.y1 + bord); if (z) return z.id ? this.d.pos.get(z.id) : z;
    const ecrit = this.etiquettes?.find((e) => px > e.x0 && px < e.x1 && py > e.y0 && py < e.y1); if (nomDevant && ecrit) return ecrit; /* à la souris, le nom écrit par-dessus les fiches l'emporte */ const { x, y, k } = this.v, wx = (px - x) / k, wy = (py - y) / k, marge = tolerance / k;
    let m = null, dm = marge;
    for (const g of this.d.pos.values()) { const dx = Math.max(g.x - wx, 0, wx - g.x - g.w), dy = Math.max(g.y - wy, 0, wy - g.y - g.h), e = Math.hypot(dx, dy); if (e === 0) return g; if (e < dm) { dm = e; m = g; } }
    return m || ecrit || null;
  }
  sous(px, py, doigt = false) { // ce qu'on vise : quelqu'un, un nom ou une marque, un pointillé, un fil
    const q = this.trouver(px, py, doigt ? 16 : 5, !doigt); if (q) return q;
    const detour = this.trouverDetour(px, py, doigt ? 14 : 7); if (detour) return detour; const lien = this.trouverLien(px, py, doigt ? 14 : 6); return lien ? { lien } : null;
  }
  trouverDetour(px, py, tolerance) { // et le bout où il mène : celui qu'on ne voit pas, sinon le plus loin du doigt
    const { x, y, k } = this.v; let m = null, dm = tolerance; const ecran = (a, b) => [x + a * k, y + b * k];
    for (const q of this.detours || []) {
      const [a, b, c1, d1, c2, d2, e, f] = courbeDe(q, this.marqueSurvol); let p = ecran(a, b); const pas = Math.max(12, Math.min(160, Math.ceil(Math.abs(e - a) * k / 40)));
      for (let i = 1; i <= pas; i++) { const t = i / pas, u = 1 - t, n = ecran(u ** 3 * a + 3 * u * u * t * c1 + 3 * u * t * t * c2 + t ** 3 * e, u ** 3 * b + 3 * u * u * t * d1 + 3 * u * t * t * d2 + t ** 3 * f);
        const vx = n[0] - p[0], vy = n[1] - p[1], w = Math.max(0, Math.min(1, ((px - p[0]) * vx + (py - p[1]) * vy) / (vx * vx + vy * vy || 1))), g = Math.hypot(p[0] + w * vx - px, p[1] + w * vy - py); if (g < dm) { dm = g; m = { detour: q, bouts: [ecran(a, b), ecran(e, f)] }; } p = n; }
    }
    if (!m) return null; const [enfant, parent] = m.bouts, vu = ([X, Y]) => X > 0 && X < this.l && Y > this.marges.h && Y < this.h - this.marges.b, loin = ([X, Y]) => Math.hypot(X - px, Y - py), versParent = vu(parent) === vu(enfant) ? loin(parent) > loin(enfant) : !vu(parent);
    return { detour: m.detour, but: versParent ? m.detour.vers.find((v) => this.d.pos.has(v)) || m.detour.o.id : m.detour.id };
  }
  signaler(id) { this.signal = { id, t: performance.now() }; this.demander(); } // un cercle qui s'ouvre autour de la personne où l'on arrive
  trouverLien(px, py, tolerance = 6) { // le fil sous la souris
    if (!this.d || this.attente) return null; const { x, y, k } = this.v, wx = (px - x) / k, wy = (py - y) / k; let m = null, dm = tolerance / k;
    const v = (l, X, a, b) => { const e = Math.hypot(X - wx, Math.max(Math.min(a, b) - wy, 0, wy - Math.max(a, b))); if (e < dm) { dm = e; m = l; } };
    for (const l of this.d.liens) { v(l, l.sx, l.sy, l.by); for (const e of l.es) v(l, e.x, l.by, e.y); const e = Math.hypot(Math.max(l.x0 - wx, 0, wx - l.x1), l.by - wy); if (e < dm) { dm = e; m = l; } }
    return m;
  }
  intitule(p) { // ce qui s'écrit sur la fiche : nom de naissance, ou nom d'épouse si on le demande
    const mari = this.opt.epouse && p.sexe === 'F' && p.unions.map((u) => u.pere && u.pere !== p.id && P.get(u.pere)?.nom).filter(Boolean).at(-1);
    const pre = `${p.prenom || ''}${p.surnom ? `${p.prenom ? ' ' : ''}« ${p.surnom} »` : ''}`;
    const nom = nomAffiche(mari || p.nom) || '?', noble = this.titreDe?.(p.id);
    return noble ? [nom, noble, pre] : [nom, mari && mari !== p.nom ? `${pre}${p.nom ? `, née ${nomAffiche(p.nom)}` : ''}` : pre];
  }
  texte(c, s, max) { // coupé à la largeur, mesuré une seule fois
    const cle = `${c.font}|${s}|${Math.round(max)}`; let r = this.mesures.get(cle); if (r != null) return r;
    r = s; if (c.measureText(s).width > max) { while (r && c.measureText(`${r}…`).width > max) r = r.slice(0, -1); r = r ? `${r.trimEnd()}…` : ''; }
    if (this.mesures.size > 9000) this.mesures.clear(); this.mesures.set(cle, r); return r;
  }
  dessiner() {
    const { c, d, l, h, dpr } = this; if (!d || !l || this.attente) return;
    const { x: tx, y: ty, k } = this.v, css = getComputedStyle(document.documentElement), v = (n) => css.getPropertyValue(n).trim();
    const coul = { fond: v('--fond'), carte: v('--carte'), texte: v('--texte'), doux: v('--doux'), trait: v('--trait2'), bande: v('--bande'), accent: v('--accent'), titre: v('--titre-c') }, police = v('--police'), titrePolice = v('--titre-police');
    const teintes = new Map(), T = (id) => { const q = this.chemins.get(id), s = q?.c, d = q?.des?.length === 1 && q.des[0][0], cle = d ? `d${d.branche}.${d.sous}.${d.h}.${d.rang % 2}` : q?.mele || q?.des ? id : s == null ? '?' : s.slice(0, this.niveau); if (!teintes.has(cle)) teintes.set(cle, teinteDe(q, this.niveau, this.sombre)); return teintes.get(cle); };
    const deux = (id) => melange(this.chemins.get(id), this.niveau)?.map(([s, v]) => [teinte(s, this.niveau, this.sombre), v]); // les teintes de qui tient de deux branches
    const a = this.avant ? Math.min(1, (performance.now() - this.debut) / 700) : 1, e = 1 - (1 - a) ** 3;
    const place = this.place = (g) => { const o = a < 1 && this.avant?.get(g.id); return o ? [o[0] + (g.x - o[0]) * e, o[1] + (g.y - o[1]) * e] : [g.x, g.y]; };
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = coul.fond; c.fillRect(0, 0, l, h);
    for (const r of d.rangs) if (r.r % 2) { const y = ty + (r.y - r.avant) * k, H = (r.h + r.avant) * k; if (y < h && y + H > 0) { c.fillStyle = coul.bande; c.fillRect(0, y, l, H); } }
    c.translate(tx, ty); c.scale(k, k);
    const vx0 = -tx / k, vx1 = (l - tx) / k, vy0 = -ty / k, vy1 = (h - ty) / k;
    const eclaire = this.trace ? (id) => this.trace.has(id) : this.nom ? (id) => porteNom(P.get(id), this.nom, this.seul) : this.repere ? (id) => this.repere.has(id) : null;
    this.grandir();
    const suivi = this.survol && this.survol !== this.choisi ? this.cheminDe(this.survol) : null, filsSuivis = [];
    // Les fils : jamais plus fins qu'un pixel, jamais supprimés parce que leurs bouts sont hors de l'écran.
    c.lineJoin = 'round';
    const trou = Math.max(7, 4.5 / k);
    const fil = (q, x) => { c.moveTo(q.sx, q.sy); if (x.y > q.sy) {
      c.lineTo(q.sx, q.by); const sens = x.x > q.sx ? 1 : -1; // le fil horizontal s'interrompt sous celui qu'il croise
      for (const p of q.ponts.filter((p) => (p - q.sx) * sens > trou && (x.x - p) * sens > trou).sort((m, n) => (m - n) * sens)) { c.lineTo(p - sens * trou, q.by); c.moveTo(p + sens * trou, q.by); }
      c.lineTo(x.x, q.by); c.lineTo(x.x, x.y); } else c.bezierCurveTo(q.sx, q.sy + 60, x.x, x.y - 60, x.x, x.y); };
    const eveil = this.eveil, eveille = eveil?.avancer(d.pos.keys()); // époque : un fil n'a sa couleur qu'une fois l'enfant né
    const passes = [[], [], [], []]; // éteints, lignée directe, autres chemins, chemin le plus court
    for (const q of d.liens) {
      if (Math.max(q.x1, q.sx) < vx0 || Math.min(q.x0, q.sx) > vx1) continue;
      if (Math.max(q.by, q.sy, ...q.es.map((x) => x.y)) < vy0 || Math.min(q.by, q.sy, ...q.es.map((x) => x.y)) > vy1) continue;
      for (const x of q.es) { const dir = q.ps.length && ['direct', 'moi'].includes(this.chemins.get(x.id)?.role), sur = this.trace ? surFil(this.trace, x.id, q.ps) : 0; passes[sur ? 1 + sur : dir ? 1 : 0].push([q, x]); const vu = suivi ? surFil(suivi, x.id, q.ps) : 0; if (vu) filsSuivis.push([q, x, vu]); }
    }
    const detours = [], detoursSuivis = [], detoursAutres = []; // le chemin passe par un lien qui n'a pas de fil : on le trace en pointillé
    const surDetour = (t, q) => { const v = q.vers.length ? q.vers : [q.o.id]; return !t.has(q.id) || !v.some((x) => t.has(x)) ? 0 : q.noce || !t.liens || !q.vers.length ? 2 : surFil(t, q.id, v); };
    const siens = (id, q) => id && (q.id === id || q.vers.includes(id)); // ses parents ou ses enfants dessinés ailleurs : on les relie dès qu'on regarde quelqu'un
    for (const q of [...d.renvois, ...d.noces]) { if (!q.o) continue; const n = this.trace ? surDetour(this.trace, q) : 0; if (n || siens(this.choisi, q)) (n > 1 ? detours : detoursAutres).push(q); if (q === this.detourSurvol || siens(this.survol, q) || (suivi && surDetour(suivi, q))) detoursSuivis.push(q); }
    if (this.marqueSurvol?.type === 'ailleurs') { const m = this.marqueSurvol; detoursSuivis.push(...[...d.renvois, ...d.noces].filter((q) => q.o && (m.double ? q.noce && ((q.id === m.but && q.vers[0] === m.ids[0]) || (q.id === m.ids[0] && q.vers[0] === m.but)) : m.ids.includes(q.id)))); }
    this.detours = a < 1 ? [] : [...new Set([...detours, ...detoursAutres, ...detoursSuivis])];
    const pointiller = (qs, coulr, w, fort = 1) => { if (!qs.length || a < 1) return; c.beginPath(); for (const q of qs) { const [x0, y0, x1, y1, x2, y2, x3, y3] = courbeDe(q, this.marqueSurvol); c.moveTo(x0, y0); c.bezierCurveTo(x1, y1, x2, y2, x3, y3); }
      c.setLineDash([]); c.globalAlpha = 0.85; c.strokeStyle = coul.fond; c.lineWidth = w + Math.max(3, 3 / k); c.stroke(); c.globalAlpha = fort; c.setLineDash([Math.max(7, 6 / k), Math.max(5, 4 / k)]); c.strokeStyle = coulr; c.lineWidth = w; c.stroke(); c.setLineDash([]); };
    // Le fil peint jusqu'où il en est, à partir des parents ; rend le bout, pour y poser un point.
    const filJusqua = (q, x, p) => {
      c.moveTo(q.sx, q.sy); if (x.y <= q.sy) { const m = (u, v) => u + (v - u) * p, X = [q.sx, q.sx, x.x, x.x], Y = [q.sy, q.sy + 60, x.y - 60, x.y], f = (l) => { const [a0, a1, a2, a3] = l, b0 = m(a0, a1), b1 = m(a1, a2), b2 = m(a2, a3), d0 = m(b0, b1); return [b0, d0, m(d0, m(b1, b2))]; }, [x1, x2, x3] = f(X), [y1, y2, y3] = f(Y); c.bezierCurveTo(x1, y1, x2, y2, x3, y3); return [x3, y3]; }
      const H = Math.abs(x.x - q.sx), sens = x.x > q.sx ? 1 : -1; let r = p * (q.by - q.sy + H + x.y - q.by); if (r <= q.by - q.sy) { c.lineTo(q.sx, q.sy + r); return [q.sx, q.sy + r]; }
      c.lineTo(q.sx, q.by); r -= q.by - q.sy; const X = q.sx + sens * Math.min(r, H);
      for (const o of q.ponts.filter((o) => (o - q.sx) * sens > trou && (x.x - o) * sens > trou && (X - o) * sens > -trou).sort((m, n) => (m - n) * sens)) { c.lineTo(o - sens * trou, q.by); c.moveTo((X - o) * sens > trou ? o + sens * trou : X, q.by); }
      c.lineTo(X, q.by); if (r <= H) return [X, q.by]; c.lineTo(x.x, q.by + r - H); return [x.x, q.by + r - H];
    };
    if (eveil) { // d'abord tous les fils en gris, l'arbre entier se devine ; les couleurs viennent par-dessus
      c.beginPath(); for (const i of [0, 1]) for (const [q, x] of passes[i]) if (eveil.de(x.id) < 1) fil(q, x); c.globalAlpha = (eclaire ? 0.35 : 0.8) * (a < 1 ? e : 1); c.strokeStyle = coul.trait; c.lineWidth = Math.max(1 / k, 1.3); c.stroke();
    }
    passes.forEach((ps, i) => {
      if (eveil && i < 2) ps = ps.filter(([, x]) => eveil.de(x.id) > 0);
      const w = Math.max([1, 1.9, 1.9, 2.6][i] / k, [1.3, 2.4, 2.3, 3.2][i]), al = (i < 2 && eclaire ? 0.22 : [0.75, 1, 0.55, 1][i]) * (a < 1 ? e : 1);
      const lots = d3.group(ps, ([, x]) => (i > 1 ? 'x' : rgba(T(x.id), 1)));
      for (const [cle, lot] of lots) { const bouts = []; c.beginPath(); for (const [q, x] of lot) { const p = eveil && i < 2 ? eveil.de(x.id) : 1; if (p < 1) bouts.push(filJusqua(q, x, p)); else fil(q, x); } if (i > 1) { c.strokeStyle = coul.fond; c.lineWidth = w + Math.max(3, 3 / k) ; c.globalAlpha = a < 1 ? e * 0.8 : 0.8; c.stroke(); } c.globalAlpha = al; c.strokeStyle = i > 1 ? coul.texte : cle; c.lineWidth = w; c.stroke();
        if (bouts.length) { const r = w * (i ? 1.1 : 0.9); c.beginPath(); for (const [x, y] of bouts) { c.moveTo(x + r, y); c.arc(x, y, r, 0, 7); } c.fillStyle = cle; c.globalAlpha = Math.min(1, al * 1.3); c.fill(); } }
    });
    if (this.lienSurvol && a === 1) { c.beginPath(); for (const x of this.lienSurvol.es) fil(this.lienSurvol, x); c.globalAlpha = 1; c.strokeStyle = coul.texte; c.lineWidth = Math.max(3 / k, 3); c.stroke(); }
    for (const fort of [1, 2]) { // au survol aussi : les autres chemins d'abord, plus légers, puis le plus court
      const lot = filsSuivis.filter((f) => f[2] === fort); if (!lot.length) continue;
      const w = fort > 1 ? Math.max(2.8 / k, 3.4) : Math.max(1.9 / k, 2.3); c.globalAlpha = 1; c.beginPath(); for (const [q, x] of lot) fil(q, x); c.strokeStyle = coul.fond; c.lineWidth = w + Math.max(3, 3 / k); c.stroke(); c.globalAlpha = fort > 1 ? 1 : 0.6; c.strokeStyle = coul.accent; c.lineWidth = w; c.stroke(); }
    pointiller(detoursAutres, coul.texte, Math.max(1.8 / k, 2.2), 0.55); pointiller(detours, coul.texte, Math.max(2.4 / k, 3)); pointiller(detoursSuivis, coul.accent, Math.max(2.4 / k, 3));
    c.globalAlpha = 1;
    // Les personnes : pastille pleine de loin, nom, puis fiche. Elles restent visibles à tous les niveaux.
    const pres = Math.min(1, Math.max(0, (k - 0.26) / 0.24)), O = this.opt, visibles = [];
    for (const g of d.pos.values()) { const [x, y] = place(g); if (x > vx1 || x + g.w < vx0 || y > vy1 || y + g.h < vy0) continue; visibles.push([g, x, y]); }
    this.vide = !visibles.length; c.textBaseline = 'middle'; c.textAlign = 'left';
    const vignettes = window.Maisons?.vignettes(this.toile.parentElement, l, h);
    const fiche = (g, x, y, grand = 0, m0 = null) => {
      const { role } = this.chemins.get(g.id) || { role: 'allie' }, t = T(g.id), p = P.get(g.id), ts = deux(g.id), dbl = g.double, vif = (!eclaire || eclaire(g.id)) && (!O.personnalites || p.celebre) || g.id === this.survol || Boolean(suivi?.has(g.id)), fort = role === 'direct' || role === 'moi';
      const entree = a < 1 && !this.avant.has(g.id) ? e : 1, alpha = (vif ? 1 : 0.2) * entree * (d.liaisons?.has(g.id) && g.id !== this.survol && g.id !== this.choisi ? 0.4 : 1); c.globalAlpha = entree; // « liaisons » : là seulement pour relier ceux qu'on montre
      const loin = fort ? 1 : role === 'sang' ? 0.84 : 0.36, proche = role === 'moi' ? 1 : role === 'direct' ? 0.34 : role === 'sang' ? 0.17 : 0.05, plein = loin + (proche - loin) * pres;
      const ep = this.epoque?.(g.id), dresse = () => c.setLineDash(ep?.estime ? [Math.max(5, 4 / k), Math.max(3.5, 2.6 / k)] : []); // époque : en vie, mort, pas encore né ou inconnu
      const r = k < 0.2 ? 5 : 7, solo = !dbl && g.c.gens.length === 1,
        peindre = (al) => { if (!ts) return rgba(t, al); const G = c.createLinearGradient(x, 0, x + g.w, 0); let u = 0; for (const [q, v] of ts) { G.addColorStop(Math.min(1, u + v * 0.3), rgba(q, al)); G.addColorStop(Math.min(1, u + v * 0.7), rgba(q, al)); u += v; } return G; }, // de deux branches : d'une couleur à l'autre, celle du père d'abord
        plus = grand && k < 0.3 ? grand * Math.max(0, 3 / k - g.h * 0.04) : 0; // de très loin, la fiche n'est qu'un trait : on l'épaissit
      c.beginPath(); c.roundRect(x + 1 - plus, y + (solo ? 0 : 0.5) - plus, g.w - 2 + 2 * plus, g.h - (solo ? 0 : 1) + 2 * plus, r);
      if (grand) { c.shadowColor = `rgba(0,0,0,${(this.sombre ? 0.6 : 0.24) * grand})`; c.shadowBlur = 14 * dpr * grand; c.shadowOffsetY = 4 * dpr * grand; }
      c.fillStyle = vif && ep?.etat !== 0 ? coul.carte : coul.fond; c.fill(); c.shadowColor = 'transparent';
      const voile = !ep || ep.etat === 1 ? 1 : ep.etat === 2 ? 0.3 : ep.etat === 0 ? 0.3 : 0.7; const ne = eveil && ep?.etat > 0 ? 0.25 + 0.75 * eveil.de(g.id) : 1; c.globalAlpha = alpha * voile * ne; // la fiche s'éclaire quand son fil l'atteint ; les morts pâlissent, ceux à naître ne sont qu'un contour
      if (ep?.etat === 0) { dresse(); c.strokeStyle = coul.doux; c.lineWidth = Math.max(1, 0.8 / k); c.stroke(); c.setLineDash([]); if (g.id !== this.choisi && g.id !== this.survol) return; }
      else if (ep?.etat !== -1) { c.fillStyle = peindre((ep?.etat === 1 ? Math.max(plein, 0.3) : plein) * (dbl ? 0.45 : 1)); c.fill(); }
      if (dbl) { c.setLineDash([Math.max(5, 3.5 / k), Math.max(3.5, 2.5 / k)]); c.strokeStyle = m0 === this.marqueSurvol ? coul.accent : peindre(1); c.lineWidth = Math.max(1.5, 1.1 / k); c.stroke(); c.setLineDash([]); }
      else if (pres > 0 || ep?.estime) { c.strokeStyle = ep?.etat === -1 ? coul.doux : peindre((fort ? 0.95 : role === 'sang' ? 0.75 : 0.45) * (ep?.estime ? Math.max(0.7, pres) : pres)); c.lineWidth = Math.max(fort ? 1.6 : 1, 0.8 / k); dresse(); c.stroke(); c.setLineDash([]); }
      if (g.id === this.choisi || (this.repere && !this.trace && this.repere.has(g.id) && k > 0.3) || this.lienSurvol?.ps.includes(g.id) || this.lienSurvol?.es.some((x) => x.id === g.id)) { c.strokeStyle = coul.texte; c.lineWidth = Math.max(2.4, 2.2 / k); c.stroke(); }
      if (g.id === this.survol && g.id !== this.choisi) { c.strokeStyle = coul.accent; c.lineWidth = Math.max(2.4, 2.2 / k); c.stroke(); }
      const ecu = O.blasons && ecuPeint(p.nom), tailleEcu = ecu ? Math.min(g.h - 6, k < 0.3 ? g.h : 28) : 0;
      if (ecu) peindreEcu(c, ecu, k < 0.3 ? x + g.w / 2 : x + 5 + tailleEcu / 2, y + g.h / 2, tailleEcu);
      if (k < 0.3) return;
      const encre = role === 'moi' ? coul.fond : coul.texte, pale = role === 'moi' ? coul.fond : coul.doux, my = y + g.h / 2, [nom, pre, prenom] = this.intitule(p); let X = x + 9 + tailleEcu, L = g.w - 18 - tailleEcu; c.fillStyle = encre;
      const siennes = vignettes && k >= 0.45 ? Maisons.toutes(g.id) : null, maison = siennes?.[0];
      if (maison) { // toutes côte à côte si le nom tient encore à côté, sinon la principale et « +2 »
        const cote = Math.min(28, g.h - 10), n = siennes.length; c.font = `600 ${Math.max(12.5, Math.min(16.5, 11.5 / k))}px ${police}`; // le corps du nom, tel qu'il s'écrira plus bas
        const toutes = n > 1 && n <= 4 && n * (cote + 3) + 4 + Math.max(c.measureText(nom).width, c.measureText(pre).width) <= L;
        for (let i = 0; i < (toutes ? n : 1); i++) { vignettes.poser(siennes[i], tx + k * (X + cote / 2), ty + k * my, cote * k, c.globalAlpha, g.id, !toutes && n > 1 ? siennes : null); X += cote + (toutes && i < n - 1 ? 3 : 5); L -= cote + (toutes && i < n - 1 ? 3 : 5); }
        if (!toutes && n > 1) { X += 4; L -= 4; } c.fillStyle = encre;
      }
      const image = !maison && !ecu && k >= 0.45 && this.vignette?.(p); // la photo, en rond à gauche, quand le nom tient encore à côté
      if (image) { c.font = `600 13px ${police}`; const d = g.h - 8, large = Math.max(c.measureText(nom).width, c.measureText(pre).width * 0.94); if (large <= L - d - 2) { c.save(); c.beginPath(); c.arc(x + 4 + d / 2, my, d / 2, 0, 7); c.clip(); c.drawImage(image, x + 4, my - d / 2, d, d); c.restore(); X += d + 2; L -= d + 2; } c.fillStyle = encre; }
      const ecrire = (s, yy, taille, gras, coulr = encre, max = L, titre = false) => { c.font = titre ? `italic ${gras ? 600 : 400} ${taille + 0.5}px ${titrePolice}` : `${gras ? 600 : 400} ${taille}px ${police}`; c.fillStyle = coulr; const v2 = this.texte(c, s, max); c.fillText(v2, X, yy); return c.measureText(v2).width; };
      const noble = Boolean(this.titreDe?.(p.id)), titre = nom, an = ep?.mot || (O.dates ? annees(p) : ''), court = ep?.mot || (O.dates ? anneeCourte(p) : ''); // en vie à l'époque : son âge à la place des dates
      // Titré d'une terre : le titre prend la place du nom, entier puis abrégé ; le prénom, et le nom si la terre ne le dit pas, viennent dessous.
      const tete = noble && this.teteDe?.(p.id), dore = role !== 'moi' && pres > 0.6 ? coul.titre : encre;
      if (k < 0.38) { if (tete) { c.font = `italic 600 22.5px ${titrePolice}`; ecrire(c.measureText(tete.long).width <= L ? tete.long : tete.court, my + 1, 22, true, dore, L, true); } else ecrire(titre, my + 1, 22, true); return; }
      const entre = (v, m, n) => Math.max(m, Math.min(n, v / k)), t1 = entre(11.5, 12.5, 16.5), t2 = entre(11, 12.5, 15), t3 = entre(10, 11, 13.5), e2 = t1 * 0.56; // nom, puis prénom et dates, à taille presque constante sur l'écran
      if (tete) {
        c.font = `italic 600 ${t1 + 0.5}px ${titrePolice}`; const mot = c.measureText(tete.long).width <= L ? tete.long : tete.court, taille = Math.min(t1, (t1 + 0.5) * L / c.measureText(mot).width - 0.6); // le caractère des titres est posé un demi-point plus grand
        if (taille >= 9) {
          let bas = [prenom, tete.nom].filter(Boolean).join(' '); c.font = `400 ${t2}px ${police}`; if (prenom && c.measureText(bas).width > L) bas = prenom; ecrire(mot, bas || an ? my - e2 : my, taille, true, dore, L, true); c.font = `400 ${t2}px ${police}`;
          const lp = c.measureText(bas).width; c.font = `400 ${t3}px ${police}`; const dates = [an, court].find((s) => s && lp + c.measureText(s).width + (bas ? 6 : 0) <= L) || '', wd = dates ? c.measureText(dates).width : 0;
          if (dates) { c.fillStyle = pale; c.fillText(dates, bas ? x + g.w - 9 - wd : X, my + e2 + 0.5); }
          if (bas) ecrire(bas, my + e2 + 0.5, t2, false, encre, L - (wd ? wd + 6 : 0));
          return;
        }
      }
      if ((O.noms === 'nom' && !noble) || !pre) { if (an) { ecrire(titre, my - e2, t1, true); ecrire(an, my + e2 + 0.5, t3, false, pale); } else ecrire(titre, my + 0.5, t1 + 1, true); return; }
      c.font = `600 ${t1}px ${police}`;
      const formes = noble && prenom && O.noms !== 'nom' ? [`${prenom} ${nom}`, `${prenom[0]}. ${nom}`, nom] : [nom];
      const complet = formes.find((mot) => c.measureText(mot).width <= L);
      if (!complet) {
        const lignes = enDeux(nom) || [nom], taille = Math.min(t1, ...lignes.map((mot) => L * t1 / c.measureText(mot).width));
        if (taille >= 8) lignes.forEach((mot, i) => ecrire(mot, my + (i - (lignes.length - 1) / 2) * taille * 1.14, taille * 0.99, true));
        else if (!ecu) ecrire(nom, my, 10, true);
        return;
      }
      ecrire(complet, my - e2, t1, true); c.font = noble ? `italic 400 ${t2 + 0.5}px ${titrePolice}` : `400 ${t2}px ${police}`; const lp = c.measureText(pre).width; c.font = `400 ${t3}px ${police}`;
      const dates = an && lp + c.measureText(an).width + 6 <= L ? an : noble && lp + c.measureText(court).width + 6 > L ? '' : court, // un titre se lit en entier avant les années
        wd = dates ? c.measureText(dates).width : 0; if (dates) { c.fillStyle = pale; c.fillText(dates, x + g.w - 9 - wd, my + e2 + 0.5); }
      ecrire(pre, my + e2 + 0.5, t2, false, noble && role !== 'moi' && pres > 0.6 ? coul.titre : encre, L - (wd ? wd + 6 : 0), noble);
    };
    const dessus = [];
    for (const m of d.marques || []) if (m.double) { const q = m.double, h0 = d.pos.get(q.de), [X, Y] = place(h0), x = X + q.x - h0.x, y = Y + q.y - h0.y; if (x > vx1 || x + q.w < vx0 || y > vy1 || y + q.h < vy0) continue; fiche({ id: q.id, w: q.w, h: q.h, c: q.c, double: q }, x, y, 0, m); }
    for (const [g, x, y] of visibles) if (this.grandi.has(g.id)) dessus.push([g, x, y]); else fiche(g, x, y);
    c.globalAlpha = 1; this.surligner?.(c, visibles, k);
    if (suivi) { c.strokeStyle = coul.accent; for (const [g, x, y] of visibles) if (g.id !== this.survol && suivi.has(g.id)) { c.lineWidth = !suivi.principal || suivi.principal.has(g.id) ? Math.max(2.4, 2.2 / k) : Math.max(1.3, 1.2 / k); c.beginPath(); c.roundRect(x + 1, y + 0.5, g.w - 2, g.h - 1, k < 0.2 ? 5 : 7); c.stroke(); } }
    for (const l2 of d.liens) if (k > 0.5 && l2.meme && l2.a.x !== l2.b.x && l2.a.c.y + HAUT > vy0 && l2.a.c.y < vy1) { // les anneaux entre deux ancêtres directs
      const mx = l2.sx, my = l2.a.y + HAUT_DIRECT; if (a < 1) break; c.beginPath(); c.arc(mx - 3, my - 2, 4.5, 0, 7); c.moveTo(mx + 7.5, my - 2); c.arc(mx + 3, my - 2, 4.5, 0, 7); c.strokeStyle = coul.fond; c.lineWidth = 5; c.stroke(); c.strokeStyle = coul.texte; c.lineWidth = 1.3; c.stroke();
    }
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.etiquettes = [];
    const boites = [];
    // Les marques. Un parent ou un enfant dessiné ailleurs : un bout de fil pointillé qui entre dans un trou, visible à toutes les échelles,
    // et de près le nom de qui l'attend au bout, avec une flèche dans sa direction. Des gens cachés : combien.
    this.zones = [];
    if (d.marques?.length && a === 1) {
      const lire = k >= 0.5, t = Math.max(10.5, Math.min(13, 12 * k)), vive = (m) => m === this.marqueSurvol || !eclaire || m.ids.some(eclaire) || eclaire(m.but), pris = []; c.textAlign = 'center'; c.lineCap = 'round'; c.font = `500 ${t}px ${police}`;
      for (const m of d3.sort(d.marques, (q) => (q === this.marqueSurvol ? 0 : vive(q) ? 1 : 2))) {
        if (m.double) { const q = m.double; if (k > 0.1) this.zones.push({ marque: m, x0: tx + q.x * k + 3, y0: ty + q.y * k + 3, x1: tx + (q.x + q.w) * k - 3, y1: ty + (q.y + q.h) * k - 3 }); continue; }
        const x = tx + m.x * k, y = ty + m.y * k; if (x < -90 || x > l + 90 || y < -40 || y > h + 40) continue;
        const vif = m === this.marqueSurvol, loin = (vive(m) ? 1 : 0.35) * (eveil && !lire && !vif ? 0.3 : 1), s = m.sens, ailleurs = m.type === 'ailleurs', but = ailleurs && d.pos.get(m.but); c.globalAlpha = loin;
        if (ailleurs && k > 0.08) { // le fil qui s'en va, à la couleur de la personne
          const L = Math.max(7, Math.min(24, 34 * k)), R = Math.max(1.6, Math.min(4, 6 * k)), y1 = y - s * L; c.strokeStyle = vif ? coul.accent : rgba(T(m.but), 1); c.lineWidth = Math.max(1.4, Math.min(2.2, 3 * k));
          c.setLineDash([Math.max(1.5, 3 * k), Math.max(2.5, 4 * k)]); c.beginPath(); c.moveTo(x, y); c.lineTo(x, y1 + s * R); c.stroke(); c.setLineDash([]); c.beginPath(); c.arc(x, y1, R, 0, 7); c.fillStyle = coul.fond; c.fill(); c.stroke();
          this.zones.push({ marque: m, x0: x - Math.max(6, R + 2), y0: Math.min(y, y1) - 4, x1: x + Math.max(6, R + 2), y1: Math.max(y, y1) + 4 });
        }
        if (lire) {
          const fl = ailleurs ? 14 : 0, w = (c.measureText(m.t).width + fl) / 2 + 9, H = t * 0.5 + 5, cy = y - s * Math.max(m.d * k, ailleurs ? Math.min(24, 34 * k) + H + 5 : H + 6), z = [x - w, cy - H, x + w, cy + H];
          if (!vif && pris.some((q) => q[0] < z[2] && q[2] > z[0] && q[1] < z[3] && q[3] > z[1])) continue; pris.push(z); // pas la place : le trou suffit
          c.strokeStyle = vif ? coul.accent : coul.trait; c.lineWidth = 1.3; if (!ailleurs) { c.setLineDash([2, 3]); c.beginPath(); c.moveTo(x, y); c.lineTo(x, cy); c.stroke(); c.setLineDash([]); }
          c.beginPath(); c.roundRect(x - w, cy - H, 2 * w, 2 * H, H); c.fillStyle = coul.fond; c.globalAlpha = 1; c.fill(); c.globalAlpha = loin; c.stroke();
          c.fillStyle = vif ? coul.accent : ailleurs ? coul.texte : coul.doux; c.fillText(m.t, x + fl / 2, cy + 0.5);
          if (but) { const an = Math.atan2(but.y - m.y, but.x + but.w / 2 - m.x); c.save(); c.translate(x - w + 14, cy); c.rotate(an); c.beginPath(); c.moveTo(-4.5, 0); c.lineTo(4.5, 0); c.moveTo(1.2, -3.3); c.lineTo(4.5, 0); c.lineTo(1.2, 3.3); c.strokeStyle = c.fillStyle; c.lineWidth = 1.4; c.stroke(); c.restore(); }
          this.zones.push({ marque: m, x0: z[0], y0: z[1], x1: z[2], y1: z[3] }); boites.push(z);
        } else if (!ailleurs) {
          const y1 = y - s * 9; c.strokeStyle = vif ? coul.accent : coul.doux; c.lineWidth = vif ? 2 : 1.4; c.beginPath(); c.moveTo(x, y - s * 1.5); c.lineTo(x, y1); c.moveTo(x - 3.2, y1 + s * 3.4); c.lineTo(x, y1); c.lineTo(x + 3.2, y1 + s * 3.4); c.stroke();
          this.zones.push({ marque: m, x0: x - 4, y0: Math.min(y - s * 2, y1) - 1, x1: x + 4, y1: Math.max(y - s * 2, y1) + 1 });
        }
      }
      c.globalAlpha = 1; c.lineCap = 'butt';
    }
    // Les générations, le long du bord
    if (O.generations && d.mode !== 'descendants') {
      const gx = 8 + (this.bord || 0); let dernier = -99; c.font = `500 12px ${police}`; c.textAlign = 'left';
      for (const r of d.rangs) {
        const y0 = ty + r.y * k, y1 = y0 + r.h * k, y = Math.max(y0 + 8, Math.min((y0 + y1) / 2, y1 - 8)); if (y < this.marges.h - 8 || y > h - 12 || y - dernier < 19) continue;
        const s = this.nomRang(r); if (!s) continue; const w = c.measureText(s).width; dernier = y; c.globalAlpha = 0.86; c.fillStyle = coul.fond; c.beginPath(); c.roundRect(gx, y - 9, w + 12, 18, 6); c.fill(); c.globalAlpha = 1; c.fillStyle = coul.doux; c.fillText(s, gx + 6, y + 0.5);
        boites.push([gx, y - 9, gx + w + 12, y + 9]);
      }
    }
    if (a === 1) this.surcouche?.({ c, k, tx, ty, l, h, coul, police, T, place, boites, eclaire }); // les portraits des personnalités
    // Les noms de famille, à taille constante, tant que les fiches ne sont pas lisibles
    if (O.pays && k < 0.56 && a === 1 && !this.sansPays) {
      c.textAlign = 'center'; c.lineJoin = 'round'; const al = Math.min(1, (0.56 - k) / 0.1); let reste = 60;
      if (this.repere && this.repere !== this.repereVu) { this.repereVu = this.repere; this.nomsReperes = new Set([...this.repere].map((x) => P.get(x).nom)); }
      for (const q of this.pays) {
        if (q.n < (k < 0.3 ? 3 : 4) || !reste) break; if (this.nom && !porteNom(q, this.nom, this.seul)) continue; if (this.repere && !this.nom && !this.trace && !this.nomsReperes.has(q.nom)) continue;
        const ne = eveil ? d3.max(q.gens, (id) => eveil.de(id)) : 1; if (ne < 0.02) continue; // époque : un nom n'apparaît qu'avec le premier à le porter
        let x = tx + q.x * k; const y = ty + q.y * k - (k < 0.3 ? 0 : (q.y - q.haut) * k + 9); if (x < 0 || x > l || y < this.marges.h - 20 || y > h) continue;
        const t = Math.min(l < 600 || k > 0.3 ? 15 : 20, 10.5 + 1.9 * Math.log2(q.n)); c.font = `600 ${t}px ${police}`; const ecrit = nomAffiche(q.nom), blason = O.blasons && ecuPeint(q.nom), decalage = blason ? (t + 5) / 2 : 0, w = c.measureText(ecrit).width / 2 + 5 + decalage; x = Math.max(w, Math.min(l - w, x)); const b = [x - w, y - t * 0.7, x + w, y + t * 0.7];
        if (boites.some((o) => o[0] < b[2] && o[2] > b[0] && o[1] < b[3] && o[3] > b[1])) continue; boites.push(b); reste--;
        const grand = this.grandi.get(`nom:${q.nom}`) || 0, s = 1 + 0.1 * grand; c.globalAlpha = al * ne * (this.trace ? 0.35 + 0.65 * grand : 1); c.strokeStyle = coul.fond; c.lineWidth = 5; c.save(); if (blason) peindreEcu(c, blason, x - w + 4 + t / 2, y, t); c.translate(x + decalage, y); c.scale(s, s); c.strokeText(ecrit, 0, 0); c.fillStyle = coul.texte; c.fillText(ecrit, 0, 0); c.restore(); this.etiquettes.push({ nom: q.nom, x0: b[0], y0: b[1], x1: b[2], y1: b[3] });
      }
      c.globalAlpha = 1;
    }
    // La fiche survolée, un peu plus grande, par-dessus ses voisines
    if (dessus.length) {
      c.save(); c.translate(tx, ty); c.scale(k, k); c.textAlign = 'left';
      for (const [g, x, y] of dessus) { const p = this.grandi.get(g.id), s = 1 + 0.08 * p, cx = x + g.w / 2, cy = y + g.h / 2; c.save(); c.translate(cx, cy); c.scale(s, s); c.translate(-cx, -cy); fiche(g, x, y, p); c.restore(); }
      c.restore(); c.globalAlpha = 1;
    }
    vignettes?.fin();
    if (this.signal) { // après un saut : où regarder
      const g = d.pos.get(this.signal.id), p = (performance.now() - this.signal.t) / 1900; if (!g || p >= 1) this.signal = null; else { const fort = Math.min(1, (1 - p) * 2), o = this.calme.matches ? 4 : 4 + 10 * (0.5 - 0.5 * Math.cos(p * 6 * Math.PI)); c.globalAlpha = fort; c.strokeStyle = coul.accent; c.lineWidth = 3; c.beginPath(); c.roundRect(tx + g.x * k - o, ty + g.y * k - o, g.w * k + 2 * o, g.h * k + 2 * o, 7 * k + o); c.stroke(); c.globalAlpha = 1; this.demander(); }
    }
    // « Moi » se retrouve toujours, même de très loin
    const m = d.pos.get(this.moi); if (m && a === 1 && k < 0.45) { const x = tx + (m.x + m.w / 2) * k, y = ty + (m.y + m.h) * k; c.fillStyle = coul.texte; c.beginPath(); c.moveTo(x, y + 2); c.lineTo(x - 5, y + 9); c.lineTo(x + 5, y + 9); c.fill(); c.font = `600 12px ${police}`; c.textAlign = 'center'; const mot = this.titreMoi || 'Moi', w = c.measureText(mot).width + 12; c.beginPath(); c.roundRect(x - w / 2, y + 8, w, 19, 6); c.fill(); c.fillStyle = coul.fond; c.fillText(mot, x, y + 18); }
    this.bouger?.(this);
    if (a < 1 || eveille) this.demander(); if (a >= 1) this.avant = null;
  }
  nomRang({ r, gens }) {
    const an = d3.median(gens.map((x) => P.get(x).ne).filter((x) => x != null)), court = this.l < 600;
    if (this.moi && r < 4 && r > -4) return { [-3]: 'Arr.-petits-enfants', [-2]: 'Petits-enfants', [-1]: 'Enfants et neveux', 0: this.titreMoi === 'Moi' ? 'Ma génération' : 'Sa génération', 1: 'Parents', 2: court ? 'Gds-parents' : 'Grands-parents', 3: court ? 'Arr.-gds-par.' : 'Arrière-grands-parents' }[r];
    return an ? `${court ? '' : 'vers '}${Math.round(an / 10) * 10}` : '';
  }
}
