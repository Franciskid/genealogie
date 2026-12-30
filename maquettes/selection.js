// Sélectionner une zone : un cadre tracé sur l'arbre ou la carte, ceux qu'il entoure s'allument, et une barre dit quoi en faire.
// Branchements : menu.js (l'ordre des groupes, le bilan), vues.js (le filtre « sel »), carte.js (les anneaux, le cadrage).

/* ---------- Une sélection dans l'adresse ---------- */

// Chaque personne est dite par six signes tirés de son identifiant : ils ne changent pas quand d'autres sont ajoutées ou retirées.
const SIGNES_CODE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function codeSel(id) {
  let a = 0x811c9dc5, b = 0x01000193; for (let i = 0; i < id.length; i++) { const x = id.charCodeAt(i); a = Math.imul(a ^ x, 0x01000193); b = Math.imul(b ^ x, 0x85ebca6b); b ^= b >>> 13; }
  a ^= a >>> 15; b ^= b >>> 16; let r = ''; for (const n of [a >>> 14, b >>> 14]) r += SIGNES_CODE[(n >> 12) & 63] + SIGNES_CODE[(n >> 6) & 63] + SIGNES_CODE[n & 63]; return r;
}
const encoderSel = (ids) => [...ids].map(codeSel).sort().join('');
let tableSel = null; // code -> identifiants, pour les gens connus
function decoderSel(v, gens) { // un signe inconnu (personne retirée, lien abîmé) est simplement ignoré
  if (tableSel?.gens !== gens || tableSel.n !== gens.size) { const m = new Map(); for (const id of gens.keys()) { const c = codeSel(id); m.set(c, [...(m.get(c) || []), id]); } tableSel = { gens, n: gens.size, m }; }
  const r = []; for (let i = 0; i + 6 <= v.length; i += 6) r.push(...(tableSel.m.get(v.slice(i, i + 6)) || [])); return [...new Set(r)];
}

/* ---------- Ce qu'on calcule d'une sélection ---------- */

const ajuster = (base, pris, mode) => (mode === 'ajouter' ? new Set([...base, ...pris]) : mode === 'retirer' ? new Set([...base].filter((x) => !pris.has(x))) : new Set(pris));
function dansCadre(pos, x0, y0, x1, y1) { // ceux dont le milieu de la fiche est dans le cadre
  const r = new Set(); for (const [id, g] of pos) { const x = g.x + g.w / 2, y = g.y + g.h / 2; if (x >= x0 && x <= x1 && y >= y0 && y <= y1) r.add(id); } return r;
}
// L'ancêtre commun le plus proche de toute la sélection (ou le couple). On rend la main tous les vingt : des milliers de personnes ne figent pas la page.
function* ancetreDeTous(ids, parents, couple) {
  let communs = null, n = 0;
  for (const id of ids) {
    const d = new Map([[id, 0]]); for (const [x, k] of d) for (const q of parents(x)) if (!d.has(q)) d.set(q, k + 1);
    if (!communs) communs = d; else for (const [a, k] of communs) { const x = d.get(a); if (x === undefined) communs.delete(a); else if (x > k) communs.set(a, x); }
    if (!communs.size) return { ids: [], autres: 0 };
    if (++n % 20 === 0) yield n;
  }
  const plusHauts = new Set(); for (const a of communs.keys()) for (const q of parents(a)) plusHauts.add(q);
  const proches = [...communs.keys()].filter((a) => !plusHauts.has(a)).sort((a, b) => communs.get(a) - communs.get(b)); if (!proches.length) return { ids: [], autres: 0 };
  const [a] = proches, b = proches.find((x) => x !== a && couple(a, x));
  return { ids: b ? [a, b] : [a], autres: proches.length - (b ? 2 : 1) };
}
// Eux, et ceux par qui ils se tiennent : le plus court chemin de chacun à ceux déjà reliés (au-delà de cent cinquante, tous depuis le premier).
function relierTous(ids, voisins) {
  const l = [...ids], tenus = new Set(l.slice(0, 1)), reste = new Set(l.slice(1));
  while (reste.size) {
    const venu = new Map([...tenus].map((x) => [x, null])); let touche = 0;
    for (const x of venu.keys()) {
      for (const y of voisins(x)) if (!venu.has(y)) { venu.set(y, x); if (reste.has(y)) { for (let z = y; z && !tenus.has(z); z = venu.get(z)) { tenus.add(z); reste.delete(z); } touche++; } }
      if ((touche && l.length <= 150) || !reste.size) break;
    }
    if (!touche) break; // ceux qui restent ne sont reliés à personne
  }
  for (const x of reste) tenus.add(x); return tenus;
}

/* ---------- L'état ---------- */

const SEL = new Set();
let trace = null; // le cadre qu'on trace : { mode, surface, base, voile, cadre, depart, ici, doigts }
const CLE_SEL = 'genealogie-selections', PLACE_ADRESSE = 6000;
const gardees = () => { try { return JSON.parse(sessionStorage.getItem(CLE_SEL)) || {}; } catch { return {}; } };
// La valeur du filtre « sel » : les signes de chacun, ou, si l'adresse deviendrait trop longue, une clé qui ne vaut que dans cet onglet.
function valeurSel(ids) {
  const v = encoderSel(ids); if (v.length + JSON.stringify(VUE).length + 300 <= PLACE_ADRESSE) return v;
  const cle = `~${Math.random().toString(36).slice(2, 10)}`, l = gardees(); l[cle] = [...ids]; try { sessionStorage.setItem(CLE_SEL, JSON.stringify(l)); } catch {} selSession.set(cle, [...ids]);
  signaler('Sélection trop grande pour le lien : elle ne vaut que dans cet onglet'); return cle;
}
const selSession = new Map();
const selectionDe = (v) => (v[0] === '~' ? (selSession.get(v) || gardees()[v] || []).filter((x) => P.has(x)) : decoderSel(v, P));

const surface = () => (etat.vue === 'arbre' || etat.vue === 'carte' ? etat.vue : null);
function peindreSel() { if (etat.vue === 'carte') LaCarte.G.map?.triggerRepaint(); monde.demander(); peindreBarre(); }
function viderSel() { SEL.clear(); quitterTrace(false); peindreSel(); }
function basculerSel(id) { SEL.has(id) ? SEL.delete(id) : SEL.add(id); peindreSel(); }

/* ---------- Ce qui s'allume ---------- */

const accent = () => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
function dessinerSelection(c, visibles, k) { // sur l'arbre, dans ses coordonnées : un halo, lisible même de très loin
  if (!SEL.size) return; const e = Math.max(2.5, 2.5 / k), col = accent();
  c.beginPath(); for (const [g, x, y] of visibles) if (SEL.has(g.id)) c.roundRect(x - e / 2, y - e / 2, g.w + e, g.h + e, 7 + e / 2);
  c.fillStyle = col; c.globalAlpha = 0.24; c.fill(); c.globalAlpha = 1; c.strokeStyle = col; c.lineWidth = e; c.stroke();
}
window.selectionCarte = (c, points, disques) => { // sur la carte : le nuage entier s'il est choisi en entier, sinon point par point
  if (!SEL.size) return; const col = accent(), entiers = new Set(); c.fillStyle = c.strokeStyle = col;
  c.lineWidth = 2.5; // un seul anneau autour : le nuage garde ses couleurs de branche
  for (const d of disques) if (d.g.gens.length > 5 && d.g.gens.every((id) => SEL.has(id))) { for (const id of d.g.gens) entiers.add(id); c.beginPath(); c.arc(d.x, d.y, d.R + 3.5, 0, 7); c.globalAlpha = 0.08; c.fill(); c.globalAlpha = 1; c.stroke(); }
  const seuls = points.filter((q) => SEL.has(q.id) && !entiers.has(q.id));
  c.beginPath(); for (const q of seuls) { const r = Math.max(q.r + 1.8, 3.4); c.moveTo(q.x + r, q.y); c.arc(q.x, q.y, r, 0, 7); }
  if (seuls.length < 200) { c.globalAlpha = 0.28; c.fill(); c.globalAlpha = 1; } // en foule, un fond noierait les couleurs
  c.lineWidth = seuls.length < 200 ? 1.6 : 1; c.stroke();
};

/* ---------- Tracer ---------- */

// Les deux surfaces parlent la même langue : un point de l'écran devient un point du monde, et la vue se déplace ou s'approche.
const SURFACES = {
  arbre: {
    zone: () => $('#scene'), apres: () => $('#toile'),
    monde: ([x, y]) => [(x - monde.v.x) / monde.v.k, (y - monde.v.y) / monde.v.k],
    ecran: ([x, y]) => [monde.v.x + x * monde.v.k, monde.v.y + y * monde.v.k],
    pris: (a, b) => dansCadre(monde.d.pos, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])),
    glisser: (dx, dy) => monde.sel.interrupt().call(monde.zoom.translateBy, dx / monde.v.k, dy / monde.v.k),
    zoomer: (f, p) => monde.sel.interrupt().call(monde.zoom.scaleBy, f, p),
  },
  carte: {
    zone: () => $('#carte'), apres: () => $('#points'),
    monde: (p) => LaCarte.G.map.unproject(p),
    ecran: (q) => { const p = LaCarte.G.map.project(q); return [p.x, p.y]; },
    pris: (a, b) => { // un lieu dans le cadre : ceux qu'on y montre, à cette époque et avec ces filtres
      const p = SURFACES.carte.ecran(a), q = SURFACES.carte.ecran(b), r = new Set();
      for (const g of LaCarte.G.groupes) { const [x, y] = SURFACES.carte.ecran([g.lon, g.lat]); if (x >= Math.min(p[0], q[0]) && x <= Math.max(p[0], q[0]) && y >= Math.min(p[1], q[1]) && y <= Math.max(p[1], q[1])) for (const id of g.gens) r.add(id); }
      return r;
    },
    glisser: (dx, dy) => LaCarte.G.map.panBy([-dx, -dy], { duration: 0 }),
    zoomer: (f, p) => LaCarte.G.map.zoomTo(LaCarte.G.map.getZoom() + Math.log2(f), { around: LaCarte.G.map.unproject(p), duration: 0 }),
  },
};
const sousPointeur = (x, y, doigt) => { // la personne sous un point de la fenêtre
  if (etat.vue === 'carte') { const c = LaCarte.cible(x, y, doigt); return c.sorte === 'personne' ? c.id : null; }
  const r = $('#toile').getBoundingClientRect(), q = monde.trouver(x - r.left, y - r.top, doigt ? 16 : 5, !doigt); return q?.id || null;
};

// « mode » : remplacer, ajouter ou retirer.
function commencerTrace(mode = 'remplacer') {
  const s = surface(); if (!s || (s === 'carte' && !LaCarte.G.map)) return;
  quitterTrace(false); fermerVolets(); bulle.hidden = bulle2.hidden = true; monde.viser();
  const voile = document.createElement('div'), cadre = document.createElement('i'); voile.id = 'sel-voile'; voile.append(cadre); cadre.hidden = true; SURFACES[s].apres().after(voile);
  trace = { mode, surface: s, base: new Set(SEL), voile, cadre, depart: null, ici: null, doigts: new Map(), image: 0 };
  voile.addEventListener('pointerdown', appuyer); voile.addEventListener('pointermove', bouger); voile.addEventListener('pointerup', lever); voile.addEventListener('pointercancel', perdreDoigt);
  voile.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); });
  voile.addEventListener('wheel', (e) => { e.preventDefault(); SURFACES[s].zoomer(2 ** (-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0022) * (e.ctrlKey ? 5 : 1)), local(e)); suivreTrace(); }, { passive: false });
  peindreBarre();
}
function quitterTrace(peindre = true) {
  if (!trace) return; cancelAnimationFrame(trace.image); trace.voile.remove(); trace = null; if (peindre) peindreSel();
}
const local = (e) => { const r = trace.voile.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
function appuyer(e) {
  if (e.button) return; e.preventDefault(); try { trace.voile.setPointerCapture(e.pointerId); } catch {} trace.doigts.set(e.pointerId, local(e));
  if (trace.doigts.size > 1) { if (trace.depart) { revenirBase(); trace.depart = null; trace.cadre.hidden = true; } trace.pince = true; return; } // deux doigts : on se déplace, on ne trace pas
  trace.appui = { x: e.clientX, y: e.clientY, doigt: e.pointerType !== 'mouse' }; trace.ici = local(e); trace.depart = SURFACES[trace.surface].monde(trace.ici); trace.bouge = false;
}
function bouger(e) {
  if (!trace?.doigts.has(e.pointerId)) return;
  const avant = [...trace.doigts.values()]; trace.doigts.set(e.pointerId, local(e)); const apres = [...trace.doigts.values()], S = SURFACES[trace.surface];
  if (apres.length > 1) {
    const milieu = (l) => [(l[0][0] + l[1][0]) / 2, (l[0][1] + l[1][1]) / 2], ecart = (l) => Math.hypot(l[0][0] - l[1][0], l[0][1] - l[1][1]), a = milieu(avant), b = milieu(apres);
    S.glisser(b[0] - a[0], b[1] - a[1]); if (ecart(avant) > 8 && ecart(apres) > 8) S.zoomer(ecart(apres) / ecart(avant), b); return;
  }
  if (!trace.depart) return; trace.ici = local(e);
  if (!trace.bouge && Math.hypot(e.clientX - trace.appui.x, e.clientY - trace.appui.y) < 6) return;
  if (!trace.bouge) { trace.bouge = true; trace.cadre.hidden = false; trace.image = requestAnimationFrame(defiler); }
  trace.aRevoir = true;
}
function defiler() { // une image à la fois : le bord fait avancer la vue, puis on recompte
  if (!trace?.bouge || !trace.depart) return;
  monde.geste = performance.now(); // le rangement qui s’achève attend la fin du cadre pour déplacer les fiches
  const [x, y] = trace.ici, l = trace.voile.clientWidth, h = trace.voile.clientHeight, BORD = 40, v = (p, max) => (p < BORD ? Math.min(1, (BORD - p) / BORD) : p > max - BORD ? -Math.min(1, (p - max + BORD) / BORD) : 0) * 14;
  const dx = v(x, l), dy = v(y, h - (petit() ? hauteurVolet() : 0)); if (dx || dy) SURFACES[trace.surface].glisser(dx, dy);
  if (dx || dy || trace.aRevoir) suivreTrace(); trace.image = requestAnimationFrame(defiler);
}
function suivreTrace() {
  if (!trace?.depart || !trace.bouge) return; trace.aRevoir = false; const S = SURFACES[trace.surface], a = S.ecran(trace.depart), [x, y] = trace.ici;
  Object.assign(trace.cadre.style, { left: `${Math.min(a[0], x)}px`, top: `${Math.min(a[1], y)}px`, width: `${Math.abs(x - a[0])}px`, height: `${Math.abs(y - a[1])}px` });
  const neuf = ajuster(trace.base, S.pris(trace.depart, S.monde(trace.ici)), trace.mode);
  if (neuf.size === SEL.size && [...neuf].every((id) => SEL.has(id))) return;
  SEL.clear(); for (const id of neuf) SEL.add(id); peindreSel();
}
const revenirBase = () => { SEL.clear(); for (const id of trace.base) SEL.add(id); peindreSel(); };
function perdreDoigt(e) { if (!trace) return; trace.doigts.delete(e.pointerId); if (trace.depart) { revenirBase(); trace.depart = null; trace.cadre.hidden = true; } }
function lever(e) {
  if (!trace?.doigts.has(e.pointerId)) return; trace.doigts.delete(e.pointerId);
  if (trace.pince) { if (!trace.doigts.size) trace.pince = false; return; }
  if (!trace.depart) return; cancelAnimationFrame(trace.image);
  if (trace.bouge) { trace.ici = local(e); suivreTrace(); } else { // un simple clic : la personne visée entre ou sort
    const { x, y, doigt } = trace.appui, v = trace.voile; v.style.pointerEvents = 'none'; const id = sousPointeur(x, y, doigt); v.style.pointerEvents = '';
    if (!id) { trace.depart = null; return; } basculerSel(id);
  }
  const vide = !SEL.size && trace.mode === 'remplacer'; if (vide) { trace.depart = null; trace.cadre.hidden = true; signaler('Personne dans ce cadre'); peindreBarre(); return; }
  quitterTrace();
}

// Maj + glisser (ou Alt pour retirer) trace aussi, sans passer par le menu : la vue ne bouge pas. MapLibre et d3 ne voient pas le geste.
let avale = 0;
const surSurface = (t) => (etat.vue === 'arbre' && t === $('#toile')) || (etat.vue === 'carte' && t.closest?.('#fond-carte'));
addEventListener('pointerdown', (e) => {
  const mode = e.shiftKey ? 'ajouter' : e.altKey && SEL.size ? 'retirer' : null; if (!mode || e.button || e.pointerType !== 'mouse' || trace || !surSurface(e.target)) return;
  e.stopImmediatePropagation(); e.preventDefault(); commencerTrace(mode); if (!trace) return; trace.raccourci = true; appuyer(e); avale = performance.now() + 60000;
}, true);
addEventListener('mousedown', (e) => { if (trace?.raccourci) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
addEventListener('pointerup', () => { if (avale > performance.now() + 1000) avale = performance.now() + 350; }, true);
let appuiSel = null; // où le doigt s'est posé : un glissement qui déplace la vue n'est pas un clic
addEventListener('pointerdown', (e) => { appuiSel = [e.clientX, e.clientY]; }, true);
addEventListener('click', (e) => { // le clic qui suit le geste n'ouvre rien ; tant qu'une sélection existe, un clic sur quelqu'un l'y fait entrer ou sortir
  if (performance.now() < avale) { e.stopImmediatePropagation(); e.preventDefault(); return; }
  if (!SEL.size || !surSurface(e.target) || (appuiSel && Math.hypot(e.clientX - appuiSel[0], e.clientY - appuiSel[1]) > 6)) return; const id = sousPointeur(e.clientX, e.clientY, TACTILE.matches); if (!id) return;
  e.stopImmediatePropagation(); e.preventDefault(); basculerSel(id);
}, true);
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || MENU || document.querySelector('dialog[open]') || (!trace && (!SEL.size || !surface() || e.target.matches?.('input,textarea')))) return;
  e.preventDefault(); e.stopImmediatePropagation(); if (trace) { revenirBase(); quitterTrace(); } else viderSel();
}, true);

/* ---------- La barre ---------- */

const barre = document.createElement('div'); barre.id = 'sel-barre'; barre.hidden = true; barre.setAttribute('role', 'region'); barre.setAttribute('aria-label', 'Sélection'); $('main').append(barre);
let barreEcrite = '';
function peindreBarre() {
  const montre = surface() && (trace || SEL.size); if (barre.hidden === !!montre) barre.hidden = !montre; if (!montre) return;
  const compte = `<b role="status">${pluriel(SEL.size, 'personne')}</b>`, b = (a, t, plus = '') => `<button type="button" data-sel="${a}"${plus}>${t}</button>`;
  const texte = trace ? `${trace.bouge ? compte : `<p>${TACTILE.matches ? 'Tracez un cadre avec un doigt. Deux doigts pour déplacer.' : 'Tracez un cadre autour des personnes. Échap pour quitter.'}</p>`}${b('quitter', 'Quitter')}`
    : `${compte}${b('seulement', 'N’afficher qu’eux', ' class="fort"')}${b('surligner', surligne(cleSel()) ? 'Ne plus surligner' : 'Surligner')}${b('bilan', 'Statistiques')}${b('plus', 'Plus', ' aria-haspopup="menu"')}<span class="sel-zone">${b('ajouter', 'Ajouter', ' title="Ajouter une zone (Maj + glisser)"')}${b('retirer', 'Retirer', ' title="Retirer une zone (Alt + glisser)"')}</span>${b('fermer', '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.500 4.500 7 7M11.500 4.500l-7 7"/></svg>', ' class="sel-x" aria-label="Abandonner la sélection" title="Abandonner la sélection (Échap)"')}`;
  if (texte !== barreEcrite) { const tenu = barre.contains(document.activeElement) && document.activeElement.dataset.sel; barre.innerHTML = barreEcrite = texte; if (tenu) $(`[data-sel="${tenu}"]`, barre)?.focus({ preventScroll: true }); }
  placerBarre();
}
// En bas, au milieu, sans rien recouvrir : à côté de ce qui est là s'il reste de la place, sinon au-dessus.
const GENANTS = ['#legende', '#legende-carte', '#legende-an', '.zoom:not(.zoom-carte)', '.zoom-carte', '.epoques', 'aside', '.osm'];
function placerBarre() {
  if (barre.hidden) return; const main = $('main').getBoundingClientRect(), s = SURFACES[surface()].zone().getBoundingClientRect(), g = s.left + 8, d = s.right - 8;
  const la = GENANTS.map((q) => $(q)).filter((x) => x && x.offsetParent !== null && x.offsetWidth && getComputedStyle(x).visibility !== 'hidden').map((x) => x.getBoundingClientRect()).filter((r) => r.right > s.left && r.left < s.right && r.width < main.width + 1 && !(r.height > s.height * 0.9));
  barre.style.maxWidth = `${d - g}px`; let bas = Math.min(s.bottom, main.bottom) - 14;
  for (let tour = 0; tour < 8; tour++) {
    const h = barre.offsetHeight, l = barre.offsetWidth, dans = la.filter((r) => r.top < bas && r.bottom > bas - h).sort((a, b) => a.left - b.left);
    const libres = []; let x = g; for (const r of dans) { if (r.left - 8 > x) libres.push([x, r.left - 8]); x = Math.max(x, r.right + 8); } if (d > x) libres.push([x, d]);
    const milieu = (s.left + s.right) / 2, assez = libres.filter(([a, b]) => b - a >= l).sort((a, b) => Math.abs((a[0] + a[1]) / 2 - milieu) - Math.abs((b[0] + b[1]) / 2 - milieu))[0];
    if (assez) { Object.assign(barre.style, { left: `${Math.max(assez[0], Math.min(assez[1] - l, milieu - l / 2)) - main.left}px`, top: `${bas - h - main.top}px` }); return; }
    const large = d3.greatest(libres, ([a, b]) => b - a); if (large && large[1] - large[0] >= 250 && parseFloat(barre.style.maxWidth) > large[1] - large[0]) { barre.style.maxWidth = `${large[1] - large[0]}px`; continue; }
    if (!dans.length) break; bas = Math.max(...dans.map((r) => r.top)) - 8; barre.style.maxWidth = `${d - g}px`;
  }
  Object.assign(barre.style, { left: `${g - main.left}px`, top: `${Math.max(s.top + 8, bas - barre.offsetHeight) - main.top}px` });
}

/* ---------- Ce qu'on fait d'une sélection ---------- */

const cleSel = () => `s.${codeSel(encoderSel(SEL))}`, titreSel = (n = SEL.size) => `Sélection de ${pluriel(n, 'personne')}`;
const sansSel = (l) => l.filter((t) => !t.startsWith('sel.'));
function montrerSel(ids) { // « N'afficher qu'eux » : remplace la sélection montrée jusque-là, et ce qui les masquait
  const t = `sel.${valeurSel(ids)}`; let voir = [...sansSel(VUE.voir), t], sans = sansSel(VUE.sans);
  if (combien(voir, sans) < 1) { voir = [t]; sans = []; }
  SEL.clear(); quitterTrace(false); changerVue(voir, sans); peindreSel();
}
function masquerSel() { const t = `sel.${valeurSel(SEL)}`; SEL.clear(); changerVue(VUE.voir, [...VUE.sans, t]); peindreSel(); }
function voirAilleurs() {
  const ids = [...SEL]; if (etat.vue === 'arbre') { LaCarte.voirGens(ids); return; }
  montrer('arbre'); marges(); monde.mesurer(); remplir(); ecrire(); if (ids.length > 1) allerAux(ids); else { rendreVisibles(ids); monde.vers(ids, 750, 0.9); }
}

function boite(id, titre, corps, pied = '') {
  let d = $('#sel-boite'); if (!d) { d = document.createElement('dialog'); d.id = 'sel-boite'; document.body.append(d); }
  d.innerHTML = `<header><h2 id="sel-titre">${titre}</h2><button type="button" class="croix" data-clore aria-label="Fermer">×</button></header><div class="sel-corps">${corps}</div>${pied ? `<footer>${pied}</footer>` : ''}`;
  d.setAttribute('aria-labelledby', 'sel-titre'); d.dataset.quoi = id;
  d.onclick = (e) => { const b = e.target.closest('button'); if (e.target === d || (b && 'clore' in b.dataset)) d.close(); else if (b?.dataset.id) { d.close(); choisir(b.dataset.id); } else if (b) d.agir?.(b); };
  if (!d.open) d.showModal(); $('[data-clore]', d).focus(); return d;
}
const parNomPrenom = (a, b) => cleTriNom(P.get(a).nom || '').localeCompare(cleTriNom(P.get(b).nom || ''), 'fr') || (P.get(a).prenom || '').localeCompare(P.get(b).prenom || '', 'fr') || yDe(P.get(a)) - yDe(P.get(b));
const quand = (p) => html(annees(p).replace(/^†$/, ''));
function csvDe(ids) { // point-virgule et marque d'ordre des octets : un tableur français l'ouvre tel quel
  const cellule = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s)) s = `'${s}`; return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return `﻿${[['Nom', 'Prénom', 'Naissance', 'Lieu de naissance', 'Décès', 'Lieu de décès'], ...ids.map((id) => { const p = P.get(id); return [p.nom, p.prenom, neCourt(p), p.lieu, mortCourt(p), p.lieuMort]; })].map((l) => l.map(cellule).join(';')).join('\r\n')}\r\n`;
}
function listerSel(gens = SEL, titre = null) {
  const ids = [...gens].sort(parNomPrenom); let n = 0;
  const lot = () => { const l = ids.slice(n, n + 200); n += l.length; return l.map((id) => ligne(id, quand(P.get(id)))).join(''); };
  const d = boite('liste', html(titre || titreSel(ids.length)), `<div class="sel-gens">${lot()}</div>${ids.length > n ? '<button type="button" class="plus" data-suite-sel>Afficher la suite</button>' : ''}`,
    '<button type="button" class="bouton" data-copier-liste>Copier</button><button type="button" class="bouton" data-csv>Télécharger en CSV</button>');
  d.agir = (b) => {
    if ('suiteSel' in b.dataset) { $('.sel-gens', d).insertAdjacentHTML('beforeend', lot()); if (n >= ids.length) b.remove(); }
    else if ('copierListe' in b.dataset) copier(ids.map((id) => [nomComplet(id), annees(P.get(id))].filter(Boolean).join(', ')).join('\n'), 'Liste copiée');
    else if ('csv' in b.dataset) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csvDe(ids)], { type: 'text/csv;charset=utf-8' })); a.download = 'selection.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
  };
}
async function ancetreDeSel() {
  const ids = [...SEL], d = boite('ancetre', 'Ancêtre commun', '<p role="status">Recherche…</p>'), calcul = ancetreDeTous(ids, (x) => P.get(x).parents, unionEntre);
  let r = calcul.next(), t = performance.now();
  while (!r.done) { if (performance.now() - t > 12) { await new Promise((ok) => setTimeout(ok)); t = performance.now(); if (!d.open || d.dataset.quoi !== 'ancetre') return; } r = calcul.next(); }
  const { ids: a, autres } = r.value;
  $('.sel-corps', d).innerHTML = a.length ? `<p>${a.length > 1 ? 'Le couple le plus proche dont descendent' : 'La personne la plus proche dont descendent'} ${ids.length > 1 ? `les ${nombre(ids.length)} personnes choisies` : 'la personne choisie'}${a.some((x) => SEL.has(x)) ? ' (elle en fait partie)' : ''}.</p>${a.map((x) => ligne(x, quand(P.get(x)))).join('')}${autres ? `<p class="note">${autres > 1 ? `${autres} autres lignées` : 'Une autre lignée'} à même distance.</p>` : ''}`
    : '<p>Aucun ancêtre connu n’est commun à toute la sélection.</p>';
}
const voisinsDirects = (x) => { const p = P.get(x); return [...p.parents, ...p.unions.flatMap((u) => [conjointDe(u, x), ...u.enfants]), ...(p.famille && !p.parents.length ? p.famille.enfants : [])].filter((v) => v && v !== x); };
const relierSel = () => montrerSel(relierTous(SEL, voisinsDirects));

const enRomains = (n) => ['', 'X', 'XX', 'XXX'][Math.floor(n / 10)] + ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'][n % 10];
function bilanSel() {
  const ids = new Set(SEL), titre = titreSel(ids.size);
  ouvrirChiffres(null, {
    titre, ids, seulement: () => montrerSel(ids),
    corps: (m) => {
      const gens = [...ids].map((id) => P.get(id)), femmes = gens.filter((p) => p.sexe === 'F'), hommes = gens.filter((p) => p.sexe === 'M');
      const enfants = new Set([...ids].flatMap((id) => enfantsDe(id))), parentsDe = gens.filter((p) => enfantsDe(p.id).length).length, sang = [...ids].filter((id) => ['moi', 'direct', 'sang'].includes(monde.chemins.get(id)?.role));
      const siecles = d3.rollups(gens.filter((p) => p.ne != null), (v) => v.length, (p) => Math.floor((p.ne - 1) / 100) + 1).sort((a, b) => a[0] - b[0]);
      const fait = (v, t, attr = '') => `<div>${attr ? `<dd><button type="button" ${attr}>${v}</button></dd>` : `<dd>${v}</dd>`}<dt>${t}</dt></div>`;
      const barres = (t, l, attr, mot = (x) => x, max = Math.max(...l.map((x) => x[1]))) => (l.length ? `<section><h3>${t}</h3><ol>${l.map(([x, n]) => `<li><button type="button" data-sel-${attr}="${html(x)}"><span>${html(mot(x))}</span><em>${nombre(n)}</em><s style="width:${(100 * n / max).toFixed(1)}%"></s></button></li>`).join('')}</ol></section>` : '');
      return `<dl>${fait(nombre(m.n), m.n > 1 ? 'personnes' : 'personne', 'data-sel-groupe="tous"')}${fait(nombre(femmes.length), femmes.length > 1 ? 'femmes' : 'femme', 'data-sel-groupe="F"')}${fait(nombre(hommes.length), hommes.length > 1 ? 'hommes' : 'homme', 'data-sel-groupe="M"')}${fait(m.an0 == null ? '?' : m.an0 === m.an1 ? m.an0 : `${m.an0}<i>–</i>${m.an1}`, 'années couvertes')}${fait(m.age == null ? '?' : `${m.age} <i>ans</i>`, m.nAges ? `âge moyen au décès, sur ${nombre(m.nAges)}` : 'âge moyen inconnu')}${fait(nombre(enfants.size), `${enfants.size > 1 ? 'enfants' : 'enfant'}${parentsDe ? `, ${(enfants.size / parentsDe).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} par parent` : ''}`)}${etat.moi ? fait(nombre(sang.length), `${sang.length > 1 ? 'parents' : 'parent'} de sang ${dit('avec vous', `avec ${html(prenomDe(etat.moi))}`)}`, 'data-sel-groupe="sang"') : ''}${fait(m.generations, m.generations > 1 ? 'générations' : 'génération')}</dl>
        <div class="colonnes">${barres('Noms', m.noms, 'nom', nomAffiche)}${barres('Prénoms', m.prenoms, 'prenom')}${barres('Lieux de naissance', m.lieux, 'lieu')}${barres('Naissances par siècle', siecles, 'siecle', (s) => `${enRomains(s)}e siècle`)}</div>`;
    },
    clic: (e, d) => {
      const b = e.target.closest('button'); if (!b) return false; const x = b.dataset, gens = [...ids].map((id) => P.get(id));
      const repeter = (mot) => { choixFiltres.clear(); texteFiltre = mot; appliquerFiltres(); voirReperes(); };
      if (x.selNom) { d.close(); nommer(x.selNom); }
      else if (x.selPrenom) { d.close(); repeter(x.selPrenom); }
      else if (x.selLieu) { d.close(); if (LaCarte.connait(x.selLieu)) LaCarte.montrerEcrit(x.selLieu); else repeter(x.selLieu); }
      else if (x.selSiecle) { d.close(); listerSel(gens.filter((p) => p.ne != null && Math.floor((p.ne - 1) / 100) + 1 === +x.selSiecle).map((p) => p.id), `Nés au ${enRomains(+x.selSiecle)}e siècle`); }
      else if (x.selGroupe) { d.close(); const g = x.selGroupe; listerSel(gens.filter((p) => (g === 'tous' ? true : g === 'sang' ? ['moi', 'direct', 'sang'].includes(monde.chemins.get(p.id)?.role) : p.sexe === g)).map((p) => p.id), g === 'F' ? 'Les femmes de la sélection' : g === 'M' ? 'Les hommes de la sélection' : g === 'sang' ? 'Parents de sang' : null); }
      else return false;
      return true;
    },
  });
}

/* ---------- La barre, et le clic droit ---------- */

const actionsSel = () => [
  { groupe: 'montrer', texte: 'Masquer', icone: 'masquer', faire: masquerSel },
  { groupe: 'ouvrir', texte: etat.vue === 'carte' ? 'Voir sur l’arbre' : 'Voir sur la carte', icone: etat.vue === 'carte' ? 'famille' : 'lieu', faire: voirAilleurs, si: etat.vue === 'carte' || Boolean(LaCarte.G.donnees) },
  { groupe: 'ouvrir', texte: 'Liste', icone: 'tout', faire: () => listerSel() },
  { groupe: 'ouvrir', texte: 'Ancêtre commun', icone: 'depart', faire: ancetreDeSel },
  { groupe: 'ouvrir', texte: 'Relier', icone: 'lien', faire: relierSel, si: SEL.size > 1 },
];
ajouterActions('selection', actionsSel);
const toutesActionsSel = () => [
  { groupe: 'montrer', texte: 'N’afficher qu’eux', icone: 'filtre', faire: () => montrerSel(SEL) },
  { groupe: 'marquer', texte: surligne(cleSel()) ? 'Ne plus surligner' : 'Surligner', icone: 'surligner', faire: () => { surligner(cleSel(), titreSel(), [...SEL]); peindreBarre(); } },
  { groupe: 'montrer', texte: 'Statistiques', icone: 'chiffres', faire: bilanSel },
  ...actionsSel(),
  { groupe: 'plus', texte: 'Abandonner la sélection', icone: 'retirer', faire: viderSel },
];
const ZONE = 'M2.500 5V2.500H5M7 2.500h2M11 2.500h2.500V5M13.500 7v2M13.500 11v2.500H11M9 13.500H7M5 13.500H2.500V11M2.500 9V7';
const zoner = { groupe: 'selection', texte: 'Sélectionner une zone', icone: ZONE, faire: () => commencerTrace(SEL.size ? 'ajouter' : 'remplacer') };
for (const sorte of ['toile', 'carte', 'endroit', 'union', 'marque', 'nom', 'personne']) ajouterActions(sorte, (c) => {
  if (!surface() || (['nom', 'personne'].includes(sorte) && !['toile', 'carte'].includes(c.sur))) return [];
  const l = [zoner];
  if (sorte === 'personne' && SEL.size) {
    if (SEL.has(c.id)) l.push({ groupe: 'selection', texte: `La sélection (${nombre(SEL.size)})`, icone: 'famille', sous: toutesActionsSel() });
    l.push({ groupe: 'selection', texte: SEL.has(c.id) ? 'Retirer de la sélection' : 'Ajouter à la sélection', icone: SEL.has(c.id) ? 'retirer' : 'M8 3v10M3 8h10', faire: () => basculerSel(c.id) });
  }
  return l;
});
barre.addEventListener('click', (e) => {
  const b = e.target.closest('[data-sel]'); if (!b) return; const a = b.dataset.sel;
  if (a === 'quitter') { revenirBase(); quitterTrace(); }
  else if (a === 'seulement') montrerSel(SEL);
  else if (a === 'surligner') { surligner(cleSel(), titreSel(), [...SEL]); peindreBarre(); }
  else if (a === 'bilan') bilanSel();
  else if (a === 'plus') { const r = b.getBoundingClientRect(); ouvrirMenu({ sorte: 'selection' }, r.left, r.top - 8, { clavier: e.detail === 0 }); }
  else if (a === 'ajouter' || a === 'retirer') commencerTrace(a);
  else if (a === 'fermer') viderSel();
});

/* ---------- Suivre l'application ---------- */

document.addEventListener('genealogie:pret', () => { // après vues.js, qui pose ses surlignages sur la même toile
  const encres = monde.surligner; monde.surligner = (c, visibles, k) => { encres?.(c, visibles, k); dessinerSelection(c, visibles, k); };
});
document.addEventListener('genealogie:donnees', () => { for (const id of SEL) if (!P.has(id)) SEL.delete(id); peindreSel(); });
// La sélection survit d'une page à l'autre ; le cadre en cours, non.
// (sauf ce que la sélection cache elle-même, sans quoi elle se répondrait sans fin)
new MutationObserver((l) => { if (l.every((m) => m.target.closest('#sel-barre, #sel-voile'))) return; if (trace && trace.surface !== etat.vue) { revenirBase(); quitterTrace(false); } queueMicrotask(peindreBarre); }).observe($('main'), { subtree: true, attributes: true, attributeFilter: ['hidden'] });
{ const bouge = new ResizeObserver(() => placerBarre()); for (const q of ['main', '#legende', '#legende-carte', '#legende-an', 'aside']) if ($(q)) bouge.observe($(q)); }
