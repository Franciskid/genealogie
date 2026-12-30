// Les petits gestes : quand le pointeur se pose sur un nom (réponse de la recherche, case de l'éventail), quelques boutons disent ce qu'on peut faire de cette personne.
// À côté de la réponse, ou dans le mot de la case, qui alors ne suit plus le pointeur. Au doigt, rien : on touche, et la fiche propose la même chose.

var PetitsGestes = (() => {
  const z = document.createElement('div'); z.id = 'gestes-nom'; z.hidden = true; document.body.append(z);
  let la = null, voulu = null, attente = 0, depart = 0, ou = null, retour = null; // la : le nom dont on montre les gestes ; retour : d'où le clavier est venu

  function ancetresDe(id) { // repartir de cette personne, sur la page des ancêtres
    const deja = surAncetres(), k = porteeVue(), a = k && k !== 'a'; // on voyait ses descendants : c'est ses ancêtres qu'on demande
    if (id !== etat.moi) regarderDepuis(id, true, a ? 'a' : k); else if (a) choisirPortee('a'); if (!deja) PageAncetres.ouvrir();
  }
  // Seulement ce qui a un sens pour elle, d'ici.
  function gestesDe({ id, place, sur }) {
    const p = P.get(id), V = Ancetres.V;
    return [
      { mot: 'Voir sa fiche', i: 'fiche', faire: () => (sur === 'rang' ? trouverQui(id) : Ancetres.choisir(id, { place, suivre: false })) },
      p.parents.length && !(id === etat.moi && surAncetres()) && { mot: 'Voir ses ancêtres', i: 'M8 14V9.500M8 9.500L4 7V5M8 9.500L12 7V5M4 2a1.500 1.500 0 1 0 0 3 1.500 1.500 0 1 0 0-3M12 2a1.500 1.500 0 1 0 0 3 1.500 1.500 0 1 0 0-3', faire: () => ancetresDe(id) },
      etat.vue !== 'arbre' && voirDans('arbre', id) && { mot: 'Dans l’arbre', i: 'centrer', faire: () => allerVoir('arbre', id) },
      etat.vue !== 'carte' && voirDans('carte', id) && { mot: 'Sur la carte', i: 'lieu', faire: () => allerVoir('carte', id) },
      etat.moi && id !== etat.moi && { mot: estMoi() ? 'Notre lien' : `Lien avec ${prenomDe(etat.moi)}`, i: 'lien', faire: () => montrerLien(etat.moi, id) },
      place && !place.desc && etat.vue === 'ancetres' && place !== V.base && V.ev.haut(place).some(Boolean) && { mot: 'Déplier sa branche', i: 'tout', faire: () => Ancetres.deplier(place) },
    ].filter(Boolean);
  }

  const arreter = () => { clearTimeout(attente); voulu = null; }, rester = () => { clearTimeout(depart); depart = 0; };
  function fermer() { arreter(); rester(); la = retour = null; if (!z.hidden) { z.hidden = true; z.textContent = ''; } }
  const partir = (ms) => { if (la && !depart) depart = setTimeout(fermer, ms); };

  function montrer(c) {
    arreter(); rester(); if (!c || !P.has(c.id) || (c.el && !c.el.isConnected)) return fermer();
    const liste = gestesDe(c); la = c; z.className = c.sur; bulle2.hidden = true;
    z.innerHTML = `${c.texte ? `<div class="gn-mot">${c.texte()}</div>` : ''}<div class="gn-boutons" role="toolbar" aria-label="${html(`Que faire pour ${nomComplet(c.id)}`)}">${liste.map((g, i) => `<button type="button" data-i="${i}" aria-label="${html(g.mot)}">${icone(g.i)}</button>`).join('')}</div>`;
    z.gestes = liste; z.hidden = false; placer(c);
  }
  function placer(c) {
    z.style.left = z.style.top = '0px'; const L = z.offsetWidth, H = z.offsetHeight, borne = (v, a, b) => Math.max(a, Math.min(b, v));
    let x, y;
    if (c.sur === 'rang') { // à côté de la liste : ni le nom ni ce qui le suit ne sont couverts
      const r = c.el.getBoundingClientRect(), l = c.liste.getBoundingClientRect(); x = l.left - L + 1; y = borne(r.top + r.height / 2 - H / 2, 8, innerHeight - H - 8);
      if (x < 8) x = l.right - 1; if (x + L > innerWidth - 8) return fermer();
    } else { // au-dessus du nom, ou dessous s'il n'y a pas la place ; assez près du pointeur pour y monter
      const py = ou?.y ?? c.y, haut = borne(py - 14, c.y - 90, c.y - 38), bas = borne(py + 18, c.y + 38, c.y + 90);
      x = borne(c.x - L / 2, 8, innerWidth - L - 8); y = haut - H >= 8 ? haut - H : Math.min(bas, innerHeight - H - 8);
    }
    z.style.left = `${Math.round(x)}px`; z.style.top = `${Math.round(y)}px`;
  }
  // Le pointeur est sur « c » (ou sur rien). Une case attend qu'il s'arrête ; et tant qu'on va vers les boutons, ils restent.
  function viser(c, e) {
    const bouge = e && ou ? Math.hypot(e.clientX - ou.x, e.clientY - ou.y) : 0; if (e) ou = { x: e.clientX, y: e.clientY };
    if (c && la && c.cle === la.cle) { arreter(); rester(); return; }
    if (!c) { arreter(); partir(420); return; }
    if (voulu?.cle === c.cle && !(c.sur === 'case' && !la && bouge > 3)) return;
    if (la) partir(c.sur === 'rang' ? 260 : 520);
    clearTimeout(attente); voulu = c; attente = setTimeout(() => montrer(c), c.sur === 'rang' ? (la ? 220 : 90) : la ? 500 : 420);
  }
  // Au clavier : Tab entre dans les boutons, Échap ou Maj Tab rend la main.
  function prendre(origine, c) {
    if (c) montrer(c); const b = $('button', z); if (z.hidden || !b) return false; retour = origine; b.focus(); return true;
  }
  function rendre() { const o = retour; retour = null; const champ = o?.matches?.('input'); if (!champ) fermer(); o?.focus?.({ preventScroll: true }); }

  z.addEventListener('pointerenter', () => { arreter(); rester(); });
  z.addEventListener('pointerleave', () => partir(360));
  z.addEventListener('mousedown', (e) => e.preventDefault()); // le champ de recherche garde la main
  z.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-i]'); if (!b) return; e.stopPropagation(); const g = z.gestes[+b.dataset.i], fini = la?.fini; fermer(); fini?.(); if (petit()) volet(false); g.faire();
  });
  z.addEventListener('keydown', (e) => {
    const l = $$('button', z), i = l.indexOf(document.activeElement), pas = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Tab: e.shiftKey ? -1 : 1 }[e.key];
    if (e.key === 'Escape') rendre(); else if (e.key === 'Tab' && (i + pas < 0 || i + pas >= l.length)) rendre(); else if (pas) l[(i + pas + l.length) % l.length]?.focus(); else if (e.key !== 'Enter' && e.key !== ' ') return;
    e.stopPropagation(); if (e.key !== 'Enter' && e.key !== ' ') e.preventDefault();
  });
  z.addEventListener('focusout', (e) => { if (!z.contains(e.relatedTarget) && la && e.relatedTarget !== la.champ) setTimeout(() => { if (!z.contains(document.activeElement)) fermer(); }, 200); });
  addEventListener('pointerdown', (e) => { if (!z.contains(e.target)) fermer(); }, { capture: true, passive: true });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !z.contains(e.target)) fermer(); }, { capture: true });
  for (const t of ['wheel', 'scroll']) addEventListener(t, (e) => { if (la && !z.contains(e.target)) fermer(); else if (!la) arreter(); }, { capture: true, passive: true });
  addEventListener('resize', fermer); addEventListener('popstate', fermer);

  return { viser, montrer, fermer, prendre, ancetresDe, ouverts: () => Boolean(la && la.sur === 'case') };
})();
