const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const html = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const maj = (s) => (s ? s[0].toUpperCase() + s.slice(1) : ''), nombre = (n) => n.toLocaleString('fr-FR'), pluriel = (n, mot) => `${nombre(n)} ${mot}${n > 1 ? 's' : ''}`, TACTILE = matchMedia('(pointer: coarse)'), COUCHE = matchMedia('(orientation: landscape) and (max-height: 500px) and (pointer: coarse)'), petit = () => innerWidth <= 820 && !COUCHE.matches; // un téléphone couché garde la colonne à droite
const etat = { vue: 'arbre', type: 'tout', racine: null, niveau: 2, voulu: 2, choisi: null, nom: null, seul: false, moi: null, a: null, b: null, plus: new Set() }; // plus : ceux qu'on a fait venir malgré le réglage « Remonter jusqu'à »
const cote = $('#cote'), contenu = $('#contenu'), bulle = $('#bulle');

const estDecede = (p) => Boolean(p?.decede || p?.mort != null || p?.vivant === false);
const neCourt = (p) => (p?.neCourt != null ? p.neCourt : (p?.ne != null ? String(p.ne) : ''));
const mortCourt = (p) => (p?.mortCourt != null ? p.mortCourt : (p?.mort != null ? String(p.mort) : ''));
const annees = (p) => {
  const n = neCourt(p), m = mortCourt(p), d = estDecede(p);
  if (n && m) return `${n}–${m}`;
  if (n && d) return `${n}–†`;
  if (n) return n;
  if (m) return `† ${m}`;
  if (d) return '†';
  return '';
};
const anneeCourte = (p) => neCourt(p) || (mortCourt(p) ? `† ${mortCourt(p)}` : estDecede(p) ? '†' : '');
const lieu = (l) => (l ? ` à ${html(l)}` : '');
const ANNEAUX = '<svg viewBox="0 0 16 10" aria-hidden="true"><circle cx="5.500" cy="5" r="4"/><circle cx="10.500" cy="5" r="4"/></svg>';

function ageExact(p) {
  if (p.ne == null || p.mort == null) return null;
  const ni = p.neInfo, mi = p.mortInfo;
  if (ni?.approx || mi?.approx) return null;
  if (ni?.precision === 'jour' && mi?.precision === 'jour') {
    let a = mi.an - ni.an;
    if (mi.mois < ni.mois || (mi.mois === ni.mois && mi.jour < ni.jour)) a--;
    return a >= 0 ? a : null;
  }
  if (ni?.mois && mi?.mois && ni.mois !== mi.mois) {
    let a = mi.an - ni.an;
    if (mi.mois < ni.mois) a--;
    return a >= 0 ? a : null;
  }
  if (p.reelle) return null;
  const a = p.mort - p.ne;
  return a >= 0 ? a : null;
}

// MOI : qui regarde, choisi sur cet appareil. etat.moi : depuis qui on regarde. Les deux sont nuls tant que personne n'est choisi : la famille se voit alors de nulle part.
// ANCRE : la personne autour de qui l'arbre se range quand on ne regarde depuis personne ; elle ne paraît nulle part comme telle. pret : les données sont là.
let MOI = null, ANCRE = null, pret = false;
const depart = () => MOI, centre = () => etat.moi || ANCRE;
const estMoi = () => MOI != null && etat.moi === MOI, dit = (mien, sien) => (estMoi() ? mien : sien), prenomDe = (id) => (P.has(id) ? P.get(id).prenom || nomSeul(P.get(id).nom) || nomComplet(id) : '');

function libelleUnion(u) {
  const d = u.dateLong || u.dateCourt || (u.annee != null ? String(u.annee) : '');
  if (d && u.lieu) return `${html(d)}${lieu(u.lieu)}`;
  if (d) return html(d);
  if (u.lieu) return html(u.lieu);
  return '';
}

const comptes = new Map();
function compterDescendants(id) {
  if (comptes.has(id)) return comptes.get(id);
  const vus = new Set([id]), pile = [...enfantsDe(id)];
  while (pile.length) {
    const x = pile.pop();
    if (vus.has(x) || !P.has(x)) continue;
    vus.add(x);
    for (const e of enfantsDe(x)) if (!vus.has(e)) pile.push(e);
  }
  const n = vus.size - 1;
  comptes.set(id, n);
  return n;
}
const compterAncetres = (id) => ancetres(id).size - 1;

// Les éventails comptent les places : les ancêtres ('a') ou les descendants ('d') de quelqu'un, et qui vient après chacun.
const figuresComptees = new Map();
function rangsFigure(sens, id) {
  let l = figuresComptees.get(sens + id); if (l) return l;
  const E = sens === 'a' ? new Eventail(id) : new EventailDescendance(id), suite = sens === 'a' ? (x) => E.parents(x).filter(Boolean) : (x) => E.enfantsOrdonnes(x).map((e) => e.id);
  figuresComptees.set(sens + id, (l = { suite, rangs: placesParGeneration(id, suite, E.profondeur(id)) })); return l;
}
const placesDans = (sens, id, garde, jusqu) => compterPlaces(rangsFigure(sens, id).rangs, garde, jusqu);
// Ce que la page Ancêtres compte : ce que ses filtres gardent ; « jusqu » ne borne que les ancêtres.
function comptesEventail() {
  const portee = porteeEventail(), actifs = portee === 'd' ? gensAutour() : gensFiltres(true), autour = gensAutour();
  return { haut: (x) => actifs.has(x), bas: (x) => autour.has(x), jusqu: portee === 'd' ? Infinity : limiteGens() || Infinity };
}

function titreNom(p) {
  return p.nom ? `<b>${html(nomAffiche(p.nom))}</b>` : `<b>${html(p.prenom || p.id)}</b>`;
}
function sousNom(p, dates) {
  const pre = p.nom ? html(prenomAffiche(p)) : '';
  if (pre && dates) return `<span>${pre} <i>${html(dates)}</i></span>`;
  if (pre) return `<span>${pre}</span>`;
  if (dates) return `<span><i>${html(dates)}</i></span>`;
  return '<span></span>';
}
const identite = (id) => { const p = P.get(id); return `${portrait(p, couleurDe(id))}<span class="t">${titreNom(p)}${sousNom(p, annees(p))}</span>`; };
const prenomAffiche = (p) => [p.prenom, p.surnom ? `« ${p.surnom} »` : ''].filter(Boolean).join(' ');
const conjointTexte = (p) => (p.nom ? `<b>${html(nomAffiche(p.nom))}</b>${p.prenom ? ` ${html(prenomAffiche(p))}` : ''}` : `<b>${html(p.prenom || p.id)}</b>`);

/* ---------- Arbre ---------- */

const COUPES = [[1, '2', 'parents'], [2, '4', 'grands-parents'], [3, '8', 'arrière-grands-parents'], [4, '16', 'arrière-arrière-grands-parents'], ...[5, 6, 7, 8].map((n) => [n, String(2 ** n), `ancêtres à la ${n}e génération`])];
let directs = new Map(); // ancêtre direct -> chemin depuis moi
const monde = new Monde($('#toile'), {
  cliquer(q, ou, doigt) {
    clearTimeout(bulle.t); bulle.hidden = true;
    if (doigt && q?.lien) { poserBulle(q, ou); bulle.t = setTimeout(() => { bulle.hidden = true; }, 6000); } // sans souris, toucher un fil dit de quel mariage il s'agit
    if (!q) eteindre(); else if (q.detour) allerVers(q.but); else if (q.marque) (q.marque.celebres ? venirCelebres : suivreMarque)(q.marque); else if (q.lien) monde.vers([...q.lien.ps, ...q.lien.es.map((x) => x.id)], 700, 1.05);
    else if (q.nom) nommer(q.nom); else choisir(q.id, { suivre: monde.v.k < 0.5 });
  },
  survoler(q, e, lieuSouris) {
    $('#toile').style.cursor = q ? 'pointer' : ''; if (!q) { if (e.pointerType === 'mouse') bulle.hidden = true; return; }
    poserBulle(q, lieuSouris);
  },
  chemin: tracer,
  bouger(m) { $('#b-vide').hidden = !m.vide; const loin = m.v.k > m.kTout * 1.08 || Math.abs(m.v.x - (m.l - m.v.k * (m.d.x0 + m.d.x1)) / 2) > m.l * 0.25; $('#b-tout').disabled = !loin && !etat.choisi && !etat.nom && etat.type === 'tout'; },
});
function poserBulle(q, [x, y]) {
    const { k, x: tx, y: ty } = monde.v;
    const nom = monde.opt.blasons && (q.id ? P.get(q.id)?.nom : q.nom);
    const armes = nom && armesDe(nom).length && (q.id ? Math.hypot((x - tx) / k - q.x - (k < 0.3 ? q.w / 2 : 19), (y - ty) / k - q.y - q.h / 2) <= (k < 0.3 ? q.h / 2 : 14) : x < q.x0 + 24);
    bulle.hidden = false; const r = $('#scene').getBoundingClientRect(), cle = armes ? `ecu:${nom}` : q.detour ? `d${q.detour.id}${q.but}` : q.marque ? `m${q.marque.celebres ? 'v' : ''}${q.marque.type}${q.marque.ids}` : q.lien?.u.id || q.nom || q.id;
    if (bulle.dataset.cle !== cle) { bulle.dataset.cle = cle; bulle.innerHTML = armes ? bulleArmes(nom) : q.detour ? bulleDetour(q) : q.marque ? (q.marque.celebres ? bullePile : bulleMarque)(q.marque) : q.lien ? bulleLien(q.lien) : q.nom ? bulleNom(q.nom) : bullePersonne(q.id); }
    const [X, Y] = q.id ? autourDe(q, x, r) : [x + 14, y + 18 + bulle.offsetHeight > r.height ? y - bulle.offsetHeight - 10 : y + 18];
    bulle.style.transform = `translate(${Math.max(8, Math.min(X, r.width - bulle.offsetWidth - 8))}px,${Math.max(8, Math.min(Y, r.height - bulle.offsetHeight - 8))}px)`;
}
function autourDe(g, x, r) { // au-dessus ou au-dessous de la fiche, jamais dessus, du côté qui cache le moins le chemin
  const { x: tx, y: ty, k } = monde.v, L = bulle.offsetWidth, H = bulle.offsetHeight, haut = ty + g.y * k - 10, bas = ty + (g.y + g.h) * k + 10;
  const chemin = [...(monde.cheminDe(g.id) || [])].map((id) => monde.d.pos.get(id)).filter((a) => a && a !== g).map((a) => [tx + a.x * k, ty + a.y * k, tx + (a.x + a.w) * k, ty + (a.y + a.h) * k + (a.id === etat.moi && k < 0.45 ? 28 : 0)]); // de loin, « Moi » est écrit sous sa fiche
  const places = [[x + 14, bas], [x + 14, haut - H], [x - 14 - L, bas], [x - 14 - L, haut - H]].map(([X, Y]) => [Math.max(8, Math.min(X, r.width - L - 8)), Y]);
  return d3.least(places, ([X, Y]) => (Y < 8 || Y + H > r.height - 8 ? 1000 : 0) + (monde.zones || []).filter((z) => z.id === g.id && z.x0 < X + L && z.x1 > X && z.y0 < Y + H && z.y1 > Y).length * 50 + chemin.filter(([a, b, c, e]) => a < X + L && c > X && b < Y + H && e > Y).length);
}
const enfantDe = (x) => ({ M: 'fils', F: 'fille' })[P.get(x).sexe] || 'enfant', deTous = (l) => l.map((x) => html(de(nomComplet(x)))).join(' et ');
const filiation = (id) => { const ps = P.get(id).parents; return ps.length ? `${maj(enfantDe(id))} ${deTous(ps)}` : ''; };
const ouEst = (id) => { const g = monde.d.pos.get(id), { x, y, k } = monde.v; if (!g) return ''; const X = x + (g.x + g.w / 2) * k, Y = y + (g.y + g.h / 2) * k; return X < 0 ? ', à gauche' : X > monde.l ? ', à droite' : Y < 0 ? ', plus haut' : Y > monde.h ? ', plus bas' : ''; };
function bulleDetour({ detour: q, but }) { // un pointillé : qui il relie, et où mène le clic
  const v = q.vers.length ? q.vers : [q.o.id];
  return `<b>${html(nomComplet(q.id))}</b><br><span>${q.noce ? `${P.get(q.id).sexe === 'F' ? 'mariée' : 'marié'} avec ${html(nomComplet(v[0]))}` : q.vers.length ? `${enfantDe(q.id)} ${deTous(v)}` : `de la même fratrie que ${html(nomComplet(v[0]))}`}</span><br><span class="multi">${TACTILE.matches ? 'Toucher' : 'Cliquer'} pour aller à ${html(prenomDe(but))}${ouEst(but)}</span>`;
}
function bulleMarque(m) {
  const noms = (l) => l.slice(0, 3).map((x) => html(nomComplet(x))).join(', ') + (l.length > 3 ? ' …' : '');
  if (m.type === 'ailleurs') { const id = m.ids[0], enfants = m.but === id, conjointe = P.get(m.but).sexe === 'F', parents = P.get(id).parents, l = enfants ? m.ids : parents.includes(m.but) ? parents : [m.but];
    return `<b>${l.map((x) => html(nomComplet(x))).join(enfants ? ', ' : ' et ')}</b><br><span>${enfants ? `${l.length > 1 ? 'Enfants' : maj(enfantDe(id))} ${deTous(parents)}` : parents.includes(m.but) ? `${l.length > 1 ? 'Parents' : 'Parent'} ${html(de(nomComplet(id)))}` : unionEntre(id, m.but) ? `${conjointe ? 'Conjointe' : 'Conjoint'} ${html(de(nomComplet(id)))}${m.double ? `<br>${conjointe ? 'Dessinée' : 'Dessiné'} avec sa propre famille` : ''}` : `De la même fratrie que ${html(nomComplet(id))}`}</span><br><span class="multi">${TACTILE.matches ? 'Toucher' : 'Cliquer'} pour y aller${ouEst(m.but)}</span>`; }
  if (m.type === 'bas') return `<b>${html(m.t)}</b><br><span>${noms(m.ids)}. Toucher pour les montrer.</span>`;
  const plus = m.ids.map((x) => d3.min([...ancetres(x).keys()], (y) => yDe(P.get(y)))), an = Math.min(...plus);
  return `<b>${html(m.t)}</b><br><span>${m.ids.length > 1 ? `De ${noms(m.ids)}` : html(maj(de(nomComplet(m.ids[0]))))}, jusque vers ${Math.round(an / 10) * 10}. Toucher pour remonter.</span>`;
}
function motCommun(id, l, nom = (x) => html(nomComplet(x))) { // « Ancêtres communs : … », dit au survol et dans la fiche ; pour un conjoint, on dit de qui vient le lien
  const r = id !== etat.moi && l && ancetreCommun(etat.moi, id, l); if (!r) return '';
  const qui = r.ids.map((x) => `${nom(x)}${/\d/.test(annees(P.get(x))) ? ` (${html(annees(P.get(x)))})` : ''}`);
  if (!r.avec) return `${qui.length > 1 ? 'Ancêtres communs' : 'Ancêtre commun'} : ${qui.join(' et ')}`;
  const a = P.get(r.avec), marie = unionEntre(id, r.avec), mot = !marie ? '' : a.sexe === 'F' ? 'sa femme ' : a.sexe === 'M' ? 'son mari ' : '';
  return `Par alliance : ${mot}${html(marie ? prenomDe(r.avec) : nomComplet(r.avec))} descend, comme ${dit('vous', html(prenomDe(etat.moi)))}, ${r.ids.map((x, i) => de(nomComplet(x)).startsWith('de ') ? `de ${qui[i]}` : `d’${qui[i]}`).join(' et ')}`;
}
// Les noms de famille qui mènent de l'un à l'autre, du plus ancien au plus jeune. Dans la fiche (« fiche ») chacun s'ouvre ; dans une bulle, une très longue suite se replie au milieu.
const MAILLONS = 18, BOUTS = 7;
function blocLignees(id, l, fiche = false) {
  const ls = l ? lignees(etat.moi, id, l) : []; if (!ls.length) return '';
  const maillon = ({ nom, n, plies }) => {
    if (plies) return `<li class="pli">… ${plies} générations …</li>`;
    const mot = nom ? `<b>${html(nomSeul(nom))}</b>` : '<b class="sans">nom inconnu</b>';
    return `<li>${fiche && nom ? `<button type="button" data-nom="${html(nom)}">${mot}</button>` : mot}${n > 1 ? `\u00a0<small>×${n}</small>` : ''}</li>`;
  };
  const rang = ({ vers, ids }) => {
    let g = grouperNoms(ids.map((x) => P.get(x).nom)); if (!fiche && g.length > MAILLONS) g = [...g.slice(0, BOUTS), { plies: d3.sum(g.slice(BOUTS, -BOUTS), (x) => x.n) }, ...g.slice(-BOUTS)];
    const qui = ls.length > 1 ? (vers === etat.moi ? dit('Vous', prenomDe(vers)) : prenomDe(vers)) : ls[0].vers !== id ? `Par ${prenomDe(vers)}` : '';
    return `${qui ? `<em>${html(qui)}</em>` : ''}<ol aria-label="Noms de famille, du plus ancien au plus jeune">${g.map(maillon).join(' ')}</ol>`;
  };
  return `<div class="lignee${ls.length > 1 ? ' deux' : ''}">${ls.map(rang).join('')}</div>`;
}
// Le lien avec la personne d'où l'on regarde : « votre ancêtre à la 7e et à la 8e génération », « cousin germain de Camille ».
const relation = (l) => (l.type === 'sang' && l.haut && !l.bas && estMoi() ? `votre ${l.nom}` : nomLie(l, etat.moi));
function bullePersonne(id, role = null, ligne2 = null) { // role et ligne2 : sur l'éventail, la place qu'on vise dit sa génération et sa propre lignée
  const p = P.get(id), l0 = id !== etat.moi && lien(etat.moi, id), l = l0 && ligne2 ? { ...l0, chemin: ligne2, haut: l0.haut ? ligne2.length - 1 : 0, bas: l0.haut ? 0 : ligne2.length - 1 } : l0, c = p.unions.map((u) => conjointDe(u, id)).filter(Boolean);
  const noms = blocLignees(id, l), k = surAncetres() && doublonsActifs() && id !== etat.moi && foisGardees?.fois.get(id);
  return (p.photo ? (t) => `<div class="bulle-photo">${portrait(p, couleurDe(id))}<div>${t}</div></div>` : (t) => t)(`${conjointTexte(p)}${annees(p) ? ` <span>${html(annees(p))}</span>` : ''}${Titres.doux(id) ? `<br>${Titres.doux(id)}` : ''}${k ? `<br><span class="fois">${motFois(k)}</span>` : ''}${!etat.moi ? '' : `<br><span>${id === etat.moi ? dit('C’est vous', 'L’arbre part d’ici') : html(role || maj(l ? relation(l) : 'lien non établi'))}</span>`}${filiation(id) ? `<br><span>${filiation(id)}</span>` : ''}${motCommun(id, l) ? `<br><span class="commun">${motCommun(id, l)}</span>` : ''}${CheminsVue.mot(id)}${noms}${c.length ? `${noms ? '' : '<br>'}<span>Avec ${c.map((x) => html(nomComplet(x))).join(', puis ')}</span>` : ''}${p.celebre ? `${noms && !c.length ? '' : '<br>'}<span>${html(p.celebre)}</span>` : ''}`);
}
const gensDuNom = (nom, seul = false) => (seul || maisonDe(nom).length < 2 ? parNom.get(nom) || [] : maisonDe(nom).flatMap((n) => parNom.get(n) || []).sort((a, b) => yDe(a) - yDe(b)));
function faitsNom(nom, seul = false) { // ce qu'on sait d'une famille, d'un coup d'œil
  const gens = gensDuNom(nom, seul), ans = gens.flatMap((p) => [p.ne, p.mort]).filter((x) => x != null), lieux = d3.rollups(gens.flatMap((p) => [p.lieu, p.lieuMort]).filter(Boolean), (v) => v.length, (x) => x.replace(/^Paris \d+e.*$/, 'Paris')).sort((a, b) => b[1] - a[1]);
  const directsNom = gens.filter((p) => monde.chemins.get(p.id)?.role === 'direct').sort((a, b) => directs.get(a.id).length - directs.get(b.id).length), ages = gens.map((p) => ({ p, a: ageExact(p) })).filter((x) => x.a != null);
  const plusProche = directsNom[0] || d3.least(gens.map((p) => ({ p, l: p.id === etat.moi ? { chemin: [] } : lien(etat.moi, p.id) })).filter((x) => x.l), (x) => x.l.chemin.length)?.p;
  return { gens, an0: d3.min(ans), an1: d3.max(ans), lieux, directs: directsNom, doyen: d3.greatest(ages, (x) => x.a), proche: plusProche };
}
const periode = (f) => (f.an0 == null ? '' : f.an0 === f.an1 ? String(f.an0) : `${f.an0} à ${f.an1}`);
const lienAvecNom = (f) => { const p = f.proche; if (!p || !etat.moi) return ''; const l = p.id !== etat.moi && lien(etat.moi, p.id); return p.id === etat.moi ? dit('Votre nom', `Le nom ${de(prenomDe(etat.moi))}`) : `${prenomDe(p.id)}, ${l ? relation(l) : 'lien non établi'}`; };
function bulleNom(nom) {
  const f = faitsNom(nom), autres = maisonDe(nom).filter((n) => n !== nom), dit1 = accrocheDe(nom); return `<b>${html(nomAffiche(nom))}</b> <span>${pluriel(f.gens.length, 'personne')}</span>${autres.length ? `<br><span>Avec ${autres.slice(0, 3).map((n) => html(nomAffiche(n))).join(', ')}${autres.length > 3 ? ' …' : ''}</span>` : ''}${dit1 ? `<br><span class="accroche">${dit1}</span>` : ''}<br><span>${[periode(f), f.lieux[0] ? html(f.lieux[0][0]) : ''].filter(Boolean).join(', ') || 'Dates inconnues'}</span>${f.directs.length ? `<br><span>${pluriel(f.directs.length, 'ancêtre')} en ligne directe</span>` : ''}${etat.moi ? `<br><span>${html(lienAvecNom(f))}</span>` : ''}`;
}
function bulleLien({ u, ps, es }) {
  const c = monde.chemins.get(es[0].id)?.c, n = new Set(es.flatMap((e) => [e.id, ...gensDescendants(e.id)].filter((x) => monde.chemins.get(x)?.role !== 'allie'))).size, quand = libelleUnion(u);
  return `${ps.length ? ps.map((x) => conjointTexte(P.get(x))).join(' <span>et</span> ') : '<b>Frères et sœurs</b>'}${quand ? `<br><span>Mariage : ${quand}</span>` : ''}<br><span>${pluriel(u.enfants.length, 'enfant')}${n > es.length ? `, ${pluriel(n, 'descendant')}` : ''}${c ? `, ${cote2(c)}` : ''}</span><br>${es.slice(0, 6).map((e) => `<i style="background:${couleurDe(e.id)}"></i>${html(prenomDe(e.id))}`).join(' ')}${es.length > 6 ? ' …' : ''}`;
}
const couleur = (chemin, niveau = etat.niveau) => rgba(teinte(chemin, niveau, monde.sombre));
const couleurDe = (id) => rgba(teinteDe(monde.chemins.get(id), etat.niveau, monde.sombre));
function regarderDepuis(id, suite = true, portee = porteeVue()) { // tout se recalcule autour d'une autre personne : arbre, couleurs, liens, statistiques. portee : le choix commun, qui la suit
  if (id && !P.has(id)) return; const autres = VUE.voir.filter((t) => !estLignee(t)); changerMoi(id || null);
  if (portee) poserVue(porteePossible(portee) ? [jeton(portee, id), ...autres] : autres.filter((t) => !estG(t)), VUE.sans); else if (!id) poserVue(VUE.voir, VUE.sans);
  CENTRE = centre(); dispositions.clear(); etat.plus = new Set(); etat.choisi = etat.nom = null; bulle.dataset.cle = '';
  fermerVolets(); monde.repere = calculerReperes(); if (id) demasquer([id]); planter(...genreVue(), etat.vue === 'arbre'); eclairer(); annoncer(); appliquerFiltres(); if (!suite) return;
  if (etat.vue === 'noms') montrerNoms(); else if (etat.vue === 'vies') montrerVies(); else if (etat.vue === 'stats') montrerStats(); else if (etat.vue === 'lien') montrerLien(id, null); else if (etat.vue === 'ancetres') { if (id) Ancetres.passage('ancetres', 'ancetres'); else montrerStats(); }
  remplir(); boutons(); legende(); ecrire();
}
// Depuis personne : ni branche, ni ancêtre direct, ni parent par alliance. Tous du même gris, sans « vous êtes ici ».
const cheminsNeutres = () => new Map(Array.from(P.keys(), (x) => [x, { c: null, role: 'sang' }]));
function changerMoi(id) {
  descendance = null; etat.moi = monde.moi = id; figuresComptees.clear(); oublierVue(); const r = id ? calculerChemins(id) : null; monde.chemins = r ? r.chemins : cheminsNeutres(); directs = r ? r.direct : new Map(); if (!id) oublierReperesPersonnels(); branchesDe.cache = parente.m = null; monde.traces.clear(); etat.niveau = monde.niveau = Math.max(1, Math.min(etat.voulu, niveauMax())); coupes(); prochesNoms = null; monde.titreMoi = id ? dit('Moi', prenomDe(id)) : ''; teindreDescendance(); monde.demander();
}
function branchesDe(niveau) { // les ancêtres d'une génération, avec tous ceux qui nous sont liés par eux
  branchesDe.cache ||= new Map();
  if (!branchesDe.cache.has(niveau)) branchesDe.cache.set(niveau, [...directs].filter(([, c]) => c.length === niveau).map(([id, c]) => ({ id, c, gens: gensDeBranche(id) })).sort((a, b) => (a.c < b.c ? 1 : -1)));
  return branchesDe.cache.get(niveau);
}
const cote2 = (c) => (c[0] === 'p' ? 'côté père' : 'côté mère');
function marges() { const epoque = window.Epoque?.bas() || 0, l = $('#legende'); monde.bord = COUCHE.matches ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sg')) || 0 : 0; Object.assign(monde.marges, petit() ? { h: 20, b: hauteurVolet() + (l.hidden ? 16 : legendeOuverte ? l.offsetHeight + 24 : 64), g: 14, d: 14 } : COUCHE.matches ? { h: 24, b: 16, g: !l.hidden && legendeOuverte ? l.offsetWidth + 24 : 14, d: 62 } : { h: 40, b: l.hidden ? 40 : l.offsetHeight + 34, g: monde.opt.generations ? 150 : 40, d: 60 }); monde.marges.b += epoque; monde.plafond = monde.marges.h - (petit() || COUCHE.matches ? 6 : 24); if (petit() && modeCelebres()) monde.marges.h += 110; }

const dispositions = new Map(); let planCourant = null; monde.cachee = () => etat.vue !== 'arbre';
// Un filtre changé sur une autre page : l'arbre se refait quand elle n'a plus rien à faire, ou dès qu'on y revient. Plusieurs changements de suite n'en font qu'un.
let enAttente = null, attenteArbre = 0; const auRepos = window.requestIdleCallback ? (f) => requestIdleCallback(f, { timeout: 2000 }) : (f) => setTimeout(f, 50);
function plusTard(quoi) { if (enAttente !== 'planter') enAttente = quoi; clearTimeout(attenteArbre); attenteArbre = setTimeout(() => auRepos(rattraper), 700); }
function rattraper() {
  const quoi = enAttente; clearTimeout(attenteArbre); enAttente = null;
  if (quoi === 'planter') planter(...genreVue(), false); else if (quoi) replacer(monde.kVise() <= monde.kTout * 1.05);
}
function planter(type, id, anime = true) {
  clearTimeout(attenteArbre); enAttente = null;
  etat.type = type; etat.racine = type === 'tout' ? null : id; legende(); marges(); monde.mesurer();
  montrerArbre(disposition(type, id), anime); monde.tout(anime ? 700 : 0); titrer(); poursuivre();
}
const montrerArbre = (d, anime, ancre = null) => (d.ebauche ? monde.annoncer(d, anime, ancre) : monde.montrer(d, anime, ancre));
/* « Remonter jusqu'à » : le réglage choisi, sinon le plus ancien qui laisse un arbre lisible. */
let JUSQUE = 0; const limite = () => monde.opt.jusque ?? (filtre() ? palierVue() : JUSQUE);
const limiteDe = (type) => monde.opt.jusque ?? (type === 'descendants' || (type === 'choix' && calculVue().visibles.size <= LISIBLE) ? 0 : limite());
let numeroPlan = 0;
function disposition(type, id) { // l'ordre des familles se cherche une fois ; l'écart choisi et les branches colorées ne changent que les distances
  const vue = calculVue(), an = limiteDe(type), cle = `${type}/${id}/${an}/${an && etat.plus.size ? empreinte(etat.plus) : ''}/${vue.cle}`;
  if (!dispositions.has(cle)) {
    const { tous, centre, liaisons } = ensembleArbre(type, id);
    const S = gensDepuis(centre, an, etat.plus, tous, VUE.voir.some(estLimiteParente)), voisin = [...dispositions.values()].findLast((p) => p.type === type && p.id === id), su = seSouvenir(centre, type, S);
    const options = { mode: type === 'ancetres' || type === 'descendants' ? type : 'tout', forme: monde.l ? (monde.h - monde.marges.h - monde.marges.b) / (monde.l - monde.marges.g - monde.marges.d) : 0 };
    dispositions.set(cle, { n: ++numeroPlan, type, id, centre, tous, S, options, liaisons, normal: su && { ...su, essai: su }, recherche: !su, choix: voisin?.normal?.choix, prets: new Map() }); if (dispositions.size > 10) dispositions.delete(dispositions.keys().next().value);
  }
  const plan = planCourant = dispositions.get(cle), pret = plan.prets.get(airDuMoment().nom); if (pret) return pret;
  if (plan.prets.size && [...plan.prets.values()].includes(monde.d)) return monde.d; // les mêmes gens, à un autre écart : cet arbre reste là jusqu'à ce que l'autre soit prêt
  return plan.ebauche ||= Object.assign(disposerUne(plan.centre, plan.S, { ...plan.options, tours: 0, coupes: new Set(), voiesVues: new Map(), figees: true }), { ebauche: true, marques: [], liaisons: plan.liaisons });
}
// Au-delà de seize, l’écart reste celui des seize branches : plus fin, son calcul durait trop.
const airDuMoment = () => { const ecart = monde.opt.ecart, niveau = Math.min(etat.niveau, 4); return { ecart, niveau, nom: ECARTS[ecart][2] ? `${ecart}${niveau}` : `aere-${ecart}` }; };

/* L'arbre se range à côté de la page (rangement.js), quelle que soit la page ouverte. On lui demande, il répond par une recette ; ici, on ne fait que poser chacun. */
const Rangement = {
  ouvrier: null, demande: null, n: 0, gens: null, repos: 0, recu: null,
  ouvrir() {
    if (this.ouvrier === null) try { this.ouvrier = new Worker('/rangement.js'); this.ouvrier.onmessage = (e) => this.recevoir(e.data); this.ouvrier.onerror = () => { this.fermer(); this.ouvrier = false; this.demande = null; poursuivre(); }; } catch { this.ouvrier = false; }
  },
  demander(plan, air) {
    if (this.demande?.plan === plan && this.demande.nom === air.nom) return;
    const { n: cle, centre: vers, S, options, choix, normal } = plan, montre = plan.prets.has(air.nom), m = { cle, n: ++this.n, moi: centre(), centre: vers, options, ecart: air.ecart, niveau: air.niveau, choix, su: normal?.essai, fini: !plan.recherche, montre };
    this.demande = { n: m.n, plan, nom: air.nom, air }; clearTimeout(this.repos);
    this.ouvrir();
    if (!this.ouvrier) { this.seul(arranger({ ...m, S }), m.n); return; }
    if (this.gens !== P) { this.gens = P; this.ouvrier.postMessage({ gens: plierGens() }); }
    this.ouvrier.postMessage({ ...m, S: Int32Array.from(S, (x) => numeros.de.get(x)) });
  },
  seul(travail, n) { // un navigateur sans « worker » : par petits morceaux, dans la page
    const pas = () => { if (this.demande?.n !== n) return; const t = performance.now(); let r; do { r = travail.next(); if (r.done) return; if (r.value.part == null) break; } while (performance.now() - t < 10); this.recevoir({ n, ...r.value }); setTimeout(pas, 4); }; setTimeout(pas);
  },
  recevoir(m) {
    const d = this.demande; if (d?.n !== m.n) return; // une réponse à ce qu'on ne demande plus
    if (m.part != null) { if (d.plan === planCourant) $('#ordre i').style.transform = `scaleX(${m.part.toFixed(3)})`; return; }
    if (m.fini) this.demande = null; this.recu = m; this.poser(d, m);
  },
  // Personne ne regarde l'arbre : ce qu'il reste à faire attend que la page ouverte se repose, ou qu'on vienne le voir.
  reste: null,
  auCalme(f) { if (etat.vue === 'arbre') { setTimeout(f); return; } const g = () => { if (this.reste === g) { this.reste = null; f(); } }; this.reste = g; auRepos(g); },
  presser() { while (this.reste) this.reste(); },
  poser({ plan, air, nom }, m, calme = false) {
    if (m !== this.recu) return; // mieux est arrivé entre-temps
    const ici = etat.vue === 'arbre'; if (!ici && !calme) { this.auCalme(() => this.poser({ plan, air, nom }, m, true)); return; }
    if (ici && !monde.attente && (performance.now() - (monde.geste || 0) < 180 || monde.avant)) { setTimeout(() => this.poser({ plan, air, nom }, m), 80); return; } // pas pendant un geste
    const neuf = plan.recherche && m.fini && m.normal; // les autres écarts partaient d'un ordre moins bon
    if (m.fini && plan.recherche) { plan.recherche = false; if (m.normal) plan.normal = m.normal; retenirOrdre(plan); } else if (m.normal) plan.normal = m.normal;
    if (!m.recette) { this.finir(plan); return; }
    const { centre, S, options, tous } = plan, d = disposerUne(centre, S, { ...options, ...m.recette, ecarts: ECARTS[air.ecart], branche: brancheDe(monde.chemins, air.niveau) });
    this.auCalme(() => { // en deux temps, pour que la page n'attende jamais longtemps
      d.marques = marquesDe(d, tous); d.liaisons = plan.liaisons; if (neuf) plan.prets.clear(); plan.prets.set(nom, d); plan.ebauche = null;
      if (plan === planCourant && airDuMoment().nom === nom) replacer(monde.kVise() <= monde.kTout * 1.05); this.finir(plan);
    });
  },
  finir(plan) { if (plan === planCourant) $('#ordre').hidden = !plan.recherche; if (!this.demande) { clearTimeout(this.repos); this.repos = setTimeout(() => this.fermer(), 20000); } }, // plus rien à ranger : il rend sa mémoire
  fermer() { if (this.ouvrier) this.ouvrier.terminate(); this.ouvrier = this.gens = null; },
  oublier() { // la famille a changé : l'ordre trouvé sert encore, pas les places d'avant ; on retrouve ainsi l'arbre qu'on aurait en rechargeant la page
    oublierTerrains(); this.gens = this.demande = this.recu = null; for (const { normal: d } of dispositions.values()) if (d) d.essai = { choix: d.choix, coupes: d.coupes };
  },
};
Rangement.ouvrir(); // il lit son programme pendant que les données arrivent
function poursuivre() { // ce qui manque encore à l'arbre du moment : cet écart-ci, ou la fin du rangement
  const plan = planCourant; $('#ordre').hidden = !plan?.recherche; if (plan && (plan.recherche || !plan.prets.has(airDuMoment().nom))) Rangement.demander(plan, airDuMoment());
}
// L'ordre trouvé est gardé dans ce navigateur, sans aucun nom : la fois suivante, l'arbre s'ouvre déjà rangé.
const empreinte = (ids) => { let h = 5381, n = 0; for (const x of ids) { h = (h + Math.imul((numeros.de.get(x) ?? 0) + 1, 2654435761)) >>> 0; n++; } return `${n}.${h.toString(36)}`; };
const numeros = { de: new Map(), id: [], u: new Map(), signe: '' }, CLE_ORDRES = 'genealogie-ordres';
function numeroter() {
  numeros.id = [...P.keys()]; numeros.de = new Map(numeros.id.map((x, i) => [x, i])); numeros.u = new Map(F.map((u, i) => [u.id, i]));
  let h = 1; for (const u of F) for (const x of [u.pere, u.mere, ...u.enfants, null]) h = (Math.imul(h, 31) + (numeros.de.get(x) ?? -1) + 2) >>> 0; numeros.signe = `2.${P.size}.${h.toString(36)}`;
}
const cleOrdre = (centre, type, S) => `${type}.${numeros.de.get(centre)}.${empreinte(S)}`;
function retenirOrdre({ centre, type, S, normal: d }) {
  if (S.size < 300) return; const m = relire(CLE_ORDRES), l = m?.signe === numeros.signe ? m.l : [], cle = cleOrdre(centre, type, S), chiffrer = (c) => c.replace(/[^~^+]+/g, (x) => numeros.de.get(x));
  retenir(CLE_ORDRES, { signe: numeros.signe, l: [...l.filter((x) => x[0] !== cle), [cle, [...d.choix].filter(([, n]) => n).map(([c, n]) => [chiffrer(c), n]), [...d.coupes].map((x) => { const i = x.indexOf(' '); return [numeros.u.get(x.slice(0, i)), numeros.de.get(x.slice(i + 1))]; })]].slice(-12) });
}
function seSouvenir(centre, type, S) {
  const m = relire(CLE_ORDRES), x = m?.signe === numeros.signe && m.l.find((q) => q[0] === cleOrdre(centre, type, S)); if (!x) return null;
  return { choix: new Map(x[1].map(([c, n]) => [c.replace(/\d+/g, (i) => numeros.id[i]), n])), coupes: new Set(x[2].map(([u, e]) => `${F[u].id} ${numeros.id[e]}`)) };
}
/* Faire venir des personnes que le réglage laisse de côté, avec tout le chemin qui mène à elles. */
function faireVenir(ids, chemin = true) {
  const plus = new Set(etat.plus); for (const id of ids) { plus.add(id); const l = chemin && id !== etat.moi && lien(etat.moi, id); if (l) for (const x of [...l.chemin, ...(l.communs || [])]) plus.add(x); }
  etat.plus = plus;
}
function rendreVisibles(ids) {
  ids = ids.filter((x) => P.has(x)); const manquent = () => ids.filter((x) => !monde.d.pos.has(x));
  if (monde.d && manquent().some((x) => !planCourant.tous.has(x))) demasquer(manquent());
  if (!monde.d || manquent().some((x) => !planCourant.tous.has(x))) planter(...genreVue(), false);
  const m = manquent(); if (!m.length) return;
  if (m.length > 150) regler('jusque', PALIERS.find((an) => !an || m.every((x) => yDe(P.get(x)) >= an))); else { faireVenir(m); replacer(false); }
}
// Aller au bout d'un pointillé : on s'y rend sans lâcher la personne choisie ni son chemin, un cercle dit où regarder.
function allerVers(id) {
  const g = monde.d.pos.get(id); if (!g) { choisir(id); return; }
  monde.aller(monde.cadre([g.x + g.w / 2 - 1, g.y + g.h / 2 - 1, g.x + g.w / 2 + 1, g.y + g.h / 2 + 1], Math.max(0.6, Math.min(1.05, monde.v.k))), 800); monde.signaler(id); if (petit()) volet(false);
}
function suivreMarque(m) {
  if (m.type === 'ailleurs') { if (m.ids.length > 1 && m.but === m.ids[0]) { choisir(P.get(m.but).parents.find((x) => monde.d.pos.has(x)), { suivre: false }); monde.vers([etat.choisi, ...m.ids], 800, 1.05); } else if (etat.choisi && (m.ids.includes(etat.choisi) || monde.trace?.has(m.but))) allerVers(m.but); else { choisir(m.but, { suivre: false }); allerVers(m.but); } return; }
  if (monde.v.k < 0.5) { monde.vers(m.ids.filter((x) => monde.d.pos.has(x)).concat(m.but || []).slice(0, 1), 700, 0.9); return; } // de loin, on s'approche d'abord
  const tous = planCourant.tous, neufs = new Set(), cache = (x) => x && tous.has(x) && !monde.d.pos.has(x);
  let rang = m.type === 'bas' ? m.ids : m.ids.flatMap((x) => P.get(x).parents).filter(cache); // quatre générations de plus, puis de nouvelles marques
  if (m.type === 'haut') for (let g = 0; g < 4 && rang.length; g++) { rang.forEach((x) => neufs.add(x)); rang = rang.flatMap((x) => P.get(x).parents).filter((x) => cache(x) && !neufs.has(x)); } else rang.forEach((x) => neufs.add(x));
  for (const x of neufs) for (const y of [...enfantsDe(x), ...P.get(x).unions.map((u) => conjointDe(u, x))]) if (cache(y)) neufs.add(y);
  const base = m.type === 'haut' ? m.ids[0] : P.get(m.ids[0]).parents.find((x) => monde.d.pos.has(x)); faireVenir(neufs, false); replacer(false, base); monde.vers([base, ...neufs], 800, 0.95, base);
}
const sansAjouts = () => gensDepuis(planCourant.centre, limiteDe(planCourant.type), [], planCourant.tous, VUE.voir.some(estLimiteParente)), ajoutes = () => (etat.plus.size && limite() && monde.d ? monde.d.pos.size - sansAjouts().size : 0);
function refermer() { const S = sansAjouts(); etat.plus = new Set(); if (etat.choisi && !S.has(etat.choisi)) eteindre(); replacer(monde.kVise() <= monde.kTout * 1.05); }
function replacer(entier, ici0 = null) { // autre écart ou autres branches : la personne choisie, sinon la plus proche du centre, ne bouge pas à l'écran
  const d = disposition(etat.type, etat.racine), ici = etat.vue === 'arbre', { x, y, k } = monde.v; if (d === monde.d) { poursuivre(); return false; }
  if (monde.attente && !d.ebauche) { monde.arriver(d, () => { legende(); marges(); }); titrer(); poursuivre(); return true; } // l'arbre qu'on attendait ; la légende dit ce qu'on y voit
  const la = monde.attente?.ancien || monde.d, ancre = ici0 || (etat.choisi && (monde.attente ? la.pos.has(etat.choisi) : visible(etat.choisi)) ? etat.choisi : entier ? null : d3.least([...la.pos.values()].filter((g) => d.pos.has(g.id)), (g) => Math.hypot(x + (g.x + g.w / 2) * k - monde.l / 2, y + (g.y + g.h / 2) * k - monde.h / 2))?.id);
  const n = monde.d.pos.size; montrerArbre(d, ici, ancre); if (!ancre) monde.tout(ici ? 700 : 0); if (d.pos.size !== n) remplir(); titrer(); poursuivre(); return true;
}
function titreDeVue() {
  const id = etat.racine, qui = id && nomComplet(id);
  if (etat.type === 'ancetres' && limiteGens()) return titreVue();
  return etat.type === 'choix' || (etat.type === 'tout' && filtre()) ? titreVue() : etat.type === 'tout' ? 'Toute la famille' : etat.type === 'branche' ? `Branche ${de(qui)}` : etat.type === 'ancetres' ? (id === MOI ? 'Mes ancêtres' : `Ancêtres ${de(qui)}`) : `Descendants ${de(qui)}`;
}
const auSurvol = (z) => { for (const e of $$('h2, p', $(z))) e.title = e.textContent.trim(); }; // coupé par la place : entier au survol
function titrer() {
  const d = monde.d, b = bornesReelles(d.pos), n = d.rangs.length;
  $('#titre').textContent = titreDeVue();
  const compte = d.pos.size - (d.liaisons?.size ? [...d.liaisons].filter((id) => d.pos.has(id)).length : 0), total = filtre() ? P.size : planCourant.tous.size, palier = limiteDe(etat.type), replie = palier && planCourant.S.size < planCourant.tous.size; // les lignées d'avant ce palier s'arrêtent à une marque
  $('#sous').innerHTML = `<span class="compte">${pluriel(compte, 'personne')}${total > compte ? ` sur ${nombre(total)}` : ''}, </span>${replie ? `<button type="button" data-deplier-lignees title="Les déplier">lignées d’avant ${palier} repliées</button>` : `${pluriel(n, 'génération')} dessinée${n > 1 ? 's' : ''}${b ? `, depuis ${html(b.minLabel)}` : ''}`}`; auSurvol('.sujet');
}
function bornesReelles(pos) {
  let min = Infinity, minLabel = '', max = -Infinity, maxLabel = '';
  for (const id of pos.keys()) { const p = P.get(id); for (const [an, s] of [[p.ne, neCourt(p)], [p.mort, mortCourt(p)]]) if (an != null) { if (an < min) { min = an; minLabel = s; } if (an > max) { max = an; maxLabel = s; } } }
  return min < Infinity ? { minAn: min, maxAn: max, minLabel, maxLabel } : null;
}
function montrer(vue) {
  if (vue === 'arbre' && etat.vue !== vue) { rattraper(); Rangement.presser(); } // l'arbre est à jour avant de paraître
  const avant = etat.vue; etat.vue = document.body.dataset.vue = vue; if (avant !== vue && petit()) volet(false); if (vue !== 'lien') { etat.ficheLien = false; $('#lien').classList.remove('cote'); } window.Affichage?.suivre(); for (const v of ['noms', 'vies', 'stats', 'lien', 'preuves', 'admin']) { const s = $(`#${v}`); if (s) s.hidden = vue !== v; } window.LaCarte?.passage(avant, vue); window.Ancetres?.passage(avant, vue); window.Epoque?.passage(avant, vue); bulle.hidden = bulle2.hidden = true; $('#marques').hidden = true; boutons(); peindreVues(); if (vue === 'arbre') monde.demander();
}
function tracer(id) { // les personnes du chemin qui mène de « moi » à celle-ci
  return id !== etat.moi ? CheminsVue.trace(id) : null; // tous les chemins, le plus court à part (chemins-vue.js)
}
function eclairer() {
  monde.apercu = false; // « apercu » : on ne fait que survoler, les légendes et les titres ne bougent pas
  monde.choisi = etat.choisi; monde.nom = etat.nom; monde.seul = etat.seul; monde.repere = calculerReperes(); monde.trace = etat.choisi ? CheminsVue.choisi(etat.choisi) || tracer(etat.choisi) || new Set([etat.choisi]) : null; monde.demander();
}
const proches = (id) => { const p = P.get(id); return [id, ...p.parents, ...p.unions.map((u) => conjointDe(u, id)), ...enfantsDe(id)].filter((x) => x && monde.d.pos.has(x)); };
const visible = (id) => { const g = monde.d.pos.get(id), { x, y, k } = monde.v; return g && x + g.x * k > 8 && x + (g.x + g.w) * k < monde.l - 8 && y + g.y * k > monde.marges.h && y + (g.y + g.h) * k < monde.h - monde.marges.b; };

/* Choisir une personne éclaire le chemin qui nous relie à elle et éteint le reste. */
function choisir(id, { suivre = true, anime = true } = {}) {
  if (!P.has(id)) return;
  if (etat.vue === 'carte') { demasquer([id]); return LaCarte.choisir(id); }
  if (etat.vue === 'lien' && !suivre) return ficheLien(id); // « Ouvrir la fiche » : sans quitter la page
  if (Ancetres.ici()) { demasquer([id]); return Ancetres.choisir(id); }
  if (etat.vue !== 'arbre') { montrer('arbre'); monde.mesurer(); }
  if (!monde.d?.pos.has(id)) rendreVisibles([id]);
  etat.choisi = id; etat.nom = null; bulle.hidden = true; eclairer(); remplir(); boutons(); ecrire();
  if (petit() || COUCHE.matches) marges(); if (suivre || !visible(id)) monde.vers(proches(id), anime ? 750 : 0, petit() ? 0.85 : 1.05, id);
}
function nommer(nom, seul = false, fiche = null) { // toute la famille, ou seulement ceux qui portent exactement ce nom
  carteChoisie = fiche;
  if (etat.vue === 'carte') { const l = gensDuNom(nom, seul).map((p) => p.id); if (!l.some((id) => gensMontres().has(id))) demasquer(l); etat.nom = nom; etat.seul = seul && maisonDe(nom).length > 1; etat.choisi = null; LaCarte.nommer(); eclairer(); remplir(); boutons(); ecrire(); return; }
  if (Ancetres.ici()) { const l = gensDuNom(nom, seul).map((p) => p.id); if (l.every(masque)) demasquer(l); etat.nom = nom; etat.seul = seul && maisonDe(nom).length > 1; etat.choisi = null; Ancetres.nommer(); eclairer(); remplir(); boutons(); ecrire(); return; }
  if (etat.vue !== 'arbre') { montrer('arbre'); monde.mesurer(); }
  if (![...monde.d.pos.keys()].some((id) => porteNom(P.get(id), nom, seul))) rendreVisibles(gensDuNom(nom, seul).map((p) => p.id));
  etat.nom = nom; etat.seul = seul && maisonDe(nom).length > 1; etat.choisi = null; eclairer(); remplir(); boutons(); ecrire(); monde.vers([...monde.d.pos.keys()].filter((id) => porteNom(P.get(id), nom, seul)), 750, 0.8);
}
// Tout refermer : la personne, le nom, et sur la carte le lieu ou la maison. Pour un seul pas en arrière : reculer(), dans liens.js.
const toutRefermer = () => { const lieu = etat.vue === 'carte' && LaCarte.refermer(); return eteindre() || lieu; };
function eteindre() { if (etat.vue === 'lien' && etat.ficheLien) { ficheLien(null); return true; } if (!etat.choisi && !etat.nom) return false; etat.choisi = etat.nom = null; PageAncetres.fermer(); eclairer(); remplir(); boutons(); ecrire(); return true; }
// Une branche, des ancêtres ou des descendants : c'est un filtre (vues.js). « Tout le monde » les retire tous.
function ouvrir(type, id = null) {
  if (id === etat.moi && surAncetres() && ['ancetres', 'descendants'].includes(type)) { choisirPortee(type[0]); return; } // l'éventail le montre déjà ici
  const prepare = () => { if (!['carte', 'ancetres'].includes(etat.vue)) montrer('arbre'); monde.mesurer(); etat.choisi = etat.nom = null; }; // après avoir noté la vue qu'on quitte
  if (type === 'tout') toutAfficher({ prepare }); else montrerSeulement({ branche: 'b', ancetres: 'a', descendants: 'd' }[type], id, { prepare });
}
function accueil() { volet(false); if (etat.type === 'tout' && !filtre() && monde.d) { if (!['carte', 'ancetres'].includes(etat.vue)) montrer('arbre'); eteindre(); if (etat.vue === 'ancetres') Ancetres.toutVoir(); marges(); monde.mesurer(); monde.tout(700); ecrire(); } else ouvrir('tout'); }
function colorer(niveau) {
  const tenu = document.activeElement?.matches?.('[data-niveau]') ? document.activeElement.closest('[id]')?.id : null; // le clavier reste sur la bande redessinée
  etat.niveau = etat.voulu = monde.niveau = niveau; try { localStorage.setItem('genealogie-niveau', niveau); } catch {}
  monde.demander(); if (etat.vue === 'arbre' || etat.vue === 'ancetres') remplir(); else if (etat.vue === 'noms') montrerNoms(); else if (etat.vue === 'vies') montrerVies(); else if (etat.vue === 'stats') montrerStats(); coupes(); recadrer(true); peindreVues();
  if (tenu) $(`#${tenu} [data-niveau="${niveau}"]`)?.focus({ preventScroll: true });
}
function coupes() { $$('.coupes').forEach((e) => { if (e.firstElementChild) majBande(e); else e.innerHTML = bandeCoupes(); }); } // les boutons restent en place : le clavier n'y perd pas sa position
const CLE_LEGENDE = 'genealogie-legende';

/* La légende : chaque teinte, le nom de l'ancêtre qu'elle suit, et la possibilité d'en choisir une autre. */
function entreesEventail() { // dans l'éventail, une branche est une place : chacune compte les siennes ; les premières cases, au milieu, ne sont d'aucune
  const n = etat.niveau, { haut, jusqu } = comptesEventail(), l = [...placesAncetres(etat.moi, n)], compte = compteurDeBranche(rangsFigure('a', etat.moi).suite, haut), ordre = (a, b) => (a.c < b.c ? 1 : -1);
  const parChemin = new Map(l.map(([c, id]) => [c, id])), deux = (c) => ['p', 'm'].map((x) => parChemin.get(c + x)).filter(Boolean).map(nomComplet).join(' et ');
  return {
    branches: l.filter(([c]) => c.length === n).map(([c, id]) => ({ c, id, t: nomComplet(id), n: n <= jusqu ? compte(id, jusqu - n) : 0, mot: 'ancêtre' })).sort(ordre),
    communs: l.filter(([c]) => c.length < n).map(([c, id]) => ({ c, id, t: deux(c), n: null })).filter((x) => x.t).sort((a, b) => a.c.length - b.c.length || ordre(a, b)),
  };
}
function entreesLegende(parmi = null, eventail = false) {
  if (eventail) return entreesEventail();
  const parChemin = new Map([...directs].map(([id, c]) => [c, id])), communs = new Map();
  const compter = (gens) => { if (!parmi && !descendance) return gens.size; let n = 0; for (const x of gens) if ((!parmi || parmi.has(x)) && !monde.chemins.get(x)?.des) n++; return n; };
  for (const [id, { c, des }] of monde.chemins) if (!des && c != null && c.length < etat.niveau && (!parmi || parmi.has(id))) communs.set(c, (communs.get(c) || 0) + 1);
  const deux = (c) => ['p', 'm'].map((x) => parChemin.get(c + x)).filter(Boolean).map(nomComplet).join(' et ');
  return { branches: branchesDe(etat.niveau).map(({ id, c, gens }) => ({ c, id, t: nomComplet(id), n: compter(gens) })), communs: [...communs].filter(([c]) => c).sort((a, b) => a[0].length - b[0].length || (a[0] < b[0] ? 1 : -1)).map(([c, n]) => ({ c, n, id: parChemin.get(c), t: deux(c) })).filter((x) => x.t) };
}
const pastille = (e) => `<label class="teinte" title="Changer cette couleur"><input type="color" data-teinte="${e.c}" value="${hexa(teinte(e.c, etat.niveau, monde.sombre))}" aria-label="Couleur ${html(de(e.t))}"></label>`;
let communsOuverts = false;
function blocLegende(court, parmi = null, eventail = false) {
  if (etat.niveau > 4) return legendeGroupee(court, parmi, eventail);
  const { branches, communs } = entreesLegende(parmi, eventail), rang = rangeeLegende;
  return `<ul>${branches.map(rang).join('')}</ul>${court && communs.length ? `<button type="button" class="cestmoi" data-communs>Et ${communs.length} teintes pour les descendants de deux d’entre eux</button>` : communs.length ? `<ul class="communs"><li>Descendants des deux</li>${communs.map(rang).join('')}</ul>` : ''}`;
}
/* « Ses descendants » et « Les deux » : ceux d'en bas prennent la couleur des enfants, comme dans l'éventail. */
let descendance = null; // couleursDescendance de qui regarde, quand elle est montrée
function teindreDescendance() {
  if (descendance) for (const id of descendance.des.keys()) delete monde.chemins.get(id)?.des;
  const k = etat.moi && porteeVue(); descendance = k === 'd' || k === 'ad' ? couleursDescendance(etat.moi) : null;
  if (descendance) for (const [id, l] of descendance.des) { const x = monde.chemins.get(id); if (x) x.des = l; }
  if (etat.moi) coupes();
}
const enfantsColores = (parmi = null) => (descendance?.enfants || []).map((id, i) => { let n = 0; for (const [x, l] of descendance.des) if ((!parmi || parmi.has(x)) && l.some(([k]) => k.branche === i)) n++; return { id, n, c: rgba(teinteDescendance({ branche: i }, descendance.nb, 1, monde.sombre)) }; }).filter((e) => e.n);
function legendeDescendants(parmi) {
  const l = enfantsColores(parmi); if (!l.length) return '';
  return `<ul>${l.map((e) => `<li><i class="teinte" style="background:${e.c}"></i><button type="button" data-enfant="${e.id}" title="Voir ${html(nomComplet(e.id))}">${html(nomComplet(e.id))}</button><small title="${pluriel(e.n, 'personne')}">${nombre(e.n)}</small></li>`).join('')}</ul>`;
}
// La légende des couleurs, pour l'arbre et la carte : les ancêtres, les descendants, ou les deux en deux groupes courts.
function legendeCouleurs(court, parmi = null) {
  if (!descendance) return blocLegende(court, parmi);
  const bas = legendeDescendants(parmi); if (porteeVue() === 'd') return bas;
  return `<p class="lg-partie">${dit('Mes ancêtres', 'Ses ancêtres')}</p>${blocLegende(court, parmi)}${bas ? `<p class="lg-partie">${dit('Mes descendants', 'Ses descendants')}</p>${bas}` : ''}`;
}
const motCouleurs = () => (seulsDescendants() ? (descendance?.enfants.length === 0 ? '' : parQuelDescendant()) : parQui());

// Sur l'arbre seulement, et seulement quand il y en a : qui tient de deux branches, et qui revient auprès de son conjoint.
const codesArbre = () => (monde.d ? `${[...monde.d.pos.keys()].some((id) => melange(monde.chemins.get(id), etat.niveau)) ? '<span><i class="k4"></i>De deux branches</span>' : ''}${monde.d.marques?.some((m) => m.double) ? '<span><i class="k5"></i>Dessiné aussi ailleurs</span>' : ''}` : '');
const codeLegende = '<div class="code"><span><i class="k1"></i>Ancêtre direct</span><span><i class="k2"></i>Même sang</span><span><i class="k3"></i>Par alliance</span></div>';
let legendeOuverte = true;
function legende() {
  window.legendeCarte?.(); window.Ancetres?.legende();
  const z = $('#legende'), defile = $('.lg-liste', z)?.scrollTop || 0; z.hidden = !etat.moi; if (z.hidden) return;
  z.classList.toggle('pliee', !legendeOuverte); z.classList.toggle('large', etat.niveau > 4);
  const parmi = filtre() || monde.opt.jusque ? monde.d?.pos : null;
  z.innerHTML = `${titreLegende(legendeOuverte)}${legendeOuverte ? `<div class="dedans"><div class="lg-liste">${legendeCouleurs(etat.niveau > 2 && !communsOuverts, parmi)}</div>${codeLegende.replace('</div>', `${codesArbre()}</div>`)}</div>` : ''}`;
  document.documentElement.style.setProperty('--pied', petit() ? '20px' : `${z.offsetHeight + 28}px`); if (defile) $('.lg-liste', z).scrollTop = defile;
}
const revenants = () => { const t = placesDans('a', etat.moi); return t.places > t.personnes; };
const bandeLegende = () => `<div class="legende bande">${porteeEventail() === 'd' && !doublonsActifs() ? '' : titreLegende(null, doublonsActifs() ? 'doublons' : '')}${doublonsActifs() ? `<h3>Chaque couleur dit combien de fois quelqu’un paraît dans l’éventail.</h3>${legendeDoublons(Math.min(Ancetres.gensIci('page'), rangsFigure('a', etat.moi).rangs.length))}` : porteeEventail() === 'd' ? '' : `<h3>Chaque couleur suit ${dit('un de vos ancêtres', `un ancêtre ${html(de(prenomDe(etat.moi)))}`)}. Touchez une pastille pour la changer.${revenants() ? ' Le nombre compte les ancêtres de la branche à chacune de leurs apparitions.' : ''}</h3>${blocLegende(undefined, null, true)}`}${window.Ancetres?.legendeDesc?.() || ''}${porteeEventail() === 'd' || doublonsActifs() ? '' : codeLegende}</div>`;
function recadrer(deplacer = false) { const pres = monde.d && monde.kVise() <= monde.kTout * 1.05; legende(); marges(); const fait = deplacer && monde.d && (etat.vue === 'arbre' ? replacer(pres) : plusTard('replacer')); monde.mesurer(); if (pres && !fait && etat.vue === 'arbre') monde.tout(300); } // la légende prend sa place en bas, l'arbre lui laisse la sienne
function teindre(c, v) { if (v) COULEURS_PERSO[c] = v; else for (const k in COULEURS_PERSO) delete COULEURS_PERSO[k]; oublierNuances(); retenir('genealogie-couleurs', v ? { ...relire('genealogie-couleurs'), [c]: v } : {}); monde.demander(); }
const retenir = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); } catch {} }, relire = (cle) => { try { return JSON.parse(localStorage.getItem(cle)); } catch { return null; } };
const repeindre = () => { legende(); if (etat.vue === 'noms') montrerNoms(); else if (etat.vue === 'vies') montrerVies(); else if (etat.vue === 'stats') montrerStats(); else if (etat.vue === 'arbre' || etat.vue === 'ancetres') remplir(); peindreVues(); };
document.addEventListener('input', (e) => { const c = e.target.dataset?.teinte; if (c) teindre(c, e.target.value); });
document.addEventListener('change', (e) => { if (e.target.dataset?.teinte) repeindre(); });
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-suivre],[data-plier],[data-communs],[data-enfant]'); if (!b) return; const x = b.dataset;
  if (x.enfant) { choisir(x.enfant); return; }
  if ('communs' in x) { communsOuverts = true; recadrer(); return; }
  if (x.suivre) { if (etat.type === 'branche' && etat.racine === x.suivre) accueil(); else ouvrir('branche', x.suivre); } else { legendeOuverte = !legendeOuverte; retenir(CLE_LEGENDE, legendeOuverte); recadrer(); }
});
{ let vu = null; document.addEventListener('pointerover', (e) => { // passer sur un nom de la légende éclaire sa branche
  if (e.pointerType !== 'mouse') return;
  const z = e.target.closest?.('[data-suivre],[data-enfant]'), id = z?.dataset.suivre || z?.dataset.enfant || null; if (id === vu) return; vu = id; if (id && !etat.choisi) { monde.apercu = true; monde.trace = null; monde.nom = null; monde.repere = z.dataset.enfant ? gensDescendants(id) : gensDeBranche(id); monde.demander(); } else eclairer();
}); }

/* ---------- Volets : qui, apparence, vu depuis ---------- */

const VOLETS = { 'p-qui': '#b-qui', 'p-apparence': '#b-apparence', depuis: '#b-depuis' };
function fermerVolets(sauf) { for (const [v, b] of Object.entries(VOLETS)) if (v !== sauf) { $(`#${v}`).hidden = true; $(b).setAttribute('aria-expanded', 'false'); } }
function basculer(v) {
  fermerVolets(v); const z = $(`#${v}`); z.hidden = !z.hidden; $(VOLETS[v]).setAttribute('aria-expanded', !z.hidden); if (z.hidden) return;
  if (v === 'depuis') peindreDepuis(); else Affichage.peindre();
}
document.addEventListener('pointerdown', (e) => { if (!e.target.closest(`.volet,.menu,.voile-menu,${Object.values(VOLETS).join(',')}`)) fermerVolets(); });
function regler(k, v) {
  monde.opt[k] = v; retenir('genealogie-affichage', { ...relire('genealogie-affichage'), [k]: v }); /* ce seul réglage : ceux d’un lien ne sont pas les vôtres */
  if (k === 'particule') { AVEC_PARTICULE = v; bulle.dataset.cle = ''; document.dispatchEvent(new CustomEvent('genealogie:affichage')); if (monde.d) { titrer(); boutons(); remplir(); } if (etat.vue === 'noms') montrerNoms(); else if (etat.vue === 'vies') montrerVies(); else if (etat.vue === 'stats') montrerStats(); }
  if (k === 'jusque') { etat.plus = new Set(); if (etat.choisi && etat.vue === 'arbre') faireVenir([etat.choisi]); peindreVues(); boutons(); if (etat.vue === 'noms') montrerNoms(); else if (etat.vue === 'vies') montrerVies(); else if (etat.vue === 'stats') montrerStats(); else if (etat.vue === 'ancetres') document.dispatchEvent(new CustomEvent('genealogie:affichage')); ecrire(); }
  recadrer(k === 'ecart' || k === 'jusque'); monde.demander();
}
function peindreDepuis() {
  const moi = etat.moi, p = moi && P.get(moi), siens = p ? [...p.parents, ...p.parents.flatMap((x) => P.get(x).parents), ...(p.famille?.enfants || []), ...enfantsDe(moi)] : [], idees = [...new Set([MOI, etat.choisi, ...siens])].filter((x) => x && x !== moi).slice(0, 8);
  $('#depuis').innerHTML = `<p>${moi ? 'L’arbre, les couleurs et les liens partent de cette personne.' : 'Choisissez de qui partiront l’arbre, les couleurs et les liens.'}</p><div class="champ"><input id="q-depuis" type="search" autocomplete="off" placeholder="${moi ? 'Choisir quelqu’un d’autre' : 'Choisir une personne'}" aria-label="Voir l’arbre depuis une autre personne"><div class="choix" hidden></div></div>${idees.map((x) => ligne(x, x === MOI ? 'Vous' : undefined)).join('')}<p class="qui-suis-je">${MOI ? `Vous êtes ${html(nomComplet(MOI))}. <button type="button" class="cestmoi" data-qui>Changer</button>` : 'Vous êtes dans l’arbre ? <button type="button" class="cestmoi" data-qui>Dites qui vous êtes</button>'}</p>${moi ? '<button type="button" class="cestmoi" data-personne title="Voir la famille sans partir de quelqu’un">Retirer la vue</button>' : ''}`;
  completer($('#q-depuis'), $('#q-depuis + .choix'), regarderDepuis); if (!petit()) $('#q-depuis').focus();
}
$('#depuis').addEventListener('click', (e) => { if (e.target.closest('[data-qui]')) { demanderQui(); return; } if (e.target.closest('[data-personne]')) { fermerVolets(); if (MOI) jeSuis(null); else regarderDepuis(null); $('#b-depuis').focus({ preventScroll: true }); return; } const b = e.target.closest('.pers'); if (b) regarderDepuis(b.dataset.id); });
$('#b-depuis').onclick = () => { if (pret) basculer('depuis'); };
document.addEventListener('click', (e) => { const b = e.target.closest('[data-niveau]'); if (!b) return; if (b.getAttribute('aria-disabled') === 'true') signaler(b.title); else colorer(+b.dataset.niveau); });

$('#z-plus').onclick = () => monde.grossir(1.8); $('#z-moins').onclick = () => monde.grossir(1 / 1.8);
$('#z-moi').onclick = () => { if (etat.moi) choisir(etat.moi); };
$('#b-vide').onclick = () => monde.tout(600);
// La biographie et les adresses d'une personne, quand on les a écrites.
const blocBiographie = (p) => `${p.biographie ? `<h3 data-champ="biographie">Biographie</h3>${p.biographie.split(/\n\s*\n/).map((x) => `<p class="vie1 bio">${typo(x)}</p>`).join('')}` : ''}${p.adresses.length ? `<h3 data-champ="adresses">${p.adresses.length > 1 ? 'Adresses' : 'Adresse'}</h3><ul class="siens">${p.adresses.map((a) => `<li>${html([a.adresse, a.lieu].filter(Boolean).join(', '))}${a.date ? ` <small>${html(a.date)}</small>` : ''}${a.note ? `<span>${typo(a.note)}</span>` : ''}</li>`).join('')}</ul>` : ''}`;

// Un vrai lien : un clic simple reste dans la page, Cmd ou Ctrl ouvre un autre onglet.
const surLien = (sel, agir) => { $(sel).onclick = (e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); if (pret) agir(); }; };
$('#b-tout').onclick = () => { if (pret) accueil(); }; surLien('#b-accueil', () => accueil());

/* ---------- Colonne : les branches, ou la personne choisie ---------- */

const ligne = (id, sous) => {
  const p = P.get(id), info = [Titres.doux(id), sous !== undefined ? sous : html(annees(p).replace(/^†$/, ''))].filter(Boolean).join(', ');
  const label = p.nom ? `<b>${html(nomAffiche(p.nom))}${p.prenom ? ` <span>${html(prenomAffiche(p))}</span>` : ''}</b>` : `<b>${html(p.prenom || p.id)}</b>`;
  return `<button type="button" class="pers" data-id="${id}" style="--c:${couleurDe(id)}">${portrait(p, couleurDe(id))}<span class="t">${label}${info ? `<i>${info}</i>` : ''}</span></button>`;
};
const liste = (t, ids) => (ids.length ? `<h3 data-panneau="famille">${t}</h3>${ids.map((x) => ligne(x)).join('')}` : '');

function remplir() {
  if (!pret || (etat.vue === 'arbre' && !monde.d)) return;
  const d = contenu.scrollTop, avant = contenu.dataset.etat, ici = etat.choisi ? `p${etat.choisi}` : etat.nom ? `n${chefDe(etat.nom)}` : window.Epoque?.ouvert() && etat.vue === 'arbre' ? 'epoque' : etat.vue === 'ancetres' ? 'ancetres' : modeCelebres() ? 'celebres' : 'branches';
  contenu.innerHTML = etat.choisi ? colonnePersonne(etat.choisi) : etat.nom ? colonneNom(etat.nom, etat.seul) : etat.vue === 'carte' ? LaCarte.colonne() : etat.vue === 'ancetres' ? Ancetres.colonne() : window.Epoque?.ouvert() ? Epoque.colonne() : modeCelebres() ? colonneCelebres() : colonneBranches(); contenu.dataset.etat = ici; if (etat.vue === 'carte') LaCarte.completer(); else if (Ancetres.ici()) Ancetres.completer(); ajusterSuites(contenu); contenu.scrollTop = avant === ici ? d : 0;
}
function colonneBranches() {
  const bs = branchesDe(etat.niveau), max = P.size, attendu = 2 ** etat.niveau;
  const noms = [...d3.rollup([...monde.d.pos.keys()].filter((id) => P.get(id).nom), (v) => v.length, (id) => chefDe(P.get(id).nom))].sort((a, b) => b[1] - a[1] || cleTriNom(a[0]).localeCompare(cleTriNom(b[0]), 'fr'));
  const k = descendance && porteeVue(), bande = (attr, on, c, t, s, n) => `<button type="button" class="branche" ${attr} aria-pressed="${on}"><i style="background:${c}"></i><span class="t"><b>${t}</b><small>${s}</small></span><em>${nombre(n)}</em><s style="width:${(100 * n / max).toFixed(1)}%;background:${c}"></s></button>`;
  let precedent = '';
  const familles = `<h3>Familles dans cet arbre</h3><div class="nuage">${noms.slice(0, 40).map(([nom, n]) => `<button type="button" data-nom="${html(nom)}" aria-pressed="${etat.nom != null && chefDe(etat.nom) === nom}">${html(nomAffiche(nom))} <small>${n}</small></button>`).join('')}</div>${noms.length > 40 ? '<button type="button" class="cestmoi" data-tousnoms>Voir toutes les familles</button>' : ''}`;
  if (!etat.moi) return `<div class="chapeau avec-vue"><h2>La famille</h2><p>Touchez une personne pour ouvrir sa fiche.</p><button type="button" class="fort large choisir-vue" data-depuis>Choisir une vue</button></div>${Anniversaires.bloc()}${appelVip()}${familles}`;
  return `${Anniversaires.bloc()}<div class="chapeau"><h2>Branches</h2><p>${k === 'd' ? 'Touchez un enfant pour ouvrir sa fiche.' : 'Touchez une branche pour n’afficher qu’elle.'}</p></div>${appelVip()}
    ${bande('data-tout', etat.type === 'tout', 'var(--texte)', 'Tout le monde', 'Les deux côtés, reliés', P.size)}
    ${k === 'd' ? '' : bs.map(({ id, c, gens }) => { const t = c[0] !== precedent ? `<h3>${c[0] === 'p' ? 'Côté père' : 'Côté mère'}</h3>` : ''; precedent = c[0]; return t + bande(`data-branche="${id}"`, etat.type === 'branche' && etat.racine === id, couleur(c), html(nomComplet(id)), html(P.get(id).ne != null || P.get(id).mort != null ? annees(P.get(id)) : maj(lien(etat.moi, id).court)), k ? [...gens].filter((x) => !monde.chemins.get(x)?.des).length : gens.size); }).join('')}
    ${k && descendance.enfants.length ? `<h3>${dit('Vos enfants et leurs descendants', 'Par enfant')}</h3>${enfantsColores().map((e) => bande(`data-enfant="${e.id}"`, etat.choisi === e.id, e.c, html(nomComplet(e.id)), html(annees(P.get(e.id))), e.n)).join('')}` : ''}
    ${k !== 'd' && bs.length < attendu ? `<p class="note">${attendu - bs.length} ${COUPES[etat.niveau - 1][2]} restent à retrouver.</p>` : ''}
    ${familles}`;
}

// En haut du panneau : le pas d'avant, nommé, et une croix qui ferme tout. Ouvert depuis le dessin, il n'y a rien derrière : un seul bouton ferme.
const chevron = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg>', croix = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"/></svg>';
function retour() {
  const pas = filIci().at(-1), liste = listeIci();
  if (!pas || pas.mot === liste) return `<button type="button" class="fermer" ${pas ? 'data-reculer' : 'data-fermer'}>${chevron}<span>${html(liste)}</span></button>`;
  return `<div class="haut-panneau"><button type="button" class="reculer" data-reculer>${chevron}<span>${html(pas.mot)}</span></button><button type="button" class="tout-fermer" data-fermer aria-label="Fermer">${croix}</button></div>`;
}
const faitsListe = (l) => { const x = l.filter(([, v]) => v); return x.length ? `<dl class="fiche">${x.map(([k, v, champ]) => `<div${champ ? ` data-champ="${champ}"` : ''}><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''; };
const choixMaison = (nom, seul) => { const m = maisonDe(nom); return m.length < 2 ? '' : `<div class="puces maison" role="group" aria-label="Toute la famille ou un seul nom"><button type="button" data-maison="${html(m[0])}" aria-pressed="${!seul}">Toute la famille <small>${nombre(gensDuNom(nom).length)}</small></button>${m.map((n) => `<button type="button" data-seul="${html(n)}" aria-pressed="${seul && n === nom}">${html(nomAffiche(n))} <small>${nombre((parNom.get(n) || []).length)}</small></button>`).join('')}</div>`; };
function colonneNom(nom, seul = false) {
  const f = faitsNom(seul ? nom : chefDe(nom), seul), metiers = [...new Set(f.gens.map((p) => p.metier).filter(Boolean))], liens = f.directs.length ? f.directs : f.proche ? [f.proche] : [], autres = f.gens.filter((p) => !liens.includes(p));
  const titre = seul ? nom : chefDe(nom), recit = blocHistoire(nom, { seul, titre }), travaux = metiers.slice(0, 5).map((m) => html(m)).join('<br>');
  return `${retour()}<div class="qui nom">${ecu(titre)}<div><h2>${html(nomAffiche(titre))}</h2><p class="role">${pluriel(f.gens.length, 'personne')}${periode(f) ? `, de ${periode(f)}` : ''}</p></div></div>${choixMaison(nom, seul)}${recit}${blocArmes(titre, nom)}${window.Maisons?.famille(f.gens.map((p) => p.id)) || ''}${recit ? '<h3 class="dans-arbre">Dans l’arbre</h3>' : ''}
    ${faitsListe([['Lieux', f.lieux.slice(0, 4).map(([l, n]) => `<span data-lieu="${html(l)}">${html(l)}</span> <small>${n}</small>`).join(', ')], ['Métiers', recit ? '' : travaux], ['Vie la plus longue', f.doyen ? `${html(prenomDe(f.doyen.p.id))}, ${f.doyen.a} ans` : ''], ['Prénoms', d3.rollups(f.gens.filter((p) => p.prenom), (v) => v.length, (p) => p.prenom.split(' ')[0]).sort((a, b) => b[1] - a[1]).filter((x) => x[1] > 1).slice(0, 4).map(([p, n]) => `${html(p)} <small>${n}</small>`).join(', ')]])}${recit && travaux ? `<details><summary>Métiers relevés</summary><p class="vie1">${travaux}</p></details>` : ''}
    ${(() => { const n = f.gens.filter((p) => planCourant?.tous.has(p.id) && !monde.d.pos.has(p.id)).length; return n ? `<p class="note">${n > 1 ? `${nombre(n)} personnes de ce nom sont plus anciennes et ne sont pas dessinées.` : 'Une personne de ce nom est plus ancienne et n’est pas dessinée.'} <button type="button" class="cestmoi" data-venir>${n > 1 ? 'Les montrer' : 'La montrer'}</button></p>` : ''; })()}
    ${liens.length ? `<h3>${f.directs.length ? `${dit('Vos ancêtres', 'Ses ancêtres')} de ce nom` : 'La personne la plus proche'}</h3>${liens.map((p) => ligne(p.id, `${html(maj(p.id === etat.moi ? dit('vous', prenomDe(p.id)) : lien(etat.moi, p.id) ? relation(lien(etat.moi, p.id)) : ''))}${annees(p) ? `, ${html(annees(p))}` : ''}`)).join('')}` : ''}
    ${autres.length ? `<h3>${liens.length ? 'Les autres' : 'Tous'}</h3>${autres.map((p) => ligne(p.id)).join('')}` : ''}`;
}
function preuveDuLien(id) { // de proche en proche : chaque pas de parent à enfant, et la meilleure preuve qui l'établit
  const l = id !== etat.moi && lien(etat.moi, id); if (!l) return '';
  const pas = l.chemin.slice(1).map((b, i) => {
    const a = l.chemin[i], enfant = P.get(a).parents.includes(b) ? a : P.get(b).parents.includes(a) ? b : null, u = enfant ? P.get(enfant).famille : unionEntre(a, b) || P.get(a).famille;
    const pr = (enfant ? preuvesFiliation(enfant) : trierPreuves((u?.sources || []).map((s) => ({ ...s, type: typeDe(s.url), piece: pieceDe(s) }))))[0], conf = enfant ? [u?.confiance, P.get(enfant).confiance] : [u?.confiance], doute = conf.includes('possible') ? 'à confirmer' : conf.includes('probable') || !pr || pr.type === 'arbre' ? 'probable' : 'sûr'; // un arbre en ligne seul ne suffit jamais à être sûr
    const quoi = enfant === a ? `${prenomDe(b)} est ${P.get(b).sexe === 'F' ? 'la mère' : 'le père'} ${de(prenomDe(a))}` : enfant === b ? `${prenomDe(b)} est ${P.get(b).sexe === 'F' ? 'la fille' : P.get(b).sexe === 'M' ? 'le fils' : 'l’enfant'} ${de(prenomDe(a))}` : `${prenomDe(b)} est ${P.get(b).sexe === 'F' ? 'l’épouse' : 'le conjoint'} ${de(prenomDe(a))}`;
    return `<li style="--c:${couleurDe(b)}"><button type="button" class="q" data-id="${b}">${html(quoi)}</button><span class="sur ${doute === 'sûr' ? '' : 'doute'}">${doute}</span>${pr ? `<button type="button" class="par" ${pr.piece ? `data-piece="${html(pr.piece.id)}"` : 'disabled'}>${picto(pr.type)}${TYPES[pr.type]}</button>${pr.dit ? `<p>${html(ditDe(pr))}</p>` : ''}` : '<span class="par">Aucune preuve notée</span>'}</li>`;
  });
  return `<h3>Comment on sait que ${dit('vous êtes liés', `${html(prenomDe(etat.moi))} et ${html(prenomDe(id))} sont liés`)}</h3><ol class="chaine">${pas.join('')}</ol>`;
}
// La même personne, sur une autre vue : l'arbre la fait venir, la carte doit connaître ses lieux, l'éventail n'a que des ancêtres. Les filtres restent en place.
const voirDans = (vue, id) => !hors(id) && (vue === 'arbre' || (vue === 'carte' ? Boolean(window.LaCarte?.aSurCarte(id)) : id !== etat.moi && directs.has(id) && !Ancetres.ici()));
function allerVoir(vue, id) {
  if (petit()) volet(false); if (vue === 'arbre') { montrer('arbre'); marges(); monde.mesurer(); choisir(id, { anime: false }); return; }
  etat.choisi = id; etat.nom = null; eclairer(); if (vue === 'stats') PageAncetres.venir(); else { montrer(vue); remplir(); boutons(); ecrire(); }
}
const AILLEURS = [['arbre', 'Voir sur l’arbre'], ['carte', 'Voir sur la carte'], ['stats', 'Voir dans les éventails']];
// Les boutons d'une fiche, rangés par ce qu'on cherche : où la voir, sa parenté, ce qu'on en garde. Les autres pages ajoutent les leurs au bon rang (« data-rang »).
function actesPersonne(id) {
  const p = P.get(id), nd = compterDescendants(id), na = compterAncetres(id), deja = (t) => etat.racine === id && etat.type === t;
  const acte = (a, t, n) => `<button type="button" ${a}>${t}${n ? ` <small>${typeof n === 'number' ? nombre(n) : n}</small>` : ''}</button>`, personnes = (sens, n) => (n && placesDans(sens, id).places > n ? `${nombre(n)} personne${n > 1 ? 's' : ''}` : n);
  const rangs = [
    ['voir', 'Où voir cette personne', [...AILLEURS.filter(([v]) => v !== etat.vue && voirDans(v, id)).map(([v, t]) => acte(`data-ailleurs="${v}"`, t)), p.nom && acte(`class="sa-famille" data-nom="${html(p.nom)}"`, 'Voir sa famille')]],
    ['parente', 'Sa parenté', [na && !deja('ancetres') && !(id === etat.moi && surAncetres() && porteeEventail() === 'a') && acte('data-sens="ancetres"', 'Ancêtres', personnes('a', na)), nd && !deja('descendants') && acte('data-sens="descendants"', 'Descendants', personnes('d', nd)), etat.moi && id !== etat.moi && acte('data-lier', `Lien avec ${estMoi() ? 'moi' : html(prenomDe(etat.moi))}`), id !== etat.moi && acte('data-moi', 'Voir l’arbre depuis ici')]],
    ['garder', 'Garder ou envoyer', [acte(`data-imprimer="${html(id)}"`, 'Imprimer…'), acte('data-copier-lien', 'Copier le lien')]],
  ];
  return `<div class="actes rangs">${rangs.map(([r, t, l]) => `<div role="group" aria-label="${t}" data-rang="${r}">${l.filter(Boolean).join('')}</div>`).join('')}</div>`;
}
const versFamille = (nom, quoi, classe = '') => (nom && quoi ? `<a href="/nom/${encodeURIComponent(chefDe(nom))}" class="vers-famille ${classe}" data-nom="${html(nom)}">${quoi}</a>` : '');
function colonnePersonne(id) {
  const p = P.get(id), l = id !== etat.moi && lien(etat.moi, id), age = ageExact(p), pr = preuvesDe(id);
  const fratrie = [...new Set([...(p.famille?.enfants || []), ...p.parents.flatMap(enfantsDe)])].filter((x) => x !== id && P.has(x)).sort((a, b) => yDe(P.get(a)) - yDe(P.get(b)));
  const jour = (info, an, ou) => [info?.brut ? html(maj(info.long)) : an != null ? String(an) : '', ou ? `<span data-lieu="${html(ou)}">${html(ou)}</span>` : ''].filter(Boolean).join(', ');
  const seuls = new Set(enfantsDe(id));
  const foyers = p.unions.map((u) => { const c = conjointDe(u, id), es = u.enfants.filter((e) => P.has(e)); es.forEach((e) => seuls.delete(e)); if (!c && !es.length) return ''; const quand = libelleUnion(u); return `<h3 data-union="${html(u.id)}">${c ? (u.annee || u.lieu ? 'Mariage' : 'Conjoint') : 'Enfants'}${quand ? ` <span>${quand}</span>` : ''}</h3>${c ? ligne(c) : ''}${es.length ? `<div class="enfants">${c ? `<h4>${pluriel(es.length, 'enfant')}</h4>` : ''}${es.map((e) => ligne(e)).join('')}</div>` : ''}`; }).join('');
  return `${enteteVip(id)}${retour()}
    <div class="qui${p.photo ? ' avec-photo' : ''}" style="--c:${couleurDe(id)}">${portrait(p, couleurDe(id), p.photo ? p.photoGrande || photoDe(id) : '')}<div>${p.nom ? versFamille(p.nom, ecu(p.nom), 'fiche-ecu') : ''}<button type="button" class="situer" data-situer aria-label="Voir où est cette personne" title="Voir où est cette personne"><svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="4.5"/><circle cx="8" cy="8" r="1"/><path d="M8 1v3M8 12v3M1 8h3M12 8h3"/></svg></button><h2>${versFamille(p.nom, html(nomAffiche(p.nom))) || html(p.prenom || p.id)}${p.nom && p.prenom ? ` <span>${html(prenomAffiche(p))}</span>` : ''}</h2>${Titres.fiche(id)}${etat.moi ? `<p class="role">${id === etat.moi ? dit('C’est vous', 'L’arbre part d’ici') : l ? html(maj(relation(l))) : 'Lien non établi'}</p>` : ''}</div></div>${p.nom && ficheDe(p.nom) ? '<button type="button" class="cestmoi" data-histoire>Origine du nom</button>' : ''}
    ${motCommun(id, l) ? `<p class="commun">${motCommun(id, l, (x) => `<button type="button" data-id="${html(x)}">${html(nomComplet(x))}</button>`)}</p>` : ''}
    ${CheminsVue.bloc(id) || ((noms) => (noms ? `<h3>Lignée</h3>${noms}` : ''))(blocLignees(id, l, true))}
    ${p.celebre ? `<p class="celebre" data-bloc="celebre">${html(p.celebre)}</p>${detailsVip(id)}` : ''}
    ${faitsListe([[p.sexe === 'F' ? 'Née' : p.sexe === 'M' ? 'Né' : 'Naissance', jour(p.neInfo, p.ne, p.lieu), 'naissance'], [p.sexe === 'F' ? 'Morte' : p.sexe === 'M' ? 'Mort' : 'Décès', jour(p.mortInfo, p.mort, p.lieuMort) ? `${jour(p.mortInfo, p.mort, p.lieuMort)}${age != null ? ` <small class="age">à ${age} ans</small>` : ''}` : estDecede(p) ? 'Date inconnue' : '', 'deces'], ['Prénoms', p.prenoms && p.prenoms !== p.prenom ? html(p.prenoms) : '', 'prenoms'], ['Métier', p.metier && !p.celebre ? html(maj(p.metier)) : p.metier ? html(maj(p.metier)) : '', 'metier']])}
    ${armesPersonne(p.nom)}
    ${blocBiographie(p)}
    ${blocRaison(id)}${blocVies(id)}${window.Maisons?.bloc(id) || ''}
    ${actesPersonne(id)}
    ${liste('Parents', p.parents)}${foyers}${liste(p.parents.length ? 'Frères et sœurs' : 'Fratrie probable', fratrie)}
    ${p.notes ? `<h3 data-champ="notes">Notes</h3><p class="vie1">${html(p.notes)}</p>` : ''}
    ${p.confiance !== 'sure' ? `<p class="avert" data-panneau="sources">${p.confiance === 'possible' ? 'Rattachement à confirmer.' : 'Rattachement probable, sans acte qui le prouve entièrement.'}</p>` : ''}
    ${preuveDuLien(id)}
    ${pr.length ? `<h3 data-panneau="sources">Preuves <span>${pr.length}</span></h3><div class="liste-preuves">${pr.slice(0, 6).map(cartePreuve).join('')}${pr.length > 6 ? `<details><summary>Voir les ${pr.length - 6} autres</summary>${pr.slice(6).map(cartePreuve).join('')}</details>` : ''}</div>` : '<h3 data-panneau="sources">Preuves</h3><p class="note">Aucune preuve notée pour l’instant.</p>'}${CheminsVue.blocSang(id)}`;
}

// « Voir où est cette personne » : sur la page où l'on est, sans en changer.
function situer(id) {
  volet(false); if (Ancetres.ici()) { Ancetres.situer(); return; } if (etat.vue === 'carte') { LaCarte.situer(id); return; }
  if (!monde.d.pos.has(id)) rendreVisibles([id]); monde.vers(proches(id), 700, 1.05, id);
}
function eclat(x, y) { // un cercle se referme sur l'endroit, puis s'en va
  $('.eclat')?.remove(); const e = Object.assign(document.createElement('i'), { className: 'eclat', ariaHidden: 'true' }); e.style.left = `${x}px`; e.style.top = `${y}px`; document.body.append(e); setTimeout(() => e.remove(), 1600);
}

contenu.addEventListener('click', (e) => {
  const b = e.target.closest('button, .vers-famille'); if (!b) return; const id = etat.choisi, x = b.dataset;
  if (b.href) { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); } // un vrai lien : il s'ouvre aussi dans un autre onglet
  if ('fermer' in x) toutRefermer(); else if ('reculer' in x) reculer();
  else if ('tout' in x) accueil();
  else if (x.branche) { volet(false); etat.type === 'branche' && etat.racine === x.branche ? accueil() : ouvrir('branche', x.branche); }
  else if ('tousnoms' in x) montrerNoms();
  else if ('depuis' in x) basculer('depuis');
  else if ('venir' in x) { const n = etat.nom, seul = etat.seul; rendreVisibles(gensDuNom(n, seul).map((p) => p.id)); nommer(n, seul); }
  else if ('situer' in x) etat.vue === 'lien' ? allerVoir('arbre', id) : situer(id);
  else if (x.ailleurs) allerVoir(x.ailleurs, id);
  else if (x.sens) ouvrir(x.sens, id);
  else if ('lier' in x) montrerLien(etat.moi, id);
  else if ('moi' in x) regarderDepuis(id);
  else if ('sesAncetres' in x) PetitsGestes.ancetresDe(id);
  else if (x.maison) nommer(x.maison); else if (x.seul) nommer(x.seul, true);
  else if (x.lire) montrerVies(x.lire);
  else if ('histoire' in x) { const n = P.get(id).nom; nommer(n, false, n); if (petit()) volet(true); }
  else if (x.carte) { carteChoisie = x.carte; remplir(); $(`[data-carte="${CSS.escape(x.carte)}"]`, contenu)?.focus({ preventScroll: true }); }
  else if ('suite' in x) { const plie = b.previousElementSibling.classList.toggle('plie'); b.setAttribute('aria-expanded', !plie); b.textContent = plie ? 'Lire la suite' : 'Replier'; }
  else if (x.nom) etat.nom && chefDe(etat.nom) === chefDe(x.nom) ? eteindre() : nommer(x.nom);
  else if (x.id) etat.vue === 'lien' ? ficheLien(x.id) : choisir(x.id);
});
let apercu = null; // survoler un nom l'éclaire sans rien changer d'autre
function survolerNom(e) {
  if (e.pointerType !== 'mouse' || !monde.d) return; const b = e.type === 'pointerleave' ? null : e.target.closest('[data-nom],[data-seul],[data-maison]'), nom = b?.dataset.nom || b?.dataset.seul || b?.dataset.maison || null, cle = b?.dataset.seul ? `=${nom}` : nom;
  if (cle === apercu) return; apercu = cle; if (nom && !etat.choisi) { monde.apercu = true; monde.nom = nom; monde.seul = Boolean(b.dataset.seul); monde.trace = null; monde.demander(); } else eclairer();
}
contenu.addEventListener('pointerover', survolerNom); contenu.addEventListener('pointerleave', survolerNom);

// La colonne s'élargit en tirant son bord ; un double-clic lui rend sa largeur.
const largeurColonne = (l) => { const v = Math.round(Math.max(290, Math.min(l, innerWidth * 0.6, 760))); document.documentElement.style.setProperty('--colonne', `${v}px`); $('#tirer').setAttribute('aria-valuenow', v); return v; };
{ const t = $('#tirer'); let actif = false, v = 360;
  t.addEventListener('pointerdown', (e) => { actif = true; t.setPointerCapture(e.pointerId); document.body.classList.add('tire'); e.preventDefault(); });
  t.addEventListener('pointermove', (e) => { if (actif) v = largeurColonne(innerWidth - e.clientX); });
  const fin = () => { if (!actif) return; actif = false; document.body.classList.remove('tire'); retenir('genealogie-colonne', v); }; t.addEventListener('pointerup', fin); t.addEventListener('pointercancel', fin);
  t.addEventListener('dblclick', () => { v = largeurColonne(360); retenir('genealogie-colonne', v); });
  t.addEventListener('keydown', (e) => { const d = { ArrowLeft: 24, ArrowRight: -24 }[e.key]; if (d) { e.preventDefault(); e.stopPropagation(); v = largeurColonne($('#cote').offsetWidth + d); retenir('genealogie-colonne', v); } }); }
document.addEventListener('click', (e) => { const b = e.target.closest('[data-piece]'); if (b) ouvrirPiece(b.dataset.piece); });
$('#visionneuse').addEventListener('click', (e) => { const v = e.currentTarget; if (e.target === v || e.target.closest('[data-clore]')) { v.close(); return; } const b = e.target.closest('.pers'); if (b) { v.close(); choisir(b.dataset.id); } });
$('#preuves').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const x = b.dataset; if (x.type) { filtrePreuves = x.type; montrerPreuves(); if (b.className === 'plus') $('#preuves').scrollTop = 0; } else if (x.reperer) { reperer(x.reperer); voirReperes(); } else if (x.id) choisir(x.id); });
$('#preuves').addEventListener('input', (e) => { if (e.target.id !== 'q-preuves') return; texteePreuves = e.target.value; montrerPreuves(); });
$('#preuves').addEventListener('change', (e) => { if (e.target.id === 'c-copie') { avecCopie = e.target.checked; montrerPreuves(); } });

/* Sur téléphone, la colonne devient un volet en bas de l'écran : on le tire, ou on touche sa poignée. */
function volet(h) { cote.classList.toggle('haut', h); $('#poignee').setAttribute('aria-expanded', h); $('#poignee').setAttribute('aria-label', h ? 'Réduire le panneau' : 'Agrandir le panneau'); if (!h && petit()) contenu.scrollTop = 0; }
const hauteurVolet = () => parseFloat(getComputedStyle(cote).minHeight) || 0; // replié
$('#poignee').onclick = () => volet(!cote.classList.contains('haut'));
contenu.addEventListener('click', (e) => { if (petit() && !cote.classList.contains('haut') && !e.target.closest('button,label,summary')) volet(true); });
{ let d = null;
  cote.addEventListener('touchstart', (e) => {
    const haut = cote.classList.contains('haut'), poignee = Boolean(e.target.closest('#poignee')); d = null;
    if (petit() && e.touches.length === 1 && (!haut || poignee || contenu.scrollTop <= 0)) d = { y: e.touches[0].clientY, h: cote.offsetHeight, t: e.timeStamp, retenu: haut && !poignee, actif: false };
  }, { passive: true });
  cote.addEventListener('touchmove', (e) => {
    if (!d) return; const dy = e.touches[0].clientY - d.y;
    if (!d.actif) { if (Math.abs(dy) < 6) return; if (d.retenu && dy < 0) { d = null; return; } d.actif = true; cote.classList.add('glisse'); } // vers le haut dans un volet ouvert, on lit la suite
    if (e.cancelable) e.preventDefault(); d.dy = dy; cote.style.height = `${Math.max(hauteurVolet(), Math.min(d.h - dy, cote.parentElement.clientHeight * 0.92))}px`;
  }, { passive: false });
  const lacher = (e) => { if (!d?.actif) { d = null; return; } const v = d.dy / Math.max(1, e.timeStamp - d.t), h = cote.offsetHeight; cote.classList.remove('glisse'); void cote.offsetHeight; cote.style.height = ''; volet(Math.abs(v) > 0.35 ? v < 0 : h > cote.parentElement.clientHeight * 0.42); d = null; };
  cote.addEventListener('touchend', lacher); cote.addEventListener('touchcancel', lacher);
}
$('#toile').addEventListener('pointerdown', () => { clearTimeout(bulle.t); bulle.hidden = true; });
// Le clavier d'un téléphone couvre le bas de la page sans la raccourcir : les listes se règlent sur ce qui reste visible.
{ const vv = window.visualViewport, regler2 = () => { const r = document.documentElement.style; r.setProperty('--vue', `${Math.round(vv?.height || innerHeight)}px`); r.setProperty('--tete', `${$('header').offsetHeight}px`); };
  vv?.addEventListener('resize', regler2); addEventListener('resize', regler2); new ResizeObserver(regler2).observe($('header')); regler2();
  document.addEventListener('focusout', () => setTimeout(() => { if (!document.activeElement?.matches('input') && scrollY) scrollTo(0, 0); }, 80)); }

/* ---------- Lien entre deux personnes ---------- */

function article(nom) {
  if (nom.includes(' ou ')) return nom.split(' ou ').map(article).join(' ou ');
  const m = nom.match(/^(.*) de (son|sa) (.*)$/), t = m ? m[1] : nom, fem = /(fille|sœur|mère|tante|nièce|cousine|épouse|compagne|conjointe)/.test(t.split(' ')[0]);
  const defini = m || /^(père|mère|frère|sœur|mari|épouse|compagn|conjoint)/.test(t), art = defini ? (voyelle(t) ? 'l’' : fem ? 'la ' : 'le ') : fem ? 'une ' : 'un ';
  return m ? `${art}${t} ${voyelle(m[3]) ? 'de l’' : m[2] === 'sa' ? 'de la ' : 'du '}${m[3]}` : art + nom;
}
function exemplesLien() {
  const moi = etat.moi;
  if (!moi || !P.has(moi)) return [];
  const res = [], pris = new Set([moi]);
  const ajouter = (a, b) => { if (a && b && a !== b && P.has(a) && P.has(b) && !pris.has(b) && lien(a, b)) { res.push([a, b]); pris.add(b); } };
  for (const p of P.values()) {
    if (res.length >= 1) break;
    const l = p.id !== moi ? lien(moi, p.id) : null;
    if (l?.type === 'sang' && l.haut === 2 && l.bas === 2) ajouter(moi, p.id);
  }
  for (const p of P.values()) {
    if (res.length >= 2) break;
    const l = p.id !== moi ? lien(moi, p.id) : null;
    if (l?.type === 'sang' && l.haut === 3 && l.bas === 3) ajouter(moi, p.id);
  }
  for (const p of P.values()) {
    if (res.length >= 3) break;
    const l = p.id !== moi ? lien(moi, p.id) : null;
    if (l?.type === 'sang' && ((l.haut >= 3 && l.bas === 1) || (l.haut >= 4 && l.bas === 0))) ajouter(moi, p.id);
  }
  return res;
}
function montrerLien(x = etat.a, y = etat.b) {
  if (etat.ficheLien && (etat.vue !== 'lien' || (x || null) !== etat.a || (y || null) !== etat.b)) { etat.ficheLien = false; etat.choisi = null; $('#lien').classList.remove('cote'); volet(false); eclairer(); remplir(); } // une autre question : la fiche se range
  etat.a = x || null; etat.b = y || null; const meme = x && y && x === y, l = x && y && !meme ? lien(x, y) : null;
  const champ = (n, id) => `<div class="champ"><input id="l${n}" type="search" autocomplete="off" aria-label="${n === 1 ? 'Première' : 'Deuxième'} personne" value="${id ? html(nomComplet(id)) : ''}" placeholder="${n === 1 ? 'Une personne' : 'Une autre personne'}"><div class="choix" hidden></div></div>`;
  const nomA = x ? prenomDe(x) : '', nomB = y ? prenomDe(y) : '';
  const reponse = meme ? `${html(nomComplet(x))} est la même personne`
    : !l ? (x && y ? `Aucun lien établi entre ${html(nomA)} et ${html(nomB)}` : 'Comment sont-ils de la même famille ?')
    : l.nom === 'parent par alliance' ? `${html(nomA)} et ${html(nomB)} sont parents par alliance`
    : `${html(nomB)} ${l.fratrieInconnue ? 'serait' : 'est'} ${html(article(l.nom))} ${html(de(nomA))}`;
  const sous = !l ? (x && y && !meme ? 'Aucun lien documenté ne relie ces deux personnes dans les données actuelles.' : 'Choisissez deux personnes, même très éloignées.')
    : l.type === 'sang' && l.haut && l.bas && l.communs.length ? `${l.communs.length > 1 ? 'Ancêtres communs' : 'Ancêtre commun'} : ${l.communs.map((c) => `<button type="button" class="vers-qui" data-id="${html(c)}">${html(nomComplet(c))}</button>`).join(' et ')}`
    : l.fratrieInconnue ? 'Fratrie probable. Parents communs à vérifier.' : '';
  const ex = exemplesLien();
  $('#lien').innerHTML = `<div class="phrase"><div class="qui">${champ(1, x)}<span class="et">et</span>${champ(2, y)}</div><h2>${reponse}</h2><p>${sous}</p>${l ? '' : `<div class="exemples">${ex.map(([m, n]) => `<button type="button" data-ex="${m},${n}">${html(nomComplet(m))} et ${html(nomComplet(n))}</button>`).join('')}</div>`}</div>${l ? '<div class="schema"></div>' : ''}`;
  montrer('lien'); ecrire(); if (l) schema(CheminsVue.surLien(x, y, l));
  completer($('#l1'), $('#l1 + .choix'), (id) => montrerLien(id, etat.b)); completer($('#l2'), $('#l2 + .choix'), (id) => montrerLien(etat.a, id));
}
function schema(l) { // le chemin, monté puis redescendu : chaque génération est un étage
  const pts = [{ id: l.chemin[0], x: 0, n: 0 }]; const pas = 118;
  l.chemin.slice(1).forEach((id, i) => {
    const q = pts[i], a = q.id;
    const estParent = P.get(a).parents.includes(id), estEnfant = P.get(id).parents.includes(a);
    const noce = !estParent && !estEnfant && Boolean(unionEntre(a, id));
    const fratrie = !estParent && !estEnfant && !noce;
    pts.push({ id, noce, fratrie, x: q.x + (noce || fratrie ? 270 : pas), n: q.n + (noce || fratrie ? 0 : estParent ? -1 : 1) });
  });
  const autre = l.type === 'sang' && l.haut && l.bas && l.communs[1]; const i0 = pts.findIndex((q) => q.id === l.communs?.[0]);
  if (autre && i0 >= 0) for (let i = i0 + 1; i < pts.length; i++) pts[i].x += 60;
  const nMin = Math.min(...pts.map((q) => q.n)), nMax = Math.max(...pts.map((q) => q.n)), W = Math.max(...pts.map((q) => q.x)) + 214, H = (nMax - nMin) * 92 + 128, s = $('.schema'), dispo = Math.max(280, $('#lien').clientWidth - 40), z = Math.min(1, dispo / W); if (z < 0.8 && (petit() || TACTILE.matches)) { echelle(l); return; }
  const h0 = (i) => (i === i0 && autre ? 87 : 56), y = (q) => (q.n - nMin) * 92 + (autre && q.n > nMin ? 38 : 0) + (l.fratrieInconnue ? 24 : 0); let d = '', noces = '';
  pts.forEach((q, i) => { const p = pts[i - 1]; if (!p) return; const cx = (v) => v.x + 107;
    if (q.noce) { d += `M${cx(p)},${y(p) + 28}H${cx(q)}`; const u = unionEntre(p.id, q.id); const dt = u?.dateCourt || (u?.annee != null ? String(u.annee) : ''); noces += `<span class="noce" style="left:${(cx(p) + cx(q)) / 2}px;top:${y(p) + 28}px">${ANNEAUX}${html(dt)}</span>`; return; }
    if (q.fratrie) { const yh = Math.max(4, y(p) - 18); d += `M${cx(p)},${y(p)}V${yh}H${cx(q)}V${y(q)}`; return; }
    const [b, t, ib] = q.n < p.n ? [p, q, i] : [q, p, i - 1], yt = y(t) + h0(ib), yb = y(b); const but = cx(b), g = Math.min(Math.max(but, t.x + 16), t.x + 192); d += `M${g},${yt}V${(yt + yb) / 2 + 2}H${but}V${yb}`; });
  const Htotal = H + (l.fratrieInconnue ? 24 : 0);
  s.style.cssText = `width:${W * z}px;height:${Htotal * z}px`;
  s.innerHTML = `<div style="width:${W}px;height:${Htotal}px;transform:scale(${z});transform-origin:0 0;position:relative"><svg class="fils" width="${W}" height="${Htotal}"><path d="${d}"/></svg>${pts.map((q, i) => `<div class="carte${i === 0 || i === pts.length - 1 ? ' bout' : ''}" style="left:${q.x}px;top:${y(q)}px"><button type="button" class="moi1" data-id="${q.id}">${identite(q.id)}</button>${i === i0 && autre ? `<button type="button" class="uni" data-id="${autre}">${ANNEAUX}${conjointTexte(P.get(autre))}</button>` : ''}</div>`).join('')}${noces}</div>`;
}
function echelle(l) { // le même chemin sur un écran étroit : de haut en bas, une fiche par personne, et ce qui les relie
  const f = (id, m, w, x) => ({ M: m, F: w })[P.get(id).sexe] || x, i0 = l.chemin.indexOf(l.communs?.[0]), autre = l.type === 'sang' && l.haut && l.bas && l.communs[1];
  $('.schema').className = 'echelle'; $('.echelle').innerHTML = l.chemin.map((id, i) => {
    const a = l.chemin[i - 1], u = a && unionEntre(a, id), quand = u && !P.get(a).parents.includes(id) && !P.get(id).parents.includes(a) ? u.dateCourt || (u.annee != null ? String(u.annee) : '') : '';
    const pas = !a ? '' : P.get(a).parents.includes(id) ? f(id, 'son père', 'sa mère', 'son parent') : P.get(id).parents.includes(a) ? f(id, 'son fils', 'sa fille', 'son enfant') : u ? `${ANNEAUX}${f(id, 'son mari', 'sa femme', 'son conjoint')}${quand ? `, ${html(quand)}` : ''}` : f(id, 'son frère', 'sa sœur', 'même fratrie');
    return `${pas ? `<div class="haut-panneau"><span>${i - 1 === i0 && autre ? pas.replace(/^(son|sa) /, 'leur ') : pas}</span></div>` : ''}<div class="carte${i && i < l.chemin.length - 1 ? '' : ' bout'}"><button type="button" class="moi1" data-id="${id}">${identite(id)}</button>${i === i0 && autre ? `<button type="button" class="uni" data-id="${autre}">${ANNEAUX}${conjointTexte(P.get(autre))}</button>` : ''}</div>`;
  }).join('');
}
$('#lien').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || b.closest('.choix')) return; if (b.dataset.ex) montrerLien(...b.dataset.ex.split(',')); else if (b.dataset.id) ficheLien(b.dataset.id); });
// La fiche s'ouvre à côté du chemin : la page, les deux personnes et le défilement restent.
function ficheLien(id) {
  if (id && !P.has(id)) return; const z = $('#lien'), large = z.clientWidth, haut = z.scrollTop;
  etat.choisi = id; etat.nom = null; etat.ficheLien = Boolean(id); z.classList.toggle('cote', etat.ficheLien); if (!id) volet(false);
  if (z.clientWidth !== large) { montrerLien(); z.scrollTop = haut; } // le dessin se refait à la largeur qui lui reste
  eclairer(); remplir(); boutons(); ecrire();
}

/* ---------- Noms ---------- */

let parNom = new Map(), filtreNoms = '', nomOuvert = null, triNoms = 'nombre', avecHistoire = false, avecArmes = false, filtresOuverts = false, prochesNoms = null;
function construireParNom() { parNom = d3.group([...P.values()].filter((p) => p.nom).sort((a, b) => yDe(a) - yDe(b)), (p) => p.nom); }
const hors = (id) => (!gensFiltres(surAncetres()).has(id) || (monde.repere && !monde.repere.has(id)) ? ' hors' : '');
const point = (id, plus = '') => { const p = P.get(id), r = monde.chemins.get(id)?.role, pale = hors(id) || (monde.opt.personnalites && !VIP.has(id) ? ' hors' : ''); return `<button type="button" class="pt ${r === 'allie' ? 'allie' : r === 'sang' ? '' : 'droit'}${pale}" data-id="${id}" data-bulle style="--c:${couleurDe(id)}" aria-label="${html(nomComplet(id))}${annees(p) ? `, ${html(annees(p))}` : ''}"${plus}></button>`; };
// Pendant qu'on écrit dans le champ d'une page, tout change autour de lui sauf lui : le clavier du téléphone reste ouvert et ne perd pas de lettre.
function poser(s, texte) {
  const barre = s.contains(document.activeElement) && document.activeElement.type === 'search' && document.activeElement.closest('.barre'); if (!barre) { s.innerHTML = texte; return; }
  const neuf = document.createElement('div'); neuf.innerHTML = texte; const b2 = $('.barre', neuf); while (barre.previousSibling) barre.previousSibling.remove(); while (barre.nextSibling) barre.nextSibling.remove();
  barre.before(...[...b2.parentNode.childNodes].slice(0, [...b2.parentNode.childNodes].indexOf(b2))); while (b2.nextSibling) barre.parentNode.append(b2.nextSibling);
}
/* La légende de la page Noms : une colonne rangée par côté, repliée en barre quand la place manque. */
let cleOuverte = false, communsVus = null; // null : montrés d'office tant qu'ils sont peu nombreux
function colonneLegende() {
  if (!etat.moi) return '';
  const { branches, communs } = entreesLegende(), n = etat.niveau, parChemin = new Map([...directs].map(([id, c]) => [c, id])), voirCommuns = communsVus ?? communs.length <= 2;
  const qui = (id) => { const p = P.get(id); return p.nom ? `<b>${html(nomAffiche(p.nom))}</b> ${html(p.prenom || '')}` : `<b>${html(p.prenom || id)}</b>`; };
  const rang = (e, noms, sous = '', classe = '') => `<li class="${classe}">${pastille(e)}<button type="button" data-suivre="${e.id}" title="Voir sa branche dans l’arbre">${noms}${sous ? `<small>${html(sous)}</small>` : ''}</button></li>`;
  const cotes = (entrees, rendre, cle) => [['p', 'Côté paternel'], ['m', 'Côté maternel']].map(([x, titre]) => { const l = entrees.filter((e) => e.c[0] === x); return l.length ? `<div class="cle-cote"><h4 id="cle-${cle}${x}">${titre}</h4><ul aria-labelledby="cle-${cle}${x}">${l.map(rendre).join('')}</ul></div>` : ''; }).join('');
  const ancetre = (e, i, l) => rang(e, qui(e.id), n < 3 ? maj(lien(etat.moi, e.id)?.nom || '') : '', n > 2 && i && l[i - 1].c.slice(0, -1) !== e.c.slice(0, -1) ? 'couple' : ''); // un léger blanc entre deux couples
  const commun = (e) => rang(e, ['p', 'm'].map((x) => parChemin.get(e.c + x)).filter(Boolean).map((id, i) => `<span>${i ? '<i>et</i> ' : ''}${qui(id)}</span>`).join(''));
  const chevron = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>';
  if (descendance && porteeVue() === 'd') return `<div class="cle legende ouverte" role="region" aria-label="Couleurs"><div class="cle-tete"><h3>Couleurs <span>${motCouleurs()}</span></h3>${descendance.enfants.length ? '<button type="button" class="lg-bouton" data-changer>Changer</button>' : ''}</div><div class="cle-corps" id="cle-corps"><div class="cle-liste">${legendeDescendants()}</div><div role="group" aria-label="Forme des carrés">${codeLegende}</div></div></div>`;
  return `<div class="cle legende${cleOuverte ? ' ouverte' : ''}" role="region" aria-label="Couleurs">
    <div class="cle-tete"><h3>Couleurs <span>${parQui()}</span></h3><button type="button" class="cle-plier" data-cle="plier" aria-expanded="${cleOuverte}" aria-controls="cle-corps">Couleurs<span>${parQui()}</span>${chevron}</button><button type="button" class="lg-bouton" data-changer>Changer</button><div class="cle-bande" aria-hidden="true">${branches.map((e, i) => `<i${i && branches[i - 1].c[0] !== e.c[0] ? ' class="autre-cote"' : ''} style="background:${rgba(teinte(e.c, n, monde.sombre))}"></i>`).join('')}</div></div>
    <div class="cle-corps" id="cle-corps"><div class="cle-liste"><p class="cle-aide">Chaque couleur suit ${dit('un de vos ancêtres', `un ancêtre ${html(de(prenomDe(etat.moi)))}`)}. Touchez une pastille pour la changer, un nom pour voir sa branche.</p>
      ${n > 4 ? legendeGroupee(!voirCommuns) : branches.length ? `<div class="cle-cotes">${cotes(branches, ancetre, 'a')}</div>` : '<p class="cle-aide">Aucun ancêtre connu à cette génération.</p>'}
      ${communs.length && n <= 4 ? `<button type="button" class="cle-communs" data-cle="communs" aria-expanded="${voirCommuns}" aria-controls="cle-communs">Descendants des deux <small>${communs.length} ${communs.length > 1 ? 'teintes' : 'teinte'}</small>${chevron}</button><div id="cle-communs" class="cle-cotes"${voirCommuns ? '' : ' hidden'}>${cotes(communs, commun, 'c')}</div>` : ''}
      ${descendance?.enfants.length ? `<p class="cle-aide">Les descendants, à la couleur de chaque enfant :</p>${legendeDescendants()}` : ''}</div>
      <div role="group" aria-label="Forme des carrés">${codeLegende}</div></div></div>`;
}
$('#noms').addEventListener('keydown', (e) => { if (e.key === 'Escape' && cleOuverte && e.target.closest('.cle')) { cleOuverte = false; montrerNoms(); $('#noms .cle-plier').focus(); } });
// Tout le reste des filtres tient dans un menu ; ce qui est en cours se lit à côté, et s'ôte d'un geste.
function filtrerNoms(racontes, blasonnees) {
  const mis = [avecHistoire && racontes && ['histoires', 'Avec une histoire'], avecArmes && blasonnees && ['armes', 'Avec des armes']].filter(Boolean);
  const coche = (k, mot, n, oui) => (n ? `<label class="coche"><input type="checkbox" data-${k}${oui ? ' checked' : ''}><span>${mot}</span><small>${nombre(n)}</small></label>` : '');
  if (!racontes && !blasonnees) return '';
  return `<div class="f-filtrer"><button type="button" class="f-bouton" data-filtrer aria-expanded="${filtresOuverts}" aria-controls="f-menu">Filtrer${mis.length ? `<em>${mis.length}</em>` : ''}</button>${filtresOuverts ? `<div class="f-menu" id="f-menu" role="group" aria-label="Filtres">${coche('histoires', 'Avec une histoire', racontes, avecHistoire)}${coche('armes', 'Avec des armes', blasonnees, avecArmes)}</div>` : ''}</div>${mis.map(([k, t]) => `<button type="button" class="f-mis" data-oter="${k}" aria-label="Retirer le filtre : ${html(t)}" title="Retirer ce filtre">${html(t)}<span aria-hidden="true">×</span></button>`).join('')}`;
}
function fermerFiltres() { if (!filtresOuverts) return false; filtresOuverts = false; montrerNoms(); return true; }
document.addEventListener('click', (e) => { if (etat.vue === 'noms' && !e.target.closest?.('.f-filtrer, .f-mis')) fermerFiltres(); });
$('#noms').addEventListener('keydown', (e) => { if (e.key === 'Escape' && fermerFiltres()) { e.stopPropagation(); $('#noms [data-filtrer]')?.focus(); } });
function montrerNoms() {
  prochesNoms ||= new Map([...parNom.keys()].filter((n) => chefDe(n) === n).map((n) => [n, faitsNom(n).proche]));
  const s = $('#noms'), haut = s.scrollTop, mots = plat(filtreNoms).split(/\s+/).filter(Boolean);
  const hautCle = $('.cle-liste', s)?.scrollTop || 0, actif = s.contains(document.activeElement) && document.activeElement.type !== 'search' ? document.activeElement : null; // ce qui est redessiné garde sa place et le clavier
  const garde = actif && ['data-cle', 'data-ouvrir', 'data-tri', 'data-teinte', 'data-carte', 'data-histoires', 'data-armes', 'data-filtrer', 'data-oter'].filter((k) => actif.hasAttribute(k)).map((k) => `[${k}="${CSS.escape(actif.getAttribute(k))}"]`)[0];
  const actifs = gensFiltres();
  const tous = [...parNom.keys()].filter((n) => chefDe(n) === n).map((nom) => ({ nom, gens: gensDuNom(nom).filter((p) => actifs.has(p.id)) })).filter((x) => x.gens.length).map(({ nom, gens }) => { const an = d3.extent(gens.map((p) => p.ne ?? p.mort).filter((x) => x != null)); return { nom, gens, an, lieu: d3.greatest(d3.rollup(gens.filter((p) => p.lieu), (v) => v.length, (p) => p.lieu), (x) => x[1])?.[0] }; });
  const cleTri = { nombre: (a, b) => b.gens.length - a.gens.length || cleTriNom(a.nom).localeCompare(cleTriNom(b.nom), 'fr'), nom: (a, b) => plat(cleTriNom(a.nom)).localeCompare(plat(cleTriNom(b.nom)), 'fr'), ancien: (a, b) => (a.an[0] ?? 9999) - (b.an[0] ?? 9999) }[triNoms];
  const racontes = tous.filter((x) => ficheDe(x.nom)).length;
  const blasonnees = tous.filter((x) => armesDe(x.nom).length).length;
  const vus = tous.filter((x) => (!avecHistoire || !racontes || ficheDe(x.nom)) && (!avecArmes || !blasonnees || armesDe(x.nom).length) && (!monde.opt.personnalites || x.gens.some((p) => VIP.has(p.id))) && (!monde.repere || x.gens.some((p) => monde.repere.has(p.id))) && mots.every((m) => plat(`${maisonDe(x.nom).join(' ')} ${x.gens.map((p) => p.lieu).join(' ')}`).includes(m))).sort(cleTri);
  const rangee = (famille) => {
    const { nom, gens, an, lieu: l } = famille;
    const ouvert = nomOuvert === nom, dit1 = accrocheDe(nom);
    const autres = maisonDe(nom).length > 1 ? `et ${maisonDe(nom).slice(1, 3).map(nomAffiche).join(', ')}${maisonDe(nom).length > 3 ? ' …' : ''}` : '';
    const info = [an[0] != null ? (an[0] === an[1] ? an[0] : `de ${an[0]} à ${an[1]}`) : '', l || ''].filter(Boolean).join(', ') || 'Dates inconnues', via = lienAvecNom({ proche: prochesNoms.get(nom) });
    return `<li class="${ouvert ? 'ouvert' : ''}"><button type="button" class="rang" data-ouvrir="${html(nom)}" aria-expanded="${ouvert}"><b title="${html([nomAffiche(nom), autres].filter(Boolean).join(' '))}">${ecu(nom, 'petit')}<span class="nm">${html(nomAffiche(nom))}${autres ? ` <small>${html(autres)}</small>` : ''}</span></b><span class="info" title="${html(info)}">${html(info)}</span><span class="info via" title="${html(via)}">${html(via)}</span><em>${nombre(gens.length)}</em></button><div class="points">${gens.map((p) => point(p.id)).join('')}</div>${dit1 ? `<p class="accroche" data-raconter="${html(nom)}">${dit1}</p>` : ''}${ouvert ? `<div class="detail"><button type="button" class="fort" data-voir="${html(nom)}">Voir ${maisonDe(nom).length > 1 ? 'toute la famille ' : ''}dans l’arbre</button>${maisonDe(nom).length > 1 ? `<div class="puces maison"><span>Ou un seul nom</span>${maisonDe(nom).map((n) => `<button type="button" data-voir="${html(n)}" data-exact>${html(nomAffiche(n))} <small>${nombre(parNom.get(n).length)}</small></button>`).join('')}</div>` : ''}${blocHistoire(nom, { page: true })}<div class="grille-pers">${gens.map((p) => ligne(p.id, [!etat.moi ? '' : p.id === etat.moi ? dit('Vous', '') : html(maj(lien(etat.moi, p.id)?.nom || 'lien non établi')), html(annees(p))].filter(Boolean).join(', '))).join('')}</div></div>` : ''}</li>`;
  };
  poser(s, `<div class="page page-noms"><div class="entete"><div><h2>${pluriel(tous.length, 'famille')}</h2><p>Un carré par personne, dans l’ordre des naissances.${etat.moi ? ` Sous chaque nom, la personne par qui il ${estMoi() ? 'vous touche' : `touche ${html(prenomDe(etat.moi))}`}.` : ''}</p></div></div>
    ${colonneLegende()}
    <div class="barre"><input type="search" id="q-noms" placeholder="Un nom ou un lieu" aria-label="Filtrer les familles" value="${html(filtreNoms)}"><div class="groupe" role="group" aria-label="Trier">${[['nombre', 'Les plus nombreux', 'Nombre'], ['nom', 'De A à Z', 'A à Z'], ['ancien', 'Les plus anciens', 'Anciens']].map(([k, t, court]) => `<button type="button" data-tri="${k}" aria-pressed="${triNoms === k}" aria-label="${t}"><span class="long">${t}</span><span class="court">${court}</span></button>`).join('')}</div>${filtrerNoms(racontes, blasonnees)}</div>
    <ul class="noms">${vus.map(rangee).join('')}</ul>${vus.length ? '' : '<p class="note">Aucune famille ne correspond.</p>'}</div>`);
  montrer('noms'); ecrire(); s.scrollTop = haut; if ($('.cle-liste', s)) $('.cle-liste', s).scrollTop = hautCle; if (garde) $(garde, s)?.focus({ preventScroll: true });
}
$('#noms').addEventListener('input', (e) => { if (e.target.id !== 'q-noms') return; filtreNoms = e.target.value; montrerNoms(); });
$('#noms').addEventListener('change', (e) => { const x = e.target.dataset; if ('histoires' in x) avecHistoire = e.target.checked; else if ('armes' in x) avecArmes = e.target.checked; else return; montrerNoms(); });
$('#noms').addEventListener('click', (e) => { const dit1 = e.target.closest('[data-raconter]'); if (dit1) { if (!getSelection().toString()) { nomOuvert = nomOuvert === dit1.dataset.raconter ? null : dit1.dataset.raconter; montrerNoms(); } return; } let b = e.target.closest('button'); if (!b && TACTILE.matches) b = e.target.closest('.points')?.querySelector('.pt'); if (!b) return; const x = b.dataset; if (x.suivre) cleOuverte = false; if ('filtrer' in x) { filtresOuverts = !filtresOuverts; montrerNoms(); } else if (x.oter) { if (x.oter === 'histoires') avecHistoire = false; else if (x.oter === 'armes') avecArmes = false; montrerNoms(); } else if (x.cle) { if (x.cle === 'plier') cleOuverte = !cleOuverte; else communsVus = b.getAttribute('aria-expanded') !== 'true'; montrerNoms(); } else if (x.tri) { triNoms = x.tri; montrerNoms(); } else if (x.carte) { carteChoisie = x.carte; montrerNoms(); } else if (x.voir) nommer(x.voir, 'exact' in x); else if (x.id && TACTILE.matches && b.classList.contains('pt')) { const n = chefDe(P.get(x.id).nom); if (nomOuvert !== n) { nomOuvert = n; montrerNoms(); } } else if (x.id) choisir(x.id); // un carré est trop petit pour un doigt : il ouvre la liste des noms
    else if (x.ouvrir) { nomOuvert = nomOuvert === x.ouvrir ? null : x.ouvrir; montrerNoms(); } });

/* ---------- Mes statistiques ---------- */

// La page suit l'éventail : ses ancêtres (et ses cousins), ses descendants, ou les deux.
function calculerStats(moi) {
  const portee = porteeEventail(), direct = ancetres(moi), autour = gensAutour(), actifs = portee === 'd' ? autour : gensFiltres(true), limite = Boolean(monde.opt.jusque || pucesVues().some((t) => !estC(t)) || VUE.sans.length);
  const bas = new Set([moi]); for (const x of bas) for (const e of enfantsDe(x)) bas.add(e);
  const descendants = [...bas].slice(1), vusBas = descendants.filter((id) => autour.has(id));
  const { haut, bas: gardeBas, jusqu } = comptesEventail(), montant = rangsFigure('a', moi).rangs, descendant = rangsFigure('d', moi).rangs;
  const st = { portee, direct, actifs, limite, descendants, vusBas, profondeur: montant.length, profondeurBas: descendant.length, places: compterPlaces(montant, haut, jusqu), toutes: compterPlaces(montant).places, placesBas: compterPlaces(descendant, gardeBas), toutesBas: compterPlaces(descendant).places };
  st.generationsBas = descendant.map((r, i) => ({ g: i + 1, n: compterPlaces([r], gardeBas).places })).filter((x) => x.n);
  // Une personne compte à la génération la plus proche où elle paraît ; les places qu'elle reprend plus loin sont « en double ».
  if (portee !== 'd') st.generations = nouveauxParGeneration(montant.slice(0, Math.min(10, jusqu)), haut).map(({ places, nouveaux }, i) => ({ g: i + 1, places, n: nouveaux, doubles: places - nouveaux, sur: 2 ** (i + 1) - (places - nouveaux) }));
  return st;
}
const FAMILLES = [[2, 2, 'Cousins germains', 'Les mêmes grands-parents'], [3, 3, 'Cousins issus de germains', 'Les mêmes arrière-grands-parents'], [2, 1, 'Oncles et tantes', 'Frères et sœurs des parents'], [3, 1, 'Grands-oncles et grands-tantes', 'Frères et sœurs des grands-parents'], [3, 2, 'Cousins germains des parents', 'Oncles et tantes à la mode de Bretagne']];
// Les ancêtres en demi-disque : chaque couronne est une génération, le gris reste à trouver.
const COURONNES = [62, 60, 60, 96, 92, 104, 20, 16], CREUX_EVENTAIL = 66, BORD_EVENTAIL = CREUX_EVENTAIL + d3.sum(COURONNES);
// Les couronnes pour n générations, dans le même demi-disque. À huit, celles d'origine ; en dessous elles s'élargissent, au-delà d'autres s'ajoutent, de plus en plus fines.
// Rend les bords, du centre vers l'extérieur, et ce que grossissent les mots.
const septLarge = () => (typeof Titres !== 'undefined' && Titres.actif()) || (typeof monde !== 'undefined' && Boolean(monde.opt?.blasons)); // un titre ou un blason : il faut la place d'écrire le nom à côté
function couronnesDe(n, large = septLarge()) {
  // Septième couronne : deux lignes lisibles en se rapprochant, sans agrandir l’éventail.
  const l = d3.range(1, n + 1).map((g) => g === 7 && large ? 76 : COURONNES[g - 1] ?? 16 * 0.93 ** (g - 8)), r0 = CREUX_EVENTAIL * Math.min(1.5, Math.sqrt(Math.max(1, (BORD_EVENTAIL - CREUX_EVENTAIL) / d3.sum(l)))), s = (BORD_EVENTAIL - r0) / d3.sum(l);
  return { bords: l.reduce((t, x) => [...t, t.at(-1) + x * s], [r0]), f: s < 1 ? Math.max(0.85, s) : Math.min(2, s) };
}
const encreSur = ([r, g, b]) => (0.299 * r + 0.587 * g + 0.114 * b > 140 ? '#101214' : '#fff'); // l'encre qui se lit sur cette couleur
/* ---------- Les doublons : la couleur dit combien de fois quelqu'un paraît ---------- */
const doublonsActifs = () => Boolean(monde.opt.doublons && porteeEventail() !== 'd'); // ne sert que sur Ancêtres
// Un gris pour une seule fois, puis une rampe d'une seule teinte, de clarté régulière : lisible sans voir les couleurs.
const RAMPES_FOIS = { clair: [[0.915, 0.004, 260], [0.77, 0.1, 245], [0.67, 0.13, 250], [0.57, 0.16, 256], [0.46, 0.17, 262], [0.33, 0.12, 266]], sombre: [[0.33, 0.006, 260], [0.43, 0.09, 262], [0.53, 0.14, 259], [0.65, 0.14, 252], [0.77, 0.11, 242], [0.9, 0.06, 225]] };
const teintesFois = () => RAMPES_FOIS[monde.sombre ? 'sombre' : 'clair'].map(([L, C, h]) => deOklch(L, C, h));
let foisGardees = null; // recompté seulement quand la personne, les données ou les générations montrées changent
function foisJusqua(n) { const g = foisGardees; if (g?.moi === etat.moi && g.de === P && g.n === n) return g.fois; const fois = foisParPersonne(rangsFigure('a', etat.moi).rangs, n); foisGardees = { moi: etat.moi, de: P, n, fois }; return fois; }
const motFois = (k) => (k > 1 ? `Apparaît ${nombre(k)} fois` : 'Apparaît une seule fois');
function legendeDoublons(n) {
  const { paliers, personnes, plusieurs } = bilanFois(foisJusqua(n), comptesEventail().haut), t = teintesFois();
  return `<div class="legende-fois"><ul>${PALIERS_FOIS.map(([, mot], i) => (paliers[i] ? `<li><i style="background:${rgba(t[i])}"></i><span>${mot}</span><b>${nombre(paliers[i])}</b></li>` : '')).join('')}</ul><p><b>${nombre(personnes)} ${personnes > 1 ? 'personnes différentes' : 'personne différente'}</b>${plusieurs ? `, dont ${nombre(plusieurs)} ${plusieurs > 1 ? 'apparaissent' : 'apparaît'} plusieurs fois` : ', chacune une seule fois'}, sur ${pluriel(n, 'génération')}.</p></div>`;
}
const coupeMot = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const ajuste = (mot, place, max, min = 8.5) => { const t = Math.max(min, Math.min(max, place / (mot.length * 0.56))); return { t, mot: coupeMot(mot, Math.max(3, Math.floor(place / (t * 0.54)))) }; }; // plus petit avant d'être coupé
// La largeur d'un mot, pour un corps de 1. genre : 't' un titre, vrai le gras, faux le reste.
const REGLE_MOTS = document.createElement('canvas').getContext('2d'), largeursMots = new Map();
function largeurMot(s, genre = false) { const k = `${genre === 't' ? '~' : genre ? '*' : ''}${s}`; let w = largeursMots.get(k); if (w == null) { REGLE_MOTS.font = genre === 't' ? `italic 600 100px ${Titres.police()}` : `${genre ? 600 : 400} 100px Geist, ui-sans-serif, system-ui, sans-serif`; w = REGLE_MOTS.measureText(s).width / 100; largeursMots.set(k, w); } return w; }
document.fonts?.ready.then(() => { largeursMots.clear(); coeurs.clear(); });
const enDeux = (nom) => { const m = nom.split(' '), l = d3.range(1, m.length).map((i) => [m.slice(0, i).join(' '), m.slice(i).join(' ')]).filter(([a]) => !/^(de|du|des|la|le|les|d’|d')( la)?$/i.test(a)); if (!l.length && nom.includes('-')) { const h = nom.split('-'); for (let i = 1; i < h.length; i++) l.push([`${h.slice(0, i).join('-')}-`, h.slice(i).join('-')]); } return d3.least(l, ([a, b]) => Math.max(largeurMot(a, true), largeurMot(b, true))) || null; }; // un nom long, coupé à l'endroit le plus égal
// Ce qu'on écrit dans une case, et où : le même calcul pour la page (SVG) et pour la toile (ancetres.js).
// Le long de l'arc jusqu'aux arrière-grands-parents (« d » : l'écart au milieu de la couronne), le long du rayon ensuite (« d » : l'écart à la ligne du milieu).
// Le nom et le blason, quand on le demande, y sont toujours : jamais les armes ni le prénom sans le nom ; puis le prénom et le titre, s'il reste de la place.
// La maison : un rond au bout extérieur de la case, aussi grand qu'elle le permet. Trop petit pour une image, ce sera un petit toit.
function placeMaison(id, g, ri, re) {
  if (!monde.opt.maisons || !Maisons.pour(id)) return 0;
  return Math.min([0, 30, 28, 26, 22, 20, 18, 13][g] || 7, re * Math.PI / 2 ** g * 0.9, g < 8 ? (re - ri) * 0.45 : 7);
}
// Les essais où le titre tient la tête, à la taille qu'avait le nom : en entier sur une, deux ou trois lignes, puis abrégé. Le prénom ensuite, le nom s'il dit autre chose.
function essaisTitres(tete, pre, corps, g) {
  const lignes = (l, t) => l.map((x) => [x, t, 't']), grand = d3.greatest(enDeux(tete.long) || [], (x) => largeurMot(x, 't')), trois = grand && enDeux(grand);
  const un = lignes([tete.long], corps), deux = enDeux(tete.long), D = deux && lignes(deux, corps * 0.92), Tr = trois && lignes(deux.flatMap((x) => (x === grand ? trois : [x])), corps * 0.88);
  const c = lignes([tete.court], corps), cd = enDeux(tete.court), C = cd && lignes(cd, corps * 0.9), R = pre ? [[pre, corps * 0.9, false]] : [], Z = tete.nom ? [[tete.nom, corps * 0.72, false]] : [];
  const longs = [un, D, Tr].filter(Boolean), courts = [c, C].filter(Boolean), avec = (l) => (R.length ? [...(Z.length && g < 8 ? l.map((t) => [...t, ...R, ...Z]) : []), ...l.map((t) => [...t, ...R])] : []);
  const essais = g < 6 ? [...avec(longs), ...avec(courts), ...longs, ...courts] : [...avec(longs), ...longs, ...avec(courts), ...courts]; // au loin, la terre compte plus que le prénom
  return [...essais.map((l) => l.map(([m, t, k]) => [m, t, k, 0.74])), ...essais]; // d'abord sans rapetisser le titre
}
function motsDeCase(id, g, ri, re, f = 1, blason = false) {
  const p = P.get(id), tete = Titres.tete?.(id), titre = Titres.mot(id), nom = nomAffiche(p.nom), pre = (p.prenom || '').split(/ (?=\S)/)[0], arc = g < 4, rm = (ri + re) / 2, deux = nom && enDeux(nom), I = 1.13;
  const toit = placeMaison(id, g, ri, re), tour = Math.PI / 2 ** g / f, H = arc ? (re - ri) / f - 6 : rm * tour - (g > 6 ? 1.2 : 2.5), larg = (re - ri + 1.5) / f, L = larg - (g > 6 ? 3.5 : 8), cote = arc ? 0 : blason ? Math.min({ 4: titre ? 18 : 26, 5: 20, 6: 13, 7: 7 }[g] || 5, H * 0.92) : 0; // cote : le blason, au bout du rayon
  const corps = { 4: 12.5, 5: 11, 6: 10, 7: septLarge() ? 5.3 : 4.2 }[g] || (arc ? 14 : 3.4), mini = arc ? 7.4 : { 4: 6.6, 5: 6.2, 6: 5.6, 7: 1.7 }[g] || 1.5;
  const N = [[nom || '?', corps, true]], D = deux ? deux.map((x) => [x, corps * 0.94, true]) : null, R = nom && pre && g < 8 ? [[pre, corps * 0.98, false]] : [], T = titre && !tete ? [[titre, corps * 0.84, 't']] : [], U = nom && pre && arc ? [[`${pre} ${nom}`, corps * 0.94, true]] : null;
  const coupeTitre = T.length && enDeux(titre)?.map((x) => [x, corps * 0.78, 't']), tetes = tete ? essaisTitres(tete, pre, corps, g) : [];
  const essais = [
    ...tetes, g === 7 && T.length && [N, T], [N, R, T], D && [D, R, T], T.length && U && [U, T], coupeTitre && [N, R, coupeTitre],
    D && coupeTitre && [D, R, coupeTitre], T.length && g !== 7 && [N, T], T.length && D && [D, T],
    coupeTitre && [N, coupeTitre], D && coupeTitre && [D, coupeTitre], [N, R], D && [D, R], [N], D && [D],
  ].filter(Boolean).map((l) => (tetes.includes(l) ? l : l.flat()));
  const prenoms = (l) => l.some((q) => q[0] === pre || q === U?.[0]), M = toit / f; // M : la maison, à la mesure des mots
  const poser = (lignes, k, force = false) => { // k : ce que garde le blason ; force : même plus petit qu'on ne voudrait
    const serre = arc && lignes.length === 5, ecu = arc && blason ? k * (serre ? 15 : 20) : 0, bas = k * cote, rang = Math.max(ecu, arc ? M : 0), haut = d3.sum(lignes, (q) => q[1] * I) + (rang ? rang + 2 : 0), s = Math.min(1, H / haut); if (!force && s < (serre ? 0.54 : g === 7 && titre ? 0.44 : 0.62)) return null;
    const cotes = !arc && bas && M && bas + M + 1 <= H, long = arc ? 0 : g > 7 ? M / 2 : cotes ? Math.max(bas, M) : bas + M + (bas && M ? 1.5 : 0); // sur le rayon : côte à côte s'ils tiennent en travers, sinon à la suite
    let y = haut * s / 2, e = 0, d = 0; if (rang) { e = ecu * s; d = y - rang * s / 2; y -= rang * s + 2 * s; }
    const mots = []; for (const [mot, t0, genre, plancher = 0] of lignes) {
      const h = t0 * s * I, milieu = y - h / 2, place = arc ? (rm + (milieu - h * 0.3) * f) * tour - 9 : L - (long ? long + 2.5 : 0); y -= h; const t = Math.min(t0 * s, place / largeurMot(mot, genre));
      if (!force && (t < mini * (genre === 't' ? 0.87 : 1) || t < t0 * s * plancher)) return null;
      mots.push({ mot, t: t * f, d: (arc ? milieu : -milieu) * f, gras: genre === true, noble: genre === 't' });
    }
    // Où poser le blason et la maison : « x » le long des mots (vers le bord quand ils suivent le rayon), « y » en travers, « dx » ce que les mots leur laissent.
    const dm = arc ? M * s : M, bout = (larg - (g > 6 ? 3 : 6)) / 2, deuxRonds = e && dm, a = arc ? { xe: deuxRonds ? -(dm + 2) / 2 : 0, xm: deuxRonds ? (e + 2) / 2 : 0, ye: 0, ym: 0, dx: 0 }
      : { xm: g > 7 ? bout : bout - M / 2, ym: cotes ? -(bas + 1) / 2 : 0, xe: bout - (cotes ? Math.max(bas, M) / 2 : (M ? M + 1.5 : 0) + bas / 2), ye: cotes ? (M + 1) / 2 : 0, dx: -(long ? long + (M ? 2.5 : 3 - 3) : 0) / 2 };
    for (const c of Object.keys(a)) a[c] *= f;
    return { mots, ecu: (arc ? e : bas) * f, toit: dm * f, d: d * f, ...a, prenom: prenoms(lignes) };
  };
  const essayer = (liste, tailles) => { for (const l of liste) for (const k of tailles) { const q = poser(l, k); if (q) return q; } return null; };
  let q = essayer(essais, [1]);
  if (blason && !q?.prenom && !(q && titre && g === 7)) { // les armes et le nom entier ne tiennent pas : le blason rapetisse avant que le prénom, puis le nom, ne s'en aillent. À la septième couronne, un titre garde ses deux lignes
    const petits = d3.range(0.95, 0.54, -0.05), titree = q?.mots.some((x) => x.noble);
    q = essayer(essais.filter((l) => prenoms(l) && (!titree || l.some((x) => x[2] === 't'))), petits) || q || essayer(essais, petits);
  }
  // Un nom très long : sur trois lignes, sinon aussi grand qu'il peut. Jamais des armes seules.
  const long = deux && d3.greatest(deux, (x) => largeurMot(x, true)), trois = long && enDeux(long) && deux.flatMap((x) => (x === long ? enDeux(x) : [x])).map((x) => [x, corps * 0.94, true]);
  q ||= (trois && essayer([trois], d3.range(1, 0.54, -0.05))) || d3.greatest([N, D].filter(Boolean).map((l) => poser(l, 1, true)), (x) => d3.min(x.mots, (m) => m.t));
  return { ...q, arc, fin: g > 6 && !(g === 7 && septLarge()), rm };
}
// Le disque du milieu : le prénom, le nom sur une, deux ou trois lignes, le blason au-dessus. Rien n'y est coupé : on garde le partage qui s'écrit le plus grand.
// Mesures pour un rayon de 1 : { mots: [{ mot, t, y, gras, noble }], ecu, yEcu } ; y, le milieu de la ligne, part du centre et descend. dessous : une ligne de plus, années ou titre.
const coeurs = new Map();
function motsDuCentre(p, blason = 0, dessous = '', noble = false) { // blason : ce que sa largeur fait de sa hauteur, zéro sans blason
  const tete = Titres.tete?.(p.id); if (!tete && !dessous && Titres.mot?.(p.id)) { dessous = Titres.mot(p.id); noble = true; } // un titre sans terre se dit sous le nom
  const pre = /prénom inconnu/i.test(p.prenom || '') ? '' : p.prenom || '', nom = tete ? tete.nom : nomAffiche(p.nom), cle = [tete?.long, pre, nom, blason, dessous, noble].join('|'); let r = coeurs.get(cle); if (r) return r;
  const partages = (s) => { if (!s) return [[]]; const d = enDeux(s), l = d && d3.greatest(d, (x) => largeurMot(x, true)), t = l && enDeux(l); return [[s], ...(d ? [d] : []), ...(t ? [d.flatMap((x) => (x === l ? t : [x]))] : [])]; };
  const I = 1.16, B = 0.93, ecu = blason ? 0.31 : 0;
  const tient = (l, s, dy) => { // chaque ligne touche au plus le bord du disque
    let y = dy - (d3.sum(l, (q) => q.t * I) + (ecu ? ecu + 0.03 : 0)) * s / 2; if (ecu) { if (Math.hypot(ecu * blason * s / 2, y) > B) return false; y += (ecu + 0.03) * s; }
    return l.every((q) => { const h = q.t * s, a = y + (I - 0.78) * h / 2, b = a + 0.78 * h; y += I * h; return Math.hypot(q.w * h / 2, Math.max(Math.abs(a), Math.abs(b))) <= B; });
  };
  let mieux = null;
  for (const a of partages(pre).slice(0, 2)) for (const b of partages(nom)) for (const t of partages(tete?.long)) { // un titre prend la tête, à la place du nom
    const l = [...t.map((mot) => ({ mot, t: 0.27, noble: true })), ...a.map((mot) => ({ mot, t: tete ? 0.21 : 0.29, gras: !tete })), ...b.map((mot) => ({ mot, t: tete ? 0.14 : a.length ? 0.2 : 0.27, gras: !tete && !a.length })), ...(dessous ? [{ mot: dessous, t: 0.15, noble }] : [])].map((q) => ({ ...q, w: largeurMot(q.mot, q.noble ? 't' : q.gras) }));
    for (let dy = -0.2; dy < 0.21; dy += 0.05) { let bas = 0, haut = 1; if (tient(l, 1, dy)) bas = 1; else for (let i = 0; i < 9; i++) { const s = (bas + haut) / 2; if (tient(l, s, dy)) bas = s; else haut = s; } const note = bas - 0.03 * l.length - 0.15 * Math.abs(dy); if (bas && (!mieux || note > mieux.note)) mieux = { l, s: bas, dy, note }; }
  }
  if (!mieux) r = { mots: [], ecu: 0, yEcu: 0 };
  else { const { l, s, dy } = mieux; let y = dy - (d3.sum(l, (q) => q.t * I) + (ecu ? ecu + 0.03 : 0)) * s / 2; r = { ecu: ecu * s, yEcu: y + ecu * s / 2 }; if (ecu) y += (ecu + 0.03) * s; r.mots = l.map(({ mot, t, gras, noble: n }) => { const h = t * s * I, q = { mot, t: t * s, y: y + h / 2, gras: Boolean(gras), noble: Boolean(n) }; y += h; return q; }); }
  coeurs.set(cle, r); return r;
}
// Le disque avec sa maison : le blason et elle côte à côte ; xe, xm : leur écart au milieu, en hauteurs de blason.
function coeurDe(p, blason = 0, dessous = '', noble = false) {
  const k = monde.opt.maisons ? Maisons.toutes(p.id).length : 0, cote = k > 3 ? 1 : k, large = blason + (cote ? cote + 0.12 * (cote - (blason ? 0 : 1)) : 0); // cote : les maisons montrées ensemble
  return { m: motsDuCentre(p, large, dessous, noble), xe: -(large - blason) / 2, xm: (large - 1) / 2, cote };
}
const milieuDeCase = (c) => { let i = 0; for (const x of c) i = 2 * i + (x === 'm'); return -Math.PI / 2 + Math.PI * (i + 0.5) / 2 ** c.length; };
function dessinEventail(moi, n, { blasons = false, armes = false } = {}) { // ce qui bouge quand on s'approche ; « armes » : n'éclairer que les familles qui ont un blason
  const fois = doublonsActifs() ? foisJusqua(n) : null, tf = fois && teintesFois(), { bords, f } = couronnesDe(n), chemins = placesAncetres(moi, n), arc = d3.arc().padAngle(0.004).padRadius(260).cornerRadius(2); let s = '', t = '', defs = '';
  for (let g = 1; g <= n; g++) for (let i = 0, ri = bords[g - 1] + 1.5, re = bords[g]; i < 2 ** g; i++) {
    const c = [...i.toString(2).padStart(g, '0')].map((x) => (x === '0' ? 'p' : 'm')).join(''), id = chemins.get(c), a0 = -Math.PI / 2 + Math.PI * i / 2 ** g, a1 = a0 + Math.PI / 2 ** g, am = (a0 + a1) / 2;
    const ecu = id && (blasons || armes) ? armesDe(P.get(id).nom)[0] : null, pale = id ? hors(id) || (monde.opt.personnalites && !VIP.has(id) ? ' hors' : '') : '';
    s += `<path d="${arc({ innerRadius: ri, outerRadius: re, startAngle: a0, endAngle: a1 })}" ${id ? `data-id="${id}" data-c="${c}" data-bulle class="${pale.trim()}" fill="${fois ? rgba(tf[palierFois(fois.get(id))]) : couleur(c)}"` : 'class="trou"'}/>`;
    if (!id) continue; const col = fois ? tf[palierFois(fois.get(id))] : teinte(c, etat.niveau, monde.sombre); const m = motsDeCase(id, g, ri, re, f, blasons && ecu), cls = `g${g}${pale}`, encre = encreSur(col), dore = Titres.actif() ? Titres.surCase(col) : '', image = (h, x, y = 0) => `<image data-ecu="${html(ecu.nom)}" data-c="${c}" data-id="${html(id)}" href="${imageArmes(ecu.fichier)}" x="${(x - h / 2).toFixed(1)}" y="${(y - h / 2).toFixed(1)}" width="${h.toFixed(1)}" height="${h.toFixed(1)}"/>`;
    if (m.arc) {
      m.mots.forEach((q, k) => { const rr = m.rm + q.d, pt = (a) => `${(Math.sin(a) * rr).toFixed(1)},${(-Math.cos(a) * rr).toFixed(1)}`; k = `${'nqtuv'[k]}`; defs += `<path id="e${k}${c}" d="M${pt(a0)}A${rr.toFixed(1)},${rr.toFixed(1)} 0 0 1 ${pt(a1)}"/>`; t += `<text class="${cls} ${q.gras ? 'n' : 'q'}${q.noble ? ' tn' : ''}" fill="${q.noble ? (pale ? 'var(--titre-c)' : dore) : encre}" font-size="${q.t.toFixed(1)}"><textPath href="#e${k}${c}" startOffset="50%">${html(q.mot)}</textPath></text>`; });
      if (m.ecu) t += `<g class="${cls} ecu-an" transform="translate(${(Math.sin(am) * (m.rm + m.d)).toFixed(1)},${(-Math.cos(am) * (m.rm + m.d)).toFixed(1)}) rotate(${(am * 180 / Math.PI).toFixed(2)})">${image(m.ecu, m.xe)}</g>`;
    } else { // le blason au bout extérieur, les mots dans ce qui reste
      const deg = am * 180 / Math.PI + (am < 0 ? 90 : -90), sens = am < 0 ? -1 : 1, x = m.dx ? ` x="${(sens * m.dx).toFixed(1)}"` : '', p = m.fin ? 2 : 1;
      t += `<g class="${cls}${m.fin ? ' fin' : ''}" fill="${encre}" transform="translate(${(Math.sin(am) * m.rm).toFixed(1)},${(-Math.cos(am) * m.rm).toFixed(1)}) rotate(${deg.toFixed(2)})">${m.mots.map((q) => `<text${q.noble ? ` class="tn" style="fill:${pale ? 'var(--titre-c)' : dore}"` : q.gras ? ' class="n"' : ''}${x} y="${+q.d.toFixed(2)}" font-size="${q.t.toFixed(p)}">${html(q.mot)}</text>`).join('')}</g>${m.ecu ? `<g class="${cls} ecu-an" transform="translate(${(Math.sin(am) * m.rm).toFixed(1)},${(-Math.cos(am) * m.rm).toFixed(1)}) rotate(${deg.toFixed(2)})">${image(m.ecu, sens * m.xe, m.ye)}</g>` : ''}`; // le blason se voit de loin, même quand les mots attendent qu'on s'approche
    }
  }
  const p = P.get(moi), R = bords[0], centre = blasons && armesDe(p.nom)[0], { m, xe } = coeurDe(p, centre ? 0.84 : 0), u = (v) => (v * R).toFixed(1);
  return `<defs>${defs}</defs>${s}<g class="mots">${t}</g><circle class="coeur" r="${R.toFixed(1)}" data-id="${html(moi)}" data-centre data-bulle/>${centre ? `<image data-ecu="${html(centre.nom)}" data-centre href="${imageArmes(centre.fichier)}" x="${u(xe * m.ecu - m.ecu / 2)}" y="${u(m.yEcu - m.ecu / 2)}" width="${u(m.ecu)}" height="${u(m.ecu)}"/>` : ''}${m.mots.map((q) => `<text class="centre${q.gras ? ' n' : ''}${q.noble ? ' tn' : ''}" y="${u(q.y)}" style="font-size:${u(q.t)}px">${html(q.mot)}</text>`).join('')}`;
}
function eventail() {
  return `<div class="zone-eventail">${PageAncetres.outils()}<div class="cadre-eventail"><canvas class="toile-an" aria-hidden="true" hidden></canvas><svg class="eventail" viewBox="${PageAncetres.cadre()}" role="img"><g class="tout"></g></svg></div><div class="zoom" role="group" aria-label="Zoom sur les ancêtres"><button type="button" data-loupe="plus" aria-label="Agrandir" title="Agrandir"><svg viewBox="0 0 16 16"><path d="M8 3v10M3 8h10"/></svg></button><button type="button" data-loupe="moins" aria-label="Réduire" title="Réduire"><svg viewBox="0 0 16 16"><path d="M3 8h10"/></svg></button><button type="button" data-loupe="plein" aria-pressed="false" aria-label="Plein écran" title="Plein écran"><svg viewBox="0 0 16 16"><path d="M2.500 6V2.500H6M10 2.500h3.500V6M13.500 10v3.500H10M6 13.500H2.500V10"/></svg></button></div></div>`;
}
// S'approcher et se déplacer : pincer, défiler sur l'éventail (eventail.js), double-clic, boutons ; puis glisser. De loin, le doigt fait défiler la page.
let vueEventail = null; // { moi, t } : le même endroit quand la page se redessine
function animerEventail() {
  const zone = $('.zone-eventail'), cadre = $('.cadre-eventail'), noeud = $('.eventail'), svg = d3.select(noeud), tout = $('.eventail .tout'), vb = noeud.viewBox.baseVal, plein = () => zone.classList.contains('plein');
  const cote = () => { const r = cadre.getBoundingClientRect(), m = noeud.getScreenCTM().inverse(), u = (x, y) => { const p = new DOMPoint(x, y).matrixTransform(m); return [p.x, p.y]; }; return [u(r.left, r.top), u(r.right, r.bottom)]; };
  const limites = () => { const [a, b] = cote(); return [[Math.min(a[0], vb.x), Math.min(a[1], vb.y)], [Math.max(b[0], vb.x + vb.width), Math.max(b[1], vb.y + vb.height)]]; };
  const zoom = d3.zoom().scaleExtent([1, EVENTAIL.max]).extent(cote).clickDistance(5)
    .filter((e) => (e.type === 'wheel' ? false : e.type === 'touchstart' ? e.touches.length > 1 || plein() || d3.zoomTransform(noeud).k > 1.01 : !e.button))
    .on('start', () => zoom.translateExtent(limites()))
    .on('zoom', ({ transform: t }) => { tout.setAttribute('transform', t); zone.classList.toggle('zoome', t.k > 1.01); zone.classList.toggle('pres', t.k > 2.2); bulle2.hidden = true; vueEventail = { moi: etat.moi, t }; PageAncetres.suivre(); });
  svg.call(zoom); if (vueEventail?.moi === etat.moi && vueEventail.t.k > 1.01 && vueEventail.t.k <= EVENTAIL.max) svg.call(zoom.transform, vueEventail.t); else vueEventail = null;
  const versPlein = (oui) => { zone.classList.toggle('plein', oui); noeud.setAttribute('preserveAspectRatio', oui ? 'xMidYMid meet' : 'xMidYMax meet'); $('[data-loupe="plein"]', zone).setAttribute('aria-pressed', oui); svg.interrupt().call(zoom.transform, d3.zoomIdentity); if (!oui) cadre.scrollLeft = (cadre.scrollWidth - cadre.clientWidth) / 2; };
  zone.addEventListener('click', (e) => { const b = e.target.closest('[data-loupe]'); if (!b) return; e.stopPropagation(); if (b.dataset.loupe === 'plein') { versPlein(!plein()); return; } zoom.translateExtent(limites()); (monde.calme.matches ? svg : svg.transition().duration(220)).call(zoom.scaleBy, b.dataset.loupe === 'plus' ? 1.6 : 1 / 1.6); });
  brancherEventail({ zone, noeud, svg, zoom, limites, plein });
  animerEventail.fermer = () => { if (!plein()) return false; versPlein(false); return true; };
}
const dernierDe = (gens, plusTot) => d3.least(gens.map((id) => P.get(id)).filter((p) => p.ne != null), (p) => (plusTot ? p.ne : -p.ne));
function phraseStats({ portee, limite, descendants, profondeurBas, places, toutes, placesBas, toutesBas }) { // sous le nom, en tête de page
  const moi = etat.moi, sur = (n, total) => (limite && n < total ? ` ${n > 1 ? 'montrés' : 'montré'} sur ${nombre(total)}` : ''), lie = MOI && !estMoi() && lien(MOI, moi);
  const haut = `${pluriel(places.places, 'ancêtre')} en ligne directe${sur(places.places, toutes)}${dontPersonnes(places)}`, avant = `${pluriel(placesBas.places, 'descendant')}${sur(placesBas.places, toutesBas)}${dontPersonnes(placesBas)}`;
  const bas = !descendants.length ? 'pas encore de descendant' : `${avant}${portee === 'a' ? '' : `${avant.includes(', ') ? ',' : ''} sur ${pluriel(profondeurBas, 'génération')}`}`, lien2 = `${haut}${bas}`.includes('personne') ? ' ; ' : ', ';
  return `${lie ? `${html(maj(nomLie(lie, MOI)))}. ` : ''}${portee === 'd' ? [bas, haut].join(lien2) : [haut, bas].join(lien2)}.`;
}
function sousEventail({ portee, generations, generationsBas }) { // la légende, puis combien on en connaît à chaque génération
  const rangs = (l, noms, reste, part) => `<ol class="gen">${l.filter((x) => x.n || x.places).slice(0, 8).map((x) => `<li><span>${noms[x.g - 1] || `${x.g}e génération`}</span><i><s style="width:${100 * part(x)}%"></s></i><b>${nombre(x.n)}${reste(x)}</b></li>`).join('')}</ol>`;
  const max = d3.max(generationsBas, (x) => x.n), deux = portee === 'ad', titre = (t) => (deux ? `<h3 class="gen-titre">${t}</h3>` : '');
  return `${bandeLegende()}${portee === 'd' ? '' : Maisons.desAncetres(etat.moi)}${portee === 'd' ? '' : titre('Ancêtres') + rangs(generations, ['Parents', 'Grands-parents', 'Arrière-grands-parents'], ({ sur, doubles }) => `<small> sur ${nombre(sur)}</small>${doubles ? `<small class="gen-doubles" title="Places tenues par quelqu’un déjà compté">${nombre(doubles)} en double</small>` : ''}`, ({ n, sur }) => n / sur)}${portee === 'a' ? '' : titre('Descendants') + rangs(generationsBas, ['Enfants', 'Petits-enfants', 'Arrière-petits-enfants'], () => '', ({ n }) => n / max)}`;
}
function suiteStats(st) { // le reste de la page : ses cousins et ses ancêtres, ou ses seuls descendants
  const moi = etat.moi, fait = (t, id, v) => `<li>${id ? `<button type="button" data-id="${id}">` : '<div>'}<span>${t}</span><b>${v}</b>${id ? '</button>' : '</div>'}</li>`;
  const doyen = (gens) => d3.greatest(gens.map((p) => ({ p, a: ageExact(p) })).filter((x) => x.a != null), (x) => x.a), communs = (gens) => d3.rollups([...new Set(gens)].filter((p) => p.prenom), (v) => v.length, (p) => p.prenom.split(' ')[0]).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const memes = (gens) => d3.groups(gens.filter((p) => p.id !== moi && memeNom(p.id, moi)).sort((a, b) => yDe(b) - yDe(a)), (p) => p.nom).sort((a, b) => b[1].length - a[1].length).map(([nom, g]) => `<article><h3>${html(nomAffiche(nom))} <small>${g.length}</small></h3>${g.map((p) => ligne(p.id, `${html(maj(lien(moi, p.id)?.nom || ''))}${annees(p) ? `, ${html(annees(p))}` : ''}`)).join('')}</article>`).join('');
  const faits = (l) => `<section><h2>Repères</h2><ul class="faits">${l.filter(Boolean).join('')}</ul></section>`, vie = (x) => x && fait('La vie la plus longue', x.p.id, `${html(nomComplet(x.p.id))}, ${x.a} ans`), prenoms = (l) => l.length && fait('Prénoms qui reviennent', null, l.map(([p, n]) => `${html(p)} <small>${n}</small>`).join(' '));
  if (st.portee === 'd') {
    const gens = st.vusBas.map((id) => P.get(id)), jeune = dernierDe(st.vusBas), noms = memes(gens), ici = new Set([moi, ...st.vusBas]), grande = d3.greatest(F.filter((u) => ici.has(u.pere) || ici.has(u.mere)), (u) => u.enfants.length), chef = grande && (ici.has(grande.pere) ? grande.pere : grande.mere);
    if (!gens.length) return `<section><p class="note">${st.descendants.length ? 'Aucun descendant ne passe les filtres.' : 'Aucun descendant connu.'}</p></section>`;
    return `${noms ? `<section><h2>${dit('Mes descendants qui portent mon nom', 'Ses descendants qui portent son nom')}</h2><div class="memes">${noms}</div></section>` : ''}
    ${faits([jeune && fait('Le plus jeune dont on ait la date', jeune.id, `${html(nomComplet(jeune.id))}, ${html(neCourt(jeune))}`), fait('La descendance la plus longue', null, pluriel(st.profondeurBas, 'génération')), vie(doyen(gens)), grande?.enfants.length > 1 && fait('La plus grande fratrie', chef, `${grande.enfants.length} enfants, ${html(nomComplet(chef))}`), prenoms(communs(gens))])}`;
  }
  const actifs = gensAutour(), lateraux = [...liensDuSang(moi)].filter(([id, l]) => id !== moi && l.haut > 0 && l.bas > 0 && actifs.has(id)).map(([id, l]) => ({ id, l })), cote = ({ l }) => (l.par === P.get(moi).famille?.pere ? 'p' : 'm'), ancien = dernierDe([...st.direct.keys()].filter((id) => st.actifs.has(id)), true);
  const bloc = (gens) => d3.groups(gens, ({ id }) => P.get(id).famille?.id || id).map(([, v]) => `<span class="foyer">${v.sort((a, b) => yDe(P.get(a.id)) - yDe(P.get(b.id))).map(({ id }) => point(id)).join('')}</span>`).join('');
  const cousins = FAMILLES.map(([h, b, t, s]) => {
    const g = lateraux.filter(({ l }) => l.haut === h && l.bas === b); if (!g.length) return '';
    const cotes = ['p', 'm'].map((c) => ({ c, g: g.filter((x) => cote(x) === c) }));
    const noms = d3.rollups(g.filter(({ id }) => P.get(id).nom), (v) => v.length, ({ id }) => P.get(id).nom).sort((a, b2) => b2[1] - a[1]);
    return `<article><header><h3>${t}</h3><p>${s}</p><strong>${g.length}</strong></header><div class="cotes">${cotes.map((c) => `<div class="${c.c}"><p>${c.c === 'p' ? 'Côté père' : 'Côté mère'} <b>${c.g.length}</b></p><div class="points">${bloc(c.g) || '<span class="note">Aucun retrouvé pour l’instant.</span>'}</div></div>`).join('')}</div><div class="nuage">${noms.slice(0, 14).map(([n, k]) => `<button type="button" data-nom="${html(n)}">${html(nomAffiche(n))} <small>${k}</small></button>`).join('')}${noms.length > 14 ? `<span>et ${noms.length - 14} autres noms</span>` : ''}</div><details class="tous"><summary>Voir les ${g.length} noms</summary><div class="grille-pers">${[...cotes[0].g, ...cotes[1].g].map(({ id }) => ligne(id)).join('')}</div></details></article>`;
  }).join('');
  const fratries = d3.greatest(F.filter((u) => u.enfants.some((e) => st.direct.has(e))), (u) => u.enfants.length), sang = [moi, ...st.direct.keys(), ...lateraux.map((x) => x.id)].map((id) => P.get(id));
  // Quelqu'un revient par plusieurs chemins s'il a deux enfants parmi les ancêtres, ou si l'un de ses enfants y revient déjà. Compter les chemins un à un n'en finirait pas.
  let implexe = 0; { const n = d3.rollup([...ancetres(moi).keys()].flatMap((x) => P.get(x).parents), (l) => l.length, (x) => x), vus = new Set([...n].filter(([, k]) => k > 1).map(([x]) => x)); for (const x of vus) for (const q of P.get(x).parents) vus.add(q); implexe = vus.size; }
  return `<section><h2>${dit('Mes cousins', 'Ses cousins')}</h2><p class="note">Chaque point est une personne, chaque grappe une fratrie. Touchez un point pour la retrouver dans l’arbre.</p><div class="cousins">${cousins}</div></section>
    <section><h2>${dit('Ceux qui portent mon nom', 'Ceux qui portent son nom')}</h2><div class="memes">${memes([...P.values()].filter((p) => actifs.has(p.id))) || '<p class="note">Personne d’autre pour le moment.</p>'}</div></section>
    ${faits([ancien && fait('Le plus ancien ancêtre daté', ancien.id, `${html(nomComplet(ancien.id))}, ${html(neCourt(ancien))}`), fait('La lignée la plus longue', null, `${st.profondeur} générations`), vie(doyen(sang)), fratries && fait('La plus grande fratrie d’un ancêtre', fratries.pere || fratries.mere, `${fratries.enfants.length} enfants, ${html(nomComplet(fratries.pere || fratries.mere))}`), implexe && fait('Ancêtres présents à plusieurs places', null, pluriel(implexe, 'personne')), prenoms(communs(sang))])}`;
}
// Le nom en tête de page : le titre d'abord, le prénom et le nom en dessous.
function enTete(id) { const t = Titres.tete(id), p = P.get(id); return t ? `<span class="titre-tete">${html(t.long)}</span><span class="sous-titre-tete">${html([p.prenom, t.nom].filter(Boolean).join(' '))}</span>` : html(nomComplet(id)); }
function titrerStats(st) { $('.sujet-page h2').innerHTML = enTete(etat.moi); $('.sujet-page p').innerHTML = phraseStats(st); auSurvol('.sujet-page'); }
// Depuis personne, il n'y a pas d'ancêtres à montrer : une page calme, et de quoi choisir de qui.
function ancetresSansPersonne() {
  window.PageAncetres?.partir(); $('#ancetres').hidden = true;
  const s = $('#stats'); if (!$('#q-ancetres', s)) {
    s.innerHTML = `<div class="page page-calme"><h2>Ancêtres</h2><p>Choisissez une personne pour voir ses ancêtres.</p><div class="champ"><input id="q-ancetres" type="search" autocomplete="off" placeholder="Une personne" aria-label="De qui voir les ancêtres"><div class="choix" hidden></div></div></div>`;
    completer($('#q-ancetres'), $('#q-ancetres + .choix'), (id) => { regarderDepuis(id, false, 'a'); PageAncetres.ouvrir(); boutons(); ecrire(); });
  }
  montrer('stats'); ecrire();
}
function montrerStats() {
  if (!etat.moi) { ancetresSansPersonne(); return; }
  PageAncetres.arriver(); const moi = etat.moi, st = calculerStats(moi);
  titrerStats(st); $('#stats').innerHTML = `<div class="page">${!depart() || moi === depart() ? '' : `<div class="entete"><button type="button" class="fort" data-revenir>Revenir à ${html(prenomDe(depart()))}</button></div>`}
    <section class="haut2">${eventail()}<div class="sous-eventail">${sousEventail(st)}</div></section>
    <div class="suite-an">${suiteStats(st)}</div></div>`;
  montrer('stats'); ecrire(); const z = $('.cadre-eventail'); z.scrollLeft = (z.scrollWidth - z.clientWidth) / 2; PageAncetres.monter();
}
function majStats(avant) { // l'éventail passe de lui-même de l'un à l'autre : seuls les mots et les chiffres autour changent
  const st = calculerStats(etat.moi); titrerStats(st); $('#stats .sous-eventail').innerHTML = sousEventail(st); if ((avant === 'd') !== (st.portee === 'd')) $('#stats .suite-an').innerHTML = suiteStats(st);
}
$('#stats').addEventListener('pointerover', (e) => { // la ligne de celui qu'on vise, et ses autres places s'il en a
  const c = e.target.dataset?.c || '', id = c && e.target.dataset.id; $$('.eventail path[data-c]').forEach((x) => { const meme = Boolean(c) && x.dataset.id === id; x.classList.toggle('vif', meme || (Boolean(c) && c.startsWith(x.dataset.c))); x.classList.toggle('meme', meme && x.dataset.c !== c); }); $('.eventail')?.classList.toggle('suit', Boolean(c));
});
$('#stats').addEventListener('click', (e) => { if (e.target.closest('[data-revenir]')) { regarderDepuis(depart()); return; } if (e.target.closest('.zone-eventail')) return; const b = e.target.closest('[data-id],[data-nom]'); if (!b || b.closest('.choix')) return; PageAncetres.panneau(false); if (b.dataset.nom) nommer(b.dataset.nom); else choisir(b.dataset.id); });
const bulle2 = $('#bulle2'); // le nom sous chaque point
document.addEventListener('pointerover', (e) => {
  const ecu = e.pointerType === 'mouse' && e.target.closest?.('[data-ecu]');
  if (ecu) {
    window.PetitsGestes?.fermer(); bulle.hidden = true; bulle2.innerHTML = bulleArmes(ecu.dataset.ecu); const f = ecu.closest('.vers-famille'); if (f) $('.notice-armes', bulle2).insertAdjacentHTML('beforeend', `<small>${html(Astuces.texteDe(f)[0])}</small>`); bulle2.hidden = false;
    const r = ecu.getBoundingClientRect(), w = bulle2.offsetWidth, h = bulle2.offsetHeight;
    bulle2.style.transform = `translate(${Math.max(8, Math.min(r.left + (r.width - w) / 2, innerWidth - w - 8))}px,${r.top > h + 12 ? r.top - h - 8 : Math.max(8, Math.min(r.bottom + 8, innerHeight - h - 8))}px)`;
    return;
  }
  if (window.PetitsGestes?.ouverts()) return;
  const b = e.pointerType === 'mouse' && e.target.closest?.('[data-bulle]'); if (!b && window.modeCelebres?.() && e.target.closest?.('.visage,.frise button')) return; bulle2.hidden = !b; if (!b) return; const id = b.dataset.id, l = id !== etat.moi && lien(etat.moi, id), r = b.getBoundingClientRect();
  bulle2.innerHTML = `${conjointTexte(P.get(id))}${annees(P.get(id)) ? ` <span>${html(annees(P.get(id)))}</span>` : ''}${l ? `<br><span>${html(b.dataset.c ? Ancetres.role(id, b.dataset.c.length) : maj(l.nom))}</span>` : ''}${motCommun(id, l) ? `<br><span class="commun">${motCommun(id, l)}</span>` : ''}${blocLignees(id, l)}`;
  bulle2.style.transform = `translate(${Math.max(8, Math.min(r.left + r.width / 2 - bulle2.offsetWidth / 2, innerWidth - bulle2.offsetWidth - 8))}px,${r.top - bulle2.offsetHeight - 8 < 4 ? r.bottom + 8 : r.top - bulle2.offsetHeight - 8}px)`;
});

/* ---------- Recherche ---------- */

const plat = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’\-]/g, ' ').toLowerCase();
let indexe = []; const fiches = new Map();
function construireIndex() {
  indexe = [...P.values()].map((p) => ({
    p,
    n: plat(`${p.prenom} ${p.prenoms || ''} ${p.surnom || ''} ${p.nom}`),
    t: plat(`${p.prenom} ${p.prenoms || ''} ${p.surnom || ''} ${p.nom} ${p.lieu || ''} ${p.lieuMort || ''} ${p.metier || ''} ${p.celebre || ''} ${p.neRaw || p.ne || ''} ${p.mortRaw || p.mort || ''}`),
  }));
  for (const x of indexe) fiches.set(x.p.id, x.t);
}
// La seule recherche. Sur la page des ancêtres, on y reste : la personne s'éclaire dans l'éventail, sa fiche à côté.
const surAncetres = () => etat.moi != null && (etat.vue === 'stats' || etat.vue === 'ancetres');
function trouverQui(id) { if (!surAncetres()) return choisir(id); demasquer([id]); Ancetres.choisir(id); }
completer($('#q'), $('#resultats'), (id) => { $('#q').value = ''; $('#q').blur(); trouverQui(id); }, () => true, {
  familles: true, premiers: (p) => surAncetres() && (directs.has(p.id) || Boolean(window.Ancetres?.dansDescendance?.(p.id))),
  prendreNom: (nom) => { if (etat.vue === 'stats') PageAncetres.panneau(true); nommer(nom); },
});

/* ---------- Commandes ---------- */

function boutons() {
  const p = (i, x) => $(i).setAttribute('aria-pressed', !!x);
  for (const v of ['arbre', 'carte', 'noms', 'vies', 'stats', 'lien', 'preuves']) { const b = $(`#b-${v}`); if (etat.vue === v || (v === 'stats' && etat.vue === 'ancetres')) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  $('#depuis-nom').textContent = etat.moi ? prenomDe(etat.moi) : 'Choisir une vue'; $('#b-depuis').classList.toggle('vide', !etat.moi); $('#b-depuis').classList.toggle('autre', etat.moi !== depart()); for (const b of ['#z-moi', '#k-moi']) $(b).hidden = !etat.moi;
  window.Affichage?.suivre(); monde.demander();
}
surLien('#b-arbre', () => { if (!monde.d) return; montrer('arbre'); marges(); monde.mesurer(); remplir(); ecrire(); });
surLien('#b-carte', () => { montrer('carte'); remplir(); ecrire(); });
surLien('#b-noms', () => montrerNoms()); surLien('#b-stats', () => PageAncetres.ouvrir()); surLien('#b-preuves', () => montrerPreuves()); surLien('#b-lien', () => montrerLien(etat.a || etat.moi, etat.b));
addEventListener('keydown', (e) => { // Échap : un pas en arrière ; flèches : parent, enfant, frères et sœurs
  const ouvert = e.key === 'Escape' && Object.keys(VOLETS).find((v) => !$(`#${v}`).hidden); if (ouvert) { e.preventDefault(); fermerVolets(); $(VOLETS[ouvert]).focus({ preventScroll: true }); return; }
  if (e.key === 'Escape' && etat.vue === 'stats' && (animerEventail.fermer?.() || (PageAncetres.ouvert() && !e.defaultPrevented && !e.target.matches('input') && reculer()) || window.Ancetres?.taire())) return;
  if (e.key === 'Escape' && etat.vue === 'lien' && etat.ficheLien && !e.defaultPrevented && !e.target.matches('input')) { reculer(); return; }
  if (e.key === '/' && !e.target.matches('input') && !$('#visionneuse').open && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); $('#q').focus(); return; } // « / » : chercher
  if (e.target.matches('input') || $('#visionneuse').open || etat.vue !== 'arbre' || e.metaKey || e.ctrlKey || e.altKey || !monde.d) return;
  if (e.key === 'Escape') { if (!reculer()) modeCelebres() ? quitterCelebres() : accueil(); return; }
  if (e.key === '+' || e.key === '=') return monde.grossir(1.5); if (e.key === '-') return monde.grossir(1 / 1.5);
  if (!etat.choisi || !/^Arrow/.test(e.key)) return; e.preventDefault(); const p = P.get(etat.choisi), pos = monde.d.pos, g = pos.get(p.id), ok = (x) => x && pos.has(x);
  const rang = [...pos.values()].filter((q) => q.c.r === g.c.r).sort((a, b) => a.x - b.x || a.y - b.y), i = rang.indexOf(g);
  const x = { ArrowUp: p.parents.find(ok), ArrowDown: enfantsDe(p.id).find(ok), ArrowLeft: rang[i - 1]?.id, ArrowRight: rang[i + 1]?.id }[e.key]; if (x) choisir(x);
});
function theme(t) { document.documentElement.dataset.theme = t; monde.sombre = t === 'sombre'; try { localStorage.setItem('genealogie-theme', t); } catch {} monde.demander(); if (!pret) return; if (etat.vue === 'noms') montrerNoms(); else if (etat.vue === 'vies') montrerVies(); else if (etat.vue === 'stats') montrerStats(); else if (etat.vue === 'preuves') montrerPreuves(); else remplir(); legende(); }
$('#b-theme').onclick = () => theme(document.documentElement.dataset.theme === 'sombre' ? 'clair' : 'sombre');
{ let t = null, n = 0; try { t = localStorage.getItem('genealogie-theme'); n = +localStorage.getItem('genealogie-niveau'); } catch {} etat.niveau = etat.voulu = monde.niveau = n >= 1 && n <= COUPES.length ? n : 2; monde.opt.particule = monde.opt.titres = true; Object.assign(monde.opt, relire('genealogie-affichage')); if (monde.opt.legende === false) { retenir(CLE_LEGENDE, false); const { legende: _, ...reste } = relire('genealogie-affichage'); retenir('genealogie-affichage', reste); } delete monde.opt.legende; /* l'ancien interrupteur « Légende » : la légende arrive repliée */ if (!Object.hasOwn(ECARTS, monde.opt.ecart)) monde.opt.ecart = 'normal'; if (!PALIERS.includes(monde.opt.jusque)) delete monde.opt.jusque; AVEC_PARTICULE = monde.opt.particule; Object.assign(COULEURS_PERSO, relire('genealogie-couleurs')); legendeOuverte = relire(CLE_LEGENDE) ?? !(petit() || TACTILE.matches); largeurColonne(relire('genealogie-colonne') || 360); theme(t || 'clair'); }

let ecrit = '', lecture = false, CENTRE = null;
// Tout ce qui change l'écran est dans l'adresse. Le chemin et les filtres s'écrivent ici ; chaque autre chose s'ajoute à cette liste, d'ici ou d'un autre fichier (voir liens.js) :
//   PARAMETRES_VUE.push({ ecrire(q, c) { … q.set('mot', v) }, lire(q, c) { … }, apres(q, c) { … }, pas: ['mot'] });
// ecrire : seulement ce qui diffère du réglage d'origine (c.copie : le lien qu'on envoie, qui doit suffire à un autre). lire : avant que l'arbre soit planté,
// remet aussi ce qui manque à son origine, tout vérifier (l'adresse vient de n'importe qui) ; vrai si la disposition change. apres : la page est affichée.
// c : { vue, exact (lien envoyé), premier (ouverture) }. pas : les paramètres dont un changement fait un pas de plus pour le bouton Précédent.
const PARAMETRES_VUE = [];
const ARBRES = { branche: 'branche', ancetres: 'ancetres', descendants: 'descendants' };
function adresse({ copie = false } = {}) { // une vraie adresse pour chaque chose : /personne/…, /ancetres/…, /nom/…, à garder ou à envoyer
  const chemin = (...m) => `/${m.filter(Boolean).map(encodeURIComponent).join('/')}`, q = new URLSearchParams(); let c;
  if (copie) q.set('exact', '1'); // chez un autre, ce qui manque vaut le réglage d'origine
  let porte = null; // le filtre que le chemin dit déjà
  if (etat.vue === 'stats' || etat.vue === 'ancetres') c = etat.moi ? Ancetres.adresse(chemin) : '/ancetres';
  else if (etat.vue === 'carte') c = LaCarte.adresse(chemin, q);
  else if (etat.vue === 'vies') c = adresseVies(chemin);
  else if (etat.vue === 'lien') c = etat.a && (etat.b || etat.a !== etat.moi) ? chemin('lien', etat.a, etat.b) : '/lien';
  else if (etat.vue === 'admin') c = adresseAdmin(q);
  else if (etat.vue !== 'arbre') c = etat.vue === 'noms' ? '/familles' : `/${etat.vue}`;
  else if (ARBRES[etat.type]) { porte = `${{ branche: 'b', ancetres: 'a', descendants: 'd' }[etat.type]}.${etat.racine}`; c = chemin('arbre', ARBRES[etat.type], etat.racine, etat.choisi); if (etat.nom) q.set('nom', etat.nom); }
  else c = etat.choisi ? chemin('personne', etat.choisi) : etat.nom ? chemin('nom', etat.nom) : '/';
  if (['arbre', 'ancetres'].includes(etat.vue) && etat.nom && etat.seul) q.set('seul', '1');
  if (etat.moi && (copie || etat.moi !== depart()) && !['stats', 'ancetres'].includes(etat.vue)) q.set('depuis', etat.moi); // « moi » n'est connu que de cet appareil : le lien envoyé le dit toujours
  if (window.APERCU != null) q.set('avant', window.APERCU); // l'arbre tel qu'il était : on y reste en se promenant
  parametresVue(q, porte);
  for (const p of PARAMETRES_VUE) p.ecrire?.(q, { copie });
  raccourcirAdresse(c, q);
  return c + (q.size ? `?${q.toString().replace(/%2F/g, '/').replace(/%2C/g, ',').replace(/%7E/g, '~')}` : '');
}
function decoder({ pathname, search, hash }) {
  const dec = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
  if (hash.length > 1) { // les anciennes adresses, « #vue/personne@depuis », mènent toujours au bon endroit
    const [corps, depuis] = hash.slice(1).split('@'), [chemin, nomBrut] = corps.split('~'), [vue = '', x = '', y = ''] = chemin.split('/').map(dec), nom = nomBrut ? dec(nomBrut) : null, seul = Boolean(nom?.endsWith(' (seul)'));
    return { vue, x, y, nom: seul ? nom.slice(0, -7) : nom, seul, depuis: depuis ? dec(depuis) : null, q: new URLSearchParams() };
  }
  const m = pathname.split('/').filter(Boolean).map(dec), q = new URLSearchParams(search), r = { vue: 'tout', x: '', y: '', nom: q.get('nom'), seul: q.has('seul'), depuis: q.get('depuis'), voir: q.getAll('voir'), sans: q.getAll('sans'), q };
  if (m[0] === 'carte') return { ...r, vue: 'carte', x: m[1] || '', y: m[2] || '', nom: m[1] === 'nom' ? m[2] : r.nom };
  if (m[0] === 'personne') return { ...r, y: m[1] || '' };
  if (m[0] === 'nom') return { ...r, nom: m[1] || null };
  if (m[0] === 'ancetres') return { ...r, vue: q.get('explorer') === '1' ? 'ancetres' : 'stats', depuis: m[1] || r.depuis, y: m[2] === 'personne' ? m[3] || '' : '', nom: m[2] === 'nom' ? m[3] || null : null };
  if (m[0] === 'arbre') return { ...r, vue: Object.hasOwn(ARBRES, m[1]) ? ARBRES[m[1]] : 'tout', x: m[2] || '', y: m[3] || '' };
  return ['familles', 'noms', 'vies', 'lien', 'preuves', 'admin'].includes(m[0]) ? { ...r, vue: m[0] === 'familles' ? 'noms' : m[0], x: m[1] || '', y: m[2] || '' } : r;
}
const TITRES_VUES = { stats: 'Ancêtres', ancetres: 'Ancêtres', carte: 'Carte', noms: 'Familles', vies: 'Vies', lien: 'Lien de parenté', preuves: 'Preuves', admin: 'Administration' };
function ecrire() { // l'adresse suit ce qu'on regarde : le bouton Précédent du navigateur revient en arrière
  if (!monde.d && etat.vue === 'arbre') return;
  const a = adresse(), t = surAncetres() ? `${{ a: 'Ancêtres', d: 'Descendants', ad: 'Ancêtres et descendants' }[porteeEventail()]} ${de(nomComplet(etat.moi))}` : etat.vue !== 'arbre' ? TITRES_VUES[etat.vue] : etat.choisi ? nomComplet(etat.choisi) : etat.nom ? nomAffiche(etat.nom) : filtre() ? titreDeVue() : ''; document.title = t ? `${t} · Généalogie` : 'Généalogie';
  noter(); if (a === ecrit) return; const premier = !ecrit || lecture || memePage(a, ecrit); ecrit = a; ecrirePas(a, !premier);
}
function lire() {
  if (!pret) return; if ($('#visionneuse').open) $('#visionneuse').close();
  if (ecrit && location.pathname + location.search + location.hash === ecrit) return; lecture = true;
  const lu = decoder(location), { vue, x, y, nom, seul, depuis, voir = [], sans = [] } = lu, voulu = P.has(depuis) ? depuis : depart(); if (voulu !== etat.moi) { changerMoi(voulu); CENTRE = centre(); dispositions.clear(); etat.plus = new Set(); monde.d = null; etat.racine = null; }
  const premier = !monde.d, lignee = { branche: 'b', ancetres: 'a', descendants: 'd' }[vue], avant = calculVue().cle, contexte = { vue, exact: lu.q.has('exact'), premier };
  poserVue(lignee && P.has(x) ? [`${lignee}.${x}`, ...voir] : anciensDescendants(vue, lu.q, voir), sans); const refaire = lireParametres(lu.q, contexte), change = calculVue().cle !== avant, [type, id] = genreVue();
  const versArbre = vue === 'tout' || Object.hasOwn(ARBRES, vue); // ailleurs, il se refait sans retenir la page
  if (premier || change || type !== etat.type || id !== etat.racine) { etat.choisi = etat.nom = null; eclairer(); peindreVues(); if (premier || versArbre) planter(type, id, !premier); else { etat.type = type; etat.racine = type === 'tout' ? null : id; plusTard('planter'); } }
  else if (refaire) { recadrer(); if (versArbre) replacer(false); else plusTard('replacer'); }
  if (change) annoncer(); peindreReglages();
  if (vue === 'noms') montrerNoms(); else if (vue === 'vies') { lireVies(x, y); montrerVies(); } else if (vue === 'stats') { etat.choisi = P.has(y) ? y : null; etat.nom = !etat.choisi && nom && parNom.has(nom) ? nom : null; etat.seul = Boolean(seul && etat.nom); eclairer(); montrerStats(); } else if (vue === 'preuves') montrerPreuves(); else if (vue === 'admin') montrerAdmin(x); else if (vue === 'lien') montrerLien(P.has(x) ? x : etat.moi, P.has(y) ? y : null);
  else if (vue === 'carte') { etat.choisi = x === 'personne' && P.has(y) ? y : null; etat.nom = nom && parNom.has(nom) ? nom : null; etat.seul = Boolean(seul && etat.nom); eclairer(); LaCarte.lire(x, y, lu.q); montrer('carte'); }
  else if (vue === 'ancetres' && !etat.moi) montrerStats(); else if (vue === 'ancetres') { etat.choisi = P.has(y) ? y : null; etat.nom = !etat.choisi && nom && parNom.has(nom) ? nom : null; etat.seul = Boolean(seul && etat.nom); eclairer(); montrer('ancetres'); }
  else { montrer('arbre'); monde.mesurer(); etat.choisi = etat.nom = null; eclairer(); if (P.has(y)) choisir(y, { anime: !premier }); else if (nom && parNom.has(nom)) nommer(nom, seul); }
  remplir(); boutons(); legende(); peindreVues(); apresParametres(lu.q, contexte); ecrire(); lecture = false; peindreVues();
}

/* ---------- Qui regarde ---------- */

// Chacun dit une fois qui il est, sur son appareil. Sans réponse, l'arbre se lit à la troisième personne.
const pourraitEtreLa = (p) => !p.decede && p.vivant !== false && (p.ne == null ? yDe(p) > 1920 : p.ne > 1910);
// L'ancre : parmi les plus jeunes sans enfant, celui dont l'ascendance range le plus de monde. Les places se comptent en une passe, puis les personnes des douze premiers.
function choisirAncre() {
  const places = new Map(), compter = (x) => { let n = places.get(x); if (n == null) { places.set(x, 0); places.set(x, (n = P.get(x).parents.reduce((t, q) => t + 1 + compter(q), 0))); } return n; };
  const feuilles = [...P.values()].filter((p) => pourraitEtreLa(p) && !enfantsDe(p.id).length).map((p) => ({ id: p.id, n: compter(p.id) })).sort((a, b) => b.n - a.n || (a.id < b.id ? -1 : 1)).slice(0, 12);
  return (d3.greatest(feuilles, (x) => ancetres(x.id).size) || P.values().next().value).id;
}
function demanderQui() {
  fermerVolets(); const d = $('#qui');
  d.innerHTML = `<svg class="grand-logo" viewBox="0 0 512 512" aria-hidden="true"><use href="#logo"/></svg><h2>Qui êtes-vous dans la famille ?</h2><p>L’arbre partira de vous et dira comment chacun vous est lié. Ce choix reste sur cet appareil.</p><div class="champ"><input id="q-qui" type="search" autocomplete="off" placeholder="Votre prénom et votre nom" aria-label="Votre prénom et votre nom"><div class="choix" hidden></div></div><button type="button" class="plus" data-sans>${MOI ? 'Ne plus dire qui je suis' : 'Regarder sans me choisir'}</button>`;
  completer($('#q-qui'), $('#q-qui + .choix'), (id) => { d.close(); jeSuis(id); }, pourraitEtreLa); if (!d.open) d.showModal();
}
function jeSuis(id) { retenir('genealogie-moi', id || ''); MOI = id; regarderDepuis(depart()); }
$('#qui').addEventListener('click', (e) => { if (!e.target.closest('[data-sans]')) return; $('#qui').close(); if (MOI) jeSuis(null); });
$('#qui').addEventListener('close', () => { if (relire('genealogie-moi') == null) retenir('genealogie-moi', ''); });

addEventListener('popstate', (e) => { window.avantDeNaviguer?.(e); lire(); });
let taille = 0; new ResizeObserver(() => { if (!monde.d) return; const loin = monde.v.k <= monde.kTout * 1.05; marges(); monde.mesurer(); if (loin && !etat.choisi) monde.tout(0); clearTimeout(taille); taille = setTimeout(() => { if (etat.vue === 'lien' && pret) montrerLien(); }, 150); }).observe($('#scene'));

for (const m of [COUCHE, matchMedia('(max-width: 820px)')]) m.addEventListener('change', () => { // téléphone tourné : autre forme d'écran, autre disposition
  volet(false); if (petit() || COUCHE.matches) legendeOuverte = false; if (!monde.d) return; dispositions.clear(); requestAnimationFrame(() => { planter(etat.type, etat.racine, false); eclairer(); if (etat.choisi) monde.vers(proches(etat.choisi), 0, 0.85, etat.choisi); });
});

const EN_LIGNE = !['127.0.0.1', 'localhost'].includes(location.hostname);
async function demarrer() {
  try {
    await Promise.all([chargerFamille(), chargerCatalogue(), chargerCelebres(), chargerHistoires(), chargerVies(), chargerArmes()]); poserCelebres(); poserVies(); poserArmes(); poserPhotos();
  } catch (err) {
    if (EN_LIGNE) { $('#titre').textContent = 'Session terminée'; contenu.innerHTML = '<div class="chapeau"><h2>Session terminée</h2><p>Reconnectez-vous pour revoir l’arbre.</p><button type="button" class="fort">Se reconnecter</button></div>'; $('.chapeau .fort').onclick = () => location.reload(); return; }
    $('#titre').textContent = 'Données locales inaccessibles';
    $('#sous').textContent = 'Lancez le serveur local privé : python3 maquettes/serveur.py';
    contenu.innerHTML = `<div class="chapeau"><h2>Démarrage local</h2><p>L’application lit directement <code>donnees/famille.json</code> en local. Ouvrez-la via <code>python3 maquettes/serveur.py</code> puis <code>http://127.0.0.1:4180/</code>.</p></div>`;
    return;
  }
  if (!P.size) {
    $('#titre').textContent = 'Aucune donnée familiale';
    $('#sous').textContent = 'Le fichier donnees/famille.json est vide.';
    return;
  }
  poserDocuments();
  ANCRE = choisirAncre(); const garde = relire('genealogie-moi'); MOI = P.has(garde) ? garde : null; etat.moi = depart();
  if (petit()) $('#q').placeholder = 'Chercher';
  construireParNom(); CENTRE = centre(); comptes.clear(); numeroter(); changerMoi(etat.moi); pret = true; JUSQUE = palierParDefaut(centre()); coupes();
  construireIndex(); poserVues();
  lire(); if (garde == null && ecrit === '/') demanderQui();
  document.dispatchEvent(new Event('genealogie:pret')); alleger(chargerFamille.lu);
}
