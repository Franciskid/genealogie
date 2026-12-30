// L'éventail des descendants : ce qui se calcule sans écran. Qui tient quelle place sous la personne du centre, quel angle elle prend,
// quels anneaux, ses couleurs et ce qu'on lit dessus. Les places naissent à la demande : seul ce qui se voit est parcouru.

const GENS_DESC_DEFAUT = 6; // ce qu'on ouvre d'abord : lisible et rapide même derrière un ancêtre très ancien
const DEMI_DUO = 88.5 * Math.PI / 180; // laisse un mince jour horizontal entre ancêtres en haut et descendants en bas
// Les anneaux de la page pour n générations de descendants : larges quand on en connaît peu, jusqu'au même bord qu'au-dessus.
const COURONNES_DESC_PLAN = [
  null,
  [185],
  [165, 245],
  [135, 165, 210],
  [118, 128, 138, 126],
  [100, 110, 112, 98, 90],
  [92, 98, 102, 88, 70, 60],
];
const COURONNES_DESC_LONG = [76, 84, 90, 86, 76, 62, 36, 20];

// seul : sans les ancêtres au-dessus. Une ou deux générations s'y donnent plus de largeur.
const COURONNES_DESC_SEUL = [null, [300], [200, 250]];
function couronnesDescDe(n, r0 = typeof CREUX_EVENTAIL !== 'undefined' ? CREUX_EVENTAIL : 66, seul = false) {
  const bord = typeof BORD_EVENTAIL !== 'undefined' ? BORD_EVENTAIL : 576;
  if (n <= 0) return { bords: [r0], f: 1 };
  const plan = (seul && COURONNES_DESC_SEUL[n]) || COURONNES_DESC_PLAN[n], bruts = plan
    ? [...plan]
    : Array.from({ length: n }, (_, i) => COURONNES_DESC_LONG[i] ?? 16 * 0.93 ** (i - 7));
  const somme = bruts.reduce((a, b) => a + b, 0);
  const dispo = Math.max(40, bord - r0);
  const echelle = n <= 2 ? Math.min(1, dispo / somme) : dispo / somme;
  const bords = [r0];
  for (const w of bruts) bords.push(bords.at(-1) + w * echelle);
  return { bords, f: echelle < 1 ? Math.max(0.85, echelle) : 1 };
}

// En Exploration, élargir les anneaux du bas quand on connaît peu de générations, pour qu'ils restent aussi lisibles que ceux du haut.
function rayonDescLibre(h, nBas, fondHaut = 8) {
  if (h <= 0) return rayonDe(h);
  const rBrut = rayonDe(Math.max(1, nBas));
  const rHaut = rayonDe(Math.min(Math.max(fondHaut || 8, 8), 18));
  const rCible = Math.max(rBrut, Math.min(rHaut, DISQUE + nBas * 2.35));
  const echelle = rBrut > DISQUE ? (rCible - DISQUE) / (rBrut - DISQUE) : 1;
  return DISQUE + (rayonDe(Math.min(h, nBas)) - DISQUE) * echelle;
}

// Combien de générations de descendants montrer : le choix fait, sinon un nombre lisible à l'ouverture, toujours borné à ce qu'on connaît.
const gensDescMontrees = (choix, fond) => (fond <= 0 ? 0 : Math.min(choix ?? GENS_DESC_DEFAUT, fond));

const cheminDescValable = (c) => (/^d\d+(?:\.\d+){0,120}$/.test(c || '') ? c : '');

// Un éventail de descendants : chaque personne a un nombre quelconque d'enfants, rangés par union puis par naissance, de gauche à droite.
// Une personne revenue par mariage entre cousins tient plusieurs places, comme chez les ancêtres.
class EventailDescendance {
  constructor(moi) {
    this.savoirs = new Map();
    this.profondeurs = new Map();
    this.enfantsMap = new Map();
    this._enCours = new Set();
    this.places = 0;
    this.racine = this.creer(moi, null, 0, null);
    // Les couleurs suivent les enfants de la « tête » : la personne du centre, ou, avec un seul enfant, le premier plus bas qui en a plusieurs.
    let t = this.racine; const vus = new Set([moi]);
    for (let l; (l = this.enfantsOrdonnes(t.id)).length === 1 && !vus.has(l[0].id);) { vus.add(l[0].id); t = this.bas(t)[0]; }
    this.tete = t; for (let x = t; x; x = x.parent) x.branche = x.sous = -1;
  }
  creer(id, parent, rang, union) {
    this.places++;
    const g = parent ? parent.g + 1 : 0;
    const h = g - (this.tete?.g || 0); // le rang compté depuis la tête
    const branche = h <= 0 ? -1 : h === 1 ? rang : parent.branche;
    const sous = h <= 1 ? -1 : h === 2 ? rang : parent.sous;
    return { id, parent, rang, g, h, branche, sous, union, desc: true, bas: null, parts: null, vu: 0 };
  }
  // Les enfants d'une personne : demi-frères groupés par union (dans l'ordre des unions), puis par année de naissance.
  enfantsOrdonnes(id) {
    let l = this.enfantsMap.get(id);
    if (l) return l;
    const p = P.get(id);
    if (!p || !p.unions?.length) { this.enfantsMap.set(id, (l = [])); return l; }
    const anEnfant = (e) => { const pe = P.get(e); return pe?.ne ?? pe?.yPos ?? Infinity; };
    const unionsTriees = p.unions.map((u, idx) => {
      const es = (u.enfants || []).filter((e) => P.has(e));
      const minE = es.length ? Math.min(...es.map(anEnfant)) : Infinity;
      return { u, idx, es, an: u.annee ?? minE };
    }).sort((a, b) => (a.an !== b.an ? a.an - b.an : a.idx - b.idx));
    const vus = new Set();
    l = [];
    for (const { u, es } of unionsTriees) {
      const tries = es.map((e, idx) => ({ e, idx, an: anEnfant(e) }))
        .sort((a, b) => (a.an !== b.an ? a.an - b.an : a.idx - b.idx));
      for (const { e } of tries) {
        if (vus.has(e) || e === id) continue;
        vus.add(e);
        l.push({ id: e, union: u });
      }
    }
    this.enfantsMap.set(id, l);
    return l;
  }
  // Les places enfants d'une place. Une boucle dans les données (quelqu'un parmi ses propres descendants) s'arrête là.
  bas(n) {
    if (n.bas) return n.bas;
    const res = [];
    for (const { id: q, union } of this.enfantsOrdonnes(n.id)) {
      let boucle = false;
      for (let x = n; x; x = x.parent) if (x.id === q) { boucle = true; break; }
      if (!boucle) res.push(this.creer(q, n, res.length, union));
    }
    return (n.bas = res);
  }
  // Combien de places on connaît derrière quelqu'un, lui compris, et sur combien de générations. Compté une seule fois par personne, à l'abri des boucles.
  savoir(id) {
    const garde = this.savoirs.get(id);
    if (garde !== undefined) return garde;
    if (this._enCours.has(id)) return 0;
    this._enCours.add(id);
    let n = 1, prof = 0;
    for (const { id: q } of this.enfantsOrdonnes(id)) {
      if (this._enCours.has(q)) continue;
      n = Math.min(1e15, n + this.savoir(q));
      prof = Math.max(prof, 1 + (this.profondeurs.get(q) ?? 0));
    }
    this._enCours.delete(id);
    this.savoirs.set(id, n);
    this.profondeurs.set(id, prof);
    return n;
  }
  profondeur(id) { this.savoir(id); return this.profondeurs.get(id) ?? 0; }
  // Les coupures cumulées [0, ..., 1] entre les enfants d'une place.
  // Adouci près du centre (comme Eventail.part) avec un plancher pour qu'un enfant sans descendance garde une case lisible.
  parts(n, egales = 0) {
    const enfants = this.bas(n), k = enfants.length;
    if (k <= 1) return [0, 1];
    if (egales >= 1) return Array.from({ length: k + 1 }, (_, i) => i / k);
    if (!n.parts) {
      const e = n.g === 0 ? 0.32 : n.g === 1 ? 0.3 : Math.min(0.8, 0.35 + n.g * 0.064);
      const poids = enfants.map((c) => {
        const s = Math.max(1, this.savoir(c.id)) ** e;
        if (n.g === 0) {
          const nbE = this.enfantsOrdonnes(c.id).length;
          return Math.max(s, (nbE + 1) ** 0.68);
        }
        return s;
      });
      const total = poids.reduce((s, w) => s + w, 0) || k;
      const plancher = Math.min(n.g <= 1 ? 0.065 : MINCE, 0.5 / k);
      const cum = [0];
      let acc = 0;
      for (let i = 0; i < k; i++) {
        acc += plancher + (1 - k * plancher) * (poids[i] / total);
        cum.push(i === k - 1 ? 1 : acc);
      }
      n.parts = cum;
    }
    if (egales <= 0) return n.parts;
    return n.parts.map((p, i) => p + (i / k - p) * egales);
  }
  // La place dans celle d'où l'on regarde, de 0 (gauche, aîné) à 1 (droite, benjamin) ; null si elle n'est pas dessous.
  intervalle(n, base = this.racine, egales = 0) {
    const suite = [];
    let x = n;
    for (; x && x !== base; x = x.parent) suite.push(x);
    if (!x) return null;
    let u = 0, l = 1;
    for (const y of suite.reverse()) {
      const ps = this.parts(y.parent, egales);
      const a = ps[y.rang], b = ps[y.rang + 1];
      u += l * a;
      l *= b - a;
    }
    return [u, u + l];
  }
  chemin(n) {
    const s = [];
    for (let x = n; x.parent; x = x.parent) s.push(x.rang);
    return s.length ? `d${s.reverse().join('.')}` : '';
  }
  placeDe(chemin) {
    if (!chemin) return this.racine;
    if (!cheminDescValable(chemin)) return null;
    let n = this.racine;
    for (const i of chemin.slice(1).split('.').map(Number)) {
      n = this.bas(n)[i];
      if (!n) return null;
    }
    return n;
  }
  contient(base, n) {
    let x = n;
    while (x && x !== base) x = x.parent;
    return Boolean(x);
  }
  // Toutes les places d'une personne parmi les descendants : on ne descend que par ceux qui mènent à elle.
  placesDe(id, max = 400) {
    if (id === this.racine.id) return [this.racine];
    this.savoir(this.racine.id);
    if (!this.savoirs.has(id)) return [];
    const route = new Set([id]);
    for (const x of route) {
      const p = P.get(x);
      if (!p) continue;
      for (const par of p.parents || []) if (this.savoirs.has(par)) route.add(par);
    }
    if (!route.has(this.racine.id)) return [];
    const r = [];
    let rang = [this.racine], n = 0;
    while (rang.length && r.length < max && n < 60000) {
      const suite = [];
      for (const x of rang) for (const y of this.bas(x)) {
        if (!route.has(y.id)) continue;
        n++;
        if (y.id === id) { r.push(y); if (r.length >= max) break; }
        else suite.push(y);
      }
      rang = suite;
    }
    return r.slice(0, max);
  }
  // La place voisine sur le même anneau, à gauche (-1) ou à droite (1).
  voisine(n, sens, base = this.racine) {
    const premiere = (x, reste) => {
      if (!reste) return x;
      const b = this.bas(x);
      for (let i = sens > 0 ? 0 : b.length - 1; i >= 0 && i < b.length; i += sens > 0 ? 1 : -1) {
        const y = premiere(b[i], reste - 1);
        if (y) return y;
      }
      return null;
    };
    for (let x = n, reste = 0; x !== base && x.parent; x = x.parent, reste++) {
      const freres = this.bas(x.parent);
      for (let i = x.rang + sens; i >= 0 && i < freres.length; i += sens) {
        const y = premiere(freres[i], reste);
        if (y) return y;
      }
    }
    return null;
  }
  elaguer(avant, garder = new Set()) {
    const voir = (n) => {
      if (!n.bas) return;
      for (const y of n.bas) voir(y);
      if (n.bas.every((y) => y.vu < avant && !y.bas && !garder.has(y))) {
        this.places -= n.bas.length;
        n.bas = null;
      }
    };
    voir(this.racine);
  }
}

// Parcourir uniquement ce qui se voit sous le centre.
// aGauche > aDroite (ex. 3π/2 à gauche, π/2 à droite) : les enfants vont de gauche (aîné) à droite (benjamin), tandis que u < v reste l'arc horaire.
function parcourirDescendance(ev, base, aGauche, aDroite, q, place) {
  let n = 0;
  const bord = Math.min(q.max, q.r1), R = q.rayon || rayonDe, N = q.n ?? Infinity;
  const voir = (x, u, v) => {
    const h = x.g - q.o;
    if (v < q.a0 || u > q.a1 || h > N) return;
    const ri = h > 0 ? R(h - 1) * q.k : 0;
    if (ri > q.r1) return;
    if (h > 0 && (v - u) * Math.max(bord, ri) < q.seuil) {
      if (q.fil) {
        const rf = R(Math.min(h + ev.profondeur(x.id), N)) * q.k;
        if (rf > q.r0) q.fil(x, (u + v) / 2, ri, rf);
      }
      return;
    }
    const re = R(h) * q.k;
    x.vu = q.vu;
    if (h > 0) {
      n++;
      if (re > q.r0 && re > 0.5) place(x, u, v, ri, re);
    }
    if (h >= N) return;
    const enfants = ev.bas(x);
    if (!enfants.length) return;
    const ps = ev.parts(x, q.egales), span = v - u;
    for (let i = 0; i < enfants.length; i++) {
      const cu = v - span * ps[i + 1], cv = v - span * ps[i];
      voir(enfants[i], cu, cv);
    }
  };
  voir(base, aDroite, aGauche);
  return n;
}

// Ce qui est sous un point (r en px, a = π + atan2(-dx, dy) dans [aDroite, aGauche]) : { n } ou null.
function toucherDescendance(ev, base, aGauche, aDroite, q, r, a) {
  const R = q.rayon || rayonDe, N = q.n ?? Infinity;
  if (r <= R(base.g - q.o) * q.k || a < aDroite || a > aGauche) return null;
  for (let x = base, u = aDroite, v = aGauche; x.g + 1 - q.o <= N;) {
    const enfants = ev.bas(x);
    if (!enfants.length) return null;
    const ps = ev.parts(x, q.egales), span = v - u;
    const p = span > 0 ? Math.max(0, Math.min(1, (v - a) / span)) : 0;
    let i = 0;
    while (i < enfants.length - 1 && p > ps[i + 1]) i++;
    const y = enfants[i];
    const cu = v - span * ps[i + 1], cv = v - span * ps[i];
    if (r <= R(y.g - q.o) * q.k) return { n: y };
    u = cu; v = cv; x = y;
  }
  return null;
}

// Une branche trop fine se dessine d'un trait : la place qu'il montre à la génération g, la plus peuplée.
function placeAuFilDesc(ev, x, g) {
  let n = x;
  while (n.g < g) {
    const enfants = ev.bas(n);
    if (!enfants.length) return n;
    const assez = enfants.filter((y) => y.g + ev.profondeur(y.id) >= g);
    const liste = assez.length ? assez : enfants;
    let mieux = liste[0], max = ev.savoir(mieux.id);
    for (let i = 1; i < liste.length; i++) {
      const s = ev.savoir(liste[i].id);
      if (s > max) { max = s; mieux = liste[i]; }
    }
    n = mieux;
  }
  return n;
}

// Une couleur calme par enfant de la personne au centre, tirée des palettes existantes ; avec « Couleurs par » 4, 8…,
// les sous-branches prennent de douces nuances de la couleur de leur enfant, en restant stables en clair comme en sombre.
const PALETTE_DESC_2 = ['#2f6fde', '#e2552c'];
const PALETTE_DESC_4 = ['#0d9a86', '#5a57d6', '#d5324b', '#cc8a00'];
const PALETTE_DESC_8 = ['#2a9d4a', '#0fa3c2', '#2a5fd8', '#9a4bd8', '#d8388f', '#c9271f', '#f0801c', '#a58e00'];
const PALETTE_DESC_16 = ['#176b35', '#86c440', '#0a6f7a', '#46cddc', '#1d3b9c', '#63a0f6', '#6322a8', '#c493f4', '#97145f', '#f582bd', '#951515', '#f56d5c', '#8f430e', '#fba33f', '#655b00', '#dcc31c'];

function couleurBrancheDesc(branche, nbEnfants) {
  const k = Math.max(1, nbEnfants);
  const b = ((branche % k) + k) % k;
  const pal = k <= 2 ? PALETTE_DESC_2 : k <= 4 ? PALETTE_DESC_4 : k <= 8 ? PALETTE_DESC_8 : k <= 16 ? PALETTE_DESC_16 : null;
  if (pal) {
    const idx = Math.floor(b * pal.length / k);
    return typeof rvb === 'function' ? rvb(pal[idx]) : [1, 3, 5].map((i) => parseInt(pal[idx].slice(i, i + 2), 16));
  }
  if (typeof deOklch === 'function') return deOklch(0.58, 0.115, (b * 360 / k + 20) % 360);
  return [100, 120, 150];
}

const TEINTE_TRONC = [104, 118, 140]; // avant le partage : une ardoise, qui n'est d'aucune branche
function teinteDescendance(n, nbEnfants, niveau = 1, sombre = false) {
  if (n.branche < 0) return sombre && typeof eclaircir === 'function' ? eclaircir(TEINTE_TRONC) : TEINTE_TRONC;
  let col = couleurBrancheDesc(n.branche, nbEnfants); const h = n.h ?? n.g;
  if (niveau >= 2 && h >= 2 && typeof oklab === 'function' && typeof deOklch === 'function') {
    const lab = oklab(col), C = Math.hypot(lab[1], lab[2]), h = Math.atan2(lab[2], lab[1]) * 180 / Math.PI;
    const s = n.sous >= 0 ? n.sous : 0;
    let dL = ((s % 3) - 1) * 0.055;
    let dh = ((s % 5) - 2) * 5;
    if (niveau >= 3 && h >= 3) dL += (n.rang % 2 ? 0.032 : -0.028);
    col = deOklch(Math.max(0.42, Math.min(0.84, lab[0] + dL)), Math.max(0.05, Math.min(0.17, C)), h + dh);
  }
  if (sombre && typeof eclaircir === 'function') col = eclaircir(col);
  return col;
}

// Les mêmes couleurs hors de l'éventail (arbre, carte, listes) : pour chacun, de quels enfants de la tête il descend, et sa part de chacun comme chez les ancêtres
// de deux branches. Le conjoint prend les couleurs de celui qu'il a épousé. « enfants » : ceux de la tête, dans l'ordre de l'éventail, avec les leurs.
function couleursDescendance(moi) {
  const D = new EventailDescendance(moi), tete = D.tete.id, rangs = (id) => D.enfantsOrdonnes(id).map((x) => x.id), premiers = rangs(tete), nb = premiers.length || 1;
  const tous = new Set([moi]); for (const x of tous) for (const e of rangs(x)) tous.add(e);
  const parents = new Map(); for (const x of tous) rangs(x).forEach((e, i) => (parents.get(e) || parents.set(e, []).get(e)).push([x, i]));
  const tronc = [[{ branche: -1, sous: -1, h: 0, rang: 0, nb }, 1]], parts = new Map(), enCours = new Set();
  for (let t = D.tete; t; t = t.parent) if (t.id !== moi) parts.set(t.id, tronc);
  const voir = (id) => {
    let r = parts.get(id); if (r) return r; if (enCours.has(id)) return tronc; enCours.add(id);
    const m = new Map(), l = (parents.get(id) || []).map(([p, i]) => (p === tete ? [[{ branche: i, sous: -1, h: 1, rang: i, nb }, 1]] : voir(p).map(([k, v]) => [{ ...k, sous: k.h === 1 ? i : k.sous, h: k.h + 1, rang: i }, v])));
    for (const q of l) for (const [k, v] of q) { const x = `${k.branche}.${k.sous}.${k.rang % 2}`; m.set(x, [k, (m.get(x)?.[1] || 0) + v / l.length]); }
    const gros = [...m.values()].filter(([, v]) => v >= 0.12), t = gros.reduce((s, [, v]) => s + v, 0); r = gros.length ? gros.map(([k, v]) => [k, v / t]) : tronc; parts.set(id, r); enCours.delete(id); return r;
  };
  const des = new Map(); for (const id of tous) if (id !== moi) des.set(id, voir(id));
  for (const id of [...des.keys()]) for (const u of P.get(id).unions) { const c = u.pere === id ? u.mere : u.pere; if (c && P.has(c) && !tous.has(c)) des.set(c, des.get(id)); }
  return { des, enfants: premiers.length > 1 ? premiers : [], tete, nb, profondeur: D.profondeur(tete) };
}

// Le rôle d'une place dans la descendance, avec ses autres générations si la personne revient par mariage entre cousins.
function nomPlaceDescendant(id, g, gens = [g]) {
  const nom = nomDuSang(0, g, id);
  const autres = gens.filter((x) => x !== g);
  if (!autres.length) return nom;
  const sexe = P.get(id)?.sexe, mot = sexe === 'F' ? 'descendante' : sexe ? 'descendant' : 'descendant ou descendante';
  return g >= LOIN ? `${nom}, et aussi ${aux(autres)}` : `${nom}, et aussi ${mot} ${auxGenerations(autres)}`;
}

// Le conjoint d'un descendant, en court pour les cases qui ont de la place.
function conjointCourt(id) {
  const p = P.get(id);
  if (!p?.unions?.length) return '';
  const cs = p.unions.map((u) => (u.pere === id ? u.mere : u.pere)).filter((x) => x && P.has(x));
  if (!cs.length) return '';
  const c = P.get(cs[0]);
  const nom = typeof nomAffiche === 'function' ? nomAffiche(c.nom) : (c.nom || '');
  const pre = (c.prenom || '').split(' ')[0];
  const mot = [pre, nom].filter(Boolean).join(' ');
  return mot ? `× ${mot}${cs.length > 1 ? ' …' : ''}` : '';
}

// Ce qu'on écrit dans une case de descendant, avec garantie géométrique que les mots et le blason restent strictement dans la case.
// Règles : prénom ET nom ensemble quand la personne a un prénom (jamais le nom seul en bas) ; jamais de blason sans au moins le nom.
// Essaie l'arc et le rayon, puis le nom sur deux lignes, puis le nom abrégé (coupeMot) avec le prénom entier.
// Placement complet d'une case de l'éventail des descendants.
// t : { sNom, sPre, sAns, sConj, noble, nom, pre, une, ans, conj, deuxNom, nom2, coupe(mot, n) }
// mesure(mot, genre) : largeur pour un corps de 1.
// Rend { mode, couche, f, ecu, rEcu, rMid, rt, lignes, abrege } ; mode === 0 si rien ne tient.
function placerCaseDesc(t, u, v, ri, re, armes, mesure, { g = 1, ratio = 0.84, padR = 3, padA = null, minF = 5.6 } = {}) {
  const da = v - u, rIn = ri + padR, rOut = re - padR, H = rOut - rIn;
  if (da <= 0 || H < 6 || da * rOut < 6) return { mode: 0, f: 0, ecu: 0, lignes: [] };
  const arcMilieu = da * (ri + re) / 2;
  const pA = padA ?? Math.max(0.9, Math.min(3, arcMilieu * 0.1));
  const aise = Math.max(0, Math.min(1, (Math.min(H, arcMilieu) - 70) / 220));
  const plafond = (g <= 2 ? 16.5 : POLICE_MAX) + 7.5 * aise;
  const sinDemi = Math.sin(Math.min(Math.PI / 2, da / 2));
  const aPre = Boolean(t.sPre), aNom = Boolean(t.sNom), aAns = Boolean(t.sAns);
  const sPreCourt = aPre && t.sPre.includes(' ') ? t.sPre.split(' ')[0] : t.sPre;
  const wPreCourt = sPreCourt ? mesure(sPreCourt, false) : 0;

  // Construire une ligne : { bouts: [[mot, genre], ...], w, echelle, sorte }
  const uneLigne = (bouts, echelle, sorte) => ({
    bouts,
    w: bouts.reduce((s, [b, gr]) => s + (b === ' ' ? 0.26 : mesure(b, gr)), 0),
    echelle,
    sorte,
  });
  const G = t.titre ? 't' : true; // le titre, à la place du nom, garde sa lettre
  const nom1 = aNom ? uneLigne([[t.sNom, G]], 1, 1) : null;
  const nom2 = t.deuxNom ? [uneLigne([[t.deuxNom[0], G]], 1, 1), uneLigne([[t.deuxNom[1], G]], 1, 1)] : null;
  const pre1 = aPre ? uneLigne([[t.sPre, false]], 1, 0) : null;
  const preC = sPreCourt && sPreCourt !== t.sPre ? uneLigne([[sPreCourt, false]], 1, 0) : null;
  const ans1 = aAns ? uneLigne([[t.sAns, t.noble ? 't' : false]], PETIT, 2) : null;
  const unTrait = aNom && aPre ? uneLigne([[t.sNom, G], [' ', false], [t.sPre, false]], 1, 1) : null;
  const unTraitCourt = aNom && preC ? uneLigne([[t.sNom, G], [' ', false], [sPreCourt, false]], 1, 1) : null;

  // Vérifie si une liste de lignes tient en tangentiel dans [rIn, rTxtOut], ancré vers l'extérieur où l'arc est le plus large.
  function essayerArc(lignes, rTxtOut, fMin) {
    const hDisp = rTxtOut - rIn;
    if (hDisp < fMin) return null;
    const sommeH = lignes.reduce((s, l) => s + l.echelle * INTERLIGNE, 0);
    const ancre = 0.65;
    let f = Math.min(plafond, hDisp / sommeH);
    if (f < fMin) return null;
    const rAncre = rIn + ancre * hDisp;
    let y0 = 0;
    for (const l of lignes) {
      const ci = y0 + (INTERLIGNE - 1) * l.echelle / 2;
      const num = da * rAncre - 2 * pA;
      const denom = l.w * l.echelle + da * (ancre * sommeH - ci);
      if (num <= 0) return null;
      if (denom > 0) f = Math.min(f, num / denom);
      y0 += l.echelle * INTERLIGNE;
    }
    if (f < fMin) return null;
    const rTop = rIn + (hDisp - sommeH * f) * ancre;
    if (rTop < rIn - 0.05 || rTop + sommeH * f > rTxtOut + 0.05) return null;
    let y = 0;
    for (const l of lignes) {
      const lh = l.echelle * INTERLIGNE * f;
      const rInner = rTop + y + (lh - l.echelle * f) / 2;
      const wDisp = da * Math.max(0, rInner) - 2 * pA;
      if (l.w * l.echelle * f > wDisp + 0.05) return null;
      y += lh;
    }
    const rMid = rTop + (sommeH * f) / 2;
    return { couche: false, f, rTop, rMid, rt: rMid, lignes, sommeH };
  }

  // Vérifie si une liste de lignes tient en radial dans [rIn, rTxtOut] ; ancre vers l'extérieur (plus large).
  function essayerRad(lignes, rTxtOut, fMin) {
    const L = rTxtOut - rIn;
    if (L < 6) return null;
    const maxW = Math.max(...lignes.map((l) => l.w * l.echelle));
    const sommeH = lignes.reduce((s, l) => s + l.echelle * INTERLIGNE, 0);
    if (maxW <= 0) return null;
    const ancre = 0.72;
    const num = 2 * (rIn + ancre * L) * sinDemi - 2 * pA;
    if (num <= 0) return null;
    const fTang = num / (sommeH + 2 * ancre * maxW * sinDemi);
    const f = Math.min(plafond, L / maxW, fTang);
    if (f < fMin) return null;
    const len = maxW * f;
    const rStart = rIn + (L - len) * ancre;
    const hDispo = 2 * rStart * sinDemi - 2 * pA;
    if (rStart < rIn - 0.05 || rStart + len > rTxtOut + 0.05 || sommeH * f > hDispo + 0.05) return null;
    return { couche: true, f, rStart, rt: rStart + len / 2, rMid: (rIn + rTxtOut) / 2, lignes, sommeH };
  }

  // Liste des candidats complets (tous contiennent prénom ET nom quand aPre && aNom).
  const candidats = [];
  if (aPre && aNom) {
    if (ans1) {
      candidats.push({ ls: [nom1, pre1, ans1], rang: 5, min: 7.4 });
      if (nom2) candidats.push({ ls: [...nom2, pre1, ans1], rang: 5, min: 7.0 });
      candidats.push({ ls: [unTrait, ans1], rang: 5, min: 7.4 });
    }
    candidats.push({ ls: [nom1, pre1], rang: 4, min: minF });
    if (nom2) candidats.push({ ls: [...nom2, pre1], rang: 4, min: minF });
    candidats.push({ ls: [unTrait], rang: 4, min: minF });
    if (preC) {
      candidats.push({ ls: [nom1, preC], rang: 3, min: minF });
      if (nom2) candidats.push({ ls: [...nom2, preC], rang: 3, min: minF });
      candidats.push({ ls: [unTraitCourt], rang: 3, min: minF });
    }
  } else if (aNom) {
    if (ans1) candidats.push({ ls: [nom1, ans1], rang: 4, min: 7.2 });
    candidats.push({ ls: [nom1], rang: 3, min: minF });
    if (nom2) candidats.push({ ls: [...nom2], rang: 3, min: minF });
  } else if (aPre) {
    candidats.push({ ls: [pre1], rang: 3, min: minF });
  }

  // Candidat de secours avec prénom entier + nom abrégé (nomSeul / coupeMot) — jamais le nom seul !
  function essayerAbrege(rTxtOut, essayer, fMin) {
    if (!aPre || !aNom || t.sNom.length <= 4) return null;
    const preUtil = preC || pre1;
    const preTxt = preUtil.bouts[0][0];
    const base = typeof nomSeul === 'function' ? nomSeul(t.sNom) : t.sNom;
    const essais = [];
    if (t.titre) essais.push(t.court);
    else if (base && base !== t.sNom) essais.push(base);
    if (!t.titre && t.deuxNom) {
      essais.push(`${t.deuxNom[0]}…`);
      const b0 = typeof nomSeul === 'function' ? nomSeul(t.deuxNom[0]) : t.deuxNom[0];
      if (b0 && b0 !== t.deuxNom[0]) essais.push(`${b0}…`);
    }
    for (const k of t.titre ? [] : [16, 13, 10, 8, 6]) {
      if (k < base.length && k >= 5) essais.push(typeof coupeMot === 'function' ? coupeMot(base, k) : `${base.slice(0, k - 1).trimEnd()}…`);
    }
    let mieux = null;
    for (const court of [...new Set(essais)]) {
      const l1 = uneLigne([[court, G], [' ', false], [preTxt, false]], 1, 1);
      const l2 = [uneLigne([[court, G]], 1, 1), preUtil];
      for (const ls of [l2, [l1]]) {
        const r = essayer(ls, rTxtOut, fMin);
        if (r && (!mieux || r.f > mieux.f * 1.05)) mieux = { ...r, abrege: true, rang: 2 };
      }
      if (mieux && mieux.f >= 6.4) break;
    }
    return mieux;
  }

  function meilleurDans(rTxtOut, couche) {
    const essayer = couche ? essayerRad : essayerArc;
    let best = null;
    const note = (x) => x.f * (x.rang === 5 ? 1.12 : x.rang === 4 ? 1.04 : 1);
    for (const c of candidats) {
      const r = essayer(c.ls, rTxtOut, c.min);
      if (!r) continue;
      const q = { ...r, rang: c.rang, abrege: false };
      if (!best || (q.rang === 5 && best.rang < 5 && q.f >= best.f * 0.78) || (q.rang >= best.rang && note(q) > note(best))) best = q;
      else if (best.rang === 5 && q.rang < 5 && q.f > best.f * 1.38) best = q;
    }
    if (!best || (best.f < 6.4 && g <= 2)) {
      const ab = essayerAbrege(rTxtOut, essayer, minF);
      if (ab && (!best || ab.f > best.f * 1.25)) best = ab;
    }
    return best;
  }

  function choisirSansEcu(rTxtOut) {
    const arc = meilleurDans(rTxtOut, false), rad = meilleurDans(rTxtOut, true);
    if (!arc) return rad;
    if (!rad) return arc;
    if (!arc.abrege && rad.abrege) return arc;
    if (arc.abrege && !rad.abrege) return rad;
    return arc.f >= rad.f * (g <= 2 ? 0.9 : 1.05) ? arc : rad;
  }

  function choisirAvecEcu() {
    const grand = Math.min(34, Math.max(18, H * 0.32));
    const maxEcuRad = (e) => {
      const rE = rOut - e / 2;
      return e * ratio <= 2 * Math.max(0, rE - e / 2) * sinDemi - 2 * pA;
    };
    const maxEcuArc = (e) => {
      const rE = rOut - e / 2;
      return e * ratio <= da * Math.max(0, rE - e / 2) - 2 * pA;
    };
    let mieux = null;
    for (let e = Math.floor(grand); e >= 10; e -= 2) {
      const rTxtOut = rOut - e - 3.5;
      if (rTxtOut <= rIn + 6) continue;
      const arc = maxEcuArc(e) ? meilleurDans(rTxtOut, false) : null;
      const rad = maxEcuRad(e) ? meilleurDans(rTxtOut, true) : null;
      let q = !arc ? rad : !rad ? arc : (!arc.abrege && rad.abrege) ? arc : (arc.abrege && !rad.abrege) ? rad : (arc.f >= rad.f * (g <= 2 ? 0.9 : 1.05) ? arc : rad);
      if (!q) continue;
      if (!q.abrege) {
        mieux = { ...q, ecu: e, rEcu: rOut - e / 2 };
        break;
      }
      if (!mieux || q.f > mieux.f) mieux = { ...q, ecu: e, rEcu: rOut - e / 2 };
    }
    if (mieux) return mieux;
    // Si aucun blason ne tient avec le nom, on garde le nom sans blason (jamais de case vidée ni de blason sans nom).
    const sans = choisirSansEcu(rOut);
    return sans ? { ...sans, ecu: 0, rEcu: 0 } : null;
  }

  let res = armes ? choisirAvecEcu() : (() => { const s = choisirSansEcu(rOut); return s ? { ...s, ecu: 0, rEcu: 0 } : null; })();
  if (!res) return { mode: 0, f: 0, ecu: 0, lignes: [] };

  // Conjoint (× Prénom Nom) quand il reste largement de la place dans la case.
  if (t.sConj && res.f >= 8.5 && !res.abrege) {
    const rTxtOut = res.ecu ? rOut - res.ecu - 3.5 : rOut;
    const lConj = uneLigne([[t.sConj, false]], 0.76, 3);
    const essai = (res.couche ? essayerRad : essayerArc)([...res.lignes, lConj], rTxtOut, res.f * 0.92);
    if (essai) res = { ...essai, ecu: res.ecu, rEcu: res.rEcu, rang: res.rang, abrege: false };
  }

  return { mode: res.abrege ? 20 : res.rang >= 5 ? 6 : 4, ...res };
}
