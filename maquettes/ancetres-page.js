// La page Ancêtres : son demi-disque de huit générations et ses chiffres, écrits par app.js. Ici, ce qui s'y ajoute : combien de générations montrer,
// les blasons, la fiche qui s'ouvre à côté, et le passage à l'exploration. Jusqu'à huit générations l'éventail est le dessin d'origine (SVG) ;
// au-delà, les cases seraient trop nombreuses : la toile d'ancetres.js le dessine, au même endroit et avec le même air. Les gestes restent ceux d'eventail.js dans les deux cas.

var PageAncetres = (() => {
  const { V, REGLAGES: M } = Ancetres, page = $('#stats'); let ouverte = false, montrees = 0, guet = null; // ouverte : la fiche est à côté ; montrees : les générations du dessin en place, zéro quand c'est la toile
  const zone = () => $('.zone-eventail', page), svg = () => $('.eventail', page), feuille = () => $('.toile-an', page), dessin = () => $('.eventail .tout', page);

  function outils() {
    return `<div class="groupe deux-vues" role="group" aria-label="Vue des ancêtres"><button type="button" data-vers-eventail="page" aria-pressed="true" title="Le demi-cercle et les chiffres">Ensemble</button><button type="button" data-vers-eventail="libre" aria-pressed="false" title="Tout l’écran, sans limite">Exploration</button></div>
      <div class="boite-mot"><p class="mot-an" role="status" hidden></p></div>`;
  }

  /* ---------- Arriver, dessiner ---------- */

  let venue = false; // on arrive d’une autre page
  function arriver() { // avant que la page ne soit écrite : la fiche suit celui ou le nom qu’on a choisi
    venue = etat.vue !== 'stats'; ouverte = Boolean(etat.choisi || etat.nom); if (V.vol?.mue) return; M.finirAnim(); V.molette = null; V.depart = V.hote === 'libre' && etat.vue === 'ancetres' ? V.t : null; V.hote = 'page'; V.f = V.survol = V.vide = null;
    if (!M.preparer()) M.poserFigure(M.figureDe()); V.base = V.teintes = V.ev.racine; EVENTAIL.max = loupeMax();
  }
  // Le cadre du dessin : tout l'éventail, le disque du milieu entier, et rien de plus. Il suit la figure pendant qu'elle change.
  const cadre = () => V.fig.cadre.map((x) => +x.toFixed(2)).join(' ');
  const loupeMax = (n = Ancetres.gensIci('page')) => (n > GENS_DE_BASE ? Math.min(GROS_MAX, 9 * 2 ** (n - GENS_DE_BASE)) : 9);
  function majCadre() {
    const s = svg(), z = zone(), vb = cadre(); if (!s || !z || s.getAttribute('viewBox') === vb) return false;
    s.setAttribute('viewBox', vb); z.classList.toggle('avec-desc', V.descendants); return true;
  }
  function monter() { // la page est écrite et visible
    const z = zone(); if (z && !$('.desc-etat', z)) z.insertAdjacentHTML('beforeend', '<p class="desc-etat" role="status" hidden></p>');
    cle = cleAutour(); gensVues = limiteGens(); ecrireDessin(); animerEventail(); zone()?.classList.toggle('avec-desc', V.descendants); feuille().hidden = !V.page; guet?.disconnect(); guet = new ResizeObserver(() => { if (etat.vue === 'stats' && !V.vol) placer(); }); guet.observe(svg());
    brancher(svg()); page.style.transition = venue ? 'none' : ''; page.classList.toggle('cote', ouverte); page.offsetWidth; page.style.transition = ''; // en arrivant, la page a tout de suite sa largeur
    if (venue && ouverte) page.scrollTop = 0; if (V.vol?.mue) { if (ouverte) remplir(); return; }
    placer(); V.cleChoix = ''; M.suivreChoix(); const d = V.demande; V.demande = null; M.lireDemandee(d); marquer(); M.majEtatDesc(); if (ouverte) remplir(); const vole = V.arrivee; Ancetres.poserPage();
    if (ouverte && venue && etat.choisi) Ancetres.signaler(etat.choisi);
    if (ouverte && V.places.length && horsVue()) { if (vole) V.apres = montrerChoix; else montrerChoix(0); }
  }
  // Rien à bouger si, resté près d'un endroit, on y voit déjà celui qu'on a choisi.
  function horsVue() {
    if (!(vueEventail && vueEventail.t.k > 1.01)) return true; const n = V.place || V.places[0], g = Ancetres.geometrie(n); if (!g || M.tropFine(n)) return true; const [x, y] = Ancetres.centreDe(g), z = V.zone; return x < z.x || x > z.x + z.l || y < z.y || y > z.y + z.h;
  }
  const montrerChoix = (ms) => { M.versPlaces(etat.nom || !V.place ? V.places : [V.place], ms); if (venue && etat.choisi) Ancetres.decouvrir(V.place); };
  function ecrireDessin(n = V.vol?.mue ? Ancetres.gensIci('page') : V.fig.b.n) {
    const s = svg(), k = V.portee; delete s.dataset.ed; montrees = n > GENS_DE_BASE || k !== 'a' ? 0 : n; V.page = !montrees && !V.vol?.mue; dessin().innerHTML = montrees ? dessinEventail(etat.moi, n, monde.opt) : ''; dessin().style.visibility = '';
    s.setAttribute('aria-label', `${k === 'd' ? 'Descendants' : k === 'ad' ? 'Ancêtres et descendants' : `Ancêtres retrouvés sur ${n === 8 ? 'huit' : n} générations`}. Entrée ouvre la fiche de la personne du milieu, les flèches passent d’une génération à l’autre.`);
  }
  function mesurer() { // où l'éventail se trouve sur la page, et de combien on s'en est approché
    const s = svg(); if (!s || page.hidden) return false; const m = s.getScreenCTM(), r = s.getBoundingClientRect(); if (!m || !r.width) return false; const z = d3.zoomTransform(s), h = $('main').getBoundingClientRect(), b = $('.cadre-eventail', page).getBoundingClientRect(), k = m.a * UNITE, x = m.e - r.left, y = m.f - r.top;
    V.l = r.width; V.h = r.height; V.dpr = Math.min(3, devicePixelRatio || 1, Math.sqrt((TACTILE.matches ? 5e6 : 14e6) / (r.width * r.height))); V.ox = r.left - h.left; V.oy = r.top - h.top; V.echelle = m.a; V.t0 = d3.zoomIdentity.translate(x, y).scale(k); V.k0 = k; V.t = d3.zoomIdentity.translate(x + z.x * m.a, y + z.y * m.a).scale(k * z.k);
    V.zone = { x: Math.max(0, b.left - r.left), y: 0, l: Math.min(r.width, b.width), h: r.height }; return true;
  }
  const UNITE = BORD_EVENTAIL / rayonDe(GENS_DE_BASE);
  function placer() { // la toile prend la taille du dessin, et se redessine
    if (!mesurer()) return; if (!V.page) { M.medaillons(); return; } ajuster(); M.dessiner(performance.now());
  }
  function ajuster() { const f = feuille(), l = Math.round(V.l * V.dpr), h = Math.round(V.h * V.dpr); f.hidden = false; f.style.width = `${V.l}px`; f.style.height = `${V.h}px`; if (f.width !== l || f.height !== h) { f.width = l; f.height = h; } M.sur(f.getContext('2d')); }
  let approche = 0, echelle = 1; // pendant qu'on s'approche, les mots grandissent sans être mesurés de nouveau à chaque image (ancetres.css)
  function suivre() { if (V.vol?.mue || etat.vue !== 'stats' || !V.ev) return; const k = d3.zoomTransform(svg()).k; if (k !== echelle) { echelle = k; zone().classList.add('approche'); clearTimeout(approche); approche = setTimeout(() => zone()?.classList.remove('approche'), 200); } if (!mesurer()) return; if (!V.page) { M.medaillons(); return; } monde.geste = performance.now(); M.demander(); } // appelé à chaque pas du zoom
  function partir() { V.page = false; guet?.disconnect(); page.classList.remove('cote'); ouverte = false; }

  /* ---------- Le nombre de générations ---------- */

  // Des anneaux s'ajoutent au bord ou s'y referment, un éventail se déplie depuis le centre pendant que l'autre y rentre ; le dessin d'origine revient dès qu'il suffit.
  // ouvrir(p) : où en sont les deux éventails ; fini : ce qui attend la fin.
  function changer(de1, vers, { ouvrir = null, fini = null } = {}) {
    EVENTAIL.max = loupeMax(vers.n); const { zoom, svg: s, noeud } = EVENTAIL.e, k = d3.zoomTransform(noeud).k; if (k > EVENTAIL.max || (ouvrir && k > 1.01)) s.interrupt().call(zoom.transform, d3.zoomIdentity); zoom.scaleExtent([1, EVENTAIL.max]);
    const pas = (p) => { const e = Envol.lisse(p); ouvrir?.(e); M.poserFigure(de1, vers, e); if (majCadre() && mesurer()) ajuster(); };
    V.page = true; pas(0); placer(); dessin().style.visibility = 'hidden';
    M.animer(560, pas, () => { ecrireDessin(vers.n); feuille().hidden = !V.page; fini?.(); placer(); marquer(); M.majEtatDesc(); suivreAdresse(); if (ouverte) remplir(); if (doublonsActifs()) majStats(V.portee); }, Boolean(ouvrir));
  }

  /* ---------- Le choix commun ---------- */

  // Ce qui, dans les filtres, demande d'écrire la page de nouveau ; passer de ses ancêtres à ses descendants n'en est pas : l'éventail s'y rend de lui-même.
  let cle = ''; const cleAutour = () => JSON.stringify([VUE.voir.filter((t) => !estSienne(t) && !estLimiteParente(t)), VUE.sans, etat.moi, monde.opt.jusque || 0]);
  function suivreFiltre() {
    const avant = V.portee, gens = limiteGens(); if (!V.ev || V.de !== P || V.vol || !svg() || cle !== cleAutour() || (avant === porteeEventail() && gens !== gensVues)) { montrerStats(); return; }
    if (ouverte && !etat.choisi && !etat.nom) panneau(false); if (avant === porteeEventail()) return;
    gensVues = gens; Ancetres.suivrePortee(); majStats(avant);
  }
  let gensVues = 0;

  /* ---------- Aller voir une place ---------- */

  function aller(t, ms) { // t : dans la mesure de la toile ; le zoom de la page compte en unités du dessin
    const { zoom, svg: s, limites } = EVENTAIL.e, a = V.echelle, k = Math.max(1, Math.min(EVENTAIL.max, t.k / V.k0)), but = k < 1.02 ? d3.zoomIdentity : d3.zoomIdentity.translate((t.x - V.t0.x) / a, (t.y - V.t0.y) / a).scale(k), cadre = $('.cadre-eventail', page);
    if (k < 1.02 && V.place && cadre.scrollWidth > cadre.clientWidth + 2) { const g = Ancetres.geometrie(V.place), x = g && Ancetres.centreDe(g, V.t0)[0]; if (g) cadre.scrollTo({ left: x - cadre.clientWidth / 2, behavior: ms === 0 || Envol.CALME.matches ? 'auto' : 'smooth' }); }
    if (Math.abs(but.k - d3.zoomTransform(s.node()).k) < 0.001 && but.k === 1) return; zoom.translateExtent(limites()); (ms === 0 || Envol.CALME.matches ? s : s.transition().duration(ms ?? 700)).call(zoom.transform, but);
  }
  // Sur le dessin d'origine, la ligne choisie s'entoure ; un nom éteint ceux qui ne le portent pas. La toile le fait elle-même.
  function marquer() {
    if (etat.vue !== 'stats') return; const s = svg(); if (!s) return; if (V.page) { V.version++; M.demander(); return; } $('.choix-an', s)?.remove(); $('.coeur', s)?.classList.toggle('choisi', ouverte && etat.choisi === etat.moi); const c = (n) => V.ev.chemin(n), trace = (chemin) => $(`path[data-c="${chemin}"]`, s);
    s.classList.toggle('nomme', ouverte && Boolean(etat.nom) && V.places.length > 0); const portent = new Set(ouverte && etat.nom ? V.places.filter((n) => n.g <= montrees).map(c) : []); for (const x of $$('[data-c]', s)) x.classList.toggle('porte', portent.has(x.dataset.c));
    if (!ouverte || !etat.choisi) return; const copie = (chemin, classe) => { const x = trace(chemin); return x ? `<path class="${classe}" d="${x.getAttribute('d')}"${classe === 'fond' ? ` style="fill:${x.getAttribute('fill')}"` : ''}/>` : ''; }, ligne = V.place ? c(V.place) : '', prefixes = d3.range(1, Math.min(ligne.length, montrees) + 1).map((i) => ligne.slice(0, i)), autres = V.places.filter((n) => n !== V.place && n.g <= montrees).map(c);
    $('.mots', s)?.insertAdjacentHTML('beforebegin', `<g class="choix-an">${autres.map((x) => copie(x, 'autre') + copie(x, 'fond')).join('')}${prefixes.map((x) => copie(x, 'ligne')).join('')}${prefixes.map((x) => copie(x, 'fond')).join('')}</g>`);
  }

  /* ---------- La fiche, à côté ---------- */

  function panneau(oui) { if (ouverte === oui && page.classList.contains('cote') === oui) return; ouverte = oui; if (etat.vue !== 'stats') return; page.classList.toggle('cote', oui); if (!oui && petit()) volet(false); }
  function fermer() { if (etat.vue !== 'stats' || !ouverte) return; panneau(false); V.place = null; V.places = []; V.cleChoix = ''; M.dire(''); marquer(); }
  function ouvrir() { if (etat.vue === 'ancetres') Ancetres.basculer('page'); else montrerStats(); } // par le menu : la fiche ouverte le reste
  function venir() { montrerStats(); boutons(); ecrire(); }

  /* ---------- Le pointeur ---------- */

  function brancher(s) {
    s.setAttribute('tabindex', '0'); const ici = (e) => { const r = s.getBoundingClientRect(); return Ancetres.sous(e.clientX - r.left, e.clientY - r.top); };
    const placeVisee = (x) => (x.dataset?.centre != null ? V.ev.racine : x.dataset?.c ? V.ev.placeDe(x.dataset.c) : null); // sur le dessin d'origine
    s.addEventListener('click', (e) => {
      if (e.target.closest('[data-ajout]') || V.vol) return; bulle2.hidden = true; const q = V.page ? ici(e) : null, n = placeVisee(e.target) || q?.n; if (n) { if (!ouverte || n !== V.place || n.id !== etat.choisi) Ancetres.choisir(n.id, { place: n, suivre: V.page && M.tropFine(n) }); else eteindre(); return; } // la même une seconde fois : on referme
      if (!M.ajouterVide(q) && ouverte) eteindre();
    });
    s.addEventListener('pointermove', (e) => { if (!V.page || e.pointerType !== 'mouse' || V.vol) return; if (e.buttons || V.anim) { bulle2.hidden = true; return; } M.viser(ici(e)); M.bulleIci(e); M.gestes(e); });
    s.addEventListener('pointerleave', () => { window.PetitsGestes?.viser(null); if (!V.page) return; M.viser(null); bulle2.hidden = true; });
    // Sur le dessin d'origine, la case visée dit où poser les gestes.
    s.addEventListener('pointermove', (e) => { if (V.page || e.pointerType !== 'mouse' || V.vol || e.buttons || e.target.dataset?.ecu) return; const n = placeVisee(e.target), r = n && e.target.getBoundingClientRect(); window.PetitsGestes?.viser(n ? M.cibleDe(n, r.left + r.width / 2, r.top + r.height / 2) : null, e); });
  }
  document.addEventListener('genealogie:affichage', () => { V.version++; if (!etat.moi || etat.vue !== 'stats' || V.hote !== 'page') return; majStats(V.portee); if (!V.vol && !V.anim) { M.poserFigure(M.figureDe('page')); majCadre(); } if (V.page) placer(); else { ecrireDessin(); marquer(); placer(); } });

  return { outils, arriver, monter, mesurer, placer, suivre, partir, changer, suivreFiltre, cadre, majCadre, aller, marquer, panneau, fermer, ouvrir, venir, ouvert: () => ouverte, dessinees: () => montrees, toile: () => V.page };
})();
