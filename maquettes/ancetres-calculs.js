// L'éventail des ancêtres : ce qui se calcule sans écran. Qui tient quelle place, quel angle elle prend, quels anneaux, et ce qu'on y écrit.
//
// Une « place » n'est pas une personne : un ancêtre atteint par plusieurs lignes en tient plusieurs, et ses parents avec lui. Leur nombre double
// à chaque génération : elles naissent donc à la demande, quand on les regarde, jamais toutes d'avance.
// Un angle va de -DEMI à DEMI, zéro en haut. L'unité de longueur est la largeur du premier anneau.

const DEMI = 95 * Math.PI / 180; // un peu plus d'un demi-tour
const DISQUE = 1.35, SERRE = 0.9; // le disque du milieu, et ce que chaque anneau garde de la largeur du précédent
// Le bord extérieur de la génération h ; h peut tomber entre deux générations pendant qu'une branche se déplie.
const rayonDe = (h) => (h <= -1 ? 0 : h < 0 ? DISQUE * (1 + h) : DISQUE + (1 - SERRE ** h) / (1 - SERRE));
const generationA = (r) => (r < 0 ? 0 : r <= DISQUE ? 0 : ((x) => (x <= 0 ? Infinity : Math.ceil(Math.log(x) / Math.log(SERRE) - 1e-9)))(1 - (r - DISQUE) * (1 - SERRE)));

const NIVEAUX_TEINTE = 8, MINCE = 0.035; // MINCE : ce que garde une branche dont on ne sait presque rien
class Eventail {
  constructor(moi) { this.savoirs = new Map(); this.profondeurs = new Map(); this.places = 0; this.racine = this.creer(moi, null, 0); }
  creer(id, enfant, cote) { this.places++; return { id, enfant, cote, g: enfant ? enfant.g + 1 : 0, c: !enfant ? '' : enfant.c.length < NIVEAUX_TEINTE ? enfant.c + 'pm'[cote] : enfant.c, haut: null, part: null, vu: 0 }; }
  parents(id) { const f = P.get(id)?.famille; return [f?.pere, f?.mere].map((q) => (q && P.has(q) ? q : null)); }
  // Le père et la mère d'une place. Une boucle dans les données (quelqu'un au-dessus de lui-même) s'arrête là.
  haut(n) {
    if (n.haut) return n.haut;
    return n.haut = this.parents(n.id).map((q, i) => { if (q == null) return null; for (let x = n; x; x = x.enfant) if (x.id === q) return null; return this.creer(q, n, i); });
  }
  // Combien de places on connaît derrière quelqu'un, lui compris, et sur combien de générations. Compté par personne, une seule fois.
  savoir(id) {
    const garde = this.savoirs.get(id); if (garde !== undefined) return garde; this.savoirs.set(id, 0); let n = 1, p = 0;
    for (const q of this.parents(id)) if (q != null) { n += this.savoir(q); p = Math.max(p, 1 + (this.profondeurs.get(q) ?? 0)); }
    this.savoirs.set(id, n); this.profondeurs.set(id, p); return n;
  }
  profondeur(id) { this.savoir(id); return this.profondeurs.get(id); }
  etendue(n) { return rayonDe(this.profondeur(n.id)); }
  // La part du père dans l'angle de l'enfant : selon ce qu'on connaît derrière chacun, adouci près du centre pour que le côté le moins connu y reste lisible.
  // « egales » : 0 pour cela, 1 pour deux moitiés pareilles, entre les deux pendant le passage de l'une à l'autre.
  part(n, egales = 0) {
    if (egales >= 1) return 0.5;
    if (n.part == null) {
      const [a, b] = this.parents(n.id).map((q) => (q == null ? 0 : this.savoir(q))), e = Math.min(0.8, 0.35 + n.g * 0.064), x = a ? a ** e : 0, y = b ? b ** e : 0;
      n.part = !a && !b ? 0.5 : Math.max(MINCE, Math.min(1 - MINCE, x / (x + y)));
    }
    return n.part + (0.5 - n.part) * egales;
  }
  // La place dans celle d'où l'on regarde, de 0 à 1 ; null si elle n'est pas au-dessus.
  intervalle(n, base = this.racine, egales = 0) {
    const suite = []; let x = n; for (; x && x !== base; x = x.enfant) suite.push(x); if (!x) return null;
    let u = 0, l = 1; for (const y of suite.reverse()) { const p = this.part(y.enfant, egales); if (y.cote) { u += l * p; l *= 1 - p; } else l *= p; } return [u, u + l];
  }
  chemin(n) { let s = ''; for (let x = n; x.enfant; x = x.enfant) s = 'pm'[x.cote] + s; return s; }
  placeDe(chemin) { let n = this.racine; for (const l of chemin) { n = this.haut(n)['pm'.indexOf(l)]; if (!n) return null; } return n; }
  contient(base, n) { let x = n; while (x && x !== base) x = x.enfant; return Boolean(x); }
  // Toutes les places d'une personne, de la génération la plus proche à la plus lointaine : on ne monte que par ceux qui mènent à elle.
  placesDe(id, max = 400) {
    if (id === this.racine.id) return [this.racine]; this.savoir(this.racine.id); const route = new Set([id]); for (const x of route) for (const e of enfantsDe(x)) if (this.savoirs.has(e) || e === this.racine.id) route.add(e);
    const r = []; if (!route.has(this.racine.id)) return r;
    let rang = [this.racine], n = 0; while (rang.length && r.length < max && n < 60000) { const suite = []; for (const x of rang) for (const y of this.haut(x)) { if (!y || !route.has(y.id)) continue; n++; if (y.id === id) { r.push(y); if (r.length >= max) break; } else suite.push(y); } rang = suite; }
    return r.slice(0, max);
  }
  // La place voisine sur le même anneau, à gauche (-1) ou à droite (1).
  voisine(n, sens, base = this.racine) {
    const premiere = (x, reste) => { if (!reste) return x; const h = this.haut(x); for (const i of sens > 0 ? [0, 1] : [1, 0]) { const y = h[i] && premiere(h[i], reste - 1); if (y) return y; } return null; };
    for (let x = n, reste = 0; x !== base && x.enfant; x = x.enfant, reste++) if (x.cote === (sens > 0 ? 0 : 1)) { const v = this.haut(x.enfant)[1 - x.cote], y = v && premiere(v, reste); if (y) return y; }
    return null;
  }
  // Ce qu'on n'a pas regardé depuis longtemps est oublié : les places reviendront à la demande.
  elaguer(avant, garder = new Set()) {
    const voir = (n) => { if (!n.haut) return; for (const y of n.haut) if (y) voir(y); if (n.haut.every((y) => !y || (y.vu < avant && !y.haut && !garder.has(y)))) { this.places -= n.haut.filter(Boolean).length; n.haut = null; } }; voir(this.racine);
  }
}

// Parcourir ce qui se voit, et rien d'autre. q : { o (génération mise au centre), k (échelle), a0, a1 (angles visibles), r0, r1 (rayons visibles), max (rayon du bord), seuil (px), egales, vu,
// n (combien de générations on montre), rayon (le bord de chacune), fil }.
// « place » reçoit une place et sa case ; « vide » le parent inconnu d'une place connue. Une branche plus fine que le seuil n'est pas suivie case par case :
// « fil » la reçoit d'un trait, de sa génération à la dernière qu'on lui connaît. Les places peuvent être des millions, il n'y a jamais plus de fils que de points sur le bord.
function parcourirEventail(ev, base, a0, a1, q, place, vide) {
  let n = 0; const bord = Math.min(q.max, q.r1), R = q.rayon || rayonDe, N = q.n ?? Infinity;
  const voir = (x, u, v) => {
    const h = x.g - q.o; if (v < q.a0 || u > q.a1 || h > N) return; const ri = R(h - 1) * q.k; if (ri > q.r1) return;
    if ((v - u) * Math.max(bord, ri) < q.seuil) { if (q.fil && h > 0) { const rf = R(Math.min(h + ev.profondeur(x.id), N)) * q.k; if (rf > q.r0) q.fil(x, (u + v) / 2, ri, rf); } return; }
    const re = R(h) * q.k; n++; x.vu = q.vu; if (re > q.r0 && re > 0.5) place(x, u, v, ri, re);
    const haut = ev.haut(x), m = u + (v - u) * ev.part(x, q.egales);
    if (haut[0]) voir(haut[0], u, m); else if (vide) sans(x, 0, u, m, h); if (haut[1]) voir(haut[1], m, v); else if (vide) sans(x, 1, m, v, h);
  };
  const sans = (x, cote, u, v, h) => { if (v < q.a0 || u > q.a1 || h >= N) return; const ri = R(h) * q.k, re = R(h + 1) * q.k; if (re > q.r0 && ri < q.r1 && re - ri > 3 && (v - u) * re > 3) vide(x, cote, u, v, ri, re); };
  voir(base, a0, a1); return n;
}
// Ce qui est sous un point, donné par son rayon (px) et son angle : { n }, { vide, cote } ou null.
function toucherEventail(ev, base, a0, a1, q, r, a) {
  const R = q.rayon || rayonDe, N = q.n ?? Infinity; if (r <= R(base.g - q.o) * q.k) return { n: base }; if (a < a0 || a > a1) return null;
  for (let x = base, u = a0, v = a1; x.g + 1 - q.o <= N;) {
    const m = u + (v - u) * ev.part(x, q.egales), cote = a < m ? 0 : 1, y = ev.haut(x)[cote]; if (cote) u = m; else v = m;
    if (r <= R(x.g + 1 - q.o) * q.k) return y ? { n: y } : { vide: x, cote }; if (!y) return null; x = y;
  }
  return null;
}

// Une branche trop fine se dessine d'un trait : la place qu'il montre à la génération g, celle derrière qui l'on connaît le plus de monde.
function placeAuFil(ev, x, g) {
  let n = x; while (n.g < g) { const l = ev.haut(n).filter((y) => y && y.g + ev.profondeur(y.id) >= g), y = l.length > 1 && ev.savoir(l[1].id) > ev.savoir(l[0].id) ? l[1] : l[0]; if (!y) { const h = ev.haut(n).filter(Boolean); if (!h.length) return n; n = h[0]; } else n = y; } return n;
}

/* ---------- Compter les places ---------- */

// Une personne compte à chacune de ses places, sans les parcourir une à une : génération après génération, chacun avec le nombre des siennes.
// suite(id) : ses parents, ou ses enfants ; fond : la profondeur connue (une boucle dans les données ne tourne pas). Rend une Map(id -> places) par génération.
function placesParGeneration(id, suite, fond) {
  const r = []; let rang = new Map([[id, 1]]);
  while (r.length < fond) { const n = new Map(); for (const [x, k] of rang) for (const y of suite(x)) n.set(y, (n.get(y) || 0) + k); r.push((rang = n)); }
  return r;
}
// Les places que « garde » retient jusqu'à la génération « jusqu », et les personnes différentes qui les tiennent.
function compterPlaces(rangs, garde = () => true, jusqu = Infinity) {
  let places = 0; const vus = new Set(); for (const rang of rangs.slice(0, jusqu)) for (const [x, k] of rang) if (garde(x)) { places += k; vus.add(x); } return { places, personnes: vus.size };
}
// Génération par génération : les places connues, et les personnes qu'aucune génération plus proche ne tenait déjà.
function nouveauxParGeneration(rangs, garde = () => true) {
  const vus = new Set(); return rangs.map((rang) => { let places = 0, nouveaux = 0; for (const [x, k] of rang) if (garde(x)) { places += k; if (!vus.has(x)) { vus.add(x); nouveaux++; } } return { places, nouveaux }; });
}
// Les doublons : combien de fois chacun apparaît jusqu'à la génération « jusqu ».
function foisParPersonne(rangs, jusqu = Infinity) { const r = new Map(); for (const rang of rangs.slice(0, jusqu)) for (const [x, k] of rang) r.set(x, (r.get(x) || 0) + k); return r; }
const PALIERS_FOIS = [[1, '1 fois'], [2, '2 fois'], [3, '3 ou 4 fois'], [5, '5 à 9 fois'], [10, '10 à 49 fois'], [50, '50 fois et plus']];
const palierFois = (k) => PALIERS_FOIS.findLastIndex(([min]) => k >= min);
// La légende : les personnes différentes de chaque palier, et combien apparaissent plusieurs fois.
function bilanFois(fois, garde = () => true) {
  const paliers = PALIERS_FOIS.map(() => 0); let personnes = 0; for (const [x, k] of fois) if (garde(x)) { paliers[palierFois(k)]++; personnes++; }
  return { paliers, personnes, plusieurs: personnes - paliers[0] };
}
// Les places d'une branche, sa tête comprise, sur « d » générations au-delà d'elle. Chacun n'est compté qu'une fois pour toutes.
function compteurDeBranche(suite, garde = () => true) {
  const memo = new Map(), de = (id, d = Infinity) => {
    const k = d === Infinity ? id : `${id} ${d}`; let n = memo.get(k); if (n !== undefined) return n; memo.set(k, 0);
    n = garde(id) ? 1 : 0; if (d > 0) for (const q of suite(id)) n += de(q, d - 1); memo.set(k, n); return n;
  };
  return de;
}
// Après le nombre de places, les personnes différentes ; rien quand personne ne revient.
const dontPersonnes = ({ places, personnes }) => (personnes >= places ? '' : personnes > 1 ? `, dont ${personnes.toLocaleString('fr-FR')} personnes différentes` : ', une seule et même personne');

/* ---------- Ce qu'on lit dans une case, selon sa taille à l'écran ---------- */

const POLICE_MIN = 6.5, POLICE_MAX = 15.5, INTERLIGNE = 1.16;
// t : les largeurs, pour un corps de 1 : pre (prénom), nom, une (les deux à la suite), ans. L : la place dans le sens de la lecture, T : dans l'autre.
// Du plus riche au plus simple : le premier contenu qui se lit bien l'emporte. Rend { mode, f (corps), ecu (hauteur du blason), w (longueur, corps 1) } ;
// modes : 0 couleur, 1 blason, 2 nom seul, 3 nom entier sur une ligne, 4 sur deux, 5 et 6 : les mêmes et les années.
// « couche » : on lit le long du rayon ; le blason se met alors au bout des mots, sinon au-dessus.
const PETIT = 0.82, HAUTEURS = [0, 0, 1, 1, 2, 1 + PETIT, 2 + PETIT];
function contenuDeCase(t, L, T, armes, couche = false) { // le blason demandé est toujours là : s'il ne tient pas avec les mots, ce sont eux qui s'en vont. Le nom, jamais le prénom sans lui.
  const place0 = L - Math.min(16, 3 + L * 0.08), haut0 = T - Math.min(9, T * 0.16), deux = Boolean(t.pre && t.nom), aise = Math.max(0, Math.min(1, (Math.min(L, T) - 70) / 220)), plafond = POLICE_MAX + 8.5 * aise, long = Math.max(t.pre, t.nom); // une très grande case parle un peu plus fort
  const mieux = (a, b) => (a && b ? (b.f > a.f * 1.08 ? b : a) : a || b);
  const lire = (place, haut) => { // du plus riche au plus simple
    if (place <= 0 || haut < POLICE_MIN) return null; const essai = (mode, w, min) => { const f = Math.min(plafond, place / w, haut / (HAUTEURS[mode] * INTERLIGNE)); return f >= min ? { mode, f, ecu: 0, w } : null; };
    return (t.ans && mieux(deux && essai(6, Math.max(long, t.ans * PETIT), 8.6), essai(5, Math.max(t.une, t.ans * PETIT), 8.6))) || mieux(deux && essai(4, long, 7.4), t.une ? essai(3, t.une, deux ? 7.4 : POLICE_MIN) : null) || (deux ? essai(2, t.nom, POLICE_MIN) : null);
  };
  let r = lire(place0, haut0); if (!armes) return r || { mode: 0, f: 0, ecu: 0, w: 0 };
  const grand = 46 + 64 * aise, petit = couche ? Math.min(15, T * 0.8) : 15, reste = (q) => (couche ? Math.min(L - q.w * q.f - 14, T * 0.8) : haut0 - q.f * INTERLIGNE * HAUTEURS[q.mode] - 3);
  let seul = null; // le nom sans le prénom, sous le plus grand blason possible : seulement si un blason plus petit ne garde pas les deux
  for (let e = petit; e >= 7; e -= 2) {
    const q = r && reste(r) >= e ? r : couche ? lire(place0 - e - 8, haut0) : lire(place0, haut0 - e - 3); if (!q) continue;
    q.ecu = Math.min(grand, Math.max(e, reste(q))); if (q.mode > 2 || !deux) return q; seul ||= q;
  }
  if (seul) return seul;
  const c = Math.min(L, T) * 0.86; return { mode: 1, f: 0, ecu: Math.min(30, c), w: 0 };
}
// Une case titrée : le titre d'abord, puis le prénom, puis le nom si la terre ne le dit pas. Étroite, le titre passe sur deux lignes puis s'abrège.
// formes : le titre, de la plus entière à la plus courte, chacune en lignes [mot, largeur] ; pre, nom, ans : [mot, largeur] ou rien. null : aucune ne se lit, le nom reprend sa place.
function contenuTitre({ formes, pre, nom, ans }, L, T, armes, couche = false) {
  const place0 = L - Math.min(16, 3 + L * 0.08), haut0 = T - Math.min(9, T * 0.16), aise = Math.max(0, Math.min(1, (Math.min(L, T) - 70) / 220)), plafond = POLICE_MAX + 8.5 * aise, essais = [];
  const titres = formes.map((f) => f.map(([m, w]) => [m, 't', '', w])), p = pre && [pre[0], 0, '', pre[1]], n = nom && [nom[0], 2, '', nom[1]], a = ans && [ans[0], 2, '', ans[1]];
  if (p) for (const t of titres) { if (n && a) essais.push([[...t, p, n, a], 8.6]); if (n || a) essais.push([[...t, p, n || a], 8.6]); essais.push([[...t, p], 7.4]); }
  for (const t of titres) essais.push([t, 7.4]);
  for (const t of titres) essais.push([t, POLICE_MIN]);
  const lire = (place, haut) => {
    if (place <= 0 || haut < POLICE_MIN) return null;
    for (const [lignes, min] of essais) {
      let w = 0, h = 0; for (const [, sorte, , l] of lignes) { const k = sorte === 2 ? PETIT : 1; h += k; w = Math.max(w, l * k); }
      const f = Math.min(plafond, place / w, haut / (h * INTERLIGNE)); if (f >= min) return { mode: 3 + lignes.length, f, ecu: 0, w, h, lignes };
    }
    return null;
  };
  if (!armes) return lire(place0, haut0);
  const grand = 46 + 64 * aise;
  for (let e = couche ? Math.min(15, T * 0.8) : 15; e >= 7; e -= 2) {
    const q = couche ? lire(place0 - e - 8, haut0) : lire(place0, haut0 - e - 3); if (!q) continue;
    q.ecu = Math.min(grand, Math.max(e, couche ? Math.min(L - q.w * q.f - 14, T * 0.8) : haut0 - q.f * INTERLIGNE * q.h - 3)); return q;
  }
  return null;
}
// Le long de l'arc, ou le long du rayon : là où les mots seront les plus grands. Ne dépend que de la forme de la case, pas du grossissement : on n'en change pas en s'approchant.
function lireCouche(t, L, T) {
  const taille = (l, h) => Math.max(Math.min(l / (t.une || 1), h), Math.min(l / (Math.max(t.pre, t.nom) || 1), h / 2));
  return taille(T, L) > taille(L, T) * 1.12;
}

/* ---------- L'endroit regardé, dans l'adresse ---------- */

// Le grossissement par rapport à la vue entière, puis le point au milieu de l'écran, en unités de l'éventail : le même sur un écran d'une autre taille.
const ecrireOeil = ({ z, x, y }) => `${+z.toPrecision(5)}_${+x.toPrecision(9)}_${+y.toPrecision(9)}_u`;
function lireOeil(t) { // « _u » distingue ces adresses des anciennes, faites pour un autre dessin : celles-là montrent tout
  const m = /^(\d[\d.e+-]{0,14})_(-?\d[\d.e+-]{0,18})_(-?\d[\d.e+-]{0,18})_u$/.exec(t || ''); if (!m) return null; const [z, x, y] = m.slice(1).map(Number);
  return [z, x, y].every(Number.isFinite) && z > 0 ? { z: Math.max(0.5, Math.min(GROS_MAX, z)), x: Math.max(-14, Math.min(14, x)), y: Math.max(-14, Math.min(14, y)) } : null;
}
const GROS_MAX = 20000;
const cheminValable = (c) => (/^[pm]{1,400}$/.test(c || '') ? c : '');

/* ---------- Combien de générations montrer ---------- */

const GENS_DE_BASE = 8, PAS_GENS = [2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20];
// Les choix proposés à quelqu'un dont on connaît « fond » générations : jamais plus loin que ce qu'on sait, huit toujours. Infinity : toutes.
// « huit » faux : pour des descendants, le dernier choix est ce qu'on en connaît.
const choixGens = (fond, huit = true) => [...PAS_GENS.filter((n) => (huit && n === GENS_DE_BASE) || n < fond || (n === fond && n <= GENS_DE_BASE)), ...(fond > GENS_DE_BASE ? [Infinity] : [])];
// Le nombre montré : ce qu'on a choisi, sinon huit sur la page et toutes dans l'exploration, dans la limite de ce qu'on connaît.
const gensMontrees = (choix, fond, explore) => Math.min(choix ?? (explore ? Infinity : GENS_DE_BASE), Math.max(fond, choix == null && explore ? 1 : Math.min(choix ?? GENS_DE_BASE, GENS_DE_BASE)));
const gensPour = (g, fond) => choixGens(fond).find((n) => n >= g) ?? Infinity; // le plus petit choix où cette génération se voit
const ecrireGens = (n) => (n === Infinity ? 'toutes' : String(n));
const lireGens = (t) => (t === 'toutes' ? Infinity : PAS_GENS.includes(Number(t)) ? Number(t) : null);

/* ---------- Ce que l'adresse dit de la page ---------- */

// « /ancetres/nils », puis la personne ou le nom éclairés. La page d'origine n'écrit rien d'autre ; ce qui en diffère est un paramètre.
const adresseAncetres = (chemin, moi, { choisi = null, nom = null } = {}) => chemin('ancetres', moi, ...(choisi ? ['personne', choisi] : nom ? ['nom', nom] : []));
const REGLES_ANCETRES = { largeur: 'utile', couleurs: 'branches' }, VALEURS_ANCETRES = { largeur: ['utile', 'egale'], couleurs: ['branches', 'epoques'] };
// v : { explore, haut (ses ancêtres sont montrés), gens (les leurs), descendants (les siens le sont), gensBas (les leurs), blasons, armes, largeur, couleurs } ; lu : les réglages du lecteur, qu'une adresse à soi n'a pas à répéter ; copie : pour quelqu'un d'autre.
function ecrireAncetres(q, v, { copie = false, lu = REGLES_ANCETRES } = {}) {
  if (v.explore) q.set('explorer', '1'); if (v.gens != null && v.haut !== false && (v.explore || v.gens !== GENS_DE_BASE)) q.set('gens', ecrireGens(v.gens)); if (v.blasons) q.set('blasons', '1'); if (v.armes) q.set('armes', '1'); if (v.descendants && v.gensBas != null) q.set('descendants', ecrireGens(v.gensBas));
  if (v.explore) for (const k of ['largeur', 'couleurs']) if (v[k] !== REGLES_ANCETRES[k] || (!copie && v[k] !== lu[k])) q.set(k, v[k]);
}
function lireAncetres(q, lu = REGLES_ANCETRES) {
  const l = (k) => (VALEURS_ANCETRES[k].includes(q.get(k)) ? q.get(k) : lu[k]), gensBas = lireGens(q.get('descendants')); return { gens: lireGens(q.get('gens')), blasons: q.get('blasons') === '1', armes: q.get('armes') === '1', gensBas, largeur: l('largeur'), couleurs: l('couleurs') };
}
