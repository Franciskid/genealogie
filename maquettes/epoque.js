// Époque : on fait glisser une année sur l'arbre et l'on voit qui vivait alors, à quel âge, et où.
// L'année est la même que celle de la carte (LaCarte.G.an) : on passe de l'une à l'autre sans la perdre.
// Une date qui manque est estimée et toujours montrée comme telle : « vers », pointillés. Sans aucun repère, la personne reste neutre.

const AGE_MAXI = 90, AGE_DECES_SANS_DATE = 70; // sans date de décès, on ne prête jamais plus de 90 ans ; décédé sans date, 70 comme sur la carte

// Une vie en deux années : { ne, fin, neEstime, finEstimee }, ou null quand rien ne permet de la situer.
function vieDe(p, ans) {
  if (p.ne == null && p.mort == null && p.sansEpoque) return null;
  const ne = p.ne ?? p.yPos, neEstime = p.ne == null || Boolean(p.neInfo?.approx);
  if (p.mort != null) return { ne: Math.min(ne, p.mort), fin: p.mort, neEstime, finEstimee: Boolean(p.mortInfo?.approx) };
  if (p.vivant === true) return { ne, fin: ans, neEstime, finEstimee: false }; // on ne présume jamais mort quelqu'un de vivant
  return { ne, fin: Math.min(ne + (p.decede ? AGE_DECES_SANS_DATE : AGE_MAXI), p.decede ? ans - 1 : ans), neEstime, finEstimee: true };
}
// Cette année-là : 0 pas encore né, 1 en vie, 2 mort. « estime » : ce qu'on dit là repose sur une date supposée.
function etatEn(v, an) {
  if (an < v.ne) return { etat: 0, estime: v.neEstime };
  if (an <= v.fin) return { etat: 1, estime: v.neEstime || v.finEstimee, age: an - v.ne };
  return { etat: 2, estime: v.finEstimee };
}
const motAge = (age, estime) => (age < 1 ? (estime ? 'vers un an' : 'moins d’un an') : `${estime ? 'vers ' : ''}${age} an${age > 1 ? 's' : ''}`);

// Qui vit cette année-là parmi « ids » : combien, dont les ancêtres directs, le plus âgé et le plus jeune (les dates sûres d'abord), et où.
function bilanEn(an, ids, vies, directs, moi, lieuDe = () => null) {
  let n = 0, ancetresDirects = 0, estimes = 0, sansDate = 0, doyen = null, cadet = null; const lieux = new Map();
  const mieux = (a, b, sens) => !b || (a.estime !== b.estime ? !a.estime : (a.age - b.age) * sens > 0);
  for (const id of ids) {
    const v = vies.get(id); if (!v) { sansDate++; continue; }
    const s = etatEn(v, an); if (s.etat !== 1) continue;
    n++; if (s.estime) estimes++; if (id !== moi && directs.has(id)) ancetresDirects++;
    const x = { id, age: s.age, estime: s.estime }; if (mieux(x, doyen, 1)) doyen = x; if (mieux(x, cadet, -1)) cadet = x;
    const l = lieuDe(id, an); if (l) lieux.set(l, (lieux.get(l) || 0) + 1);
  }
  return { n, ancetresDirects, estimes, sansDate, doyen, cadet, lieux: [...lieux].sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]))) };
}
// Le dernier lieu connu à cette date : naissance, mariage ou adresse. Rien de déduit, rien de ce qui est venu après.
const lieuConnu = (etapes, an) => { let l = null; for (const e of etapes || []) { if (e.an > an) break; if (e.k !== 'deces') l = e.id; } return l; };

// Les branches se colorent avec le temps. Chacun a son « éveil », de 0 (pas encore né : son fil reste gris) à 1 (son fil est peint, de ses parents jusqu'à lui).
// Il avance quand l'année passe sa naissance, recule quand on revient avant ; une fois peint, un fil le reste, même après la mort. Rend vrai tant que quelque chose bouge.
const DUREE_EVEIL = 900;
function avancerEveils(eveils, ids, naissanceDe, annee, ms, duree = DUREE_EVEIL) {
  let bouge = false;
  for (const id of ids) {
    const ne = naissanceDe(id), but = ne != null && ne <= annee ? 1 : 0, p = eveils.get(id) ?? 0; if (p === but) { if (!eveils.has(id)) eveils.set(id, p); continue; }
    const q = duree > 0 ? (but ? Math.min(1, p + ms / duree) : Math.max(0, p - ms / duree)) : but; eveils.set(id, q); if (q !== but) bouge = true;
  }
  return bouge;
}

// Qui gouvernait, et les guerres : de quoi se repérer. Un trait sur la glissière pour les plus connues.
const REGIMES = [[987, 'Hugues Capet'], [996, 'Robert II'], [1031, 'Henri Ier'], [1060, 'Philippe Ier'], [1108, 'Louis VI'], [1137, 'Louis VII'], [1180, 'Philippe Auguste'], [1223, 'Louis VIII'], [1226, 'Saint Louis'], [1270, 'Philippe III'], [1285, 'Philippe le Bel'], [1314, 'Louis X'], [1316, 'Philippe V'], [1322, 'Charles IV'], [1328, 'Philippe VI'], [1350, 'Jean le Bon'], [1364, 'Charles V'], [1380, 'Charles VI'], [1422, 'Charles VII'], [1461, 'Louis XI'], [1483, 'Charles VIII'], [1498, 'Louis XII'], [1515, 'François Ier'], [1547, 'Henri II'], [1559, 'François II'], [1560, 'Charles IX'], [1574, 'Henri III'], [1589, 'Henri IV'], [1610, 'Louis XIII'], [1643, 'Louis XIV'], [1715, 'Louis XV'], [1774, 'Louis XVI'], [1789, '*La Révolution'], [1799, '*Le Consulat'], [1804, 'Napoléon Ier'], [1815, 'Louis XVIII'], [1824, 'Charles X'], [1830, 'Louis-Philippe'], [1848, '*La IIe République'], [1852, 'Napoléon III'], [1870, '*La IIIe République'], [1940, '*L’État français'], [1944, '*Le gouvernement provisoire'], [1946, '*La IVe République'], [1958, '*La Ve République']];
const GUERRES = [[1337, 1453, 'la guerre de Cent Ans'], [1562, 1598, 'les guerres de Religion'], [1870, 1871, 'la guerre de 1870'], [1914, 1918, 'la Grande Guerre'], [1939, 1945, 'la Seconde Guerre mondiale']];
const TRAITS = [[1337, 'Guerre de Cent Ans'], [1515, 'François Ier'], [1589, 'Henri IV'], [1643, 'Louis XIV'], [1715, 'Louis XV'], [1789, 'La Révolution'], [1804, 'Napoléon Ier'], [1815, 'La Restauration'], [1848, 'La IIe République'], [1870, 'La guerre de 1870'], [1914, 'La Grande Guerre'], [1939, 'La Seconde Guerre mondiale'], [1958, 'La Ve République']];
function contexteDe(an) {
  const r = REGIMES.findLast(([a]) => a <= an)?.[1], g = GUERRES.find(([a, b]) => an >= a && an <= b)?.[2];
  const regime = !r ? '' : r.startsWith('*') ? r.slice(1) : `Règne de ${r}`; return [regime, g && `pendant ${g}`].filter(Boolean).join(', ');
}

/* ---------- À l'écran ---------- */

var Epoque = (() => {
  const ANS = new Date().getFullYear(), CALME = matchMedia('(prefers-reduced-motion: reduce)');
  let ouvert = false, an = 1900, barre = null, joue = 0, image = 0, vies = null, viesDe = null, etapes = null, carteDe = null;
  const laVie = () => { if (viesDe !== P) { viesDe = P; vies = new Map([...P.values()].flatMap((p) => { const v = vieDe(p, ANS); return v ? [[p.id, v]] : []; })); etapes = null; } return vies; }; // calculé une fois : glisser ne fait que repeindre
  const carte = () => window.LaCarte?.G.donnees;
  function lieuDe(id, a) {
    if (!carte()) return null; if (!etapes || carteDe !== carte()) { carteDe = carte(); etapes = viesEtLieux(P, carteDe, ANS).vies; }
    const l = lieuConnu(etapes.get(id), a), x = l && carteDe.points[l]; return x ? l : null;
  }
  const NEUTRE = { etat: -1, estime: false };
  function pourFiche(id) { // appelé par monde.js pour chaque fiche dessinée
    const v = vies.get(id); if (!v) return NEUTRE;
    const s = etatEn(v, an); if (s.etat === 1) s.mot = motAge(s.age, v.neEstime); return s;
  }
  /* Les couleurs suivent une année « vue », qui rattrape celle de la glissière : après un grand saut, les générations se peignent l'une après l'autre, pas toutes ensemble. */
  const eveils = new Map(); let vue = null, tic = 0, part = false; // part : on quitte, tout reprend sa couleur
  const naissance = (id) => (part ? -Infinity : vies.get(id)?.ne ?? null);
  function eveiller(ids) { // appelé par monde.js au début de chaque dessin
    const t = performance.now(), ms = tic ? Math.min(60, t - tic) : 16, but = uDe(an), u = vue ?? but; tic = t;
    if (!joue || CALME.matches) { const d = but - u; vue = CALME.matches || Math.abs(d) < 0.0015 ? but : u + Math.sign(d) * Math.max(0.0012, Math.abs(d) * (1 - Math.exp(-ms / 260))); if ((but - vue) * d < 0) vue = but; }
    const bouge = avancerEveils(eveils, ids, naissance, anDe(vue), ms, CALME.matches ? 0 : DUREE_EVEIL) || vue !== but || Boolean(joue && !CALME.matches);
    if (!bouge) tic = 0; if (part && !bouge) { part = false; vue = null; eveils.clear(); monde.eveil = null; } return bouge;
  }
  const eveilDe = (id) => { const p = eveils.get(id) ?? 0; return p * p * (3 - 2 * p); };
  const eveil = { avancer: eveiller, de: eveilDe };
  function premiere() { let m = ANS; for (const id of gensFiltres()) { const v = laVie().get(id); if (v && v.ne < m) m = v.ne; } return Math.max(1000, m - 5); } // la première naissance de l'arbre montré : le temps part de là

  const enVie = (a) => new Set([...laVie()].filter(([, v]) => etatEn(v, a).etat === 1).map(([id]) => id));

  /* La glissière : le même dessin et la même échelle que sur la carte. */
  const uDe = (a) => LaCarte.echelle.uDe(a), anDe = (u) => LaCarte.echelle.anDe(u);
  const montrerBarre = () => { if (barre) barre.hidden = !ouvert || etat.vue !== 'arbre'; };
  function creer() {
    if (barre) return;
    barre = document.createElement('div'); barre.id = 'epoque-barre'; barre.className = 'epoques'; barre.setAttribute('role', 'group'); barre.setAttribute('aria-label', 'Époque');
    barre.innerHTML = `<button type="button" data-epo="jouer" aria-pressed="false" aria-label="Faire passer le temps"><svg viewBox="0 0 16 16" aria-hidden="true"><path class="lire" d="M5 3.200v9.600L12.600 8z"/><path class="pause" d="M5 3.500v9M11 3.500v9"/></svg></button>
      <output for="an-arbre"></output>
      <div class="glissiere"><div class="traits">${TRAITS.map(([a, t]) => `<i style="--u:${uDe(a).toFixed(4)}" data-epo-an="${a}" title="${a} · ${html(t)}"></i>`).join('')}</div><input type="range" id="an-arbre" min="0" max="1000" step="1" aria-label="Année"><div class="graduations" aria-hidden="true">${[1000, 1500, 1700, 1800, 1900].map((a) => `<i style="--u:${uDe(a).toFixed(3)}">${a}</i>`).join('')}<i style="--u:1">Auj.</i></div></div>
      <button type="button" data-epo="quitter" class="epo-quitter" aria-label="Revenir à toutes les époques" title="Toutes les époques"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.500 4.500 7 7m0-7-7 7"/></svg></button>`;
    $('#scene').append(barre);
    const r = $('input', barre);
    r.addEventListener('input', () => { arreter(); regler(anDe(r.value / 1000)); });
    r.addEventListener('keydown', (e) => { // une flèche, une année ; les pages, dix
      const pas = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10, Home: -1e4, End: 1e4 }[e.key]; if (!pas) return;
      e.preventDefault(); arreter(); regler(an + (e.shiftKey && Math.abs(pas) === 1 ? pas * 10 : pas));
    });
    barre.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); const d = e.deltaY || e.deltaX; if (!d) return; arreter(); regler(an + Math.sign(d) * (e.shiftKey ? 10 : Math.max(1, Math.min(10, Math.round(Math.abs(d) / 40))))); }, { passive: false });
  }
  function ecrireBarre() {
    const r = $('input', barre), u = Math.round(1000 * uDe(an)); r.value = u; r.style.setProperty('--fait', `${u / 10}%`); r.setAttribute('aria-valuetext', `En ${an}`);
    $('output', barre).textContent = an; const b = $('[data-epo="jouer"]', barre); b.setAttribute('aria-pressed', Boolean(joue)); b.setAttribute('aria-label', joue ? 'Arrêter le temps' : 'Faire passer le temps');
  }
  function regler(a) {
    an = Math.max(1000, Math.min(ANS, Math.round(a))); if (window.LaCarte) LaCarte.G.an = an;
    ecrireBarre(); monde.demander(); if (!image) image = requestAnimationFrame(() => { image = 0; peindreVues(); if (ouvert && etat.vue === 'arbre' && !etat.choisi && !etat.nom) remplir(); });
    suivreAdresse();
  }
  function arreter() { if (!joue) return; clearTimeout(joue); cancelAnimationFrame(joue); joue = 0; ecrireBarre(); suivreAdresse(); }
  function jouer() {
    if (joue) { arreter(); return; }
    if (an >= ANS || an < premiere()) { regler(premiere()); vue = uDe(an); } // tout redevient gris, et l'on repart du début
    if (CALME.matches) { const pas = () => { if (an >= ANS) { joue = 0; ecrireBarre(); return; } regler(an + 10); joue = setTimeout(pas, 1500); }; joue = setTimeout(pas, 600); ecrireBarre(); return; } // sans mouvement : une décennie à la fois
    let u = uDe(an), dernier = performance.now(), prochain = 0; vue = u;
    const image2 = (t) => {
      u = Math.min(1, u + Math.min(100, t - dernier) / 48000); dernier = t; vue = u; monde.demander();
      if (t > prochain) { prochain = t + 120; const a = anDe(u); if (a !== an) regler(a); }
      if (u >= 1) { regler(ANS); joue = 0; ecrireBarre(); return; }
      joue = requestAnimationFrame(image2);
    };
    joue = requestAnimationFrame(image2); ecrireBarre();
  }

  /* Ouvrir, quitter. « sans » : on ne fait que poser l'état, la page se peint ensuite (ouverture d'un lien). */
  function ouvrir(a, { sans = false } = {}) {
    creer(); laVie(); if (!ouvert && !part) { eveils.clear(); vue = null; if (!sans && monde.d) for (const id of monde.d.pos.keys()) eveils.set(id, 1); else avancerEveils(eveils, vies.keys(), (id) => vies.get(id).ne, a, 0, 0); } // ouvrir décolore ce qui n'est pas encore né
    part = false; tic = 0; ouvert = true; monde.epoque = pourFiche; monde.eveil = eveil; montrerBarre(); $('main').classList.add('en-epoque');    an = Math.max(1000, Math.min(ANS, Math.round(a))); if (window.LaCarte) LaCarte.G.an = an; ecrireBarre();
    if (!sans) refaire();
  }
  function fermer({ sans = false } = {}) {
    if (!ouvert) return; arreter(); ouvert = false; monde.epoque = null; if (sans || etat.vue !== 'arbre') { part = false; vue = null; monde.eveil = null; } else { part = true; tic = 0; } montrerBarre(); $('main').classList.remove('en-epoque'); if (window.LaCarte) LaCarte.G.an = null;
    if (!sans) refaire();
  }
  function refaire() { const loin = !etat.choisi && monde.kVise() <= monde.kTout * 1.05; legende(); peindreVues(); marges(); monde.mesurer(); if (loin) monde.tout(300); remplir(); monde.demander(); suivreAdresse(loin ? 450 : 0); } // l'arbre entier se recadre au-dessus de la glissière
  function anParDefaut() { const v = etat.choisi && laVie().get(etat.choisi); return window.LaCarte?.G.an ?? (v ? Math.min(ANS, v.ne + 30) : an); }
  // app.js a changé de page. En quittant la carte, l'arbre reprend son année, ou la quitte avec elle.
  function passage(de1, vers) {
    if (vers !== 'arbre') arreter();
    if (!lecture && de1 === 'carte' && vers !== 'carte') { if (LaCarte.G.an != null) ouvrir(LaCarte.G.an, { sans: true }); else fermer({ sans: true }); }
    montrerBarre(); if (vers !== 'arbre') return;
    if (ouvert && window.LaCarte) LaCarte.G.an = an; legende(); marges(); monde.mesurer();
  }

  /* La colonne */
  const bouton = (x, mot) => `<button type="button" data-id="${html(x.id)}">${html(nomComplet(x.id))}</button> <small>${mot}</small>`;
  const nomLieu = (l) => carte().points[l].nom.replace(/^Paris \d+e.*$/, 'Paris');
  function colonne() {
    const b = bilanEn(an, gensFiltres(), laVie(), directs, etat.moi, lieuDe), lieux = new Map();
    for (const [l, n] of b.lieux) { const mot = nomLieu(l), x = lieux.get(mot) || { id: l, n: 0 }; x.n += n; lieux.set(mot, x); }
    const top = [...lieux].sort((a, c) => c[1].n - a[1].n).slice(0, 6), contexte = contexteDe(an);
    const faits = [['Le plus âgé', b.doyen], ['Le plus jeune', b.cadet]].filter(([, x], i) => x && (i === 0 || x.id !== b.doyen.id));
    return `<div class="chapeau epo-tete"><h2>En ${an}</h2>${contexte ? `<p>${html(contexte)}</p>` : ''}</div>
      <p class="epo-compte"><b>${pluriel(b.n, 'personne')} en vie</b>${b.ancetresDirects ? ` (dont ${pluriel(b.ancetresDirects, 'ancêtre')} ${b.ancetresDirects > 1 ? 'directs' : 'direct'})` : ''}</p>
      ${faits.length ? `<dl class="fiche">${faits.map(([t, x]) => `<div><dt>${t}</dt><dd>${bouton(x, motAge(x.age, x.estime))}</dd></div>`).join('')}</dl>` : ''}
      <div class="actes">${carte() ? '<button type="button" class="fort" data-epo="carte">Voir sur la carte à cette date</button>' : ''}${b.n > 1 ? '<button type="button" data-epo="seuls">N’afficher qu’eux</button>' : ''}</div>
      ${top.length ? `<h3>Où ils vivaient</h3><ul class="epo-lieux">${top.map(([mot, x]) => `<li><button type="button" data-epo-lieu="${html(x.id)}"><span>${html(mot)}</span><small>${nombre(x.n)}</small></button></li>`).join('')}</ul>` : ''}
      <p class="note">${b.estimes ? `${b.estimes > 1 ? `${nombre(b.estimes)} de ces vies sont estimées` : 'Une de ces vies est estimée'} : fiche en pointillés, âge précédé de « vers ». ` : ''}${b.sansDate ? `${b.sansDate > 1 ? `${nombre(b.sansDate)} personnes sans aucun repère de date restent neutres.` : 'Une personne sans aucun repère de date reste neutre.'}` : ''}</p>`;
  }
  function versCarte(lieu = null) {
    arreter(); LaCarte.G.an = an; if (lieu) { montrer('carte'); LaCarte.montrerLieux([lieu]); } else { montrer('carte'); remplir(); ecrire(); }
  }

  return { oublier: () => { viesDe = null; }, ouvrir, fermer, anDefaut: anParDefaut,passage, colonne, enVie, jouer, arreter, regler, versCarte, ouvert: () => ouvert, an: () => an, bas: () => (ouvert && barre ? barre.offsetHeight + (petit() ? 14 : 30) : 0) };
})();

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-epo],[data-epo-lieu],[data-epo-an]'); if (!b) return; const x = b.dataset;
  if (x.epoAn) { Epoque.arreter(); Epoque.regler(Number(x.epoAn)); }
  else if (x.epoLieu) Epoque.versCarte(x.epoLieu); else if (x.epo === 'jouer') Epoque.jouer(); else if (x.epo === 'quitter') { Epoque.fermer(); $('#b-qui').focus({ preventScroll: true }); }
  else if (x.epo === 'carte') Epoque.versCarte(); else if (x.epo === 'seuls') montrerSeulement('an', String(Epoque.an()));
});
addEventListener('keydown', (e) => { // Échap quitte l'époque avant de revenir à toute la famille
  if (e.key !== 'Escape' || !Epoque.ouvert() || etat.vue !== 'arbre' || etat.choisi || etat.nom || e.target.matches?.('input[type="search"]') || document.querySelector('dialog[open],.volet:not([hidden])')) return;
  e.stopImmediatePropagation(); e.preventDefault(); Epoque.fermer();
}, true);
document.addEventListener('genealogie:donnees', () => { Epoque.oublier(); if (Epoque.ouvert()) Epoque.ouvrir(Epoque.an()); }); // après une correction, les fiches peuvent avoir changé sur place

PARAMETRES_VUE.push({ // sur la carte, c'est carte.js qui écrit la même année
  ecrire(q) { if (etat.vue === 'arbre' && Epoque.ouvert()) q.set('an', Epoque.an()); },
  lire(q, c) {
    if (!['tout', 'branche', 'ancetres', 'descendants'].includes(c.vue)) return;
    const a = Number(q.get('an')); if (Number.isInteger(a) && a >= 1000 && a <= new Date().getFullYear()) Epoque.ouvrir(a, { sans: true }); else Epoque.fermer({ sans: true });
  },
});
