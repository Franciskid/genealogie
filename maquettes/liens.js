// Des liens qui refont la vue : le reste de ce qui est à l'écran (réglages, cadrage, pages ouvertes), l'adresse qui suit sans bruit, et « Copier le lien de cette vue ».
// app.js écrit le chemin et les filtres ; chaque autre chose est un paramètre de PARAMETRES_VUE (voir app.js).
//
// Deux adresses : celle de la barre suit ce qu'on voit et ne note que ce qui diffère des réglages du lecteur ; le lien copié porte « exact=1 » et tout ce qui
// diffère des réglages d'origine : chez un autre, ce qui n'y est pas vaut le réglage d'origine, pas le sien. Rien de ce qui vient d'un lien n'est enregistré.

const MAXI_ADRESSE = 6000; // au-delà, un serveur ou un relais peut refuser l'adresse
const D_ORIGINE = { noms: 'complet', epouse: false, particule: true, dates: true, pays: true, generations: true, titres: true, personnalites: false, blasons: false, maisons: false, doublons: false, ecart: 'normal', points: 'groupes', familles: true, regions: false };
const NOMS_PARAMETRES = { noms: 'noms', epouse: 'epouse', particule: 'particule', dates: 'annees', pays: 'grands', generations: 'generations', titres: 'titres', personnalites: 'personnalites', blasons: 'blasons', maisons: 'maisons', doublons: 'doublons', ecart: 'ecart', points: 'points', familles: 'familles', regions: 'regions' };
const borner = (v, a, b) => Math.max(a, Math.min(b, v));
const nombreLu = (q, cle) => (q.get(cle) == null || q.get(cle).trim() === '' ? NaN : Number(q.get(cle)));
const texteLu = (q, cle) => (q.get(cle) || '').slice(0, 100);
const ouiNon = (v) => (v === '1' ? true : v === '0' ? false : null);

/* Une personne en cinq signes, pour les longues listes : stable quand les données changent. Deux personnes pour un même code : on prend les deux. */
const SIGNES_LIEN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function codeDe(id) {
  let h = 2166136261; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h >>>= 2; let s = ''; for (let i = 0; i < 5; i++, h >>>= 6) s += SIGNES_LIEN[h & 63]; return s;
}
const encoderGens = (ids) => [...ids].map(codeDe).join('');
let parCode = null;
function decoderGens(texte) {
  if (parCode?.de !== P) { parCode = new Map(); for (const id of P.keys()) { const c = codeDe(id); parCode.set(c, [...(parCode.get(c) || []), id]); } parCode.de = P; }
  const r = []; for (let i = 0; i + 5 <= texte.length && i < 60000; i += 5) r.push(...(parCode.get(texte.slice(i, i + 5)) || []));
  return r;
}

/* Une même page : ce qui distingue deux pas du bouton Précédent. Le reste se corrige sur place. */
const PAS_PRECEDENT = ['voir', 'sans', 'depuis', 'nom', 'seul', 'avant', 'rep', 'cible', 'jusque'];
function memePage(a, b) {
  const lu = (u) => { const i = u.indexOf('?'), q = new URLSearchParams(i < 0 ? '' : u.slice(i)); return `${i < 0 ? u : u.slice(0, i)}?${[...PAS_PRECEDENT, ...PARAMETRES_VUE.flatMap((p) => p.pas || [])].map((c) => q.getAll(c).join('+')).join('&')}`; };
  return lu(a) === lu(b);
}

/* ---------- Les réglages d'affichage ---------- */

const reglagesLecteur = () => relire('genealogie-affichage') || {};
const niveauBorne = (n) => (Number.isInteger(n) && n >= 1 && n <= COUPES.length ? n : null);
const niveauLecteur = () => { let n = null; try { n = +localStorage.getItem('genealogie-niveau'); } catch {} return niveauBorne(n) || 2; };
const reglageValable = (k, v) => (k === 'noms' ? (['complet', 'nom', 'prenom'].includes(v) ? v : null) : k === 'ecart' ? (Object.hasOwn(ECARTS, v) ? v : null) : k === 'points' ? (['groupes', 'lieu'].includes(v) ? v : null) : ouiNon(v));
const enTexte = (v) => (v === true ? '1' : v === false ? '0' : String(v));
let palierLecteur = null; // le palier d'origine de cet appareil, avant qu'un lien n'en impose un autre

PARAMETRES_VUE.push({ // « Sur les fiches », « Remonter jusqu'à », l'écart et les générations des couleurs
  ecrire(q, c) {
    const lu = reglagesLecteur(), O = monde.opt;
    for (const [k, d] of Object.entries(D_ORIGINE)) { const v = O[k] ?? d; if (v !== d || (!c.copie && v !== (lu[k] ?? d))) q.set(NOMS_PARAMETRES[k], enTexte(v)); }
    const j = O.jusque ?? 'auto'; if (j !== 'auto' || (!c.copie && lu.jusque != null)) q.set('jusque', j);
    if (etat.niveau !== 2 || (!c.copie && etat.niveau !== niveauLecteur())) q.set('c', etat.niveau);
    palierLecteur ??= JUSQUE;
    if ((c.copie && ['arbre', 'carte', 'ancetres'].includes(etat.vue)) || (!c.copie && JUSQUE !== palierLecteur)) q.set('palier', JUSQUE); // le réglage automatique dépend de qui regarde
  },
  lire(q, c) {
    const lu = c.exact ? {} : reglagesLecteur(), O = monde.opt, avant = JSON.stringify([O.jusque, O.ecart, etat.niveau, JUSQUE, ...Object.keys(D_ORIGINE).map((k) => O[k])]);
    for (const [k, d] of Object.entries(D_ORIGINE)) O[k] = reglageValable(k, q.get(NOMS_PARAMETRES[k])) ?? reglageValable(k, enTexte(lu[k] ?? d)) ?? d;
    const j = q.get('jusque'), pref = PALIERS.includes(lu.jusque) ? lu.jusque : null, voulu = j === 'auto' ? null : j != null && PALIERS.includes(Number(j)) && j !== '' ? Number(j) : pref;
    if (voulu == null) delete O.jusque; else O.jusque = voulu;
    etat.voulu = niveauBorne(nombreLu(q, 'c')) || (c.exact ? 2 : niveauLecteur()); etat.niveau = monde.niveau = Math.max(1, Math.min(etat.voulu, niveauMax()));
    palierLecteur ??= JUSQUE; const p = nombreLu(q, 'palier'); JUSQUE = PALIERS.includes(p) ? p : palierLecteur;
    AVEC_PARTICULE = O.particule;
    return avant !== JSON.stringify([O.jusque, O.ecart, etat.niveau, JUSQUE, ...Object.keys(D_ORIGINE).map((k) => O[k])]);
  },
});

PARAMETRES_VUE.push({ // la légende pliée, les teintes des descendants de deux, et les couleurs choisies à la main
  ecrire(q, c) {
    const repli = !(petit() || TACTILE.matches), pref = relire(CLE_LEGENDE) ?? repli;
    if (legendeOuverte !== repli || (!c.copie && legendeOuverte !== pref)) q.set('pli', legendeOuverte ? '0' : '1');
    if (communsOuverts) q.set('communs', '1');
    const perso = Object.entries(COULEURS_PERSO).map(([k, v]) => `${k}.${String(v).slice(1)}`).sort().join('*'), lu = Object.entries(relire('genealogie-couleurs') || {}).map(([k, v]) => `${k}.${String(v).slice(1)}`).sort().join('*');
    if (c.copie ? perso : perso !== lu) q.set('teintes', perso || '0');
  },
  lire(q, c) {
    const repli = !(petit() || TACTILE.matches), pli = ouiNon(q.get('pli')); // « legende=0 » : un ancien lien qui cachait la légende, elle arrive pliée
    legendeOuverte = pli != null ? !pli : q.get('legende') === '0' ? false : c.exact ? repli : relire(CLE_LEGENDE) ?? repli;
    communsOuverts = q.has('communs');
    const t = q.get('teintes'), perso = t == null ? (c.exact ? {} : relire('genealogie-couleurs') || {}) : Object.fromEntries(t.split('*').map((x) => x.split('.')).filter(([k, v]) => /^[pm]{0,12}$/.test(k) && /^[0-9a-f]{6}$/i.test(v || '')).map(([k, v]) => [k, `#${v}`]));
    for (const k in COULEURS_PERSO) delete COULEURS_PERSO[k]; Object.assign(COULEURS_PERSO, perso); oublierNuances();
  },
});

PARAMETRES_VUE.push({ // ceux qu'on a fait venir malgré « Remonter jusqu'à », les plus jeunes d'abord : ce sont les derniers qu'on retire si l'adresse déborde
  ecrire(q) {
    const an = etat.plus.size && ['arbre', 'carte'].includes(etat.vue) && limiteDe(etat.type); if (!an) return;
    const ids = [...etat.plus].filter((x) => P.has(x) && yDe(P.get(x)) < an).sort((a, b) => yDe(P.get(b)) - yDe(P.get(a)) || (a < b ? -1 : 1));
    if (ids.length) q.set('plus', encoderGens(ids));
  },
  lire(q) {
    const ids = decoderGens(q.get('plus') || ''), pareil = ids.length === etat.plus.size && ids.every((x) => etat.plus.has(x));
    if (!pareil) etat.plus = new Set(ids); return !pareil;
  },
});

PARAMETRES_VUE.push({ // ce qu'on repère, et le rangement des personnalités
  pas: ['rep'],
  ecrire(q) {
    if (choixFiltres.size) q.set('rep', [...choixFiltres].join(','));
    if (texteFiltre.trim()) q.set('texte', texteFiltre);
    if (domaineVip) q.set('dom', domaineVip); if (triVip !== 'renom') q.set('rang', triVip);
  },
  lire(q) {
    choixFiltres.clear(); if (q.get('armes') === '1') choixFiltres.add('armes'); for (const k of (q.get('rep') || '').split(',')) if (filtreDe.has(k)) choixFiltres.add(k);
    texteFiltre = texteLu(q, 'texte');
    domaineVip = Object.hasOwn(DOMAINES, q.get('dom') || '') && choixFiltres.has('celebre') ? q.get('dom') : null;
    triVip = Object.hasOwn(TRIS, q.get('rang') || '') ? q.get('rang') : 'renom';
  },
});

/* Les surlignages : leur clé suffit le plus souvent à retrouver qui ; sinon la liste des personnes suit. */
function refaireMarque(cle) {
  const i = cle.indexOf('.'), sorte = cle.slice(0, i), v = cle.slice(i + 1), noms = (l) => l.map(nomComplet).join(' et ');
  if (sorte === 'p' && P.has(v)) return { titre: nomComplet(v), ids: [v] };
  if (sorte === 'n' && parNom.has(v)) return { titre: `Famille ${nomAffiche(chefDe(v))}`, ids: gensDuNom(chefDe(v)).map((p) => p.id) };
  if (sorte === 'u') { const u = F.find((x) => x.id === v); if (!u) return null; const ps = [u.pere, u.mere].filter((x) => x && P.has(x)); return { titre: `Descendants ${de(noms(ps) || 'cette fratrie')}`, ids: [...new Set(u.enfants.flatMap((e) => [...gensDescendants(e)]).concat(ps))] }; }
  if (sorte === 'c') { const [moi, id] = v.split('.'), l = P.has(moi) && P.has(id) && moi !== id && lien(moi, id); return l ? { titre: `Chemin jusqu’à ${nomComplet(id)}`, ids: [...new Set([...l.chemin, ...(l.communs || [])])] } : null; }
  if (sorte === 'r') { const r = VIES.recits.find((x) => x.id === v); return r ? { titre: r.titre, ids: r.personnes.map((x) => x.id) } : null; }
  if (sorte === 'l') { const ids = [...ensemble(`lieu.${v}`)]; return ids.length ? { titre: v, ids } : null; }
  if (sorte === 'd') { const e = parFiche.get(v); return e ? { titre: titrePiece(e), ids: gensDeLaPiece(detailDe(e) || e) } : null; }
  const [id, fin] = v.split('.');
  if (['d', 'a', 'b'].includes(sorte) && fin === 'chiffres' && P.has(id)) return { titre: `${{ d: 'Descendants', a: 'Ancêtres', b: 'Branche' }[sorte]} ${de(nomComplet(id))}`, ids: [...(sorte === 'd' ? gensDescendants(id) : sorte === 'a' ? ancetres(id).keys() : gensDeBranche(id))] };
  return null;
}
const ecrites = new WeakMap(); // le calcul d'une marque n'est fait qu'une fois
function ecrireMarque(m) {
  let t = ecrites.get(m);
  if (!t) {
    const r = refaireMarque(m.cle), pareil = r && r.ids.length === m.ids.length && m.ids.every((x) => r.ids.includes(x)), net = (s) => String(s).replaceAll('*', ' ');
    ecrites.set(m, (t = pareil ? `${m.c}**${net(m.cle)}` : `${m.c}*${encoderGens(m.ids)}*${net(m.cle)}*${net(m.titre)}`));
  }
  return t;
}
function lireMarque(t) {
  const [c, codes = '', cle = '', titre = ''] = t.split('*'), couleur = Number(c); if (!cle || !Number.isInteger(couleur) || couleur < 0 || couleur > 99) return null;
  if (!codes) { const r = refaireMarque(cle); return r ? { cle, c: couleur, ...r } : null; }
  const ids = decoderGens(codes); return ids.length ? { cle, c: couleur, titre: titre.slice(0, 200) || 'Surlignage', ids } : null;
}
PARAMETRES_VUE.push({
  ecrire(q, c) {
    const l = MARQUES.map(ecrireMarque);
    if (!c.copie && l.join('\n') === marquesLecteur().filter((m) => m.ids.some((x) => P.has(x))).map(ecrireMarque).join('\n')) return;
    if (!l.length && !c.copie) q.set('s', '0'); else for (const t of l) q.append('s', t);
  },
  lire(q, c) {
    const l = q.getAll('s');
    MARQUES = l.length ? l.slice(0, 40).map(lireMarque).filter(Boolean) : c.exact ? [] : marquesLecteur(); rangerMarques(); marquesMontrees = new Set(MARQUES.map((m) => m.cle));
  },
});

/* ---------- Les pages ---------- */

PARAMETRES_VUE.push({ // Noms
  ecrire(q) {
    if (etat.vue !== 'noms') return;
    if (filtreNoms) q.set('cherche', filtreNoms); if (nomOuvert) q.set('ouvert', nomOuvert); if (triNoms !== 'nombre') q.set('tri', triNoms);
    if (avecHistoire) q.set('histoires', '1'); if (avecArmes) q.set('blasonnees', '1'); if (cleOuverte) q.set('cle', '1'); if (communsVus != null) q.set('deux', communsVus ? '1' : '0');
  },
  lire(q, c) {
    if (c.vue !== 'noms') return;
    filtreNoms = texteLu(q, 'cherche'); const o = q.get('ouvert'); nomOuvert = o && parNom.has(o) ? chefDe(o) : null;
    triNoms = ['nombre', 'nom', 'ancien'].includes(q.get('tri')) ? q.get('tri') : 'nombre'; avecHistoire = q.has('histoires'); avecArmes = q.has('blasonnees'); cleOuverte = q.has('cle'); communsVus = ouiNon(q.get('deux'));
  },
});

PARAMETRES_VUE.push({ // Vies : la rubrique est dans le chemin, avec le dernier récit ouvert
  ecrire(q) {
    if (etat.vue !== 'vies') return;
    if (texteVies) q.set('cherche', texteVies); if (aSoi) q.set('miens', '1'); if (triVies !== 'epoque') q.set('tri', triVies);
    if ([...ouvertsVies].some((k) => /^[mg]-/.test(k))) for (const k of ouvertsVies) q.append('ouvre', k);
  },
  lire(q, c) { if (c.vue === 'vies') { texteVies = texteLu(q, 'cherche'); aSoi = q.has('miens'); triVies = q.get('tri') === 'proche' ? 'proche' : 'epoque'; } },
  apres(q, c) {
    if (c.vue !== 'vies' || !q.has('ouvre')) return;
    ouvertsVies.clear(); for (const k of q.getAll('ouvre').slice(0, 60)) if (VIES.recits.some((r) => r.id === k) || VIES.groupes.some((g) => `m-${g.cle}` === k) || VIES.conflits.some((g) => `g-${g.cle}` === k)) ouvertsVies.add(k); montrerVies();
  },
});

PARAMETRES_VUE.push({ // Preuves
  ecrire(q) { if (etat.vue !== 'preuves') return; if (texteePreuves) q.set('cherche', texteePreuves); if (filtrePreuves !== 'tout') q.set('nature', filtrePreuves); if (avecCopie) q.set('copie', '1'); },
  lire(q, c) { if (c.vue !== 'preuves') return; texteePreuves = texteLu(q, 'cherche'); filtrePreuves = ORDRE_PREUVES.includes(q.get('nature')) ? q.get('nature') : 'tout'; avecCopie = q.has('copie'); },
});

const transformDe = (t) => { const [k, x, y] = (t || '').split('_').map(Number); return [k, x, y].every(Number.isFinite) && k > 1.01 && k <= 2e4 ? d3.zoomIdentity.translate(borner(x, -700 * k, 700 * k), borner(y, -700 * k, 700 * k)).scale(k) : null; };
PARAMETRES_VUE.push({ // Ancêtres : où l'on regarde l'éventail, et s'il est en plein écran
  ecrire(q) {
    if (etat.vue !== 'stats') return;
    const t = vueEventail?.moi === etat.moi && vueEventail.t; if (t && t.k > 1.01) q.set('ev', `${+t.k.toFixed(3)}_${+t.x.toFixed(1)}_${+t.y.toFixed(1)}`);
    if ($('.zone-eventail.plein')) q.set('plein', '1');
  },
  lire(q, c) { if (c.vue !== 'stats') return; const t = transformDe(q.get('ev')); vueEventail = t ? { moi: etat.moi, t } : null; },
  apres(q, c) {
    if (c.vue !== 'stats' || !q.has('plein')) return;
    const b = $('[data-loupe="plein"]'); if (!b || $('.zone-eventail.plein')) return; b.click(); // le plein écran repart de tout : on revient ensuite où l'on était
    const t = transformDe(q.get('ev')); if (t && t.k <= EVENTAIL.max) { EVENTAIL.e.zoom.translateExtent([[-1e4, -1e4], [1e4, 1e4]]); EVENTAIL.e.svg.call(EVENTAIL.e.zoom.transform, t); }
  },
});

PARAMETRES_VUE.push({ // Lien : une seule des deux personnes choisies tient hors du chemin ; la fiche ouverte à côté
  pas: ['fiche'],
  ecrire(q) { if (etat.vue !== 'lien') return; if (!etat.a && etat.b) q.set('b', etat.b); if (etat.ficheLien && etat.choisi) q.set('fiche', etat.choisi); },
  apres(q, c) { if (c.vue !== 'lien') return; const f = q.get('fiche'); if (P.has(f)) ficheLien(f); else if (etat.ficheLien) ficheLien(null); },
});

PARAMETRES_VUE.push({ // la carte : lieux regardés, trajets, lieux connus seulement ; l'endroit, le zoom et l'année sont écrits par carte.js
  ecrire(q) {
    const G = window.LaCarte?.G; if (etat.vue !== 'carte' || !G) return;
    if (G.lieu && !etat.choisi && !etat.nom) { if (G.lieu.lieux.length > 1) q.set('lieux', G.lieu.lieux.slice(1, 40).join('*')); if (G.lieu.gens) q.set('residents', '1'); }
    if (G.trajets !== 'vie') q.set('trajets', G.trajets);
    if (G.seulConnus || G.connusLecteur) q.set('connus', G.seulConnus ? '1' : '0');
  },
  lire(q, c) {
    const G = window.LaCarte?.G; if (!G) return;
    G.trajets = ['vie', 'ancetres', 'aucun'].includes(q.get('trajets')) ? q.get('trajets') : 'vie';
    G.seulConnus = ouiNon(q.get('connus')) == null ? !c.exact && G.connusLecteur : q.get('connus') === '1';
  },
});

/* ---------- La colonne, les fenêtres ouvertes, et où l'on en est dans la page ---------- */

const REPERES_DEF = ['data-ouvrir', 'data-recit', 'data-groupe', 'data-piece', 'data-instant', 'data-n', 'data-id', 'data-nom'], BLOCS_DEF = ['h2', 'h3', 'h4', 'p', 'li', 'tr', 'article', 'section'];
const boiteLien = () => ($('#visionneuse')?.open ? 'doc' : $('#galerie')?.open ? 'photos' : $('#chiffres')?.open ? 'chiffres' : null);
let pieceVue = null, chiffresDe = null;
// Un élément à l'écran sert de repère : la même chose se retrouve en haut sur un écran d'une autre largeur.
function ancreDe(z) {
  if (!z || z.scrollTop < 8) return '';
  const r = z.getBoundingClientRect(), css = [...REPERES_DEF.map((a) => `[${a}]`), ...BLOCS_DEF].join(',');
  for (const dy of [6, 24, 48, 80, 130, 200]) for (const fx of [0.5, 0.25, 0.1]) {
    const e = document.elementFromPoint(r.left + r.width * fx, r.top + dy)?.closest(css); if (!e || !z.contains(e) || e === z) continue;
    const attr = REPERES_DEF.find((a) => e.hasAttribute(a)), sel = attr ? `[${attr}="${CSS.escape(e.getAttribute(attr))}"]` : e.tagName.toLowerCase(), rang = [...z.querySelectorAll(sel)].indexOf(e);
    return `${Math.round(e.getBoundingClientRect().top - r.top)}*${rang}*${attr || e.tagName.toLowerCase()}*${attr ? e.getAttribute(attr) : ''}`;
  }
  return `${Math.round(z.scrollTop)}`;
}
function poserAncre(z, t) { // faux tant que le repère n'est pas encore à l'écran
  const [haut, rang, attr, ...v] = t.split('*'); if (!z || !Number.isFinite(Number(haut))) return true;
  if (attr == null) { z.scrollTop = Number(haut); return z.scrollHeight > Number(haut); }
  const sel = REPERES_DEF.includes(attr) ? `[${attr}="${CSS.escape(v.join('*'))}"]` : BLOCS_DEF.includes(attr) ? attr : null; if (!sel) return true;
  const e = z.querySelectorAll(sel)[borner(Number(rang) || 0, 0, 1e5)]; if (!e || !e.getBoundingClientRect().height) return false;
  z.scrollTop += e.getBoundingClientRect().top - z.getBoundingClientRect().top - borner(Number(haut), -2000, 2000); return true;
}
const depliables = (z) => (z ? [...z.querySelectorAll('details,button.suite')] : []);
const depliesDe = (z) => depliables(z).map((e, i) => (e.matches('details') ? e.open && !e.dataset.section : e.getAttribute('aria-expanded') === 'true') ? i : null).filter((i) => i != null).slice(0, 40).join('.');
function deplier(z, t) { const tous = depliables(z), voulus = new Set(t.split('.').map(Number)); tous.forEach((e, i) => { if (e.matches('details')) { if (voulus.has(i)) e.open = true; } else if (voulus.has(i) && e.getAttribute('aria-expanded') !== 'true') e.click(); }); return tous.length > Math.max(-1, ...voulus); }
const PAGES_QUI_DEFILENT = ['noms', 'vies', 'stats', 'lien', 'preuves', 'admin'];
const zonePage = () => (PAGES_QUI_DEFILENT.includes(etat.vue) ? $(`#${etat.vue}`) : null), zoneColonne = () => (['arbre', 'carte', 'ancetres'].includes(etat.vue) || (etat.vue === 'stats' && window.PageAncetres?.ouvert()) || (etat.vue === 'lien' && etat.ficheLien) ? $('#contenu') : null);
const plisDe = (zone) => (zone === zoneColonne && zonePage() ? 'plis' : 'deplie'); // l'éventail a sa page et sa fiche à la fois

// Ce qui attend que la page soit dessinée : quelques secondes au plus. Une fois posé, on le repose un court moment, le temps que polices et images
// finissent de pousser le texte. Le premier geste arrête tout.
let aPoser = [], guet = 0;
function garderVue(fn) {
  const a = { fn, fin: performance.now() + 8000 }, essai = () => { if (a.fn() && !a.pose) { a.pose = true; a.fin = performance.now() + 1500; } };
  essai(); aPoser.push({ essai, a });
  guet ||= setInterval(() => { for (const x of aPoser) x.essai(); aPoser = aPoser.filter((x) => performance.now() < x.a.fin); if (!aPoser.length) { clearInterval(guet); guet = 0; } }, 200);
}

PARAMETRES_VUE.push({
  ecrire(q) {
    const col = zoneColonne(), page = zonePage();
    if (col) {
      const a = ancreDe(col); if (a) q.set('col', a);
      const d = depliesDe(col); if (d) q.set(plisDe(zoneColonne), d);
      if (petit() && $('#cote')?.classList.contains('haut')) q.set('volet', '1');
      if (etat.nom && carteChoisie) q.set('histoire', carteChoisie);
    }
    if (page) { const a = ancreDe(page); if (a) q.set('def', a); const d = depliesDe(page); if (d) q.set('deplie', d); }
    const b = boiteLien();
    if (b === 'doc' && pieceVue) q.set('doc', pieceVue);
    if (b === 'photos') q.set('photos', galerie.id);
    if (b === 'chiffres' && chiffresDe) q.set('chiffres', chiffresDe);
  },
  apres(q, c) {
    for (const d of ['galerie', 'chiffres']) if ($(`#${d}`)?.open) $(`#${d}`).close();
    if (q.has('histoire') && etat.nom && HISTOIRES.has(q.get('histoire'))) { carteChoisie = q.get('histoire'); remplir(); }
    if (q.has('volet') && petit()) volet(true); else if (!c.premier && petit()) volet(false);
    for (const [cle, zone] of [['col', zoneColonne], ['def', zonePage]]) {
      const deplie = q.get(plisDe(zone)), a = q.get(cle), z = zone(); if (!z) continue;
      if (!c.premier && !a) z.scrollTop = 0;
      if (a || deplie) garderVue(() => (!deplie || deplier(zone(), deplie)) && (!a || poserAncre(zone(), a)));
    }
    const doc = q.get('doc'); if (doc && parFiche.has(doc)) ouvrirPiece(doc);
    const ph = q.get('photos'); if (ph && P.has(ph)) ouvrirGalerie(ph);
    const ch = q.get('chiffres'); if (ch && P.has(ch)) ouvrirChiffres(ch);
  },
});

/* ---------- Le cadrage de l'arbre ---------- */

// Une personne près du milieu et l'écart à elle, en unités de l'arbre : la même chose au milieu sur un autre écran, ou après un rangement un peu différent.
// « Le milieu » est celui de la toile, pas de la place que laissent les barres : elles n'ont pas la même hauteur d'une visite à l'autre.
const libre = () => ({ W: monde.l, H: monde.h, x: monde.l / 2, y: monde.h / 2 });
function ecrireCadrage(t) { // « » quand l'arbre est simplement vu en entier
  const d = monde.d; if (!d || !monde.l) return '';
  const tout = monde.cadre([d.x0, d.y0, d.x1, d.y1], 1.2); if (Math.abs(t.k / tout.k - 1) < 0.01 && Math.abs(t.x - tout.x) < 6 && Math.abs(t.y - tout.y) < 6) return '';
  const f = libre(), cx = (f.x - t.x) / t.k, cy = (f.y - t.y) / t.k;
  let pres = null, mieux = Infinity; for (const g of d.pos.values()) { const e = Math.hypot(g.x + g.w / 2 - cx, g.y + g.h / 2 - cy); if (e < mieux) { mieux = e; pres = g; } }
  return pres ? `${+t.k.toPrecision(4)}_${pres.id}_${Math.round(cx - pres.x - pres.w / 2)}_${Math.round(cy - pres.y - pres.h / 2)}_${Math.round(f.W)}` : '';
}
function lireCadrage(t) {
  const m = /^([0-9.e-]{1,12})_(.+)_(-?\d{1,7})_(-?\d{1,7})_(\d{1,5})$/.exec(t || ''); if (!m) return null;
  const k = Number(m[1]), l = Number(m[5]); return k > 0 && Number.isFinite(k) && l > 0 && P.has(m[2]) ? { k: Math.min(k, 2.6), id: m[2], dx: Number(m[3]), dy: Number(m[4]), l } : null;
}
function transformDuCadrage(c) { // null : la personne n'est plus dessinée, on garde le cadrage d'office
  const d = monde.d, g = d?.pos.get(c.id); if (!g || !monde.l) return null;
  const f = libre(), r = f.W / c.l; let k = c.k; if (r < 0.7) k = Math.max(c.k * r, Math.min(c.k, 0.45)); // bien plus étroit : on recule, sans rendre les fiches illisibles
  k = borner(k, (monde.kTout || 0.02) * 0.7, 2.6);
  const cx = borner(g.x + g.w / 2 + c.dx, d.x0 - f.W, d.x1 + f.W), cy = borner(g.y + g.h / 2 + c.dy, d.y0 - f.H, d.y1 + f.H);
  return d3.zoomIdentity.translate(f.x - k * cx, f.y - k * cy).scale(k);
}
let tenu = null, vise = null, aller0 = null; // tenu : le cadrage d'un lien, gardé tant que l'arbre se range et qu'on n'a rien touché
const transformCourant = () => (monde.but && performance.now() < monde.but.fin && vise ? vise : monde.v);
PARAMETRES_VUE.push({
  ecrire(q) { if (etat.vue === 'arbre') { const z = monde.attente ? tenu && new URLSearchParams(location.search).get('z') : ecrireCadrage(transformCourant()); if (z) q.set('z', z); } },
  apres(q, c) {
    tenu = null; if (c.vue !== 'arbre' && !['tout', 'branche', 'ancetres', 'descendants'].includes(c.vue)) return;
    tenu = lireCadrage(q.get('z')); const t = tenu && transformDuCadrage(tenu);
    if (t) aller0(t, c.premier ? 0 : 600); else if (!c.premier && !etat.choisi && !etat.nom) monde.tout(600);
  },
});

/* ---------- Écrire et lire ---------- */

let manquants = []; // ce que le dernier lien n'a pas pu garder
function raccourcirAdresse(chemin, q) {
  const long = () => chemin.length + q.toString().length > MAXI_ADRESSE; manquants = []; if (!long()) return;
  for (const k of ['def', 'col', 'deplie', 'plis']) q.delete(k);
  const plus = q.get('plus'); if (long() && plus) { const de1 = plus.length - (chemin.length + q.toString().length - MAXI_ADRESSE); if (de1 >= 5) q.set('plus', plus.slice(0, de1 - (de1 % 5))); else q.delete('plus'); manquants.push('quelques personnes ajoutées à la main'); }
  if (long() && q.has('s')) { const l = q.getAll('s').sort((a, b) => a.length - b.length); q.delete('s'); for (const s of l) { q.append('s', s); if (long()) { q.delete('s', s); if (!manquants.includes('certains surlignages')) manquants.push('certains surlignages'); } } if (!q.has('s')) q.set('s', '0'); }
  if (long()) for (const k of ['ouvre', 'voir', 'sans', 'teintes']) if (long() && q.has(k)) { q.delete(k); manquants.push('quelques réglages'); }
}
// Avant que l'arbre ne soit planté. Vrai : la disposition a changé.
function lireParametres(q, contexte) { tenu = null; aPoser = []; return PARAMETRES_VUE.map((p) => p.lire?.(q, contexte)).includes(true); }
function apresParametres(q, contexte) { for (const p of PARAMETRES_VUE) p.apres?.(q, contexte); }

// Ce que les réglages lus changent à l'écran, sans rien enregistrer ni toucher à l'adresse.
function peindreReglages() {
  coupes(); monde.repere = calculerReperes();
  const [dom, tri] = [domaineVip, triVip]; celebresChange(); domaineVip = choixFiltres.has('celebre') ? dom : null; triVip = tri;
  peindreMarques(); peindreVues(); window.Affichage?.suivre(); bulle.dataset.cle = ''; monde.demander();
}

/* ---------- Revenir au panneau d'avant ---------- */

// Un seul historique, celui du navigateur : chaque page y garde ce que montrait son panneau et les pas qui y ont mené, { i, mot } (i : sa place dans l'historique).
// Le bouton du haut y retourne, comme le ferait Précédent ; l'adresse remet la page, le cadrage et le défilement. Il saute les pas qui n'ont pas changé de sujet :
// la même personne vue ailleurs, la visite des personnalités, un nom seul ou toute sa famille.
// Venir du dessin, de la recherche ou d'une autre page : il n'y a rien derrière.
const pasIci = () => (history.state?.fil ? history.state : { i: 0, cle: '', mot: '', fil: [] });
const listeIci = () => (etat.vue === 'carte' ? (monde.opt.maisons ? 'Maisons de famille' : 'La carte') : etat.vue === 'stats' || etat.vue === 'lien' ? 'Fermer' : etat.vue === 'ancetres' ? (etat.moi ? dit('Vos ancêtres', 'Les ancêtres') : 'Les ancêtres') : window.Epoque?.ouvert() ? `En ${Epoque.an()}` : modeCelebres() ? 'Personnalités' : etat.moi ? 'Branches' : 'La famille'); // ce qu'on trouve sous le panneau
function panneauIci() { // sans clé : la liste d'où tout part
  if (etat.vue === 'lien' && !etat.ficheLien) return { cle: '', mot: listeIci() };
  if (etat.choisi) return { cle: `p.${etat.choisi}`, mot: nomComplet(etat.choisi) };
  if (etat.nom) { const n = etat.seul ? etat.nom : chefDe(etat.nom); return { cle: `n.${n}${etat.seul ? '.seul' : ''}`, mot: `Famille ${nomAffiche(n)}` }; }
  return (etat.vue === 'carte' && LaCarte.panneau()) || { cle: '', mot: listeIci() };
}
let venu = ''; // d'où part le dernier geste : le panneau ('pas'), un glissement de l'un à l'autre dans le panneau ('cote'), ou ailleurs ('')
function noterOrigine(e) {
  const t = e.target; if (!t.closest || t.closest('.menu, .voile-menu, dialog, #gestes-nom')) return; // un menu, une photo ouverte : on vient toujours d'où ils ont été ouverts
  venu = !t.closest('#contenu') || (e.type === 'keydown' && /^Arrow/.test(e.key)) ? '' : t.closest('[data-visite],[data-maison],[data-seul]') ? 'cote' : 'pas';
}
function filIci() {
  const s = pasIci(), { cle } = panneauIci(); if (!cle) return []; if (lecture || cle === s.cle || (venu === 'cote' && s.cle)) return s.fil;
  return venu ? [...s.fil, { i: s.i, mot: s.mot }].slice(-40) : [];
}
function ecrirePas(a, nouveau) {
  const s = pasIci(), { cle, mot } = panneauIci(); if (location.pathname + location.search + location.hash === a && history.state?.cle === cle && history.state.mot === mot) return;
  try { history[nouveau ? 'pushState' : 'replaceState']({ i: s.i + (nouveau ? 1 : 0), cle, mot, fil: nouveau ? filIci() : s.fil }, '', a); } catch {}
}
let recul = 0; // on attend que le navigateur soit revenu ; s'il ne peut pas (page trop ancienne, oubliée), on ferme
function reculer() {
  if (recul) return true; const pas = filIci().at(-1); if (!pas) return toutRefermer();
  recul = setTimeout(() => { recul = 0; toutRefermer(); }, 1500); history.go(pas.i - pasIci().i); return true;
}

/* ---------- Copier le lien ---------- */

const lienDeVue = () => `${location.origin}${adresse({ copie: true })}`;
function montrerLienACopier(url) { // le presse-papiers est refusé : le lien, sélectionné, à copier à la main
  let d = $('#lien-a-copier'); if (!d) { d = document.createElement('dialog'); d.id = 'lien-a-copier'; d.setAttribute('aria-label', 'Lien de cette vue'); document.body.append(d); d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-clore]')) d.close(); }); d.addEventListener('keydown', (e) => e.stopPropagation()); }
  d.innerHTML = `<h2>Lien de cette vue</h2><p>Copiez-le, puis collez-le où vous voulez.</p><input type="text" readonly aria-label="Lien" value="${html(url)}"><button type="button" class="fort" data-clore>Fermer</button>`;
  d.showModal(); $('input', d).focus(); $('input', d).select();
}
async function copierTexte(url) {
  try { await navigator.clipboard.writeText(url); return true; } catch {}
  const z = document.createElement('textarea'); z.value = url; z.setAttribute('readonly', ''); z.style.cssText = 'position:fixed;top:0;left:0;opacity:0'; (document.querySelector('dialog[open]') || document.body).append(z); z.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch {} z.remove(); return ok;
}
async function copierLienVue() { // au doigt, la feuille de partage de l'appareil ; sinon le presse-papiers
  const url = lienDeVue(), reste = manquants.length ? ` Trop long pour tout garder : sans ${manquants.join(', ')}.` : '';
  if (TACTILE.matches && navigator.share) { try { await navigator.share({ title: document.title, url }); if (reste) signaler(reste.trim()); return; } catch (e) { if (e.name === 'AbortError') return; } }
  if (!(await copierTexte(url))) { montrerLienACopier(url); return; }
  signaler(reste ? `Lien copié.${reste}` : 'Lien copié'); (document.querySelector('dialog[open]') || document.body).append($('#avis')); // une fenêtre ouverte passe devant tout : le mot s'affiche dedans
}

/* ---------- Mise en place ---------- */

// L'adresse suit sans bruit : après un zoom, un défilement ou un réglage, une fois le geste fini. Jamais plus de deux écritures par seconde.
let attenteAdresse = 0;
function suivreAdresse(ms = 450) { clearTimeout(attenteAdresse); attenteAdresse = setTimeout(noterAdresse, ms); }
function noterAdresse() {
  attenteAdresse = 0; if (lecture || !pret) return;
  if (performance.now() - (monde.geste || 0) < 200 || (monde.but && performance.now() < monde.but.fin)) return suivreAdresse();
  ecrire();
}
// Avant un nouveau geste, la page qu'on va quitter garde son dernier état : Précédent y revient tel quel.
function solderAdresse() { if (attenteAdresse) { clearTimeout(attenteAdresse); attenteAdresse = 0; if (!lecture && pret) ecrire(); } }

{
  const geste = (e) => { if (!e.isTrusted) return; tenu = null; aPoser = []; solderAdresse(); };
  for (const t of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(t, geste, { capture: true, passive: true });
  for (const t of ['click', 'change', 'input', 'keyup', 'pointerup', 'touchend', 'wheel', 'scroll', 'close', 'toggle']) addEventListener(t, () => suivreAdresse(), { capture: true, passive: true });
  for (const t of ['pointerdown', 'click', 'keydown', 'contextmenu']) document.addEventListener(t, noterOrigine, true);
  addEventListener('popstate', () => { clearTimeout(attenteAdresse); clearTimeout(recul); attenteAdresse = recul = 0; }, true);
  addEventListener('pagehide', solderAdresse);
  monde.zoom.on('zoom.lien', () => suivreAdresse());
  aller0 = monde.aller.bind(monde); // tant qu'un lien tient le cadrage, l'arbre qui se range ou change de taille y revient
  const reposer = () => { const t = tenu && etat.vue === 'arbre' && transformDuCadrage(tenu); if (t) aller0(t, 0); };
  monde.aller = (t, ms) => { const gardé = tenu && etat.vue === 'arbre' && transformDuCadrage(tenu); vise = gardé || t; aller0(vise, gardé ? 0 : ms); };
  for (const nom of ['montrer', 'mesurer']) { const f = monde[nom].bind(monde); monde[nom] = (...a) => { const r = f(...a); reposer(); return r; }; }
  const piece = ouvrirPiece; ouvrirPiece = (id) => { pieceVue = parFiche.has(id) ? id : null; piece(id); $('#visionneuse .actions a')?.insertAdjacentHTML('beforebegin', '<button type="button" class="bouton" data-copier-lien>Copier le lien</button>'); suivreAdresse(); };
  const chiffres = ouvrirChiffres; ouvrirChiffres = (id, groupe) => { chiffresDe = id; chiffres(id, groupe); suivreAdresse(); };
  $('#b-copier').onclick = () => { if (pret) copierLienVue(); };
  document.addEventListener('click', (e) => { if (e.target.closest('[data-copier-lien]')) copierLienVue(); });
}
