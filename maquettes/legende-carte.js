// La légende de la carte : les mêmes couleurs que l'arbre, puis les signes, et seulement ceux que la carte dessine en ce moment.
// carte.js l'appelle quand ce qui est dessiné change ; app.js quand les couleurs changent.

{
  const CLE_SIGNES = 'genealogie-signes';
  let prevu = 0, ecrit = '', choix = false, signesOuverts = null, branche = false;

  // Chaque signe : sa forme (voir couleurs.css), ses mots sur une ligne, la phrase entière au survol, et s'il y en a, son nombre.
  function signes(G) {
    const r = [], s = (forme, mot, long, n = null) => r.push({ forme, mot, long, n }), points = [...G.apres], celebres = modeCelebres();
    const connus = points.filter(([, b]) => b.connu).length, supposes = points.length - connus, visages = celebres || G.groupes.some((g) => g.visages), seuls = points.filter(([, b]) => !b.visage);
    const aPart = monde.opt.points === 'lieu' && !celebres; // un point par lieu : on explique le point, pas les personnes
    if (aPart) { s('point', 'Un lieu, plus gros avec plus de monde', 'Un point par lieu, plus gros quand il y a plus de monde'); const pales = G.groupes.filter((g) => !g.connu); if (pales.length) s('pale', 'Point pâle : un lieu supposé', 'En point pâle : un lieu où tous sont placés d’après leur famille, faute de lieu connu', pales.reduce((n, g) => n + g.n, 0)); }
    if (!aPart && seuls.some(([, b]) => b.connu)) s('point', G.an == null ? 'Une personne, à son lieu connu' : `Une personne, où elle vivait en ${G.an}`, G.an == null ? 'Une personne, là où elle est née, sinon mariée, installée ou morte' : `Une personne, là où elle vivait en ${G.an}`, connus);
    if (!aPart && supposes) s(seuls.some(([, b]) => !b.connu) ? 'anneau' : 'visage-p', `${visages ? 'En pointillé' : 'En anneau'} : placée par sa famille`, `${seuls.some(([, b]) => !b.connu && b.r < 2.2) ? 'En anneau (de loin, en point pâle)' : visages ? 'En pointillé' : 'En anneau'} : placée d’après sa famille, faute de lieu connu`, supposes);
    if (visages && points.some(([, b]) => b.visage)) s('visage', 'Portrait cerclé : couleur de la branche', 'Un portrait ou des initiales, cerclés de la couleur de la branche');
    if (!celebres && !aPart && G.groupes.some((g) => !g.visages && g.gens.length > 1)) s('nuage', 'Plus de monde, nuage plus large', `Plus il y a de monde, plus le nuage est large${G.groupes.some((g) => g.lieux.length > 1) ? '. Les lieux proches sont réunis : approchez-vous pour les séparer' : ''}`);
    if (window.Regions?.actif()) s('region', 'Région : mélange des couleurs', 'Une région : le mélange des couleurs de ceux qui y sont, plus fort quand ils sont nombreux');
    if (G.ombres?.length) s('ombre', 'En gris pâle : mis de côté', 'En gris pâle : les personnes que le filtre met de côté');
    if (etat.moi && points.some(([id]) => monde.chemins.get(id)?.c == null)) s('gris', `En gris : sans lien avec ${dit('vous', prenomDe(etat.moi))}`, `En gris : sans lien connu avec ${dit('vous', prenomDe(etat.moi))}`);
    if (etat.choisi && G.apres.has(etat.choisi)) s('choisi', 'Entourée : la personne choisie');
    if (G.adresses.length) s('adresse', 'Adresse connue, avec ses années', 'Une adresse connue, avec ses années');
    if (G.liste?.length) s('fil', 'Des parents vers leur enfant', 'Des parents vers leur enfant, d’un lieu à l’autre');
    if (G.liste?.some((f) => f.deduit)) s('fil-p', 'Pointillé : un lieu supposé', 'En pointillé : un des deux lieux est supposé d’après la famille');
    if (G.liensMaison?.length && window.Maisons?.active?.()) {
      const m = Maisons.active(), total = G.liensMaison.reduce((a, b) => a + b.n, 0);
      s('maison-fil', `D’où viennent ceux de ${m.nom}`, `Un trait fin : d’où viennent les personnes liées à ${m.nom}`, total);
    }
    const vie = etat.choisi && G.trajets !== 'aucun' && (G.cheminVie?.length ? G.cheminVie : (G.vies.get(etat.choisi) || []).filter((x) => G.an == null || x.an <= G.an));
    if (vie && new Set(vie.map((x) => (x.lat != null ? `${x.lat.toFixed(3)},${x.lon.toFixed(3)}` : x.id))).size > 1) {
      const MOTS = { naissance: 'naissance', mariage: 'mariage', residence: 'adresses', deces: 'décès' }, quoi = [...new Set(vie.map((x) => MOTS[x.k]))];
      s('vie', `La vie ${de(prenomDe(etat.choisi))}, par étapes`, `La vie ${de(prenomDe(etat.choisi))}, dans l’ordre : ${quoi.join(', ')}`);
    }
    if (etat.choisi && G.trajets !== 'aucun' && G.attachesVie?.some((a) => a.tirete)) s('fil-p', 'Pointillé : propriété ou seigneurie', 'En pointillé : propriété ou seigneurie (sans preuve de résidence)');
    if (G.an != null && (G.joue || G.sillages.length)) s('trace', 'Trait bref : un changement de lieu', 'Un trait bref : quelqu’un change de lieu');
    return r;
  }

  function peindre() {
    prevu = 0; const z = $('#legende-carte'), G = LaCarte.G;
    if (!G.map || !G.vies || !pret || etat.vue !== 'carte' || choix || monde.apercu) return; // au survol, la légende garde sa taille
    const reveil = z.hidden; z.hidden = false;
    if (!branche) { branche = true; G.map.on('idle', () => window.legendeCarte()); } // les adresses ne sont connues qu'une fois la carte dessinée
    signesOuverts ??= relire(CLE_SIGNES) ?? (!petit() && !TACTILE.matches && innerHeight > 760);
    const ouverte = legendeOuverte, chevron = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>';
    const html1 = `${titreLegende(ouverte)}${ouverte ? `<div class="dedans">${etat.moi ? `<div class="lg-liste">${legendeCouleurs(etat.niveau > 2 && !communsOuverts, G.apres)}</div>` : ''}<div class="lc-signes"><button type="button" data-signes aria-expanded="${signesOuverts}">Les signes de la carte${chevron}</button>${signesOuverts ? `<ul>${signes(G).map((x) => `<li title="${html(x.long || x.mot)}"><i class="s s-${x.forme}" aria-hidden="true"></i><span aria-hidden="true">${html(x.mot)}</span><span class="vh">${html(x.long || x.mot)}</span>${x.n == null ? '' : `<small>${nombre(x.n)}</small>`}</li>`).join('')}</ul>` : ''}</div></div>` : ''}`;
    if (html1 === ecrit) { if (reveil) LaCarte.replacer(); return; } // rien n'a changé : on ne touche à rien, ni au défilement ni au clavier
    const actif = z.contains(document.activeElement) && ['data-changer', 'data-suivre', 'data-teinte', 'data-groupe', 'data-plier', 'data-signes', 'data-communs'].find((a) => document.activeElement.hasAttribute(a)), valeur = actif && document.activeElement.getAttribute(actif);
    const haut = $('.lg-liste', z)?.scrollTop || 0, taille = `${z.offsetWidth}x${z.offsetHeight}`;
    ecrit = html1; z.innerHTML = html1; z.classList.toggle('pliee', !ouverte); z.classList.toggle('large', etat.niveau > 4);
    if (haut) $('.lg-liste', z).scrollTop = haut;
    if (actif) z.querySelector(`[${actif}="${CSS.escape(valeur)}"]`)?.focus({ preventScroll: true });
    if (taille !== `${z.offsetWidth}x${z.offsetHeight}`) LaCarte.replacer(); // les noms de la carte s'écartent de la légende
  }
  window.legendeCarte = () => { prevu ||= requestAnimationFrame(peindre); };

  // Pendant qu'on choisit une teinte, la pastille ne doit pas être remplacée : la roue des couleurs se fermerait.
  document.addEventListener('input', (e) => { if (e.target.dataset?.teinte && e.target.closest('#legende-carte')) choix = true; }, true);
  document.addEventListener('change', (e) => { if (e.target.dataset?.teinte) choix = false; }, true);
  document.addEventListener('focusout', (e) => { if (choix && e.target.dataset?.teinte) { choix = false; window.legendeCarte(); } });
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-signes]')) { signesOuverts = !signesOuverts; retenir(CLE_SIGNES, signesOuverts); window.legendeCarte(); } // le reste se voit à la prochaine image
    else if (e.target.closest('#legende-carte [data-groupe]')) ecrit = ''; // couleurs.js a ouvert le groupe sur place
  });
}
