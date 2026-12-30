// Les chemins multiples et la consanguinité dans la page : ce qu'on allume, ce qu'on en dit, et les blocs réservés à l'administrateur.
// Les calculs sont dans chemins.js. Chargé avant app.js, dont il n'utilise les fonctions qu'une fois la page prête.

const CheminsVue = (() => {
  const aLui = (mot, vous) => `${vous ? 'votre' : /^(mère|grand-mère|fille)/.test(mot) ? 'sa' : 'son'} ${mot}`; // « sa mère », « son père »
  let choix = { cle: '', epingle: null, lien: 0 }; // le chemin gardé dans la fiche, celui dessiné sur la page Lien
  let traces = new Map(), admin = false;

  /* ---------- Ce qu'on allume ---------- */

  // Les liens « enfant>parent » d'un chemin ; au couple commun, les deux parents comptent.
  function liensDe(chemin, communs = [], vers = new Map(), poids = 2) {
    const lier = (x, y) => { if (P.get(x)?.parents.includes(y)) vers.set(`${x}>${y}`, poids); if (P.get(y)?.parents.includes(x)) vers.set(`${y}>${x}`, poids); };
    chemin.forEach((x, i) => { if (i) lier(chemin[i - 1], x); });
    chemin.forEach((x, i) => { if (communs.includes(x)) for (const c of communs) { if (i) lier(chemin[i - 1], c); if (i < chemin.length - 1) lier(chemin[i + 1], c); } });
    return vers;
  }
  const entiere = (d, f) => [...d.avant.slice(0, -1), ...f.chemin, ...d.apres.slice(1)]; // par alliance, le reste du chemin ne change pas
  // Les personnes à allumer. « liens » : 2 sur le plus court, 1 sur les autres ; un lien absent ne s'allume pas, même entre deux personnes allumées.
  // « quoi » : « rubrique|côté|branche », ces lignes-là seules.
  function trace(id, quoi = null) {
    const d = Chemins.vers(etat.moi, id); if (!d) return null;
    const [k, cote, cle2] = quoi == null ? [] : quoi.split('|'), parts = d.sang ? (quoi == null ? d.sang.parts : [d.sang.parts[k]]) : [];
    const court = quoi == null ? d.court : { chemin: [...d.avant, ...d.apres], communs: [] }, t = new Set(court.chemin.concat(court.communs || [])), reunis = parts.map((p) => Chemins.reunir(p, cote || null, cle2 || ''));
    t.liens = new Map(); for (const r of reunis) { for (const x of r.gens) t.add(x); for (const l of r.liens) t.liens.set(l, quoi == null ? 1 : 2); }
    t.principal = new Set(quoi == null ? [...court.chemin, ...(court.communs || [])] : t);
    if (quoi == null) liensDe(court.chemin, court.communs, t.liens); else { liensDe(d.avant, [], t.liens); liensDe(d.apres, [], t.liens); }
    return t;
  }
  const cle = (id) => `${etat.moi}|${id}`;
  function suivre(id) { if (choix.cle !== cle(id)) { choix = { cle: cle(id), epingle: null, lien: 0 }; traces = new Map(); } }
  const traceDe = (id, i) => { const k = `${cle(id)}|${i}`; let t = traces.get(k); if (!t) traces.set(k, (t = trace(id, i))); return t; };
  function choisi(id) { suivre(id); return choix.epingle == null ? null : traceDe(id, choix.epingle); }

  /* ---------- Les mots ---------- */

  const MOTS = ['', 'une', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix'];
  const enLettres = (n) => MOTS[n] || nombre(n);
  const elleOuLui = (x) => ({ F: 'elle', M: 'lui' })[P.get(x).sexe] || 'cette personne';
  const enfant = (x) => ({ M: 'fils', F: 'fille' })[P.get(x).sexe] || 'enfant';
  const parentDe = (x) => ({ M: 'père', F: 'mère' })[P.get(x).sexe] || 'parent';

  const aMoi = (x) => (x === etat.moi ? '' : lienCourt(x)), rapport = (x, vous = estMoi()) => (aMoi(x) ? aLui(aMoi(x), vous) : ''); // « votre mère », « votre ancêtre à la 14e génération »
  const lignes = (n) => (n > 1 ? `${nombre(n)} lignes` : 'une seule ligne'), ensemble = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} et ${l.at(-1)}` : l[0] || '');

  // « Vous descendez d'elle par 6 lignes. » Le sujet est la première personne du calcul.
  function phrase(d, id, sujet = d.de) {
    const s = d.sang, vous = sujet === etat.moi && estMoi(), qui = vous ? 'vous' : prenomDe(sujet), lui = d.vers === id ? elleOuLui(id) : prenomDe(d.vers), autre = d.vers === id ? prenomDe(id) : lui; // « vous et elle » se lit mal : là, le prénom
    const alliance = d.avant.length || d.apres.length ? 'Par alliance : ' : '', dire = (t) => alliance + (alliance ? t.replace(/^(Vous|Il|Elle)\b/, (m) => m.toLowerCase()) : t);
    if (s.sens === 'ancetre') return dire(`${maj(qui)} ${vous ? 'descendez' : 'descend'} ${de(lui)} par ${lignes(s.n)}.`);
    if (s.sens === 'descendant') return dire(`${d.vers === id ? { F: 'Elle', M: 'Il' }[P.get(id).sexe] || prenomDe(id) : lui} descend ${de(qui)} par ${lignes(s.n)}.`);
    const femmes = P.get(sujet).sexe === 'F' && P.get(d.vers).sexe === 'F', noms = (p) => ensemble(p.communs.map(nomComplet));
    if (s.parts.length > 1) return dire(`${vous ? `Vous et ${autre} êtes` : `${maj(qui)} et ${autre} sont`} ${femmes ? 'parentes' : 'parents'} de ${enLettres(s.parts.length)} façons.`);
    const p = s.parts[0]; if (!p.communs.length) return '';
    return dire(`${vous ? `Vous et ${autre} descendez` : `${maj(qui)} et ${autre} descendent`} ${p.communs.map((x) => de(nomComplet(x))).join(' et ')}, ${[[p.A, vous ? 'vous' : prenomDe(sujet)], [p.B, autre]].map(([c, nom]) => `${nom} par ${lignes(c.n)}`).join(', ')}.`);
  }
  const plusieurs = (d) => Boolean(d?.sang?.plusieurs);

  // Dans la bulle, court.
  function mot(id) {
    if (id === etat.moi) return '';
    const d = Chemins.vers(etat.moi, id); if (!plusieurs(d)) return ''; const s = d.sang;
    return s.sens === 'collateral' && s.parts.length < 2 ? '' : `<br><span class="multi">${s.sens === 'collateral' ? `Parents de ${enLettres(s.parts.length)} façons` : `${nombre(s.n)} lignes mènent à ${html(d.vers === id ? elleOuLui(id) : prenomDe(d.vers))}`}</span>`;
  }

  // Ce qui distingue un chemin du plus court : la première personne de chaque bout où il s'en écarte.
  function parQui(f, premier) {
    if (f.fratrieInconnue) return 'Par une fratrie probable';
    if (f === premier) return 'Le plus court'; const vu = new Set(premier.chemin.concat(premier.communs)), l = f.chemin.filter((y, i) => !vu.has(y) && (!i || vu.has(f.chemin[i - 1]))), x = l.length ? l : f.communs.filter((y) => !vu.has(y)).slice(0, 1);
    return x.length ? `Par ${x.map(nomComplet).join(', puis ')}` : 'Par une autre ligne';
  }
  const generations = (n) => `${nombre(n)} génération${n > 1 ? 's' : ''}`;
  function detail(f, d) {
    if (!f.haut || !f.bas) return generations(f.haut + f.bas);
    const nom = maj(nomDuSang(f.haut, f.bas, d.vers, f.communs.length === 1 && P.get(f.chemin[f.haut - 1]).parents.length === 2));
    return `${nom}, ${f.haut === f.bas ? generations(f.haut) : `${f.haut} et ${f.bas} générations`}${f.communs.length ? `, par ${f.communs.map(nomComplet).join(' et ')}` : ''}`;
  }

  /* ---------- Dans la fiche ---------- */

  function nonAffiches(d) { // les lignes qui passent par quelqu'un qu'on ne dessine pas
    if (!monde.d || etat.vue !== 'arbre') return 0;
    const la = (x) => monde.d.pos.has(x), reste = [...d.avant, ...d.apres].every(la); return d3.sum(d.sang.parts, (p) => p.n - (reste ? Chemins.visibles(p, la) : 0));
  }
  const versQui = (x) => `<button type="button" class="vers-qui" data-id="${html(x)}">${html(nomComplet(x))}</button>`;
  const suiteDeNoms = (gens) => (gens.length ? `<ol class="itin-noms" aria-label="Noms de famille, en remontant">${grouperNoms(gens.map((x) => P.get(x).nom)).map(({ nom, n }) => `<li>${nom ? `<button type="button" data-nom="${html(nom)}"><b>${html(nomSeul(nom))}</b></button>` : '<b class="sans">nom inconnu</b>'}${n > 1 ? `\u00a0<small>×${n}</small>` : ''}</li>`).join(' ')}</ol>` : '');
  // Un itinéraire, de la personne vers ses ancêtres. Ce qui est commun est écrit une fois ; à chaque fourche, ses deux branches, puis l'endroit où elles se rejoignent.
  // Les fourches qui sont elles-mêmes dans une branche restent pliées.
  function dessiner(etapes, prefixe, communs, vous, profond = 0) {
    const noeud = (x, mot) => `<p class="itin-noeud"><span>${mot} ${versQui(x)}</span>${vous && rapport(x) ? `<small>${html(rapport(x))}</small>` : ''}</p>`, r = [];
    for (const e of etapes) {
      if (e.gens) { r.push(suiteDeNoms(e.gens)); continue; }
      const branches = `<ul>${e.branches.map((x) => { const q = x.par || communs[0], k = `${prefixe}${x.cle}`; return `<li><button type="button" data-chemin="${html(k)}" aria-pressed="${choix.epingle === k}"><b>Par ${{ M: 'son père', F: 'sa mère' }[P.get(q).sexe] || 'son parent'}, ${html(nomComplet(q))}</b>${x.n > 1 ? `<span>${nombre(x.n)} lignes</span>` : ''}</button>${x.suite ? dessiner(x.suite, prefixe, communs, vous, profond + 1) : ''}</li>`; }).join('')}</ul>${e.a ? noeud(e.a, 'Elles se rejoignent chez') : ''}`;
      r.push(profond ? `<details class="itin-fourche"><summary>Encore ${nombre(e.n)} lignes, qui se séparent chez ${html(nomComplet(e.de))}</summary>${branches}</details>` : `<div class="itin-fourche">${e.de === etat.moi && vous ? '' : noeud(e.de, 'Les lignes se séparent chez')}${branches}</div>`);
    }
    return r.join('');
  }
  function rubrique(d, p, k, id, seule) {
    const s = d.sang, vous = d.de === etat.moi, autre = prenomDe(d.vers), moi = vous && estMoi() ? 'vous' : prenomDe(d.de), cle2 = `${k}||`;
    const cote = (c, nom, mien) => { const e = Chemins.etapes(p, c); return e ? `<h4>En remontant ${html(de(nom))} à ${p.communs.length > 1 ? 'eux' : p.communs.length ? elleOuLui(p.communs[0]) : 'cette fratrie'}</h4><div class="itin">${dessiner(e, `${k}|${c}|`, p.communs, mien)}</div>` : ''; };
    const f = p.liste[0], degre = s.sens === 'collateral' ? `<span>${html(maj(nomDuSang(f.haut, f.bas, d.vers, f.communs.length === 1 && P.get(f.chemin[f.haut - 1]).parents.length === 2)))}</span>` : '';
    return `<div class="chemins-part">${seule ? '' : `<button type="button" data-chemin="${cle2}" aria-pressed="${choix.epingle === cle2}"><b>Par ${html(ensemble(p.communs.map(nomComplet))) || 'une fratrie probable'}</b>${degre}</button>`}${cote('A', moi, vous)}${cote('B', autre, false)}</div>`;
  }
  function bloc(id) {
    const d = id !== etat.moi && Chemins.vers(etat.moi, id); if (!plusieurs(d)) return '';
    suivre(id); const s = d.sang, caches = nonAffiches(d), seule = s.parts.length < 2;
    return `<section class="chemins"><h3>Chemins</h3><p class="chemins-phrase">${html(phrase(d, id))}</p>
      ${caches ? `<p class="note">${caches > 1 ? `${nombre(caches)} lignes passent` : 'Une ligne passe'} par des personnes qui ne sont pas affichées. <button type="button" class="chemins-voir" data-chemins-montrer>Les afficher</button></p>` : ''}
      ${s.parts.map((p, k) => rubrique(d, p, k, id, seule)).join('')}
      <button type="button" class="chemins-tous" data-chemin="tous"${choix.epingle == null ? ' hidden' : ''}>Revenir à toutes les lignes</button></section>`;
  }

  // Montrer un chemin seul (au survol), le garder (au clic), ou revenir à tous.
  function eclairerChemin(i) {
    const id = etat.choisi; if (!id || !monde.d) return;
    const t = (i == null ? choisi(id) : traceDe(id, i)) || monde.cheminDe(id); if (t && t !== monde.trace) { monde.trace = t; monde.demander(); }
  }
  function ecouterFiche() {
    let vise = null;
    const sous = (e) => { const b = e.target.closest?.('.chemins [data-chemin]'); return b && b.dataset.chemin !== 'tous' ? b.dataset.chemin : null; };
    const viser = (e) => { if (e.pointerType && e.pointerType !== 'mouse') return; const i = sous(e); if (i != null || vise != null) { vise = i; eclairerChemin(i); } };
    contenu.addEventListener('pointerover', viser); contenu.addEventListener('focusin', viser);
    contenu.addEventListener('pointerleave', () => { if (vise != null) { vise = null; eclairer(); } });
    contenu.addEventListener('click', (e) => {
      const b = e.target.closest('button'), id = etat.choisi; if (!b || !id) return;
      if ('cheminsMontrer' in b.dataset) { const d = Chemins.vers(etat.moi, id); rendreVisibles([...trace(id)]); remplir(); eclairer(); return; }
      const c = b.dataset.chemin; if (c == null) return;
      suivre(id); choix.epingle = c === 'tous' || c === choix.epingle ? null : c;
      for (const x of $$('[data-chemin]', contenu)) if (x.dataset.chemin === 'tous') x.hidden = choix.epingle == null; else x.setAttribute('aria-pressed', x.dataset.chemin === choix.epingle);
      eclairer(); if (etat.vue !== 'arbre' || !monde.d) return;
      const ids = [...(choisi(id) || trace(id))]; if (choix.epingle != null) { if (ids.some((x) => !monde.d.pos.has(x))) { rendreVisibles(ids); eclairer(); } if (petit()) volet(false); }
      monde.vers(ids.filter((x) => monde.d.pos.has(x)), 700, 1.05);
    });
  }

  /* ---------- La page « Lien » ---------- */

  // Sous la réponse : les autres chemins au choix. Rend celui qu'il faut dessiner.
  function surLien(x, y, l) {
    const d = Chemins.vers(x, y); if (!plusieurs(d)) return l;
    const s = d.sang, k = `${x}|${y}`; if (choix.lienDe !== k) { choix.lienDe = k; choix.lien = 0; }
    const i = Math.min(choix.lien, s.liste.length - 1), f = s.liste[i];
    const boite = document.createElement('div'); boite.className = 'chemins-lien';
    boite.innerHTML = `<p>${html(phrase(d, y))}</p><div class="puces" role="group" aria-label="Chemin dessiné">${s.liste.map((f2, j) => `<button type="button" data-lien="${j}" aria-pressed="${i === j}" title="${html(detail(f2, d))}">${html(parQui(f2, s.liste[0]))}</button>`).join('')}</div><p class="chemins-detail">${html(detail(f, d))}</p><button type="button" class="cestmoi" data-lien-arbre>Voir tous les chemins ensemble sur l’arbre</button>`;
    $('#lien .phrase').append(boite);
    boite.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return; e.stopPropagation();
      if (b.dataset.lien != null) { choix.lien = +b.dataset.lien; montrerLien(x, y); $(`[data-lien="${choix.lien}"]`, $('#lien'))?.focus({ preventScroll: true }); }
      else { if (x !== etat.moi) regarderDepuis(x, false); choisir(y); monde.vers([...trace(y)].filter((z) => monde.d.pos.has(z)), 750, 1.05); }
    };
    return { ...l, haut: f.haut, bas: f.bas, communs: f.communs, fratrieInconnue: f.fratrieInconnue, chemin: entiere(d, f) };
  }

  /* ---------- Consanguinité, pour l'administrateur ---------- */

  const pct = (f) => (!f ? '0 %' : f < 1e-5 ? 'moins de 0,001 %' : `${(f * 100).toLocaleString('fr-FR', { maximumSignificantDigits: f < 0.01 ? 2 : 3 })} %`);
  const REPERES = [[1 / 4, 'frère et sœur'], [1 / 8, 'oncle et nièce'], [1 / 16, 'cousins germains'], [1 / 32, 'demi-cousins germains'], [1 / 64, 'cousins issus de germains'],
    ...[4, 5, 6, 7, 8].map((g) => [4 ** -g, `cousins au ${2 * g}e degré`])];
  function commeSi(f) { // la valeur dite en parenté des parents
    if (!f) return 'Aucun ancêtre commun connu à ses parents';
    if (f > 0.27) return 'Plus que si ses parents étaient frère et sœur';
    if (f < 4 ** -8 / 1.5) return 'Comme si ses parents étaient des cousins très éloignés';
    const [v, nom] = d3.least(REPERES, ([x]) => Math.abs(Math.log2(f / x)));
    return `${Math.abs(Math.log2(f / v)) < 0.05 ? 'Comme' : 'À peu près comme'} si ses parents étaient ${nom}`;
  }
  const decimale = (x) => x.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
  const personne = (x) => `<button type="button" data-id="${html(x)}">${html(nomComplet(x))}</button>`;

  function blocSang(id) {
    if (!admin) return '';
    const p = P.get(id); if (!p.parents.length) return '';
    const deux = p.parents.length > 1, f = deux ? Chemins.consanguinite(id) : 0, apports = f ? Chemins.apports(id) : [], gen = Chemins.completude(id), imp = Chemins.implexe(id);
    const parente = etat.moi && id !== etat.moi ? Chemins.parente(etat.moi, id) : 0;
    return `<section class="consang"><h3>Consanguinité <span>visible par vous seul</span></h3>
      ${deux ? `<p class="consang-valeur"><b>${f ? pct(f) : 'Aucune connue'}</b> <span>${commeSi(f)}.</span></p>` : '<p class="note">Il faut connaître ses deux parents pour la calculer.</p>'}
      <p class="note">${deux ? 'C’est un minimum, calculé sur les seuls ancêtres connus. ' : ''}Ascendance connue : l’équivalent de ${decimale(gen)} génération${gen >= 2 ? 's' : ''} complète${gen >= 2 ? 's' : ''}.</p>
      ${apports.length ? `<h4>Ancêtres communs de ses parents</h4><ul class="consang-parts">${apports.slice(0, 5).map((a) => `<li><span>${a.ids.map(personne).join(' et ')}</span><i>${a.part / f < 0.01 ? 'moins de 1 %' : `${Math.round((100 * a.part) / f)} %`}</i></li>`).join('')}</ul>${apports.length > 5 ? `<p class="note">Et ${nombre(apports.length - 5)} autres, pour ${pct(apports.slice(5).reduce((s, a) => s + a.part, 0) / f)} du total.</p>` : ''}` : ''}
      ${etat.moi && id !== etat.moi ? `<p class="consang-parente">Parenté génétique attendue avec ${estMoi() ? 'vous' : html(prenomDe(etat.moi))} : <b>${parente ? pct(2 * parente) : 'aucune connue'}</b></p>` : ''}
      <details><summary>Ancêtres retrouvés plusieurs fois</summary>
        <p class="note">${nombre(imp.places)} places d’ancêtres connues, occupées par ${nombre(imp.differents)} personnes différentes.</p>
        <table><thead><tr><th scope="col">Génération</th><th scope="col">Places</th><th scope="col">Connues</th><th scope="col">Personnes</th></tr></thead><tbody>${imp.rangs.map((r) => `<tr><th scope="row">${r.g}</th><td>${r.g > 24 ? `2<sup>${r.g}</sup>` : nombre(r.possibles)}</td><td>${nombre(r.connus)}</td><td>${nombre(r.differents)}</td></tr>`).join('')}</tbody></table>
      </details></section>`;
  }

  // La rubrique de la page d'administration.
  const TRANCHES = [[0, 'Aucune connue'], [1e-12, 'Moins de 0,1 %'], [0.001, 'De 0,1 à 0,4 %'], [0.004, 'De 0,4 à 1,5 %'], [0.015, 'De 1,5 à 6 %'], [0.06, '6 % et plus']];
  let tour = 0;
  function peindre(zone) {
    const moi = ++tour, debut = performance.now(), reste = Chemins.toutCalculer(12);
    zone.innerHTML = '<div class="consang consang-page"><p class="note" role="status">Calcul sur tout l’arbre…</p></div>';
    const boite = zone.firstElementChild;
    boite.onclick = (e) => { const b = e.target.closest('[data-id]'); if (b) choisir(b.dataset.id); };
    const pas = () => {
      if (moi !== tour || !boite.isConnected) return;
      const r = reste(); if (r == null) return;
      if (!Array.isArray(r)) { boite.firstElementChild.textContent = `Calcul sur tout l’arbre : ${Math.round(100 * r)} %`; setTimeout(pas, 0); return; }
      finir(boite, r, performance.now() - debut);
    };
    setTimeout(pas, 0);
  }
  function finir(boite, tous, ms) {
    const connus = tous.filter(([id]) => P.get(id).parents.length > 1), positifs = connus.filter(([, f]) => f > 0).sort((a, b) => b[1] - a[1] || nomComplet(a[0]).localeCompare(nomComplet(b[0]), 'fr'));
    const comptes = TRANCHES.map(([min], i) => connus.filter(([, f]) => f >= min && f < (TRANCHES[i + 1]?.[0] ?? 2)).length), max = Math.max(1, ...comptes), qui = etat.moi;
    const rang = ([id, f]) => `<tr><th scope="row">${personne(id)}<small>${html(annees(P.get(id)))}</small></th><td><b>${pct(f)}</b><small>${commeSi(f).replace('si ses parents étaient ', '')}</small></td><td>${decimale(Chemins.completude(id))}</td></tr>`;
    const repetes = qui ? Chemins.repetes(qui, 10) : [];
    boite.innerHTML = `<p class="intro">Coefficient de consanguinité de Wright, calculé sur tout l’arbre connu. Ce sont des minimums : un ancêtre commun qui n’est pas dans l’arbre ne compte pas.</p>
      <p>${nombre(positifs.length)} personnes sur les ${nombre(connus.length)} dont les deux parents sont connus ont des parents apparentés.</p>
      <h3>Répartition</h3><table class="consang-rep"><tbody>${TRANCHES.map(([, nom], i) => `<tr><th scope="row">${nom}</th><td><i style="width:${(100 * comptes[i]) / max}%"></i></td><td>${nombre(comptes[i])}</td></tr>`).join('')}</tbody></table>
      ${positifs.length ? `<h3>Les plus élevées</h3><table class="consang-rang"><thead><tr><th scope="col">Personne</th><th scope="col">Consanguinité</th><th scope="col" title="Générations complètes équivalentes">Générations connues</th></tr></thead><tbody>${positifs.slice(0, 15).map(rang).join('')}</tbody></table>${positifs.length > 15 ? `<details><summary>Voir les suivantes</summary><table class="consang-rang"><tbody>${positifs.slice(15, 100).map(rang).join('')}</tbody></table></details>` : ''}` : ''}
      ${!qui ? '' : `<h3>Les ancêtres ${qui === MOI ? 'que vous retrouvez' : `${html(de(prenomDe(qui)))} retrouvés`} par le plus de lignées</h3>
      ${repetes.length ? `<ul class="consang-parts">${repetes.map((a) => `<li><span>${a.ids.map(personne).join(' et ')}</span><i>${nombre(a.lignes)} lignées</i></li>`).join('')}</ul>` : '<p class="note">Aucun ancêtre n’est atteint par deux lignées.</p>'}`}
      <p class="note">Calculé sur votre appareil en ${(Math.max(ms, 50) / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} seconde.</p>`;
  }
  let peint = null;
  (window.BLOCS_ADMIN ||= []).push({ cle: 'consanguinite', titre: 'Consanguinité', peindre: (zone) => { peint = zone; peindre(zone); } });

  document.addEventListener('genealogie:pret', () => {
    ecouterFiche();
    fetch('/api/moi', { cache: 'no-store' }).then((r) => r.json()).then((d) => { if (!d.admin) return; admin = true; if (etat.choisi) remplir(); }, () => {});
  });
  document.addEventListener('genealogie:donnees', () => { traces = new Map(); choix = { cle: '', epingle: null, lien: 0 }; if (etat.choisi) eclairer(); if (peint?.isConnected && peint.offsetParent) peindre(peint); });

  return { trace, choisi, mot, bloc, blocSang, surLien, phrase, commeSi, pct };
})();
