// Sur un téléphone : l’en-tête devient une barre d’onglets en bas, le reste passe dans la feuille « Plus », la recherche prend tout
// l’écran, les volets montent du bas et la page ne s’agrandit jamais. Les boutons sont ceux de l’en-tête, déplacés avec leurs gestes ;
// ailleurs qu’au téléphone, rien n’est touché.
(() => {
  const TEL = matchMedia('(pointer: coarse) and (max-width: 820px) and (orientation: portrait), (pointer: coarse) and (max-width: 820px) and (min-height: 501px), (pointer: coarse) and (orientation: landscape) and (max-height: 500px)');
  const racine = document.documentElement, nav = $('header nav'), q = $('#q'), recherche = q.closest('.recherche');
  const vue = $('meta[name="viewport"]'), vueDeBase = vue.content;
  const dessin = (d) => `<svg class="t-ic" viewBox="0 0 20 20" aria-hidden="true"><path d="${d}"/></svg>`;
  const ICONES = {
    'b-arbre': 'M7.500 2.800h5V7h-5zM2.500 13h5v4.200h-5zM12.500 13h5v4.200h-5zM10 7v3M5 13v-3h10v3',
    'b-carte': 'M2.500 5 7.500 3l5 2 5-2v12l-5 2-5-2-5 2zM7.500 3v12M12.500 5v12',
    'b-noms': 'M7 5h10.500M7 10h10.500M7 15h10.500M2.800 5h.4M2.800 10h.4M2.800 15h.4',
    't-chercher': 'M8.800 3a5.800 5.800 0 1 0 0 11.600 5.800 5.800 0 0 0 0-11.600zM13 13l4.200 4.200',
    't-plus': 'M4 10h.1M10 10h.1M16 10h.1',
    'b-vies': 'M10 5C8 3.500 5.500 3.300 3 3.500v12c2.500-.2 5 0 7 1.500 2-1.500 4.500-1.700 7-1.500v-12C14.500 3.300 12 3.500 10 5zM10 5v12',
    'b-stats': 'M2.500 15a7.500 7.500 0 0 1 15 0zM6.500 15a3.500 3.500 0 0 1 7 0M10 7.500V11.500M4.700 9.700l2.800 2.800M15.300 9.700l-2.800 2.800',
    'b-lien': 'M8.500 11.500a3.200 3.200 0 0 0 4.600 0l2.600-2.600a3.200 3.200 0 0 0-4.6-4.6L9.800 5.600M11.500 8.500a3.200 3.200 0 0 0-4.600 0l-2.600 2.600a3.200 3.200 0 0 0 4.6 4.6l1.300-1.3',
    'b-preuves': 'M5 2.800h6.500L15 6.300v10.900H5zM11.500 2.800v3.500H15M7.500 10h5M7.500 13h5',
    'b-depuis': 'M10 3.200a3.300 3.300 0 1 0 0 6.600 3.300 3.300 0 0 0 0-6.600zM3.800 17c.5-3.200 3-4.800 6.200-4.800s5.700 1.600 6.200 4.800',
    't-installer': 'M10 3v9M6.500 8.800 10 12.300l3.5-3.5M4 13.500v3.200h12v-3.200',
  };

  /* ---------- Ce que le téléphone ajoute ---------- */

  const creer = (balise, attributs, contenu = '') => { const e = document.createElement(balise); for (const [k, v] of Object.entries(attributs)) e.setAttribute(k, v); e.innerHTML = contenu; return e; };
  const bouton = (id, mot, icone) => creer('button', { type: 'button', id, class: 't-onglet' }, `${dessin(ICONES[icone || id])}<span>${mot}</span>`);
  const chercher = bouton('t-chercher', 'Chercher'), plus = bouton('t-plus', 'Plus'), installer = bouton('t-installer', 'Installer l’application');
  plus.setAttribute('aria-expanded', 'false'); plus.setAttribute('aria-haspopup', 'dialog'); plus.insertAdjacentHTML('beforeend', '<i class="t-point" aria-hidden="true"></i>'); installer.className = 't-rang';
  const feuille = creer('div', { id: 'plus', class: 'volet', role: 'dialog', 'aria-label': 'Plus', tabindex: '-1' }); feuille.hidden = true;
  const voile = creer('div', { id: 't-voile' }); voile.hidden = true;
  const annuler = creer('button', { type: 'button', class: 't-annuler' }, 'Annuler'), aide = creer('p', { class: 't-aide' }, 'Un prénom, un nom, une ville ou une année.');

  /* ---------- Déplacer, puis remettre ---------- */

  let retours = []; // de quoi tout remettre à sa place si l’écran n’est plus celui d’un téléphone
  const deplacer = (e, vers) => { const repere = document.createComment('tel'); e.before(repere); vers.append(e); retours.push(() => repere.replaceWith(e)); };
  const ajouter = (e, vers) => { vers.append(e); retours.push(() => e.remove()); };
  // Un bouton qui n’était qu’une image reçoit son nom ; il le perd en retournant dans l’en-tête.
  const nommer = (e, mot, classe = 't-mot') => { if (!e || e.querySelector(`:scope > .${classe}`)) return; const s = creer('span', { class: classe }); s.textContent = mot; e.append(s); };
  const NOMS = { 'b-accueil': 'Toute la famille', 'b-copier': 'Copier le lien', 'b-theme': 'Changer de thème', 'b-admin': 'Administration', 'b-propositions': 'Mes propositions' };
  const nommerTout = () => { for (const [id, mot] of Object.entries(NOMS)) nommer(document.getElementById(id), mot); const n = $('#b-admin', feuille); if (n) n.dataset.mot = 'Administration'; };
  new MutationObserver(() => { if (racine.classList.contains('tel')) nommerTout(); }).observe(feuille, { childList: true });

  function poser() {
    racine.classList.add('tel'); vue.content = `${vueDeBase}, maximum-scale=1, user-scalable=no`;
    nav.id = 't-barre'; retours.push(() => nav.removeAttribute('id'));
    for (const id of ['b-arbre', 'b-stats', 'b-carte', 'b-noms']) { const a = $(`#${id}`); a.classList.add('t-onglet'); a.insertAdjacentHTML('afterbegin', dessin(ICONES[id])); retours.push(() => { a.classList.remove('t-onglet'); a.querySelector('.t-ic')?.remove(); }); }
    ajouter(chercher, nav); ajouter(plus, nav);
    ajouter(voile, document.body); ajouter(feuille, document.body);
    for (const id of ['b-vies', 'b-lien', 'b-preuves', 'b-depuis']) {
      const e = $(`#${id}`); deplacer(e, feuille); if (ICONES[id]) { e.insertAdjacentHTML('afterbegin', dessin(ICONES[id])); retours.push(() => e.querySelector(':scope > .t-ic')?.remove()); }
    }
    for (const id of ['b-accueil', 'b-copier', 'b-theme', 'b-admin', 'b-propositions']) { const e = document.getElementById(id); if (!e) continue; deplacer(e, feuille); }
    nommerTout(); retours.push(() => { for (const id of Object.keys(NOMS)) document.getElementById(id)?.querySelector(':scope > .t-mot')?.remove(); });
    ajouter(installer, feuille);
    for (const id of ['depuis', 'p-qui', 'p-apparence']) deplacer($(`#${id}`), document.body);
    ajouter(annuler, recherche); ajouter(aide, recherche);
    mesurer();
  }
  function retirer() {
    fermerTout(); racine.classList.remove('tel', 'clavier'); vue.content = vueDeBase;
    // Ce qui est né dans la feuille après coup (les propositions) rentre à côté du thème.
    for (const r of retours.reverse()) r(); retours = [];
    const tard = $('#b-propositions', feuille); if (tard) { tard.querySelector('.t-mot')?.remove(); $('#b-theme').before(tard); }
  }

  /* ---------- La feuille « Plus », la recherche, les volets ---------- */

  const VOLANTS = ['plus', 'depuis', 'p-qui', 'p-apparence', 'marques'];
  const ouverts = () => VOLANTS.map((id) => document.getElementById(id)).filter((e) => e && !e.hidden);
  function ouvrirPlus(oui) {
    if (oui) { fermerRecherche(); fermerVolets(); if (!$('#marques').hidden) ouvrirMarques(false); installer.hidden = !window.Installation?.possible(); }
    feuille.hidden = !oui; plus.setAttribute('aria-expanded', oui); if (oui) { feuille.scrollTop = 0; feuille.focus({ preventScroll: true }); }
  }
  function ouvrirRecherche() {
    if (racine.classList.contains('cherche')) return;
    ouvrirPlus(false); fermerVolets(); racine.classList.add('cherche'); q.placeholder = 'Chercher une personne'; chercher.setAttribute('aria-pressed', 'true');
  }
  function fermerRecherche() {
    if (!racine.classList.contains('cherche')) return;
    racine.classList.remove('cherche'); chercher.removeAttribute('aria-pressed'); $('#resultats').fermer?.(); q.value = ''; q.blur();
  }
  const fermerFeuilles = () => { ouvrirPlus(false); fermerVolets(); if (!$('#marques').hidden) ouvrirMarques(false); };
  function fermerTout() { fermerFeuilles(); fermerRecherche(); }
  const veiller = new MutationObserver(() => { voile.hidden = !ouverts().length; });
  for (const e of [feuille, $('#depuis'), $('#p-qui'), $('#p-apparence'), $('#marques')]) veiller.observe(e, { attributes: true, attributeFilter: ['hidden'] });

  plus.addEventListener('click', () => ouvrirPlus(feuille.hidden));
  chercher.addEventListener('click', () => { ouvrirRecherche(); q.focus(); }); // tout de suite : iOS n’ouvre le clavier que dans le geste
  annuler.addEventListener('click', fermerRecherche);
  q.addEventListener('focus', () => { if (racine.classList.contains('tel')) ouvrirRecherche(); });
  // Une réponse choisie referme la recherche ; « 12 autres familles » la garde.
  $('#resultats').addEventListener('click', (e) => { const b = e.target.closest('[role="option"]'); if (b && !b.dataset.deplier) fermerRecherche(); });
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter' && $('#resultats [aria-selected="true"]:not([data-deplier])')) setTimeout(fermerRecherche); });
  feuille.addEventListener('click', (e) => { if (e.target.closest('a, button')) ouvrirPlus(false); });
  installer.addEventListener('click', () => window.Installation?.faire());
  nav.addEventListener('click', (e) => { const a = e.target.closest('a'); if (a) fermerTout(); });
  voile.addEventListener('pointerdown', (e) => e.stopPropagation()); // c’est le toucher entier qui referme : rien dessous ne doit le recevoir
  voile.addEventListener('click', fermerFeuilles);
  addEventListener('popstate', fermerTout);
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !racine.classList.contains('tel') || document.querySelector('dialog[open], .menu')) return;
    if (!feuille.hidden || racine.classList.contains('cherche')) { e.preventDefault(); e.stopImmediatePropagation(); ouvrirPlus(false); fermerRecherche(); }
  }, true);

  /* ---------- Tirer vers le bas, ou toucher à côté ---------- */

  const DIALOGUES = 'dialog:modal:not(#visionneuse, #galerie, #calendrier, #recadrage)';
  const saisie = (d) => [...d.querySelectorAll('textarea, input[type="text"], input:not([type])')].some((c) => !c.readOnly && c.value !== c.defaultValue);
  const fermer = (z) => { if (z.matches('dialog')) { if (!saisie(z)) z.close(); } else if (z.id === 'plus') ouvrirPlus(false); else if (z.id === 'marques') ouvrirMarques(false); else fermerVolets(); };
  let tire = null;
  const lacher = () => {
    if (!tire) return; const { z, dy } = tire; tire = null; z.style.transform = ''; z.style.transition = '';
    if (dy > 70) fermer(z);
  };
  addEventListener('touchstart', (e) => {
    tire = null; if (!racine.classList.contains('tel') || e.touches.length !== 1 || e.target.matches('input, textarea, select')) return;
    const z = e.target.closest(`.volet, ${DIALOGUES}`); if (!z) return;
    for (let x = e.target; x; x = x === z ? null : x.parentElement) if (x.scrollTop > 0) return; // on lit la suite : on ne referme pas
    tire = { z, y: e.touches[0].clientY, x: e.touches[0].clientX, dy: 0, pris: false };
  }, { passive: true });
  addEventListener('touchmove', (e) => {
    if (!tire) return; const dy = e.touches[0].clientY - tire.y;
    if (!tire.pris) { if (Math.abs(dy) < 8 && Math.abs(e.touches[0].clientX - tire.x) < 8) return; if (dy <= Math.abs(e.touches[0].clientX - tire.x)) { tire = null; return; } tire.pris = true; tire.z.style.transition = 'none'; }
    if (e.cancelable) e.preventDefault(); tire.dy = Math.max(0, dy); tire.z.style.transform = `translateY(${tire.dy}px)`;
  }, { passive: false });
  addEventListener('touchend', lacher); addEventListener('touchcancel', lacher);
  addEventListener('click', (e) => {
    const d = e.target; if (!racine.classList.contains('tel') || !d.matches?.(DIALOGUES) || !(e.clientX || e.clientY)) return;
    const r = d.getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) fermer(d);
  });

  /* ---------- La page ne s’agrandit pas ---------- */

  // Safari ignore « user-scalable » : on refuse ses gestes, et le pincement partout où aucun zoom ne nous appartient.
  const ZOOMABLES = '#toile, #carte, #ancetres, .loupe, .zoome .cadre-eventail, .zone-eventail.plein, #sel-voile';
  for (const g of ['gesturestart', 'gesturechange']) document.addEventListener(g, (e) => { if (racine.classList.contains('tel')) e.preventDefault(); }, { passive: false });
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 && e.cancelable && racine.classList.contains('tel') && !e.target.closest?.(ZOOMABLES)) e.preventDefault(); }, { passive: false });

  /* ---------- Le clavier ---------- */

  const ecran = window.visualViewport;
  function mesurer() {
    if (!racine.classList.contains('tel')) return;
    const cache = ecran ? Math.max(0, Math.round(innerHeight - ecran.height - ecran.offsetTop)) : 0;
    const clavier = cache > 120 && Boolean(document.activeElement?.matches('input, textarea'));
    racine.classList.toggle('clavier', clavier); racine.style.setProperty('--clavier', `${cache}px`);
  }
  ecran?.addEventListener('resize', mesurer); ecran?.addEventListener('scroll', mesurer);
  document.addEventListener('focusin', mesurer); document.addEventListener('focusout', () => setTimeout(mesurer, 100));

  TEL.addEventListener('change', () => (TEL.matches ? poser() : retirer()));
  if (TEL.matches) poser();
})();
