// Ce qu'on montre : des filtres lisibles, retirables un à un, qui valent pour toutes les pages et vivent dans l'adresse.
// Puis le retour sur les dernières vues, et les surlignages.
// Un filtre s'écrit « sorte.valeur » : c (cousins jusqu'au rang donné), g (ancêtres jusqu'à la génération donnée), d (descendants), a (ancêtres), b (branche), ad (les deux), nom, seul (ce nom-là), lieu, recit, rep (ce qu'on a repéré), sel (une zone sélectionnée).
const VUE = { voir: [], sans: [] };
const jeton = (sorte, v) => `${sorte}.${v}`, coupeJeton = (t) => { const i = t.indexOf('.'); return [t.slice(0, i), t.slice(i + 1)]; };
const LIGNEES = { d: 'descendants', a: 'ancetres', b: 'branche', ad: 'ad' }, estLignee = (t) => Object.hasOwn(LIGNEES, coupeJeton(t)[0]);
const pasGens = () => (typeof PAS_GENS !== 'undefined' ? PAS_GENS : [2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20]);
const valable = (t) => { const [k, v] = coupeJeton(String(t)); return Object.hasOwn(LIGNEES, k) ? P.has(v) : k === 'nom' || k === 'seul' ? parNom.has(v) : k === 'recit' ? VIES.recits.some((r) => r.id === v) : k === 'c' ? /^[1-9]$/.test(v) : k === 'g' ? v === 'toutes' || pasGens().includes(Number(v)) : k === 'an' ? /^\d{4}$/.test(v) && Boolean(window.Epoque) : k === 'sel' ? selectionDe(v).length > 0 : (k === 'lieu' || k === 'rep') && Boolean(v); };

/* ---------- Le choix commun ---------- */

// « Tout le monde · Ses ancêtres · Ses descendants · Les deux » : la lignée de qui regarde, la même sur toutes les pages.
const PORTEES = ['a', 'd', 'ad'], aParents = (id) => Boolean(P.get(id)?.parents.length), aEnfants = (id) => enfantsDe(id).length > 0, estG = (t) => coupeJeton(t)[0] === 'g';
const estC = (t) => coupeJeton(t)[0] === 'c', estLimiteParente = (t) => estG(t) || estC(t);
const porteePossible = (k, id = etat.moi) => (k === 'd' || aParents(id)) && (k === 'a' || aEnfants(id));
const estSienne = (t) => { const [k, v] = coupeJeton(t); return v === etat.moi && PORTEES.includes(k); };
// '' : « Tout le monde », avec ou sans limites de parenté ; null : ce que le choix commun ne dit pas (la lignée de quelqu'un d'autre, un nom seul…), et que les puces disent.
function porteeVue() {
  const l = VUE.voir.filter(estLignee); return l.length === 1 && estSienne(l[0]) ? coupeJeton(l[0])[0] : l.length || VUE.voir.some((t) => !estLimiteParente(t)) || VUE.sans.length ? null : '';
}
// La page Ancêtres montre toujours une lignée : ses ancêtres quand rien n'est choisi, sans rien changer au choix commun.
const porteeEventail = () => porteeVue() || (porteePossible('a') || !porteePossible('d') ? 'a' : 'd');
// Ce que les puces ont à dire : tout, sauf la lignée que le choix commun montre déjà.
const pucesVues = () => { const k = porteeVue(); return k ? VUE.voir.filter((t) => t !== jeton(k, etat.moi)) : VUE.voir; };
const raisonPortee = (k) => { const qui = estMoi() ? 'pour vous' : `pour ${prenomDe(etat.moi)}`; return k !== 'd' && !aParents(etat.moi) ? `Aucun parent connu ${qui}.` : k !== 'a' && !aEnfants(etat.moi) ? `Aucun descendant connu ${qui}.` : ''; };
// Avant ce choix commun, la page Ancêtres avait un bouton « Descendants » : « descendants=1 » vaut « Les deux ».
function anciensDescendants(vue, q, voir) {
  const d = etat.moi && ['stats', 'ancetres'].includes(vue) && q.get('descendants'), seul = jeton('a', etat.moi); if (!d || (d !== '1' && !lireGens(d)) || voir.some((t) => estLignee(t) && !(d === '1' && t === seul))) return voir;
  return [jeton(aParents(etat.moi) ? 'ad' : 'd', etat.moi), ...voir.filter((t) => t !== seul)];
}

function ensemble(t) {
  const [k, v] = coupeJeton(t);
  if (k === 'sel') return new Set(selectionDe(v));
  if (k === 'd') return gensDescendants(v);
  if (k === 'a') return new Set(ancetres(v).keys());
  if (k === 'g') return gensCousins(rangCousins(), valeurGens(t));
  if (k === 'b') return gensDeBranche(v);
  if (k === 'ad') return new Set([...ancetres(v).keys(), ...gensDescendants(v)]);
  if (k === 'nom' || k === 'seul') return new Set(gensDuNom(v, k === 'seul').map((p) => p.id));
  if (k === 'lieu') { const m = plat(v); return new Set([...P.values()].filter((p) => plat(p.lieu) === m || plat(p.lieuMort) === m).map((p) => p.id)); }
  if (k === 'recit') return new Set(VIES.recits.find((r) => r.id === v).personnes.map((x) => x.id));
  if (k === 'c') return gensCousins(Number(v), limiteGens() || Infinity);
  if (k === 'an') return Epoque.enVie(Number(v));
  const [cles, texte = ''] = v.split('~'); return calculerReperes(new Set(cles.split(',').filter((c) => filtreDe.has(c))), texte) || new Set(P.keys());
}
// Les ancêtres directs jusqu'à une génération donnée, comptée depuis « Vu depuis » (0 = soi, 1 = parents, 2 = grands-parents…).
function profondeurAncetres(id = etat.moi) {
  return new Eventail(id).profondeur(id);
}
function gensAncetres(max, id = etat.moi) {
  const s = new Set(); for (const [x, d] of ancetres(id)) if (d <= max) s.add(x); return s;
}
const valeurGens = (t) => t === 'g.toutes' ? Infinity : t ? Number(coupeJeton(t)[1]) : 0;
const limiteGens = () => valeurGens(VUE.voir.find(estG));
function ancetresJusqua(n) {
  const f = n === Infinity ? 'toutes' : n > 0 ? n : 0;
  if (window.Ancetres?.V) Ancetres.V.gens = null;
  changerVue([...VUE.voir.filter((t) => !estG(t)), ...(f ? [jeton('g', f)] : [])], VUE.sans);
}
// On descend des ancêtres communs les plus proches. Un lien plus éloigné ne retire personne.
function gensCousins(rang, generations = Infinity) {
  const miens = ancetres(etat.moi), hauts = gensAncetres(generations);
  const sang = rang ? gensAncetres(rang + 1) : new Set(hauts);
  for (const x of sang) for (const e of enfantsDe(x)) sang.add(e);
  for (const x of hauts) sang.add(x);
  for (const x of miens.keys()) if (!hauts.has(x)) sang.delete(x);
  const tous = avecConjoints(sang);
  for (const x of miens.keys()) if (!hauts.has(x)) tous.delete(x);
  return tous;
}
const rangCousins = () => { const t = VUE.voir.find((x) => coupeJeton(x)[0] === 'c'); return t ? Number(coupeJeton(t)[1]) : 0; };
const nomCousins = (n) => ['', 'cousins germains', 'cousins issus de germains'][n] || `${n}es cousins`;
const cousinsJusqua = (n) => changerVue([...VUE.voir.filter((t) => coupeJeton(t)[0] !== 'c'), ...(n ? [jeton('c', n)] : [])], VUE.sans);
// Ce qu'on retire quand on masque. La personne elle-même reste quand on ne masque que ses ancêtres ou ses descendants.
// Celui qui regarde n'est pas à part : s'il fait partie de ce qu'il masque, il disparaît aussi.
function retrait(t) {
  const [k, v] = coupeJeton(t);
  if (k === 'a') { const s = new Set(ancetres(v).keys()); s.delete(v); return s; }
  if (k === 'd') { const s = gensDescendants(v); s.delete(v); for (const u of P.get(v).unions) s.delete(conjointDe(u, v)); return s; }
  if (k === 'b') return parElleSeule(v);
  return ensemble(t);
}
// « Sa branche » : elle, et tous ceux qui ne nous sont liés que par elle. Ceux qu'on rejoint aussi par un autre chemin restent.
function parElleSeule(x) {
  const siens = ancetres(x), miens = ancetres(etat.moi);
  if (!miens.has(x)) { const s = gensDescendants(x); for (const id of gensDeBranche(x)) if (monde.chemins.get(id)?.role === 'allie') s.add(id); return s; }
  const reste = new Set([...miens.keys()].filter((y) => !siens.has(y))); for (const y of reste) for (const e of enfantsDe(y)) reste.add(e);
  const garde = avecConjoints(reste); garde.delete(x);
  return new Set([...gensDeBranche(x)].filter((id) => !garde.has(id)));
}

let calcul = null, tousLesGens = null, cacheDepuis = null, cacheAutour = null, cacheEventail = null;
const oublierVue = () => { calcul = tousLesGens = cacheDepuis = cacheAutour = cacheEventail = null; };
function calculVue() {
  if (calcul) return calcul;
  if (!VUE.voir.length && !VUE.sans.length) return calcul = { tout: true, visibles: null, retires: null, cle: '' };
  const retires = new Set(); for (const t of VUE.sans) for (const x of retrait(t)) retires.add(x);
  return calcul = { tout: false, visibles: croisement(VUE.voir, retires), retires, cle: JSON.stringify([VUE.voir, VUE.sans, etat.moi]) };
}
// Les lignées se croisent entre elles ; les familles, lieux et récits d'une même sorte s'ajoutent, puis se croisent avec le reste.
function croisement(voir, retires) {
  let v = null; const croiser = (s) => { v = v ? new Set([...v].filter((x) => s.has(x))) : new Set(s); };
  const generations = voir.find(estG), g = valeurGens(generations) || Infinity;
  const c = Number(coupeJeton(voir.find(estC) || 'c.0')[1]);
  const a = jeton('a', etat.moi), d = jeton('d', etat.moi), deux = jeton('ad', etat.moi);
  for (const t of voir.filter(estLignee)) {
    if (c && (t === a || t === deux)) continue;
    if (t === a && g < Infinity) croiser(gensAncetres(g));
    else if (t === deux && g < Infinity) {
      const hauts = gensAncetres(g), directs = ancetres(etat.moi);
      croiser(new Set([...hauts, ...[...gensDescendants(etat.moi)].filter((x) => !directs.has(x) || hauts.has(x))]));
    }
    else croiser(ensemble(t));
  }
  if (!voir.includes(d) && (c || generations && !voir.includes(a) && !voir.includes(deux))) croiser(gensCousins(c, g));
  for (const ts of d3.group(voir.filter((t) => !estLignee(t) && !estLimiteParente(t)), (t) => coupeJeton(t)[0].replace('seul', 'nom')).values()) croiser(new Set(ts.flatMap((t) => [...ensemble(t)])));
  v ||= new Set(P.keys()); for (const x of retires) v.delete(x); return v;
}
// Pour toutes les pages, et pour la carte à venir : l'ensemble des personnes montrées.
const gensMontres = () => calculVue().visibles || (tousLesGens ||= new Set(P.keys()));
// Les filtres de vue + « Remonter jusqu'à » (quand il est réglé), sans dépendre du dessin de l'arbre.
function gensFiltres(eventail = false) {
  const an = monde.opt?.jusque, c = calculVue();
  const s = eventail && rangCousins() ? (cacheEventail ||= croisement(VUE.voir.filter((t) => !estC(t)), c.retires)) : gensMontres();
  if (!an) return s;
  const plus = etat.plus?.size ? [...etat.plus].sort().join(',') : '';
  const cle = `${an}/${etat.moi}/${c.cle}/${plus}/${eventail}`;
  if (cacheDepuis?.cle !== cle) {
    const bornes = VUE.voir.filter((t) => estSienne(t) || estG(t) || (!eventail && estC(t)));
    const famille = bornes.some(estLimiteParente) ? croisement(bornes, c.retires) : null;
    cacheDepuis = { cle, s: depuisAnnee(s, an, famille) };
  }
  return cacheDepuis.s;
}
const depuisAnnee = (s, an, famille = null) => {
  const base = gensDepuis(centre(), an, etat.plus || [], famille, Boolean(famille));
  return new Set([...s].filter((id) => base.has(id) || yDe(P.get(id)) >= an));
};
// Les mêmes filtres sans la lignée du choix commun, pour le volet des descendants et les statistiques.
function gensAutour() {
  const an = monde.opt?.jusque, eventail = surAncetres();
  const cle = `${eventail}/${an}/${etat.plus?.size ? [...etat.plus].join(',') : ''}`;
  if (cacheAutour?.cle === cle) return cacheAutour.s;
  const voir = pucesVues().filter((t) => !estG(t) && !(eventail && estC(t)));
  const s = voir.length || VUE.sans.length ? croisement(voir, calculVue().retires) : (tousLesGens ||= new Set(P.keys()));
  return (cacheAutour = { cle, s: an ? depuisAnnee(s, an) : s }).s;
}
const masque = (id) => { const c = calculVue(); return !c.tout && !c.visibles.has(id); };
const filtre = () => !calculVue().tout;

// Un petit ensemble a la place de remonter plus haut que l'arbre entier.
const AISE = 500;
function palierVue() {
  if (VUE.voir.some(estLimiteParente)) return 0;
  const c = calculVue(); if (c.palier != null) return c.palier;
  const [type, id] = genreVue(), { tous, centre } = ensembleArbre(type, id), an = PALIERS.findLast((x) => gensDepuis(centre, x, [], tous).size <= AISE);
  return c.palier = an === undefined || PALIERS.indexOf(an) < PALIERS.indexOf(JUSQUE) ? JUSQUE : an;
}
// Pour l'arbre : quel genre de vue, et autour de qui.
function genreVue() {
  const autres = VUE.voir.filter((t) => !estG(t));
  if (autres.length === 1) { const [k, v] = coupeJeton(autres[0]); if (k === 'd' || k === 'a' || k === 'b') return [LIGNEES[k], v]; }
  return VUE.voir.length ? ['choix', null] : ['tout', null];
}
// Ceux que l'arbre dessine, autour de qui, et ceux qui ne sont là que pour relier les autres (dessinés en retrait).
function ensembleArbre(type, id) {
  const c = calculVue();
  if (c.tout) { const tous = type === 'tout' ? new Set(P.keys()) : type === 'branche' ? gensDeBranche(id) : type === 'ancetres' ? new Set(ancetres(id).keys()) : gensDescendants(id); if (type === 'branche') tous.add(centre()); return { tous, centre: type === 'tout' || type === 'branche' ? CENTRE : id, liaisons: null }; }
  const but = new Set(c.visibles); let milieu = id;
  const bornes = VUE.voir.filter((t) => estLimiteParente(t) || estSienne(t));
  const admis = bornes.some(estLimiteParente) ? croisement(bornes, c.retires) : null;
  if (type === 'branche' && etat.moi) but.add(etat.moi);
  if (type !== 'ancetres' && type !== 'descendants') milieu = but.has(CENTRE) ? CENTRE : but.has(VUE.voir.map((t) => coupeJeton(t)[1]).find((x) => but.has(x))) ? VUE.voir.map((t) => coupeJeton(t)[1]).find((x) => but.has(x)) : [...entourage(etat.moi || ANCRE).keys()].find((x) => but.has(x)) || but.values().next().value || CENTRE;
  // Les liaisons suivent les limites de parenté. Un cousin peut rester dessiné sans fil jusqu’au milieu.
  const suivants = type === 'descendants' ? (x) => [...enfantsDe(x), ...P.get(x).unions.map((u) => conjointDe(u, x)).filter(Boolean)] : type === 'ancetres' ? (x) => P.get(x).parents : voisinsDe;
  const venu = new Map([[milieu, null]]); for (const x of venu.keys()) for (const y of suivants(x)) if (!venu.has(y) && !c.retires.has(y) && (!admis || admis.has(y))) venu.set(y, x);
  const tous = new Set([milieu]); for (const x of but) if (venu.has(x)) for (let y = x; y && !tous.has(y); y = venu.get(y)) tous.add(y);
  if (admis) for (const x of but) tous.add(x);
  return { tous, centre: milieu, liaisons: new Set([...tous].filter((x) => !but.has(x) && x !== etat.moi)) };
}

/* ---------- Dire ce qui est montré ---------- */

const gras = (s) => `<b>${html(s)}</b>`;
function libelle(t, sans = false) {
  const [k, v] = coupeJeton(t), moi = v === MOI && Object.hasOwn(LIGNEES, k), qui = () => gras(nomComplet(v)), deQui = () => (voyelle(nomComplet(v)) ? `d’${qui()}` : `de ${qui()}`);
  if (k === 'nom' || k === 'seul') return `${sans ? 'Sans les' : k === 'seul' ? 'Le seul nom' : 'Les'} ${gras(k === 'seul' && !sans ? nomAffiche(v) : nomSeul(v))}`;
  if (k === 'lieu') return `${sans ? 'Sans' : 'Lieu'} ${gras(v)}`;
  if (k === 'sel') return `${sans ? 'Sans la sélection' : 'Sélection'} de ${gras(pluriel(selectionDe(v).length, 'personne'))}`;
  if (k === 'an') return `${sans ? 'Sans les personnes en vie en' : 'En vie en'} ${gras(v)}`;
  if (k === 'c') return `Jusqu’aux ${gras(nomCousins(Number(v)))}`;
  if (k === 'g') return v === 'toutes' ? 'Toutes les générations d’ancêtres' : `Ancêtres jusqu’à la ${gras(`${v}e génération`)}`;
  if (k === 'recit') return `Récit ${gras(VIES.recits.find((r) => r.id === v).titre)}`;
  if (k === 'rep') { const [cles, texte] = v.split('~'), l = [...cles.split(',').filter((c) => filtreDe.has(c)).map((c) => filtreDe.get(c)[1]()), ...(texte ? [`« ${texte} »`] : [])]; return `${sans ? 'Sans' : 'Seulement'} : ${l.length > 2 ? `${l.length} critères` : html(l.map((m) => m[0].toLowerCase() + m.slice(1)).join(', '))}`; }
  if (sans) return `Sans ${{ d: 'les descendants', a: 'les ancêtres', b: 'la branche', ad: 'les ancêtres et descendants' }[k]} ${deQui()}`;
  return moi ? gras({ d: 'Mes descendants', a: 'Mes ancêtres', b: 'Ma branche', ad: 'Mes ancêtres et descendants' }[k]) : `${{ d: 'Descendants', a: 'Ancêtres', b: 'Branche', ad: 'Ancêtres et descendants' }[k]} ${deQui()}`;
}
const texteNu = (h) => { const d = document.createElement('i'); d.innerHTML = h; return d.textContent; };
const titreVue = () => {
  const autres = VUE.voir.filter((t) => !estLimiteParente(t));
  return autres.length ? texteNu(libelle(autres[0])) : 'La famille'; // les générations et les cousins se lisent sous le titre
};

/* ---------- Changer ce qui est montré ---------- */

// Les anciens liens peuvent avoir une lignée d’ancêtres et un rang de cousins à la fois.
// Une lignée qu'on ne lui connaît pas (qui n'a pas d'enfant, pas de parent) n'est pas un filtre.
function poserVue(voir, sans) {
  let l = [...new Set(voir.filter((t) => valable(t) && !(estSienne(t) && !porteePossible(coupeJeton(t)[0]))))];
  if (l.includes(jeton('d', etat.moi))) l = l.filter((t) => !estLimiteParente(t));
  if (l.some(estC)) l = l.filter((t) => t !== jeton('a', etat.moi));
  if (!aParents(etat.moi)) l = l.filter((t) => !estG(t)); if (!etat.moi) l = l.filter((t) => !estC(t));
  VUE.voir = l; VUE.sans = [...new Set(sans.filter((t) => valable(t) && !['c', 'g'].includes(coupeJeton(t)[0])))]; oublierVue(); if (typeof teindreDescendance === 'function') teindreDescendance();
}
const parametresVue = (q, porte = null) => { for (const t of VUE.voir) if (t !== porte) q.append('voir', t); for (const t of VUE.sans) q.append('sans', t); };
function annoncer() { document.dispatchEvent(new CustomEvent('genealogie:filtre', { detail: { gens: gensFiltres() } })); }
function redessiner(anime = true) {
  etat.plus = new Set(); if (etat.choisi && masque(etat.choisi)) etat.choisi = null;
  if (etat.nom && !gensDuNom(etat.nom, etat.seul).some((p) => !masque(p.id))) etat.nom = null;
  const [type, id] = genreVue(); etat.type = type; etat.racine = type === 'tout' ? null : id;
  eclairer(); peindreVues(); if (etat.vue === 'arbre') planter(type, id, anime); else if (monde.d) plusTard('planter');
  if (etat.vue === 'noms') montrerNoms(); else if (etat.vue === 'vies') montrerVies(); else if (etat.vue === 'stats') PageAncetres.suivreFiltre(); else if (etat.vue === 'ancetres') Ancetres.suivrePortee(); else if (etat.vue === 'preuves') montrerPreuves();
  remplir(); boutons(); ecrire(); peindreVues();
}
function changerVue(voir, sans, { arbre = false, prepare = null } = {}) {
  if (!pret) return;
  const avant = calculVue().cle; noterTout(true); prepare?.(); poserVue(voir, sans); if (arbre && etat.vue !== 'arbre') { montrer('arbre'); monde.mesurer(); }
  redessiner(); if (calculVue().cle !== avant) annoncer();
  noter();
}
// Le choix commun : « Tout le monde » retire tout ce qui filtre ou éclaire ; une lignée remplace l'autre et laisse les autres puces.
function choisirPortee(k) {
  if (k) { const non = !porteePossible(k) && raisonPortee(k); if (non) signaler(non); else if (porteeVue() !== k) montrerSeulement(k, etat.moi, {}); return; }
  choixFiltres.clear(); texteFiltre = ''; appliquerFiltres(); if (etat.vue !== 'arbre' && monde.opt.jusque) regler('jusque', 0);
  changerVue([], [], { prepare: () => { etat.choisi = etat.nom = null; } });
}
const combien = (voir, sans) => { const v = VUE.voir, s = VUE.sans; VUE.voir = voir; VUE.sans = sans; oublierVue(); const n = gensMontres().size; VUE.voir = v; VUE.sans = s; oublierVue(); return n; };
// « N'afficher que… » : une lignée remplace l'autre, les familles s'ajoutent. Si rien ne resterait, le nouveau filtre reste seul.
function montrerSeulement(sorte, v, options = { arbre: etat.vue === 'lien' }) {
  const t = jeton(sorte, v); let voir = estLignee(t) ? [t, ...VUE.voir.filter((x) => !estLignee(x) && !(sorte === 'd' && estLimiteParente(x)) && !(sorte === 'a' && estC(x)))] : [...VUE.voir.filter((x) => x !== t), t];
  let sans = P.has(v) ? VUE.sans.filter((x) => !retrait(x).has(v)) : VUE.sans;
  if (combien(voir, sans) < 2 && !(estSienne(t) && voir.some(estG))) { voir = [t]; if (combien(voir, sans) < 2) sans = []; }
  changerVue(voir, sans, options);
}
const masquer = (sorte, v) => changerVue(VUE.voir.filter((t) => t !== jeton(sorte, v)), [...VUE.sans, jeton(sorte, v)], { arbre: etat.vue === 'lien' });
const retirerFiltre = (t, sans) => {
  const voir = sans ? VUE.voir : VUE.voir.filter((x) => x !== t);
  changerVue(voir, sans ? VUE.sans.filter((x) => x !== t) : VUE.sans);
};
// Sur la page Ancêtres, retirer les puces laisse l'éventail comme il est : ses ancêtres, ses descendants ou les deux.
const retirerPuces = () => { const k = surAncetres() && porteeVue(); if (!k) { toutAfficher(); return; } if (monde.opt.jusque) regler('jusque', 0); changerVue([jeton(k, etat.moi)], []); };
const toutAfficher = (options) => { if (etat.vue !== 'arbre' && monde.opt?.jusque) regler('jusque', 0); changerVue([], [], options); };
// Quelqu'un qu'on demande est masqué : on retire les filtres qui le cachent, et eux seuls. Un de ses ancêtres quand on ne voit que ses descendants, ou l'inverse : on montre les deux.
function demasquer(ids) {
  const eventail = surAncetres(), estCache = (id) => eventail ? !gensFiltres(true).has(id) && masque(id) : masque(id);
  if (!filtre() || !ids.some(estCache)) return false; solder();
  let sans = VUE.sans.filter((t) => { const r = retrait(t); return !ids.some((x) => r.has(x)); }), voir = VUE.voir.flatMap((t) => { if (eventail && estC(t)) return [t]; const s = ensemble(t), deux = jeton('ad', etat.moi); return ids.some((x) => s.has(x)) ? [t] : estSienne(t) && porteePossible('ad') && ids.some((x) => ensemble(deux).has(x)) ? [deux] : []; });
  poserVue(voir, sans); if (ids.some(estCache)) poserVue([], []);
  annoncer(); peindreVues(); if (etat.vue === 'arbre') planter(...genreVue(), false);
  else { [etat.type, etat.racine] = genreVue(); if (monde.d) plusTard('planter'); if (etat.vue === 'stats') PageAncetres.suivreFiltre(); else if (etat.vue === 'ancetres') Ancetres.suivrePortee(); }
  return true;
}

/* ---------- Sous la bannière : ce qui n'est pas à sa valeur d'origine ---------- */

const fleche = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`, MAC = /Mac|iPhone|iPad/.test(navigator.platform), CMD = MAC ? '⌘' : 'Ctrl+';
const etiquette = (x) => `<li${x.puce ? ` data-puce="${html(x.puce)}"` : ''}${x.sans ? ' data-sans class="sans"' : ''}><button type="button" class="dit" data-panneau="p-${x.g === 'qui' ? 'qui' : 'apparence'}">${x.t}</button><button type="button" class="oter" data-raz="${html(x.id)}" aria-label="Enlever : ${html(texteNu(x.t))}" title="Enlever">${fleche('m4.500 4.500 7 7M11.500 4.500l-7 7')}</button></li>`;
const fleches = (avant, apres) => `<button type="button" data-pas="-1" aria-label="Vue précédente" title="Vue précédente (${CMD}Z)"${avant ? '' : ' disabled'}>${fleche('M13 8H3.500M7.500 3.500 3 8l4.500 4.500')}</button><button type="button" data-pas="1" aria-label="Vue suivante" title="Vue suivante (${MAC ? '⇧⌘Z' : 'Ctrl+Maj+Z'})"${apres ? '' : ' disabled'}>${fleche('M3 8h9.500M8.500 3.500 13 8l-4.500 4.500')}</button>`;
function rangee() { // rien à dire : la rangée ne prend pas de place
  const l = typeof Affichage === 'undefined' || !pret ? [] : Affichage.etiquettes(), qui = l.filter((x) => x.g === 'qui'), app = l.filter((x) => x.g === 'app'), avant = vueAvant(-1), apres = vueAvant(1);
  if (!l.length && !MARQUES.length) return '';
  const tout = l.length > 1 ? '<button type="button" class="vues-tout" data-tout-remettre>Tout remettre</button>' : ''; // au téléphone, à la fin de la ligne qui défile
  return `${avant || apres ? `<div class="vues-pas">${fleches(avant, apres)}</div>` : ''}
    <div class="vues-rang">${qui.length ? `<ul aria-label="Qui l’on montre">${qui.map(etiquette).join('')}</ul>` : ''}${app.length ? `<ul aria-label="Comment c’est dessiné">${app.map(etiquette).join('')}</ul>` : ''}${petit() ? tout : ''}${MARQUES.length ? `<button type="button" class="vues-marques" data-marques aria-haspopup="true" aria-expanded="${!$('#marques').hidden}"><span>${MARQUES.slice(0, 5).map((m) => `<i style="background:${ENCRES[m.c]}"></i>`).join('')}</span>Surlignés <em>${MARQUES.length}</em></button>` : ''}</div>${petit() ? '' : tout}`;
}
let peint = '';
function peindreVues() {
  if (!pret || typeof monde === 'undefined') return;
  const z = $('#vues'), texte = etat.vue === 'admin' ? '' : rangee();
  if (texte !== peint) {
    const cible = z.contains(document.activeElement) && document.activeElement.closest('button'), rang = cible ? $$('button', z).indexOf(cible) : -1, defile = $('.vues-rang', z)?.scrollLeft || 0; z.innerHTML = peint = texte;
    if (defile) $('.vues-rang', z)?.scrollTo(defile, 0);
    if (rang >= 0) ($$('button', z)[rang] || $$('button', z).at(-1) || $('#b-qui'))?.focus({ preventScroll: true });
  }
  z.hidden = !texte; window.Affichage?.peindre();
  // Rangée vide après avoir ôté la dernière étiquette : le retour en arrière reste, à côté des deux boutons.
  const avant = vueAvant(-1), apres = vueAvant(1), seules = !texte && Boolean(avant?.puces || apres?.puces), pas = $('#pas'), dit = seules ? fleches(avant, apres) : '';
  pas.hidden = !seules; if (pas.innerHTML !== dit) pas.innerHTML = dit;
}
// Les étiquettes tiennent sur une ligne qui défile : à la souris, la molette la fait avancer aussi.
document.addEventListener('wheel', (e) => { const z = e.target.closest?.('.vues-rang'); if (!z || e.ctrlKey || z.scrollWidth <= z.clientWidth || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return; z.scrollLeft += e.deltaY; e.preventDefault(); }, { passive: false });
/* ---------- Les dernières vues ---------- */

// Une vue : son adresse (ce qui est montré, la page, la personne choisie) et le cadrage de l'arbre.
const PASSE = { vues: [], i: -1, attente: 0, touche: false, retour: false, navigateur: 0, h: 0, groupe: false }; // groupe : plusieurs réglages à la fois, un seul pas
const cadrage = () => (monde.d && etat.vue === 'arbre' ? { x: monde.v.x, y: monde.v.y, k: monde.v.k, l: monde.l, h: monde.h } : null);
const loinDe = (a, b) => { if (!a || !b) return false; const centre = (v) => [(v.l / 2 - v.x) / v.k, (v.h / 2 - v.y) / v.k], [ax, ay] = centre(a), [bx, by] = centre(b); return Math.abs(Math.log(a.k / b.k)) > 0.4 || Math.hypot(ax - bx, ay - by) * b.k > 0.4 * Math.min(b.l, b.h); };
const vueAvant = (pas) => PASSE.vues[PASSE.i + pas];
function noter(ms = 800) { PASSE.h = history.state?.i || 0; clearTimeout(PASSE.attente); PASSE.attente = setTimeout(noterTout, ms); }
// Précédent ou Suivant du navigateur, avant que la page ne change : ce qui attendait est noté (sinon la dernière vue se perd) et l'on retient le sens,
// que deux vues semblables de part et d'autre ne disent pas. Sans cela « Annuler » recule de deux.
function avantDeNaviguer(e) { if (PASSE.attente) noterTout(true); const h = e.state?.i || 0; PASSE.navigateur = Math.sign(h - PASSE.h) || -1; PASSE.h = h; }
// Ce qui attendait encore d'être noté l'est tout de suite, avant que la vue ne change.
const solder = () => { if (PASSE.attente) noterTout(); };
// avant : la vue va changer. Elle se note maintenant ou jamais ; un cadrage en mouvement ne se retient pas.
function noterTout(avant = false) {
  clearTimeout(PASSE.attente); PASSE.attente = 0; if (!pret || PASSE.groupe) return;
  if (etat.vue === 'admin') return; // l'administration n'est pas une vue : ses flèches et ⌘Z ne la concernent pas
  const bouge = (monde.but && performance.now() < monde.but.fin) || performance.now() - (monde.geste || 0) < 250;
  if (bouge && !avant) { noter(300); return; }
  const s = { a: adresse(), v: bouge ? null : cadrage(), puces: Affichage.etiquettes().length }, c = PASSE.vues[PASSE.i];
  if (PASSE.retour && c) Object.assign(c, s);
  else if (c && !memePage(c.a, s.a) && PASSE.navigateur && vueAvant(PASSE.navigateur) && memePage(vueAvant(PASSE.navigateur).a, s.a)) PASSE.i += PASSE.navigateur; // Précédent ou Suivant du navigateur
  else if (!c || !memePage(c.a, s.a) || (PASSE.touche && loinDe(c.v, s.v))) { PASSE.vues.splice(PASSE.i + 1); PASSE.vues.push(s); if (PASSE.vues.length > 60) PASSE.vues.shift(); PASSE.i = PASSE.vues.length - 1; }
  else { c.a = s.a; if (s.v) c.v = s.v; } // la même vue, à son dernier état
  PASSE.retour = PASSE.touche = false; PASSE.navigateur = 0; peindreVues();
}
function revenir(pas) {
  if (!pret) return false; if (PASSE.touche || !PASSE.retour) { monde.but = null; monde.geste = 0; noterTout(); }
  const s = vueAvant(pas); if (!s) return false;
  PASSE.i += pas; PASSE.retour = true;
  if (location.pathname + location.search !== s.a) { if (memePage(location.pathname + location.search, s.a)) history.replaceState(history.state, '', s.a); else history.pushState({ ...pasIci(), i: pasIci().i + 1, fil: [] }, '', s.a); lire(); }
  tenu = null; // le cadrage qui suit l'emporte sur celui de l'adresse
  if (s.v && etat.vue === 'arbre') monde.aller(d3.zoomIdentity.translate(s.v.x + (monde.l - s.v.l) / 2, s.v.y + (monde.h - s.v.h) / 2).scale(s.v.k), 600);
  peindreVues(); noter(900); return true;
}

/* ---------- Les surlignages ---------- */

const CLE_MARQUES = 'genealogie-surlignes', ENCRES = ['#eba300', '#e0348f', '#0094b0', '#4f9d12', '#ee5d0c', '#7c3fe0'];
let MARQUES = [], encresDe = new Map(), marquesMontrees = new Set(); // les surlignages à l'écran ne sont pas forcément ceux qu'on garde : un lien montre les siens
const marquesLecteur = () => { const l = relire(CLE_MARQUES); return Array.isArray(l) ? l.filter((m) => m && Array.isArray(m.ids)) : []; };
function garderMarques() { // on n'enregistre que ce que le lecteur vient d'ajouter ou de retirer
  const la = new Set(MARQUES.map((m) => m.cle)), garde = marquesLecteur().filter((m) => la.has(m.cle) || !marquesMontrees.has(m.cle));
  retenir(CLE_MARQUES, [...garde, ...MARQUES.filter((m) => !marquesMontrees.has(m.cle) && !garde.some((g) => g.cle === m.cle))]); marquesMontrees = la;
}
function rangerMarques() {
  for (const m of MARQUES) m.ids = m.ids.filter((x) => P.has(x));
  MARQUES = MARQUES.filter((m) => m.ids.length); encresDe = new Map();
  for (const m of MARQUES) for (const id of m.ids) encresDe.set(id, [...(encresDe.get(id) || []), ENCRES[m.c % ENCRES.length]]);
  // Les listes, les points et l'éventail prennent la même encre que l'arbre.
  let z = $('#encres'); if (!z) { z = document.createElement('style'); z.id = 'encres'; document.head.append(z); }
  z.textContent = MARQUES.map((m) => { const ids = `:is(${m.ids.map((x) => `[data-id="${CSS.escape(x)}"]`).join(',')})`, c = ENCRES[m.c % ENCRES.length];
    return `:is(.pers,.res,.moi1,.visage,.uni)${ids}{box-shadow:inset 3px 0 0 ${c};background-image:linear-gradient(90deg,${c}24,${c}0a)}.pt${ids}{outline:2.5px solid ${c};outline-offset:1.5px;opacity:1}.eventail path${ids}{stroke:${c};stroke-width:5}:is(.cites button,.chaine .q)${ids}{text-decoration:underline ${c} 3px;text-underline-offset:3px}`; }).join('');
}
function chargerMarques() { MARQUES = marquesLecteur(); rangerMarques(); marquesMontrees = new Set(MARQUES.map((m) => m.cle)); }
const surligne = (cle) => MARQUES.some((m) => m.cle === cle);
function retenirMarques() { rangerMarques(); garderMarques(); peindreVues(); peindreMarques(); monde.demander(); suivreAdresse(); }
// La même demande une seconde fois retire le surlignage.
function surligner(cle, titre, ids) {
  if (surligne(cle)) MARQUES = MARQUES.filter((m) => m.cle !== cle);
  else { const libres = ENCRES.map((_, i) => i).filter((i) => !MARQUES.some((m) => m.c === i)); MARQUES.push({ cle, titre, ids: [...ids], c: libres[0] ?? MARQUES.length % ENCRES.length }); }
  retenirMarques();
}
function peindreMarques() {
  const z = $('#marques'); if (z.hidden) return; if (!MARQUES.length) { z.hidden = true; return; }
  z.innerHTML = `<h3>Surlignés</h3><ul>${MARQUES.map((m) => `<li><i style="background:${ENCRES[m.c % ENCRES.length]}"></i><button type="button" data-voir-marque="${html(m.cle)}">${html(m.titre)}${m.ids.length > 1 ? `<small>${pluriel(m.ids.length, 'personne')}</small>` : ''}</button><button type="button" class="vues-x" data-oter="${html(m.cle)}" aria-label="Retirer le surlignage : ${html(m.titre)}" title="Retirer">${fleche('m4.500 4.500 7 7M11.500 4.500l-7 7')}</button></li>`).join('')}</ul><button type="button" class="cestmoi" data-oter-tout>Tout retirer</button>`;
}
function ouvrirMarques(oui) {
  const z = $('#marques'), b = $('[data-marques]'); z.hidden = !oui; b?.setAttribute('aria-expanded', oui); if (!oui) return;
  peindreMarques(); const r = b.getBoundingClientRect(); z.style.left = `${Math.max(8, Math.min(r.left, innerWidth - z.offsetWidth - 8))}px`; z.style.top = `${r.bottom + 6}px`; $('button', z)?.focus({ preventScroll: true });
}
function allerAux(ids) {
  if (ids.length === 1) { choisir(ids[0]); return; }
  if (etat.vue !== 'arbre') { montrer('arbre'); marges(); monde.mesurer(); }
  if (etat.choisi || etat.nom) eteindre(); rendreVisibles(ids.slice(0, 150)); monde.vers(ids, 750, 0.9); ecrire();
}
// Sur l'arbre : un trait de couleur autour de la fiche, visible même de très loin.
function dessinerEncres(c, visibles, k) {
  if (!encresDe.size) return; const w = Math.max(3.5, 3 / k); c.lineWidth = w;
  for (const [g, x, y] of visibles) { const l = encresDe.get(g.id); if (!l) continue; l.slice(0, 3).forEach((encre, i) => { const e = w * (i + 0.5) + 0.5; c.strokeStyle = encre; c.beginPath(); c.roundRect(x + 1 - e, y - e + 0.5, g.w - 2 + 2 * e, g.h - 1 + 2 * e, 7 + e); c.stroke(); }); }
}

/* ---------- Mise en place ---------- */

// La page Noms arrive en ne plaçant que les lignes à l'écran (style.css). Une fois qu'on est descendu, elle se redessine entière : ce qu'on lisait ne bouge pas.
{ const noms = montrerNoms; montrerNoms = () => { const s = $('#noms'), bas = s.scrollTop > 8, t = bas && !s.classList.contains('entiere') ? ancreDe(s) : ''; s.classList.toggle('entiere', bas); noms(); if (t) poserAncre(s, t); }; }

// Noms et Vies se réécrivent en entier à chaque visite : une fois qu'on en est parti, leurs milliers d'éléments ne servent plus.
{ const va = montrer, quand = window.requestIdleCallback || setTimeout; let t = 0; montrer = (vue) => { va(vue); clearTimeout(t); t = setTimeout(() => quand(() => { for (const v of ['noms', 'vies']) if (etat.vue !== v) $(`#${v}`).replaceChildren(); }), 1200); }; }

function poserVues() {
  chargerMarques(); monde.surligner = dessinerEncres;
  monde.zoom.on('end.vue', (e) => { if (e.sourceEvent) { PASSE.touche = true; noter(); } });
}
$('.zoom').addEventListener('click', () => { PASSE.touche = true; noter(); });
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('#vues button, #pas button'); if (!b) return; const x = b.dataset;
  if (x.pas) revenir(+x.pas); else if ('toutRemettre' in x) Affichage.toutRemettre(); else if (x.raz) Affichage.raz(x.raz); else if (x.panneau) Affichage.ouvrir(x.panneau); else if ('marques' in x) ouvrirMarques($('#marques').hidden);
});
$('#marques').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
  if (x.oter) { MARQUES = MARQUES.filter((m) => m.cle !== x.oter); retenirMarques(); if (!MARQUES.length) ouvrirMarques(false); else $('button', $('#marques'))?.focus(); }
  else if ('oterTout' in x) { MARQUES = []; retenirMarques(); ouvrirMarques(false); }
  else if (x.voirMarque) { const m = MARQUES.find((q) => q.cle === x.voirMarque); ouvrirMarques(false); if (m) allerAux(m.ids); }
});
document.addEventListener('pointerdown', (e) => { if (!$('#marques').hidden && !e.target.closest('#marques,[data-marques],.menu,.voile-menu')) ouvrirMarques(false); });
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#marques').hidden) { ouvrirMarques(false); $('[data-marques]')?.focus(); e.stopImmediatePropagation(); return; }
  if (!(e.metaKey || e.ctrlKey) || e.altKey || etat.vue === 'admin' || e.target.matches?.('input,textarea,[contenteditable]') || document.querySelector('dialog[open]')) return;
  const k = e.key.toLowerCase(); if (k !== 'z' && k !== 'y') return; e.preventDefault(); revenir(k === 'y' || e.shiftKey ? 1 : -1);
}, true);
