// Deux boutons, les mêmes sur toutes les pages : « Qui » (qui l'on montre) et « Apparence » (comment c'est dessiné).
// Chaque réglage n'a qu'une place ; ce qui n'est pas à sa valeur d'origine s'écrit sous la bannière avec un × (vues.js, d'après etiquettes()).
// Un réglage ne se propose, ne s'écrit et ne se compte que sur les pages où il change quelque chose (PAGES) ; ailleurs il est gardé tel quel.
var Affichage = (() => {
  const BANNIERE = ['arbre', 'stats', 'ancetres', 'carte', 'noms', 'vies']; // les pages où sont « Qui » et « Apparence »
  // Réglage → pages : A arbre, E ancêtres (ensemble), X ancêtres (exploration), C carte, F familles, V vies, L lien, P preuves. Chaque ligne a été essayée sur chaque page.
  const LETTRES = { arbre: 'A', stats: 'E', ancetres: 'X', carte: 'C', noms: 'F', vies: 'V', lien: 'L', preuves: 'P' };
  const PAGES = {
    depuis: 'AEXCFVLP', sens: 'AEXCFVP', gens: 'AEXCFVP', bas: 'EX', cousins: 'ACFVP', annee: 'AC', rep: 'AEXCFV', domaine: 'AEXCFV', jusque: 'AEXCFV', voir: 'AEXCFVP', plus: 'A', connus: 'C',
    doublons: 'EX', epoques: 'X', coupe: 'AEXCFVP', perso: 'AEXCFVP', cases: 'X', noms: 'A', points: 'C', ecart: 'A', lignees: 'A',
    personnalites: 'AEXCFV', titres: 'AEXCFV', blasons: 'AEXC', maisons: 'AEXC', terres: 'C', familles: 'C', regions: 'C', particule: 'AEXCFVLP', dates: 'A', epouse: 'A', pays: 'A', generations: 'A',
  };
  const agit = (k) => PAGES[k].includes(LETTRES[etat.vue] || '-');
  // Les interrupteurs d'« Apparence », une ligne chacun. dit : ce qu'on écrit sous la bannière quand il a changé.
  const INTERRUPTEURS = [
    { k: 'personnalites', mot: 'Portraits des personnalités', dit: 'Portraits', normal: false },
    { k: 'blasons', mot: 'Blasons', dit: 'Blasons', normal: false, avecNoms: true },
    { k: 'titres', mot: 'Titres', dit: 'Sans les titres', normal: true, si: () => Titres.connus(), avecNoms: true },
    { k: 'maisons', mot: 'Maisons de famille', dit: 'Maisons de famille', normal: false, si: () => VIES.maisons?.length },
    { k: 'terres', mot: 'Terres d’Ancien Régime', dit: 'Terres d’Ancien Régime', normal: false, si: () => Terres.connus(), lit: () => Terres.montre() && !monde.opt.regions, ecrit: (v) => Terres.regler(v) },
  ];
  // Ceux de la carte seule, juste sous « Points ». Sans les noms, ceux marqués « avecNoms » n'ont rien à y accompagner.
  const CARTE = [
    { k: 'familles', mot: 'Noms des familles', dit: 'Sans les noms de famille', normal: true },
    { k: 'regions', mot: 'Régions de France', dit: 'Régions de France', normal: false },
  ];
  // Ceux de « Plus de réglages », sur l'arbre. Ailleurs, seule la particule reste, à la suite des premiers.
  const PLUS = [
    { k: 'particule', mot: 'Particule des noms (de, d’)', dit: 'Sans « de » ni « d’ »', normal: true },
    { k: 'dates', mot: 'Années', dit: 'Sans les années', normal: true },
    { k: 'epouse', mot: 'Nom de mariage des femmes', dit: 'Noms de mariage', normal: false },
    { k: 'pays', mot: 'Grands noms de famille, de loin', dit: 'Sans les grands noms', normal: true },
    { k: 'generations', mot: 'Générations sur le bord', dit: 'Sans le repère des générations', normal: true },
  ];
  const TOUS = [...INTERRUPTEURS, ...CARTE, ...PLUS], POINTS = [['groupes', 'Regroupés'], ['lieu', 'À leur place']];
  const ECARTS_DITS = [['serre', 'Serré'], ['normal', 'Normal'], ['large', 'Large'], ['tres', 'Très large']], FICHES = [['complet', 'Prénom et nom'], ['nom', 'Nom seul']];
  const LARGEURS = [['utile', 'Selon la famille', 'Plus une branche est connue, plus elle a de place'], ['egale', 'Égales', 'Chaque parent a la moitié de la place de son enfant']];
  // La rubrique de « Certaines personnes » où se range un groupe de reperer.js, quand elle ne porte pas son nom.
  const RUBRIQUES = { Blasons: 'Personnes', Titres: 'Personnes', 'Maisons de famille': 'Personnes' };

  const lit = (x) => (x.lit ? x.lit() : monde.opt[x.k] ?? x.normal), dispo = (x) => !x.si || Boolean(x.si());
  const minuscule = (s) => (s ? s[0].toLowerCase() + s.slice(1) : '');
  const critere = (cles, texte) => { const l = [...[...cles].map((c) => minuscule(filtreDe.get(c)[1]())), ...(texte ? [`« ${texte} »`] : [])]; return l.length > 2 ? `${l.length} critères` : l.join(', '); };
  const enVue = () => (etat.vue === 'carte' ? LaCarte.G.an : Epoque.ouvert() ? Epoque.an() : null); // l'année choisie, sur l'arbre ou la carte
  const jetonsRep = () => VUE.voir.filter((t) => coupeJeton(t)[0] === 'rep').map((t) => coupeJeton(t)[1].split('~'));
  const clesGardees = () => new Set(jetonsRep().flatMap(([c]) => c.split(',')).filter((c) => filtreDe.has(c))), texteGarde = () => jetonsRep().map(([, t]) => t).filter(Boolean).join(' ');
  // Ceux qu'on a choisis : mis en évidence (choixFiltres), ou seuls gardés (un jeton « rep » de la vue).
  let dernierMode = 'evidence';
  const modeRep = () => (jetonsRep().length ? 'seuls' : choixFiltres.size || texteFiltre.trim() ? 'evidence' : dernierMode);
  const choisis = () => (modeRep() === 'seuls' ? [clesGardees(), texteGarde()] : [new Set(choixFiltres), texteFiltre.trim()]);

  /* ---------- Ce qui n'est pas à sa valeur d'origine ---------- */

  // { id, g : « qui » ou « app », t : ce qu'on écrit (en HTML), raz : revenir à l'origine } : seulement ce qui change quelque chose sur cette page.
  function etiquettes() {
    const l = [], page = etat.vue, eventail = surAncetres(); if (!pret || !monde.d) return l;
    const poser = (g) => (id, t, raz, si = true, reglage = id) => { if (si && agit(reglage)) l.push({ id, g, t, raz }); }, qui = poser('qui'), app = poser('app');
    if (etat.moi !== depart()) qui('depuis', `Vu depuis ${html(prenomDe(etat.moi))}`, () => regarderDepuis(depart()));
    const k = porteeVue(), c = rangCousins();
    if (k && !(k === 'ad' && c && !eventail)) qui('sens', k === 'd' ? 'Descendants seulement' : k === 'ad' && eventail ? 'Ancêtres et descendants' : k === 'a' && aEnfants(etat.moi) ? 'Ancêtres seulement' : 'Sans cousins', () => changerVue(VUE.voir.filter((t) => !estSienne(t)), VUE.sans), !(eventail && k === 'a'));
    const gens = limiteGens() || (Ancetres.V.gens !== Ancetres.normalGens() ? Ancetres.V.gens : null);
    if (gens) qui('gens', gens === Infinity ? 'Toutes les générations' : `${gens} générations`, () => Ancetres.generations(null), !(eventail && porteeEventail() === 'd'));
    const bas = Ancetres.V.gensBas;
    if (bas != null) qui('bas', bas === Infinity ? 'Tous les descendants' : `${bas} générations de descendants`, () => Ancetres.generationsBas(null), eventail && porteeEventail() !== 'a');
    if (c) qui('cousins', `Jusqu’aux ${c === 1 ? '1ers' : `${c}es`} cousins`, () => cousins('tous'));
    const an = enVue();
    if (an != null) qui('annee', `En ${an}`, () => annee(false));
    const mots = critere(choixFiltres, texteFiltre.trim());
    if (mots) qui('rep', `En évidence : ${html(mots)}`, effacerFiltres);
    if (domaineVip && modeCelebres()) qui('domaine', `Personnalités : ${html(DOMAINES[domaineVip])}`, () => { domaineVip = null; appliquerFiltres(); remplir(); });
    if (monde.opt.jusque > 0) qui('jusque', `Depuis ${monde.opt.jusque}`, () => regler('jusque', undefined));
    // Ce que la vue filtre : une famille, une branche, un lieu, un récit…
    for (const t of pucesVues()) if (!estLimiteParente(t) && agit('voir')) { l.push({ id: `voir:${t}`, g: 'qui', t: libelle(t), raz: () => retirerFiltre(t, false), puce: t }); }
    for (const t of VUE.sans) if (agit('voir')) l.push({ id: `sans:${t}`, g: 'qui', t: libelle(t, true), raz: () => retirerFiltre(t, true), puce: t, sans: true });
    if (page === 'arbre' && ajoutes()) qui('plus', `${pluriel(ajoutes(), 'personne')} dépliée${ajoutes() > 1 ? 's' : ''}`, refermer);
    if (LaCarte.G.seulConnus) qui('connus', 'Lieux connus seulement', () => LaCarte.connus(false));

    const doublons = monde.opt.doublons, epoques = !doublons && Ancetres.V.couleurs === 'epoques', sansBranches = eventail && (doublonsActifs() || (epoques && page === 'ancetres'));
    if (doublons || epoques) app('couleurs', `Couleurs : ${doublons ? 'doublons' : 'par époque'}`, () => couleurs('branches'), !doublons || porteeEventail() !== 'd', doublons ? 'doublons' : 'epoques');
    if (etat.moi && etat.voulu !== 2) app('coupe', `Couleurs : ${seulsDescendants() ? parQuelDescendant() : `${2 ** etat.voulu} branches`}`, () => colorer(2), !sansBranches);
    if (etat.moi && Object.keys(COULEURS_PERSO).length) app('perso', 'Couleurs changées à la main', () => { teindre(); repeindre(); });
    // Sur la carte sans noms, ceux qui les accompagnent (« avecNoms ») n'y ont rien à faire.
    for (const x of TOUS) if (dispo(x) && lit(x) !== x.normal) app(x.k, x.dit, () => changer(x.k, x.normal), !(x.avecNoms && page === 'carte' && monde.opt.familles === false));
    if (monde.opt.points === 'lieu') app('points', 'Points à leur place', () => changer('points', 'groupes'));
    if ((monde.opt.noms ?? 'complet') !== 'complet') app('noms', monde.opt.noms === 'nom' ? 'Nom seul' : 'Prénom seul', () => changer('noms', 'complet'));
    if (Ancetres.V.largeur === 'egale') app('cases', 'Cases égales', () => Ancetres.choisirLargeur('utile'));
    if ((monde.opt.ecart ?? 'normal') !== 'normal') app('ecart', `Écart ${minuscule(ECARTS_DITS.find(([v]) => v === monde.opt.ecart)[1])}`, () => regler('ecart', 'normal'));
    if (monde.opt.jusque === 0) app('lignees', 'Lignées anciennes dépliées', () => regler('jusque', undefined));
    return l;
  }
  function raz(id) { etiquettes().find((x) => x.id === id)?.raz(); suivre(); peindreVues(); }
  function toutRemettre() { // ce qu'on voit sous la bannière revient à l'origine, en un seul pas de « Précédent »
    const l = etiquettes(); noterTout(); PASSE.groupe = true;
    if (l.some((x) => x.id === 'depuis')) regarderDepuis(depart());
    for (const x of l) if (x.id !== 'depuis') x.raz();
    PASSE.groupe = false; noter(); suivre(); peindreVues(); ecrire();
  }

  /* ---------- Les réglages ---------- */

  function changer(k, v) {
    const x = TOUS.find((y) => y.k === k);
    if (v && k === 'terres' && monde.opt.regions) changer('regions', false); // les deux aplats se mêleraient : l'un éteint l'autre
    if (v && k === 'regions' && Terres.montre()) Terres.regler(false);
    if (x?.ecrit) x.ecrit(v); else {
      regler(k, v);
      if (k === 'maisons') Maisons.basculer(v);
      if (k === 'personnalites') celebresChange();
      document.dispatchEvent(new CustomEvent('genealogie:affichage'));
      if (etat.vue === 'noms') montrerNoms(); else if (etat.vue === 'vies') montrerVies(); else if (etat.vue === 'preuves') montrerPreuves(); else if (etat.vue === 'lien') montrerLien();
      monde.demander(); remplir();
      if (k === 'boutons' && etat.vue === 'carte') LaCarte.replacer();
    }
    suivre(); peindreVues(); ecrire();
  }
  function couleurs(mode) { // « branches », « epoques » ou « doublons » : un seul à la fois
    if (Boolean(monde.opt.doublons) !== (mode === 'doublons')) changer('doublons', mode === 'doublons');
    Ancetres.choisirCouleurs(mode === 'epoques' ? 'epoques' : 'branches'); suivre(); peindreVues();
  }
  function sens(v) { // « ad » (les deux), « a » ou « d »
    const autres = VUE.voir.filter((t) => !estSienne(t));
    if (v === ((surAncetres() ? porteeEventail() : porteeVue()) || 'ad')) return; // le sens déjà pris : rien ne change
    if (surAncetres()) changerVue(v === 'a' ? autres : [jeton(v, etat.moi), ...autres], VUE.sans);
    else if (v !== 'ad') choisirPortee(v);
    else changerVue(VUE.voir.includes(jeton('a', etat.moi)) ? [jeton('ad', etat.moi), ...autres] : autres, VUE.sans);
  }
  function cousins(v) { // « aucun » : les seuls ancêtres (et descendants) ; « tous » : tout le monde ; sinon jusqu'à ce rang
    const a = jeton('a', etat.moi), deux = jeton('ad', etat.moi), autres = VUE.voir.filter((t) => !estC(t) && t !== a && t !== deux);
    if (v === 'aucun' && !aParents(etat.moi)) { signaler(raisonPortee('a')); return; }
    changerVue([...autres, ...(v === 'tous' ? [] : v === 'aucun' ? [aEnfants(etat.moi) && !VUE.voir.includes(a) ? deux : a] : [jeton('c', v)])], VUE.sans);
  }
  function annee(oui) { // une année, ou toutes les époques
    if (etat.vue === 'carte') LaCarte.annee(oui ? Epoque.anDefaut() : null);
    else if (oui) Epoque.ouvrir(Epoque.anDefaut());
    else { Epoque.fermer(); LaCarte.G.an = null; }
    suivre(); peindreVues();
  }
  function reperage(cles, texte, mode) {
    dernierMode = mode; const garde = mode === 'seuls' && (cles.size || texte) ? `${[...cles].join(',')}~${texte}` : '', avant = jetonsRep().length, change = Boolean(garde || avant);
    if (change) { noterTout(); PASSE.groupe = true; }
    choixFiltres.clear(); texteFiltre = ''; if (mode === 'evidence') { cles.forEach((c) => choixFiltres.add(c)); texteFiltre = texte; }
    appliquerFiltres();
    if (change) {
      if (garde && !avant) montrerSeulement('rep', garde); else changerVue([...VUE.voir.filter((t) => coupeJeton(t)[0] !== 'rep'), ...(garde ? [jeton('rep', garde)] : [])], VUE.sans);
      PASSE.groupe = false; noter();
    }
    suivre(); peindreVues();
  }

  /* ---------- Les panneaux ---------- */

  const sous = { 'p-qui': '', 'p-apparence': '' }; // la page ouverte dans chacun : « rep » ou « plus »
  const trait = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`, CROIX = 'm4.500 4.500 7 7M11.500 4.500l-7 7';
  const bouton = (a, v, mot, presse, plus = '') => `<button type="button" data-a="${a}" data-v="${v}" data-f="${a}-${v}" aria-pressed="${presse}"${plus}>${mot}</button>`;
  const segments = (a, titre, choix, pris) => `<div class="groupe p-segments" role="group" aria-label="${titre}">${choix.map(([v, mot, bulle]) => bouton(a, v, mot, v === pris, bulle ? ` title="${bulle}"` : '')).join('')}</div>`;
  const rubrique = (titre, note = '') => `<p class="p-titre">${titre}${note ? `<small>${note}</small>` : ''}</p>`;
  const coche = (a, k, mot, oui) => `<label class="coche"><input type="checkbox" role="switch" data-a="${a}" data-v="${k}" data-f="${a}-${k}"${oui ? ' checked' : ''}><span>${mot}</span></label>`;
  const interrupteurs = (l) => l.filter((x) => dispo(x) && agit(x.k)).map((x) => coche('sw', x.k, x.mot, lit(x))).join('');
  const mini = (a, mot, plus = '', classe = '') => `<button type="button" class="p-mini${classe}" data-a="${a}" data-f="${a}"${plus}>${mot}</button>`;
  const tete = (titre, retour = '') => `<div class="p-tete">${retour ? `<button type="button" class="p-retour" data-a="retour" data-f="retour">${trait('M10 4 6 8l4 4')}${retour}</button>` : ''}<h3>${titre}</h3><button type="button" class="p-x" data-a="fermer" data-f="x" aria-label="Fermer">${trait(CROIX)}</button></div>`;
  const pied = (texte, action = mini('fermer', 'Fermer')) => `<div class="p-pied"><span>${texte}</span>${action}</div>`;
  const suite = (a, mot, valeur = '') => `<button type="button" class="p-ligne" data-a="${a}" data-f="${a}"><span>${mot}</span><span class="p-val">${valeur}${trait('m6 4 4 4-4 4')}</span></button>`;

  function compte(garde = () => true) { // [combien, de quoi] : ce que la page montre
    if (surAncetres()) {
      const k = porteeEventail(), s = comptesEventail(), n = (cote2, ok, jusqu) => placesDans(cote2, etat.moi, (x) => ok(x) && garde(x), jusqu).personnes;
      const haut = () => n('a', s.haut, Ancetres.gensIci()), bas = () => n('d', s.bas, Ancetres.gensBas() || Infinity);
      return k === 'a' ? [haut(), 'ancêtres différents'] : k === 'd' ? [bas(), 'descendants différents'] : [haut() + bas(), 'personnes'];
    }
    if (etat.vue === 'arbre') return [monde.d ? [...monde.d.pos.keys()].filter((x) => !monde.d.liaisons?.has(x) && garde(x)).length : 0, 'personnes'];
    if (etat.vue === 'carte') return [LaCarte.compte(garde), 'personnes sur la carte'];
    return [[...gensFiltres()].filter((x) => (!monde.opt.personnalites || VIP.has(x)) && garde(x)).length, 'personnes'];
  }
  const combien = () => { const [n, mot] = compte(etat.vue === 'carte' && monde.repere ? (x) => monde.repere.has(x) : undefined); return `<b>${nombre(n)}</b> ${n > 1 ? mot : mot.replace(/s\b/g, '')}`; };

  function panneauQui() {
    if (sous['p-qui'] === 'rep') return panneauReperer();
    const moi = etat.moi, eventail = surAncetres(), k = eventail ? porteeEventail() : porteeVue(); let h = tete('Qui voit-on ?');
    if (moi && aEnfants(moi) && aParents(moi)) h += rubrique('Dans quel sens') + segments('sens', 'Dans quel sens', [['ad', 'Les deux'], ['a', 'Ancêtres'], ['d', 'Descendants']], k === '' ? 'ad' : k);
    const bas = k === 'd', fond = !moi ? 0 : !bas ? profondeurAncetres() : eventail ? new EventailDescendance(moi).profondeur(moi) : 0;
    if (fond >= 2 && agit(bas ? 'bas' : 'gens')) {
      const vus = eventail ? (bas ? Ancetres.gensBas() : Ancetres.gensIci()) : limiteGens() || Infinity, pris = vus >= fond ? Infinity : vus, titre = bas ? 'Générations de descendants' : 'Générations d’ancêtres';
      h += `${rubrique(titre)}<div class="p-grille" role="group" aria-label="${titre}">${[...choixGens(fond, !bas).filter((n) => n < fond), Infinity].map((n) => bouton(bas ? 'bas' : 'gens', ecrireGens(n), n === Infinity ? 'Toutes' : n, n === pris, ` aria-label="${n === Infinity ? `Toutes les générations, ${fond}` : `${n} générations`}"`)).join('')}</div>`;
    }
    if (moi && agit('cousins') && k !== 'd') {
      const c = rangCousins(), sans = VUE.voir.includes(jeton('a', moi)) || VUE.voir.includes(jeton('ad', moi));
      h += rubrique('Cousins') + segments('cousins', 'Cousins', [['aucun', 'Aucun'], ['1', '1ers'], ['2', '2es'], ['3', '3es'], ['4', '4es'], ['5', '5es'], ['tous', 'Tous']], c ? String(c) : sans ? 'aucun' : 'tous');
    }
    if (agit('annee')) {
      const an = enVue();
      h += `<div class="p-ligne">${an == null ? `<span>Toutes les époques</span>${mini('annee', 'Choisir une année', ' data-v="1"')}` : `<span>En vie en <b>${an}</b></span>${mini('annee', 'Toutes', ' data-v="" aria-label="Toutes les époques"')}`}</div>`;
    }
    const [cles, texte] = choisis(), n = cles.size + (texte ? 1 : 0);
    h += suite('rep', 'Certaines personnes', n ? `<b>${pluriel(n, 'critère')}</b>` : 'Repérer');
    if (agit('connus')) h += coche('connus', 'connus', 'Lieux connus seulement', LaCarte.G.seulConnus);
    return h + pied(combien());
  }
  function panneauReperer() {
    const [cles, texte] = choisis(), mode = modeRep(), rubriques = new Map();
    for (const [groupe, filtres] of FILTRES) { // chaque nombre compte ce qui resterait avec les choix des autres groupes
      const base = calculerReperes(new Set([...cles].filter((c) => !filtres.some((f) => f[0] === c))), texte) || new Set(P.keys()), r = RUBRIQUES[groupe] || groupe;
      rubriques.set(r, (rubriques.get(r) || '') + filtres.filter(([c, , , ancien]) => (!ancien || cles.has(c)) && (etat.moi || !REPERES_PERSONNELS.has(c))).map(([c, mot, f]) => { let n = 0; for (const x of base) if (f(x)) n++; return bouton('filtre', c, `${html(mot())} <small>${nombre(n)}</small>`, cles.has(c), !n && !cles.has(c) ? ' disabled' : ''); }).join(''));
    }
    let h = tete('Certaines personnes', 'Qui') + segments('mode', 'Que faire d’eux', [['evidence', 'Les mettre en évidence'], ['seuls', 'Ne garder qu’eux']], mode);
    if (texte) h += `<div class="puces"><button type="button" data-a="texte" data-f="texte" aria-label="Enlever : ${html(texte)}">« ${html(texte)} » ×</button></div>`;
    for (const [r, l] of rubriques) if (l) h += `${rubrique(r)}<div class="puces" role="group" aria-label="${r}">${l}</div>`;
    if (mode !== 'evidence' || !monde.repere) return h + pied(combien());
    const [n] = compte((x) => monde.repere.has(x)), [tous] = compte(), m = monde.repere.size;
    return h + pied(`<b>${nombre(n)}</b> en évidence sur <b>${nombre(tous)}</b>`, mini('voir', `Voir ${m > 1 ? `les ${nombre(m)}` : 'la personne'}`, m ? '' : ' disabled', ' fort'));
  }
  function panneauApparence() {
    const eventail = surAncetres(), arbre = etat.vue === 'arbre';
    if (sous['p-apparence'] === 'plus' && arbre) {
      const O = monde.opt, palier = O.jusque > 0 ? O.jusque : filtre() ? palierVue() : JUSQUE; // l'année avant laquelle l'arbre replie les lignées
      return `${tete('Plus de réglages', 'Apparence')}${interrupteurs(PLUS)}${rubrique('Écart entre les familles')}${segments('ecart', 'Écart entre les familles', ECARTS_DITS, O.ecart)}${palier ? rubrique(`Lignées avant ${palier}`) + segments('lignees', `Lignées avant ${palier}`, [['repliees', 'Repliées'], ['depliees', 'Dépliées']], O.jusque === 0 ? 'depliees' : 'repliees') : ''}`;
    }
    const mode = !eventail ? 'branches' : doublonsActifs() ? 'doublons' : Ancetres.V.couleurs === 'epoques' && etat.vue === 'ancetres' ? 'epoques' : 'branches';
    const modes = !eventail ? [] : [['branches', 'Par branche'], ...(agit('epoques') ? [['epoques', 'Par époque']] : []), ...(agit('doublons') && porteeEventail() !== 'd' ? [['doublons', 'Doublons']] : [])];
    let h = `${tete('Comment c’est dessiné ?')}${!etat.moi ? '' : `${rubrique('Couleurs', mode === 'branches' ? motCouleurs() : '')}${modes.length > 1 ? segments('couleurs', 'Couleurs', modes, mode) : ''}${mode === 'branches' ? `<div class="groupe coupes" role="group" aria-label="Couleurs et branches par génération">${bandeCoupes()}</div>` : ''}`}`;
    if (agit('points')) h += rubrique('Points') + segments('points', 'Points', POINTS, monde.opt.points);
    h += `<div class="p-coches">${interrupteurs(CARTE)}${interrupteurs(INTERRUPTEURS)}</div>`;
    if (arbre) return `${h}${rubrique('Sur les fiches')}${segments('noms', 'Sur les fiches', FICHES, monde.opt.noms)}${suite('plus', 'Plus de réglages')}`;
    if (agit('cases')) h += rubrique('Largeur des cases') + segments('largeur', 'Largeur des cases', LARGEURS, Ancetres.V.largeur);
    return h + interrupteurs(PLUS);
  }

  const PANNEAUX = { 'p-qui': panneauQui, 'p-apparence': panneauApparence }, peints = {};
  const repere = (e) => (e.dataset.f ? `[data-f="${e.dataset.f}"]` : e.dataset.niveau ? `[data-niveau="${e.dataset.niveau}"]` : '');
  function peindre() { // les deux boutons, et le panneau ouvert
    if ($('#commun').hidden || !monde.d) return;
    const l = etiquettes(), q = l.filter((x) => x.g === 'qui'), app = l.length - q.length;
    let dit = q.length === 1 ? minuscule(texteNu(q[0].t)) : q.length ? `${q.length} filtres` : !surAncetres() ? 'toute la famille' : porteeEventail() === 'd' ? 'tous les descendants' : 'tous les ancêtres';
    if (petit() && q.length === 1 && dit.length > 18) dit = '1 filtre';
    $('#b-qui span span').textContent = ` : ${dit}`;
    const n = $('#b-apparence em'); n.hidden = !app; n.textContent = app || ''; $('#b-apparence').setAttribute('aria-label', app ? `Apparence, ${pluriel(app, 'réglage')} changé${app > 1 ? 's' : ''}` : 'Apparence');
    for (const [id, faire] of Object.entries(PANNEAUX)) {
      const z = $(`#${id}`); if (z.hidden) { delete peints[id]; continue; }
      const texte = faire(); if (texte === peints[id]) continue;
      const actif = z.contains(document.activeElement) && repere(document.activeElement), haut = z.scrollTop;
      z.innerHTML = peints[id] = texte; z.classList.toggle('large', sous[id] === 'rep'); z.scrollTop = haut;
      if (actif) ($(actif, z) || z).focus({ preventScroll: true });
    }
  }
  function suivre() { $('#commun').hidden = !pret || !BANNIERE.includes(etat.vue) || (!etat.moi && (etat.vue === 'stats' || etat.vue === 'ancetres')); peindre(); }
  function ouvrir(id, page = '') { // depuis une étiquette, une légende ou un menu
    if ($('#commun').hidden) return; if ($(`#${id}`).hidden) basculer(id); sous[id] = page; peindre(); $(`#${id}`).focus({ preventScroll: true });
  }

  const ACTIONS = {
    fermer: (v, e, id) => { fermerVolets(); $(VOLETS[id]).focus({ preventScroll: true }); },
    retour: (v, e, id) => { sous[id] = ''; }, rep: () => { sous['p-qui'] = 'rep'; }, plus: () => { sous['p-apparence'] = 'plus'; },
    sens, cousins, annee: (v) => annee(Boolean(v)), connus: (v, e) => LaCarte.connus(e.checked),
    gens: (v) => Ancetres.generations(lireGens(v)), bas: (v) => Ancetres.generationsBas(lireGens(v)),
    mode: (v) => { if (v !== modeRep()) reperage(...choisis(), v); },
    filtre: (v) => { const mode = modeRep(), [cles, texte] = choisis(); cles.delete(v) || cles.add(v); reperage(cles, texte, mode); },
    texte: () => reperage(choisis()[0], '', modeRep()),
    voir: () => { fermerVolets(); voirReperes(); },
    couleurs, sw: (v, e) => changer(v, e.checked), noms: (v) => changer('noms', v), points: (v) => changer('points', v),
    largeur: (v) => Ancetres.choisirLargeur(v), ecart: (v) => regler('ecart', v), lignees: (v) => regler('jusque', v === 'depliees' ? 0 : undefined),
  };
  function agir(e, id) {
    const z = e.target.closest('[data-a]'); if (!z || (z.type === 'checkbox') !== (e.type === 'change')) return;
    const page = sous[id]; ACTIONS[z.dataset.a](z.dataset.v, z, id); if ($(`#${id}`).hidden) return;
    suivre(); peindreVues(); if (sous[id] !== page) $(`#${id}`).focus({ preventScroll: true }); // une autre page du panneau : le clavier la suit
  }
  for (const id of Object.keys(PANNEAUX)) for (const type of ['click', 'change']) $(`#${id}`).addEventListener(type, (e) => agir(e, id));
  $('#b-qui').onclick = () => { sous['p-qui'] = ''; basculer('p-qui'); }; $('#b-apparence').onclick = () => { sous['p-apparence'] = ''; basculer('p-apparence'); };
  document.addEventListener('click', (e) => { // les légendes et le sous-titre mènent au réglage
    const b = e.target.closest?.('[data-changer],[data-branches],[data-deplier-lignees]'); if (!b) return;
    if ('changer' in b.dataset) ouvrir('p-apparence'); else if ('branches' in b.dataset) couleurs('branches'); else { regler('jusque', 0); suivre(); peindreVues(); }
  });
  document.addEventListener('genealogie:pret', suivre);
  return { suivre, peindre, ouvrir, etiquettes, raz, toutRemettre, changer };
})();
