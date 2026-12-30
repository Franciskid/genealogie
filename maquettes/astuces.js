// Les astuces : un petit mot sous chaque bouton, au survol ou au clavier, à la place des infobulles du navigateur.
// Le texte vient de la table ci-dessous, sinon du « title » du bouton, sinon de son nom pour un lecteur d'écran quand il n'est pas écrit dessus, sinon du mot coupé en entier.

var Astuces = (() => {
  const DELAI = 420, CHAUD = 500; // la première se fait attendre ; tant qu'on passe d'un bouton à l'autre, les suivantes viennent tout de suite
  let sur = null, garde = null; const titreDe = (b) => b.title || (b === sur ? garde : '') || ''; // le bouton visé a prêté son « title » : voir viser()
  const presse = (b) => b.getAttribute('aria-pressed') === 'true';
  const lienDe = (id) => { if (!P.has(id) || id === etat.moi || !etat.moi) return ''; const l = lien(etat.moi, id); return l ? maj(relation(l)) : ''; };
  const branche = (id) => (P.has(id) ? `N’afficher que la branche ${de(prenomDe(id))}` : null);

  // [ce que c'est, ce qu'on en dit, le raccourci] : le premier qui convient l'emporte.
  const TABLE = [
    ['#b-accueil', 'Revenir à toute la famille'],
    ['#b-arbre', 'Toute la famille, dessinée en arbre'], ['#b-stats', () => (etat.moi ? dit('Vos ancêtres en éventail, et ce qu’on sait d’eux', 'Ses ancêtres en éventail, et ce qu’on sait d’eux') : 'Les ancêtres de quelqu’un, en éventail')], ['#b-carte', 'Où chacun a vécu, et quand'], ['#b-noms', 'Toutes les familles, nom par nom'],
    ['#b-vies', 'Les récits, les guerres, les métiers et les honneurs'], ['#b-lien', 'Le chemin entre deux personnes'], ['#b-preuves', 'Les actes et les documents'],
    ['#b-copier', 'Copier le lien de cette vue'], ['#b-theme', () => (document.documentElement.dataset.theme === 'sombre' ? 'Passer en clair' : 'Passer en sombre')],
    ['#b-celebres', (b) => (presse(b) ? 'Quitter les personnalités' : 'Voir les personnalités sur l’arbre')], ['#c-celebres', (b) => (presse(b) ? 'Remontrer tout le monde' : 'Ne montrer que les personnalités')], ['#c-maisons', (b) => (presse(b) ? 'Revenir aux personnes' : 'Les maisons où la famille a vécu')],
    ['#c-tout', 'Toute la famille sur la carte'], ['#c-ancetres', () => (etat.moi ? dit('Seulement ceux dont vous descendez', 'Seulement ses ancêtres') : null)],
    ['#z-plus', 'Agrandir', '+'], ['#z-moins', 'Réduire', '−'], [':is(#a-plus, #k-plus, [data-loupe="plus"])', 'Agrandir'], [':is(#a-moins, #k-moins, [data-loupe="moins"])', 'Réduire'], [':is(#b-tout, #k-tout)', 'Voir l’ensemble'], ['#a-tout', 'Revenir à l’éventail entier'],
    [':is(#z-moi, #k-moi)', () => (etat.moi ? `Retrouver ${prenomDe(etat.moi)}` : null)],
    ['.coupes [data-defile]', (b) => (b.dataset.defile < 0 ? 'Moins de couleurs' : 'Plus de couleurs')],
    ['[data-niveau]', (b) => (b.getAttribute('aria-disabled') ? null : b.closest('[data-desc]') ? b.getAttribute('aria-label') : `Une couleur par branche : ${b.getAttribute('aria-label')}`)],
    [':is([data-plier], [data-signes], .cle-plier, [data-groupe], [data-cle])', (b) => (b.getAttribute('aria-expanded') === 'true' ? 'Replier' : 'Déplier')],
    ['.lg-plier', 'Montrer ou cacher la légende'],
    // Époque
    [':is([data-epo="jouer"], #b-jouer)', (b) => (presse(b) ? 'Arrêter le temps' : 'Faire passer les années')], ['[data-epo="quitter"]', 'Revenir à toutes les époques', 'Échap'], ['[data-epo="carte"]', 'Où ils étaient cette année-là'], ['[data-epo="seuls"]', 'Cacher ceux qui ne vivaient pas encore, ou plus'], ['[data-epo-lieu]', 'Voir ce lieu sur la carte'], ['#b-epoques', 'Revenir à toutes les époques'],
    // Des tris
    ['[data-tri="nombre"]', 'Les noms les plus portés d’abord'], ['[data-tri="nom"]', 'Dans l’ordre de l’alphabet'], ['[data-tri="ancien"]', 'Les noms connus depuis le plus longtemps d’abord'], ['[data-tri="renom"]', 'Les plus célèbres d’abord'], ['[data-tri="epoque"]', 'Du plus ancien au plus récent'], ['[data-tri="lien"]', () => (!etat.moi ? null : dit('Les plus proches de vous d’abord', 'Les plus proches parents d’abord'))],
    ['[data-domaine]', (b) => (presse(b) ? 'Remontrer tous les domaines' : 'Ne montrer que ce domaine')], ['[data-visite]', (b) => (titreDe(b) ? `Aller à ${titreDe(b)}` : 'Passer de l’un à l’autre, avec leur histoire')], ['.fermer[data-quitter]', 'Quitter les personnalités', 'Échap'],
    ['[data-type]', (b) => (b.matches('.plus') ? 'Voir tous ces documents' : b.dataset.type === 'tout' ? 'Montrer tous les documents' : 'Ne montrer que ces documents')], ['[data-part]', 'Changer de liste'], ['[data-reperer]', 'Les éclairer sur l’arbre'],
    // Une fiche
    ['[data-reculer]', (b) => (b.matches('.fermer') ? 'Revenir à la liste' : `Revenir à « ${b.textContent.trim()} »`), 'Échap'], ['.tout-fermer', 'Fermer la fiche'], ['.fermer[data-fermer]', 'Fermer cette fiche', 'Échap'], [':is(.vers-famille, .sa-famille)', (b) => `Voir toute la famille ${nomAffiche(chefDe(b.dataset.nom))}`], ['[data-ailleurs]', 'Y retrouver la même personne, avec les mêmes filtres'], ['[data-pres]', 'Centrer la vue sur cette fiche'], ['[data-imprimer]', 'Un livret, un arbre ou un éventail à imprimer'],
    ['[data-sens="descendants"]', 'N’afficher que sa descendance'], ['[data-sens="ancetres"]', 'N’afficher que ses ancêtres'], ['[data-lier]', 'Toutes les étapes de l’un à l’autre'], ['[data-moi]', 'Mettre cette personne au centre du site'], ['[data-copier-lien]', 'Pour l’envoyer à quelqu’un'], ['[data-histoire]', 'D’où vient ce nom'], ['[data-chemin]', 'Dessiner ce chemin sur l’arbre'], ['[data-chemins-montrer]', 'Dessiner les autres chemins sur l’arbre'],
    ['[data-trajets]', (b) => (b.dataset.trajets === 'vie' ? 'Tracer ses déplacements' : b.dataset.trajets === 'aucun' ? 'Ne tracer aucune ligne' : 'Tracer d’où venaient ses ancêtres')], ['[data-etape]', 'Voir ce lieu sur la carte'], ['[data-points]', 'S’approcher de ces lieux'], ['.seul-connus', 'Cacher ceux qu’on place d’après leurs proches'],
    ['[data-piece]', 'Ouvrir le document'], ['.par:not([data-piece])', 'Dit par la famille, sans document'], ['[data-lire]', 'Lire le récit'], ['[data-recit]', (b) => (b.getAttribute('aria-expanded') === 'true' ? 'Replier le récit' : 'Lire le récit')], ['[data-galerie]', 'Voir la photo en grand'],
    // Des listes
    ['[data-calendrier]', 'Les anniversaires de toute l’année'], ['[data-celebres]', 'Les personnalités de la famille'], ['[data-tousnoms]', 'Ouvrir la page des familles'], ['[data-tout]', 'Montrer toutes les branches'], ['[data-branche]', (b) => branche(b.dataset.branche)], ['[data-suivre]', (b) => ([b, ...b.querySelectorAll('*')].some((e) => e.scrollWidth > e.clientWidth + 1) ? b.innerText.replace(/\s+/g, ' ') : branche(b.dataset.suivre))], ['.teinte', 'Changer cette couleur'],
    ['[data-nom]', (b) => `Voir tous les ${nomSeul(b.dataset.nom)}`], ['[data-ouvrir]', (b) => (b.getAttribute('aria-expanded') === 'true' ? 'Replier' : 'Voir d’où vient ce nom et qui le porte')],
    ['[data-id]', (b) => { const l = lienDe(b.dataset.id), t = b.textContent.toLowerCase(); return l && !t.includes(l.toLowerCase()) ? l : 'Ouvrir sa fiche'; }],
    ['a[href*="wikipedia.org"], a[href*="wikimedia.org"]', 'S’ouvre dans un nouvel onglet'],
    ['summary', (b) => (b.parentElement.open ? 'Replier' : 'Déplier')],
  ];
  const SUR = '[data-ecu], button, a[href], label, summary, [role="button"], [role="tab"], [title]', simple = (s) => String(s || '').replace(/\s+/g, ' ').trim();

  function texteDe(b) { // [texte, raccourci] ou null
    if (b.matches('[data-ecu], [data-bulle], iframe, [data-sans-astuce]') || b.closest('.menu, [role="menu"], [role="listbox"]')) return null; // ceux-là ont déjà la leur
    for (const [s, t, touche] of TABLE) if (b.matches(s)) { const x = typeof t === 'function' ? t(b) : t; if (x === null && typeof t !== 'function') return null; if (x) return [x, touche]; break; }
    const m = /^(.*?)\s*\(([^()]{1,8})\)$/.exec(titreDe(b)), ecrit = simple(b.innerText).toLowerCase(); if (m && /^[⌘⌃⇧⌥]|^Ctrl/.test(m[2])) return [m[1], m[2]];
    if (titreDe(b)) return [titreDe(b)]; const nom = b.getAttribute('aria-label'); if (nom && !ecrit.includes(nom.toLowerCase())) return [nom];
    const coupe = [b, ...b.querySelectorAll('span, b, small, strong')].find((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).textOverflow === 'ellipsis'); return coupe ? [simple(coupe.textContent)] : null;
  }

  const z = document.createElement('div'); z.id = 'astuce'; z.setAttribute('role', 'tooltip'); if ('popover' in z) z.popover = 'manual'; else z.hidden = true; document.body.append(z);
  let attente = 0, montree = false, eteinte = -1e9, guet = null;
  const ouvrir = (oui) => { if ('popover' in z) { if (oui !== z.matches(':popover-open')) z[oui ? 'showPopover' : 'hidePopover'](); } else z.hidden = !oui; }; // par-dessus les fenêtres, sans rien changer à la page

  function poser() {
    if (!sur?.isConnected) return cacher(); const t = texteDe(sur); if (!t || sur.getAttribute('aria-expanded') === 'true' && sur.matches('.bouton')) return cacher();
    z.innerHTML = `<span>${html(t[0])}</span>${t[1] ? `<kbd>${html(t[1])}</kbd>` : ''}`; ouvrir(true); z.classList.remove('vue');
    const mots = document.createRange(); mots.selectNodeContents(z.firstChild); z.firstChild.style.width = `${Math.ceil(mots.getBoundingClientRect().width) + 1}px`; // sur deux lignes, la boîte garderait la largeur d'une seule
    const r = sur.getBoundingClientRect(), w = z.offsetWidth, h = z.offsetHeight, colonne = sur.closest('#cote'), borne = (v, a, b) => Math.max(a, Math.min(b, v)); let x, y, cote;
    if (colonne && r.width > 180 && r.left - w - 12 > 0) { cote = 'gauche'; x = colonne.getBoundingClientRect().left - w - 8; y = borne(r.top + r.height / 2 - h / 2, 8, innerHeight - h - 8); } // dans une liste, à côté : dessous, elle cacherait la ligne suivante
    else { const dessous = r.bottom + 8 + h < innerHeight - 6 && r.top < innerHeight * 0.55; cote = dessous || r.top - h - 8 < 6 ? 'bas' : 'haut'; x = borne(r.left + r.width / 2 - w / 2, 8, innerWidth - w - 8); y = cote === 'bas' ? r.bottom + 8 : r.top - h - 8; }
    z.dataset.cote = cote; z.style.left = `${Math.round(x)}px`; z.style.top = `${Math.round(y)}px`; if (!montree) z.offsetWidth; z.classList.add('vue'); montree = true;
  }
  function viser(b, clavier = false) {
    if (b === sur) return; cacher(); if (!b || !texteDe(b)) return; sur = b;
    // Le navigateur ne montre pas la sienne en plus. Le « title » est rendu en partant ; s'il change entre-temps (« Lire », « Arrêter »), l'astuce suit.
    const oter = () => { if (sur.title) { garde = sur.title; sur.removeAttribute('title'); if (clavier) sur.setAttribute('aria-describedby', 'astuce'); } };
    attente = setTimeout(() => { attente = 0; poser(); }, clavier || performance.now() - eteinte < CHAUD ? 40 : DELAI);
    oterPlusTard = setTimeout(oter, 0); guet = new MutationObserver(() => { oter(); if (montree) poser(); }); guet.observe(b, { attributes: true, attributeFilter: ['aria-pressed', 'aria-expanded', 'aria-label', 'title'] });
  }
  let oterPlusTard = 0;
  function cacher() {
    clearTimeout(attente); clearTimeout(oterPlusTard); guet?.disconnect(); guet = null; attente = 0; if (montree) { eteinte = performance.now(); montree = false; z.classList.remove('vue'); ouvrir(false); }
    if (sur) { if (garde && !sur.title) sur.title = garde; if (sur.getAttribute('aria-describedby') === 'astuce') sur.removeAttribute('aria-describedby'); } sur = garde = null;
  }
  document.addEventListener('pointerover', (e) => { if (e.pointerType !== 'mouse' || e.buttons) return; viser(e.target.closest?.(SUR) || null); });
  document.addEventListener('pointerout', (e) => { if (!e.relatedTarget) cacher(); });
  document.addEventListener('focusin', (e) => { const b = e.target.closest?.(SUR); if (b === e.target && b.matches(':focus-visible')) viser(b, true); }); document.addEventListener('focusout', cacher);
  for (const t of ['pointerdown', 'wheel', 'keydown']) addEventListener(t, (e) => { if (t !== 'keydown' || !['Shift', 'Control', 'Alt', 'Meta', 'Tab'].includes(e.key)) cacher(); }, { capture: true, passive: true });
  addEventListener('scroll', () => { if (montree) cacher(); }, { capture: true, passive: true }); addEventListener('blur', cacher);
  return { texteDe, cacher, element: z };
})();
