// Personnalités : leurs portraits posés sur l'arbre, une galerie dans la colonne, une frise, et la visite de l'un à l'autre.
// Les fiches viennent de donnees/personnalites.json, les images de donnees/portraits/. Sans elles, l'application marche comme avant.

const DOMAINES = { lettres: 'Lettres et arts', couronne: 'Rois et princes', armes: 'Armes', etat: 'Droit et État', foi: 'Église', affaires: 'Affaires' };
const TRIS = { renom: 'Plus connus', epoque: 'Époque', lien: 'Lien' };
const VIP = new Map(); let FAMILLES_CONNUES = [], domaineVip = null, triVip = 'renom';
const photoDe = (id, petit = false) => `/donnees/portraits/${petit ? 'petit/' : ''}${encodeURIComponent(id)}.jpg`;
const modeCelebres = () => monde.opt.personnalites || choixFiltres.has('celebre');
const nomCourt = (id) => VIP.get(id)?.court || nomAffiche(P.get(id).nom) || P.get(id).prenom;

async function chargerCelebres() {
  try { const r = await fetch('/donnees/personnalites.json', { cache: 'no-store' }); if (r.ok) chargerCelebres.lu = await r.json(); } catch {}
}
function poserCelebres({ personnes = [], familles = [] } = chargerCelebres.lu || {}) {
  VIP.clear(); personnes.forEach((e, i) => { const p = P.get(e.id); if (!p) return; VIP.set(e.id, { ...e, ordre: i }); p.celebre = e.accroche || p.celebre; p.photo = e.portrait ? photoDe(e.id, true) : null; });
  let n = VIP.size; for (const p of P.values()) if (p.celebre && !VIP.has(p.id)) VIP.set(p.id, { id: p.id, accroche: p.celebre, domaine: null, rang: 3, ordre: n++ });
  FAMILLES_CONNUES = familles.filter((f) => [...P.values()].some((p) => p.nom === f.nom));
}

/* ---------- Sur l'arbre ---------- */

const IMAGES = new Map(); // une image par personne, chargée quand on en a besoin
function imageDe(id) {
  const src = VIP.has(id) && P.get(id).photo; if (!src) return null; let i = IMAGES.get(src);
  if (!i) { i = new Image(); i.onload = () => monde.demander(); i.src = src; IMAGES.set(src, i); }
  return i.complete && i.naturalWidth ? i : null;
}
// Qui a un médaillon, et qui attend plus haut : ceux que le réglage cache se rangent en pile au bout de la lignée qui mène à eux.
let medaillesPour = {};
function medailles() {
  const { d, repere = null } = monde; if (!modeCelebres() || !d || etat.vue !== 'arbre') return null;
  if (medaillesPour.d === d && medaillesPour.repere === repere) return medaillesPour;
  const tous = [...VIP.keys()].filter((id) => (!repere || repere.has(id)) && (!domaineVip || VIP.get(id).domaine === domaineVip)).sort((a, b) => VIP.get(a).ordre - VIP.get(b).ordre), ici = tous.filter((id) => d.pos.has(id)), loin = tous.filter((id) => !d.pos.has(id) && planCourant.tous.has(id)), piles = new Map(), dans = new Map();
  if (loin.length) {
    const plus = new Map(); // caché -> la marque la plus proche
    for (const m of d.marques || []) if (m.type === 'haut') for (const x of m.ids) { const A = ancetres(x); for (const id of loin) { const n = A.get(id); if (n != null && !(plus.get(id)?.n <= n)) plus.set(id, { n, m }); } }
    for (const [id, { m }] of plus) { if (!piles.has(m)) piles.set(m, { ...m, celebres: [] }); piles.get(m).celebres.push(id); dans.set(id, piles.get(m)); }
    for (const p of piles.values()) { p.celebres.sort((a, b) => VIP.get(a).ordre - VIP.get(b).ordre); p.t = p.celebres.length > 1 ? `${p.celebres.length} personnalités plus haut` : `${nomCourt(p.celebres[0])}, plus haut`; }
  }
  return medaillesPour = { d, repere, ici, loin, piles: [...piles.values()].sort((a, b) => VIP.get(a.celebres[0]).ordre - VIP.get(b.celebres[0]).ordre), dans };
}
const poses = new Map(); let ouverture = 0, pileVisee = null; // poses : où se trouve chaque médaillon par rapport à sa fiche, pour qu'il glisse au lieu de sauter
const ANGLES = [-90, -62, -118, -36, -144, -76, -104].map((a) => a * Math.PI / 180), ANNEAUX_VIP = [12, 46, 84, 126, 172, 222];
function dessinerMedailles({ c, k, tx, ty, l, h, coul, police, T, place, boites, eclaire }) {
  const M = medailles(); monde.sansPays = Boolean(M) && !monde.nom; if (!M) { poses.clear(); return; }
  const calme = monde.calme.matches, t = performance.now(), etroit = l < 600, gros = etroit ? 0.82 : 1, pris = [], zones = []; let bouge = false;
  // Chacun garde la place de son nom, écrit au-dessus de lui.
  const touche = (x, y, r, b) => Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - y, 0, y - b[3])) < r + 3, mot = (x, y, r, w) => (w ? [Math.max(4, Math.min(x - w, l - 4 - 2 * w)), y - r - 20, Math.max(4 + 2 * w, Math.min(x + w, l - 4)), y - r - 4] : null);
  const libre = (x, y, r, w) => { const m = mot(x, y, r, w); return x - r > 4 && x + r < l - 4 && y - r - (w ? 20 : 0) > monde.plafond && !pris.some((q) => Math.hypot(q.x - x, q.y - y) < q.r + r + 4 || (q.m && touche(x, y, r, q.m)) || (m && (touche(q.x, q.y, q.r, m) || (q.m && q.m[0] < m[2] && q.m[2] > m[0] && q.m[1] < m[3] && q.m[3] > m[1])))); };
  const poser = (cle, ax, ay, r, i, w = 0) => { // au-dessus de la fiche, sinon un peu plus loin ; la même place d'une image à l'autre tant qu'elle est libre
    const avant = poses.get(cle); let but = null;
    const essais = [...(avant?.q ? [avant.q] : []), ...ANNEAUX_VIP.flatMap((e) => ANGLES.map((an) => [an, e]))];
    for (const [j, [an, e]] of essais.entries()) { if (j === 0 && avant?.q && e > ANNEAUX_VIP[0] && t - avant.t > 400) continue; const x = ax + Math.cos(an) * (r + e), y = ay + Math.sin(an) * (r + e); if (libre(x, y, r, w)) { but = { x, y, q: [an, e] }; break; } }
    if (!but && w) return poser(cle, ax, ay, r, i); // pas de place pour le nom : le visage seul
    if (!but) { poses.delete(cle); return null; }
    const dx = but.x - ax, dy = but.y - ay, o = avant || { dx, dy, t, q: but.q }; if (o.q !== but.q && (o.q[0] !== but.q[0] || o.q[1] !== but.q[1])) { o.q = but.q; o.t = t; }
    const f = calme ? 1 : 0.24; o.dx += (dx - o.dx) * f; o.dy += (dy - o.dy) * f; if (Math.abs(dx - o.dx) + Math.abs(dy - o.dy) > 0.6) bouge = true; else { o.dx = dx; o.dy = dy; } poses.set(cle, o);
    const p = calme ? 1 : Math.max(0, Math.min(1, (t - ouverture - Math.min(i, 24) * 22) / 260)); if (p < 1) bouge = true; pris.push({ x: but.x, y: but.y, r, m: mot(but.x, but.y, r, w) });
    return { x: ax + o.dx, y: ay + o.dy, s: 1 - (1 - p) ** 3, nomme: w > 0 };
  };
  const rond = (id, x, y, r, trait, epais) => {
    const im = imageDe(id), p = P.get(id); c.beginPath(); c.arc(x, y, r + epais, 0, 7); c.fillStyle = coul.carte; c.fill(); c.beginPath(); c.arc(x, y, r, 0, 7);
    if (im) { c.save(); c.clip(); c.drawImage(im, x - r, y - r, 2 * r, 2 * r); c.restore(); } else { c.fillStyle = coul.fond; c.fill(); c.fillStyle = rgba(T(id), 0.22); c.fill(); c.fillStyle = coul.texte; c.font = `600 ${Math.round(r * 0.72)}px ${police}`; c.textAlign = 'center'; c.fillText(initialesDe(p), x, y + 1); }
    c.beginPath(); c.arc(x, y, r + epais / 2, 0, 7); c.strokeStyle = trait; c.lineWidth = epais; c.stroke();
  };
  const faits = [], points = []; c.textBaseline = 'middle';
  M.ici.forEach((id, i) => {
    const g = M.d.pos.get(id), [gx, gy] = place(g), ax = tx + (gx + g.w / 2) * k, ay = ty + gy * k; if (ax < -40 || ax > l + 40 || ay < monde.plafond - 16 || ay > h + 60) return;
    const r = [0, 27, 22, 18][VIP.get(id).rang || 3] * gros, corps = r > 24 * gros ? 13 : 12; c.font = `600 ${corps}px ${police}`; const o = poser(id, ax, ay, r, i, k > 0.62 ? 0 : c.measureText(nomCourt(id)).width / 2 + 3); if (o) faits.push({ id, r, ax, ay, ...o }); else points.push({ id, ax, ay });
  });
  M.piles.forEach((m, i) => { const ax = tx + m.x * k, ay = ty + m.y * k - (k >= 0.62 ? Math.max(m.d * k, 17) + 11 : 10); if (ax < -30 || ax > l + 30 || ay < monde.plafond - 16 || ay > h + 40) return; const n = Math.min(3, m.celebres.length), r = 13 * gros, o = poser(`~${m.ids[0]}`, ax, ay, r + (n - 1) * r * 0.62 + 2, i + 8); if (o) faits.push({ pile: m, n, r, ax, ay, ...o }); });
  const vise = (f) => (f.id ? f.id === monde.survol : f.pile === monde.marqueSurvol || f.pile === pileVisee), eteint = (f) => eclaire && (monde.trace || monde.nom) && !vise(f) && !(f.id && eclaire(f.id));
  for (const f of faits) if (f.s > 0.02) { c.globalAlpha = (eteint(f) ? 0.25 : 0.9) * f.s; c.beginPath(); c.moveTo(f.ax, f.ay - 1); c.lineTo(f.x, f.y); c.strokeStyle = f.id ? rgba(T(f.id)) : coul.trait; c.lineWidth = f.id ? 2 : 1.3; if (!f.id) c.setLineDash([2, 3]); c.stroke(); c.setLineDash([]); }
  for (const { id, ax, ay } of points) { c.globalAlpha = 1; c.beginPath(); c.arc(ax, ay - 5, 4.5, 0, 7); c.fillStyle = rgba(T(id)); c.fill(); c.strokeStyle = coul.carte; c.lineWidth = 1.5; c.stroke(); zones.push({ id, x0: ax - 6, y0: ay - 11, x1: ax + 6, y1: ay + 1 }); }
  for (const f of [...faits].sort((a, b) => vise(a) - vise(b))) {
    const v = vise(f), s = f.s * (v ? 1.2 : 1), r = f.r * s; if (r < 1) continue; c.globalAlpha = eteint(f) ? 0.3 : 1;
    c.save(); c.shadowColor = monde.sombre ? 'rgba(0,0,0,.6)' : 'rgba(16,18,20,.28)'; c.shadowBlur = (v ? 16 : 8) * monde.dpr; c.shadowOffsetY = 2 * monde.dpr;
    if (f.id) { c.beginPath(); c.arc(f.x, f.y, r + 2, 0, 7); c.fillStyle = coul.carte; c.fill(); c.restore(); rond(f.id, f.x, f.y, r, f.id === monde.choisi ? coul.texte : v ? coul.accent : rgba(T(f.id)), 2.6); zones.unshift({ id: f.id, x0: f.x - r, y0: f.y - r, x1: f.x + r, y1: f.y + r }); boites.push([f.x - r - 3, f.y - r - 3, f.x + r + 3, f.y + r + 3]); } else {
      c.restore(); const w = (f.n - 1) * f.r * 1.24 * f.s; for (let i = f.n - 1; i >= 0; i--) rond(f.pile.celebres[i], f.x - w / 2 + i * f.r * 1.24 * f.s, f.y, r, v ? coul.accent : coul.carte, 2);
      const reste = f.pile.celebres.length - f.n; if (reste > 0 && f.s > 0.9) { const mot = `+${reste}`; c.font = `600 11px ${police}`; const L = c.measureText(mot).width / 2 + 6, x = f.x + w / 2 + r * 0.8, y = f.y + r * 0.8; c.beginPath(); c.roundRect(x - L, y - 8, 2 * L, 16, 8); c.fillStyle = coul.texte; c.fill(); c.fillStyle = coul.fond; c.textAlign = 'center'; c.fillText(mot, x, y + 0.5); }
      const L = w / 2 + r + 2; zones.unshift({ marque: f.pile, x0: f.x - L, y0: f.y - r, x1: f.x + L, y1: f.y + r }); boites.push([f.x - L, f.y - r, f.x + L, f.y + r]);
    }
  }
  // Leurs noms, là où il reste de la place
  c.textAlign = 'center'; c.lineJoin = 'round';
  for (const f of faits) if (f.id && f.s > 0.6) {
    const v = vise(f); if (!f.nomme && !v) continue; const r = f.r * (v ? 1.2 : 1); c.font = `600 ${v ? 13.5 : f.r > 24 * gros ? 13 : 12}px ${police}`; const mot = nomCourt(f.id), w = c.measureText(mot).width / 2 + 3, x = Math.max(w + 4, Math.min(l - w - 4, f.x)), y = f.y - r - 11, b = [x - w, y - 7, x + w, y + 7];
    boites.push(b);
    c.globalAlpha = eteint(f) ? 0.35 : (f.s - 0.6) / 0.4; c.strokeStyle = coul.fond; c.lineWidth = 4.5; c.strokeText(mot, x, y); c.fillStyle = coul.texte; c.fillText(mot, x, y);
  }
  c.globalAlpha = 1; monde.zones.unshift(...zones); if (bouge) monde.demander();
}
monde.surcouche = dessinerMedailles;
function venirCelebres(m) { // une pile : on fait venir ceux qu'elle garde, avec le chemin qui mène à eux
  bulle.hidden = true; const ids = m.celebres; if (ids.length === 1) { choisir(ids[0]); return; } rendreVisibles(ids); monde.vers([...ids, ...m.ids], 900, 0.85);
}
function bullePile(m) {
  return `<div class="bulle-pile">${m.celebres.slice(0, 5).map((id) => `<div>${portrait(P.get(id))}<div><b>${html(nomCourt(id))}</b><br><span>${html(VIP.get(id).accroche || '')}</span></div></div>`).join('')}</div><span>${m.celebres.length > 5 ? `Et ${m.celebres.length - 5} autres. ` : ''}Toucher pour ${m.celebres.length > 1 ? 'les amener' : 'l’amener'} sur l’arbre.</span>`;
}

/* ---------- Dans la colonne ---------- */

const lienVip = (id) => (id === etat.moi ? null : lien(etat.moi, id));
const triIci = () => (!etat.moi && triVip === 'lien' ? 'renom' : triVip); // « Lien » n'a de sens que depuis quelqu'un
function ordreVip(ids = [...(monde.repere || VIP.keys())].filter((id) => VIP.has(id))) {
  const v = (id) => VIP.get(id).ordre, tri = triIci(), dist = new Map(ids.map((id) => [id, tri === 'lien' ? (lienVip(id)?.chemin.length ?? 999) : 0]));
  return ids.sort((a, b) => (tri === 'epoque' ? yDe(P.get(b)) - yDe(P.get(a)) : tri === 'lien' ? dist.get(a) - dist.get(b) : 0) || v(a) - v(b));
}
const ROMAINS = ['', 'Ier', 'IIe', 'IIIe', 'IVe', 'Ve', 'VIe', 'VIIe', 'VIIIe', 'IXe', 'Xe', 'XIe', 'XIIe', 'XIIIe', 'XIVe', 'XVe', 'XVIe', 'XVIIe', 'XVIIIe', 'XIXe', 'XXe', 'XXIe'];
function groupeVip(id) {
  if (triVip === 'epoque') return `Nés au ${ROMAINS[Math.floor((yDe(P.get(id)) - 1) / 100) + 1]} siècle`;
  if (triIci() === 'lien') { const r = monde.chemins.get(id)?.role; return r === 'moi' || r === 'direct' ? 'En ligne directe' : r === 'sang' ? 'Cousins, oncles et tantes' : 'Par alliance'; }
  return '';
}
const visage = (id) => { const p = P.get(id), e = VIP.get(id); return `<button type="button" class="visage" data-id="${html(id)}" style="--c:${couleurDe(id)}">${p.photo ? `<img src="${p.photo}" alt="" loading="lazy" width="128" height="128">` : `<span class="sans" aria-hidden="true">${html(initialesDe(p))}</span>`}<b>${html(nomCourt(id))}</b><i>${html(annees(p).replace(/^†$/, ''))}</i></button>`; };
function frise(ids) { // un point par personne, à sa date de naissance
  const xs = ids.map((id) => [id, yDe(P.get(id))]).sort((a, b) => a[1] - b[1]); if (xs.length < 4) return '';
  const a = Math.floor(xs[0][1] / 100) * 100, b = Math.max(a + 200, Math.ceil(xs.at(-1)[1] / 100) * 100), X = (y) => 3 + 94 * (y - a) / (b - a), rangs = []; let haut = 0;
  const pts = xs.map(([id, y]) => { let r = 0; while (rangs[r] != null && X(y) - rangs[r] < 3.4) r++; rangs[r] = X(y); haut = Math.max(haut, r); return [id, y, r]; }), pas = (b - a) / 100 > 7 ? 200 : 100;
  return `<div class="frise" style="--n:${haut + 1}">${pts.map(([id, y, r]) => `<button type="button" tabindex="-1" data-id="${html(id)}" aria-label="${html(nomCourt(id))}" style="left:${X(y).toFixed(2)}%;--r:${r};--c:${couleurDe(id)}"></button>`).join('')}${d3.range(a, b + 1, pas).map((y) => `<span style="left:${X(y).toFixed(2)}%">${y}</span>`).join('')}</div>`;
}
function colonneCelebres() {
  const base = [...VIP.keys()], ids = ordreVip(), cachees = medailles()?.loin.length || 0, parDomaine = Object.entries(DOMAINES).map(([k, t]) => [k, t, base.filter((id) => VIP.get(id).domaine === k).length]).filter((x) => x[2]);
  let precedent = null; const grille = ids.map((id) => { const g = groupeVip(id), t = g !== precedent ? `${precedent != null ? '</div>' : ''}${g ? `<h3>${g}</h3>` : ''}<div class="visages">` : ''; precedent = g; return t + visage(id); }).join('') + (ids.length ? '</div>' : '');
  return `<button type="button" class="fermer" data-quitter><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg>${etat.moi ? 'Branches' : 'La famille'}</button>
    <div class="chapeau"><h2>Personnalités</h2><p>${pluriel(ids.length, 'personne')} de l’arbre ${ids.length > 1 ? 'ont' : 'a'} laissé un nom. ${matchMedia('(hover: none)').matches ? 'Touchez' : 'Passez sur'} un visage pour voir le chemin qui y mène.</p></div>
    <button type="button" class="fort large" data-visite="0">Commencer la visite</button>
    ${frise(ids)}
    <div class="puces domaines">${parDomaine.map(([k, t, n]) => `<button type="button" data-domaine="${k}" aria-pressed="${domaineVip === k}">${t} <small>${n}</small></button>`).join('')}</div>
    <div class="groupe tris" role="group" aria-label="Ranger par">${Object.entries(TRIS).filter(([k]) => etat.moi || k !== 'lien').map(([k, t]) => `<button type="button" data-tri="${k}" aria-pressed="${triIci() === k}">${t}</button>`).join('')}</div>
    ${cachees ? `<p class="note">${cachees > 1 ? `${nombre(cachees)} sont plus haut que l’arbre affiché : leurs visages attendent en pile au bout des lignées.` : 'Une est plus haut que l’arbre affiché.'}</p>` : ''}
    ${grille}
    ${FAMILLES_CONNUES.length && !domaineVip ? `<h3>Familles connues</h3>${FAMILLES_CONNUES.map((f) => `<button type="button" class="famille-connue" data-nom="${html(f.nom)}"><b>${html(nomAffiche(f.nom))} <small>${nombre(gensDuNom(f.nom).length)}</small></b><span>${html(f.accroche)}</span></button>`).join('')}` : ''}
    <p class="note">Avant 1500, la plupart des liens viennent d’un seul arbre en ligne. Ce sont des pistes, pas des preuves.</p>`;
}
// Dans la fiche d'une personne : son portrait en grand, ce qu'on en retient, d'où vient l'image, et la suite de la visite.
function enteteVip(id) {
  if (!VIP.has(id) || !modeCelebres()) return ''; const ids = ordreVip(), i = ids.indexOf(id), n = ids.length; if (i < 0 || n < 2) return '';
  const vers = (j, t, fleche) => `<button type="button" data-visite="${(j + n) % n}" aria-label="${t}" title="${html(nomCourt(ids[(j + n) % n]))}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="${fleche}"/></svg></button>`;
  return `<div class="visite">${vers(i - 1, 'Précédent', 'M10 3 5 8l5 5')}<span>${i + 1} sur ${n}</span>${vers(i + 1, 'Suivant', 'm6 3 5 5-5 5')}</div>`;
}
function detailsVip(id) {
  const e = VIP.get(id); if (!e) return ''; const c = P.get(id).photoAjoutee ? null : e.portrait; // le crédit ne vaut que pour le portrait d'origine
  const credit = c && (c.legende || c.auteur || c.licence || c.page)
    ? `<span>${html(c.legende || 'Image')}${c.auteur ? `, ${html(c.auteur)}` : ''}${c.licence || c.page ? `. ${[c.licence ? html(c.licence) : '', c.page ? `<a href="${html(c.page)}" target="_blank" rel="noopener noreferrer">Wikimedia Commons</a>` : ''].filter(Boolean).join(', ')}` : ''}.</span>`
    : '';
  return `${e.faits?.length ? `<ol class="reperes">${e.faits.map(([an, t]) => `<li><b>${html(an)}</b><span>${html(t)}</span></li>`).join('')}</ol>` : ''}
    ${e.wiki || credit ? `<p class="credit">${e.wiki ? `<a href="${html(e.wiki)}" target="_blank" rel="noopener noreferrer">Lire sur Wikipédia</a>` : ''}${credit}</p>` : ''}`;
}
const appelVip = () => { // en haut des branches : quelques visages pour donner envie
  const ids = [...VIP.keys()].filter((id) => P.get(id).photo).sort((a, b) => VIP.get(a).ordre - VIP.get(b).ordre).slice(0, 5); if (ids.length < 3) return '';
  return `<button type="button" class="appel" data-celebres><span class="tas">${ids.map((id) => `<img src="${P.get(id).photo}" alt="" width="34" height="34">`).join('')}</span><span class="t"><b>${pluriel(VIP.size, 'personnalité')}</b><small>Les voir sur l’arbre</small></span></button>`;
};

/* ---------- Commandes ---------- */

let etaitVip = false;
function celebresChange() { // appelé dès que les filtres changent
  const on = modeCelebres(); window.Affichage?.suivre(); if (!on) domaineVip = null;
  if (on !== etaitVip) { etaitVip = on; poses.clear(); ouverture = performance.now() + 120; if (monde.d && etat.vue === 'arbre' && !etat.choisi && !etat.nom) remplir(); }
}
function basculerCelebres() {
  if (!pret || !monde.d) return; fermerVolets(); if (modeCelebres() && etat.vue === 'arbre') { quitterCelebres(); return; }
  if (etat.vue !== 'arbre') { montrer('arbre'); marges(); monde.mesurer(); } if (etat.choisi || etat.nom) eteindre(); Affichage.changer('personnalites', true); marges(); monde.tout(700); ecrire();
}
function quitterCelebres() { if (etat.choisi || etat.nom) eteindre(); choixFiltres.delete('celebre'); if (monde.opt.personnalites) Affichage.changer('personnalites', false); appliquerFiltres(); marges(); }
function visiter(i) { const ids = ordreVip(); if (ids.length) choisir(ids[i % ids.length]); }
contenu.addEventListener('click', (e) => {
  const b = e.target.closest('[data-quitter],[data-domaine],[data-tri],[data-visite],[data-celebres]'); if (!b) return; const x = b.dataset;
  if ('quitter' in x) quitterCelebres(); else if ('celebres' in x) basculerCelebres(); else if (x.visite) visiter(+x.visite);
  else if (x.domaine) { domaineVip = domaineVip === x.domaine ? null : x.domaine; ouverture = performance.now(); appliquerFiltres(); remplir(); } else if (x.tri) { triVip = x.tri; remplir(); }
});
{ // passer sur un visage de la galerie l'éclaire sur l'arbre, avec son chemin
  let vu = null; const viser = (id) => {
    if (id === vu) return; vu = id; pileVisee = null; const g = id && monde.d?.pos.get(id); if (!g && id) pileVisee = medailles()?.dans.get(id) || null; monde.viser(g || null); monde.demander();
  };
  contenu.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse' || !modeCelebres() || etat.choisi) return; const b = e.target.closest('.visage,.frise button'), id = b?.dataset.id || null; viser(id);
    if (!id) { bulle2.hidden = true; return; } bulle2.innerHTML = bullePersonne(id); bulle2.hidden = false; const r = b.getBoundingClientRect(), L = bulle2.offsetWidth, H = bulle2.offsetHeight;
    bulle2.style.transform = `translate(${Math.max(8, cote.getBoundingClientRect().left - L - 10)}px,${Math.max(8, Math.min(innerHeight - H - 8, r.top + r.height / 2 - H / 2))}px)`;
  });
  contenu.addEventListener('pointerleave', () => { viser(null); if (modeCelebres()) bulle2.hidden = true; }); contenu.addEventListener('click', () => { vu = null; pileVisee = null; if (modeCelebres()) bulle2.hidden = true; });
}

Promise.all(['500 12px Geist', '600 12px Geist'].map((f) => document.fonts.load(f))).catch(() => {}).finally(demarrer);
