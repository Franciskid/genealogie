// « Imprimer… » : un livre ou une grande affiche d'une ascendance, d'une descendance ou des deux, dans le goût des généalogies
// imprimées par de bonnes maisons. Tout se compose ici, dans la page, puis passe par l'impression du navigateur (« Enregistrer en PDF »).
// Trois parties : les numéros et la mise en pages (sans page), le livre et l'affiche, puis le panneau et l'aperçu.
const Livre = (() => {
  /* ---------- Qui, et sous quel numéro ---------- */

  const ecrit = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const typo = (s) => ecrit(s).replace(/ (?=[;:?!»])/g, ' ').replace(/« /g, '« ').replace(/'/g, '’');
  const enfantsDeux = (id) => [...new Set((P.get(id)?.unions || []).flatMap((u) => u.enfants))].filter((x) => P.has(x));
  const conjointsDeux = (id) => (P.get(id)?.unions || []).map((u) => ({ u, id: u.pere === id ? u.mere : u.pere }));

  // Vivant : dit comme tel, ou né il y a moins de cent cinq ans sans décès connu. Sans date, on regarde les proches ; dans le doute récent, on protège.
  function vivant(id, aujourdhui = new Date().getFullYear()) {
    const p = P.get(id); if (!p || p.decede || p.vivant === false) return false; if (p.vivant === true) return true;
    if (p.ne != null) return aujourdhui - p.ne < 105;
    const proches = [...p.parents.map((x) => P.get(x)?.ne != null && P.get(x).ne + 30), ...enfantsDeux(id).map((x) => P.get(x).ne != null && P.get(x).ne - 30), ...conjointsDeux(id).map((c) => P.get(c.id)?.ne)].filter((x) => x);
    return proches.length > 0 && aujourdhui - Math.max(...proches) < 105;
  }

  // Sosa : la personne est 1, le père de n est 2n, sa mère 2n + 1. Un ancêtre qui revient garde son plus petit numéro ; les autres y renvoient.
  // « entier » : un dessin montre chaque place, jusqu'aux parents d'un ancêtre qui revient ; un livre renvoie à la première.
  function ascendance(centre, generations, entier = false) {
    const sosa = new Map([[1, centre]]), premier = new Map([[centre, 1]]), renvoi = new Map();
    for (let n = 1; n < 2 ** (generations - 1); n++) {
      const id = sosa.get(n); if (id == null || (!entier && renvoi.has(n))) continue; const f = P.get(id).famille; if (!f) continue;
      [f.pere, f.mere].forEach((q, i) => { if (!q || !P.has(q)) return; const m = 2 * n + i; sosa.set(m, q); if (premier.has(q)) renvoi.set(m, premier.get(q)); else premier.set(q, m); });
    }
    return { sosa, premier, renvoi };
  }
  const generationDe = (n) => Math.floor(Math.log2(n)) + 1;

  // D'Aboville : la souche est 1, ses enfants 1.1, 1.2…, dans l'ordre des naissances. Qui descend deux fois de la souche n'est numéroté qu'une fois.
  function descendance(centre, generations, garder = () => true) {
    const liste = [], num = new Map();
    const voir = (id, n, g) => {
      num.set(id, n); const x = { num: n, id, g, conjoints: conjointsDeux(id), enfants: [] }; liste.push(x); if (g >= generations) return;
      const siens = enfantsDeux(id).filter(garder).map((e, i) => [e, i]).sort((a, b) => (P.get(a[0]).ne ?? 1e9) - (P.get(b[0]).ne ?? 1e9) || a[1] - b[1]).map((q) => q[0]);
      let rang = 0;
      for (const e of siens) { rang++; if (num.has(e)) x.enfants.push({ id: e, num: num.get(e), deja: true }); else { const ne = `${n}.${rang}`; x.enfants.push({ id: e, num: ne }); voir(e, ne, g + 1); } }
    };
    voir(centre, '1', 1);
    return { liste, num };
  }

  /* ---------- Les dates, les lieux, les noms ---------- */

  const feminin = (p) => p.sexe === 'F';
  const aLieu = (l) => (l ? ` ${/^Le /.test(l) ? `au ${l.slice(3)}` : /^Les /.test(l) ? `aux ${l.slice(4)}` : `à ${l}`}` : '');
  function quand(info) {
    if (!info?.long) return '';
    return info.precision === 'jour' ? ` le ${info.long}` : info.precision === 'mois' || info.precision === 'an' ? ` en ${info.long}` : info.precision === 'dispute' ? ` en ${info.long}` : ` ${info.long}`;
  }
  const fait = (mot, info, lieu) => (info?.long || lieu ? `${mot}${quand(info)}${aLieu(lieu)}` : '');
  const etatCivil = (p) => [fait(feminin(p) ? 'Née' : 'Né', p.neInfo, p.lieu), fait(feminin(p) ? 'morte' : 'mort', p.mortInfo, p.lieuMort)].filter(Boolean).join(', ').replace(/^m/, 'M');
  const annee = (info, an) => info?.court || (an != null ? String(an) : '');
  const annees = (p) => { const a = annee(p.neInfo, p.ne), b = annee(p.mortInfo, p.mort); return a && b ? `${a}–${b}` : a ? `${feminin(p) ? 'née' : 'né'} ${/^\d/.test(a) ? 'en ' : ''}${a}` : b ? `† ${b}` : ''; };
  const sansPart = (nom) => String(nom || '').replace(/^(de la |de |du |des |d['’]\s*)/i, '');
  const enIndex = (nom) => { const r = sansPart(nom), part = String(nom).slice(0, nom.length - r.length).trim(); return part ? `${r} (${part})` : r; };

  // Ce qu'on a le droit d'écrire d'une personne : « vivants » vaut « prenom » (le prénom seul), « omettre » ou « montrer ».
  function fiche(id, o) {
    const p = P.get(id), cache = o.vivants !== 'montrer' && vivant(id, o.annee);
    const prenom = p.prenom || (p.nom ? '' : '?');
    if (cache) return { id, p, cache, prenom: prenom || 'Personne vivante', nom: '', entier: prenom || 'Personne vivante', annees: '', etat: '' };
    return { id, p, cache, prenom, nom: p.nom, entier: [prenom, p.nom].filter(Boolean).join(' ') || '?', annees: annees(p), etat: etatCivil(p) };
  }
  const omis = (id, o) => o.vivants === 'omettre' && vivant(id, o.annee);
  // Prénom en romain, nom en petites capitales, comme dans les armoriaux.
  const nomHtml = (f) => [f.prenom ? `<span class="pre">${typo(f.prenom)}</span>` : '', f.nom ? `<span class="lv-nom">${typo(f.nom)}</span>` : ''].filter(Boolean).join(' ');

  /* ---------- La mise en pages ---------- */

  // Des morceaux de hauteur connue, rangés en pages de hauteur H. « garde » : ne se sépare pas du suivant (un titre) ;
  // « groupe » : une notice, qu'on ne coupe que si elle ne tient pas entière ; « saut » : commence une page, ou une page de droite.
  function paginer(morceaux, H) {
    const pages = [], pageDe = [];
    let libre = 0;
    const neuve = () => { pages.push([]); libre = H; };
    const lot = (i) => { let j = i, h = morceaux[i].h; while (morceaux[j].garde && j + 1 < morceaux.length && !morceaux[j + 1].saut) h += morceaux[++j].h; return { j, h }; };
    const groupe = (i) => { let h = 0, j = i; for (; j < morceaux.length && morceaux[j].groupe === morceaux[i].groupe && (j === i || !morceaux[j].saut); j++) h += morceaux[j].h; return h; };
    for (let i = 0; i < morceaux.length;) {
      const m = morceaux[i], { j, h } = lot(i);
      if (m.saut || !pages.length) { if (!pages.length) neuve(); else if (pages.at(-1).length) neuve(); if (m.saut === 'droite' && pages.length % 2 === 0) neuve(); }
      const debut = m.groupe != null && (i === 0 || morceaux[i - 1].groupe !== m.groupe);
      if (debut && pages.at(-1).length) { const tout = groupe(i); if (tout > libre && tout <= H && libre < H * 0.45) neuve(); }
      if (h > libre && pages.at(-1).length) neuve();
      for (let k = i; k <= j; k++) { if (morceaux[k].h > libre && pages.at(-1).length) neuve(); pages.at(-1).push(k); pageDe[k] = pages.length; libre -= morceaux[k].h; }
      i = j + 1;
    }
    return { pages, pageDe };
  }

  // L'index des noms : « Montfort (de), Henri », avec toutes les pages où l'on en parle.
  function indexNoms(mentions, pageDe) {
    const gens = new Map();
    for (const { f, morceau } of mentions) { if (f.cache || pageDe[morceau] == null) continue; const g = gens.get(f.id) || gens.set(f.id, { nom: f.nom || '?', prenom: f.prenom, annees: f.annees, pages: new Set() }).get(f.id); g.pages.add(pageDe[morceau]); }
    const tri = new Intl.Collator('fr', { sensitivity: 'base' });
    return [...gens.values()].sort((a, b) => tri.compare(sansPart(a.nom), sansPart(b.nom)) || tri.compare(a.prenom, b.prenom)).map((g) => ({ ...g, entree: enIndex(g.nom), pages: [...g.pages].sort((a, b) => a - b) }));
  }
  function indexLieux(mentions, pageDe) {
    const lieux = new Map();
    for (const { lieu, morceau } of mentions) { if (!lieu || pageDe[morceau] == null) continue; (lieux.get(lieu) || lieux.set(lieu, new Set()).get(lieu)).add(pageDe[morceau]); }
    const tri = new Intl.Collator('fr', { sensitivity: 'base' });
    return [...lieux].sort((a, b) => tri.compare(sansPart(a[0]), sansPart(b[0]))).map(([lieu, pages]) => ({ lieu, pages: [...pages].sort((a, b) => a - b) }));
  }
  const suite = (pages) => { const r = []; for (const p of pages) { const d = r.at(-1); if (d && p === d[1] + 1) d[1] = p; else r.push([p, p]); } return r.map(([a, b]) => (a === b ? `${a}` : b === a + 1 ? `${a}, ${b}` : `${a}–${b}`)).join(', '); };

  /* ---------- Ce qu'on sait en plus : portraits, armes, récits, sources ---------- */

  const portraitDe = (p) => p.photoGrande || p.photo || '';
  const armesNom = (nom) => (typeof armesDe === 'function' && nom ? armesDe(nom)[0] : null);
  const ecuHtml = (nom, classe) => { const a = armesNom(nom); return a ? `<img class="${classe}" src="${imageArmes(a.fichier)}" alt="Armes ${ecrit(de(nom))}">` : ''; };
  const creditArmes = (a) => ({ quoi: `Armes ${de(a.nom)}`, credit: a.source || '' });
  function creditPortrait(p) {
    const nom = [p.prenom, p.nom].filter(Boolean).join(' '), v = typeof VIP !== 'undefined' && !p.photoAjoutee && VIP.get(p.id)?.portrait;
    if (v) return { quoi: `Portrait ${de(nom)}`, credit: [v.auteur, v.licence, v.page?.replace(/^https?:\/\//, '')].filter(Boolean).join(', ') };
    const x = typeof chargerArmes !== 'undefined' && chargerArmes.lu?.portraits?.find((q) => q.id === p.id), m = p.photos?.[0];
    return { quoi: `Portrait ${de(nom)}`, credit: m ? [m.auteur, m.source || m.credit, m.licence].filter(Boolean).join(', ') || 'Archives de la famille' : x?.source || 'Archives de la famille' };
  }
  // Les adresses complètes restent dans l'application : sur le papier, le titre de la pièce, ou le site quand il n'y a rien de plus.
  const sourceDe = (s, discret) => {
    const url = /^https?:\/\//i.test(s?.url || '') ? s.url : '', connue = url && typeof parFiche !== 'undefined' ? [...parFiche.values()].find((e) => e.url === url)?.titre : '';
    const site = url.replace(/^https?:\/\/(www\.)?/, '').split(/[/?#]/)[0], titre = String(s?.titre || connue || '').replace(/\s*[·:,(–-]\s*cité[es]* pour .*$/i, '').trim();
    // Sans adresse ni titre, la note peut nommer des vivants : en mode discret on ne la recopie pas.
    const texte = url ? (titre && titre !== site ? `${titre}, ${site}` : site) : titre || (s?.dit && discret ? 'Papiers et témoignages de la famille' : s?.dit);
    return texte ? { cle: texte, texte } : null;
  };
  // Les récits d'une personne : pourquoi ce nom, ce qu'on a retenu d'elle, ses honneurs, les récits de famille où elle paraît.
  function recitsSur(f, o, dits) {
    const r = [], p = f.p; if (!o.recits || f.cache) return r;
    const raison = typeof RAISONS !== 'undefined' && RAISONS.get(f.id); if (raison) r.push({ titre: raison.titre, texte: raison.texte });
    const v = typeof VIP !== 'undefined' && VIP.get(f.id); if (v?.accroche) r.push({ texte: `${v.accroche}.`.replace(/\.\.$/, '.'), faits: v.faits }); else if (p.celebre) r.push({ texte: `${p.celebre}.`.replace(/\.\.$/, '.') });
    if (p.biographie) r.push({ texte: p.biographie });
    if (typeof honneursDe === 'function') { const h = honneursDe(f.id); if (h.length) r.push({ texte: `${h.map((x) => `${x.quoi}${x.annee ? ` (${x.annee})` : ''}`).join(' ; ')}.` }); }
    if (typeof recitsDe === 'function') for (const x of recitsDe(f.id)) if (!dits.has(x.id)) { dits.add(x.id); r.push({ titre: x.titre, texte: x.texte }); }
    return r;
  }

  /* ---------- Le livre ---------- */

  const ORDINAUX = ['', 'Première', 'Deuxième', 'Troisième', 'Quatrième', 'Cinquième', 'Sixième', 'Septième', 'Huitième', 'Neuvième', 'Dixième', 'Onzième', 'Douzième', 'Treizième', 'Quatorzième', 'Quinzième', 'Seizième', 'Dix-septième', 'Dix-huitième', 'Dix-neuvième', 'Vingtième'];
  const ordinal = (g) => `${ORDINAUX[g] || `${g}e`} génération`;
  const parente = (g) => ['', '', 'Les parents', 'Les grands-parents', 'Les arrière-grands-parents', 'Les trisaïeuls', 'Les quadrisaïeuls'][g] || '';
  const FLEURON = '<svg class="fleuron" viewBox="0 0 120 10" aria-hidden="true"><path d="M2 5h46M72 5h46" stroke="currentColor" stroke-width=".5" fill="none"/><path d="M60 .8 64.2 5 60 9.200 55.800 5Z" fill="currentColor"/><circle cx="51.500" cy="5" r="1.100" fill="currentColor"/><circle cx="68.500" cy="5" r="1.100" fill="currentColor"/></svg>';
  const liste = (noms) => noms.length < 2 ? noms.join('') : `${noms.slice(0, -1).join(', ')} et ${noms.at(-1)}`;
  const nombreDe = (n, mot) => `${n.toLocaleString('fr-FR')} ${mot}${n > 1 ? 's' : ''}`;
  const jourFr = (d) => `${d.getDate() === 1 ? '1er' : d.getDate()} ${['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'][d.getMonth()]} ${d.getFullYear()}`;

  function titreDe(o) {
    const f = fiche(o.centre, o), qui = f.entier, quoi = o.portee === 'a' ? 'Ascendance' : o.portee === 'd' ? 'Descendance' : 'Ascendance et descendance';
    const nom = P.get(o.centre).nom || f.entier;
    return { famille: nom, sousTitre: `${quoi} ${de(qui)}`, qui };
  }

  // Le livre en morceaux à paginer. Chaque renvoi de page s'écrit « 000 » et reçoit son numéro une fois les pages faites.
  function composerLivre(o) {
    const M = [], mentions = [], lieux = [], cibles = new Map(), sources = new Map(), credits = new Map(), dits = new Set(), t = titreDe(o);
    let groupe = 0;
    const poser = (html, plus = {}) => { M.push({ html, groupe: plus.groupe ?? groupe, ...plus }); return M.length - 1; };
    const renvoi = (cle, avant = 'p. ') => `<span class="renvoi">${avant}<b data-ref="${ecrit(cle)}">000</b></span>`;
    const nommer = (f, i) => { mentions.push({ f, morceau: i }); if (!f.cache) for (const l of [f.p.lieu, f.p.lieuMort]) lieux.push({ lieu: l, morceau: i }); };
    const citer = (f) => {
      if (!o.sources || f.cache) return '';
      const n = [...new Set((f.p.sources || []).map((s) => sourceDe(s, o.vivants !== 'montrer')).filter(Boolean).map((s) => (sources.get(s.cle) || sources.set(s.cle, { n: sources.size + 1, texte: s.texte }).get(s.cle)).n))];
      return n.length ? `<sup class="notes">${suite(n.sort((a, b) => a - b))}</sup>` : '';
    };
    const image = (f) => { if (!o.portraits || f.cache || !portraitDe(f.p)) return ''; const c = creditPortrait(f.p); credits.set(c.quoi, c.credit); return `<img class="portrait-l" src="${ecrit(portraitDe(f.p))}" alt="">`; };
    const armes = (nom) => { if (!o.armes) return ''; const a = armesNom(nom); if (!a) return ''; const c = creditArmes(a); credits.set(c.quoi, c.credit); return ecuHtml(nom, 'ecu-l'); };
    const titre = (surtitre, texte, plus = {}) => poser(`<div class="section">${surtitre ? `<p class="surtitre">${typo(surtitre)}</p>` : ''}<h2>${typo(texte)}</h2>${FLEURON}</div>`, { garde: true, tete: texte, ...plus, groupe: null });

    // Une personne dans sa notice : son numéro, son nom, son état civil, son métier.
    const personne = (f, numero, extra = '', ecu = '') => `<div class="personne">${numero ? `<span class="sosa">${numero}</span>` : ''}<div class="lv-corps">${image(f) || ecu}<h3>${nomHtml(f)}${citer(f)}</h3>${f.etat ? `<p>${typo(f.etat)}.</p>` : ''}${!f.cache && f.p.metier ? `<p class="metier">${typo(f.p.metier)}.</p>` : ''}${extra}</div></div>`;
    const mariage = (u) => {
      const q = [quand(u.dateInfo), aLieu(u.lieu)].join('');
      return u.pere && u.mere && ![u.pere, u.mere].some((x) => o.vivants !== 'montrer' && vivant(x, o.annee)) && q ? `<p class="mariage">Mariés${typo(q)}.</p>` : '';
    };
    const recits = (f) => { for (const r of recitsSur(f, o, dits)) poser(`<div class="lv-recit">${r.titre ? `<h4>${typo(r.titre)}</h4>` : f.cache ? '' : `<p class="de-qui">${nomHtml(f)}</p>`}<p>${typo(r.texte)}</p>${r.faits?.length ? `<dl>${r.faits.map(([a, x]) => `<dt>${ecrit(a)}</dt><dd>${typo(x)}</dd>`).join('')}</dl>` : ''}</div>`); };
    const enfants = (lignes) => { if (!lignes.length) return; poser(`<p class="enfants-t">${lignes.length > 1 ? 'Enfants' : 'Enfant'}</p>`, { garde: true }); lignes.forEach((l, i) => { const k = poser(`<div class="enfant"><span class="lv-rang">${l.rang}</span><p>${l.html}</p></div>`); for (const f of l.gens) nommer(f, k); if (i === 0 && lignes.length > 1) M[k].garde = true; }); };
    // Une ligne d'enfant : son nom, ses années, avec qui.
    const ligne = (id, union) => {
      const f = fiche(id, o), maries = union ? conjointsDeux(id).filter((c) => c.id && P.has(c.id) && !omis(c.id, o)).map((c) => fiche(c.id, o)) : [];
      return { f, gens: [f, ...maries], texte: `${nomHtml(f)}${f.annees ? `, <span class="ans">${typo(f.annees)}</span>` : ''}${maries.length ? `, ${feminin(f.p) ? 'mariée avec' : 'marié avec'} ${liste(maries.map(nomHtml))}` : ''}` };
    };

    /* Les liminaires : couverture, faux-titre, avant-propos. */
    const anneeImpr = o.date.getFullYear(), nomTitre = t.famille;
    const armesCouv = o.armes ? armes(nomTitre) : '';
    poser(`<div class="couverture"><div class="cadre">${armesCouv || '<div class="sans-armes"></div>'}<p class="lv-maison">Généalogie</p><h1>${typo(nomTitre)}</h1>${FLEURON}<p class="sous">${typo(t.sousTitre)}</p><p class="lv-date">${anneeImpr}</p></div></div>`, { saut: 'page', nue: true });
    poser(`<div class="faux-titre"><h1>${typo(nomTitre)}</h1></div>`, { saut: 'droite', nue: true });

    let A = null, D = null;
    if (o.portee !== 'd') A = ascendance(o.centre, o.generations);
    if (o.portee !== 'a') D = descendance(o.centre, o.generations, (x) => !omis(x, o));
    const sosas = A ? [...A.sosa.keys()].filter((n) => !omis(A.sosa.get(n), o)).sort((a, b) => a - b) : [];
    const tousIds = new Set([...sosas.map((n) => A.sosa.get(n)), ...(D ? D.liste.flatMap((x) => [x.id, ...x.enfants.map((e) => e.id)]) : [])]);
    const gens = Math.max(A ? generationDe(Math.max(...sosas)) : 0, D ? Math.max(...D.liste.map((x) => x.g)) : 0);

    // L'avant-propos vient de l'histoire du nom, quand on la connaît.
    const h = typeof ficheDe === 'function' ? ficheDe(nomTitre) : null, ans = [...tousIds].map((x) => (o.vivants === 'montrer' || !vivant(x, o.annee) ? P.get(x).ne : null)).filter((x) => x != null);
    titre('', 'Avant-propos', { saut: 'droite', groupe: null });
    if (o.recits && h) {
      if (h.accroche) poser(`<p class="lv-chapeau">${typo(h.accroche)}</p>`);
      for (const [mot, texte] of [['', h.origine], ['Le sens du nom.', h.sens], ['', h.histoire]]) if (texte) poser(`<p class="prose">${mot ? `<em>${mot}</em> ` : ''}${typo(texte)}</p>`);
      if (h.armes || h.devise) poser(`<p class="prose">${h.armes ? `<em>Armes.</em> ${typo(h.armes)} ` : ''}${h.devise ? `<em>Devise.</em> ${typo(h.devise)}` : ''}</p>`);
    }
    poser(`<p class="prose">Ce livre rassemble ${nombreDe(tousIds.size, 'personne')} sur ${nombreDe(gens, 'génération')}${ans.length ? `, depuis ${Math.min(...ans)}` : ''}. ${A ? 'Les ascendants portent leur numéro de Sosa : la personne dont on part est le 1, le père du numéro <i>n</i> est le 2<i>n</i>, sa mère le 2<i>n</i> + 1.' : ''} ${D ? 'Les descendants sont numérotés selon d’Aboville : le deuxième enfant du premier enfant de la souche est le 1.1.2.' : ''}${o.vivants === 'prenom' ? ' Des personnes vivantes, seul le prénom est donné.' : o.vivants === 'omettre' ? ' Les personnes vivantes ne figurent pas dans ce livre.' : ''}</p>`);

    /* Les tableaux d'ascendance : quatre générations par page, chacun renvoie à ses suites. */
    if (A && sosas.length > 1) {
      const racines = [1], presents = new Set(sosas);
      for (let i = 0; i < racines.length; i++) for (let j = 0; j < 8; j++) { const n = racines[i] * 8 + j; if (presents.has(n) && !A.renvoi.has(n) && [4 * n, 4 * n + 1, 4 * n + 2, 4 * n + 3].some((m) => presents.has(m))) racines.push(n); }
      racines.forEach((r, rang) => {
        const boites = [], traits = [], niveaux = 4, COLONNES = [[0, 18], [20, 22], [44, 24], [70, 30]]; // les noms les plus nombreux ont la colonne la plus large
        for (let k = 0; k < niveaux; k++) for (let j = 0; j < 2 ** k; j++) {
          const n = r * 2 ** k + j; if (!presents.has(n)) continue;
          const f = fiche(A.sosa.get(n), o), haut = ((j + 0.5) / 2 ** k) * 100, gauche = COLONNES[k][0];
          const suiteT = k === niveaux - 1 && racines.includes(n), ailleurs = A.renvoi.get(n), parents = k === niveaux - 1 && !suiteT && !ailleurs && [2 * n, 2 * n + 1].find((m) => presents.has(m));
          boites.push(`<div class="case g${k}" style="left:${gauche}%;width:${COLONNES[k][1]}%;top:${haut}%"><i>${n}</i><p>${nomHtml(f)}</p>${f.annees ? `<small>${typo(f.annees)}</small>` : ''}<small>${ailleurs ? `voir le n° ${ailleurs}` : ''}${suiteT ? renvoi(`t:${n}`, 'suite p. ') : !ailleurs && k ? renvoi(`n:${n}`) : ''}${parents ? ` · ${renvoi(`n:${parents}`, 'parents p. ')}` : ''}</small></div>`);
          if (k && presents.has(n)) { const hp = ((Math.floor(j / 2) + 0.5) / 2 ** (k - 1)) * 100; traits.push(`M${gauche - 1.2} ${hp}V${haut}H${gauche}`, `M${gauche - 2.5} ${hp}H${gauche - 1.2}`); }
        }
        const f = fiche(A.sosa.get(r), o);
        const i = poser(`<div class="lv-tableau"><div class="tete-t"><p class="surtitre">Tableau ${rang + 1}</p><h2>${r === 1 ? `Les ascendants ${typo(de(f.entier))}` : `Les ascendants du n° ${r}, ${nomHtml(f)}`}</h2></div><div class="arbre-t"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${traits.join('')}"/></svg>${boites.join('')}</div></div>`, { saut: 'page', groupe: null, tete: 'Tableaux' });
        cibles.set(`t:${r}`, i);
      });
    }

    /* Les notices des ascendants, couple par couple. */
    if (A) {
      const faites = new Set(); let gen = 0;
      for (const n of sosas) {
        const couple = n === 1 ? [1] : [n - (n % 2), n - (n % 2) + 1].filter((m) => A.sosa.has(m) && !omis(A.sosa.get(m), o)), cle = couple[0];
        if (faites.has(cle)) continue; faites.add(cle);
        const g = generationDe(cle);
        if (g !== gen) { gen = g; titre(g === 1 ? '' : ordinal(g), g === 1 ? 'Au départ' : parente(g) || `Les aïeux`, g === 1 ? { saut: 'droite' } : {}); }
        if (couple.every((m) => A.renvoi.has(m))) { // un couple déjà décrit : une ligne suffit
          poser(`<p class="deja"><span class="sosa">${couple.join(' et ')}</span> Voir ${couple.length > 1 ? 'les n°s' : 'le n°'}\u00a0${couple.map((m) => A.renvoi.get(m)).join(' et ')}, ${renvoi(`n:${A.renvoi.get(couple[0])}`)}.</p>`, { groupe: ++groupe });
          for (const m of couple) cibles.set(`n:${m}`, cibles.get(`n:${A.renvoi.get(m)}`)); continue;
        }
        groupe++;
        const fs = couple.map((m) => ({ m, f: fiche(A.sosa.get(m), o) }));
        const u = P.get(A.sosa.get(n === 1 ? 1 : cle >> 1))?.famille, union = n === 1 ? null : u;
        const ecu = o.armes ? fs.filter(({ m, f }) => !f.cache && !A.renvoi.has(m)).map(({ f }) => armes(f.p.nom)).find(Boolean) || '' : '';
        const i = poser(`<div class="lv-couple">${fs.map(({ m, f }, k) => `${k && union ? mariage(union) : ''}${A.renvoi.has(m) ? `<div class="personne"><span class="sosa">${m}</span><div class="lv-corps"><h3>${nomHtml(f)}</h3><p>Voir le n° ${A.renvoi.get(m)}, ${renvoi(`n:${A.renvoi.get(m)}`)}.</p></div></div>` : personne(f, m, sosas.includes(m >> 1) ? `<p class="filiation">${m % 2 ? 'Mère' : 'Père'} du n° ${m >> 1}, ${renvoi(`n:${m >> 1}`)}.</p>` : '', k ? '' : ecu)}`).join('')}</div>`);
        for (const { m, f } of fs) { cibles.set(`n:${m}`, A.renvoi.has(m) ? cibles.get(`n:${A.renvoi.get(m)}`) ?? i : i); if (!A.renvoi.has(m)) nommer(f, i); }
        if (union) for (const x of [union.lieu]) if (x && !fs.some((q) => q.f.cache)) lieux.push({ lieu: x, morceau: i });
        // Les enfants du couple ; celui de la ligne directe porte son numéro.
        const fratrie = union ? union.enfants.filter((e) => P.has(e) && !omis(e, o)).sort((a, b) => (P.get(a).ne ?? 1e9) - (P.get(b).ne ?? 1e9)) : [];
        enfants(fratrie.map((e, k) => { const direct = A.premier.get(e), l = ligne(e, true); return { rang: ROMAINS(k + 1), gens: l.gens, html: `${l.texte}${direct && direct === cle >> 1 ? `<span class="direct">, n° ${direct}</span>` : ''}.` }; }));
        for (const { m, f } of fs) if (!A.renvoi.has(m)) recits(f);
      }
    }

    /* La descendance, dans l'ordre de d'Aboville. */
    if (D && D.liste[0].enfants.length) {
      const f0 = fiche(o.centre, o);
      titre(A ? 'Seconde partie' : '', `La descendance ${de(f0.entier)}`, { saut: 'droite' });
      const parNum = new Map(D.liste.map((x) => [x.num, x])), mariesDe = (x) => x.conjoints.filter((c) => c.id && P.has(c.id) && !omis(c.id, o));
      // Un vivant masqué dont les enfants n'ont pas encore de descendance tient sur la ligne de ses parents : une notice ne dirait que des prénoms.
      const bref = (x) => x.g > 2 && fiche(x.id, o).cache && x.enfants.every((e) => { const q = parNum.get(e.num); return !e.deja && !q?.enfants.length && fiche(e.id, o).cache; });
      // Qui a sa notice : la souche, et qui a un conjoint, des enfants ou quelque chose à raconter. Les autres ne sont nommés qu'auprès de leurs parents.
      const aNotice = (q) => Boolean(q) && !bref(q) && !(q.g > 1 && bref(parNum.get(q.num.replace(/\.\d+$/, '')))) && (q.g === 1 || mariesDe(q).length > 0 || q.enfants.length > 0 || (o.recits && !fiche(q.id, o).cache && Boolean(P.get(q.id).celebre || P.get(q.id).biographie)));
      for (const x of D.liste) {
        if (!aNotice(x)) continue;
        const f = fiche(x.id, o), maries = mariesDe(x), siens = x.enfants;
        if (x.g === 2) titre(ordinal(2), `Branche ${de(f.entier)}`);
        groupe++;
        const conj = maries.map((c) => { const q = fiche(c.id, o); return { q, html: `<div class="conjoint"><p class="mariage">${feminin(f.p) ? 'Mariée' : 'Marié'}${f.cache || q.cache ? '' : typo([quand(c.u.dateInfo), aLieu(c.u.lieu)].join(''))} avec</p>${personne(q, '')}</div>` }; });
        const i = poser(`<div class="lv-couple aboville">${personne(f, x.num)}${conj.map((c) => c.html).join('')}</div>`);
        cibles.set(`d:${x.num}`, i); nommer(f, i); for (const c of conj) nommer(c.q, i);
        enfants(siens.map((e, k) => {
          const q = parNum.get(e.num), court = q && !e.deja && bref(q), maries2 = court ? mariesDe(q) : [], l = ligne(e.id, court && maries2.length), petits = court ? q.enfants.map((y) => fiche(y.id, o)) : [];
          const apres = aNotice(q) ? `${e.deja ? ', déjà cité' : ''}, ${renvoi(`d:${e.num}`)}` : e.deja ? ', déjà cité' : petits.length ? ` ; ${petits.length > 1 ? 'enfants' : 'enfant'} : ${liste(petits.map(nomHtml))}` : '';
          return { rang: ROMAINS(k + 1), gens: l.gens, html: `<b class="abo">${e.num}</b> ${l.texte}${apres}.` };
        }));
        recits(f);
      }
    }

    return { M, mentions, lieux, cibles, sources, credits, titre: t };
  }
  const ROMAINS = (n) => { let r = ''; for (const [v, s] of [[10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]) while (n >= v) { r += s; n -= v; } return r; };

  // Les tables de la fin, connues une fois les pages faites : noms, lieux, sources, crédits, achevé d'imprimer.
  function composerFin(livre, pageDe, o) {
    const M = [], poser = (html, plus = {}) => M.push({ html, groupe: null, ...plus });
    const titre = (texte, plus) => poser(`<div class="section"><h2>${texte}</h2>${FLEURON}</div>`, { garde: true, tete: texte, ...plus });
    const noms = indexNoms(livre.mentions, pageDe), lieux = indexLieux(livre.lieux, pageDe);
    // En deux colonnes : des tranches d'une hauteur sûre, que la mise en pages peut répartir.
    const tranches = (entrees, classe, n) => { for (let i = 0; i < entrees.length; i += n) poser(`<div class="${classe}">${entrees.slice(i, i + n).join('')}</div>`, { colonnes: true }); };
    if (noms.length) { titre('Index des personnes', { saut: 'page' }); let lettre = ''; tranches(noms.map((g) => { const l = sansPart(g.nom).normalize('NFD')[0]?.toUpperCase() || '?', tete = l !== lettre ? `<p class="ix-l">${ecrit((lettre = l))}</p>` : ''; return `${tete}<p class="ix"><span class="lv-nom">${typo(g.entree)}</span>${g.prenom ? `, ${typo(g.prenom)}` : ''}${g.annees ? ` <small>${typo(g.annees)}</small>` : ''}<span class="folios">${suite(g.pages)}</span></p>`; }), 'index', 8); }
    if (lieux.length) { titre('Index des lieux', {}); tranches(lieux.map((l) => `<p class="ix">${typo(l.lieu)}<span class="folios">${suite(l.pages)}</span></p>`), 'index', 8); }
    if (livre.sources.size) { titre('Sources', { saut: 'page' }); for (const s of [...livre.sources.values()].sort((a, b) => a.n - b.n)) poser(`<p class="source"><span>${s.n}.</span>${typo(s.texte)}</p>`); }
    if (livre.credits.size) { titre('Crédits des images', {}); for (const [quoi, credit] of [...livre.credits].sort((a, b) => a[0].localeCompare(b[0], 'fr'))) poser(`<p class="source lv-sans"><em>${typo(quoi)}.</em> ${typo(credit)}</p>`); }
    poser(`<div class="acheve">${FLEURON}<p>Composé en Garamond et achevé d’imprimer<br>le ${jourFr(o.date)}.</p></div>`);
    return M;
  }

  /* ---------- L'affiche ---------- */

  const TAILLES = { A3: [297, 420], A2: [420, 594], A1: [594, 841], '60×90': [600, 900] }, MINI = 2.12; // 6 points, en millimètres
  const largeurTexte = (() => { let c; const vu = new Map(); return (texte, taille, gras = 400, italique = false) => {
    if (typeof document === 'undefined') return texte.length * taille * 0.45;
    const k = `${gras} ${italique} ${texte}`; let w = vu.get(k); if (w == null) { c ||= document.createElement('canvas').getContext('2d'); c.font = `${italique ? 'italic ' : ''}${gras} 100px "Garamond Livre", "EB Garamond", Garamond, "Hoefler Text", Georgia, serif`; vu.set(k, (w = c.measureText(texte).width / 100)); } return w * taille;
  }; })();
  // Le texte à la taille voulue s'il tient, sinon plus petit, jamais sous 6 points ; à défaut, prénom en initiale, puis coupé.
  function ajuster(texte, large, taille, gras = 400) {
    const w = largeurTexte(texte, taille, gras); if (w <= large) return { t: texte, s: taille };
    const s = (taille * large) / w; if (s >= MINI) return { t: texte, s };
    let t = texte.replace(/^(\p{L})[^\s]+ /u, '$1. '); while (t.length > 3 && largeurTexte(t, MINI, gras) > large) t = `${t.replace(/…$/, '').slice(0, -1).trimEnd()}…`;
    return { t, s: MINI };
  }
  const T = (x, y, texte, taille, plus = '') => `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" font-size="${taille.toFixed(2)}"${plus}>${ecrit(texte)}</text>`;
  const imageSvg = (src, x, y, w, h, plus = '') => `<image href="${ecrit(src)}" x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" preserveAspectRatio="xMidYMid slice"${plus}/>`;

  // Le cartouche : les armes, le nom, ce que l'affiche montre ; la légende et la date en bas.
  function cadreAffiche(o, L, H, marge, contenu, legende, coins = '') {
    const t = titreDe(o), e = Math.min(L, H) / 594, a = o.armes && armesNom(t.famille), nom = ajuster(t.famille.toUpperCase(), L - 4 * marge, 22 * e, 500);
    let y = marge + 8 * e; let tete = '';
    if (a) { tete += imageSvg(imageArmes(a.fichier), L / 2 - 17 * e, y, 34 * e, 42 * e, ' style="image-rendering:auto"').replace('xMidYMid slice', 'xMidYMid meet'); y += 50 * e; }
    y += nom.s; tete += T(L / 2, y, nom.t, nom.s, ' text-anchor="middle" class="lv-titre" letter-spacing=".12em"'); y += 12 * e;
    tete += T(L / 2, y, t.sousTitre, 8.500 * e, ' text-anchor="middle" font-style="italic"'); y += 7 * e;
    tete += `<g transform="translate(${L / 2 - 36 * e} ${y}) scale(${0.6 * e})" class="accent"><path d="M2 5h46M72 5h46" stroke="currentColor" stroke-width=".6" fill="none"/><path d="M60 .8 64.2 5 60 9.200 55.800 5Z" fill="currentColor"/></g>`;
    const pied = T(marge + 5 * e, H - marge - 5 * e, legende, Math.max(MINI, 4 * e), ' font-style="italic" class="lv-doux"') + T(L - marge - 5 * e, H - marge - 5 * e, `Imprimé le ${jourFr(o.date)}`, Math.max(MINI, 4 * e), ' text-anchor="end" font-style="italic" class="lv-doux"');
    const filets = `<rect class="filet" x="${marge}" y="${marge}" width="${L - 2 * marge}" height="${H - 2 * marge}" stroke-width="${0.9 * e}"/><rect class="filet" x="${marge + 2.200 * e}" y="${marge + 2.200 * e}" width="${L - 2 * marge - 4.400 * e}" height="${H - 2 * marge - 4.400 * e}" stroke-width="${0.25 * e}"/>`;
    return `<svg class="affiche" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${L} ${H}" width="${L}mm" height="${H}mm">${filets}${tete}${contenu}${pied}${coins}</svg>`;
  }
  const hautCartouche = (o, L, H) => (Math.min(L, H) / 594) * (8 + (o.armes && armesNom(titreDe(o).famille) ? 50 : 0) + 22 + 12 + 7 + 16);

  // L'éventail : la personne au centre, une couronne par génération, le père à gauche et la mère à droite.
  function eventail(o, L, H) {
    const marge = Math.min(L, H) * 0.035, e = Math.min(L, H) / 594, haut = marge + hautCartouche(o, L, H), pied = marge + 14 * e;
    const A = ascendance(o.centre, o.generations, true), gens = Math.max(...[...A.sosa.keys()].filter((n) => !omis(A.sosa.get(n), o)).map(generationDe));
    const ouvert = H > L ? 296 : 196, a0 = (-ouvert / 2) * (Math.PI / 180), da = ouvert * (Math.PI / 180), bas = Math.max(0, -Math.cos(a0));
    const R = Math.min(L / 2 - marge - 9 * e, (H - haut - pied) / (1 + Math.max(bas, 0.16))), cx = L / 2, cy = haut + R + Math.max(0, (H - haut - pied - R * (1 + Math.max(bas, 0.16))) / 2);
    const r0 = R * (gens > 6 ? 0.11 : 0.15), poids = Array.from({ length: gens - 1 }, (_, i) => (i < 3 ? 1 : i < 5 ? 1.45 : 1.75)), total = poids.reduce((s, x) => s + x, 0) || 1;
    const rayons = [r0]; for (const q of poids) rayons.push(rayons.at(-1) + ((R - r0) * q) / total);
    const point = (r, a) => `${(cx + r * Math.sin(a)).toFixed(2)} ${(cy - r * Math.cos(a)).toFixed(2)}`;
    const secteur = (ri, re, a, b) => `M${point(ri, a)}L${point(re, a)}A${re} ${re} 0 0 1 ${point(re, b)}L${point(ri, b)}A${ri} ${ri} 0 0 0 ${point(ri, a)}Z`;
    let s = '', defs = '', illisible = false; const vus = new Set();
    for (let g = 1; g < gens; g++) {
      const ri = rayons[g - 1], re = rayons[g], pas = da / 2 ** g;
      for (let j = 0; j < 2 ** g; j++) {
        const n = 2 ** g + j, id = A.sosa.get(n), a = a0 + j * pas, b = a + pas, mid = (a + b) / 2;
        s += `<path class="case ${j < 2 ** (g - 1) ? 'paternel' : 'maternel'}${id && !omis(id, o) ? '' : ' vide'}" d="${secteur(ri, re, a, b)}" stroke-width="${0.3 * e}"/>`;
        if (!id || omis(id, o)) continue; vus.add(id);
        const f = fiche(id, o), prenom = f.prenom.split(' ')[0], rm = (ri + re) / 2, arc = pas * rm, epais = re - ri, mots = [f.prenom, f.nom.toUpperCase(), f.annees].filter(Boolean);
        if (arc > epais * 1.15) { // large : le texte suit la courbe
          const lignes = [f.prenom, f.nom.toUpperCase(), f.annees].filter(Boolean), s0 = Math.min(6.500 * e, epais / (lignes.length + 1.6));
          if (s0 < MINI) illisible = true;
          const img = o.portraits && !f.cache && portraitDe(f.p) && g <= 2 ? Math.min(epais * 0.42, 30 * e) : 0;
          if (img) { const [x, y] = point(re - img * 0.62 - s0 * 0.3, mid).split(' ').map(Number); defs += `<clipPath id="c${n}"><circle cx="${x}" cy="${y}" r="${img / 2}"/></clipPath>`; s += `${imageSvg(portraitDe(f.p), x - img / 2, y - img / 2, img, img, ` clip-path="url(#c${n})"`)}<circle class="filet" cx="${x}" cy="${y}" r="${img / 2}" stroke-width="${0.3 * e}"/>`; }
          const centre = img ? ri + (epais - img) / 2 : rm, interligne = s0 * 1.14;
          lignes.forEach((texte, k) => { const r = centre + ((lignes.length - 1) / 2 - k) * interligne - s0 * 0.32, c = ajuster(texte, pas * r * 0.9, texte === f.annees ? s0 * 0.86 : s0, k === 1 ? 500 : 400), demi = Math.min(pas / 2, Math.PI * 0.95), chemin = `t${n}-${k}`;
            defs += `<path id="${chemin}" d="M${point(r, mid - demi)}A${r} ${r} 0 0 1 ${point(r, mid + demi)}"/>`;
            s += `<text font-size="${c.s.toFixed(2)}"${texte === f.annees ? ' class="lv-doux"' : ''}><textPath href="#${chemin}" startOffset="50%" text-anchor="middle">${ecrit(c.t)}</textPath></text>`; });
        } else { // étroit : le texte part du centre vers l'extérieur
          const large = pas * (ri + epais * 0.35), longueur = epais * 0.9;
          const lignes = large >= MINI * 3.6 && mots.length === 3 ? [prenom, mots[1], mots[2]] : large >= MINI * 2.35 ? [[prenom, f.nom.toUpperCase()].filter(Boolean).join(' '), f.annees].filter(Boolean) : [[prenom, f.nom.toUpperCase()].filter(Boolean).join(' ')];
          const s0 = Math.min(5.200 * e, large / (lignes.length * 1.16 + 0.25));
          if (s0 < MINI * 0.999) illisible = true;
          const deg = (mid * 180) / Math.PI, tourne = deg < 0 ? deg + 90 : deg - 90, [x, y] = point(rm, mid).split(' ').map(Number);
          s += `<g transform="translate(${x} ${y}) rotate(${tourne.toFixed(2)})">${lignes.map((texte, k) => { const c = ajuster(texte, longueur, Math.max(MINI, texte === f.annees ? s0 * 0.88 : s0)); return T(0, (k - (lignes.length - 1) / 2) * s0 * 1.12 + s0 * 0.32, c.t, c.s, ` text-anchor="middle"${texte === f.annees ? ' class="lv-doux"' : ''}`); }).join('')}</g>`;
        }
      }
    }
    const f = fiche(o.centre, o), img = o.portraits && !f.cache && portraitDe(f.p);
    s += `<circle class="case" cx="${cx}" cy="${cy}" r="${r0}" stroke-width="${0.6 * e}"/>`;
    if (img) { defs += `<clipPath id="c1"><circle cx="${cx}" cy="${cy - r0 * 0.3}" r="${r0 * 0.42}"/></clipPath>`; s += imageSvg(img, cx - r0 * 0.42, cy - r0 * 0.72, r0 * 0.84, r0 * 0.84, ' clip-path="url(#c1)"'); }
    [f.prenom, f.nom.toUpperCase(), f.annees].filter(Boolean).forEach((texte, k) => { const c = ajuster(texte, r0 * 1.7, Math.min(9 * e, r0 / 4.500), k === 1 ? 500 : 400); s += T(cx, cy + (img ? r0 * 0.38 : -r0 * 0.12) + k * c.s * 1.15, c.t, c.s, ` text-anchor="middle"${texte === f.annees ? ' class="lv-doux"' : ''}`); });
    const svg = cadreAffiche(o, L, H, marge, `<defs>${defs}</defs>${s}`, 'Ascendance en éventail : le père à gauche, la mère à droite, une couronne par génération.');
    return { svg, illisible, personnes: vus.size + 1 };
  }

  // L'arbre couché : une colonne par génération. Les descendants vont vers la droite, les ascendants vers la gauche s'il y a les deux.
  function noeuds(o) {
    const asc = (n, A) => { const id = A.sosa.get(n); if (id == null || omis(id, o)) return null; const f = fiche(id, o), x = { f, lignes: [{ t: f.entier, gras: true, f }, ...(f.annees ? [{ t: f.annees, doux: true }] : [])], enfants: [] }; if (generationDe(n) < o.generations && !A.renvoi.has(n)) x.enfants = [asc(2 * n, A), asc(2 * n + 1, A)].filter(Boolean); if (A.renvoi.has(n)) x.lignes.push({ t: `voir plus haut (n° ${A.renvoi.get(n)})`, doux: true }); return x; };
    const desc = (D) => { const par = new Map(D.liste.map((x) => [x.num, x])); const voir = (x) => { const f = fiche(x.id, o), maries = x.conjoints.filter((c) => c.id && P.has(c.id) && !omis(c.id, o)).map((c) => fiche(c.id, o)); return { f, lignes: [{ t: f.entier, gras: true, f }, ...(f.annees ? [{ t: f.annees, doux: true }] : []), ...maries.map((m) => ({ t: `& ${m.entier}${m.annees ? ` (${m.annees})` : ''}`, f: m }))], enfants: x.enfants.filter((e) => !e.deja).map((e) => voir(par.get(e.num))) }; }; return voir(D.liste[0]); };
    const a = o.portee === 'd' ? null : asc(1, ascendance(o.centre, o.generations)), d = o.portee === 'a' ? null : desc(descendance(o.centre, o.generations, (x) => !omis(x, o)));
    if (a && d) a.lignes = d.lignes; // la personne du milieu s'écrit une fois, avec ses conjoints
    return { a, d };
  }
  // Chaque feuille a sa place, chaque parent se tient au milieu des siens.
  function etager(racine, interligne, ecartV) {
    const tous = []; let y = 0, prof = 0;
    const voir = (x, g) => { x.g = g; x.h = x.lignes.length * interligne; prof = Math.max(prof, g); tous.push(x); if (!x.enfants.length) { x.y = y + x.h / 2; y += x.h + ecartV; return; } const depart = y; for (const e of x.enfants) voir(e, g + 1); x.y = (x.enfants[0].y + x.enfants.at(-1).y) / 2; if (x.y - x.h / 2 < depart) { const d = depart - x.y + x.h / 2; const glisser = (q) => { q.y += d; q.enfants.forEach(glisser); }; glisser(x); y += d; } y = Math.max(y, x.y + x.h / 2 + ecartV); };
    voir(racine, 0);
    return { tous, hauteur: y - ecartV, prof };
  }
  function couche(o, L, H) {
    const marge = Math.min(L, H) * 0.035, e = Math.min(L, H) / 594, haut = marge + hautCartouche(o, L, H), pied = marge + 14 * e, W = L - 2 * marge - 10 * e, V = H - haut - pied;
    const N = noeuds(o), base = 3, interligne = base * 1.22, cotes = [N.a && etager(N.a, interligne, base * 0.9), N.d && etager(N.d, interligne, base * 0.9)];
    const colonne = (c) => Math.max(...c.tous.map((x) => Math.max(...x.lignes.map((l) => largeurTexte(l.t, base, l.gras ? 500 : 400))))) + 9;
    const largeurs = cotes.map((c) => (c ? colonne(c) : 0)), deux = cotes[0] && cotes[1] && cotes[0].prof && cotes[1].prof;
    const colonnes = [cotes[0]?.prof || 0, cotes[1]?.prof || 0];
    const natW = colonnes[0] * largeurs[0] + colonnes[1] * largeurs[1] + Math.max(...largeurs), natH = Math.max(...cotes.map((c) => c?.hauteur || 0));
    const k = Math.min(W / natW, V / natH, Math.max(3.4, 6.8 * e) / base), taille = base * k, aere = Math.max(1, Math.min(2.4, (V * 0.86) / (natH * k))), kv = k * aere; // la hauteur qui reste sépare les lignes, sans grossir les noms
    const etire = Math.min(1.5, W / (natW * k)); // une affiche large donne de l'air entre les générations
    const x0 = (L - natW * k * etire) / 2 + colonnes[0] * largeurs[0] * k * etire, yMil = haut + V / 2;
    let s = '', n = 0;
    cotes.forEach((c, cote) => {
      if (!c) return; if (cote === 1 && cotes[0] && !c.prof && c.tous[0].lignes.length < 2) return;
      const sens = cote === 0 && deux ? -1 : cote === 0 && !deux && cotes[1] ? -1 : 1, col = largeurs[cote] * k * etire, racineY = c.tous[0].y, dy = deux ? yMil - racineY * kv : haut + (V - c.hauteur * kv) / 2;
      const depart = sens === -1 ? x0 : cotes[0] ? x0 : (L - natW * k * etire) / 2, large = Math.max(...largeurs) * k * etire;
      const xDe = (x) => (x.g === 0 ? depart : sens === 1 ? depart + large + (x.g - 1) * col : depart - x.g * col), lDe = (x) => (x.g === 0 ? large : col);
      for (const x of c.tous) {
        const X = xDe(x), y = dy + x.y * kv, l = lDe(x), racine = x.g === 0;
        if (racine && cote === 1 && deux) { /* déjà écrite par l'ascendance, on n'ajoute que les conjoints */ }
        let yy = y - (x.lignes.length * taille * 1.22) / 2 + taille * 0.92; n++;
        const textes = racine && cote === 1 && deux ? [] : x.lignes;
        for (const ligne of textes) { const c2 = ajuster(ligne.t, l - 5 * k, ligne.doux ? taille * 0.88 : taille, ligne.gras ? 500 : 400); s += T(X + 2.500 * k, yy, c2.t, c2.s, ligne.doux ? ' class="lv-doux"' : ligne.gras ? ' font-weight="500"' : ' font-style="italic"'); yy += taille * 1.22; }
        const tete = x.f; if (o.portraits && !tete.cache && portraitDe(tete.p) && x.g < 3 && textes.length) { const d = Math.min(x.lignes.length * taille * 1.3, 18 * e), id = `p${cote}-${n}`; s += `<clipPath id="${id}"><circle cx="${X - d * 0.55}" cy="${y}" r="${d / 2}"/></clipPath>${x.g === 0 && !deux ? imageSvg(portraitDe(tete.p), X - d * 1.05, y - d / 2, d, d, ` clip-path="url(#${id})"`) : ''}`; }
        if (!x.enfants.length) continue;
        const bout = (q) => X + 2.500 * k + largeurTexte(q.t, q.doux ? taille * 0.88 : taille, q.gras ? 500 : 400), fin = Math.min(X + l - 2 * k, Math.max(...x.lignes.map(bout)) + 1.500 * k);
        const de0 = sens === 1 ? fin : X + 0.5 * k, xm = sens === 1 ? xDe(x.enfants[0]) - 3 * k : X - 2 * k;
        for (const q of x.enfants) { const arrivee = sens === 1 ? xDe(q) + 1 * k : Math.min(xDe(q) + lDe(q) - 2 * k, xDe(q) + 2.500 * k + Math.max(...q.lignes.map((ll) => largeurTexte(ll.t, ll.doux ? taille * 0.88 : taille, ll.gras ? 500 : 400))) + 1.500 * k); s += `<path class="filet" d="M${de0} ${y}H${xm}V${dy + q.y * kv}H${arrivee}" stroke-width="${0.25 * e}"/>`; }
      }
    });
    const quoi = o.portee === 'd' ? 'Descendance : une colonne par génération, les enfants à droite de leurs parents.' : o.portee === 'a' ? 'Ascendance : une colonne par génération, le père au-dessus de la mère.' : 'Au milieu, la personne ; à gauche ses ascendants, à droite ses descendants.';
    return { svg: cadreAffiche(o, L, H, marge, s, quoi), illisible: taille < MINI - 0.01, personnes: n };
  }
  function composerAffiche(o) {
    const [l, h] = TAILLES[o.taille] || TAILLES.A1, [L, H] = o.paysage ? [h, l] : [l, h];
    return { ...(o.portee === 'a' && o.style === 'eventail' ? eventail(o, L, H) : couche(o, L, H)), L, H };
  }
  // Ce qu'il faudrait pour que les noms restent lisibles : moins de générations, ou plus grand.
  function conseil(o) {
    for (let g = o.generations - 1; g >= 3; g--) if (!composerAffiche({ ...o, generations: g }).illisible) return { generations: g };
    for (const t of Object.keys(TAILLES)) if (!composerAffiche({ ...o, taille: t }).illisible) return { taille: t };
    return null;
  }

  return { vivant, ascendance, descendance, generationDe, paginer, indexNoms, indexLieux, suite, fiche, etatCivil, enIndex, composerLivre, composerFin, composerAffiche, conseil, TAILLES, ecrit };
})();

/* ---------- Le panneau, l'aperçu et l'impression ---------- */

if (typeof document !== 'undefined' && document.body) (() => {
  const CLE = 'genealogie-imprimer', FORMATS = { A5: [148, 210, 18, 20, 17, 14], A4: [210, 297, 26, 28, 26, 21] }; // largeur, hauteur, haut, bas, intérieur, extérieur
  const lu = () => { try { return JSON.parse(localStorage.getItem(CLE)) || {}; } catch { return {}; } };
  let o = null, dernier = null;
  const panneau = document.createElement('dialog'); panneau.id = 'imprimer'; panneau.setAttribute('aria-label', 'Imprimer');
  const apercu = document.createElement('div'); apercu.id = 'apercu'; apercu.hidden = true; apercu.setAttribute('role', 'dialog'); apercu.setAttribute('aria-label', 'Aperçu avant impression');
  document.body.append(panneau, apercu);

  const choix = (cle, valeurs) => `<div class="choix-l" role="group">${valeurs.map(([v, t]) => `<button type="button" data-k="${cle}" data-v="${v}" aria-pressed="${String(o[cle]) === String(v)}">${t}</button>`).join('')}</div>`;
  const coche = (cle, texte) => `<label class="lv-coche"><input type="checkbox" data-k="${cle}"${o[cle] ? ' checked' : ''}> ${texte}</label>`;
  const bornes = () => (o.objet === 'affiche' ? (o.portee === 'a' && o.style === 'eventail' ? [3, 9] : [3, 10]) : [2, 20]);
  function peindre() {
    const [min, max] = bornes(); o.generations = Math.max(min, Math.min(max, o.generations));
    const p = P.get(o.centre), nom = Livre.ecrit(nomComplet(o.centre)), a = p.parents.length, d = enfantsDe(o.centre).length;
    if (!a && o.portee !== 'd') o.portee = 'd'; if (!d && o.portee !== 'a') o.portee = 'a';
    const portees = [...(a ? [['a', 'Ascendance']] : []), ...(d ? [['d', 'Descendance']] : []), ...(a && d ? [['b', 'Les deux']] : [])];
    panneau.innerHTML = `<form method="dialog"><header><h2>Imprimer</h2><button value="fermer" aria-label="Fermer">×</button></header>
      <p class="qui-l">${nom}</p>
      ${choix('objet', [['livre', 'Livre'], ['affiche', 'Affiche']])}
      <h3>Contenu</h3>${choix('portee', portees)}
      <div class="generations"><span id="g-t">Générations</span><button type="button" data-pas="-1" aria-label="Une génération de moins"${o.generations <= min ? ' disabled' : ''}>−</button><output aria-labelledby="g-t">${o.generations}</output><button type="button" data-pas="1" aria-label="Une génération de plus"${o.generations >= max ? ' disabled' : ''}>+</button></div>
      ${o.objet === 'livre' ? `<h3>Format</h3>${choix('format', [['A5', 'A5'], ['A4', 'A4']])}` : `<h3>Format</h3>${choix('taille', Object.keys(Livre.TAILLES).map((t) => [t, t === '60×90' ? '60 × 90 cm' : t]))}${choix('paysage', [[false, 'En hauteur'], [true, 'En largeur']])}${o.portee === 'a' ? `<h3>Dessin</h3>${choix('style', [['eventail', 'Éventail'], ['tableau', 'Arbre couché']])}` : ''}`}
      <h3>Avec</h3><div class="coches">${coche('portraits', 'Portraits')}${coche('armes', 'Armoiries')}${o.objet === 'livre' ? `${coche('recits', 'Récits')}${coche('sources', 'Sources')}` : ''}${coche('ivoire', 'Papier ivoire')}</div>
      <h3>Personnes vivantes</h3>${choix('vivants', [['prenom', 'Prénom seul'], ['omettre', 'Les omettre'], ['montrer', 'En entier']])}
      <footer><button type="button" class="principal" data-apercu>Voir l’aperçu</button></footer></form>`;
  }
  function ouvrir(centre, plus = {}) {
    const garde = lu();
    o = { objet: 'livre', portee: 'a', format: 'A5', taille: 'A1', paysage: false, style: 'eventail', portraits: true, armes: true, recits: true, sources: true, ivoire: false, ...garde, vivants: 'prenom', generations: garde.generations || 5, ...plus, centre };
    o.generations = plus.generations || (o.objet === 'affiche' ? 6 : 5);
    peindre(); if (!panneau.open) panneau.showModal();
  }
  panneau.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (e.target === panneau) panneau.close(); if (!b) return;
    if (b.dataset.k) { o[b.dataset.k] = b.dataset.v === 'true' ? true : b.dataset.v === 'false' ? false : b.dataset.v; if (b.dataset.k === 'objet') o.generations = o.objet === 'affiche' ? 6 : 5; }
    else if (b.dataset.pas) o.generations += +b.dataset.pas;
    else if (b.hasAttribute('data-apercu')) { try { const { centre, generations, vivants, ...garde } = o; localStorage.setItem(CLE, JSON.stringify(garde)); } catch {} panneau.close(); montrer(); return; }
    else return;
    const marque = `[data-k="${b.dataset.k}"][data-v="${b.dataset.v}"]`, pas = b.dataset.pas; peindre(); $(pas ? `[data-pas="${pas}"]` : marque, panneau)?.focus();
  });
  panneau.addEventListener('change', (e) => { if (e.target.dataset.k) o[e.target.dataset.k] = e.target.checked; });

  // L'accent vient des armes de la famille : sa teinte la plus franche, assombrie pour l'encre.
  async function accent(nom) {
    const a = typeof armesDe === 'function' && armesDe(nom)[0]; if (!a) return '#6d1f26';
    try {
      const img = new Image(); img.src = imageArmes(a.fichier); await img.decode(); const c = document.createElement('canvas'); c.width = c.height = 48; const x = c.getContext('2d'); x.drawImage(img, 0, 0, 48, 48);
      const d = x.getImageData(0, 0, 48, 48).data, tons = new Map();
      for (let i = 0; i < d.length; i += 4) { const [r, g, b, al] = d.slice(i, i + 4), h = d3.hsl(d3.rgb(r, g, b)); if (al < 200 || !(h.s > 0.45) || h.l < 0.18 || h.l > 0.7 || (h.h > 38 && h.h < 70)) continue; const k = Math.round(h.h / 30) % 12; tons.set(k, (tons.get(k) || 0) + 1); }
      const t = [...tons].sort((p, q) => q[1] - p[1])[0]; return t && t[1] > 40 ? d3.hsl(t[0] * 30 === 0 ? 355 : t[0] * 30, 0.55, 0.27).formatHex() : '#6d1f26';
    } catch { return '#6d1f26'; }
  }
  const attendreImages = (zone) => Promise.all([...zone.querySelectorAll('img')].map((i) => i.decode().catch(() => {})).concat([...zone.querySelectorAll('svg image')].map((i) => new Promise((ok) => { const j = new Image(); j.onload = j.onerror = ok; j.src = i.getAttribute('href'); }))));

  // La mise en pages du livre : chaque morceau est mesuré à sa vraie largeur, puis les renvois reçoivent leurs numéros.
  async function mettreEnPages(o) {
    const [L, H, haut, bas, dedans, dehors] = FORMATS[o.format] || FORMATS.A5, livre = Livre.composerLivre(o);
    const banc = document.createElement('div'); banc.className = `banc livre f-${o.format}`; banc.style.width = `${L - dedans - dehors}mm`; document.body.append(banc);
    const hauteurMm = H - haut - bas, repere = document.createElement('div'); repere.style.height = `${hauteurMm}mm`; banc.append(repere); const Hpx = repere.getBoundingClientRect().height - 2; repere.remove();
    const mesurer = async (M) => {
      banc.innerHTML = M.map((m) => `<div class="morceau">${m.html}</div>`).join(''); await attendreImages(banc);
      [...banc.children].forEach((el, i) => { M[i].h = M[i].nue || el.firstElementChild?.classList.contains('lv-tableau') ? Hpx : el.getBoundingClientRect().height; });
      return M;
    };
    await mesurer(livre.M);
    const corps = Livre.paginer(livre.M, Hpx);
    // Les tables de la fin se rangent en deux colonnes : une page en contient deux fois plus.
    const fin = await mesurer(Livre.composerFin(livre, corps.pageDe, o));
    for (const m of fin) if (m.colonnes) m.h /= 1; const apres = Livre.paginer(fin, Hpx), decalage = corps.pages.length;
    banc.remove();
    const pages = [...corps.pages.map((l) => l.map((i) => livre.M[i])), ...apres.pages.map((l) => l.map((i) => fin[i]))];
    const refs = new Map([...livre.cibles].map(([k, i]) => [k, corps.pageDe[i]]));
    let tete = '';
    return { L, H, total: pages.length, html: pages.map((morceaux, i) => {
      const n = i + 1, droite = n % 2 === 1, nue = !morceaux.length || morceaux.some((m) => m.nue), titreIci = morceaux.find((m) => m.tete);
      if (titreIci) tete = titreIci.tete; if (i === decalage) tete = titreIci?.tete || '';
      const corpsPage = morceaux.map((m) => `<div class="morceau">${m.html.replace(/<b data-ref="([^"]+)">000<\/b>/g, (t, k) => `<b>${refs.get(k) ?? '–'}</b>`)}</div>`).join('');
      const courante = !nue && !titreIci && tete !== 'Tableaux' ? `<p class="courante">${Livre.ecrit(droite ? tete : `${livre.titre.sousTitre}`)}</p>` : '';
      return `<section class="feuille livre f-${o.format} ${droite ? 'droite' : 'gauche'}" style="width:${L}mm;height:${H}mm;padding:${haut}mm ${droite ? dehors : dedans}mm ${bas}mm ${droite ? dedans : dehors}mm">${courante}<div class="contenu">${corpsPage}</div>${nue ? '' : `<p class="folio">${n}</p>`}</section>`;
    }).join('') };
  }

  async function montrer() {
    document.body.classList.add('avec-apercu'); apercu.hidden = false;
    apercu.innerHTML = '<div class="lv-barre"><p role="status">Mise en pages…</p></div><div class="pages"></div>';
    await Promise.all(['400', '500', 'italic 400'].map((w) => document.fonts.load(`${w} 12px "Garamond Livre"`))).catch(() => {});
    await new Promise((r) => setTimeout(r, 30));
    const rendu = { ...o, date: new Date(), annee: new Date().getFullYear() }, teinte2 = await accent(P.get(o.centre).nom);
    let r, note = '';
    if (o.objet === 'livre') { r = await mettreEnPages(rendu); note = `${r.total} pages ${o.format}`; }
    else {
      r = Livre.composerAffiche(rendu); const [l, h] = [r.L, r.H];
      r.html = `<section class="feuille affiche-p" style="width:${l}mm;height:${h}mm">${r.svg}</section>`;
      note = `Affiche ${o.taille === '60×90' ? '60 × 90 cm' : o.taille}, ${r.personnes} personne${r.personnes > 1 ? 's' : ''}`;
      if (r.illisible) { const c = Livre.conseil(rendu); r.alerte = `Trop de personnes à cette taille : les noms descendraient sous 6 points. ${c?.generations ? `<button type="button" data-conseil="generations" data-v="${c.generations}">Prendre ${c.generations} générations</button>` : c?.taille ? `<button type="button" data-conseil="taille" data-v="${c.taille}">Passer au format ${c.taille}</button>` : 'Choisissez moins de générations.'}`; }
    }
    dernier = r;
    apercu.className = o.ivoire ? 'ivoire' : ''; apercu.style.setProperty('--encre-accent', teinte2);
    let style = $('#style-page'); if (!style) { style = document.createElement('style'); style.id = 'style-page'; document.head.append(style); }
    style.textContent = `@page { size: ${r.L}mm ${r.H}mm; margin: 0; }`;
    apercu.innerHTML = `<div class="lv-barre"><div><p role="status">${note}</p>${r.alerte ? `<p class="alerte" role="alert">${r.alerte}</p>` : '<p class="aide">Dans la fenêtre d’impression : « Enregistrer au format PDF », marges « Aucune », « Graphiques d’arrière-plan » coché.</p>'}</div>
      <button type="button" data-reglages>Réglages</button><button type="button" data-fermer>Fermer</button><button type="button" class="principal" data-imprimer-maintenant${r.alerte ? ' disabled' : ''}>Imprimer ou enregistrer en PDF</button></div><div class="pages">${r.html}</div>`;
    ajusterEchelle(); apercu.querySelector('[data-imprimer-maintenant]').focus();
  }
  function ajusterEchelle() {
    const zone = apercu.querySelector('.pages'); if (!zone || !dernier) return;
    const px = 96 / 25.4, l = dernier.L * px, h = dernier.H * px, W = zone.clientWidth - 32, V = apercu.clientHeight - apercu.querySelector('.lv-barre').offsetHeight - 32;
    const double = !dernier.svg && W >= l * 2 * 0.7, k = dernier.svg ? Math.min(W / l, V / h) : Math.min(1.25, double ? Math.min(W / (2 * l), Math.max(0.6, V / h)) : W / l);
    zone.classList.toggle('doubles', double); zone.style.setProperty('--k', Math.max(0.12, k));
  }
  addEventListener('resize', () => { if (!apercu.hidden) ajusterEchelle(); });
  const fermer = () => { apercu.hidden = true; apercu.innerHTML = ''; dernier = null; document.body.classList.remove('avec-apercu'); $('#style-page')?.remove(); };
  async function imprimer() { await attendreImages(apercu); print(); }
  apercu.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-fermer')) fermer(); else if (b.hasAttribute('data-reglages')) { fermer(); peindre(); panneau.showModal(); }
    else if (b.hasAttribute('data-imprimer-maintenant')) imprimer(); else if (b.dataset.conseil) { o[b.dataset.conseil] = b.dataset.conseil === 'generations' ? +b.dataset.v : b.dataset.v; montrer(); }
  });
  apercu.addEventListener('keydown', (e) => { if (e.key === 'Escape') fermer(); e.stopPropagation(); });

  document.addEventListener('click', (e) => { const b = e.target.closest('[data-imprimer]'); if (b) ouvrir(b.dataset.imprimer); });
  if (typeof ajouterActions === 'function') {
    ajouterActions('personne', ({ id }) => [{ groupe: 'copier', texte: 'Imprimer…', icone: 'M4.500 6V2.500h7V6M4.500 11.500h-2V6h11v5.500h-2M4.500 9.500h7v4h-7z', faire: () => ouvrir(id) }]);
    ajouterActions('nom', ({ nom, seul }) => { // le plus ancien du nom : sa descendance est la famille
      const gens = [...P.values()].filter((p) => (seul ? p.nom === nom : maisonDe(nom).includes(p.nom)) && enfantsDe(p.id).length), chef = d3.least(gens, (p) => p.ne ?? p.yPos ?? 9999);
      return chef ? [{ groupe: 'copier', texte: 'Imprimer la famille…', icone: 'M4.500 6V2.500h7V6M4.500 11.500h-2V6h11v5.500h-2M4.500 9.500h7v4h-7z', faire: () => ouvrir(chef.id, { portee: 'd' }) }] : [];
    });
  }
  Object.assign(Livre, { ouvrir, montrer, fermer, reglages: () => o });
})();
