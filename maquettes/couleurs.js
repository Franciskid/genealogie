// Les couleurs par génération, de 2 à 256 : les nuances au-delà de seize et sous une teinte choisie, la bande qui fait défiler les valeurs,
// et la légende rangée par arrière-grands-parents quand elle devient longue.

/* ---------- Les nuances ---------- */

// On travaille en OKLab : deux écarts égaux s'y voient à peu près autant.
const versLineaire = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const deLineaire = (v) => 255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
function oklab(c) {
  const r = versLineaire(c[0]), g = versLineaire(c[1]), b = versLineaire(c[2]);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function deOklch(L, C, h) { // hors de ce qu'un écran sait montrer, on retire de la couleur, jamais de la clarté
  for (const a = Math.cos(h * Math.PI / 180), b = Math.sin(h * Math.PI / 180); ; C *= 0.93) {
    const l = (L + 0.3963377774 * C * a + 0.2158037573 * C * b) ** 3, m = (L - 0.1055613458 * C * a - 0.0638541728 * C * b) ** 3, s = (L - 0.0894841775 * C * a - 1.291485548 * C * b) ** 3;
    const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, bl = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
    if (C < 0.004 || (r > -0.002 && r < 1.002 && g > -0.002 && g < 1.002 && bl > -0.002 && bl < 1.002)) return [r, g, bl].map((v) => Math.round(deLineaire(Math.max(0, Math.min(1, v)))));
  }
}
const ecartLab = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const fiche = (c, perso = false, teinteMere = null) => { // une teinte, et ce qu'il faut pour en tirer d'autres
  const clair = oklab(c), C = Math.hypot(clair[1], clair[2]), h = Math.atan2(clair[2], clair[1]) * 180 / Math.PI;
  return { c, clair, sombre: oklab(eclaircir(c)), L: clair[0], C, h, h0: teinteMere ?? h, perso };
};
const ECARTS_CLARTE = [-0.18, -0.12, -0.07, 0.07, 0.12, 0.18], ECARTS_TEINTE = [-16, -8, 0, 8, 16], ECARTS_CHROMA = [0.85, 1.15];
// La nuance d'un enfant : proche de la teinte de sa branche, et la plus différente possible de ses deux voisins sur l'arbre, de jour comme de nuit.
// La teinte ne s'éloigne jamais de plus de 24 degrés de celle d'où elle vient : un côté reste dans sa famille de couleurs.
function deriver(mere, voisins) {
  let choix = null, note = -Infinity; const plancher = Math.min(mere.C, 0.07);
  for (const dL of ECARTS_CLARTE) for (const dh of ECARTS_TEINTE) for (const f of ECARTS_CHROMA) {
    const h = mere.h + dh; if (Math.abs(((h - mere.h0 + 540) % 360) - 180) > 24) continue;
    const c = deOklch(Math.max(0.42, Math.min(0.89, mere.L + dL)), Math.max(plancher, Math.min(0.19, mere.C * f)), h), jour = oklab(c), nuit = oklab(eclaircir(c));
    let n = 0.16; voisins.forEach((v, i) => { if (v) n = Math.min(n, Math.min(ecartLab(jour, v.clair), ecartLab(nuit, v.sombre)) * (i ? 1.3 : 1)); });
    n -= 0.16 * ecartLab(jour, mere.clair); if (n > note) { note = n; choix = c; }
  }
  return choix;
}
const RANGS = new Map(); // génération -> chemin -> fiche, dans l'ordre de l'arbre ; calculé une fois
const oublierNuances = () => RANGS.clear(); // une teinte choisie à la main change tout ce qui en descend
function teintesDe(n) {
  let r = RANGS.get(n); if (r) return r; RANGS.set(n, (r = new Map()));
  const meres = n > 1 ? teintesDe(n - 1) : null; let un = null, deux = null;
  for (let i = 0; i < 2 ** n; i++) {
    let s = ''; for (let k = n - 1; k >= 0; k--) s += (i >> k) & 1 ? 'm' : 'p';
    const perso = COULEURS_PERSO[s], mere = meres?.get(s.slice(0, -1));
    const f = perso ? fiche(rvb(perso), true) : !mere?.perso && PALETTES[n] ? fiche(rvb(PALETTES[n][s])) : fiche(deriver(mere, [un, deux]), mere.perso, mere.h0);
    r.set(s, f); deux = un; un = f;
  }
  return r;
}
const nuance = (s) => teintesDe(s.length).get(s).c;

/* ---------- La bande des générations ---------- */

const parQui = (n = etat.niveau) => (n < 5 ? `par ${COUPES[n - 1][2]}` : `à la ${n}e génération`);
// « Ses descendants » seuls : la bande compte les générations en descendant, une couleur par enfant puis des nuances.
const RANGS_DESC = [['enfants', 'par enfant'], ['petits-enfants', 'nuancées par petit-enfant'], ['arrière-petits-enfants', 'nuancées par arrière-petit-enfant']];
const seulsDescendants = () => Boolean(etat.moi) && (surAncetres() ? porteeEventail() : porteeVue()) === 'd';
const rangDesc = () => Math.max(1, Math.min(3, etat.niveau)), parQuelDescendant = () => RANGS_DESC[rangDesc() - 1][1];
function niveauMax() { // la plus haute génération où l'on connaît quelqu'un
  let m = 0; for (const c of directs.values()) if (c.length > m) m = c.length;
  return directs.size ? Math.min(COUPES.length, m) : COUPES.length;
}
// Le titre d'une légende de couleurs : le mode, « Changer », le retour aux branches et de quoi la replier (ouverte : null, rien à replier).
// mode : '' (par branche, ou par enfant quand on ne voit que les descendants), 'doublons' ou 'epoques', sur la page Ancêtres.
function titreLegende(ouverte, mode = '') {
  const m = mode === 'doublons' ? 'doublons' : mode === 'epoques' ? 'par époque' : etat.moi ? motCouleurs() : '', long = !mode && m && !seulsDescendants() ? `par branche, ${m.replace(/^par /, '')}` : m;
  return `<div class="titre lg-titre"><b>${m ? 'Couleurs' : 'Signes'}</b><span class="lg-long">${long}</span><span class="lg-court">${m}</span>${m ? '<button type="button" class="lg-bouton" data-changer>Changer</button>' : ''}${mode ? '<button type="button" class="lg-bouton" data-branches><span class="lg-long">Revenir aux branches</span><span class="lg-court">Par branche</span></button>' : ''}${ouverte == null ? '' : `<button type="button" class="lg-plier" data-plier aria-expanded="${ouverte}" aria-label="${ouverte ? 'Replier' : 'Déplier'} la légende"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg></button>`}</div>`;
}
const sansPersonne = (n) => `Aucun ancêtre connu à la ${n}e génération`;
const chevronCote = (d) => `<button type="button" class="cp-fl" data-defile="${d}" tabindex="-1" aria-hidden="true"><svg viewBox="0 0 8 16"><path d="${d < 0 ? 'M5.500 4 2 8l3.500 4' : 'M2.500 4 6 8l-3.500 4'}"/></svg></button>`;
function bandeCoupes() {
  const max = niveauMax(); requestAnimationFrame(calerBandes);
  if (seulsDescendants() && descendance && !descendance.enfants.length) return ''; // un seul enfant à chaque fois, ou aucun : une seule couleur, rien à choisir
  if (seulsDescendants()) return `<div class="cp-defile" data-desc>${RANGS_DESC.map(([q], i) => `<button type="button" data-niveau="${i + 1}" aria-pressed="${rangDesc() === i + 1}" tabindex="${rangDesc() === i + 1 ? 0 : -1}" aria-label="Couleurs jusqu’aux ${q}" title="${maj(RANGS_DESC[i][1])}">${i + 1}</button>`).join('')}</div>`;
  return `${chevronCote(-1)}<div class="cp-defile">${COUPES.map(([n, s, t]) => `<button type="button" data-niveau="${n}" aria-pressed="${etat.niveau === n}" tabindex="${n === Math.max(1, Math.min(etat.niveau, max)) ? 0 : -1}" aria-label="${s} ${t}" title="${n > max ? sansPersonne(n) : `${s} ${t}`}"${n > max ? ' aria-disabled="true"' : ''}>${s}</button>`).join('')}</div>${chevronCote(1)}`;
}
function majBande(z) { // sans recréer les boutons : le clavier n'y perd pas sa position
  const desc = seulsDescendants(); if (desc !== Boolean(z.querySelector('[data-desc]'))) { z.innerHTML = bandeCoupes(); return; }
  if (desc) { for (const b of z.querySelectorAll('[data-niveau]')) { const oui = +b.dataset.niveau === rangDesc(); b.setAttribute('aria-pressed', oui); b.tabIndex = oui ? 0 : -1; } requestAnimationFrame(calerBandes); return; }
  const max = niveauMax();
  for (const b of z.querySelectorAll('[data-niveau]')) {
    const n = +b.dataset.niveau, [, s, t] = COUPES[n - 1];
    b.setAttribute('aria-pressed', n === etat.niveau); b.tabIndex = n === etat.niveau ? 0 : -1; b.title = n > max ? sansPersonne(n) : `${s} ${t}`;
    if (n > max) b.setAttribute('aria-disabled', 'true'); else b.removeAttribute('aria-disabled');
  }
  requestAnimationFrame(calerBandes);
}
let defilement = 0; // le même dans toutes les bandes : ce qu'on a fait défiler reste en place quand la légende se redessine
const tailles = new ResizeObserver((l) => { for (const e of l) { const d = e.target.querySelector('.cp-defile'); if (d?.clientWidth) caler(d); } }); // on suit la boîte, pas la bande : celle-ci change de largeur quand une flèche paraît
function bords(d) { const [av, ap] = [d.previousElementSibling, d.nextElementSibling]; av?.classList.toggle('encore', d.scrollLeft > 2); ap?.classList.toggle('encore', d.scrollLeft < d.scrollWidth - d.clientWidth - 2); }
function enVue(d, b) { if (!b) return; const x = b.offsetLeft - d.offsetLeft; if (x < d.scrollLeft) d.scrollLeft = x; else if (x + b.offsetWidth > d.scrollLeft + d.clientWidth) d.scrollLeft = x + b.offsetWidth - d.clientWidth; }
function caler(d) { // la valeur choisie est toujours en vue
  const b = d.querySelector('[aria-pressed="true"]');
  d.scrollLeft = defilement;
  enVue(d, b); bords(d); enVue(d, b); // une flèche qui paraît rétrécit la bande : on regarde deux fois
}
function calerBandes() { for (const d of document.querySelectorAll('.cp-defile')) { tailles.observe(d.parentElement); if (d.clientWidth) caler(d); } }
document.addEventListener('scroll', (e) => { const d = e.target; if (!d.classList?.contains('cp-defile') || !d.clientWidth) return; defilement = d.scrollLeft; bords(d); }, true);
document.addEventListener('click', (e) => { const f = e.target.closest?.('[data-defile]'); if (!f) return; const d = f.parentElement.querySelector('.cp-defile'); const pas = d.firstElementChild.offsetWidth + 1; x = Math.round(d.scrollLeft / pas + +f.dataset.defile * Math.max(1, Math.floor(d.clientWidth / pas) - 1)) * pas; d.scrollTo({ left: x + pas > d.scrollWidth - d.clientWidth ? d.scrollWidth : x, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); });
document.addEventListener('wheel', (e) => { // la molette, qui ne sait que monter et descendre, fait aussi défiler de côté
  const d = e.target.closest?.('.coupes')?.querySelector('.cp-defile'); if (!d || e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
  e.preventDefault(); d.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 36 : 1);
}, { passive: false });
document.addEventListener('keydown', (e) => { // les flèches passent d'une valeur à l'autre, sans bouger dans l'arbre
  const b = e.target.closest?.('.cp-defile [data-niveau]'); if (!b || e.metaKey || e.ctrlKey || e.altKey) return;
  const l = [...b.parentElement.children], i = l.indexOf(b), j = { ArrowLeft: i - 1, ArrowUp: i - 1, ArrowRight: i + 1, ArrowDown: i + 1, Home: 0, End: l.length - 1 }[e.key]; if (j == null) return;
  e.preventDefault(); e.stopPropagation(); const v = l[Math.max(0, Math.min(l.length - 1, j))]; v.focus({ preventScroll: true }); enVue(v.parentElement, v);
});

/* ---------- La légende rangée par arrière-grands-parents ---------- */

const GROUPE = 3, TOUT_OUVERT = 32; // au-delà de seize branches on les range ; tant qu'elles sont peu, les groupes s'ouvrent d'office
const groupesDits = new Map(); // ce qu'on a ouvert ou fermé soi-même
const chevronBas = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>';
const rangeeLegende = (e) => `<li>${pastille(e)}<button type="button" data-suivre="${e.id}" title="Voir sa branche">${html(e.t)}</button>${e.n == null ? '' : `<small title="${pluriel(e.n, e.mot || 'personne')}">${nombre(e.n)}</small>`}</li>`;
function groupesDeLegende({ branches, communs }, parmi = null, eventail = false) {
  const r = new Map(), dans = (c) => { const g = c.slice(0, GROUPE); if (!r.has(g)) r.set(g, { g, branches: [], communs: [] }); return r.get(g); };
  for (const e of branches) dans(e.c).branches.push(e);
  for (const e of communs) if (e.c.length >= GROUPE) dans(e.c).communs.push(e);
  const compter = (gens) => { if (!parmi) return gens.size; let n = 0; for (const x of gens) if (parmi.has(x)) n++; return n; };
  let tetes;
  if (eventail) { const { haut, jusqu } = comptesEventail(), compte = compteurDeBranche(rangsFigure('a', etat.moi).suite, haut); tetes = new Map([...placesAncetres(etat.moi, GROUPE)].filter(([c]) => c.length === GROUPE).map(([c, id]) => [c, { c, id, n: GROUPE <= jusqu ? compte(id, jusqu - GROUPE) : 0, mot: 'ancêtre' }])); }
  else tetes = new Map(branchesDe(GROUPE).map((b) => [b.c, { ...b, n: compter(b.gens) }]));
  return [...r.values()].sort((a, b) => !a.branches.length - !b.branches.length || (a.g < b.g ? 1 : -1)).map((x) => ({ ...x, tete: tetes.get(x.g), ouvert: groupesDits.get(x.g) ?? branches.length <= TOUT_OUVERT }));
}
function blocGroupe({ g, branches, communs, tete, ouvert }) {
  if (!tete) return '';
  const t = nomComplet(tete.id), n = branches.length, sur = 2 ** (etat.niveau - GROUPE), total = tete.n ?? tete.gens.size;
  return `<div class="lg-groupe" data-g="${g}"><div class="lg-tete">${pastille({ c: g, t })}<button type="button" data-groupe="${g}" aria-expanded="${ouvert}"><b>${html(t)}</b><small>${n ? `${n} sur ${sur}` : 'aucun à cette génération'} · ${pluriel(total, tete.mot || 'personne')}</small>${chevronBas}</button></div>${ouvert
    ? `<ul>${branches.map(rangeeLegende).join('')}</ul>${communs.length ? `<p class="lg-communs">Descendants de deux d’entre eux</p><ul>${communs.map(rangeeLegende).join('')}</ul>` : ''}`
    : `<div class="lg-apercu" aria-hidden="true">${branches.map((e) => `<i style="background:${couleur(e.c)}"></i>`).join('')}</div>`}</div>`;
}
function legendeGroupee(court, parmi = null, eventail = false) {
  const entrees = entreesLegende(parmi, eventail), proches = entrees.communs.filter((e) => e.c.length < GROUPE);
  const reste = court && proches.length ? `<button type="button" class="cestmoi" data-communs>Et ${proches.length} teintes pour les descendants de deux branches proches</button>` : proches.length ? `<ul class="communs"><li>Descendants des deux</li>${proches.map(rangeeLegende).join('')}</ul>` : '';
  return `${entrees.branches.length ? `<div class="lg-groupes">${groupesDeLegende(entrees, parmi, eventail).map(blocGroupe).join('')}</div>` : '<p class="note">Aucun ancêtre connu à cette génération.</p>'}${reste}`;
}
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-groupe]'); if (!b) return; const g = b.dataset.groupe, z = b.closest('.lg-groupe'), boite = z.closest('#legende, #legende-carte');
  groupesDits.set(g, b.getAttribute('aria-expanded') !== 'true');
  let neuf = z;
  if (boite?.id === 'legende') { recadrer(); neuf = $(`.lg-groupe[data-g="${g}"]`, boite); } // la légende grandit : l'arbre lui fait sa place
  else { const parmi = boite?.id === 'legende-carte' ? LaCarte.G.apres : null, x = groupesDeLegende(entreesLegende(parmi, !boite), parmi, !boite).find((q) => q.g === g); z.insertAdjacentHTML('afterend', blocGroupe(x)); neuf = z.nextElementSibling; z.remove(); }
  neuf?.querySelector('[data-groupe]')?.focus({ preventScroll: true });
});
