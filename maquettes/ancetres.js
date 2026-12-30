// L'exploration des ancêtres : un éventail sans fin. Au centre, la personne d'où l'on regarde ; à chaque anneau, une génération. Tout est dessiné sur une toile et seul
// ce qui se voit est parcouru : on s'approche autant qu'on veut, et chaque case en dit plus à mesure qu'elle grandit, la couleur, le blason, le prénom, le nom, les dates.
// Les calculs sont dans ancetres-calculs.js, l'envol vers l'arbre dans envol.js. Une « place » n'est pas une personne : la même peut en tenir plusieurs.
// La page Ancêtres d'origine, son demi-disque et ses chiffres sont dans app.js et ancetres-page.js ; au-delà de huit générations, c'est cette toile-ci qui dessine son demi-disque.

var Ancetres = (() => {
  const section = $('#ancetres'), toile = $('#eventail'), barre = $('#an-barre'), contexte = toile.getContext('2d');
  const { CALME, doux, sCourbe, lisse } = Envol, DEUX_PI = 2 * Math.PI, FONDU = 170, CLE = 'genealogie-ancetres';
  const ORIGINE = { ...REGLES_ANCETRES, blasons: false }; let c = contexte; // la toile où l'on dessine : celle-ci, ou celle de la page
  function reglesLues() { const { largeur, couleurs } = relire(CLE) || {}; return { ...(largeur && { largeur }), ...(couleurs && { couleurs }) }; }
  // hote : qui montre l'éventail, « page » ou « libre » ; page : la toile de la page est en service (plus de huit générations, ou un passage). gens : le nombre de générations choisi, s'il l'a été.
  // portee : ce que montre l'éventail, 'a' ses ancêtres (haut), 'd' ses descendants (descendants), 'ad' les deux ; hautOuvre, descOuvre : où en sont l'un et l'autre, de 0 à 1 ; quitte : celui qui se referme.
  // ev : les places. base : celle mise au centre. t : où l'on regarde. f : la fenêtre montrée, quand une branche se déplie. places : toutes celles de qui est choisi, place : celle qu'on suit.
  const V = { ev: null, base: null, t: d3.zoomIdentity, k0: 1, l: 0, h: 0, dpr: 1, f: null, egales: 0, version: 1, image: 0, passe: 0, liste: [], listeDesc: [], traitsDesc: [], places: [], place: null, survol: null, armes: false, lent: 0.9, ...ORIGINE, ...reglesLues(), temps: [], gens: null, gensBas: null, portee: 'a', haut: true, hautOuvre: 1, descendants: false, quitte: '', desc: null, descMoi: null, descDe: null, descOuvre: 0, placesVous: [], vousId: null, hote: 'libre', page: false, fig: null, nuance: 1, cadre: null };
  const montree = () => etat.vue === 'ancetres' || V.vol || V.page, regler = () => retenir(CLE, { largeur: V.largeur, couleurs: V.couleurs });
  const aDescendants = (id = etat.moi) => Boolean(id && P.has(id) && enfantsDe(id).length);
  const descendantsActifs = () => Boolean(V.descendants && aDescendants(etat.moi) && (!V.ev || !V.base || V.base === V.ev.racine));
  const descVisible = () => Boolean(V.desc && (descendantsActifs() || V.descOuvre > 0.004) && (!V.ev || !V.base || V.base === V.ev.racine));
  // L'éventail suit le choix commun (vues.js) ; il n'en change jamais de lui-même.
  function lirePortee() { V.portee = porteeEventail(); V.haut = V.portee !== 'd'; V.descendants = V.portee !== 'a'; }
  const hautVisible = () => V.hautOuvre > 0.004;
  function preparerDesc() {
    if (!V.descendants || !aDescendants(etat.moi)) return false;
    if (V.desc && V.descMoi === etat.moi && V.descDe === P) return false;
    V.desc = new EventailDescendance(etat.moi); V.descMoi = etat.moi; V.descDe = P; V.desc.savoir(etat.moi);
    const vous = depart(); V.vousId = vous && vous !== etat.moi && V.desc.savoirs.has(vous) ? vous : null;
    V.placesVous = V.vousId ? V.desc.placesDe(V.vousId, 12) : []; V.portraitsDesc = null; return true;
  }
  const fondDescDe = () => { if (!V.descendants || !aDescendants(etat.moi)) return 0; preparerDesc(); return V.desc.profondeur(etat.moi); };
  const gensDescIci = () => { const f = fondDescDe(); if (!f) return 0; return gensDescMontrees(V.gensBas, f); };

  /* ---------- Les deux figures, et le passage de l'une à l'autre ---------- */

  // Une figure dit où tombent les anneaux, l'ouverture et le partage des angles. « page » : le demi-disque de la page, en parts égales ; sinon l'exploration.
  // On est toujours entre deux figures, a et b, à la hauteur e : changer le nombre de générations ou de vue, c'est aller de l'une à l'autre.
  const UNITE = BORD_EVENTAIL / rayonDe(GENS_DE_BASE); // l'unité de l'exploration, en unités du dessin de la page
  const figurePage = (n) => {
    const { bords: haut, f } = couronnesDe(n), nb = gensDescIci(), seul = !V.haut, r0 = seul ? CREUX_EVENTAIL * (nb < 3 ? 1.4 : 1.15) : haut[0], bords = [r0, ...haut.slice(1)], cd = nb ? couronnesDescDe(nb, r0, seul) : null;
    const R = BORD_EVENTAIL, bas = cd ? cd.bords.at(-1) : r0, L = seul ? Math.min(R, Math.max(bas, 420)) : R, dessus = seul ? r0 : R; // les descendants seuls : le centre tout en haut, et pas plus de large qu'il n'en faut
    return {
      page: true, n, f, bords, demi: Math.PI / 2, egales: 1, rayon: (h) => (h <= -1 ? 0 : h < 0 ? r0 * (1 + h) : bords[Math.min(Math.round(h), n)]) / UNITE, cadre: [-L - 4, -dessus - 4, 2 * L + 8, dessus + 4 + bas + 12],
      nBas: nb, bordsBas: cd?.bords || [r0], demiBas: seul ? Math.PI / 2 : DEMI_DUO, egalesBas: 0, rayonBas: (h) => (h <= 0 || !cd ? r0 : cd.bords[Math.min(Math.round(h), nb)]) / UNITE,
    };
  };
  const figureLibre = (n) => {
    const nb = gensDescIci(), duo = V.haut && descendantsActifs() && nb > 0, fh = fondDe();
    return {
      page: false, n, demi: duo ? DEMI_DUO : DEMI, egales: V.largeur === 'egale' ? 1 : 0, rayon: (h) => rayonDe(Math.min(h, n)),
      nBas: nb, bordsBas: null, demiBas: V.haut ? DEMI_DUO : DEMI, egalesBas: V.largeur === 'egale' ? 1 : 0, rayonBas: (h) => (nb ? rayonDescLibre(h, nb, fh) : rayonDe(0)),
    };
  };
  let demi = DEMI, rayonHautBase = rayonDe, portee = Infinity, pagine = 0, demiBas = DEMI_DUO, rayonBasBase = rayonDe, porteeBas = 0, egalesBas = 0; // portee : la dernière génération montrée ; pagine : 1 sur la page, 0 dans l'exploration
  const rayon = (h) => { if (h <= 0 || V.hautOuvre >= 1) return rayonHautBase(h); const r0 = rayonHautBase(0); return r0 + (rayonHautBase(h) - r0) * V.hautOuvre; };
  const rayonBas = (h) => { const r0 = rayonBasBase(0); return h <= 0 ? r0 : r0 + (rayonBasBase(h) - r0) * V.descOuvre; };
  function poserFigure(a, b = a, e = 1) {
    const m = (x, y) => x + (y - x) * e; V.fig = { a, b, e }; demi = m(a.demi, b.demi); V.egales = m(a.egales, b.egales); pagine = m(+a.page, +b.page); portee = e >= 1 ? b.n : e <= 0 ? a.n : Math.max(a.n, b.n);
    rayonHautBase = e >= 1 ? b.rayon : e <= 0 ? a.rayon : (h) => m(a.rayon(h), b.rayon(h)); V.fig.cadre = a.cadre && b.cadre ? a.cadre.map((x, i) => m(x, b.cadre[i])) : b.cadre || a.cadre;
    demiBas = m(a.demiBas ?? DEMI_DUO, b.demiBas ?? DEMI_DUO); egalesBas = m(a.egalesBas ?? 0, b.egalesBas ?? 0); porteeBas = e >= 1 ? (b.nBas || 0) : e <= 0 ? (a.nBas || 0) : Math.max(a.nBas || 0, b.nBas || 0);
    const ra = a.rayonBas || rayonDe, rb = b.rayonBas || rayonDe; rayonBasBase = e >= 1 ? rb : e <= 0 ? ra : (h) => m(ra(h), rb(h));
    const nu = Math.round((1 - pagine) * 5) / 5; if (nu !== V.nuance) { V.nuance = nu; V.version++; styles = new Map(); }
  }
  const figer = () => { const { a, b, e } = V.fig; if (e >= 1) return b; const f = rayonHautBase, fb = rayonBasBase; return { page: pagine > 0.5, cadre: V.fig.cadre, n: portee, f: a.f ?? b.f, bords: (e < 0.5 ? a : b).bords || b.bords || a.bords, demi, egales: V.egales, rayon: f, nBas: porteeBas, bordsBas: (e < 0.5 ? a : b).bordsBas || b.bordsBas || a.bordsBas, demiBas, egalesBas, rayonBas: fb }; }; // là où l'on en est, pour repartir de là
  const fondDe = () => (V.ev ? V.ev.profondeur(etat.moi) : 0), gensIci = (hote = V.hote) => { const lim = typeof limiteGens === 'function' ? limiteGens() : 0; return gensMontrees(V.gens ?? (lim || null), fondDe(), hote !== 'page'); }, figureDe = (hote = V.hote) => (hote === 'page' ? figurePage(gensIci(hote)) : figureLibre(gensIci(hote)));
  const suivi = () => V.hote !== 'page' || PageAncetres.ouvert(); // la page n'éclaire quelqu'un que si sa fiche est ouverte
  const choisi = () => (suivi() ? etat.choisi : null);
  const aPortee = (n) => (n.desc ? n.g <= (V.fig?.b.nBas || 0) : n === V.base || (V.haut && n.g - V.base.g <= V.fig.b.n)); // dans les générations montrées

  /* ---------- Les personnes : ce qu'on écrit, leur couleur, leur blason ---------- */

  const REPERE = document.createElement('canvas').getContext('2d'), larges = new Map(), textes = new Map();
  const police = (gras, t) => (gras === 't' ? `italic 600 ${t}px ${Titres.police()}` : `${gras ? 600 : 400} ${t}px Geist, ui-sans-serif, system-ui, sans-serif`); // « t » : un titre
  function large(s, gras) { const k = gras === 't' ? `~${s}` : gras ? `*${s}` : s; let w = larges.get(k); if (w == null) { REPERE.font = police(gras, 100); larges.set(k, (w = REPERE.measureText(s).width / 100)); } return w; }
  function texteDe(id) {
    let t = textes.get(id); if (t) return t; const p = P.get(id), inconnu = /prénom inconnu/i.test(p.prenom || ''), prenoms = inconnu ? '' : p.prenom || '', a = annees(p);
    const tete = Titres.tete?.(id), titre = tete ? '' : Titres.mot(id);
    t = { sPre: prenoms.length > 16 ? prenoms.split(' ')[0] : prenoms, sNom: nomAffiche(p.nom) || '?', noble: Boolean(titre), sAns: titre || (/\d/.test(a) ? a : '') }; if (!t.sPre && !t.sNom) t.sPre = p.prenom || '?';
    if (tete) habillerTitre(t, tete);
    t.pre = t.sPre && large(t.sPre, false); t.nom = t.sNom && large(t.sNom, true); t.ans = t.sAns && large(t.sAns, t.noble && 't'); t.une = (t.pre || 0) + (t.nom || 0) + (t.pre && t.nom ? 0.26 : 0); t.pre ||= 0; t.nom ||= 0; t.ans ||= 0; textes.set(id, t); return t;
  }
  // Les formes d'un titre, mesurées une fois : en haut pour contenuTitre, en bas (« bas ») comme un nom pour placerCaseDesc ; « oriente » : le long de l'arc ou du rayon.
  function habillerTitre(t, tete) {
    const mot = (s, g = false) => (s ? [s, large(s, g)] : null), deux = enDeux(tete.long), grand = deux && d3.greatest(deux, (x) => large(x, 't')), trois = grand && enDeux(grand);
    t.tete = { formes: [[tete.long], deux, trois && deux.flatMap((x) => (x === grand ? trois : [x])), [tete.court], enDeux(tete.court)].filter(Boolean).map((f) => f.map((s) => mot(s, 't'))), pre: mot(t.sPre), nom: mot(tete.nom), ans: mot(t.sAns) };
    const l = d3.max(deux || [tete.long], (s) => large(s, 't')), pre = t.sPre ? large(t.sPre) : 0; t.oriente = { une: l + pre + 0.26, pre, nom: l };
    t.bas = { sPre: t.sPre, sNom: tete.long, deuxNom: deux, court: tete.court, titre: true, sAns: tete.nom || t.sAns, noble: false };
  }
  const lire = (w, L, T, armes, couche = false) => (w.tete && contenuTitre(w.tete, L, T, armes, couche)) || contenuDeCase(w, L, T, armes, couche);
  const EPOQUES = [[1000, 'Avant 1500'], [1500, 'XVIe siècle'], [1600, 'XVIIe siècle'], [1700, 'XVIIIe siècle'], [1800, 'XIXe siècle'], [1900, 'Depuis 1900']];
  const TEINTES_EPOQUES = [[0.4, 0.1, 292], [0.49, 0.12, 262], [0.57, 0.105, 232], [0.66, 0.1, 196], [0.75, 0.12, 152], [0.84, 0.13, 104]].map(([L, C, h]) => deOklch(L, C, h));
  const epoqueDe = (id) => { const an = yDe(P.get(id)); let i = 0; while (i < EPOQUES.length - 1 && an >= EPOQUES[i + 1][0]) i++; return i; };
  let fond = [247, 247, 248], css = {}, styles = new Map();
  const meler = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t)), rgbDe = (h) => (/^#[0-9a-f]{6}$/i.test(h) ? rvb(h) : [128, 128, 128]);
  function lireCouleurs() { const s = getComputedStyle(document.documentElement), v = (n) => s.getPropertyValue(n).trim(); css = { fond: v('--fond'), creux: v('--creux'), texte: v('--texte'), doux: v('--doux'), accent: v('--accent'), carte: v('--carte'), trait: v('--trait'), titre: v('--titre-c') }; fond = rgbDe(css.fond); styles = new Map(); }
  const niveauIci = () => Math.min(NIVEAUX_TEINTE, etat.niveau + (V.teintes?.g || 0)); // une branche dépliée montre les nuances de ses propres branches
  function styleDe(n) { // une teinte par branche, ou par siècle ; au-delà des branches colorées, le père un peu plus foncé que la mère, pour qu'on les distingue
    if (n.desc) {
      const nb = V.desc?.bas(V.desc.tete).length || 1, epo = V.nuance && V.couleurs === 'epoques' ? epoqueDe(n.id) : -1;
      const cle = epo >= 0 ? `de${epo}.${V.nuance < 1 ? `${nb}.${n.branche}` : ''}` : `d${nb}.${n.branche}.${etat.niveau >= 2 ? n.sous % 15 : 0}.${etat.niveau >= 3 && n.g >= 3 ? n.rang % 2 : 0}.${V.nuance > 0 && n.g > 3 ? n.rang % 2 : 0}`;
      let s = styles.get(cle); if (s) return s;
      let base = teinteDescendance(n, nb, etat.niveau, monde.sombre), col = base;
      if (epo >= 0) { col = TEINTES_EPOQUES[epo]; if (monde.sombre) col = eclaircir(col); if (V.nuance < 1) col = meler(base, col, V.nuance); }
      else if (V.nuance > 0 && n.g > 3) col = meler(col, n.rang % 2 ? [255, 255, 255] : [0, 0, 0], (n.rang % 2 ? 0.08 : 0.06) * V.nuance);
      const clair = 0.299 * col[0] + 0.587 * col[1] + 0.114 * col[2] > 158;
      s = { fond: rgba(col), encre: clair ? '#101214' : '#fff', titre: Titres.surCase(col), pale: rgba(meler(col, fond, 0.84)), encrePale: css.doux, vif: rgba(meler(col, clair ? [0, 0, 0] : [255, 255, 255], 0.16)) };
      styles.set(cle, s); return s;
    }
    if (doublonsActifs()) {
      const p = palierFois(V.fois?.get(n.id) || 1), cle = `f${p}`; let s = styles.get(cle); if (s) return s;
      const col = teintesFois()[p], encre = encreSur(col); s = { fond: rgba(col), encre, titre: Titres.surCase(col), pale: rgba(meler(col, fond, 0.84)), encrePale: css.doux, vif: rgba(meler(col, encre === '#fff' ? [255, 255, 255] : [0, 0, 0], 0.16)) }; styles.set(cle, s); return s;
    }
    const cle = !V.nuance ? n.c.slice(0, etat.niveau) : V.couleurs === 'epoques' ? `e${epoqueDe(n.id)}${V.nuance < 1 ? n.c.slice(0, etat.niveau) : ''}` : `${n.c.slice(0, niveauIci())}${n.g > niveauIci() ? n.cote : ''}`; let s = styles.get(cle); if (s) return s;
    let col; const niveau = niveauIci(); if (cle[0] === 'e') { col = TEINTES_EPOQUES[+cle[1]]; if (monde.sombre) col = eclaircir(col); } else { col = teinte(n.c, niveau, monde.sombre); if (n.g > niveau) col = meler(col, n.cote ? [255, 255, 255] : [0, 0, 0], n.cote ? 0.1 : 0.07); }
    if (!V.nuance) col = teinte(n.c, etat.niveau, monde.sombre); else if (V.nuance < 1) col = meler(teinte(n.c, etat.niveau, monde.sombre), col, V.nuance); // sur la page, une teinte par branche et rien d'autre
    const clair = 0.299 * col[0] + 0.587 * col[1] + 0.114 * col[2] > 158; s = { fond: rgba(col), encre: clair ? '#101214' : '#fff', titre: Titres.surCase(col), pale: rgba(meler(col, fond, 0.84)), encrePale: css.doux, vif: rgba(meler(col, clair ? [0, 0, 0] : [255, 255, 255], 0.16)) }; styles.set(cle, s); return s;
  }
  const blasons = new Map(); // nom -> son blason, chargé la première fois qu'une case peut le montrer
  function blasonDe(nom) { let b = blasons.get(nom); if (b === undefined) { const a = nom && armesDe(nom)[0]; blasons.set(nom, (b = a ? { src: imageArmes(a.fichier), img: null, ratio: 0.84, tailles: new Map() } : null)); } return b; }
  function imageDe(b, haut) { // réduite une fois pour chaque taille : le navigateur n'a plus qu'à la poser
    if (!b.img) { b.img = new Image(); b.img.decoding = 'async'; b.img.onload = () => { b.prete = b.img.naturalWidth > 0; b.ratio = Math.min(1.4, b.img.naturalWidth / b.img.naturalHeight || 0.84); demander(); }; b.img.src = b.src; }
    if (!b.prete) return null; const t = [20, 40, 80, 160].find((x) => x >= haut * V.dpr * 0.9) || 160; let z = b.tailles.get(t);
    if (!z) { z = document.createElement('canvas'); z.height = t; z.width = Math.max(1, Math.round(t * b.ratio)); const g = z.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(b.img, 0, 0, z.width, z.height); b.tailles.set(t, z); } return z;
  }
  function habiller(n) { // relu seulement quand quelque chose a changé : filtre, couleurs, nom éclairé
    if (n.version === V.version) return; n.version = V.version; const p = P.get(n.id); n.style = styleDe(n); n.blason = blasonDe(p.nom);
    if (V.quitte === (n.desc ? 'bas' : 'haut')) { n.pale ||= false; return; } // ce qui se referme garde son air
    n.pale = Boolean(hors(n.id)) || (n.g > 0 && monde.opt.personnalites && !VIP.has(n.id)) || Boolean(n.g && monde.nom && suivi() && !porteNom(p, monde.nom, monde.seul));
  }

  /* ---------- Ce qu'on regarde ---------- */

  function preparer() { // les places repartent de zéro quand on regarde depuis quelqu'un d'autre, ou quand les liens ont changé
    const meme = V.ev && V.moi === etat.moi && V.de === P; if (!V.anim) { lirePortee(); V.quitte = ''; V.hautOuvre = +V.haut; if (V.ev && !V.haut) V.base = V.teintes = V.ev.racine; }
    if (meme) { if (descendantsActifs()) { preparerDesc(); if (!V.anim) V.descOuvre = 1; } else if (!V.anim) { V.desc = null; V.descOuvre = 0; } return false; }
    const chemin = V.moi === etat.moi && V.base ? V.ev.chemin(V.base) : '', suivie = V.moi === etat.moi && V.place ? (V.place.desc ? V.desc?.chemin(V.place) : V.ev.chemin(V.place)) : null;
    V.anim = V.f = V.survol = null; V.quitte = ''; lirePortee(); V.hautOuvre = +V.haut; V.ev = new Eventail(etat.moi); V.moi = etat.moi; V.de = P; V.ev.savoir(etat.moi);
    V.desc = null; V.descMoi = null; V.placesVous = []; V.vousId = null; V.descOuvre = 0;
    if (V.descendants && aDescendants(etat.moi)) { preparerDesc(); V.descOuvre = 1; }
    poserFigure(figureDe()); V.base = V.teintes = (V.haut && V.ev.placeDe(chemin)) || V.ev.racine;
    V.place = suivie == null ? null : (suivie.startsWith('d') ? V.desc?.placeDe(suivie) : V.ev.placeDe(suivie)); V.places = []; V.version++; textes.clear(); resumer(); return true;
  }
  const maxDe = () => V.k0 * (V.hote === 'page' ? EVENTAIL.max : GROS_MAX), fondVu = (n, f = V.fig.b) => Math.min(V.ev.profondeur(n.id), f.n), etendue = (n, f = V.fig.b) => Math.max(DISQUE + 1, f.rayon(fondVu(n, f))), utile = (n, f = V.fig.b) => { const e = etendue(n, f); return e + (Math.min(e, rayonDe(15)) - e) * f.egales; }; // à parts égales, plus rien ne se voit après la quinzième génération
  const etendueDesc = (f = V.fig.b) => (!descVisible() || !f?.nBas ? DISQUE : Math.max(DISQUE, f.rayonBas(f.nBas)));
  const bas = (e) => (e && !e.hidden && e.offsetHeight ? e.offsetTop + e.offsetHeight : 0);
  function mesurer() {
    const l = toile.clientWidth, h = toile.clientHeight; if (!l || !h) return false;
    const dpr = Math.min(3, devicePixelRatio || 1, Math.sqrt((TACTILE.matches ? 6e6 : 16e6) / (l * h)));
    if (V.l !== l || V.h !== h || V.dpr !== dpr) { V.l = l; V.h = h; V.dpr = dpr; toile.width = Math.round(l * dpr); toile.height = Math.round(h * dpr); }
    const etroit = l < 1180 || !V.haut, tete = etroit ? bas($('.outils-an')) + 10 : 22;
    const ed = $('#an-desc-etat'), lg = $('#legende-an'), basBarre = barre.offsetHeight ? barre.offsetTop : h, basLegende = !lg.hidden && lg.offsetHeight && lg.offsetHeight < h * 0.3 ? lg.offsetTop : h;
    const basZone = ed && !ed.hidden && ed.offsetHeight ? ed.offsetTop : Math.min(basBarre, basLegende);
    V.zone = { x: 14, y: tete, l: l - 28, h: Math.max(80, basZone - tete - 12) }; V.k0 = entier(V.base).k; return true;
  }
  function entier(n, f = V.fig.b) { // tout l'éventail d'une place, posé sur la barre du bas
    if (V.hote === 'page') return V.t0;
    const z = V.zone, racine = n === V.ev.racine, p = racine && descVisible() && f.nBas ? V.descOuvre : 0, q = racine ? V.hautOuvre : 1;
    const E = DISQUE + (utile(n, f) - DISQUE) * q, Eb = DISQUE + (etendueDesc(f) - DISQUE) * p, k = Math.min(z.l / 2 / Math.max(E, Eb), z.h / (E + Eb), 150), reste = z.h - k * (E + Eb);
    return d3.zoomIdentity.translate(z.x + z.l / 2, z.y + reste * (0.5 + 0.12 * (q - p)) + k * E).scale(k);
  }
  const milieu = () => [V.zone.x + V.zone.l / 2, V.zone.y + V.zone.h / 2];
  const enEntier = () => { const t = entier(V.base); return Math.abs(V.t.k / t.k - 1) < 0.004 && Math.abs(V.t.x - t.x) < 3 && Math.abs(V.t.y - t.y) < 3; };
  function borner2(t) { // le milieu de l'écran reste sur l'éventail
    const E = DISQUE + (etendue(V.base) - DISQUE) * (V.base === V.ev.racine ? V.hautOuvre : 1), Eb = descVisible() && V.base === V.ev.racine ? Math.max(DISQUE, etendueDesc() * V.descOuvre) : DISQUE, [mx, my] = milieu(), El = Math.max(E, Eb), x = Math.max(-El, Math.min(El, (mx - t.x) / t.k)), y = Math.max(-E, Math.min(Eb, (my - t.y) / t.k)); return d3.zoomIdentity.translate(mx - x * t.k, my - y * t.k).scale(t.k);
  }

  /* ---------- Bouger ---------- */

  const zoom = d3.zoom().clickDistance(6).constrain(borner2).filter((e) => e.type !== 'wheel' && !e.button)
    .on('start', (e) => { if (e.sourceEvent) { finirAnim(); V.molette = null; V.tenu = true; } }) // tenu : tant que le doigt ou la souris mène, on dessine au plus simple
    .on('zoom', (e) => { V.t = e.transform; if (e.sourceEvent) { monde.geste = performance.now(); bulle2.hidden = true; } demander(); })
    .on('end', (e) => { V.tenu = false; demander(); if (e.sourceEvent && V.t.k < V.k0 * 0.995) versTout(); else if (e.sourceEvent) suivreAdresse(); });
  const sel = d3.select(toile).call(zoom).on('dblclick.zoom', null).on('wheel.zoom', null);
  const poser = (t) => (V.hote === 'page' ? void (V.t = t) : sel.call(zoom.transform, t));
  function animer(ms, pas, fin, coupable = false) { // une seule animation à la fois ; un geste la mène tout de suite à son terme. coupable : la suivante peut repartir d'où elle en est
    finirAnim(); V.molette = null; if (!ms || CALME.matches || document.hidden || !montree()) { pas(1); fin?.(); demander(); return; } V.anim = { t0: null, ms, pas, fin, coupable }; demander();
  }
  function finirAnim() { const a = V.anim; if (!a) return; V.anim = null; a.pas(1); a.fin?.(); }
  function aller(t, ms = null) {
    if (V.hote === 'page') { PageAncetres.aller(t, ms); return; }
    const vue = (q) => { const [mx, my] = milieu(); return [(mx - q.x) / q.k, (my - q.y) / q.k, V.l / q.k]; }, i = d3.interpolateZoom(vue(V.t), vue(t));
    animer(ms ?? Math.max(320, Math.min(1500, i.duration * 0.75)), (p) => { if (p >= 1) { poser(t); return; } const [x, y, w] = i(sCourbe(p)), k = V.l / w, [mx, my] = milieu(); poser(d3.zoomIdentity.translate(mx - x * k, my - y * k).scale(k)); }, () => { majBarre(); suivreAdresse(); });
  }
  const versTout = (ms) => aller(entier(V.base), ms);
  function grossir(f, [x, y] = milieu()) { const k = Math.max(V.k0, Math.min(maxDe(), V.t.k * f)); if (k <= V.k0 * 1.001) { versTout(); return; } aller(borner2(d3.zoomIdentity.translate(x - (x - V.t.x) * k / V.t.k, y - (y - V.t.y) * k / V.t.k).scale(k)), 260); }
  toile.addEventListener('wheel', (e) => { // la molette et le pincement du pavé tactile : vers le pointeur, en douceur
    e.preventDefault(); if (V.vol) return; finirAnim(); const r = toile.getBoundingClientRect(), d = -e.deltaY * (e.deltaMode === 1 ? 0.09 : e.deltaMode ? 1 : 0.004) * (e.ctrlKey ? 3 : 1);
    V.molette = { k: Math.max(V.k0 * 0.98, Math.min(maxDe(), (V.molette?.k || V.t.k) * 2 ** d)), x: e.clientX - r.left, y: e.clientY - r.top, t: V.molette?.t }; bulle2.hidden = true; monde.geste = performance.now(); demander();
  }, { passive: false });
  function rouler(t) {
    const m = V.molette, dt = Math.min(50, t - (m.t ?? t - 16)); m.t = t; const reste = Math.log(m.k / V.t.k), fin = Math.abs(reste) < 0.002 || CALME.matches, k = fin ? m.k : V.t.k * Math.exp(reste * (1 - Math.exp(-dt / 60)));
    let but = d3.zoomIdentity.translate(m.x - (m.x - V.t.x) * k / V.t.k, m.y - (m.y - V.t.y) * k / V.t.k).scale(k);
    if (k < V.k0 * 1.6 && reste < 0) { const e = entier(V.base), u = doux((V.k0 * 1.6 - k) / (V.k0 * 0.6)) * 0.35; but = d3.zoomIdentity.translate(but.x + (e.x - but.x) * u, but.y + (e.y - but.y) * u).scale(k); } // en reculant, on retombe sur la vue entière
    if (fin) { V.molette = null; if (k <= V.k0 * 1.01) { versTout(); return; } suivreAdresse(); } poser(borner2(but)); monde.geste = performance.now();
  }

  /* ---------- Les angles ---------- */

  // Une place occupe un intervalle de 0 à 1 dans celle d'où l'on parcourt ; la fenêtre [w0, w1] en occupe tout l'éventail.
  const origine = () => V.f?.depuis || V.base, fenetre = () => V.f || { w0: 0, w1: 1, o: V.base.g };
  const angleDe = (t, f) => -demi + 2 * demi * (t - f.w0) / (f.w1 - f.w0);
  function geometrie(n, f = fenetre(), b = origine(), t = V.t) { // la case d'une place, même trop fine pour être dessinée
    if (n.desc) {
      if (!V.desc) return null;
      const iv = V.desc.intervalle(n, V.desc.racine, egalesBas); if (!iv) return null;
      const aG = Math.PI + demiBas, span = 2 * demiBas, u = aG - span * iv[1], v = aG - span * iv[0];
      return { n, u, v, ri: rayonBas(n.g - 1) * t.k, re: rayonBas(n.g) * t.k };
    }
    const iv = V.ev.intervalle(n, b, V.egales); if (!iv) return null; const u = angleDe(iv[0], f), v = angleDe(iv[1], f), h = n.g - f.o; return { n, u, v, ri: rayon(h - 1) * t.k, re: rayon(h) * t.k };
  }
  const centreDe = (g, t = V.t) => { const lo = g.n?.desc ? Math.PI - demiBas : -demi, hi = g.n?.desc ? Math.PI + demiBas : demi, u = Math.max(lo, g.u), v = Math.min(hi, g.v), r = g.ri > 0 ? (g.ri + g.re) / 2 : 0, a = (u + v) / 2; return [t.x + Math.sin(a) * r, t.y - Math.cos(a) * r]; };
  function vueEnAngles() { // ce que l'écran montre, en angles et en rayons autour du centre
    const { x, y, k } = V.t, coins = [[0, 0], [V.l, 0], [V.l, V.h], [0, V.h]].map(([a, b]) => [a - x, b - y]), r1 = Math.max(...coins.map((p) => Math.hypot(...p)));
    if (x > 0 && x < V.l && y > 0 && y < V.h) return { k, r0: 0, r1, a0: -demi, a1: demi };
    const r0 = Math.hypot(Math.max(0, -x, x - V.l), Math.max(0, -y, y - V.h)), ref = Math.atan2(V.l / 2 - x, -(V.h / 2 - y)); let lo = 0, hi = 0;
    for (const [a, b] of coins) { let d = Math.atan2(a, -b) - ref; if (d > Math.PI) d -= DEUX_PI; if (d < -Math.PI) d += DEUX_PI; lo = Math.min(lo, d); hi = Math.max(hi, d); }
    return ref + hi > Math.PI || ref + lo < -Math.PI ? { k, r0, r1, a0: -demi, a1: demi } : { k, r0, r1, a0: Math.max(-demi, ref + lo), a1: Math.min(demi, ref + hi) };
  }
  function vueEnAnglesBas() { // idem pour l'éventail du bas, sans coupure à π
    const { x, y, k } = V.t, coins = [[0, 0], [V.l, 0], [V.l, V.h], [0, V.h]].map(([a, b]) => [a - x, b - y]), r1 = Math.max(...coins.map((p) => Math.hypot(...p)));
    const aMin = Math.PI - demiBas, aMax = Math.PI + demiBas;
    if (x > 0 && x < V.l && y > 0 && y < V.h) return { k, r0: 0, r1, a0: aMin, a1: aMax };
    const r0 = Math.hypot(Math.max(0, -x, x - V.l), Math.max(0, -y, y - V.h)), ref = Math.atan2(-(V.l / 2 - x), V.h / 2 - y); let lo = 0, hi = 0;
    for (const [a, b] of coins) { let d = Math.atan2(-a, b) - ref; if (d > Math.PI) d -= DEUX_PI; if (d < -Math.PI) d += DEUX_PI; lo = Math.min(lo, d); hi = Math.max(hi, d); }
    return ref + hi > Math.PI || ref + lo < -Math.PI ? { k, r0, r1, a0: aMin, a1: aMax } : { k, r0, r1, a0: Math.max(aMin, Math.PI + ref + lo), a1: Math.min(aMax, Math.PI + ref + hi) };
  }

  /* ---------- Dessiner ---------- */

  const PAQUET_CASES = 60; let Q = null, Qd = null; // ce que montre l'image en cours (haut et bas)
  function demander() { V.image ||= requestAnimationFrame(peindre); }
  function peindre(t) {
    V.image = 0; if (!montree() || !V.zone || V.vol?.mue) return; const debut = performance.now();
    if (V.molette) rouler(t); const a = V.anim; if (a) { a.t0 ??= t; const p = Math.min(1, (t - a.t0) / a.ms); if (p >= 1) finirAnim(); else a.pas(p); }
    const bouge = Boolean(V.anim || V.molette || V.tenu) || performance.now() - (monde.geste || 0) < 120, dt = t - (V.avant || 0); V.avant = t; if (bouge) V.lent = dt > 26 && dt < 400 ? Math.min(5, V.lent * Math.min(1.7, dt / 20)) : Math.max(0.9, V.lent * 0.98);
    dessiner(performance.now(), bouge); V.temps.push(performance.now() - debut); if (V.temps.length > 600) V.temps.shift();
    if (V.anim || V.molette || V.remue) { monde.geste = performance.now(); demander(); } if (V.hote !== 'page') majBarre(); // l'arbre attend, pour se ranger, qu'on ne bouge plus
  }
  let repos = 0; // en mouvement on renonce aux miettes, d'autant plus que l'appareil est lent ; elles reviennent dès que tout s'arrête
  // Les générations que comptent les doublons : toutes celles montrées, depuis la personne du milieu.
  const gensComptees = () => Math.min(fondDe(), (V.base?.g || 0) + (V.fig?.b.n ?? gensIci()));
  function compterFois() { const f = doublonsActifs() ? foisJusqua(gensComptees()) : null; section.classList.toggle('doublons', Boolean(f)); if (f !== V.fois) { V.fois = f; V.version++; styles = new Map(); } }
  function dessiner(t, bouge = false) {
    compterFois();
    glisse = bouge && !CALME.matches; clearTimeout(repos); if (bouge) repos = setTimeout(demander, 150);
    const w = pagine, { liste, vides, fils, listeDesc, filsDesc } = recenser(bouge); V.remue = false;
    c.setTransform(V.dpr, 0, 0, V.dpr, 0, 0); c.clearRect(0, 0, V.l, V.h); c.save(); if (V.cadre) { c.beginPath(); c.rect(...V.cadre); c.clip(); }
    if (w > 0) peindreCreux(w); peindreVides(vides, 1 - w); const lots = new Map(), lot = (k) => { let l = lots.get(k); if (!l) lots.set(k, (l = [])); return l; };
    const vif = w === 1 && V.survol?.g ? new Set(lignee(V.survol)) : null, eteint = (x) => (vif && !vif.has(x) && x.id !== V.survol.id ? '~' : ''); // sur la page, viser quelqu'un éteint ce qui n'est pas sa ligne
    for (const q of fils) { habiller(q[0]); lot(`|${eteint(q[0])}${q[0].pale ? q[0].style.pale : q[0].style.fond}`).push(q); }
    for (const q of filsDesc) { habiller(q[0]); lot(`|${eteint(q[0])}${q[0].pale ? q[0].style.pale : q[0].style.fond}`).push(q); }
    for (const x of liste) { habiller(x); if (x.g > Q.o || !w) lot(eteint(x) + (x.pale ? x.style.pale : x.style.fond)).push(x); }
    for (const x of listeDesc) { habiller(x); lot(eteint(x) + (x.pale ? x.style.pale : x.style.fond)).push(x); }
    c.lineWidth = Math.max(0.8, Q.seuil * 0.7); c.lineCap = 'butt';
    for (const [k, l] of lots) {
      const fil = k[0] === '|', voile = k[+fil] === '~', col = k.slice(fil + voile); c.globalAlpha = voile ? 0.4 : 1; if (fil) c.strokeStyle = col; else c.fillStyle = col;
      for (let i = 0; i < l.length; i += PAQUET_CASES) { c.beginPath(); for (let j = i; j < l.length && j < i + PAQUET_CASES; j++) if (fil) tirer(l[j]); else caseDe(l[j]); if (fil) c.stroke(); else c.fill(); }
    }
    c.globalAlpha = 1; if (w > 0 && w < 1 && liste[0]?.g <= Q.o) { c.globalAlpha = 1 - w; c.fillStyle = liste[0].style.fond; c.beginPath(); forme(liste[0]); c.fill(); c.globalAlpha = 1; }
    encrer(liste); if (listeDesc.length) encrer(listeDesc); peindreChoix(); const mots = V.hautOuvre >= 1 ? 1 : Math.max(0, (V.hautOuvre - 0.15) / 0.85); for (const x of liste) if (mots || x.g <= Q.o) nommerCase(x, t, w, mots);
    if (listeDesc.length && V.descOuvre > 0.15) { voile = Math.min(1, (V.descOuvre - 0.15) / 0.45); for (const x of listeDesc) etiqueterDesc(x, t); voile = 1; }
    if (w > 0) centrePage(w); c.setTransform(V.dpr, 0, 0, V.dpr, 0, 0); c.globalAlpha = 1; peindreSignes(); c.restore(); medaillons();
    if (V.ev.places > 60000) V.ev.elaguer(V.passe - 30, new Set([V.base, V.place, V.survol, ...V.places]));
    if (V.desc && V.desc.places > 60000) V.desc.elaguer(V.passe - 30, new Set([V.desc.racine, V.place, V.survol, ...V.places, ...V.placesVous]));
  }
  function recenser(bouge = false) { // ce qui se voit : les cases, les parents inconnus, les branches trop fines
    const f = fenetre(), b = origine(), vue = vueEnAngles(), marge = 40; V.passe++; if (!css.fond) lireCouleurs();
    const haut = hautVisible() ? portee : 0, liste = V.liste = [], vides = [], fils = [], listeDesc = V.listeDesc = [], filsDesc = [];
    Q = { ...vue, o: f.o, seuil: bouge ? V.lent : 0.45, egales: V.egales, vu: V.passe, max: rayon(Math.min(b.g + V.ev.profondeur(b.id) - f.o, haut)) * vue.k, rayon, n: haut, fil: (x, a, r0, r1) => fils.push([x, a, r0, r1]) }; Q.m0 = Math.max(0, Q.r0 - marge); Q.m1 = Q.r1 + marge; Q.c0 = Math.max(-demi, Q.a0 - marge / Math.max(1, Q.r0)); Q.c1 = Math.min(demi, Q.a1 + marge / Math.max(1, Q.r0)); Q.a0 = Q.c0; Q.a1 = Q.c1;
    parcourirEventail(V.ev, b, angleDe(0, f), angleDe(1, f), Q, (x, u, v, ri, re) => { x.u = u; x.v = v; x.ri = ri; x.re = re; liste.push(x); }, (x, cote, u, v, ri, re) => vides.push([x, cote, u, v, ri, re]));
    V.traits = fils;
    if (descVisible() && porteeBas > 0 && V.descOuvre > 0.004 && !V.f) {
      const vb = vueEnAnglesBas(), aMin = Math.PI - demiBas, aMax = Math.PI + demiBas;
      const grandBas = V.desc.savoir(V.desc.racine.id) > 2000;
      Qd = { ...vb, o: 0, seuil: bouge ? Math.max(2.4, V.lent * 1.8) : (grandBas ? 1.1 : 0.45), egales: egalesBas, vu: V.passe, max: rayonBas(porteeBas) * vb.k, rayon: rayonBas, n: porteeBas, fil: (x, a, r0, r1) => filsDesc.push([x, a, r0, r1]) };
      Qd.m0 = Math.max(0, Qd.r0 - marge); Qd.m1 = Qd.r1 + marge; Qd.c0 = Math.max(aMin, Qd.a0 - marge / Math.max(1, Qd.r0)); Qd.c1 = Math.min(aMax, Qd.a1 + marge / Math.max(1, Qd.r0)); Qd.a0 = Qd.c0; Qd.a1 = Qd.c1;
      if (Qd.a0 <= Qd.a1 && Qd.r0 <= Qd.max + marge) parcourirDescendance(V.desc, V.desc.racine, aMax, aMin, Qd, (x, u, v, ri, re) => { x.u = u; x.v = v; x.ri = ri; x.re = re; listeDesc.push(x); });
    } else Qd = null;
    V.traitsDesc = filsDesc; return { liste, vides, fils, listeDesc, filsDesc };
  }
  // Une branche trop fine pour ses cases : un trait, du bord de son premier anneau à celui du dernier connu.
  function tirer([x, a, r0, r1]) { const q = x.desc && Qd ? Qd : Q, s = Math.sin(a), k = Math.cos(a); r0 = Math.max(r0, q.m0); r1 = Math.min(r1, q.m1); if (r1 > r0) { c.moveTo(V.t.x + s * r0, V.t.y - k * r0); c.lineTo(V.t.x + s * r1, V.t.y - k * r1); } }
  function encrer(liste) { // les personnes surlignées, de la même encre que sur l'arbre
    if (!encresDe.size) return; const l = new Map(); for (const x of liste) if (encresDe.has(x.id) && Math.min(x.re - x.ri, (x.v - x.u) * x.re) > 3) { const e = encresDe.get(x.id)[0]; l.set(e, [...(l.get(e) || []), x]); }
    for (const [e, xs] of l) entourer(xs, e, 2.5);
  }

  /* ---------- Le demi-disque de la page ---------- */

  const ARC = d3.arc(), enPage = () => V.t.k / UNITE; // combien de pixels pour une unité du dessin de la page
  // Une case comme sur la page, coins ronds et filets blancs, qui devient peu à peu celle de l'exploration.
  function caseDe(x, jeu = null) {
    const estDesc = Boolean(x.desc || x.n?.desc), h = estDesc ? (x.n ? x.n.g : x.g) : (x.n ? x.n.g : x.g) - Q.o, w = pagine;
    if (!w || h < 1 || h > GENS_DE_BASE || x.re > 9000) { forme(x, jeu ?? (w && h > 0 ? Math.min(1.5 * enPage(), jeuDe(Math.min(x.re - x.ri, (x.v - x.u) * x.re)) * (1 - w) + w * Math.min(x.re - x.ri, (x.v - x.u) * x.re) * 0.16) : null)); return; }
    const s = enPage(), j = jeuDe(Math.min(x.re - x.ri, (x.v - x.u) * x.re)) * (1 - w), ri = x.ri + 1.5 * s * w + j / 2, re = x.re - j / 2; if (re <= ri) return;
    c.setTransform(V.dpr, 0, 0, V.dpr, V.dpr * V.t.x, V.dpr * V.t.y); ARC.context(c).cornerRadius(2 * s * w).padRadius(260 * s).padAngle((1.04 * s * w + j) / (260 * s))({ innerRadius: jeu === 0 ? x.ri : ri, outerRadius: re, startAngle: x.u, endAngle: x.v }); c.setTransform(V.dpr, 0, 0, V.dpr, 0, 0);
  }
  function peindreCreux(w) { // le gris de ce qui reste à trouver : case par case jusqu'à la huitième génération, d'un seul anneau au-delà
    if (!hautVisible()) return; const f = fenetre(), n = Math.min(GENS_DE_BASE, portee), l = [], k = V.t.k, voir = (x, h, u, v) => {
      if (h >= n || v < Q.c0 || u > Q.c1) return; const haut = x ? V.ev.haut(x) : [null, null], m = x ? u + (v - u) * V.ev.part(x, V.egales) : (u + v) / 2;
      for (const [y, a, b] of [[haut[0], u, m], [haut[1], m, v]]) { if (!y) l.push({ g: Q.o + h + 1, u: a, v: b, ri: rayon(h) * k, re: rayon(h + 1) * k }); voir(y, h + 1, a, b); }
    };
    voir(origine(), 0, angleDe(0, f), angleDe(1, f)); c.globalAlpha = w; c.fillStyle = css.creux;
    for (let i = 0; i < l.length; i += PAQUET_CASES) { c.beginPath(); for (const x of l.slice(i, i + PAQUET_CASES)) if (x.re > Q.m0 && x.ri < Q.m1) caseDe(x); c.fill(); }
    for (let h = GENS_DE_BASE + 1; h <= portee; h++) { const ri = rayon(h - 1) * k, re = rayon(h) * k; if (re - ri < 0.3 || re < Q.m0 || ri > Q.m1) continue; c.beginPath(); forme({ g: Q.o + h, u: -demi, v: demi, ri: ri + Math.min(1.5 * enPage(), (re - ri) * 0.25), re }, 0); c.fill(); }
    c.globalAlpha = 1;
  }
  // Les mots d'une case : ceux de la page près du centre, ceux de l'exploration ailleurs, l'un se fondant dans l'autre pendant le passage.
  const fonte = (x) => sCourbe(doux(x / 0.42)), loinParle = (f) => +(!f.page || f.n > GENS_DE_BASE);
  function nommerCase(x, t, w, mots = 1) {
    const h = x.g - Q.o, { a, b, e } = V.fig; let page = h > 0 && h < 7 && w ? fonte(w - 0.25) : 0, libre = h <= 0 ? 1 - w : h < 7 ? (w ? fonte(0.65 - w) : 1) : loinParle(a) + (loinParle(b) - loinParle(a)) * e; if (h > 0) { page *= mots; libre *= mots; }
    if (page) { const m = motsPage(x, h); if (m.gros * m.s > 40) libre = Math.max(libre, page); else ecrirePage(x, m, page); } // de tout près, ces mots-là seraient énormes
    if (libre > 0.03) { voile = libre; etiqueter(x, t); voile = 1; }
  }
  let voile = 1;
  function motsPage(x, h) { // les mots de la page pour cette case, entre les deux figures si le nombre de générations change
    const { a, b, e } = V.fig, armes = monde.opt.blasons && x.blason, de1 = (f) => { if (!f.page || !f.bords || h > f.n) return null; const cle = `${f.n}${armes ? 'b' : ''}`; x.pages ||= new Map(); let m = x.pages.get(cle); if (!m || m.v !== V.version || m.bord !== f.bords[h]) { const ri = f.bords[h - 1] + 1.5, re = f.bords[h]; m = { ...motsDeCase(x.id, h, ri, re, f.f, armes), ri, re, bord: re, v: V.version }; x.pages.set(cle, m); } return m; };
    const A = de1(a), B = de1(b), m = (p, q) => p + (q - p) * e; let r = A || B; if (A && B && A !== B && A.mots.length === B.mots.length) r = { ...(e < 0.5 ? A : B), ri: m(A.ri, B.ri), re: m(A.re, B.re), ...Object.fromEntries(['ecu', 'toit', 'd', 'xe', 'xm', 'ye', 'ym', 'dx'].map((k) => [k, m(A[k], B[k])])), mots: (e < 0.5 ? A : B).mots.map((q, i) => ({ ...q, t: m(A.mots[i].t, B.mots[i].t), d: m(A.mots[i].d, B.mots[i].d) })) };
    const s = enPage(), prof = (x.re - x.ri) / ((r.re - r.ri + 1.5) * s), larg = (x.v - x.u) * (x.ri + x.re) / (Math.PI / 2 ** h * (r.ri + r.re) * s); return { ...r, s: s * Math.min(1, prof, larg), gros: Math.max(...r.mots.map((q) => q.t), 0) };
  }
  // Un point d'une case de la page, donné le long des mots (« x ») et en travers (« y ») : là où vont le blason et la maison.
  function pointPage(n, m, x, y) {
    const am = (n.u + n.v) / 2, rm = (n.ri + n.re) / 2 + 0.75 * m.s; if (m.arc) { const r = rm + m.d * m.s, a = am + x * m.s / r; return [V.t.x + Math.sin(a) * r, V.t.y - Math.cos(a) * r, a]; }
    const rot = am < 0 ? am + Math.PI / 2 : am - Math.PI / 2, u = (am < 0 ? -x : x) * m.s, v = y * m.s, a = Math.cos(rot), b = Math.sin(rot); return [V.t.x + Math.sin(am) * rm + a * u - b * v, V.t.y - Math.cos(am) * rm + b * u + a * v, rot];
  }
  function ecrirePage(x, m, alpha) {
    const am = (x.u + x.v) / 2, rm = (x.ri + x.re) / 2 + 0.75 * m.s, d = V.dpr, sn = Math.sin(am), cs = Math.cos(am), X = V.t.x + sn * rm, Y = V.t.y - cs * rm, L = Math.max(x.re - x.ri, (x.v - x.u) * x.re); if (X < -L || Y < -L || X > V.l + L || Y > V.h + L) return;
    c.globalAlpha = alpha * (x.pale && !lue(x) ? 0.16 + 0.4 * (1 - pagine) : 1); c.fillStyle = x.pale && pagine < 0.5 ? x.style.encrePale : x === V.survol && pagine === 1 ? css.fond : x.style.encre;
    const z = m.ecu ? imageDe(x.blason, m.ecu * m.s) : null, poserEcu = (cx, cy, rot) => { const h2 = m.ecu * m.s, l = h2 * x.blason.ratio, a = Math.cos(rot), b = Math.sin(rot); c.setTransform(d * a, d * b, -d * b, d * a, d * cx, d * cy); c.drawImage(z, -l / 2, -h2 / 2, l, h2); x.ecuIci = [cx, cy, h2 / 2, V.passe]; };
    const habit = c.fillStyle, genre = (q) => { c.fillStyle = !q.noble || (x === V.survol && pagine === 1) ? habit : x.pale && !lue(x) ? css.titre : x.style.titre; return q.noble ? 't' : q.gras; }; // le titre a son encre
    if (m.arc) { for (const q of m.mots) { const corps = q.t * m.s, k = Math.max(1, Math.round(corps * d * 2) / 2), g = genre(q); arquer([[q.mot, g]], corps, k, corps * d / k, large(q.mot, g) * corps, am, rm + q.d * m.s - 0.35 * corps); } if (z) poserEcu(...pointPage(x, m, m.xe, 0)); return; }
    const rot = am < 0 ? am + Math.PI / 2 : am - Math.PI / 2, sens = am < 0 ? -1 : 1, dx = sens * m.dx * m.s, a = Math.cos(rot), b = Math.sin(rot);
    for (const q of m.mots) { const corps = q.t * m.s, k = Math.max(1, Math.round(corps * d * 2) / 2), e = corps * d / k, g = genre(q); c.setTransform(e * a, e * b, -e * b, e * a, d * X, d * Y); mettreMot(q.mot, g, k, (dx - large(q.mot, g) * corps / 2) * d / e, (q.d * m.s + 0.35 * corps) * d / e); }
    if (z) poserEcu(...pointPage(x, m, m.xe, m.ye));
  }
  // Une maison par case de qui en a une ; puis un petit toit pour ceux dont la branche n'est qu'un fil.
  function poserMaisons(maisons, page) {
    if (page && !V.page) recenser();
    const prises = new Set(), maille = (x, y) => `${Math.round(x / 11)},${Math.round(y / 11)}`;
    // « cote » maisons à la file depuis (x, y), de « pas » en « pas » ; moins que toutes : la principale, qui les annonce.
    const poser = (id, x, y, d, cote = 1, px = 0, py = 0) => {
      const l = Maisons.toutes(id), D = Math.min(40, d), pale = hors(id) ? 0.25 : 1; prises.add(maille(x, y));
      if (cote > 1) l.forEach((q, i) => maisons.poser(q, x + i * px, y + i * py, D, pale, id)); else maisons.poser(l[0], x, y, D, pale, id, l.length > 1 ? l : null);
    };
    // Sur la page : côte à côte dans la case, sans jamais passer sur le blason.
    const enPage2 = (n, m) => {
      const d = m.toit * m.s, [x, y, rot] = pointPage(n, m, m.xm, m.ym), k = Maisons.toutes(n.id).length, pas = Math.min(40, d) + 2, r = Math.hypot(x - V.t.x, y - V.t.y), tour = (n.v - n.u) * r;
      if (k > 1 && k <= 4 && d >= 7) {
        if (m.arc) { // le long des mots ; à côté d'un blason, on ne s'étend que de l'autre côté
          const sens = m.ecu ? Math.sign(m.xm - m.xe) || 1 : 0, libre = sens ? tour / 2 - Math.abs(m.xm * m.s) - d / 2 - 3 : (tour - 6 - d) / 2, besoin = sens ? (k - 1) * pas : (k - 1) * pas / 2;
          if (besoin <= libre) { const px = Math.cos(rot) * pas * (sens || 1), py = Math.sin(rot) * pas * (sens || 1), dec = sens ? 0 : (k - 1) / 2; return [x - px * dec, y - py * dec, d, k, px, py]; }
        } else if ((!m.ecu || !m.ym) && k * pas <= tour - 4) { const px = -Math.sin(rot) * pas, py = Math.cos(rot) * pas; return [x - px * (k - 1) / 2, y - py * (k - 1) / 2, d, k, px, py]; }
      }
      return [x, y, d];
    };
    const surPage = (n) => { // la place gardée par les mots de la page ; null : ceux de l'exploration parlent
      const h = n.g - V.base.g; if (!page || n.desc || pagine <= 0.5 || h > V.fig.b.n) return null; habiller(n); const m = motsPage(n, h);
      if (!m.toit || (V.page && (m.gros * m.s > 40 || (h >= 7 && loinParle(V.fig.b))))) return null; return enPage2(n, m);
    };
    const enCase = ([x, y, d, , cote, c2, s2]) => { const pas = (Math.min(40, d) + 2), px = c2 * pas, py = s2 * pas; return [x - px * (cote - 1) / 2, y - py * (cote - 1) / 2, d, cote, px, py]; };
    for (const l of [V.liste, V.listeDesc]) for (const n of l) {
      if ((!n.desc && n.g <= V.base.g) || !Maisons.pour(n.id)) continue;
      const t = surPage(n) || (n.toit?.[3] === V.passe ? enCase(n.toit) : null); if (t) poser(n.id, ...t);
    }
    // le disque du milieu
    const id = V.base.id, r = rayon(V.base.g - (Q?.o ?? V.base.g)) * V.t.k;
    if (Maisons.pour(id) && r > 20) { const { m, xm, cote } = motsCentre(id, r, pagine < 0.5); if (m.ecu) { const s = tailleCentre(m, r), h = m.ecu * r * s; poser(id, V.t.x + (xm - (cote - 1) * 1.12) * h, V.t.y + m.yEcu * r * s, h, cote, 1.12 * h); } }
    if (page && !V.page) return;
    if (V.toits?.base !== V.base || V.toits.ev !== V.ev || V.toits.desc !== V.desc) {
      V.toits = { base: V.base, ev: V.ev, desc: V.desc, lieux: Maisons.gens().flatMap((x) => [
        ...(x !== V.base.id && V.ev.savoirs.has(x) ? V.ev.placesDe(x, 4).filter((n) => V.ev.contient(V.base, n)) : []),
        ...(V.desc?.savoirs.has(x) && x !== etat.moi ? V.desc.placesDe(x, 4) : [])]) };
    }
    for (const n of V.toits.lieux) {
      if (n.vu === V.passe || !aPortee(n) || (n.desc ? !descVisible() : !V.haut)) continue; const g = geometrie(n); if (!g) continue;
      const a = (g.u + g.v) / 2, x = V.t.x + Math.sin(a) * (g.re - 4), y = V.t.y - Math.cos(a) * (g.re - 4); if (!prises.has(maille(x, y))) poser(n.id, x, y, 8);
    }
  }
  // Un portrait par personne, même si sa lignée se réduit à un fil.
  function medaillons() {
    const page = V.hote === 'page', cadre = page ? $('.cadre-eventail') : section;
    if (!cadre || V.vol || V.anim) return;
    const maisons = Maisons.vignettes(cadre, V.l, V.h);
    if (maisons) { poserMaisons(maisons, page); maisons.fin(); }
    let z = $('.portraits-an', cadre);
    if (!monde.opt.personnalites && !choixFiltres.has('celebre')) { z?.remove(); return; }
    if (!z) { z = document.createElement('div'); z.className = 'portraits-an'; cadre.append(z); }
    z.style.width = `${V.l}px`; z.style.height = `${V.h}px`;
    if (V.portraits?.base !== V.base) {
      const lieux = [];
      for (const id of VIP.keys()) if (V.ev.savoirs.has(id)) {
        const n = V.ev.placesDe(id).find((x) => V.ev.contient(V.base, x));
        if (n && n !== V.base) lieux.push(n);
      }
      V.portraits = { base: V.base, lieux };
    }
    if (descendantsActifs() && V.desc && V.portraitsDesc?.de !== V.desc) {
      const lieux = [];
      for (const id of VIP.keys()) if (id !== etat.moi && V.desc.savoirs.has(id)) {
        const n = V.desc.placesDe(id, 4)[0];
        if (n && n.g > 0) lieux.push(n);
      }
      V.portraitsDesc = { de: V.desc, lieux };
    }
    const vus = new Set(), places = [], d = petit() ? 26 : 32, r = d / 2;
    const tousVip = [...(V.haut ? V.portraits.lieux : []), ...(descendantsActifs() && V.portraitsDesc ? V.portraitsDesc.lieux : [])];
    let loin = 0;
    for (const n of tousVip) {
      if (hors(n.id)) continue;
      if (!aPortee(n)) { loin++; continue; }
      const g = geometrie(n); if (!g) continue;
      const lo = n.desc ? Math.PI - demiBas : -demi, hi = n.desc ? Math.PI + demiBas : demi;
      const u0 = Math.max(lo, g.u), v0 = Math.min(hi, g.v), ri = Math.max(0, g.ri), re = g.re, ep = re - ri, rm = (ri + re) / 2, arc = Math.max(0, v0 - u0) * rm;
      const visible = (!n.desc && page && !V.page) || (Math.min(ep, arc) >= 4 && Math.max(ep, arc) >= 14), aPhoto = Boolean(P.get(n.id).photo);
      if (!aPhoto && visible) continue; // case déjà lisible et éclairée : pas de rond d'initiales sur le nom
      let [x, y] = centreDe(g);
      if (aPhoto && visible) { // poser le portrait hors du nom quand la case laisse de la place
        const h = n.desc ? n.g : n.g - V.base.g, am = (u0 + v0) / 2, enArc = (!n.desc && page && !V.page) ? h < 4 : !n.contenu?.couche && arc >= ep * 1.1;
        const m = (!n.desc && page && !V.page) && h > 0 && h < 7 ? motsPage(n, h) : null;
        const largMot = m ? Math.max(...m.mots.map((q) => large(q.mot, q.noble ? 't' : q.gras) * q.t * m.s), 0) : (n.contenu?.w || 0) * (n.contenu?.f || 0);
        let aPos = am, rPos = rm;
        if (enArc && (arc - largMot) / 2 >= d + 2 && ep >= d + 4) aPos = u0 + (r + 5) / Math.max(1, rm);
        else if (!enArc && (ep - largMot) / 2 >= d + 2 && arc >= d + 4) rPos = (monde.opt.blasons && blasonDe(P.get(n.id).nom)) ? ri + r + 4 : re - r - 4;
        else if (!enArc && arc >= d + 28 && ep >= d + 8) aPos = am + (am < 0 ? 1 : -1) * Math.min((v0 - u0) / 2 - (r + 4) / Math.max(1, rm), (r + 12) / Math.max(1, rm));
        else rPos = re + r * 0.35;
        x = V.t.x + Math.sin(aPos) * rPos; y = V.t.y - Math.cos(aPos) * rPos;
      }
      if (x < -r || y < -r || x > V.l + r || y > V.h + r) continue;
      let p;
      for (let i = 0; i < 400; i++) {
        const a = i * 2.4, e = (d + 8) * Math.sqrt(i) * 0.74, u = x + Math.sin(a) * e, v = y + Math.cos(a) * e;
        if (u < r || v < r || u > V.l - r || v > V.h - r || places.some(([X, Y]) => (u - X) ** 2 + (v - Y) ** 2 < (d + 8) ** 2)) continue;
        p = [u, v]; break;
      }
      if (!p) continue;
      places.push(p);
      let b = n.medaille;
      if (!b) {
        b = n.medaille = document.createElement('button'); b.type = 'button'; b.innerHTML = portrait(P.get(n.id), couleurDe(n.id));
        b.dataset.id = n.id; b.dataset.bulle = ''; b.setAttribute('aria-label', nomComplet(n.id));
        b.onclick = () => choisirIci(n.id, { place: n });
      }
      if (b.parentNode !== z) z.append(b); vus.add(b);
      b.style.transform = `translate(${p[0] - r}px,${p[1] - r}px)`;
    }
    for (const b of [...z.children]) if (!vus.has(b)) b.remove();
    const cle = `${V.hote}/${loin}/${V.fig.b.n}`;
    if (cle !== z.dataset.loin) {
      z.dataset.loin = cle;
      if (loin) dire(`${pluriel(loin, 'personnalité')} au-delà des générations affichées.`, ['Tout montrer', () => changerGens(Infinity)], 'personnalités');
    }
  }

  // Le disque du milieu : une carte sur la page, une case dans l'exploration, et les mêmes mots, qui grandissent avec lui sans jamais être coupés.
  function motsCentre(id, r, dates) {
    const p = P.get(id), b = monde.opt.blasons && blasonDe(p.nom), ratio = b ? b.ratio : 0, simple = coeurDe(p, ratio); if (!dates) return { ...simple, b };
    const w = texteDe(id), long = w.sAns && coeurDe(p, ratio, w.sAns, w.noble), petitCorps = long && long.m.mots.length ? long.m.mots.at(-1).t * r : 0; return { ...(petitCorps >= 8.5 && long.m.mots[0].t > simple.m.mots[0].t * 0.86 ? long : simple), b };
  }
  const tailleCentre = (m, r) => { const grand = Math.max(0, ...m.mots.map((q) => q.t)) * r; return grand > 34 ? (34 + (grand - 34) * 0.12) / grand : 1; }; // de tout près, les mots cessent de grandir
  function ecrireCentre({ m, b, xe }, r, encre, titre, alpha) {
    const s = tailleCentre(m, r), d = V.dpr; c.globalAlpha = alpha;
    if (m.ecu && b) { const h = m.ecu * r * s, z = imageDe(b, h), l = h * b.ratio; if (z) { c.setTransform(d, 0, 0, d, d * V.t.x, d * V.t.y); c.drawImage(z, xe * h - l / 2, m.yEcu * r * s - h / 2, l, h); } }
    c.fillStyle = encre; for (const { mot, t, y, gras, noble } of m.mots) { const corps = t * r * s, q = Math.max(1, Math.round(corps * d * 2) / 2), e = corps * d / q, g = noble ? 't' : gras; if (corps < 2) continue; c.fillStyle = noble ? titre : encre; c.setTransform(e, 0, 0, e, d * V.t.x, d * V.t.y); mettreMot(mot, g, q, -large(mot, g) * corps / 2 * d / e, (y * r * s + 0.35 * corps) * d / e); }
    c.setTransform(d, 0, 0, d, 0, 0); c.globalAlpha = 1;
  }
  function centrePage(w) {
    const r = rayon(0) * V.t.k, al = fonte(w - 0.45), vise = V.survol === V.ev.racine && w === 1, pris = choisi() === etat.moi; if (al < 0.01) return;
    c.setTransform(V.dpr, 0, 0, V.dpr, 0, 0); c.globalAlpha = al; c.beginPath(); c.arc(V.t.x, V.t.y, r, 0, DEUX_PI); c.fillStyle = vise ? css.texte : css.carte; c.fill();
    c.strokeStyle = pris ? css.accent : css.trait || css.creux; c.lineWidth = pris ? 3 * enPage() : Math.max(1, 1.2 * enPage()); c.stroke();
    ecrireCentre(motsCentre(etat.moi, r), r, vise ? css.fond : css.texte, css.titre, al);
  }

  /* ---------- Les cases, le choix ---------- */

  const jeuDe = (petit2) => (petit2 < 2.4 ? 0 : petit2 < 9 ? 0.35 + (petit2 - 2.4) * 0.1 : Math.min(1.6, 1 + (petit2 - 9) * 0.02)); // le blanc entre deux cases vient avec leur taille
  function forme(x, jeu = null) {
    let { u, v, ri, re } = x; const X = V.t.x, Y = V.t.y, estDesc = Boolean(x.desc || x.n?.desc), q = estDesc && Qd ? Qd : Q; if (re <= 0) return;
    if (!estDesc && (ri <= 0 || (u <= -demi + 1e-9 && v >= demi - 1e-9 && re < Q.k * (DISQUE + 1)))) { // le disque du milieu ; une branche qui se déplie s'y referme peu à peu
      const h = x.n ? x.n.g - Q.o : x.g - Q.o; if (h <= 0) { c.moveTo(X + re, Y); c.arc(X, Y, re, 0, DEUX_PI); return; } const s = demi + (Math.PI - demi) * Math.max(0, 1 - h) ** 2; if (h < 1) { c.moveTo(X + Math.sin(-s) * ri, Y - Math.cos(-s) * ri); c.arc(X, Y, re, -s - Math.PI / 2, s - Math.PI / 2); c.arc(X, Y, ri, s - Math.PI / 2, -s - Math.PI / 2, true); c.closePath(); return; }
    }
    jeu ??= jeuDe(Math.min(re - ri, (v - u) * re)); const j = jeu / 2; ri += j; re -= j; if (ri < q.m0) ri = q.m0; if (re > q.m1) re = q.m1; if (re <= ri || v <= q.c0 || u >= q.c1) return; // le blanc d'abord, l'écran ensuite : de tout près, un blanc est plus grand que l'écran
    let ei = j / Math.max(1, ri), ee = j / re; if (2 * ei > v - u) ei = (v - u) * 0.45; if (2 * ee > v - u) ee = (v - u) * 0.45;
    const u0 = Math.max(u + ee, q.c0), v0 = Math.min(v - ee, q.c1), u1 = Math.max(u + ei, q.c0), v1 = Math.min(v - ei, q.c1), d = v0 - u0; if (d <= 0) return; const s0 = Math.sin(u0), c0 = Math.cos(u0), s1 = Math.sin(v1), c1 = Math.cos(v1);
    c.moveTo(X + s0 * re, Y - c0 * re);
    if (re * d * d < 2.4) { c.lineTo(X + Math.sin(v0) * re, Y - Math.cos(v0) * re); c.lineTo(X + s1 * ri, Y - c1 * ri); c.lineTo(X + Math.sin(u1) * ri, Y - Math.cos(u1) * ri); }
    else { const pas = Math.ceil(d / 0.3); courbe(u0, v0, re, pas); c.lineTo(X + s1 * ri, Y - c1 * ri); courbe(v1, u1, ri, pas); }
    c.lineTo(X + s0 * re, Y - c0 * re); // pas de closePath : le navigateur y remesure tout le tracé, et il y en a des milliers
  }
  function courbe(a, b, r, pas) { const s = (b - a) / pas, q = r / Math.cos(s / 2); for (let i = 1; i <= pas; i++) { const z = a + s * i, m = z - s / 2; c.quadraticCurveTo(V.t.x + Math.sin(m) * q, V.t.y - Math.cos(m) * q, V.t.x + Math.sin(z) * r, V.t.y - Math.cos(z) * r); } }
  const editeur = () => typeof ED !== 'undefined' && ED.admin;
  function peindreVides(vides, part = 1) { // un parent encore inconnu : une case en creux dès qu'elle est assez grande, et un « + » pour qui peut modifier
    const taille = (q) => Math.min(q[5] - q[4], (q[3] - q[2]) * (q[4] + q[5]) / 2);
    for (const q of vides) { const s = taille(q); if (s < 9) continue; const vise = V.vide && V.vide.n === q[0] && V.vide.cote === q[1]; c.globalAlpha = Math.min(1, (s - 9) / 10) * (vise ? 1 : part); c.fillStyle = vise && editeur() ? css.accent : css.creux; if (c.globalAlpha > 0.01) { c.beginPath(); caseDe({ g: q[0].g + 1, u: q[2], v: q[3], ri: q[4], re: q[5] }); c.fill(); }
      c.globalAlpha = 1; if (s > 20 && editeur()) { const [x, y] = centreDe({ u: Math.max(q[2], Q.a0), v: Math.min(q[3], Q.a1), ri: q[4], re: q[5] }), d = Math.min(6, s * 0.16); c.strokeStyle = vise ? css.carte : css.doux; c.lineWidth = 1.3; c.beginPath(); c.moveTo(x - d, y); c.lineTo(x + d, y); c.moveTo(x, y - d); c.lineTo(x, y + d); c.stroke(); } }
    c.globalAlpha = 1;
  }
  const lignee = (n) => {
    if (n.desc) { const l = []; for (let x = n; x && x.g > 0; x = x.parent) l.push(x); return l; }
    const l = []; for (let x = n; x; x = x.enfant) { l.push(x); if (x === origine()) return l; } return [];
  };
  function entourer(ns, couleur2, ep, vif = false) { // un trait autour, puis les cases reposées dessus : il n'en reste que le contour
    const l = ns.map((n) => geometrie(n)).filter((g) => {
      if (!g) return false;
      const q = g.n.desc ? Qd : Q; if (!q) return false;
      if (!g.n.desc && g.n.g <= Q.o && pagine >= 0.5) return false;
      return g.v > q.c0 && g.u < q.c1 && g.re > q.m0 && g.ri < q.m1;
    }); if (!l.length) return;
    c.strokeStyle = couleur2; c.lineWidth = ep * 2; c.lineJoin = 'round'; c.beginPath(); for (const g of l) caseDe(g, 0); c.stroke();
    for (const g of l) { habiller(g.n); c.fillStyle = vif ? (pagine === 1 ? css.texte : g.n.style.vif) : g.n.style.fond; c.beginPath(); caseDe(g); c.fill(); }
  }
  function peindreChoix() {
    const s = V.survol, meme = (id, sauf) => [...V.liste, ...V.listeDesc].filter((x) => x.id === id && x !== sauf);
    const id = choisi();
    // Si « Vous » figure parmi les descendants, sa lignée reste légèrement cernée pour se repérer d'un coup d'œil.
    if (descVisible() && Qd && V.placesVous.length && V.vousId !== id) {
      const cVous = rgba(rgbDe(css.texte), monde.sombre ? 0.55 : 0.45);
      for (const pv of V.placesVous.slice(0, 3)) if (aPortee(pv)) entourer(lignee(pv).reverse(), cVous, 1.35);
    }
    if (id) { entourer(meme(id, V.place), css.texte, 2); if (V.place?.id === id) { entourer(lignee(V.place).reverse(), css.accent, 2.4); } }
    if (s) { const l = lignee(s); if (V.place !== s && pagine < 1) entourer(l.slice(1).reverse(), css.texte, 1.2); entourer([...meme(s.id, s), s], css.texte, 1.8, true); }
  }
  function peindreSignes() { // les places choisies trop petites pour se voir : un anneau dit où elles sont
    const vus = new Set(), signer = (n, col, r) => { const g = geometrie(n); if (!g) return; const s = Math.min(g.re - g.ri, (g.v - g.u) * g.re); if (s > 11) return; const [x, y] = centreDe(g); if (x < -9 || y < -9 || x > V.l + 9 || y > V.h + 9) return; const k = `${Math.round(x / 7)},${Math.round(y / 7)}`; if (vus.has(k)) return; vus.add(k); c.beginPath(); c.arc(x, y, r, 0, DEUX_PI); c.strokeStyle = css.carte; c.lineWidth = 5; c.stroke(); c.strokeStyle = col; c.lineWidth = 2.2; c.stroke(); };
    if (descVisible() && V.placesVous.length && V.vousId !== choisi()) for (const pv of V.placesVous.slice(0, 3)) if (aPortee(pv) && !(pv.la === V.passe && pv.mode >= 2)) signer(pv, css.texte, 5.5);
    if (V.place) signer(V.place, css.accent, 7.5); for (const n of V.places) if (n !== V.place) signer(n, css.texte, V.places.length > 60 ? 4 : 5.5);
  }

  /* ---------- Les mots ---------- */

  // La maison au bout extérieur de la case : un rond, ou un petit toit quand elle est trop fine. Rend ce que les mots lui laissent.
  const PETITE_MAISON = 15;
  function maisonLibre(n, u, v, ri, re, max = 34) {
    if (!monde.opt.maisons || !Maisons.pour(n.id)) return 0; const tour = (v - u) * re, T = re - ri; let d = Math.min(max, tour * 0.8, T * 0.42); if (d < 12) d = Math.max(7, Math.min(10, tour));
    const a = (u + v) / 2, r = re - d / 2 - 1.5, k = Maisons.toutes(n.id).length, cote = k <= 4 && k * (d + 2) <= tour * 0.92 ? k : 1; n.toit = [V.t.x + Math.sin(a) * r, V.t.y - Math.cos(a) * r, d, V.passe, cote, Math.cos(a), Math.sin(a)]; return T > d * 2.2 ? d + 3 : 0;
  }
  function etiqueter(n, t) {
    let { u, v, ri, re } = n; if (u < Q.a0) u = Q.a0; if (v > Q.a1) v = Q.a1; const disque = n.g - Q.o <= 0; if (Math.min(re - ri, (v - u) * re) < (monde.opt.blasons && n.blason ? 1 : 6)) { if (!disque) maisonLibre(n, u, v, ri, re); n.mode = 0; n.la = V.passe; return; }
    if (disque) { if (n.g !== Q.o && n !== V.base) return; n.mode = 5; n.la = V.passe; n.avant = null; n.contenu = null; ecrireCentre(motsCentre(n.id, re, true), re, n.style.encre, n.style.titre, voile * (n.pale && !lue(n) ? 0.55 : 1)); return; } // les mêmes mots que sur la page
    let L, T, rm;
    {
      // Une case plus grande que l'écran est dite au milieu de ce qu'on en voit.
      if (re - ri > V.h * 0.55) { ri = Math.max(ri, Q.r0); re = Math.min(re, Q.r1); } else if (re < Q.r0 || ri > Q.r1) return; if ((n.v - n.u) * (n.ri + n.re) / 2 < V.l * 0.55) { u = n.u; v = n.v; }
      re -= maisonLibre(n, u, v, ri, re);
      rm = (ri + re) / 2; T = re - ri; L = (v - u) * rm;
    }
    const w = texteDe(n.id), am = (u + v) / 2, couche = lireCouche(w.oriente || w, (n.v - n.u) * (n.ri + n.re) / 2, n.re - n.ri), armes = monde.opt.blasons && n.blason;
    { const X = V.t.x + Math.sin(am) * rm, Y = V.t.y - Math.cos(am) * rm, d = Math.max(L, T) / 2; if (X < -d || Y < -d || X > V.l + d || Y > V.h + d) return; }
    const m = couche ? lire(w, T, (v - u) * (ri + (re - ri) * 0.3), armes, true) : lire(w, L, T, armes); m.am = am; m.rm = rm; m.ri = ri; m.re = re; m.couche = couche; m.k = V.t.k;
    if (n.la !== V.passe - 1) { n.avant = null; n.depuis = 0; } else if (n.mode !== m.mode && n.contenu) { n.avant = n.contenu; n.depuis = t; } // ce qui vient de paraître se fond dans ce qui était là
    n.la = V.passe; n.mode = m.mode; n.contenu = m; let p = n.depuis ? doux((t - n.depuis) / FONDU) : 1; if (CALME.matches) p = 1; if (p < 1) V.remue = true; else n.avant = null;
    if (n.avant && p < 1) { const s = m.k / n.avant.k; ecrire2(n, w, { ...n.avant, f: n.avant.f * Math.min(1.3, Math.max(0.7, s)), am, rm, ri, re, couche }, 1 - p, armes); } ecrire2(n, w, m, p, armes, p < 1 ? 0.86 + 0.14 * p : 1);
  }
  const LIGNES = { 0: () => [], 1: () => [], 2: (w) => [[w.sNom || w.sPre, 1]], 3: (w) => [[w.sPre, 0, w.sNom]], 4: (w) => [[w.sPre, 0], [w.sNom, 1]], 5: (w) => [[w.sPre, 0, w.sNom], [w.sAns, 2]], 6: (w) => [[w.sPre, 0], [w.sNom, 1], [w.sAns, 2]] };
  function ecrire2(n, w, m, alpha, armes, echelle2 = 1) {
    if (!m.mode || alpha < 0.03) return; const f = m.f * echelle2, fort = m.rm === 0, ecu = armes ? m.ecu : 0, encre = n.pale && !lue(n) ? n.style.encrePale : n.style.encre; c.globalAlpha = alpha * voile * (n.pale && !lue(n) ? 0.55 : 1);
    const lignes = m.lignes || LIGNES[m.mode](w), hauteur = lignes.reduce((s, q) => s + (q[1] === 2 ? PETIT : 1) * f * INTERLIGNE, 0), rot = m.couche ? (m.am < 0 ? m.am + Math.PI / 2 : m.am - Math.PI / 2) : m.am; let rt = m.rm, y = -hauteur / 2;
    if (ecu) {
      const z = imageDe(n.blason, ecu); let re = m.rm; if (m.mode > 1) { if (m.couche) { re = m.re - 7 - ecu / 2; rt = m.ri + (m.re - m.ri - ecu - 5) / 2; } else { re = m.rm + (hauteur + 3) / 2; y += (ecu + 3) / 2; } }
      if (z) { const s = Math.sin(m.am), k = Math.cos(m.am), d = V.dpr, lx = ecu * n.blason.ratio; c.setTransform(d * k, d * s, -d * s, d * k, d * (V.t.x + s * re), d * (V.t.y - k * re)); c.drawImage(z, -lx / 2, -ecu / 2, lx, ecu); n.ecuIci = [V.t.x + s * re, V.t.y - k * re, ecu / 2, V.passe]; }
    }
    c.fillStyle = encre; const d = V.dpr, cs = Math.cos(rot), sn = Math.sin(rot), X = V.t.x + Math.sin(m.am) * rt, Y = V.t.y - Math.cos(m.am) * rt;
    for (const [s, sorte, suite] of lignes) {
      const corps = sorte === 2 ? f * PETIT : f, q = Math.max(1, Math.round(corps * d * 2) / 2), e = corps * d / q, base = y + corps * INTERLIGNE / 2 + corps * 0.345; y += corps * INTERLIGNE; if (!s && !suite) continue;
      const noble = sorte === 't' || (sorte === 2 && w.noble), bouts = suite ? [[s, false], ...(s ? [[' ', false]] : []), [suite, true]] : [[s, noble ? 't' : sorte === 1 || (sorte === 0 && !w.sNom && fort)]], long = bouts.reduce((l, [x, g]) => l + (x === ' ' ? 0.26 : large(x, g)), 0) * corps; c.fillStyle = noble ? (n.pale && !lue(n) ? css.titre : n.style.titre) : encre; if (sorte === 2 && !noble) c.globalAlpha *= 0.82;
      if (!m.couche && !fort && long * long / rt > 5) {
        const rArc = Math.max(m.ri + corps * 0.45, rt - base), arcDispo = (n.v - n.u) * rArc - 8;
        if (arcDispo > 6 && long > arcDispo) { const c2 = corps * (arcDispo / long), q2 = Math.max(1, Math.round(c2 * d * 2) / 2); arquer(bouts, c2, q2, c2 * d / q2, arcDispo, m.am, rArc); continue; }
        arquer(bouts, corps, q, e, long, m.am, rArc); continue;
      }
      let x = -long / 2; c.setTransform(e * cs, e * sn, -e * sn, e * cs, d * X, d * Y); for (const [b, g] of bouts) { if (b !== ' ') mettreMot(b, g, q, x * d / e, base * d / e); x += (b === ' ' ? 0.26 : large(b, g)) * corps; }
    }
  }
  let policeMise = ''; const mettrePolice = (p) => { if (p !== policeMise || c.font !== p) { c.font = p; policeMise = p; } };
  // Écrire penché coûte cher : le navigateur redessine chaque lettre à chaque taille et à chaque angle, et un zoom les change toutes à chaque image. Tant que ça bouge,
  // les mots viennent donc d'une planche où chacun est écrit une fois, droit, à quelques tailles ; dès que tout s'arrête, ils sont écrits pour de bon.
  const PLANCHE = { cote: 2048, marge: 2, mots: new Map(), x: 0, y: 0, h: 0, toile: null, c: null }; let glisse = false;
  function surPlanche(s, g, q, encre) {
    const T = Math.ceil(6 * 1.16 ** Math.max(0, Math.ceil(Math.log(q / 6) / Math.log(1.16) - 1e-9))), cle = `${g === 't' ? 2 : g ? 1 : 0}${T}${encre}${s}`, B = PLANCHE; let m = B.mots.get(cle); if (m) return m;
    if (!B.toile) { B.toile = document.createElement('canvas'); B.toile.width = B.toile.height = B.cote; B.c = B.toile.getContext('2d'); }
    const l = Math.ceil(large(s, g) * T) + 2 * B.marge, h = Math.ceil(T * 1.4); if (l > B.cote) return null;
    if (B.x + l > B.cote) { B.x = 0; B.y += B.h; B.h = 0; } if (B.y + h > B.cote) { B.c.clearRect(0, 0, B.cote, B.cote); B.mots.clear(); B.x = B.y = B.h = 0; }
    B.c.font = police(g, T); B.c.fillStyle = encre; B.c.fillText(s, B.x + B.marge, B.y + Math.round(T * 1.05)); m = { T, x: B.x, y: B.y, l, h, haut: Math.round(T * 1.05) }; B.x += l; B.h = Math.max(B.h, h); B.mots.set(cle, m); return m;
  }
  function mettreMot(s, g, q, x, y) {
    const m = glisse && q <= 64 ? surPlanche(s, g, q, c.fillStyle) : null; if (!m) { mettrePolice(police(g, q)); c.fillText(s, x, y); return; }
    const r = q / m.T; c.drawImage(PLANCHE.toile, m.x, m.y, m.l, m.h, x - PLANCHE.marge * r, y - m.haut * r, m.l * r, m.h * r);
  }
  function arquer(bouts, corps, q, e, long, am, r) { // les lettres suivent l'arc
    let x = -long / 2; const d = V.dpr;
    for (const [s, g] of bouts) { if (s === ' ') { x += 0.26 * corps; continue; } const juste = large(s, g) / [...s].reduce((t, l) => t + large(l, g), 0); for (const l of s) { const w = large(l, g) * juste * corps, a = am + (x + w / 2) / r, cs = Math.cos(a), sn = Math.sin(a); c.setTransform(e * cs, e * sn, -e * sn, e * cs, d * (V.t.x + sn * r), d * (V.t.y - cs * r)); mettreMot(l, g, q, -w / 2 * d / e, 0); x += w; } }
  }
  function arquerBas(bouts, corps, q, e, long, am, r) { // les lettres suivent l'arc du bas, toujours à l'endroit de gauche à droite
    let x = -long / 2; const d = V.dpr;
    for (const [s, g] of bouts) { if (s === ' ') { x += 0.26 * corps; continue; } const juste = large(s, g) / [...s].reduce((t, l) => t + large(l, g), 0); for (const l of s) { const w = large(l, g) * juste * corps, a = am - (x + w / 2) / r, rot = a - Math.PI, cs = Math.cos(rot), sn = Math.sin(rot); c.setTransform(e * cs, e * sn, -e * sn, e * cs, d * (V.t.x + Math.sin(a) * r), d * (V.t.y - Math.cos(a) * r)); mettreMot(l, g, q, -w / 2 * d / e, 0); x += w; } }
  }
  // Dans les cases de descendants : prénom ET nom ensemble (jamais le nom seul en bas), jamais de blason sans nom, toujours dans les limites de la case.
  function etiqueterDesc(n, t) {
    if (!Qd) return;
    let { u, v, ri, re } = n; if (u < Qd.a0) u = Qd.a0; if (v > Qd.a1) v = Qd.a1;
    if (Math.min(re - ri, (v - u) * re) < 6) { maisonLibre(n, u, v, ri, re); n.mode = 0; n.la = V.passe; return; }
    if (re - ri > V.h * 0.55) { ri = Math.max(ri, Qd.r0); re = Math.min(re, Qd.r1); } else if (re < Qd.r0 || ri > Qd.r1) return;
    if ((n.v - n.u) * (n.ri + n.re) / 2 < V.l * 0.55) { u = n.u; v = n.v; }
    const bord = re; re -= maisonLibre(n, u, v, ri, re);
    const rm = (ri + re) / 2, T = re - ri, L = (v - u) * rm, am = (u + v) / 2;
    const X = V.t.x + Math.sin(am) * rm, Y = V.t.y - Math.cos(am) * rm, d = Math.max(L, T) / 2; if (X < -d || Y < -d || X > V.l + d || Y > V.h + d) return;
    const w = texteDe(n.id);
    if (w.deuxNom === undefined && !w.bas && w.sNom && typeof enDeux === 'function') { w.deuxNom = enDeux(w.sNom); w.nom2 = w.deuxNom ? Math.max(large(w.deuxNom[0], true), large(w.deuxNom[1], true)) : 0; }
    if (w.sConj === undefined) w.sConj = conjointCourt(n.id);
    const armes = monde.opt.blasons && n.blason, padR = Math.max(2.5, pagine * 1.5 * enPage() + 1.5);
    const minF = n.g === 1 ? 5.2 : n.g === 2 ? 5.5 : 5.0;
    const cleP = `${V.version}/${armes ? 1 : 0}/${Math.round(ri * 2)}/${Math.round(re * 2)}/${Math.round((v - u) * 500)}`;
    let m;
    if (n._plac?.cle === cleP) { m = n._plac.m; if (n._plac.petite) maisonLibre(n, u, v, ri, bord, PETITE_MAISON); }
    else if (glisse && n._plac?.v === V.version && n._plac.armes === Boolean(armes) && n._plac.k && Math.abs(V.t.k / n._plac.k - 1) < 0.12) {
      const s = V.t.k / n._plac.k, p0 = n._plac.m;
      m = { ...p0, f: p0.f * s, ecu: p0.ecu * s, rEcu: p0.rEcu ? p0.rEcu * s : 0, rt: p0.rt ? p0.rt * s : 0, rMid: p0.rMid ? p0.rMid * s : 0, rTop: p0.rTop ? p0.rTop * s : 0, rStart: p0.rStart ? p0.rStart * s : 0 };
    } else {
      const reglage = { g: n.g, ratio: n.blason?.ratio || 0.84, padR, minF }; if (w.bas) w.bas.sConj = w.sConj;
      const essai = (R) => { const x = w.bas && placerCaseDesc(w.bas, u, v, ri, R, Boolean(armes), large, reglage); return x?.mode ? x : placerCaseDesc(w, u, v, ri, R, Boolean(armes), large, reglage); }; // le titre d'abord, sinon le nom
      const coupe = (x) => !x.mode || x.lignes.some((l) => l.bouts.some(([q]) => q.includes('…'))) || (w.bas && x.lignes[0]?.bouts[0][1] !== 't');
      m = essai(re); let petite = false;
      if (re < bord && coupe(m)) { const R = bord - maisonLibre(n, u, v, ri, bord, PETITE_MAISON), x = essai(R); petite = true; m = x; re = R; } // la maison se fait petite pour laisser lire
      n._plac = { cle: cleP, v: V.version, armes: Boolean(armes), k: V.t.k, m, petite };
    }
    m.am = am; m.rm = rm; m.ri = ri; m.re = re; m.u = u; m.v = v; m.k = V.t.k;
    if (n.la !== V.passe - 1) { n.avant = null; n.depuis = 0; } else if (n.mode !== m.mode && n.contenu) { n.avant = n.contenu; n.depuis = t; }
    n.la = V.passe; n.mode = m.mode; n.contenu = m; let p = n.depuis ? doux((t - n.depuis) / FONDU) : 1; if (CALME.matches) p = 1; if (p < 1) V.remue = true; else n.avant = null;
    if (n.avant && p < 1 && n.avant.lignes?.length) { const s = m.k / n.avant.k; ecrireDesc(n, w, { ...n.avant, f: n.avant.f * Math.min(1.3, Math.max(0.7, s)), am, rm, ri, re }, 1 - p, armes); }
    ecrireDesc(n, w, m, p, armes, p < 1 ? 0.86 + 0.14 * p : 1);
  }
  function ecrireDesc(n, w, m, alpha, armes, echelle2 = 1) {
    if (!m.mode || !m.lignes?.length || alpha < 0.03) return;
    const f = m.f * echelle2, ecu = armes ? m.ecu : 0, encre = n.pale && !lue(n) ? n.style.encrePale : n === V.survol && pagine === 1 ? css.fond : n.style.encre;
    const alphaBase = alpha * voile * (n.pale && !lue(n) ? (pagine > 0.5 ? 0.18 : 0.55) : 1);
    const rot = m.couche ? (m.am > Math.PI ? m.am - 1.5 * Math.PI : m.am - 0.5 * Math.PI) : m.am - Math.PI;
    c.globalAlpha = alphaBase;
    if (ecu && m.rEcu) {
      const z = imageDe(n.blason, ecu);
      if (z) {
        const s = Math.sin(m.am), k = Math.cos(m.am), d = V.dpr, lx = ecu * n.blason.ratio, rEcu = m.couche ? rot : m.am - Math.PI, ce = Math.cos(rEcu), se = Math.sin(rEcu);
        const cx = V.t.x + s * m.rEcu, cy = V.t.y - k * m.rEcu;
        c.setTransform(d * ce, d * se, -d * se, d * ce, d * cx, d * cy); c.drawImage(z, -lx / 2, -ecu / 2, lx, ecu); n.ecuIci = [cx, cy, ecu / 2, V.passe];
      }
    }
    const d = V.dpr, cs = Math.cos(rot), sn = Math.sin(rot), rt = m.rt || m.rm, X = V.t.x + Math.sin(m.am) * rt, Y = V.t.y - Math.cos(m.am) * rt;
    const hauteur = m.sommeH * f;
    let y = -hauteur / 2;
    for (const l of m.lignes) {
      const corps = f * l.echelle, q = Math.max(1, Math.round(corps * d * 2) / 2), e = corps * d / q, lh = corps * INTERLIGNE;
      const base = y + lh / 2 + corps * 0.345;
      y += lh;
      const noble = l.bouts[0][1] === 't', long = l.w * corps;
      c.globalAlpha = alphaBase * (l.sorte === 3 ? 0.78 : l.sorte === 2 && !noble ? 0.82 : 1);
      c.fillStyle = noble ? (n.pale && !lue(n) ? css.titre : n === V.survol && pagine === 1 ? css.fond : n.style.titre) : encre;
      if (!m.couche && long * long / Math.max(1, rt) > 5) {
        arquerBas(l.bouts, corps, q, e, long, m.am, (m.rMid || rt) + base);
        continue;
      }
      let x = -long / 2;
      c.setTransform(e * cs, e * sn, -e * sn, e * cs, d * X, d * Y);
      for (const [b, g] of l.bouts) { if (b !== ' ') mettreMot(b, g, q, x * d / e, base * d / e); x += (b === ' ' ? 0.26 : large(b, g)) * corps; }
    }
    c.globalAlpha = 1;
  }
  const lue = (n) => n === V.survol || n.id === choisi();

  /* ---------- Déplier une branche ---------- */

  // La place visée glisse jusqu'au centre pendant que sa part de l'éventail s'ouvre et que les générations d'avant s'enfoncent dans le disque.
  function plonger(base, but = null, ms = 950) {
    preparer(); if (V.f) finirAnim(); const de1 = V.base; if (base === de1) { aller(but || entier(base)); return; }
    const E = V.ev, sous = E.contient(de1, base) ? de1 : E.contient(base, de1) ? base : E.racine, A = E.intervalle(de1, sous, V.egales), B = E.intervalle(base, sous, V.egales), LA = A[1] - A[0], LB = B[1] - B[0], t0 = V.t, ancre = E.contient(de1, base) ? base : de1; V.f = { depuis: sous, w0: A[0], w1: A[1], o: de1.g };
    V.teintes = base; V.version++; const [x0, y0] = centreDe(geometrie(ancre)), avantBase = V.base; V.base = base; mesurer(); const t1 = but || entier(base), [x1, y1] = centreDe(geometrie(ancre, { w0: B[0], w1: B[1], o: base.g }, sous, t1), t1); V.base = avantBase;
    animer(ms, (p) => {
      if (p >= 1) { V.f = null; V.base = base; V.k0 = entier(base).k; poser(t1); return; }
      const e = lisse(p), L = LA * (LB / LA) ** e, s = Math.abs(LA - LB) < 1e-15 ? 1 - e : (L - LB) / (LA - LB); V.f = { depuis: sous, w0: B[0] + (A[0] - B[0]) * s, w1: 0, o: de1.g + (base.g - de1.g) * e }; V.f.w1 = V.f.w0 + L;
      const k = t0.k * (t1.k / t0.k) ** e, [ax, ay] = centreDe(geometrie(ancre, V.f, sous, { x: 0, y: 0, k }), { x: 0, y: 0 }), m = 1 - (1 - e) ** 1.6; poser(d3.zoomIdentity.translate(x0 + (x1 - x0) * m - ax, y0 + (y1 - y0) * m - ay).scale(k));
    }, () => { V.liste = []; preparer(); titrer(); majBarre(); ecrire(); if (etat.choisi) gestesBranche(); else if (!etat.nom) remplir(); });
    V.survol = null; bulle2.hidden = true; titrer();
  }
  function deplier(n) { if (n.desc) { approcher(n); return; } if (n === V.base) { if (n.enfant) plonger(n.enfant); return; } if (V.ev.haut(n).some(Boolean)) plonger(n); else approcher(n); }
  function toutVoir() { if (V.base !== V.ev.racine) plonger(V.ev.racine); else versTout(); }

  /* ---------- Venir à une place, à plusieurs ---------- */

  function cadreDe(n, pres = false) { // assez près pour lire son nom en entier ; pres : pour de bon, même s'il se lisait déjà
    if (n.desc) {
      if (!V.desc) return entier(V.base);
      const w = texteDe(n.id), iv = V.desc.intervalle(n, V.desc.racine, egalesBas); if (!iv) return entier(V.base);
      const d = 2 * demiBas * (iv[1] - iv[0]), r0 = rayonBas(n.g - 1), r1 = rayonBas(n.g), rm = (r0 + r1) / 2, couche = lireCouche(w.oriente || w, d * rm, r1 - r0);
      let k = V.k0 * (pres ? 2 : 1);
      for (const max = maxDe(); k < max; k *= 1.05) { const m = couche ? lire(w, (r1 - r0) * k, d * (r0 + (r1 - r0) * 0.3) * k, false, true) : lire(w, d * rm * k, (r1 - r0) * k, false); if (m.mode >= 3 && m.f >= (pres ? 13 : 11.5)) break; }
      if (k <= V.k0) return entier(V.base);
      const a = Math.PI + demiBas - 2 * demiBas * ((iv[0] + iv[1]) / 2), [mx, my] = milieu();
      return d3.zoomIdentity.translate(mx - Math.sin(a) * rm * k, my + Math.cos(a) * rm * k).scale(k);
    }
    const w = texteDe(n.id), iv = V.ev.intervalle(n, V.base, V.egales), d = 2 * demi * (iv[1] - iv[0]), h = n.g - V.base.g, r0 = rayon(h - 1), r1 = rayon(h), rm = (r0 + r1) / 2, couche = lireCouche(w.oriente || w, d * rm, r1 - r0); let k = V.k0 * (pres ? 2 : 1); if (pres && h <= 0) { const [mx, my] = milieu(); return d3.zoomIdentity.translate(mx, my).scale(k); } if (!pres && (h <= 0 || (V.hote === 'page' && h < 7 && V.fig.b.n <= 12))) return entier(V.base); // sur la page, ces noms-là se lisent déjà
    for (const max = maxDe(); k < max; k *= 1.05) { const m = couche ? lire(w, (r1 - r0) * k, d * (r0 + (r1 - r0) * 0.3) * k, false, true) : lire(w, d * rm * k, (r1 - r0) * k, false); if (m.mode >= 3 && m.f >= (pres ? 13 : 11.5)) break; }
    if (k <= V.k0) return entier(V.base); const a = angleDe((iv[0] + iv[1]) / 2, { w0: 0, w1: 1 }), [mx, my] = milieu(); return d3.zoomIdentity.translate(mx - Math.sin(a) * rm * k, my + Math.cos(a) * rm * k).scale(k);
  }
  const lisible = (n) => { const g = geometrie(n); if (!g) return false; const [x, y] = centreDe(g), z = V.zone; return (!n.desc && (n.g <= V.base.g || (V.hote === 'page' && n.g < 7))) || (n.la === V.passe && n.mode >= 2 && x > z.x && x < z.x + z.l && y > z.y && y < z.y + z.h); };
  function versPlaces(l, ms = null) {
    const tous = l.filter(Boolean); if (!tous.length) return;
    l = tous.filter((n) => (n.desc ? n.g <= (V.fig.b.nBas || 0) : (V.ev.contient(V.base, n) ? n.g - V.base.g : n.g) <= V.fig.b.n));
    if (!l.length) { proposer(tous[0]); return; }
    if (l.some((n) => (n.desc ? V.base !== V.ev.racine : !V.ev.contient(V.base, n)))) { const r = V.ev.racine, b = V.base; V.base = r; mesurer(); const but = cadre(l); V.base = b; mesurer(); if (ms === 0) { V.base = V.teintes = r; V.version++; mesurer(); poser(but); } else plonger(r, but, 900); return; }
    aller(cadre(l), ms);
  }
  function cadre(l) {
    if (l.length === 1) return cadreDe(l[0]); const E = l.map((n) => centreDe(geometrie(n, { w0: 0, w1: 1, o: V.base.g }, V.base, { x: 0, y: 0, k: 1 }), { x: 0, y: 0 })), [x0, x1] = d3.extent(E, (p) => p[0]), [y0, y1] = d3.extent(E, (p) => p[1]), z = V.zone, k = Math.min(z.l * 0.8 / Math.max(1e-9, x1 - x0), z.h * 0.76 / Math.max(1e-9, y1 - y0), Math.min(...l.slice(0, 12).map((n) => cadreDe(n).k)));
    if (k <= V.k0 * 1.15) return entier(V.base); const [mx, my] = milieu(); return d3.zoomIdentity.translate(mx - (x0 + x1) / 2 * k, my - (y0 + y1) / 2 * k).scale(k);
  }
  const approcher = (n, ms) => versPlaces([n], ms);

  /* ---------- Choisir ---------- */

  const dansDescendance = (id) => Boolean(descendantsActifs() && V.desc && V.desc.savoirs.has(id) && id !== etat.moi);
  function suivreChoix() { // toutes les places de qui est choisi, ou de ceux qui portent le nom
    const id = choisi(), nom = suivi() ? etat.nom : null, desc = descendantsActifs(), cle = `${V.moi}|${id}|${nom}|${etat.seul}|${V.portee}|${desc}`;
    if (V.cleChoix === cle && V.places.every((n) => (n.desc ? V.desc && V.desc.contient(V.desc.racine, n) : V.ev.contient(V.ev.racine, n))) && V.places.length) return;
    V.cleChoix = cle;
    if (id) {
      const garde = V.place?.id === id ? V.place : null;
      const haut = V.haut || id === etat.moi ? V.ev.placesDe(id) : [], bas = desc && id !== etat.moi && V.desc ? V.desc.placesDe(id) : [];
      V.places = [...haut, ...bas].slice(0, 400);
      V.place = garde && V.places.includes(garde) ? garde : V.places[0] || null;
      if (garde && !V.place) V.place = garde;
    } else {
      V.place = null;
      V.places = nom ? gensDuNom(nom, etat.seul).filter((p) => (V.haut ? directs.has(p.id) : p.id === etat.moi) || (desc && V.desc?.savoirs.has(p.id))).flatMap((p) => [...((V.haut && directs.has(p.id)) || p.id === etat.moi ? V.ev.placesDe(p.id, 60) : []), ...(desc && p.id !== etat.moi && V.desc?.savoirs.has(p.id) ? V.desc.placesDe(p.id, 60) : [])]).slice(0, 400) : [];
    }
  }
  const pasIci = (id) => id !== etat.moi && !(V.haut && directs.has(id)) && !dansDescendance(id);
  const motAbsence = (id) => `${nomComplet(id)} n’est ${V.portee === 'ad' ? `ni ancêtre ni descendant ${de(prenomDe(etat.moi))}` : `pas ${V.haut ? dit('votre ancêtre', `un ancêtre ${de(prenomDe(etat.moi))}`) : `un descendant ${de(prenomDe(etat.moi))}`}`}.`;
  const direAbsence = (id) => dire(motAbsence(id), V.portee !== 'ad' && (V.haut ? ancetres(id).has(etat.moi) : directs.has(id)) && porteePossible('ad') ? ['Montrer les deux', () => { choisirPortee('ad'); choisirIci(id); }] : null); // il est dans l'autre éventail
  // Un message qui reste et propose quelque chose a sa croix : refermé, il ne revient plus de la visite (tus : ce qu'on a refermé).
  const tus = new Set();
  const croixMot = (z, cle) => z.append(Object.assign(document.createElement('button'), { type: 'button', className: 'taire', title: 'Fermer', ariaLabel: 'Fermer', innerHTML: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.500 4.500 7 7M11.500 4.500l-7 7"/></svg>', onclick: () => { tus.add(cle); z.hidden = true; clearTimeout(dire.t); } }));
  function taire() { const b = $$('.taire').find((x) => x.offsetParent); b?.click(); return Boolean(b); } // Échap
  function dire(texte, bouton = null, cle = texte) { // bouton : [ce qu'il dit, ce qu'il fait]
    if (bouton && tus.has(cle)) texte = '';
    const z =$(V.hote === 'page' ? '.mot-an' : '#an-mot'); if (!z) return; z.textContent = ''; z.append(...(texte ? [Object.assign(document.createElement('span'), { textContent: texte })] : [])); z.hidden = !texte; clearTimeout(dire.t);
    if (texte && bouton) z.append(Object.assign(document.createElement('button'), { type: 'button', className: 'fort', textContent: bouton[0], onclick: () => { dire(''); bouton[1](); } })); if (texte && bouton) croixMot(z, cle); if (texte) dire.t = setTimeout(() => { z.hidden = true; }, bouton ? 20000 : 7000);
  }
  const motGens = (n) => (n === Infinity ? 'toutes les générations' : `${n} générations`);
  function proposer(n) { // plus loin que ce qu'on montre : on offre d'en montrer assez
    if (n.desc) {
      dire(`${nomComplet(n.id)} est à la ${ordinal(n.g)} génération de descendance, l’éventail en montre ${V.fig.b.nBas}.`, [`Montrer ${motGens(Infinity)}`, () => { montrerPlusDesc(); versPlaces(etat.choisi ? [V.place || n] : V.places); }], `loin:${n.id}`);
      return;
    }
    const but = gensPour(n.g, fondDe()); dire(`${nomComplet(n.id)} est à la ${ordinal(n.g)} génération, l’éventail en montre ${V.fig.b.n}.`, [`Montrer ${motGens(but)}`, () => { changerGens(but); versPlaces(etat.choisi ? [V.place || n] : V.places); }], `loin:${n.id}`);
  }
  // place : celle qu'on a touchée ; sinon on va voir où est cette personne.
  function choisirIci(id, { place = null, suivre = true } = {}) {
    if (!etat.moi) return; preparer(); etat.choisi = id; etat.nom = null; if (place) V.place = place; if (V.hote === 'page') PageAncetres.panneau(true); V.cleChoix = ''; suivreChoix(); eclairer(); remplir(); boutons(); ecrire(); bulle2.hidden = true; PageAncetres.marquer();
    if (pasIci(id)) direAbsence(id); else dire(''); if (suivre && V.places.length && !(place && lisible(place))) versPlaces(place ? [place] : V.places); demander();
  }
  function nommerIci() { // app.js a retenu le nom : on éclaire ceux qui le portent
    preparer(); if (V.hote === 'page') PageAncetres.panneau(true); V.cleChoix = ''; suivreChoix(); PageAncetres.marquer(); const nom = nomAffiche(etat.seul ? etat.nom : chefDe(etat.nom)); dire(V.places.length ? '' : `Aucun${{ ad: ' ancêtre ni descendant', d: dit(' de vos descendants', ` descendant ${de(prenomDe(etat.moi))}`), a: dit(' de vos ancêtres', ` ancêtre ${de(prenomDe(etat.moi))}`) }[V.portee]} connu ne porte le nom ${nom}.`); if (V.places.length) versPlaces(V.places); demander();
  }

  // Le bouton de la fiche : la plus proche de ses places d'abord, la suivante à chaque pression.
  let rang = 0, visee = '';
  const assez = (n) => { if (n.desc) montrerPlusDesc(); else changerGens(gensPour(n.g, fondDe())); };
  function situer() {
    if (!V.ev || !etat.choisi) return; suivreChoix(); const l = [...V.places].sort((a, b) => a.g - b.g); if (!l.length) return;
    rang = visee === V.cleChoix ? (rang + 1) % l.length : 0; visee = V.cleChoix; const n = V.place = l[rang], ms = 800;
    if (!aPortee(n) && V.base === V.ev.racine) assez(n); remplir(); PageAncetres.marquer();
    dire(l.length > 1 ? `Place ${rang + 1} sur ${l.length}` : ''); ecrire();
    quandPret(() => {
      if (n.desc || V.ev.contient(V.base, n)) aller(cadreDe(n, true), ms); else versPlaces([n], ms);
      clearTimeout(situer.t); situer.t = setTimeout(() => { decouvrir(n); const g = etat.choisi === n.id && geometrie(n); if (!g) return; const [x, y] = centreDe(g), r = (V.hote === 'page' ? $('.eventail') : toile).getBoundingClientRect(); eclat(r.left + x, r.top + y); }, CALME.matches ? 60 : ms + 80);
    });
  }
  const quandPret = (f) => { const a = V.anim; if (!a) { f(); return; } const fin = a.fin; a.fin = () => { fin?.(); f(); }; }; // après les anneaux qui s'ajoutent
  const signaler = (id) => { if (pasIci(id)) direAbsence(id); };
  function decouvrir(n) { // sur la page, on la fait défiler si la case est hors de vue, ou sous le volet du téléphone
    const g = V.hote === 'page' && n && geometrie(n); if (!g) return; const page = $('#stats'), y = $('.eventail').getBoundingClientRect().top + centreDe(g)[1], haut = page.getBoundingClientRect().top, bas = petit() ? $('#cote').getBoundingClientRect().top : innerHeight;
    if (y < haut + 30 || y > bas - 30) page.scrollTop += y - (haut + bas) / 2;
  }

  /* ---------- Le pointeur ---------- */

  const tropFine = (n) => { const g = geometrie(n); return Boolean(g) && Math.min(g.re - g.ri, (g.v - g.u) * (g.ri + g.re) / 2) < 14; }; // on s'en approche en la choisissant
  const ici = (e) => { const r = toile.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const sous = (x, y) => { const q = sous0(x, y); if (q?.n || (q?.vide && editeur() && toucheVide({ n: q.vide, cote: q.cote }))) return q; const n = proche(x, y); return n ? { n, fin: true } : q; };
  // Entre deux branches trop fines, le pointeur tombe à côté : la plus proche répond, à quelques points près. Les traits aussi se touchent.
  function proche(x, y, tolerance = TACTILE.matches ? 16 : 9) {
    if (!Q || !V.traits) return null; const dx = x - V.t.x, dy = y - V.t.y, r = Math.hypot(dx, dy), a = Math.atan2(dx, -dy); if (r <= rayon(0) * V.t.k) return null; let n = null, m = tolerance;
    const voir = (e, quoi) => { if (e < m) { m = e; n = quoi; } }, hors2 = (r0, r1) => Math.max(0, r0 - r, r - r1);
    for (const c2 of V.liste) if (c2.g > Q.o) voir(Math.hypot(Math.max(0, c2.u - a, a - c2.v) * r, hors2(c2.ri, c2.re)), () => c2);
    for (const [c2, b, r0, r1] of V.traits) voir(Math.hypot((b - a) * r, hors2(r0, r1)), () => { let g = c2.g; while (g < Math.min(Q.o + portee, c2.g + V.ev.profondeur(c2.id)) && rayon(g - Q.o) * V.t.k < Math.min(r, r1)) g++; return placeAuFil(V.ev, c2, g); });
    if (Qd && V.desc) {
      const ab = Math.PI + Math.atan2(-dx, dy);
      for (const c2 of V.listeDesc) voir(Math.hypot(Math.max(0, c2.u - ab, ab - c2.v) * r, hors2(c2.ri, c2.re)), () => c2);
      for (const [c2, b, r0, r1] of V.traitsDesc) voir(Math.hypot((b - ab) * r, hors2(r0, r1)), () => { let g = c2.g; while (g < Math.min(porteeBas, c2.g + V.desc.profondeur(c2.id)) && rayonBas(g) * V.t.k < Math.min(r, r1)) g++; return placeAuFilDesc(V.desc, c2, g); });
    }
    return n?.() || null;
  }
  function sous0(x, y) {
    const f = fenetre(), b = origine(), dx = x - V.t.x, dy = y - V.t.y, r = Math.hypot(dx, dy);
    const haut = toucherEventail(V.ev, b, angleDe(0, f), angleDe(1, f), { o: f.o, k: V.t.k, egales: V.egales, rayon, n: hautVisible() ? portee : 0 }, r, Math.atan2(dx, -dy));
    if (haut) return haut;
    if (descVisible() && V.desc && porteeBas > 0 && V.descOuvre > 0.1 && !V.f) {
      return toucherDescendance(V.desc, V.desc.racine, Math.PI + demiBas, Math.PI - demiBas, { o: 0, k: V.t.k, egales: egalesBas, rayon: rayonBas, n: porteeBas }, r, Math.PI + Math.atan2(-dx, dy));
    }
    return null;
  }
  function viser(q) {
    const n = q?.n || null, vide = q?.vide ? { n: q.vide, cote: q.cote } : null; if (n === V.survol && vide?.n === V.vide?.n && vide?.cote === V.vide?.cote) return false; V.survol = n; V.vide = vide; (V.page ? $('.eventail') : toile).style.cursor = n || (vide && editeur()) ? 'pointer' : ''; demander(); return true;
  }
  const motVide = (v) => { const quoi = v.cote ? 'mère' : 'père', qui = html(de(nomComplet(v.n.id))); return editeur() ? `<b>Ajouter ${v.cote ? 'la' : 'le'} ${quoi}</b><br><span>${qui}</span>` : `<b>${maj(quoi)} ${qui}</b><br><span>${v.cote ? 'Encore inconnue' : 'Encore inconnu'}</span>`; };
  // Le rôle d'une place : sa génération à elle, puis les autres où l'on retrouve la même personne.
  const roleDe = (n) => {
    if (n.id === etat.moi && !n.g) return null;
    if (n.desc) { const m = nomPlaceDescendant(n.id, n.g, rangsAscendance(etat.moi, -1).get(n.id) || [n.g]); return maj(estMoi() ? `votre ${m}` : `${m} ${de(prenomDe(etat.moi))}`); }
    return maj(`${estMoi() ? 'votre ' : ''}${nomPlace(n.id, n.g, rangsAscendance(etat.moi).get(n.id) || [n.g])}${estMoi() ? '' : `, vu de ${prenomDe(etat.moi)}`}`);
  };
  function bulleIci(e) {
    const n = V.survol, z = bulle2, ecu = n?.ecuIci, r = ecu && e.currentTarget.getBoundingClientRect();
    V.surEcu = ecu && ecu[3] === V.passe && Math.hypot(e.clientX - r.left - ecu[0], e.clientY - r.top - ecu[1]) <= ecu[2];
    if (V.surEcu) window.PetitsGestes?.fermer(); else if (window.PetitsGestes?.ouverts()) return;
    if (!n && !V.vide) { z.hidden = true; return; } if (V.vide && !n) { const g = toucheVide(V.vide); if (!g) { z.hidden = true; return; } }
    const cle = V.surEcu ? `ecu:${n.id}` : n ? `${n.desc ? 'd' : 'a'}${n.id}${n.g}${V.version}` : `v${V.vide.n.id}${V.vide.cote}`; if (z.dataset.an !== cle || z.hidden) { z.dataset.an = cle; z.innerHTML = V.surEcu ? bulleArmes(P.get(n.id).nom) : n ? bullePersonne(n.id, roleDe(n), n.g ? lignee2(n) : null) : motVide(V.vide); z.hidden = false; }
    const L = z.offsetWidth, H = z.offsetHeight; z.style.transform = `translate(${Math.max(8, Math.min(e.clientX + 14, innerWidth - L - 8))}px,${e.clientY + 20 + H > innerHeight - 8 ? Math.max(8, e.clientY - H - 12) : e.clientY + 20}px)`;
  }
  // Les petits gestes : la place visée, et où elle est à l'écran.
  const cibleDe = (n, x, y) => ({ cle: `c${n.id}.${n.desc ? V.desc.chemin(n) : V.ev.chemin(n)}`, id: n.id, place: n, sur: 'case', x, y, texte: () => bullePersonne(n.id, roleDe(n), n.g ? lignee2(n) : null) });
  function cibleToile(n) { const g = n && geometrie(n); if (!g) return null; const r = (V.page ? $('.eventail') : toile).getBoundingClientRect(), [x, y] = centreDe(g); return cibleDe(n, r.left + x, r.top + y); }
  const gestes = (e) => !V.surEcu && window.PetitsGestes?.viser(cibleToile(V.survol), e);
  const ajouterVide = (q) => { if (q?.vide && editeur() && toucheVide({ n: q.vide, cote: q.cote })) { ajouter(q.vide.id, q.cote ? 'mere' : 'pere'); return true; } return false; };
  const toucheVide = (v) => { const g = geometrie(v.n); if (!g) return false; const s = V.ev.part(v.n, V.egales), l = (g.v - g.u) * (v.cote ? 1 - s : s), h = v.n.g + 1 - Q.o, ri = rayon(h - 1) * V.t.k, re = rayon(h) * V.t.k; return Math.min(re - ri, l * (ri + re) / 2) >= 12; };
  const lignee2 = (n) => {
    const l = [];
    if (n.desc) { for (let x = n; x; x = x.parent) l.unshift(x.id); return l; }
    for (let x = n; x; x = x.enfant) l.unshift(x.id); return l;
  }; // du point de vue à la place, dans l'ordre
  toile.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || V.vol) return; if (e.buttons || V.anim || V.molette) { bulle2.hidden = true; if (V.survol && !e.buttons) viser(null); return; } viser(sous(...ici(e))); bulleIci(e); gestes(e); });
  toile.addEventListener('pointerleave', () => { viser(null); bulle2.hidden = true; window.PetitsGestes?.viser(null); });
  let dernier = null;
  sel.on('click', (e) => {
    if (e.defaultPrevented || !V.ev || V.vol) return; finirAnim(); const q = sous(...ici(e)), t = performance.now(), n = q?.n, deux = dernier && t - dernier.t < 360 && dernier.n === n && n; dernier = deux ? null : { t, n }; bulle2.hidden = true;
    if (deux) { deplier(n); return; } if (n) { if (n.id !== etat.choisi || n !== V.place) choisirIci(n.id, { place: n, suivre: tropFine(n) }); else eteindre(); return; } // la même une seconde fois : on referme
    if (!ajouterVide(q)) eteindre();
  });

  /* ---------- Le clavier ---------- */

  function clavier(e) {
    const page = etat.vue === 'stats' && e.target.closest?.('.eventail'); if ((etat.vue !== 'ancetres' && !page) || !V.ev || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.target.matches('input,textarea,select') || document.querySelector('dialog[open],.menu,.volet:not([hidden])')) return;
    if (!page) {
    if (e.key === 'Escape') { const recule = reculer(); if (!recule && taire()) return; if (!recule && !enEntier()) toutVoir(); else if (V.base !== V.ev.racine && !etat.choisi) toutVoir(); return; }
    if (e.key === '+' || e.key === '=') { grossir(1.6); return; } if (e.key === '-') { grossir(1 / 1.6); return; } if (e.key === '0') { toutVoir(); return; }
    }
    if (e.target.closest?.('button,a,[role="button"]')) return; if (e.key === 'Tab' && !e.shiftKey && window.PetitsGestes?.prendre(e.target)) { e.preventDefault(); return; } const n = V.place || V.base; if (e.key === 'Enter' && n === V.base && (n === V.ev.racine || !V.place)) { e.preventDefault(); if (V.place) eteindre(); else choisirIci(n.id, { place: n, suivre: false }); return; } if (e.key === 'Enter' && V.place && !page) { e.preventDefault(); deplier(n); return; } // Entrée au milieu : sa fiche, et de nouveau pour la refermer
    if (!/^Arrow/.test(e.key)) return; e.preventDefault();
    let x = null;
    if (!V.place) x = V.base;
    else if (n.desc) {
      x = { ArrowUp: n.parent === V.desc.racine ? V.ev.racine : n.parent, ArrowDown: V.desc.bas(n)[0], ArrowLeft: V.desc.voisine(n, -1), ArrowRight: V.desc.voisine(n, 1) }[e.key];
    } else {
      const h = V.haut ? V.ev.haut(n) : [];
      const basCentre = n === V.ev.racine && descendantsActifs() && V.desc ? V.desc.bas(V.desc.racine)[0] : n.enfant;
      x = { ArrowUp: h[0] || h[1], ArrowDown: basCentre, ArrowLeft: V.ev.voisine(n, -1), ArrowRight: V.ev.voisine(n, 1) }[e.key];
    }
    if (!x || !aPortee(x)) return;
    choisirIci(x.id, { place: x, suivre: false }); V.place = x; if (page) { PageAncetres.marquer(); recenser(); } else dessiner(performance.now()); if (!lisible(x)) approcher(x); else window.PetitsGestes?.montrer(cibleToile(x)); $('#an-dit').textContent = `${nomComplet(x.id)}. ${roleDe(x) || ''}`;
  }
  addEventListener('keydown', clavier);

  /* ---------- Autour de l'éventail ---------- */

  let compte = null; // places, personnes, générations
  function resumer() { compte = { ...placesDans('a', etat.moi), generations: V.ev.profondeur(etat.moi) }; enMots(); }
  const titreIci = () => ({ a: dit('Vos ancêtres', `Ancêtres ${de(prenomDe(etat.moi))}`), d: dit('Vos descendants', `Descendants ${de(prenomDe(etat.moi))}`), ad: dit('Vos ancêtres et descendants', `Ancêtres et descendants ${de(prenomDe(etat.moi))}`) })[V.portee === 'ad' && V.ev && V.base !== V.ev.racine ? 'a' : V.portee]; // une branche dépliée n'a que des ancêtres
  function titrer() {
    if (!V.ev || monde.apercu) return; majEtatDesc(); const but = V.anim && V.f ? null : V.base, plie = but && but !== V.ev.racine, montres = filtre() || monde.repere || monde.opt.jusque ? placesDans('a', etat.moi, (id) => !hors(id), limiteGens() || Infinity).places : null;
    const desc = descendantsActifs() && V.desc && !plie, fondB = desc ? V.desc.profondeur(etat.moi) : 0, nB = desc ? (V.fig?.b.nBas || 0) : 0, nd = desc ? placesDans('d', etat.moi) : null;
    const filtreDit = montres != null && montres < compte.places ? ` ; ${nombre(montres)} dans le filtre` : '';
    const nA = V.fig.b.n, fondA = compte.generations, titre = titreIci();
    const h = $('.sujet-an h2');
    h.title = titre;
    h.setAttribute('aria-label', titre);
    h.firstElementChild.textContent = titre;
    toile.setAttribute('aria-label', `${titre}, en éventail. Entrée ouvre la fiche de la personne du milieu ou déplie une branche, les flèches passent d’une génération à l’autre.`);
    const sous = $('.sujet-an p');
    if (plie) {
      sous.title = `Branche ${de(nomComplet(but.id))}`;
      sous.innerHTML = `<span class="sujet-court">${html(sous.title)}</span><button type="button" data-replier>Tout l’éventail</button>`;
    } else {
      const total = (c, mot) => pluriel(c.places, mot);
      const courts = (c, mot) => total(c, mot) + (c.personnes < c.places ? `, ${nombre(c.personnes)} ${c.personnes === 1 ? 'seul' : 'différents'}` : '');
      const longs = (c, mot) => total(c, mot) + dontPersonnes(c);
      const limite = (n, fond) => n < fond ? ` (${n}/${fond} gén.)` : '';
      const generations = (n, fond) => n < fond ? `${n} générations montrées sur ${fond}` : pluriel(fond, 'génération');
      const haut = `${courts(compte, 'ancêtre')}${filtreDit}${limite(nA, fondA)}`;
      const bas = desc ? `${courts(nd, 'descendant')}${limite(nB, fondB)}` : '';
      const hautLong = `${longs(compte, 'ancêtre')}${filtreDit}, ${generations(nA, fondA)}`;
      const basLong = desc ? longs(nd, 'descendant') : '';
      const court = !V.haut ? bas : desc ? `${haut} · ${bas}` : haut;
      sous.title = !V.haut ? `${basLong}, ${generations(nB, fondB)}` : desc ? `${hautLong} · ${basLong}${nB < fondB ? ` (${nB} générations sur ${fondB})` : ''}` : hautLong;
      sous.innerHTML = `<span aria-hidden="true">${html(court)}</span><span class="vh">${html(sous.title)}</span>`;
    }
    legendeAn();
  }
  // Trop de générations de descendants pour les ouvrir toutes d'emblée : on le dit, avec de quoi les montrer. Seuls à l'écran, leur nombre se choisit plus haut.
  function majEtatDesc(nB = V.fig?.b.nBas || 0) {
    const desc = descendantsActifs() && V.desc, fond = desc ? V.desc.profondeur(etat.moi) : 0, limite = desc && nB > 0 && nB < fond;
    for (const z of $$('.desc-etat')) {
      const pourPage = Boolean(z.closest('#stats')), cle = `desc:${etat.moi}`;
      if (!limite || tus.has(cle) || (pourPage ? etat.vue !== 'stats' : etat.vue !== 'ancetres')) { z.hidden = true; continue; }
      z.innerHTML = `<span>Descendance : ${nB} générations sur ${fond}</span><button type="button" class="fort" data-desc-plus>Tout montrer</button>`;
      croixMot(z, cle); z.hidden = false;
    }
  }
  function legendeDesc() {
    if (!descendantsActifs() || !V.desc || (V.hote === 'libre' && V.couleurs === 'epoques')) return '';
    const enfants = V.desc.bas(V.desc.tete); if (enfants.length < 2) return '';
    const noms = enfants.map((c) => nomAffiche(P.get(c.id).nom)), memeNom = enfants.length > 1 && noms[0] && noms.every((x) => x === noms[0]);
    const sousTitre = etat.niveau >= 2 ? `par enfant, nuancés au ${ordinal(etat.niveau)} rang` : 'par enfant';
    const compte = compteurDeBranche(rangsFigure('d', etat.moi).suite, comptesEventail().bas);
    return `<div class="legende-desc"><h4>Descendants <span>${sousTitre}</span></h4><ul>${enfants.map((c) => {
      const p = P.get(c.id), col = rgba(teinteDescendance(c, enfants.length, etat.niveau, monde.sombre)), nd = compte(c.id);
      const complet = nomComplet(c.id), lib = memeNom && p.prenom ? `${html(p.prenom)}<span class="desc-nom-commun"> ${html(nomAffiche(p.nom))}</span>` : html(complet);
      return `<li><i class="an-teinte" style="background:${col}"></i><button type="button" data-desc-enfant="${c.rang}" title="Voir ${html(complet)}">${lib}</button><small title="${pluriel(nd, 'descendant')}">${nombre(nd)}</small></li>`;
    }).join('')}</ul></div>`;
  }
  // Le choix commun a changé : un éventail se déplie depuis le centre, l'autre y rentre. Un nouveau choix en chemin repart de là où l'on en est.
  function suivrePortee() {
    if (!V.ev || V.portee === porteeEventail()) return; const f = figer(), t0 = V.t, plein = V.hote === 'libre' && enEntier(), d0 = V.descOuvre, h0 = V.hautOuvre;
    if (V.anim?.coupable) V.anim = null; else finirAnim(); V.molette = null; V.survol = null; bulle2.hidden = true;
    if (V.base !== V.ev.racine) { V.base = V.teintes = V.ev.racine; } // une branche dépliée se replie : on revient à l'éventail entier
    V.quitte = V.haut && porteeEventail() === 'd' ? 'haut' : V.descendants && porteeEventail() === 'a' ? 'bas' : ''; lirePortee(); preparerDesc(); V.portraitsDesc = null; V.version++; V.cleChoix = ''; if (V.place && (V.place.desc ? !V.descendants : !V.haut && V.place.g)) { V.place = null; V.places = []; }
    const but = figureDe(), d1 = +V.descendants, h1 = +V.haut, m = (x, y, p) => x + (y - x) * p, ouvrir = (e) => { V.descOuvre = m(d0, d1, e); V.hautOuvre = m(h0, h1, e); };
    const fini = () => { ouvrir(1); V.quitte = ''; if (!V.descendants) { V.desc = null; V.placesVous = []; } V.version++; suivreChoix(); };
    majEtatDesc(but.nBas); dire(''); enMots();
    if (V.hote === 'page') { PageAncetres.changer(f, but, { ouvrir, fini }); return; }
    titrer(); mesurer(); ouvrir(1); poserFigure(but); V.k0 = entier(V.base).k; const t1 = plein || t0.k < V.k0 || (V.quitte && !deuxVus(t0)) ? entier(V.base) : borner2(t0);
    ouvrir(0); poserFigure(f, but, 0);
    animer(560, (p) => { const e = lisse(p); ouvrir(e); poserFigure(f, but, e); poser(d3.zoomIdentity.translate(m(t0.x, t1.x, e), m(t0.y, t1.y, e)).scale(m(t0.k, t1.k, e))); }, () => { fini(); poserFigure(but); V.k0 = entier(V.base).k; titrer(); majBarre(); remplir(); suivreAdresse(); }, true);
  }
  const deuxVus = (t) => { const [, my] = milieu(); return V.quitte === 'haut' ? my > t.y : my < t.y; }; // ce qu'on regardait est encore là : on ne bouge pas
  function changerGens(n) { // des anneaux s'ajoutent ou se referment, les autres leur font place. Des ancêtres, sauf quand on ne voit que les descendants
    const f = figer(), t0 = V.t, plein = V.hote === 'libre' && enEntier(); finirAnim(); V.molette = null; if (V.haut) V.gens = n; else V.gensBas = n;
    if (V.haut && limiteGens()) { ancetresJusqua(n); if (V.hote === 'page') return; }
    allerFigure(f, t0, plein);
  }
  const montrerPlusDesc = () => { if (!descendantsActifs()) return; const f = figer(), t0 = V.t, plein = V.hote === 'libre' && enEntier(); finirAnim(); V.molette = null; V.gensBas = Infinity; allerFigure(f, t0, plein); };
  function allerFigure(f, t0, plein) {
    const but = figureDe(); majEtatDesc(but.nBas); dire(''); ecrire();
    if (V.hote === 'page') { PageAncetres.changer(f, but); return; }
    mesurer(); poserFigure(f, but, 0); V.k0 = entier(V.base).k; const t1 = plein ? entier(V.base) : borner2(t0.k < V.k0 ? entier(V.base) : t0), m = (a, b, p) => a + (b - a) * p;
    animer(620, (p) => { p = lisse(p); poserFigure(f, but, p); poser(d3.zoomIdentity.translate(m(t0.x, t1.x, p), m(t0.y, t1.y, p)).scale(m(t0.k, t1.k, p))); }, () => { titrer(); majBarre(); suivreAdresse(); }); remplir();
  }
  document.addEventListener('click', (e) => {
    const dp = e.target.closest?.('[data-desc-plus]'); if (dp) { montrerPlusDesc(); return; }
    const de1 = e.target.closest?.('[data-desc-enfant]'); if (de1 && V.desc) { const c = V.desc.bas(V.desc.tete)[+de1.dataset.descEnfant]; if (c) choisirIci(c.id, { place: c, suivre: true }); return; }
    const v = e.target.closest?.('[data-vers-eventail]'); if (v) basculer(v.dataset.versEventail);
  });
  function enMots() { // la même chose, à lire sans voir l'éventail
    if (!V.haut) { const D = V.desc, l = []; let rang = D ? [D.racine] : []; for (let g = 1; g <= 3 && rang.length; g++) { rang = rang.flatMap((n) => D.bas(n)); if (rang.length && rang.length < 60) l.push(`<li>${['', 'Enfants', 'Petits-enfants', 'Arrière-petits-enfants'][g]} : ${rang.map((n) => html(nomComplet(n.id))).join(', ')}</li>`); }
      $('#an-texte').innerHTML = `<p>${dit('Vos descendants', html(`Les descendants ${de(nomComplet(etat.moi))}`))} : ${((n) => `${nombre(n.places)}${dontPersonnes(n)}${dontPersonnes(n) ? ',' : ''}`)(placesDans('d', etat.moi))} sur ${pluriel(D ? D.profondeur(etat.moi) : 0, 'génération')}.</p><ul>${l.join('')}</ul>`; return; }
    const l = []; let rang = [V.ev.racine]; for (let g = 1; g <= 4 && rang.length; g++) { rang = rang.flatMap((n) => V.ev.haut(n).filter(Boolean)); if (rang.length) l.push(`<li>${maj(['', 'parents', 'grands-parents', 'arrière-grands-parents', '4e génération'][g])} : ${rang.map((n) => html(nomComplet(n.id))).join(', ')}</li>`); }
    $('#an-texte').innerHTML = `<p>${dit('Vos ancêtres', html(`Les ancêtres ${de(nomComplet(etat.moi))}`))} : ${nombre(compte.places)}${dontPersonnes(compte)}${dontPersonnes(compte) ? ',' : ''} sur ${compte.generations} générations. La recherche en haut du site mène à chacune ; avec les flèches, on passe d’un enfant à son père, à sa mère ou à son voisin.</p><ul>${l.join('')}</ul>`;
  }
  function majBarre() {
    const p = Math.round(100 * V.t.k / V.k0), z = $('#a-pour'), s = `${nombre(p)} %`; if (z.textContent !== s) z.textContent = s; const fini = enEntier() && V.base === V.ev?.racine; if ($('#a-tout').disabled !== fini) $('#a-tout').disabled = fini; section.classList.toggle('pres', V.t.k > V.k0 * 1.05);
    $('#a-moins').disabled = V.t.k <= V.k0 * 1.004; $('#a-plus').disabled = V.t.k >= maxDe() * 0.999;
  }
  /* ---------- Ce que règlent « Qui » et « Apparence » ---------- */

  const normalGens = () => (etat.vue === 'stats' && profondeurAncetres() > GENS_DE_BASE ? GENS_DE_BASE : Infinity); // ce qu'on voit sans rien régler
  // Des anneaux s'ajoutent ou se referment, comme quand on en demande assez pour voir quelqu'un.
  function animerChoix(changement) {
    const vu = ['stats', 'ancetres'].includes(etat.vue) && V.ev && !V.vol, f = vu ? figer() : null, t0 = V.t, plein = vu && V.hote === 'libre' && enEntier(); if (vu) { finirAnim(); V.molette = null; }
    changement(); if (vu) allerFigure(f, t0, plein);
  }
  // Les générations d'ancêtres sont un filtre, le même sur toutes les pages ; n = null ou celles d'origine : aucun.
  const generations = (n) => animerChoix(() => { V.gens = null; ancetresJusqua(n == null || n === normalGens() ? 0 : n); });
  const generationsBas = (n) => animerChoix(() => { V.gensBas = n; });
  function choisirLargeur(v) {
    if (v === V.largeur) return; if (etat.vue !== 'ancetres' || !V.zone) { V.largeur = v; regler(); V.version++; return; }
    const f = figer(), plein = enEntier(), t0 = V.t; finirAnim(); V.largeur = v; regler(); const but = figureDe(); V.fig.b = but; V.k0 = entier(V.base).k; const t1 = plein ? entier(V.base) : t0;
    animer(520, (p) => { p = lisse(p); poserFigure(f, but, p); if (plein) poser(d3.zoomIdentity.translate(t0.x + (t1.x - t0.x) * p, t0.y + (t1.y - t0.y) * p).scale(t0.k + (t1.k - t0.k) * p)); }, () => suivreAdresse()); ecrire();
  }
  function choisirCouleurs(v) { if (v === V.couleurs) return; V.couleurs = v; regler(); if (V.ev) changer(); }
  function changer() { V.version++; lireCouleurs(); titrer(); demander(); if (!etat.choisi && !etat.nom && etat.vue === 'ancetres') remplir(); ecrire(); }
  for (const z of [section, $('.sujet-an')]) z.addEventListener('click', (e) => { // le sous-titre, dans la bannière, a son « Tout l’éventail »
    const b = e.target.closest('button,a'); if (!b) { return; } const x = b.dataset;
    if (b.id === 'a-plus') grossir(1.8); else if (b.id === 'a-moins') grossir(1 / 1.8); else if (b.id === 'a-tout' || 'replier' in x) toutVoir();
  });

  // La légende de l'exploration, en bas à gauche, comme celles de l'arbre et de la carte.
  let ecriteLegende = '';
  function legendeAn() {
    const z = $('#legende-an'); z.hidden = etat.vue !== 'ancetres' || !V.ev || !compte || Boolean(V.vol); if (z.hidden) return;
    const dbl = doublonsActifs(), cles = dbl ? `${legendeDoublons(gensComptees())}<div class="legende">${legendeDesc()}</div>` : V.couleurs === 'epoques' ? `<div class="legende"><ul>${EPOQUES.map(([, t], i) => `<li><i class="an-teinte" style="background:${rgba(monde.sombre ? eclaircir(TEINTES_EPOQUES[i]) : TEINTES_EPOQUES[i])}"></i><span>${t.replace(/^([XVI]+)e/, '$1<sup>e</sup>')}</span></li>`).join('')}</ul></div><p class="note">D’après l’année de naissance, connue ou estimée.</p>` : `<div class="legende">${V.haut ? blocLegende(etat.niveau > 2 && !communsOuverts, null, true) : ''}${legendeDesc()}</div>`;
    const texte = `${titreLegende(legendeOuverte, dbl ? 'doublons' : V.couleurs === 'epoques' ? 'epoques' : '')}${legendeOuverte ? `<div class="dedans"><div class="lg-liste">${cles}</div></div>` : ''}`;
    z.classList.toggle('pliee', !legendeOuverte); if (texte !== ecriteLegende) z.innerHTML = ecriteLegende = texte;
  }

  /* ---------- La colonne ---------- */

  function colonne() {
    if (!V.ev || !compte) return ''; const desc = descendantsActifs() && V.desc, nd = desc ? placesDans('d', etat.moi) : null, profB = desc ? V.desc.profondeur(etat.moi) : 0;
    const mots = (n, mot, g) => `${pluriel(n.places, mot)}${dontPersonnes(n)}${dontPersonnes(n) ? ',' : ''} sur ${pluriel(g, 'génération')}`, haut = mots(compte, 'ancêtre', compte.generations), bas = nd ? mots(nd, 'descendant', profB) : '';
    return `<div class="chapeau"><h2>${html(titreIci())}</h2><p>${!V.haut ? bas : desc ? `${haut} · ${bas}` : haut}.</p></div>
      <p class="note">Approchez-vous pour lire les noms. Touchez une case pour ouvrir la fiche${V.haut ? ', deux fois pour déplier la branche' : ''}.</p>
      ${V.haut ? Maisons.desAncetres(etat.moi) : ''}`;
  }
  function motPorteurs(porte) { // « 12 ancêtres portent ce nom » : une personne compte à chacune de ses places
    const l = [V.haut && ['a', 'ancêtre'], descendantsActifs() && ['d', 'descendant']].filter(Boolean).map(([sens, mot]) => [mot, placesDans(sens, etat.moi, porte)]).filter(([, n]) => n.places);
    if (!l.length) return `Aucun ${{ a: 'ancêtre', d: 'descendant', ad: 'ancêtre ni descendant' }[V.portee]} connu ne porte ce nom.`;
    const places = d3.sum(l, ([, n]) => n.places), personnes = d3.sum(l, ([, n]) => n.personnes);
    return places === 1 ? `Un seul ${l[0][0]} porte ce nom.` : `${l.map(([mot, n]) => pluriel(n.places, mot)).join(' et ')} portent ce nom${dontPersonnes({ places, personnes })}.`;
  }
  const MAX_PLACES = 8; let toutesPlaces = false;
  function completerColonne() { // ce que la fiche dit de plus ici
    if (!V.ev) return;
    if (etat.nom) { const porte = new Set(gensDuNom(etat.nom, etat.seul).map((p) => p.id)); ($('.puces.maison', contenu) || $('.qui.nom', contenu))?.insertAdjacentHTML('afterend', `<p class="note">${motPorteurs((id) => porte.has(id))}</p>`); return; }
    const id = etat.choisi, tete = $('.qui', contenu); if (!id || !tete) return;
    if (doublonsActifs() && id !== etat.moi) { const k = foisJusqua(gensComptees()).get(id); if (k) tete.insertAdjacentHTML('afterend', `<p class="note an-fois">${motFois(k)} dans les ${pluriel(gensComptees(), 'génération')} montrées.</p>`); }
    const remonte = id !== etat.moi && P.get(id).parents.length, descend = aDescendants(id), voir = (classe) => `<button type="button"${classe} data-ses-ancetres>Voir ses ancêtres</button>`;
    const voirDesc = (classe) => `<button type="button"${classe} data-ses-descendants="${html(id)}">${P.get(id).parents.length ? id === etat.moi ? dit('Mes ancêtres et descendants', 'Ses ancêtres et descendants') : 'Ses ancêtres et descendants' : 'Afficher ses descendants'}</button>`;
    if (remonte) $('.actes [data-sens="ancetres"]', contenu)?.remove();
    if (pasIci(id)) { tete.insertAdjacentHTML('afterend', `<p class="note an-non">${html(motAbsence(id))}</p>${remonte ? voir(' class="fort an-remonte"') : descend ? voirDesc(' class="fort an-remonte"') : ''}`); const b = $('[data-situer]', contenu); if (b) { b.disabled = true; b.title = motAbsence(id); } return; }
    if (V.places.length && !V.places.some(aPortee)) { const g = d3.min(V.places, (n) => n.g); tete.insertAdjacentHTML('afterend', `<p class="note an-non">${html(prenomDe(id))} est à la ${ordinal(g)} génération, au-delà de celles montrées.</p><button type="button" class="fort an-remonte" data-assez>Montrer assez de générations</button>`); }
    const parente = $('.actes [data-rang="parente"]', contenu) || $('.actes', contenu);
    if (descend && (id !== etat.moi || (V.portee !== 'ad' && porteePossible('ad')))) parente?.insertAdjacentHTML('afterbegin', voirDesc(''));
    if (remonte) parente?.insertAdjacentHTML('afterbegin', voir(''));
    // Une place se reconnaît à celui par qui sa ligne se sépare des autres.
    const lignes = V.places.map((n) => lignee2(n)), i0 = V.places.length > 1 ? Math.max(1, lignes[0].findIndex((x, i) => lignes.some((l) => l[i] !== x))) : 0;
    if (V.places.length > 1) { const l = toutesPlaces ? V.places : V.places.slice(0, MAX_PLACES); const total = d3.sum([V.haut && 'a', descendantsActifs() && 'd'].filter(Boolean), (sens) => placesDans(sens, etat.moi, (x) => x === id).places); tete.insertAdjacentHTML('afterend', `<div class="an-places"><h3>${nombre(total)} places dans l’éventail</h3><div class="puces">${l.map((n, i) => `<button type="button" data-place="${i}" aria-pressed="${n === V.place}">${ordinal(n.g)}${n.desc ? ' (desc.)' : ''} <small>par ${html(nomComplet(lignes[i][Math.min(i0, n.g - 1)]))}</small></button>`).join('')}${V.places.length > l.length ? `<button type="button" data-place="tout">${V.places.length - l.length} autres</button>` : ''}</div></div>`); }
    if (V.hote === 'page') return;
    $('.actes [data-rang="voir"]', contenu)?.insertAdjacentHTML('beforeend', '<button type="button" data-branche hidden></button>'); gestesBranche();
  }
  // Déplier la branche de la personne ouverte ou, quand elle est déjà au milieu, revenir à l'éventail entier.
  function gestesBranche() {
    const b = $('[data-branche]', contenu), n = V.place; if (!b) return; const milieu = n && n === V.base, mot = !n ? '' : milieu ? (n === V.ev.racine ? '' : 'Revenir à l’éventail entier') : !n.desc && V.ev.haut(n).some(Boolean) ? 'Déplier sa branche' : '';
    b.hidden = !mot; b.textContent = mot; b.dataset.branche = milieu ? 'replier' : 'deplier';
  }
  contenu.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!['ancetres', 'stats'].includes(etat.vue) || !b) return; const x = b.dataset;
    if ('assez' in x) { if (petit()) volet(false); const n = d3.least(V.places, (q) => q.g); assez(n); remplir(); quandPret(() => { versPlaces([n]); setTimeout(() => decouvrir(n), 800); }); }
    else if (x.branche) { if (petit()) volet(false); if (x.branche === 'replier') toutVoir(); else deplier(V.place); }
    else if (x.sesDescendants) {
      const cible = x.sesDescendants; if (petit()) volet(false);
      const k = porteePossible('ad', cible) ? 'ad' : 'd'; if (cible === etat.moi) choisirPortee(k); else { V.gensBas = null; regarderDepuis(cible, true, k); }
    }
    else if (x.place === 'tout') { toutesPlaces = true; remplir(); } else if (x.place) { V.place = V.places[+x.place]; if (petit()) volet(false); if (!aPortee(V.place) && (V.base === V.ev.racine)) { if (V.place.desc) montrerPlusDesc(); else changerGens(gensPour(V.place.g, fondDe())); } remplir(); PageAncetres.marquer(); approcher(V.place); ecrire(); }
  });

  /* ---------- Arriver, partir ---------- */

  function entrer() { // la page est visible : sa taille, ses places, l'endroit à regarder
    V.hote = 'libre'; V.page = false; c = contexte; V.t0 = null; lireCouleurs(); majEtatDesc(); const neuf = preparer(), d = V.demande; V.demande = null; if (V.anim) finirAnim(); poserFigure(figureDe()); const deja = V.zone && !neuf; if (neuf) V.cleChoix = ''; titrer();
    if (d) { V.anim = V.molette = V.f = null; V.base = V.ev.placeDe(d.racine) || V.ev.racine; } if (V.teintes !== V.base) { V.teintes = V.base; V.version++; }
    if (!mesurer()) return; suivreChoix(); lireDemandee(d);
    if (d?.oeil) { const { z, x, y } = d.oeil, k = V.k0 * z, [mx, my] = milieu(); poser(borner2(d3.zoomIdentity.translate(mx - x * k, my - y * k).scale(k))); }
    else if (d || !deja || V.places.length) { const l = V.places.length && (etat.nom || !V.place || V.venu !== V.place) ? (etat.nom || !V.place ? V.places : [V.place]) : null; if (d || !deja) poser(entier(V.base)); if (l) versPlaces(l, 0); } V.venu = V.place;
    if (etat.choisi && pasIci(etat.choisi)) direAbsence(etat.choisi);
    dessiner(performance.now()); majBarre();
  }
  function lireDemandee(d) {
    if (d?.place == null) return;
    const n = d.place.startsWith('d') ? V.desc?.placeDe(d.place) : V.ev.placeDe(d.place);
    if (n && n.id === etat.choisi) { V.place = n; if (!V.places.includes(n)) V.places.push(n); }
  } // la place écrite dans l'adresse
  const PAGE = () => $('#stats'), hoteDe = (vue) => (etat.moi ? { stats: 'page', ancetres: 'libre' }[vue] : undefined);
  function passage(de1, vers) {
    const h = hoteDe(vers), h0 = hoteDe(de1);
    if (V.vol) { // on rebrousse chemin en plein passage
      if (V.vol.mue && h) { V.vol.sens = h === 'libre' ? 1 : -1; section.hidden = PAGE().hidden = false; return; }
      if (!V.vol.mue && (vers === 'arbre' || h === V.vol.hote)) { V.vol.sens = h ? 1 : -1; monde.instantane = !h; elementDe(V.vol.hote).hidden = false; return; }
      finirVol();
    }
    bulle2.hidden = true; const anime = !document.hidden && !lecture && de1 !== vers;
    if (h === 'libre') {
      if (h0 === 'libre' && V.zone && !V.demande) { const neuf = preparer(); mesurer(); if (neuf) { V.cleChoix = ''; suivreChoix(); poser(entier(V.base)); } titrer(); demander(); return; }
      if (h0 === 'page' && anime && V.zone && !V.demande) { muer(1); return; }
      const A = anime && de1 === 'arbre' && monde.d && !monde.attente && monde.l ? Envol.fiches() : null; section.hidden = false; V.zone = null; entrer(); if (A && V.zone) voler(1, A, cellules(), 'libre'); demander(); return;
    }
    if (h === 'page') { // app.js vient d'écrire la page ; elle nous rappelle (poserPage) quand elle est en place
      V.arrivee = !anime ? null : h0 === 'libre' && V.zone ? { mue: true } : de1 === 'arbre' && monde.d && !monde.attente && monde.l ? { A: Envol.fiches() } : null; if (h0 === 'libre') { finirAnim(); V.molette = null; $('#legende-an').hidden = true; dire(''); if (!V.arrivee) section.hidden = true; } return;
    }
    if (!h0) return; finirAnim(); V.molette = null; dire(''); $('#legende-an').hidden = true;
    const el = elementDe(h0), quitter = () => { if (h0 === 'page') PageAncetres.partir(); el.hidden = hoteDe(etat.vue) !== h0; };
    if (vers === 'carte' && !document.hidden) { el.hidden = false; setTimeout(() => { if (hoteDe(etat.vue) !== h0 && !V.vol) quitter(); }, 1600); return; } // la carte paraît par-dessus
    if (vers !== 'arbre' || !anime || !V.zone || monde.attente) { quitter(); return; }
    el.hidden = false; const B = cellules(); monde.instantane = true; requestAnimationFrame(() => { if (etat.vue !== 'arbre' || V.vol) { if (hoteDe(etat.vue) !== h0) quitter(); monde.instantane = false; return; } marges(); monde.mesurer(); voler(-1, Envol.fiches(), B, h0); });
  }
  function poserPage() { // la page des ancêtres est écrite et mesurée : on y arrive en volant, en changeant de vue, ou simplement
    const a = V.arrivee; V.arrivee = null; if (!a) return; if (a.mue) muer(-1); else voler(1, a.A, cellules(), 'page');
  }
  const elementDe = (hote) => (hote === 'page' ? PAGE() : section);
  function cellules() { // la plus grande case de chacun : c'est de là qu'on s'envole
    if (V.hote === 'page') { PageAncetres.mesurer(); recenser(); for (const n of V.liste) habiller(n); for (const n of V.listeDesc) habiller(n); } const ox = V.hote === 'page' ? V.ox : 0, oy = V.hote === 'page' ? V.oy : 0, L = $('main').clientWidth, H = $('main').clientHeight;
    const m = new Map();
    for (const n of V.liste) { if (pagine === 1 && n.g <= Q.o) continue; const s = Math.min(n.re - n.ri, (n.v - n.u) * n.re), q = m.get(n.id); if (!q || s > q.s) m.set(n.id, { n, s }); }
    for (const n of V.listeDesc) { const s = Math.min(n.re - n.ri, (n.v - n.u) * n.re), q = m.get(n.id); if (!q || s > q.s) m.set(n.id, { n, s }); }
    const l = [...m].map(([id, { n, s }]) => ({ id, n, s })).sort((a, b) => b.s - a.s).slice(0, 2500), r = new Map();
    for (const { id, n, s } of l) { const q = n.desc && Qd ? Qd : Q, g = { n, u: Math.max(n.u, q.a0), v: Math.min(n.v, q.a1), ri: Math.max(n.ri, q.r0), re: Math.min(n.re, q.r1) }; let [x, y] = !n.desc && n.g <= Q.o ? [V.t.x, V.t.y] : centreDe(g); x += ox; y += oy; if (x < 0 || y < 0 || x > (V.hote === 'page' ? L : V.l) || y > (V.hote === 'page' ? H : V.h)) continue; const c2 = Math.min(40, s); r.set(id, { x, y, r: Math.max(0.8, c2 * 0.42), c: n.pale ? n.style.pale : n.style.fond, connu: true, vu: true, w: c2 * 0.84, h: c2 * 0.84, a: n.pale ? 0.3 : 1, rr: c2 * 0.42, carte: css.fond }); } return r;
  }
  const toileV = $('#envol'), cV = toileV.getContext('2d'), HABITS = ['.outils-an', '#an-barre'];
  const habits = (hote) => (hote === 'page' ? $$('#stats .page > :not(.haut2), #stats .haut2 > :not(.zone-eventail), #stats .zone-eventail > :not(.cadre-eventail)') : HABITS.map((s) => $(s, section))), dessinDe = (hote) => (hote === 'page' ? $('.cadre-eventail') : toile);
  function voler(sens, A, B, hote) {
    const v = V.vol = { sens, hote, p: sens > 0 ? 0 : 1, parts: [], seuls: [] }, vole = !CALME.matches, el = elementDe(hote), page = hote === 'page', L = page ? $('main').clientWidth : V.l, H = page ? $('main').clientHeight : V.h, dpr = Math.min(2, V.dpr); el.hidden = false; el.classList.add('vole');
    if (vole) { Object.assign(v, Envol.preparer(A, B, L, H)); toileV.classList.toggle('dessus', page); Envol.ouvrir(toileV, L, H, dpr); }
    const montrer2 = (p) => { el.style.opacity = vole ? sCourbe(doux((p - 0.06) / 0.4)) : p; const d = dessinDe(hote); if (d) d.style.opacity = vole ? sCourbe(doux((p - 0.72) / 0.26)) : 1; $('#toile').style.opacity = vole ? 1 - doux(p / 0.16) : 1; for (const s of habits(hote)) s.style.opacity = vole ? sCourbe(doux((p - 0.5) / 0.5)) : ''; if (vole) { Envol.peindre(cV, v, p, L, H, dpr); toileV.style.opacity = 1 - doux((p - 0.9) / 0.1); } };
    montrer2(v.p); Envol.lancer(v, () => V.vol === v, montrer2, finirVol);
  }
  function finirVol() {
    const v = V.vol; if (!v) return; if (v.mue) { finirMue(v); return; } V.vol = null; const el = elementDe(v.hote); cancelAnimationFrame(v.image); monde.instantane = false; Envol.fermer(toileV); toileV.classList.remove('dessus'); toileV.style.opacity = ''; el.classList.remove('vole');
    if (V.apres) { const f = V.apres; V.apres = null; if (etat.vue === 'stats') f(); }
    el.style.opacity = $('#toile').style.opacity = ''; for (const s of [dessinDe(v.hote), ...habits(v.hote)]) if (s) s.style.opacity = ''; const la = hoteDe(etat.vue) === v.hote; el.hidden = !la; if (la) { demander(); suivreAdresse(); } else if (v.hote === 'page') PageAncetres.partir();
  }

  /* ---------- De la page à l'exploration ---------- */

  // Le même éventail d'un bout à l'autre : ses anneaux et ses noms quittent leur place exacte sur la page pour la leur dans l'exploration, les générations suivantes poussent au bord,
  // les chiffres s'effacent et la colonne entre. Au retour, tout se rejoue à l'envers ; un clic en chemin fait demi-tour.
  const MUE = 820;
  function basculer(vers) {
    if (vers === 'page') { // de loin ou depuis une branche dépliée, on revient d'abord à l'éventail entier
      if (etat.vue !== 'ancetres') return; if (V.vol?.mue || CALME.matches || V.demande) { montrerStats(); return; } finirAnim();
      if (V.base !== V.ev.racine) plonger(V.ev.racine, null, 460); else if (V.t.k > V.k0 * 2.5) versTout(420); else { montrerStats(); return; } if (V.anim) { const f = V.anim.fin; V.anim.fin = () => { f?.(); if (etat.vue === 'ancetres') montrerStats(); }; } else montrerStats(); return;
    }
    if (etat.vue !== 'stats') return; montrer('ancetres'); remplir(); ecrire();
  }
  function muer(sens) {
    const t2 = sens < 0 ? V.depart : null, v = { mue: true, sens, p: sens > 0 ? 0 : 1, ms: MUE, cote: PageAncetres.ouvert() }, main = $('main'), cote = $('#cote'), page = PAGE(); section.hidden = page.hidden = false; const vole = v.vole = !CALME.matches && !document.hidden;
    V.hote = 'page'; preparer(); suivreChoix(); PageAncetres.mesurer(); v.t0 = d3.zoomIdentity.translate(V.t.x + V.ox, V.t.y + V.oy).scale(V.t.k); v.a = figureDe('page'); const cadre = $('.cadre-eventail'), R = cadre.getBoundingClientRect(), M = main.getBoundingClientRect(); v.cadre = $('.zone-eventail').classList.contains('zoome') ? [R.left - M.left, R.top - M.top, R.width, R.height] : null;
    V.hote = 'libre'; V.page = false; c = contexte; V.base = V.teintes = V.ev.racine; V.f = V.survol = null; v.b = figureDe('libre'); poserFigure(v.b); titrer(); mesurer(); v.t1 = entier(V.base); if (sens < 0 && t2 && Math.abs(Math.log(t2.k / v.t1.k)) < 1) v.depart = t2; V.vol = v;
    v.L = main.clientWidth; v.H = main.clientHeight; const but = $('.outils-an .deux-vues', section).getBoundingClientRect(), la = $('.zone-eventail .deux-vues')?.getBoundingClientRect(); v.glisse = la && [la.left - but.left, la.top - but.top];
    section.classList.add('vole', 'mue'); page.classList.add('mue'); v.montrer = vole ? montrerMue : (p) => { section.style.opacity = p; }; if (vole) { V.l = v.L; V.h = v.H; toile.style.width = `${v.L}px`; toile.style.height = `${v.H}px`; toile.width = Math.round(v.L * V.dpr); toile.height = Math.round(v.H * V.dpr); section.classList.add('large'); } else { poser(v.t1); poserFigure(v.b); V.vol = null; dessiner(performance.now()); V.vol = v; }
    if (sens > 0) { $('.outils-an .deux-vues [aria-pressed="false"]', section)?.focus({ preventScroll: true }); } v.montrer(v.p); Envol.lancer(v, () => V.vol === v, v.montrer, () => finirMue(v));
  }
  function montrerMue(p) {
    const v = V.vol, e = lisse(p), t1 = v.depart && v.sens < 0 ? v.depart : v.t1, k = v.t0.k * (t1.k / v.t0.k) ** e, s = Math.abs(t1.k / v.t0.k - 1) > 0.02 ? (k - v.t0.k) / (t1.k - v.t0.k) : e; // autour du point qui ne bouge pas : ni balancement, ni détour
    poserFigure(v.a, v.b, e); V.t = d3.zoomIdentity.translate(v.t0.x + (t1.x - v.t0.x) * s, v.t0.y + (t1.y - v.t0.y) * s).scale(k); V.cadre = v.cadre && [v.cadre[0] * (1 - e), v.cadre[1] * (1 - e), v.cadre[2] + (v.L - v.cadre[2]) * e, v.cadre[3] + (v.H - v.cadre[3]) * e];
    monde.geste = performance.now(); dessiner(performance.now(), true); const cadre = $('.cadre-eventail'), q = sCourbe(doux(p / 0.5)), z = sCourbe(doux((p - 0.45) / 0.55)); toile.style.opacity = doux(p / 0.05); if (cadre) cadre.style.visibility = p < 0.06 ? '' : 'hidden'; // la toile couvre d'abord la page, trait pour trait
    for (const x of habits('page')) { x.style.opacity = 1 - q; x.style.translate = `0 ${(x.closest('.zone-eventail') || x.matches('.entete') ? -18 : 60) * q}px`; }
    for (const h of HABITS) $(h, section).style.opacity = z; const b = $('.outils-an .deux-vues', section), o = $('.outils-an', section); if (v.glisse) { o.style.opacity = 1; b.style.translate = `${v.glisse[0] * (1 - e)}px ${v.glisse[1] * (1 - e)}px`; for (const x of o.children) if (x !== b) x.style.opacity = z; $('.zone-eventail .deux-vues')?.style.setProperty('opacity', 0); }
    if (!v.cote) $('#cote').style.translate = petit() ? `0 ${100 * (1 - z)}%` : `${100 * (1 - sCourbe(doux((p - 0.2) / 0.8)))}% 0`;
  }
  function finirMue(v) {
    cancelAnimationFrame(v.image); V.vol = null; V.cadre = null; const libre = etat.vue === 'ancetres', page = PAGE(); section.classList.remove('vole', 'mue', 'large'); page.classList.remove('mue'); section.style.opacity = toile.style.opacity = toile.style.width = toile.style.height = ''; $('#cote').style.translate = '';
    const b = $('.outils-an .deux-vues', section); b.style.translate = ''; for (const x of [...HABITS.map((s) => $(s, section)), ...$('.outils-an', section).children]) x.style.opacity = ''; const cadre = $('.cadre-eventail'); if (cadre) cadre.style.visibility = ''; for (const x of habits('page')) x.style.opacity = x.style.translate = '';
    page.hidden = etat.vue !== 'stats'; section.hidden = !libre;
    if (libre) { V.hote = 'libre'; PageAncetres.partir(); poserFigure(v.b); mesurer(); poser(entier(V.base)); dessiner(performance.now()); majBarre(); if (V.places.length) versPlaces(etat.nom ? V.places : [V.place]); suivreAdresse(); }
    else if (etat.vue === 'stats') { V.hote = 'page'; V.zone = null; poserFigure(figureDe('page')); V.page = V.fig.b.n > GENS_DE_BASE || V.portee !== 'a';
      PageAncetres.majCadre(); PageAncetres.placer(); majEtatDesc(); if (v.sens < 0) $('.zone-eventail .deux-vues [aria-pressed="false"]')?.focus({ preventScroll: true }); if (etat.choisi && V.place && !aPortee(V.place)) versPlaces([V.place]); suivreAdresse(); }
    else { V.zone = null; PageAncetres.partir(); }
  }

  // Tout changement de l'arbre passe par là : filtre, couleurs, nom survolé. L'éventail suit.
  { const f = monde.demander.bind(monde); monde.demander = () => { f(); if (V.ev && !V.suit) { V.suit = true; queueMicrotask(() => { V.suit = false; V.version++; lireCouleurs(); if (etat.vue === 'ancetres' && !V.vol && !V.anim) { if (V.fig && (V.fig.b.n !== gensIci() || (V.fig.b.nBas || 0) !== gensDescIci())) { poserFigure(figureDe()); if (V.zone) { V.k0 = entier(V.base).k; poser(entier(V.base)); } } suivreChoix(); titrer(); } demander(); }); } }; }
  new ResizeObserver(() => { if (etat.vue !== 'ancetres' || !V.zone || V.vol) return; finirAnim(); const plein = enEntier(), z = V.t.k / V.k0, [mx, my] = milieu(), x = (mx - V.t.x) / V.t.k, y = (my - V.t.y) / V.t.k; if (!mesurer()) return; if (plein) poser(entier(V.base)); else { const k = z * V.k0, [ax, ay] = milieu(); poser(borner2(d3.zoomIdentity.translate(ax - x * k, ay - y * k).scale(k))); } dessiner(performance.now()); }).observe(toile);
  document.fonts?.ready.then(() => { larges.clear(); textes.clear(); PLANCHE.mots.clear(); demander(); });
  document.addEventListener('genealogie:affichage', () => { textes.clear(); V.version++; demander(); });
  document.addEventListener('genealogie:donnees', () => { blasons.clear(); textes.clear(); V.version++; if (etat.vue === 'ancetres') { preparer(); V.cleChoix = ''; suivreChoix(); titrer(); demander(); } });

  /* ---------- L'adresse ---------- */

  const oeil = () => { if (V.hote === 'page' || !V.zone || V.vol || enEntier()) return null; const [mx, my] = milieu(); return { z: V.t.k / V.k0, x: (mx - V.t.x) / V.t.k, y: (my - V.t.y) / V.t.k }; };
  PARAMETRES_VUE.push({
    pas: ['racine', 'explorer'],
    ecrire(q, { copie }) {
      if (!hoteDe(etat.vue) || !V.ev || V.moi !== etat.moi) return; const explore = etat.vue === 'ancetres'; ecrireAncetres(q, { ...V, explore, blasons: false, armes: false }, { copie, lu: { ...ORIGINE, ...reglesLues() } });
      if (explore && V.base !== V.ev.racine) q.set('racine', V.ev.chemin(V.base)); if (Ancetres.ici() && etat.choisi && V.place && V.place !== V.places[0]) q.set('place', V.place.desc ? V.desc.chemin(V.place) : V.ev.chemin(V.place)); const o = !explore || V.f ? null : oeil(); if (o) q.set('ev', ecrireOeil(o));
    },
    lire(q, ctx) {
      if (!hoteDe(ctx.vue)) return; const { gens, gensBas, largeur, couleurs } = lireAncetres(q, ctx.exact ? ORIGINE : { ...ORIGINE, ...reglesLues() }); Object.assign(V, { gens, gensBas, largeur, couleurs }); V.version++;
      const brutPlace = q.get('place');
      V.demande = { racine: cheminValable(q.get('racine')), place: q.has('place') ? (cheminDescValable(brutPlace) || cheminValable(brutPlace)) : null, oeil: lireOeil(q.get('ev')) };
    },
  });

  ajouterActions('personne', ({ id, sur, place }) => [
    { groupe: 'ouvrir', texte: 'Déplier sa branche', icone: 'tout', si: sur === 'eventail' && place && !place.desc && place !== V.base && V.ev.haut(place).some(Boolean), faire: () => deplier(place) },
    { groupe: 'ouvrir', texte: 'Voir dans les éventails', icone: 'cadre', si: !hoteDe(etat.vue) && voirDans('ancetres', id), faire: () => allerVoir('ancetres', id) },
  ]);
  ajouterActions('eventail', () => [
    { groupe: 'montrer', texte: 'Tout voir', icone: 'cadre', faire: toutVoir }, { groupe: 'montrer', texte: 'Retirer les filtres', icone: 'retirer', si: pucesVues().length + VUE.sans.length, faire: retirerPuces },
    { groupe: 'ouvrir', texte: 'Revenir à l’ensemble', icone: 'chiffres', faire: () => basculer('page') }, COPIER_VUE,
  ]);

  return {
    V, REGLAGES: { figureDe, poserFigure, preparer, suivreChoix, demander, dessiner, animer, finirAnim, recenser, habiller, majEtatDesc, titrer, lireDemandee, versPlaces, viser, tropFine, medaillons, bulleIci, cibleDe, gestes, ajouterVide, dire, sur: (ctx) => { c = ctx; } }, passage, poserPage, basculer, changerGens, generations, generationsBas, normalGens, choisirLargeur, choisirCouleurs, legende: legendeAn, gensBas: () => gensDescIci(), suivrePortee, gensIci, descVisible, descendantsActifs, dansDescendance, legendeDesc, ici: () => etat.vue === 'ancetres' || (etat.vue === 'stats' && PageAncetres.ouvert()), role: (id, g) => maj(nomPlace(id, g, rangsAscendance(etat.moi).get(id) || [g])), choisir: choisirIci, taire, situer, signaler, decouvrir, nommer: nommerIci, colonne, completer: completerColonne, fiches: cellules, toutVoir, deplier, demander, dessiner, sous, geometrie, centreDe,
    voirReperes() {
      const haut = !V.haut ? [] : [...directs.keys()].filter((id) => monde.repere?.has(id) && id !== etat.moi && !masque(id));
      const bas = descendantsActifs() && V.desc ? [...V.desc.savoirs.keys()].filter((id) => monde.repere?.has(id) && id !== etat.moi && !masque(id)) : [];
      const tous = [...new Set([...haut, ...bas])];
      dire(tous.length ? '' : `Aucun ${{ a: 'ancêtre', d: 'descendant', ad: 'ancêtre ni descendant' }[V.portee]} parmi les personnes repérées.`);
      if (tous.length) versPlaces(tous.length > 60 ? [V.ev.racine] : [...haut.flatMap((id) => V.ev.placesDe(id, 20)), ...bas.flatMap((id) => V.desc.placesDe(id, 20))]);
    },
    titre: titreIci,
    adresse: (chemin) => adresseAncetres(chemin, etat.moi, Ancetres.ici() ? etat : {}),
    cible(x, y) { const r = (V.page ? $('.eventail') : toile).getBoundingClientRect(), n = V.ev && sous(x - r.left, y - r.top)?.n; return n ? { sorte: 'personne', id: n.id, sur: 'eventail', place: n } : { sorte: 'eventail', sur: 'eventail' }; },
  };
})();
