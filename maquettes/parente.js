// Calcul de parenté : lien de sang, lien par alliance, nom du lien en français, branche.

function monter(id, assez = null) { // de parent en parent, au plus court ; « via » : par quel enfant on est arrivé
  const dist = new Map([[id, 0]]), via = new Map(), file = [id];
  for (const x of file) {
    const d = dist.get(x); if (assez?.(x, d)) break;
    for (const p of P.get(x)?.parents || []) if (!dist.has(p)) { dist.set(p, d + 1); via.set(p, x); file.push(p); }
  }
  return { dist, via };
}
let recentes = new Map(), recentesDe = null; // les dernières ascendances demandées : on part presque toujours de la même personne
function ascendance(id) {
  if (recentesDe !== P) { recentes = new Map(); recentesDe = P; }
  let r = recentes.get(id); if (!r) { r = monter(id); recentes.set(id, r); if (recentes.size > 12) recentes.delete(recentes.keys().next().value); }
  return r;
}
const ancetres = (id) => ascendance(id).dist; // id -> distance, la personne elle-même comprise

function remonter({ via }, cible) { // chemin id -> ... -> cible, le plus court
  const c = [cible]; while (via.has(c[0])) c.unshift(via.get(c[0]));
  return c;
}

// On parcourt toujours l'ascendance de b, arrêtée au plus court : avec dix mille ancêtres d'un côté, reprendre toute la liste de a pour chaque lien coûterait des secondes.
const ordreDe = (deA) => (deA.ordre ||= new Map([...deA.dist.keys()].map((x, i) => [x, i])));
function orphelinsDe(deA) { // union sans père ni mère -> ses enfants parmi les ancêtres
  if (deA.orphelins) return deA.orphelins; const r = deA.orphelins = new Map();
  for (const x of deA.dist.keys()) { const p = P.get(x); if (p?.famille && !p.parents.length) r.set(p.famille, [...r.get(p.famille) || [], x]); }
  return r;
}
function lienDeSang(a, b) {
  const deA = ascendance(a), A = deA.dist; let min = Infinity;
  const deB = monter(b, (x, d) => { if (A.has(x)) min = Math.min(min, d + A.get(x)); return d > min; }), B = deB.dist; // inutile de monter plus haut que le lien trouvé
  let communs = [];
  if (min < Infinity) for (const [x, db] of B) if (A.has(x) && db + A.get(x) === min) communs.push(x);
  if (communs.length > 1) { const o = ordreDe(deA); communs.sort((x, y) => o.get(x) - o.get(y)); }
  if (communs.length) {
    const c = communs[0], haut = A.get(c), bas = B.get(c);
    const chemin = [...remonter(deA, c), ...remonter(deB, c).reverse().slice(1)];
    return { haut, bas, communs, chemin };
  }
  // Fratrie connue dont les parents ne sont pas encore nommés (union sans père ni mère)
  let meilleur = null;
  for (const [xb, db] of B) {
    const pb = P.get(xb); if (!pb?.famille || pb.parents.length) continue;
    for (const xa of orphelinsDe(deA).get(pb.famille) || []) {
      const da = A.get(xa), t = da + db + 2; if (xa === xb) continue;
      if (!meilleur || t < meilleur.t || (t === meilleur.t && ordreDe(deA).get(xa) < ordreDe(deA).get(meilleur.xa))) meilleur = { xa, xb, haut: da + 1, bas: db + 1, t };
    }
  }
  if (!meilleur) return null;
  const chemin = [...remonter(deA, meilleur.xa), ...remonter(deB, meilleur.xb).reverse()];
  return { haut: meilleur.haut, bas: meilleur.bas, communs: [], chemin, fratrieInconnue: true };
}

// Tous ceux du même sang que « a », d'un coup : de combien on monte, de combien on redescend, et par quel parent. Comme lienDeSang, sans reprendre l'ascendance de chacun.
function liensDuSang(a) {
  const deA = ascendance(a); if (deA.tous) return deA.tous;
  const A = deA.dist, o = ordreDe(deA), orphelins = orphelinsDe(deA), vus = new Map(), rien = { t: Infinity, c: null, orphelin: false }, pas = new Map([[a, a]]);
  for (const [p, x] of deA.via) pas.set(p, x === a ? p : pas.get(x)); // le premier pas depuis « a »
  const voir = (id) => {
    let v = vus.get(id); if (v) return v; vus.set(id, rien); const p = P.get(id); let t = A.get(id) ?? Infinity, c = t < Infinity ? id : null, orphelin = Boolean(orphelins.size && p.famille && !p.parents.length && orphelins.has(p.famille));
    for (const q of p.parents) { const w = voir(q); if (w.t + 1 < t || (w.c && w.t + 1 === t && o.get(w.c) < o.get(c))) { t = w.t + 1; c = w.c; } orphelin ||= w.orphelin; }
    vus.set(id, v = { t, c, orphelin }); return v;
  };
  const r = deA.tous = new Map();
  for (const id of P.keys()) { const { t, c, orphelin } = voir(id); if (c) r.set(id, { haut: A.get(c), bas: t - A.get(c), par: pas.get(c) }); else if (orphelin) { const l = lienDeSang(a, id); if (l) r.set(id, { haut: l.haut, bas: l.bas, par: l.chemin[1] }); } }
  return r;
}

// Un ancêtre peut revenir par plusieurs lignes : toutes les générations où on le trouve, de la plus proche à la plus lointaine.
// « sens » : 1 pour monter, -1 pour descendre. Une boucle dans les données (quelqu'un parmi ses propres ancêtres) est coupée, jamais suivie.
let rangsGardes = new Map(), rangsDe = null;
function rangsAscendance(id, sens = 1) {
  if (rangsDe !== P) { rangsGardes = new Map(); rangsDe = P; }
  const cle = `${sens}${id}`, garde = rangsGardes.get(cle); if (garde) return garde;
  const vers = (x) => (sens > 0 ? P.get(x)?.parents : P.get(x)?.unions.flatMap((u) => u.enfants)) || [], boucles = arcsDeRetour(id, vers), r = new Map();
  let rang = new Set([id]);
  for (let g = 1; rang.size; g++) {
    const suivant = new Set(); for (const x of rang) for (const q of vers(x)) if (!boucles.size || !boucles.has(`${x}>${q}`)) suivant.add(q);
    for (const q of suivant) { const l = r.get(q); if (l) l.push(g); else r.set(q, [g]); }
    rang = suivant;
  }
  rangsGardes.set(cle, r); if (rangsGardes.size > 12) rangsGardes.delete(rangsGardes.keys().next().value);
  return r; // ancêtre (ou descendant) -> [générations]
}
function arcsDeRetour(id, vers) { // les liens qui referment une boucle ; presque toujours aucun
  const etats = new Map([[id, 1]]), pile = [[id, vers(id), 0]], r = new Set();
  while (pile.length) {
    const h = pile.at(-1), q = h[1][h[2]++];
    if (q === undefined) { etats.set(h[0], 2); pile.pop(); } else if (etats.get(q) === 1) r.add(`${h[0]}>${q}`); else if (!etats.has(q)) { etats.set(q, 1); pile.push([q, vers(q), 0]); }
  }
  return r;
}
const ordinal = (g) => `${g}${g === 1 ? 're' : 'e'}`;
// « à la 7e et à la 8e », « à la 14e, à la 15e et à 5 autres »
function aux(gens) {
  const l = gens.length > 3 ? [...gens.slice(0, 2).map((g) => `à la ${ordinal(g)}`), `à ${gens.length - 2} autres`] : gens.map((g) => `à la ${ordinal(g)}`);
  return l.length > 1 ? `${l.slice(0, -1).join(', ')} et ${l.at(-1)}` : l[0];
}
const auxGenerations = (gens) => `${aux(gens)} génération${gens.length > 3 ? 's' : ''}`;
// Sur l'éventail, une place est à une génération ; on dit celle-là, puis les autres.
function nomPlace(id, g, gens = [g]) {
  const nom = nomDuSang(g, 0, id), autres = gens.filter((x) => x !== g); if (!autres.length) return nom;
  return g >= LOIN ? `${nom}, et aussi ${aux(autres)}` : `${nom}, et aussi ancêtre ${auxGenerations(autres)}`;
}
// Le lien en ligne directe, avec toutes ses générations.
function nomDirect(a, b, s, court) {
  if (s.haut && s.bas) return court;
  const gens = rangsAscendance(a, s.bas ? -1 : 1).get(b) || []; if (gens.length < 2) return court;
  const sexe = P.get(b)?.sexe, mot = s.haut ? 'ancêtre' : sexe === 'F' ? 'descendante' : sexe ? 'descendant' : 'descendant ou descendante';
  return gens[0] >= LOIN ? `${mot} ${auxGenerations(gens)}` : `${court}, et ${mot} ${auxGenerations(gens.slice(1))}`;
}

const arriere = (n) => 'arrière-'.repeat(Math.max(0, n));
const LOIN = 7; // au-delà, une suite d’« arrière- » ne se lit plus : on compte les générations

function nomDuSang(haut, bas, b, demi) {
  const sexe = P.get(b)?.sexe;
  if (!sexe && (haut || bas)) {
    // Conserver les deux formes quand les sources divergent sur le sexe.
    return [...new Set(['M', 'F'].map(s => nomDuSangForme(haut, bas, s, demi)))].join(' ou '); // « ancêtre » vaut pour les deux
  }
  return nomDuSangForme(haut, bas, sexe, demi);
}

function nomDuSangForme(haut, bas, sexe, demi) {
  const g = (m, fem) => (sexe === 'F' ? fem : m);
  if (haut === 0 && bas === 0) return 'la même personne';
  if (haut === 0 && bas >= LOIN) return g('descendant', 'descendante') + ` à la ${bas}e génération`;
  if (bas === 0 && haut >= LOIN) return `ancêtre à la ${haut}e génération`;
  if (bas === 1 && haut > LOIN) return g('frère', 'sœur') + ` d’un ancêtre à la ${haut - 1}e génération`;
  if (haut === 0) return bas === 1 ? g('fils', 'fille') : arriere(bas - 2) + g('petit-fils', 'petite-fille');
  if (bas === 0) return haut === 1 ? g('père', 'mère') : arriere(haut - 2) + g('grand-père', 'grand-mère');
  const d = demi ? 'demi-' : '';
  if (haut === 1 && bas === 1) return d + g('frère', 'sœur');
  if (haut === 1) return bas === 2 ? d + g('neveu', 'nièce') : arriere(bas - 3) + g('petit-neveu', 'petite-nièce');
  if (bas === 1) return haut === 2 ? d + g('oncle', 'tante') : arriere(haut - 3) + g('grand-oncle', 'grand-tante');
  if (haut === 2 && bas === 2) return d + g('cousin germain', 'cousine germaine');
  if (haut === 3 && bas === 3) return g('cousin issu de germain', 'cousine issue de germain');
  if (haut === 3 && bas === 2) return g('oncle à la mode de Bretagne', 'tante à la mode de Bretagne');
  if (haut === 2 && bas === 3) return g('neveu à la mode de Bretagne', 'nièce à la mode de Bretagne');
  return g('cousin', 'cousine') + ` au ${haut + bas}e degré`;
}

function unionEntre(a, b) {
  return P.get(a)?.unions.find((u) => u.pere === b || u.mere === b);
}
function nomConjoint(a, b) {
  const u = unionEntre(a, b);
  const f = P.get(b)?.sexe === 'F';
  if (u?.reelle) {
    if (u.annee || u.lieu) return f ? 'épouse' : 'mari';
    return f ? 'conjointe' : 'conjoint';
  }
  return u?.annee ? (f ? 'épouse' : 'mari') : (f ? 'compagne' : 'compagnon');
}

const nomComplet = (id) => {
  const p = P.get(id);
  return p ? ([p.prenom, p.prenom ? nomAffiche(p.nom) : nomSeul(p.nom)].filter(Boolean).join(' ') || p.id) : '';
};
const voyelle = (s) => Boolean(s) && /^[aeiouyàâéèêëîïôöùûœh]/i.test(s) && !/^y[aeiou]/i.test(s); // d’Yves, mais de Yann
const de = (s) => (s ? (voyelle(s) ? `d’${s}` : `de ${s}`) : '');
const possessif = (nom, id) => { // son / sa, accordé au nom du lien
  const f = P.get(id)?.sexe === 'F';
  return (f && !voyelle(nom) ? 'sa ' : 'son ') + nom;
};

// « épouse de son cousin germain » vu de Camille devient « épouse du cousin germain de Camille ».
function nomLie(l, a) {
  const pa = P.get(a), label = pa?.prenom || nomSeul(pa?.nom) || a;
  if (l.fratrieInconnue) return `${l.nom} probable ${de(label)}`;
  const m = l.nom.match(/^(.*) de (son|sa) (.*)$/);
  if (!m) return `${l.nom} ${de(label)}`;
  const [, debut, poss, suite] = m;
  const art = voyelle(suite) ? 'de l’' : poss === 'sa' ? 'de la ' : 'du ';
  return `${debut} ${art}${suite} ${de(label)}`;
}

// De proche en proche depuis une personne, mariages compris : pour chacun, par qui on arrive à lui.
function entourage(a) {
  const garde = entourage.dernier; if (garde?.P === P && garde.a === a) return garde.avant;
  const avant = new Map([[a, null]]);
  for (const x of avant.keys()) {
    const p = P.get(x);
    const voisins = [
      ...p.parents,
      ...p.unions.flatMap((u) => u.enfants),
      ...p.unions.map((u) => (u.pere === x ? u.mere : u.pere)).filter(Boolean),
      ...(p.famille && !p.parents.length ? p.famille.enfants : []),
    ];
    for (const v of voisins) if (!avant.has(v)) avant.set(v, x);
  }
  entourage.dernier = { P, a, avant }; return avant;
}
function cheminParAlliance(a, b) {
  const avant = entourage(a); if (!avant.has(b)) return null;
  const c = [];
  for (let x = b; x; x = avant.get(x)) c.unshift(x);
  return c;
}

// Résultat : { type, nom, court, chemin, communs }. « court » ne dit que la génération la plus proche : c'est lui qui sert dans « épouse de son… ».
function lien(a, b) {
  if (!a || !b) return null; // depuis personne, il n'y a pas de lien à dire
  if (!P.has(a) || !P.has(b)) return null;
  const s = lienDeSang(a, b);
  if (s) {
    const lateral = s.haut > 0 && s.bas > 0;
    const demi = lateral && s.communs.length === 1 && P.get(s.chemin[s.haut - 1]).parents.length === 2;
    const court = nomDuSang(s.haut, s.bas, b, demi);
    return { type: 'sang', nom: nomDirect(a, b, s, court), court, degre: s.haut + s.bas, ...s };
  }
  const chemin = cheminParAlliance(a, b);
  if (!chemin) return null;
  const alliances = chemin.slice(1).map((x, i) => (unionEntre(chemin[i], x) ? i : -1)).filter((i) => i >= 0);
  let nom;
  if (chemin.length === 2) nom = nomConjoint(a, b);
  else if (alliances.length === 1 && alliances[0] === chemin.length - 2) {
    const x = chemin.at(-2), n = lien(a, x).court;
    nom = /^(demi-)?(frère|sœur)$/.test(n) ? (P.get(b).sexe === 'F' ? 'belle-sœur' : 'beau-frère')
      : /^(père|mère)$/.test(n) ? (P.get(b).sexe === 'F' ? 'belle-mère' : 'beau-père')
      : /^(fils|fille)$/.test(n) ? (P.get(b).sexe === 'F' ? 'belle-fille' : 'gendre')
      : `${nomConjoint(x, b)} de ${possessif(n, x)}`;
  } else if (alliances.length === 1 && alliances[0] === 0) {
    const x = chemin[1], n = lien(x, b).court;
    nom = /^(demi-)?(frère|sœur|père|mère)$/.test(n)
      ? (P.get(b).sexe === 'F' ? 'belle-' : 'beau-') + n.replace('demi-', '')
      : `${n} de ${possessif(nomConjoint(a, x), x)}`;
  } else nom = 'parent par alliance';
  return { type: 'alliance', nom, court: nom, chemin, communs: [] };
}

// L'ancêtre (ou le couple) que « a » partage avec « b ». Par alliance, c'est celui partagé avec le parent de sang le plus proche de « b » : « avec ».
function ancetreCommun(a, b, l = lien(a, b)) {
  if (!l) return null;
  const partage = (s, avec) => { if (!s?.haut || !s.bas || !s.communs.length) return null; const [c] = s.communs, conjoint = s.communs.find((x) => x !== c && unionEntre(c, x)); return { ids: conjoint ? [c, conjoint] : [c], autres: s.communs.length - (conjoint ? 2 : 1), avec }; };
  if (l.type === 'sang') return partage(l, null);
  for (const x of l.chemin.slice(1, -1).reverse()) { const s = lienDeSang(a, x); if (s) return partage(s, x); }
  return null;
}

// Les lignées à lire entre « a » et « b », chacune du plus ancien au plus jeune : une seule en ligne directe, deux depuis
// l'ancêtre commun (vers « a », puis vers l'autre). Par alliance, « vers » est le même parent de sang que dans ancetreCommun.
function lignees(a, b, l = lien(a, b)) {
  if (!l || a === b) return [];
  let vers = b;
  if (l.type !== 'sang') {
    vers = null;
    for (const x of l.chemin.slice(1, -1).reverse()) { const s = lienDeSang(a, x); if (s) { l = s; vers = x; break; } }
    if (!vers) return [];
  }
  const { haut, bas, chemin } = l;
  if (!haut) return [{ vers, ids: chemin }];
  if (!bas) return [{ vers, ids: [...chemin].reverse() }];
  // Fratrie aux parents inconnus : pas d'ancêtre commun sur le chemin, chaque côté s'arrête à son frère ou sa sœur.
  return [{ vers: a, ids: chemin.slice(0, l.fratrieInconnue ? haut : haut + 1).reverse() }, { vers, ids: chemin.slice(haut) }];
}

// Des noms qui se suivent et désignent la même famille n'en font qu'un, avec leur nombre. Un nom inconnu reste vide.
function grouperNoms(noms) {
  const groupes = [];
  for (const brut of noms) {
    const nom = /^(n\s?)?\?*$/i.test(brut || '') ? '' : brut, cle = nom && chefDe(nom), g = groupes.at(-1);
    if (g && g.cle === cle) { g.n++; if (g.nom !== nom) g.nom = cle; } else groupes.push({ cle, nom, n: 1 });
  }
  return groupes.map(({ nom, n }) => ({ nom, n }));
}

// Branches : chaque grand-parent de la personne au centre a sa couleur.
// 1 et 2 côté père, 3 et 4 côté mère, 12 et 34 quand les deux lignes se rejoignent,
// 0 pour la personne au centre, sa fratrie et sa descendance.
function calculerBranches(racine) {
  const r = P.get(racine);
  const pere = r.famille?.pere, mere = r.famille?.mere;
  const gp = [pere, mere].flatMap((x) => { const f = x && P.get(x).famille; return [f?.pere, f?.mere]; });
  const lignes = gp.map((g) => (g ? ancetres(g) : new Map()));
  const branche = new Map();
  for (const id of P.keys()) {
    const A = ancetres(id);
    const partage = (l) => [...A.keys()].some((x) => l.has(x));
    let [a, b, c, d] = lignes.map(partage);
    if (pere && A.has(pere) && !(mere && A.has(mere))) a = b = true;
    if (mere && A.has(mere) && !(pere && A.has(pere))) c = d = true;
    const cp = a && b ? '12' : a ? '1' : b ? '2' : '', cm = c && d ? '34' : c ? '3' : d ? '4' : '';
    if (A.has(racine) || (cp && cm)) branche.set(id, { b: '0', allie: false });
    else if (cp || cm) branche.set(id, { b: cp || cm, allie: false });
  }
  // Les conjoints prennent la branche de leur conjoint, de proche en proche.
  for (let tour = 0; tour < 6; tour++) for (const p of P.values()) {
    if (branche.has(p.id)) continue;
    const proches = [
      ...p.unions.map((u) => (u.pere === p.id ? u.mere : u.pere)).filter(Boolean),
      ...p.unions.flatMap((u) => u.enfants), ...p.parents,
      ...(p.famille && !p.parents.length ? p.famille.enfants : []),
    ];
    const x = proches.find((v) => branche.has(v));
    if (x) branche.set(p.id, { b: branche.get(x).b, allie: true });
  }
  for (const id of P.keys()) if (!branche.has(id)) branche.set(id, { b: '0', allie: true });
  return { branche, grandsParents: gp };
}
