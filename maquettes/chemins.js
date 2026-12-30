// Les chemins entre deux personnes, et la consanguinité. Des calculs seulement : rien de la page ici.
//
// Quand l'une descend de l'autre, les chemins sont les lignes de parent en enfant qui vont de l'une à l'autre, et rien d'autre.
// Sinon, ce sont celles qui mènent chacune à leurs ancêtres communs les plus proches. Les détours par des cousins plus lointains
// ne comptent pas : dans une famille ancienne il y en a des milliers, qui ne disent rien de plus.
//
// Ces lignes se suivent sur de longs bouts. On les range en itinéraire : ce qui est commun une seule fois, puis les fourches.
// La consanguinité, elle, compte bien tout, par la règle des chemins de Wright.

const Chemins = (() => {
  const LISTE = 12;
  let G = null;

  /* ---------- La famille en nombres ---------- */

  function graphe() {
    if (G?.P === P) return G;
    const ids = [...P.keys()], n = ids.length, de = new Map(ids.map((x, i) => [x, i]));
    const par = ids.map((x) => P.get(x).parents.map((p) => de.get(p)));
    const enfants = ids.map(() => []); par.forEach((ps, i) => { for (const p of ps) enfants[p].push(i); });
    // Les couples : ceux qui ont les deux mêmes parents.
    const couple = new Int32Array(n).fill(-1), couples = [], vus = new Map();
    par.forEach((ps, i) => {
      if (ps.length < 2) return; const cle = [...ps].sort((a, b) => a - b).join();
      let k = vus.get(cle); if (k == null) { k = couples.length; vus.set(cle, k); couples.push({ parents: ps, enfants: [] }); }
      couple[i] = k; couples[k].enfants.push(i);
    });
    // Un rang par personne : toujours plus grand que celui de ses enfants, et les frères et sœurs d'un même couple se suivent.
    const rang = [], etatR = new Uint8Array(n); let r = 0;
    const ranger = (x) => {
      if (etatR[x]) return; const bloc = couple[x] < 0 ? [x] : couples[couple[x]].enfants;
      for (const m of bloc) etatR[m] = 1;
      for (const m of bloc) for (const c of enfants[m]) ranger(c);
      for (const m of bloc) rang[m] = r++;
    };
    for (let i = 0; i < n; i++) ranger(i);
    // Une fratrie dont les parents ne sont pas nommés a un ancêtre supposé, qui n'existe que pour relier ses enfants.
    const suppose = new Int32Array(n).fill(-1); let total = n;
    for (const u of F) { if (u.pere || u.mere || u.enfants.length < 2) continue; let v = -1; for (const e of u.enfants) { const i = de.get(e); if (i != null && !par[i].length) { if (v < 0) { v = total++; rang[v] = v; } suppose[i] = v; } } }
    return (G = { P, ids, de, n, total, par, enfants, couple, couples, rang, suppose, memo: new Map(), sang: null });
  }

  // Les parents tels que le calcul les voit : une fratrie aux parents inconnus a son ancêtre supposé.
  const parentsDe = (fratrie) => (x) => (x >= G.n ? [] : !G.par[x].length && fratrie && G.suppose[x] >= 0 ? [G.suppose[x]] : G.par[x]);

  function montee(x, parents) { // x et tous ses ancêtres, les plus jeunes d'abord
    const s = new Set([x]); for (const y of s) for (const p of parents(y)) s.add(p);
    const { rang } = G; return [...s].sort((a, b) => rang[a] - rang[b]);
  }
  function compterLignees(x, parents, poids = 1) { // pour chaque ancêtre, le nombre de lignées qui y mènent (ou la somme de poids^longueur)
    const ordre = montee(x, parents), f = new Float64Array(G.total); f[x] = 1;
    for (const y of ordre) for (const p of parents(y)) f[p] += f[y] * poids;
    return { ordre, f };
  }

  /* ---------- La règle de Wright, pour la consanguinité ---------- */

  // Pour chaque ancêtre Z commun : la somme de 1/2^longueur sur toutes les paires de lignées qui y arrivent, moins celles qui se sont déjà rencontrées plus bas.
  function sommets(a, b, parents) {
    const A = compterLignees(a, parents, 0.5), B = compterLignees(b, parents, 0.5), acc = new Float64Array(G.total), D = new Map(), g = new Float64Array(G.total);
    for (const z of A.ordre) {
      if (!(B.f[z] > 0)) continue; const brut = A.f[z] * B.f[z], d = brut - acc[z];
      if (d <= brut * 1e-12) continue; // sous ce seuil, c'est l'arrondi
      D.set(z, d); const ordre = montee(z, parents); g[z] = 1;
      for (const y of ordre) { if (y !== z) acc[y] += d * g[y] * g[y]; for (const p of parents(y)) g[p] += g[y] / 2; }
      for (const y of ordre) g[y] = 0;
    }
    return D;
  }

  /* ---------- Les lignes d'une personne à ses ancêtres ---------- */

  // Toutes les lignes qui montent de « x » à l'un des « buts » (une personne, ou un couple qui ne compte qu'une fois).
  // Les parents d'une personne ainsi vue : seulement ceux qui mènent quelque part, le couple d'arrivée n'en faisant qu'un (-1).
  const ARRIVEE = -1;
  function versLeHaut(x, buts, parents) {
    const but = new Set(buts), utile = new Set(), ordre = montee(x, (y) => (but.has(y) ? [] : parents(y)));
    for (let i = ordre.length - 1; i >= 0; i--) { const y = ordre[i]; if (but.has(y) || parents(y).some((p) => utile.has(p))) utile.add(y); }
    const monter = new Map(); // personne -> ses parents sur ces lignes
    for (const y of ordre) if (utile.has(y) && !but.has(y)) { const ps = parents(y).filter((p) => utile.has(p)), r = ps.filter((p) => !but.has(p)); if (r.length < ps.length) r.push(ARRIVEE); monter.set(y, r); }
    monter.set(ARRIVEE, []); return monter;
  }
  const rangDe = (y) => (y === ARRIVEE ? Infinity : G.rang[y]);
  function compter(monter, u, v) { // de u à v
    const m = new Map([[v, 1]]), f = (y) => { let n = m.get(y); if (n == null) m.set(y, (n = monter.get(y).reduce((s, p) => s + f(p), 0))); return n; }; return f(u);
  }
  // Les personnes par où passent toutes les lignes de u à v, dans l'ordre : quand il ne reste qu'une personne en attente, aucune ligne ne l'évite.
  function communes(monter, u, v) {
    const mene = new Map([[v, true]]), va = (y) => { let r = mene.get(y); if (r == null) mene.set(y, (r = monter.get(y).reduce((s, p) => va(p) || s, false))); return r; }; va(u);
    const attente = new Set([u]), r = [];
    while (attente.size) { const y = plusJeune(attente); attente.delete(y); if (!attente.size) r.push(y); if (y === v) break; for (const p of monter.get(y)) if (mene.get(p)) attente.add(p); }
    return r;
  }
  const plusJeune = (s) => { let m = null; for (const y of s) if (m == null || rangDe(y) < rangDe(m)) m = y; return m; };
  // L'itinéraire de u à v : des bouts communs, et des fourches dont chaque branche est elle-même un itinéraire jusqu'à l'endroit où toutes se rejoignent.
  function itineraire(monter, u, v, reste = { n: 400 }) {
    const cs = communes(monter, u, v), r = []; let tronc = [cs[0]];
    for (let i = 1; i < cs.length; i++) {
      const a = cs[i - 1], b = cs[i], n = compter(monter, a, b);
      if (n === 1) { tronc.push(...uneLigne(monter, a, b).slice(1)); continue; }
      r.push({ gens: tronc }); tronc = [b];
      const branches = monter.get(a).map((p) => ({ par: p, n: p === b ? 1 : compter(monter, p, b) })).filter((x) => x.n).sort((x, y) => y.n - x.n || rangDe(x.par) - rangDe(y.par));
      for (const x of branches) if (reste.n-- > 0) { x.suite = itineraire(monter, x.par, b, reste); x.suite.at(-1).gens.pop(); } // celui chez qui elles se rejoignent est dit une fois, après la fourche
      r.push({ de: a, a: b, n, branches });
    }
    r.push({ gens: tronc }); return r;
  }
  function uneLigne(monter, u, v) { const r = [u]; for (let y = u; y !== v;) { y = monter.get(y).find((p) => compter(monter, p, v)); r.push(y); } return r; }
  // Les plus courtes lignes de u à v, de la plus courte à la plus longue.
  function courtes(monter, u, v, combien) {
    const m = new Map([[v, 0]]), f = (y) => { let n = m.get(y); if (n == null) m.set(y, (n = Math.min(Infinity, ...monter.get(y).map((p) => 1 + f(p))))); return n; }, files = [], r = [];
    const poser = (y, g, avant) => { const t = g + f(y); if (t < Infinity) (files[t] ||= []).push({ y, g, avant }); }; poser(u, 0, null);
    for (let t = 0; t < files.length && r.length < combien; t++) for (let i = 0; i < (files[t]?.length || 0) && r.length < combien; i++) {
      const e = files[t][i]; if (e.y === v) { const l = []; for (let x = e; x; x = x.avant) l.push(x.y); r.push(l.reverse()); continue; }
      for (const p of monter.get(e.y)) poser(p, e.g + 1, e);
    }
    return r;
  }
  // Les personnes et les liens « enfant>parent » des lignes de u à v, « passages » obligeant à prendre certains liens [enfant, parent].
  function parcourir(monter, buts, u, passages, gens, liens) {
    const { ids, n } = G, but = (y, p) => (p === ARRIVEE ? buts.filter((q) => parentsIci(y).includes(q)) : [p]), parentsIci = (y) => (G.par[y].length ? G.par[y] : [G.suppose[y]]);
    const bout = (a, b) => { const ok = new Map([[b, true]]), va = (y) => { let r = ok.get(y); if (r == null) ok.set(y, (r = monter.get(y).reduce((s, p) => va(p) || s, false))); return r; }; va(a);
      const vus = new Set([a]); for (const y of vus) { if (y !== ARRIVEE) gens.add(ids[y]); if (y === b) continue; for (const p of monter.get(y)) if (ok.get(p)) { pas(y, p); vus.add(p); } } };
    const pas = (y, p) => { for (const q of but(y, p)) if (q < n) { liens.add(`${ids[y]}>${ids[q]}`); gens.add(ids[q]); } };
    let ici = u; for (const [e, p] of passages) { if (ici !== e) bout(ici, e); gens.add(ids[e]); pas(e, p); ici = p; } if (ici !== ARRIVEE) bout(ici, ARRIVEE);
  }

  /* ---------- Entre deux personnes liées par le sang ---------- */

  // Les ancêtres communs les plus proches : ceux dont aucun enfant n'est déjà un ancêtre commun. Les deux parents d'une même fratrie n'en font qu'un.
  // Plus haut, tout le monde est cousin de tout le monde : ces façons-là ne disent plus rien, on ne les compte pas.
  function prochesCommuns(a, b, parents) {
    const A = new Set(montee(a, parents)), B = new Set(montee(b, parents)), communs = [...A].filter((z) => B.has(z)), pris = new Set();
    for (const z of communs) for (const p of parents(z)) pris.add(p); // un parent d'un ancêtre commun n'est pas le plus proche
    const enfantsVers = new Map(); for (const [S, cote] of [[A, 0], [B, 1]]) for (const y of S) for (const p of parents(y)) { const k = enfantsVers.get(p) || [new Set(), new Set()]; k[cote].add(y); enfantsVers.set(p, k); }
    const r = [], faits = new Set(), pareil = (x, y) => [0, 1].every((i) => { const s = enfantsVers.get(x)[i], t = enfantsVers.get(y)[i]; return s.size === t.size && [...s].every((q) => t.has(q)); });
    for (const z of communs) if (!pris.has(z) && !faits.has(z)) { const autre = communs.find((y) => y !== z && !pris.has(y) && !faits.has(y) && pareil(z, y)); faits.add(z); if (autre != null) faits.add(autre); r.push(autre != null ? [z, autre] : [z]); }
    return r;
  }
  // Une façon, comme lienDeSang la décrit : « chemin » de la première à la seconde personne, « haut » et « bas » générations.
  function facon(a, b, buts) { // a et b : les deux lignes, qui finissent toutes deux par l'arrivée
    const { ids, n } = G, s = buts[0] >= n, noms = (l) => l.filter((x) => x !== ARRIVEE).map((x) => ids[x]), communs = s ? [] : ordonner(a, b, buts), g = [...noms(a), ...communs.slice(0, 1)], d = [...noms(b), ...communs.slice(0, 1)];
    return { type: 'sang', haut: a.length - 1, bas: b.length - 1, communs, fratrieInconnue: s, chemin: [...g, ...(s ? d : d.slice(0, -1)).reverse()], gauche: g, droite: noms(b).concat(communs.slice(0, 1)) };
  }
  function ordonner(a, b, buts) { // les deux du couple si les deux lignes viennent des deux, sinon celui par qui elles passent ; le père d'abord
    const de = (l) => (l.length > 1 ? buts.filter((q) => G.par[l.at(-2)].includes(q)) : buts), x = de(a), y = de(b), l = x.filter((q) => y.includes(q)); return (l.length ? l : x).sort((p, q) => (P.get(G.ids[p]).sexe === 'F') - (P.get(G.ids[q]).sexe === 'F')).map((q) => G.ids[q]);
  }

  // Tout ce qui relie a et b : une rubrique par ancêtre commun proche, la plus courte d'abord. null s'ils n'en ont aucun.
  // Quand l'un descend de l'autre, seules comptent les lignes directes : le reste n'est que des détours par des cousins.
  // « court » (lienDeSang) sert à dire si l'on passe par une fratrie supposée.
  function entre(a, b, court = lienDeSang(a, b)) {
    graphe(); const cle = `${a}|${b}`; if (G.memo.has(cle)) return G.memo.get(cle);
    let res = null;
    if (a !== b && court) {
      const fratrie = Boolean(court.fratrieInconnue), parents = parentsDe(fratrie), ia = G.de.get(a), ib = G.de.get(b), dessus = new Set(montee(ia, parents)), dessous = new Set(montee(ib, parents));
      const sens = dessus.has(ib) ? 'ancetre' : dessous.has(ia) ? 'descendant' : 'collateral', groupes = sens === 'ancetre' ? [[ib]] : sens === 'descendant' ? [[ia]] : prochesCommuns(ia, ib, parents);
      const parts = groupes.map((buts) => {
        const cote = (x) => { if (buts.includes(x)) return null; const m = versLeHaut(x, buts, parents); return { x, monter: m, n: compter(m, x, ARRIVEE) }; }, A = cote(ia), B = cote(ib);
        const la = A ? courtes(A.monter, ia, ARRIVEE, LISTE) : [[ia]], lb = B ? courtes(B.monter, ib, ARRIVEE, LISTE) : [[ib]], l = [];
        for (const x of la) for (const y of lb) l.push(facon(sens === 'descendant' ? [ARRIVEE] : x, sens === 'ancetre' ? [ARRIVEE] : y, buts));
        l.sort((x, y) => x.haut + x.bas - y.haut - y.bas);
        return { buts, communs: buts.filter((z) => z < G.n).map((z) => G.ids[z]), A, B, n: (A?.n || 1) * (B?.n || 1), liste: l.slice(0, LISTE), long: l[0].haut + l[0].bas };
      }).sort((x, y) => x.long - y.long);
      const liste = parts.flatMap((p, k) => p.liste.map((f) => ({ ...f, part: k }))).sort((x, y) => x.part - y.part || x.haut + x.bas - y.haut - y.bas).slice(0, LISTE);
      const i = liste.findIndex((f) => f.chemin.join() === court.chemin.join()); if (i > 0) liste.unshift(...liste.splice(i, 1)); // celle que la fiche décrivait déjà passe devant
      res = { sens, fratrie, parts, liste, n: parts[0].n, plusieurs: parts.length > 1 || parts[0].n > 1 };
    }
    G.memo.set(cle, res); if (G.memo.size > 300) G.memo.delete(G.memo.keys().next().value);
    return res;
  }

  // Les étapes d'un côté, de la personne vers ses ancêtres, en identifiants. Chaque branche dit par quels liens elle passe (« cle »).
  function etapes(part, cote) {
    const c = part[cote]; if (!c) return null; const nom = (y) => (y === ARRIVEE ? null : G.ids[y]);
    const traduire = (l, avant) => l.map((e) => (e.gens ? { gens: e.gens.map(nom).filter(Boolean) } : { de: nom(e.de), a: nom(e.a), n: e.n, branches: e.branches.map((x) => { const cle = [...avant, [e.de, x.par]]; return { par: nom(x.par), n: x.n, cle: ecrireCle(cle), suite: x.suite ? traduire(x.suite, cle) : null }; }) }));
    return (c.etapes ||= traduire(itineraire(c.monter, c.x, ARRIVEE), []));
  }
  const ecrireCle = (l) => l.map(([e, p]) => `${e}.${p}`).join('_'), lireCle = (s) => (s ? s.split('_').map((x) => x.split('.').map(Number)) : []);
  // Les personnes et les liens d'une rubrique ; « cote » et « cle » : seulement les lignes qui prennent cette branche.
  function reunir(part, cote = null, cle = '') {
    const gens = new Set(), liens = new Set(); for (const k of ['A', 'B']) { const c = part[k]; if (c) parcourir(c.monter, part.buts, c.x, k === cote ? lireCle(cle) : [], gens, liens); }
    return { gens, liens };
  }

  // Combien de lignes, des deux côtés, ne passent que par des personnes affichées (vus(id) dit vrai).
  function visibles(part, vus) {
    let n = 1; for (const k of ['A', 'B']) { const c = part[k]; if (!c) continue; const m = new Map([...c.monter].map(([y, ps]) => [y, y !== ARRIVEE && !vus(G.ids[y]) ? [] : ps])); m.set(ARRIVEE, []); n *= compter(m, c.x, ARRIVEE); }
    return part.communs.every(vus) || part.communs.some(vus) ? n : 0;
  }

  // Par alliance, on garde le plus court jusqu'au mariage et toutes les lignes du côté du sang : « de » à « vers » sont les bouts
  // de cette partie, « avant » et « apres » le reste du chemin. Rend null quand il n'y a aucun lien.
  function vers(a, b) {
    const court = a !== b && lien(a, b); if (!court) return null;
    let de = a, a2 = b, avant = [], apres = [], s = court.type === 'sang' ? court : null;
    if (!s) {
      const c = court.chemin;
      for (let i = c.length - 2; i > 0 && !s; i--) if ((s = lienDeSang(a, c[i]))) { a2 = c[i]; apres = c.slice(i); }
      for (let i = 1; i < c.length - 1 && !s; i++) if ((s = lienDeSang(c[i], b))) { de = c[i]; avant = c.slice(0, i + 1); }
      if (!s) return { court, sang: null };
    }
    return { court, sang: entre(de, a2, s), de, vers: a2, avant, apres };
  }

  /* ---------- Consanguinité ---------- */

  // Coefficient de Wright : la parenté des deux parents, calculée sur tout l'arbre connu (méthode de Meuwissen et Luo).
  // Il faut celui de chaque ancêtre avant celui de la personne : on les calcule à la demande, puis on les garde.
  function consanguins() {
    graphe(); if (G.sang) return G.sang;
    const L = new Float64Array(G.n), valeur = new Float64Array(G.n).fill(NaN), tous = [], couplesF = new Float64Array(G.couples.length).fill(NaN);
    for (let i = 0; i < G.n; i++) tous[G.rang[i]] = i;
    const hasard = (x) => G.par[x].reduce((d, p) => d - 0.25 * (1 + valeur[p]), 1); // la part de x qui ne vient d'aucun de ses ancêtres
    // La ligne de x : la part de chaque ancêtre en x. Rangée du plus jeune au plus ancien, pour qu'un enfant soit fait avant ses parents.
    const ligne = (x) => {
      const ordre = montee(x, (y) => G.par[y]); L[x] = 1;
      for (const y of ordre) for (const p of G.par[y]) L[p] += 0.5 * L[y];
      const r = ordre.map((y) => [y, L[y]]); for (const y of ordre) L[y] = 0; return r;
    };
    const poser = (x) => {
      if (!Number.isNaN(valeur[x])) return;
      if (G.par[x].length < 2) { valeur[x] = 0; return; }
      const k = G.couple[x]; if (!Number.isNaN(couplesF[k])) { valeur[x] = couplesF[k]; return; } // frères et sœurs : le même
      let f = -1; for (const [y, v] of ligne(x)) f += v * v * (y === x ? 1 - G.par[x].reduce((t, p) => t + 0.25 * (1 + valeur[p]), 0) : hasard(y));
      valeur[x] = couplesF[k] = f > 1e-12 ? f : 0;
    };
    const de = (x) => { if (Number.isNaN(valeur[x])) for (const y of montee(x, (z) => G.par[z]).reverse()) poser(y); return valeur[x]; };
    return (G.sang = { valeur, tous, poser, de, ligne, hasard, generations: null });
  }
  const consanguinite = (id) => { const s = consanguins(); return s.de(G.de.get(id)); };

  // Celui de tout le monde, par tranches : « reste » rend la main au navigateur entre deux.
  function toutCalculer(tranche = 12) {
    const s = consanguins(), graphe0 = G; let i = G.n - 1;
    return function reste() {
      if (G !== graphe0) return null; const fin = performance.now() + tranche;
      while (i >= 0 && performance.now() < fin) s.poser(s.tous[i--]); // les plus anciens d'abord
      return i < 0 ? graphe0.ids.map((id, x) => [id, s.valeur[x]]) : (G.n - 1 - i) / G.n;
    };
  }

  // Le coefficient de parenté de deux personnes : la chance qu'un gène pris chez l'une et un chez l'autre viennent du même ancêtre.
  function parente(a, b) {
    const s = consanguins(), x = G.de.get(a), y = G.de.get(b); s.de(x); s.de(y);
    const autre = new Map(s.ligne(y)); let t = 0;
    for (const [z, v] of s.ligne(x)) if (autre.has(z)) t += v * autre.get(z) * s.hasard(z);
    return t / 2;
  }

  // Ce que chaque ancêtre commun des parents apporte : la somme des parts est la consanguinité. Un couple dont les deux apportent autant n'en fait qu'un.
  function apports(id) {
    const s = consanguins(), x = G.de.get(id); if (!s.de(x)) return [];
    const [p, m] = G.par[x], parts = new Map(), D = sommets(p, m, (y) => G.par[y] || []);
    for (const [z, d] of D) parts.set(z, d * (1 + s.de(z)) / 2);
    const r = [], pris = new Set();
    for (const [z, part] of [...parts].sort((u, v) => v[1] - u[1] || G.rang[u[0]] - G.rang[v[0]])) {
      if (pris.has(z)) continue;
      const conjoint = G.couples.find((c) => c.parents.includes(z) && c.parents.every((q) => q === z || (parts.has(q) && !pris.has(q) && Math.abs(parts.get(q) - part) <= part * 1e-9)))?.parents.find((q) => q !== z);
      pris.add(z); if (conjoint != null) pris.add(conjoint);
      r.push({ ids: (conjoint != null ? [z, conjoint] : [z]).map((q) => G.ids[q]), part: conjoint != null ? 2 * part : part });
    }
    return r.sort((u, v) => v.part - u.part);
  }

  // Générations complètes équivalentes : la somme de 1/2^n sur tous les ancêtres connus. Deux pour quatre grands-parents tous connus.
  function completude(id) {
    const s = consanguins(); if (!s.generations) { const g = new Float64Array(G.n); for (let r = G.n - 1; r >= 0; r--) { const x = s.tous[r]; for (const p of G.par[x]) g[x] += (1 + g[p]) / 2; } s.generations = g; }
    return s.generations[G.de.get(id)];
  }

  // Par génération : les places d'ancêtres qu'on connaît, et les personnes différentes qui les occupent.
  function implexe(id) {
    graphe(); const r = []; let rang = new Map([[G.de.get(id), 1]]); const tous = new Set(); let places = 0;
    for (let g = 1; rang.size; g++) {
      const suite = new Map(); for (const [x, n] of rang) for (const p of G.par[x]) suite.set(p, (suite.get(p) || 0) + n);
      rang = suite; if (!rang.size) break;
      const connus = [...rang.values()].reduce((s, x) => s + x, 0); places += connus; for (const x of rang.keys()) tous.add(x);
      r.push({ g, possibles: 2 ** g, connus, differents: rang.size });
    }
    return { rangs: r, places, differents: tous.size };
  }

  // Les ancêtres qu'on retrouve par le plus de lignées, un couple qui en compte autant que l'autre n'en faisant qu'un.
  function repetes(id, combien = 10) {
    graphe(); const x = G.de.get(id), { ordre, f } = compterLignees(x, (y) => G.par[y]), pris = new Set(), r = [];
    for (const z of ordre.filter((y) => y !== x && f[y] > 1).sort((u, v) => f[v] - f[u] || G.rang[u] - G.rang[v])) {
      if (pris.has(z)) continue;
      const conjoint = G.couples.find((c) => c.parents.includes(z) && c.parents.every((q) => q === z || (f[q] === f[z] && !pris.has(q))))?.parents.find((q) => q !== z);
      pris.add(z); if (conjoint != null) pris.add(conjoint);
      r.push({ ids: (conjoint != null ? [z, conjoint] : [z]).map((q) => G.ids[q]), lignes: f[z] }); if (r.length >= combien) break;
    }
    return r;
  }

  return { entre, vers, etapes, reunir, visibles, consanguinite, toutCalculer, parente, apports, completude, implexe, repetes, LISTE };
})();
