// Les maisons de famille, sur la carte : les maisons elles-mêmes, pas les villes. Qui y a vécu, comment elles sont entrées dans la famille
// et comment elles en sont sorties, à qui elles sont aujourd'hui, et si ce sont des cousins. Tout vient de « maisons » dans donnees/vies.json.
// carte.js s'en sert : chaque maison prend sa place exacte à côté des personnes.

var Maisons = (() => {
  let choisi = null, survole = null, tri = 'tous', reperes = new Map(), l = [];
  const G = () => LaCarte.G, liste = () => VIES.maisons || [], de1 = (id) => liste().find((c) => c.id === id);
  const TOIT = 'M2.500 13.500V7.600L8 3l5.500 4.600v5.900zM6.600 13.500V10.200h2.800v3.300M11.200 5.500V3.200h1.300v3.400';
  const icone = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${TOIT}"/></svg>`;
  const court = (n) => n.replace(/^(Château|Manoir|Domaine|Maison) (de |du |des |d’)/, (_, a, b) => ({ 'du ': 'Le ', 'des ': 'Les ' })[b] || '');
  const DANS = { famille: 'Toujours dans la famille', cousins: 'Chez des cousins', alliés: 'Chez des alliés' }, tenu = (c) => Object.hasOwn(DANS, c.cousins?.statut);
  const ouverte = (c) => ['oui', 'partielle'].includes(c.aujourdhui?.visite) || ['hôtel', 'musée'].includes(c.aujourdhui?.etat);
  const TRIS = [['tous', 'Tous', () => true], ['famille', 'Encore à des cousins', tenu], ['visite', 'À visiter', ouverte]];

  /* Le plus proche de ceux qui y ont vécu : c'est lui qui rattache la maison à celui qui regarde. */
  const gensDe = (c) => (c.personnes || []).filter((x) => P.has(x.id)), procheDe = (c) => d3.least(gensDe(c), (x) => loinDeSoi(x.id))?.id || null;
  function visibles() { // les mêmes filtres que partout : une maison reste si l'un des siens est montré
    const s = LaCarte.montres(), ok = LaCarte.retenu(), an = G().an, garde = TRIS.find((t) => t[0] === tri)[2];
    return liste().filter((c) => c.lat != null && garde(c) && gensDe(c).some((x) => s.has(x.id) && (!ok || ok(x.id)) && (an == null || LaCarte.enAnnee(x.id)))).map((c) => ({ c, id: procheDe(c), d: loinDeSoi(procheDe(c)) })).sort((a, b) => a.d - b.d);
  }

  /* ---------- Sur la carte ---------- */

  function peindre() {
    const map = G().map; if (!map) return; const on = monde.opt.maisons && etat.vue === 'carte'; $('#carte').classList.toggle('maisons', on);
    l = on ? visibles() : []; const ici = new Set(l.map((x) => x.c.id));
    for (const [id, m] of reperes) if (!ici.has(id)) { m.remove(); reperes.delete(id); }
    for (const { c, id } of l) {
      let m = reperes.get(c.id);
      if (!m) { const b = document.createElement('button'); b.type = 'button'; b.className = 'maison-r'; b.innerHTML = `${vig(c)}<span>${html(court(c.nom))}</span>`; lier(b, c); m = new (G().ml.Marker)({ element: b, anchor: 'center' }).setLngLat([c.lon, c.lat]).addTo(map); reperes.set(c.id, m); }
      const b = m.getElement(); b.style.setProperty('--c', id ? couleurDe(id) : 'var(--texte)'); b.classList.toggle('tenu', tenu(c)); b.classList.toggle('ici', c.id === choisi); b.setAttribute('aria-pressed', c.id === choisi);
    }
    nommer();
  }
  function nommer() { // les noms là où ils tiennent, les plus proches de soi d'abord ; de loin, les maisons elles-mêmes se serrent
    if (!monde.opt.maisons || !G().map) return; const map = G().map, z = map.getZoom(), boites = [], r = z < 6 ? 9 : 13; let change = false;
    $('#carte').classList.toggle('loin', z < 6);
    const pts = l.map((x) => ({ x, p: map.project([x.c.lon, x.c.lat]) })).sort((a, b) => (b.x.c.id === choisi) - (a.x.c.id === choisi)); for (const { p } of pts) boites.push([p.x - r, p.y - r, p.x + r, p.y + r]);
    pts.forEach(({ x, p }, i) => {
      const b = reperes.get(x.c.id)?.getElement(); if (!b) return; const s = $('span', b), w = (s.offsetWidth || s.textContent.length * 7) + 12, q = [p.x + r, p.y - 9, p.x + r + w, p.y + 9];
      const libre = z >= 8 && [...boites, ...G().commandes, ...G().noms.map((n) => n.boite)].every((o, j) => j === i || q[0] > o[2] || q[2] < o[0] || q[1] > o[3] || q[3] < o[1]);
      if (b.classList.contains('nomme') !== libre) { b.classList.toggle('nomme', libre); change = true; }
      if (libre) boites.push(q); b.style.zIndex = x.c.id === choisi ? 3 : libre ? 2 : 1;
    });
    if (change) LaCarte.demander();
  }
  function cadrer(ms = 900) {
    const map = G().map; if (!map || !l.length) return false; let v = l.map((x) => x.c); const la = d3.median(v, (c) => c.lat), lo = d3.median(v, (c) => c.lon);
    if (v.length > 12) v = v.filter((c) => Math.hypot((c.lat - la) * 1.4, c.lon - lo) < 9);
    map.fitBounds([[d3.min(v, (c) => c.lon), d3.min(v, (c) => c.lat)], [d3.max(v, (c) => c.lon), d3.max(v, (c) => c.lat)]], { padding: LaCarte.marges(), maxZoom: 11, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms, essential: true });
    return true;
  }

  /* ---------- Dans la colonne ---------- */

  const ouDe = (c) => [c.commune, c.departement !== c.commune ? c.departement : '', c.pays && c.pays !== 'France' ? c.pays : ''].filter(Boolean).map(html).join(', ');
  const dates = (x) => (x.debut && x.fin && x.fin !== x.debut ? `${x.debut}–${x.fin}` : x.debut || x.fin || '');
  const annee = (d) => String(d ?? '').match(/\d{4}/)?.[0] || '', nomPassage = { achat: 'Achat', héritage: 'Héritage', mariage: 'Mariage', vente: 'Vente', autre: 'Passage' };
  const urlSure = (u) => /^https?:\/\//.test(u || '');
  const photoUrl = (p, petit = '') => `/donnees/maisons/${petit}${encodeURIComponent(p.fichier)}`; // « petit/ » pour les vignettes
  const vig = (c) => { // vignette carrée si on a une photo, sinon le petit toit
    const p = c.photos?.[0];
    return p?.fichier ? `<i class="ch-vig"><img src="${photoUrl(p, 'petit/')}" width="${p.largeur || 1200}" height="${p.hauteur || 800}" alt="" loading="lazy" decoding="async"></i>` : `<i>${icone}</i>`;
  };
  function creditHtml(p) {
    const leg = p.legende ? typo(p.legende) : '';
    const aut = p.auteur ? (urlSure(p.page) ? `<a href="${html(p.page)}" target="_blank" rel="noopener noreferrer">${html(p.auteur)}</a>` : html(p.auteur)) : '';
    const licUrl = urlSure(p.licence_url) ? p.licence_url : urlSure(p.page) ? p.page : '';
    const lic = p.licence ? (licUrl ? `<a href="${html(licUrl)}" target="_blank" rel="noopener noreferrer">${html(p.licence)}</a>` : html(p.licence)) : '';
    const meta = [aut, lic].filter(Boolean).join(', ');
    if (leg && meta) return `${leg}${/[.!?]$/.test(p.legende.trim()) ? ' ' : '. '}${meta}`;
    return leg || meta;
  }
  function photosHtml(c) {
    const ps = (c.photos || []).filter((p) => p?.fichier); if (!ps.length) return '';
    const p = ps[0], alt = `${c.nom}${p.legende ? `, ${p.legende}` : ''}`;
    return `<figure class="ch-photo" data-ch-id="${html(c.id)}">
      <div class="ch-cadre"><img src="${photoUrl(p)}" width="${p.largeur || 1200}" height="${p.hauteur || 800}" alt="${html(alt)}" loading="lazy" decoding="async"></div>
      ${ps.length > 1 ? `<div class="ch-vues" role="group" aria-label="Vues de la maison">${ps.map((x, i) => `<button type="button" data-ch-vue="${i}" aria-pressed="${i === 0}" aria-label="${html(x.legende || `Vue ${i + 1}`)}"><img src="${photoUrl(x, 'petit/')}" width="${x.largeur || 1200}" height="${x.hauteur || 800}" alt="" loading="lazy" decoding="async"></button>`).join('')}</div>` : ''}
      <figcaption class="ch-credit">${creditHtml(p)}</figcaption>
    </figure>`;
  }
  function rang({ c, id }) {
    const t = tenu(c) ? DANS[c.cousins.statut] : id ? [prenomDe(id), lienCourt(id)].filter(Boolean).join(', ') : ouDe(c);
    return `<button type="button" class="ch-rang${tenu(c) ? ' tenu' : ''}" data-demeure="${html(c.id)}" style="--c:${id ? couleurDe(id) : 'var(--texte)'}">${vig(c)}<span><b>${html(c.nom)}</b><small>${ouDe(c)}</small><small>${html(t)}</small></span></button>`;
  }
  function colonneListe() {
    const n = l.length, t = l.filter((x) => tenu(x.c)).length;
    return `<div class="chapeau"><h2>Maisons de famille</h2><p>${n > 1 ? `${nombre(n)} maisons où la famille a vécu` : n ? 'Une maison où la famille a vécu' : 'Aucune maison avec ces filtres'}${tri === 'tous' && t ? `, dont ${nombre(t)} encore à des cousins ou des alliés` : ''}.</p></div>
      <div class="groupe ch-tris" role="group" aria-label="Quelles maisons">${TRIS.map(([k, m]) => `<button type="button" data-ch-tri="${k}" aria-pressed="${tri === k}">${m}</button>`).join('')}</div>
      <div class="ch-liste">${l.map(rang).join('')}</div>`;
  }
  // Le passage de main en main, dans l'ordre : qui l'a tenue, et comment elle est passée.
  const quiPasse = (l) => (l || []).map((x) => (x.id && P.has(x.id) ? `<button type="button" class="ch-qui" data-id="${html(x.id)}">${html(x.nom || nomComplet(x.id))}</button>` : html(x.nom || ''))).filter(Boolean).join(', ');
  function passagesHtml(c) {
    const l = c.passages || []; // déjà dans l'ordre : un passage sans date y tient sa place
    return `<ol class="ch-pas">${l.map((p) => { const de = quiPasse(p.de), a = quiPasse(p.a); return `<li><b>${[annee(p.date) || 'Date inconnue', nomPassage[p.comment] || nomPassage.autre].join(' · ')}</b>${de || a ? `<span>${de && a ? `${de} <span aria-label="à">→</span> ${a}` : de ? `Quittée par ${de}` : `Reçue par ${a}`}</span>` : ''}${p.texte ? `<span>${typo(p.texte)}</span>` : ''}${/^(s[uû]re?)?$/i.test(p.confiance || '') && !urlSure(p.source) ? '' : `<small>${[urlSure(p.source) ? `<a href="${html(p.source)}" target="_blank" rel="noopener noreferrer">Source</a>` : '', /^(s[uû]re?)?$/i.test(p.confiance || '') ? '' : 'à confirmer'].filter(Boolean).join(' · ')}</small>`}</li>`; }).join('')}</ol>`;
  }
  const parDate = (x, y) => (x.debut || x.fin || yDe(P.get(x.id))) - (y.debut || y.fin || yDe(P.get(y.id)));
  const rangQui = (x, pr) => ligne(x.id, `${typo(maj(x.role || ''))}${dates(x) && !/\d{4}/.test(x.role || '') ? ` <small>${dates(x)}</small>` : ''}${x.id === pr ? `<br>${html(lienDit(x.id))}` : ''}`);
  function colonneUn(c) {
    const a = c.aujourdhui || {}, k = c.cousins || {}, gens = gensDe(c).sort(parDate), mains = c.passages?.length, pr = procheDe(c), src = sourcesHtml(c.sources);
    const etatDit = { habité: 'Habité', 'domaine viticole': 'Domaine viticole', hôtel: 'Hôtel', musée: 'Musée', ruine: 'En ruine', détruit: 'Détruit', école: 'École', mairie: 'Mairie' }[a.etat] || '', visite = { oui: 'se visite', partielle: 'se visite en partie', non: 'ne se visite pas' }[a.visite] || '';
    const parent = P.has(k.par) ? k.par : null, oui = tenu(c), photos = photosHtml(c);
    return `${retour()}
      <div class="chapeau ch-tete"><h2>${html(c.nom)}</h2><p>${ouDe(c)}${c.epoque ? `<br>${typo(c.epoque)}` : ''}</p></div>
      ${photos}
      ${c.accroche ? `<p class="ch-accroche">${typo(c.accroche)}</p>` : ''}
      <div class="ch-auj${oui ? ' oui' : ''}"><h3>Aujourd’hui</h3><p><b>${a.qui ? typo(maj(a.qui)) : 'Propriétaire inconnu'}</b>${a.depuis ? ` <span>depuis ${html(String(a.depuis).replace(/^depuis /, ''))}</span>` : ''}</p>${etatDit || visite ? `<p>${maj([etatDit, visite].filter(Boolean).join(', '))}.</p>` : ''}${c.protection ? `<p>${typo(maj(c.protection))}.</p>` : ''}
        ${k.explication || oui ? `<p class="ch-cousins">${oui ? `<b>${DANS[k.statut]}.</b> ` : ''}${typo(k.explication || '')}</p>` : ''}${parent ? ligne(parent, `${html(lienDit(parent))}${filDe(parent)}`) : ''}
        <p class="ch-liens">${urlSure(c.site) ? `<a href="${html(c.site)}" target="_blank" rel="noopener noreferrer">Son site</a>` : ''}${!photos && urlSure(c.photo?.page) ? `<a href="${html(c.photo.page)}" target="_blank" rel="noopener noreferrer">Voir une photo</a>` : ''}<a href="https://www.openstreetmap.org/?mlat=${c.lat}&mlon=${c.lon}#map=16/${c.lat}/${c.lon}" target="_blank" rel="noopener noreferrer">Plan</a></p></div>
      <h3>Son histoire</h3><div class="ch-histoire">${String(c.histoire || '').split(/\n\s*\n/).filter(Boolean).map((p) => `<p>${typo(p)}</p>`).join('')}</div>
      ${c.arrivee || c.depart ? `<ol class="ch-pas">${c.arrivee ? `<li><b>Entré dans la famille</b><span>${typo(maj(c.arrivee))}</span></li>` : ''}${c.depart ? `<li><b>Sorti de la famille</b><span>${typo(maj(c.depart))}</span></li>` : ''}</ol>` : ''}
      ${mains ? `<h3>De main en main</h3>${passagesHtml(c)}` : ''}
      ${!gens.length ? '' : mains ? `<h3>Ceux de la famille <span>${gens.length}</span></h3>${gens.map((x) => rangQui(x, pr)).join('')}` : `<h3>De main en main <span>${gens.length}</span></h3><ol class="ch-pas ch-chaine">${gens.map((x) => `<li><b>${dates(x) || 'Date inconnue'}</b>${rangQui(x, pr)}</li>`).join('')}</ol>`}
      ${c.precision !== 'batiment' || c.confiance !== 'sure' || c.doutes ? `<div class="h-doutes">${c.confiance === 'possible' ? '<p>Le lien avec la famille reste à confirmer.</p>' : ''}${c.precision === 'commune' ? '<p>Placé au centre de la commune : la maison exacte n’est pas située.</p>' : ''}${c.doutes ? `<p>${typo(c.doutes)}</p>` : ''}</div>` : ''}
      ${src ? `<details><summary>Les sources</summary><ul class="h-sources">${src}</ul></details>` : ''}`;
  }
  const colonne = () => { const c = de1(choisi); return `<div class="ch-colonne">${c ? colonneUn(c) : colonneListe()}</div>`; };

  /* ---------- Entrer, choisir, sortir ---------- */

  const rafraichir = () => { peindre(); LaCarte.titrer(); LaCarte.majMaisons?.(); remplir(); contenu.scrollTop = 0; ecrire(); };
  function basculer(on) {
    monde.opt.maisons = on; choisi = survole = null; tri = 'tous';
    if (etat.vue === 'carte') { G().lieu = null; rafraichir(); LaCarte.redessiner(); }
  }
  // Chacun, et toutes ses maisons : celles qu'il a possédées ou reçues, puis habitées, puis où il est né, marié ou mort ; à rang égal, celles qu'on a en photo d'abord.
  // Aucune n'est écartée parce qu'un parent ou un enfant la montre déjà : la suite des générations doit se voir.
  const RANGS_LIEN = { propriétaire: 0, seigneurie: 0, héritage: 0, habite: 1, mariage: 2, naissance: 2, décès: 2 };
  let source, parPersonne = new Map();
  function index() {
    if (source !== VIES.maisons) {
      source = VIES.maisons; const rangs = new Map(), noter = (id, c, r) => { if (!id) return; const l = rangs.get(id) || rangs.set(id, new Map()).get(id); l.set(c, Math.min(r, l.get(c) ?? r)); };
      for (const c of liste()) { for (const x of c.personnes || []) noter(x.id, c, RANGS_LIEN[x.lien] ?? 1); for (const p of c.passages || []) for (const x of [...(p.de || []), ...(p.a || [])]) noter(x.id, c, 0); }
      parPersonne = new Map([...rangs].map(([id, l]) => [id, [...l].sort(([a, r], [b, t]) => r - t || !a.photos?.length - !b.photos?.length).map(([c]) => c)]));
    }
    return parPersonne;
  }
  const AUCUNE = [], toutes = (id) => index().get(id) || AUCUNE, pour = (id) => toutes(id)[0]; // pour : la principale
  // Sous l'éventail et dans la colonne : toutes les maisons des ancêtres, les plus proches d'abord.
  function desAncetres(moi) {
    if (!monde.opt.maisons) return ''; const A = ancetres(moi), vus = liste().filter((c) => c.lat != null).map((c) => ({ c, id: d3.least((c.personnes || []).filter((x) => x.id !== moi && A.has(x.id)), (x) => A.get(x.id))?.id })).filter((x) => x.id).sort((a, b) => A.get(a.id) - A.get(b.id));
    return vus.length ? `<details class="an-maisons"><summary>${vus.length > 1 ? `${nombre(vus.length)} maisons` : 'Une maison'} parmi ces ancêtres</summary><div class="ch-liste">${vus.map(rang).join('')}</div></details>` : '';
  }
  $('#stats').addEventListener('click', (e) => { const b = e.target.closest('.an-maisons [data-demeure]'); if (b) voir(b.dataset.demeure); });
  const de = (id) => liste().filter((c) => c.lat != null).flatMap((c) => (c.personnes || []).filter((x) => x.id === id).map((x) => ({ c, x })));
  const viserMaison = (id) => { if (survole === id) return; survole = id; monde.apercu = Boolean(id); LaCarte.majMaisons?.(); };
  // La même petite fiche au survol d’un repère et d’une vignette.
  const apercu = document.createElement('div'); apercu.className = 'apercu-maison'; apercu.hidden = true;
  function lier(b, c) {
    b.dataset.sansAstuce = ''; b.setAttribute('aria-label', b.liste ? `${b.liste.length} maisons` : c.nom);
    b.onpointerenter = b.onfocus = (e) => {
      if (e.pointerType === 'touch') return; window.PetitsGestes?.fermer();
      if (b.classList.contains('maison-r') && etat.vue === 'carte') viserMaison(c.id);
      const hote = b.closest('#scene, #ancetres, #carte, .cadre-eventail'), r = hote.getBoundingClientRect(), q = b.getBoundingClientRect();
      const p = c.photos?.[0], personnes = gensDe(c), lie = personnes.find((x) => x.id === b.personne) || personnes.find((x) => x.id === procheDe(c)) || personnes[0];
      const qui = lie ? `${html(nomComplet(lie.id))}${lie.role ? ` · ${html(lie.role)}` : ''}` : '', l = b.liste;
      apercu.innerHTML = l ? `<span>${html(nomComplet(b.personne))} · ${l.length} maisons</span>${l.map((x) => `<b>${html(x.nom)}</b>`).join('')}` : `${p?.fichier ? `<img alt="" src="${photoUrl(p, 'petit/')}">` : ''}<b>${html(c.nom)}</b><span>${qui}</span>`;
      hote.append(apercu); apercu.hidden = false; $('#bulle2').hidden = true; $('#bulle').hidden = true;
      const x = q.left - r.left, y = q.top - r.top, w = apercu.offsetWidth, h = apercu.offsetHeight;
      apercu.style.left = `${hote.scrollLeft + Math.max(6, Math.min(x - w / 2 + q.width / 2, r.width - w - 6))}px`;
      apercu.style.top = `${Math.max(4, y - h > 10 ? y - h - 8 : Math.min(r.height - h - 4, y + q.height + 8))}px`;
    };
    b.onpointerleave = b.onblur = () => { apercu.hidden = true; if (survole === c.id) viserMaison(null); };
    b.onclick = (e) => { e.stopPropagation(); apercu.hidden = true; viserMaison(null); if (b.liste) choisirParmi(b); else voir(c.id, { bouge: !b.classList.contains('maison-r') }); };
  }
  // Plusieurs maisons sous un seul rond : on choisit dans la liste.
  const choix = document.createElement('div'); choix.className = 'choix-maisons'; choix.setAttribute('role', 'dialog'); choix.hidden = true;
  const refermerChoix = () => { choix.hidden = true; };
  function choisirParmi(b) {
    const hote = b.closest('#scene, #ancetres, #carte, .cadre-eventail'), r = hote.getBoundingClientRect(), q = b.getBoundingClientRect(), id = b.personne;
    choix.setAttribute('aria-label', `Les maisons de ${nomComplet(id)}`);
    choix.innerHTML = `<p>${html(nomComplet(id))}</p><div class="ch-liste">${b.liste.map((c) => `<button type="button" class="ch-rang${tenu(c) ? ' tenu' : ''}" data-demeure="${html(c.id)}" style="--c:${couleurDe(id)}">${vig(c)}<span><b>${html(c.nom)}</b><small>${typo(roleEtDates(c, id))}</small></span></button>`).join('')}</div>`;
    hote.append(choix); choix.hidden = false;
    const w = choix.offsetWidth, h = choix.offsetHeight, x = q.left - r.left, y = q.top - r.top;
    choix.style.left = `${hote.scrollLeft + Math.max(6, Math.min(x - w / 2 + q.width / 2, r.width - w - 6))}px`;
    choix.style.top = `${Math.max(4, y + q.height + h + 8 < r.height ? y + q.height + 6 : Math.max(4, y - h - 6))}px`;
    $('button', choix).focus({ preventScroll: true });
  }
  choix.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('[data-demeure]'); if (b) { refermerChoix(); voir(b.dataset.demeure); } });
  for (const type of ['pointerdown', 'wheel']) { choix.addEventListener(type, (e) => e.stopPropagation()); document.addEventListener(type, (e) => { if (!choix.hidden && !choix.contains(e.target)) refermerChoix(); }, { capture: true, passive: true }); }
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !choix.hidden) { e.preventDefault(); e.stopImmediatePropagation(); refermerChoix(); } }, true);
  document.addEventListener('genealogie:affichage', refermerChoix); addEventListener('popstate', refermerChoix);
  // Les boutons suivent la toile. Ne les recréer que si la maison change.
  const couches = new WeakMap();
  function vignettes(hote, largeur, hauteur) {
    let z = couches.get(hote);
    if (!monde.opt.maisons) { if (z) { z.remove(); couches.delete(hote); apercu.hidden = true; refermerChoix(); } return null; }
    if (!z) { z = document.createElement('div'); z.className = 'vignettes-maisons'; hote.append(z); couches.set(hote, z); }
    z.style.width = `${largeur}px`; z.style.height = `${hauteur}px`; let i = 0;
    return {
      poser(c, x, y, d, alpha = 1, personne = null, l = null) { // l : toutes les siennes, quand ce rond les vaut toutes
        if (!c || d < 6 || x < 0 || y < 0 || x > largeur || y > hauteur) return;
        let b = z.children[i++];
        if (!b) { b = document.createElement('button'); b.type = 'button'; z.append(b); }
        b.personne = personne;
        b.liste = l; const marque = d < 12, plus = l && d >= 14 ? l.length - 1 : 0;
        if (b.maison !== c || b.classList.contains('marque') !== marque || b.plus !== plus) { b.maison = c; b.plus = plus; b.classList.toggle('marque', marque); b.innerHTML = `${marque ? `<i>${icone}</i>` : vig(c)}${plus ? `<em>+${plus}</em>` : ''}`; lier(b, c); }
        else if (b.getAttribute('aria-label') !== (l ? `${l.length} maisons` : c.nom)) b.setAttribute('aria-label', l ? `${l.length} maisons` : c.nom);
        b.style.transform = `translate(${x - d / 2}px,${y - d / 2}px)`; b.style.width = b.style.height = `${d}px`; b.style.opacity = alpha;
      },
      fin() { while (z.children.length > i) z.lastChild.remove(); },
    };
  }
  function boites() {
    if (!monde.opt.maisons || !G().map) return [];
    const map = G().map, r = map.getZoom() < 6 ? 11 : 15, out = [];
    for (const { c } of l) {
      const p = map.project([c.lon, c.lat]), b = reperes.get(c.id)?.getElement();
      out.push([p.x - r, p.y - r, p.x + r, p.y + r]);
      if (b?.classList.contains('nomme')) {
        const s = $('span', b), w = (s?.offsetWidth || (s?.textContent.length || 0) * 7) + 14;
        out.push([p.x + r - 2, p.y - 10, p.x + r + w, p.y + 10]);
      }
    }
    return out;
  }
  async function voir(id, { bouge = true } = {}) {
    if (!de1(id)) return; window.Terres?.fermer(false); survole = null; monde.opt.maisons = true; Affichage.suivre(); choisi = id; G().lieu = null; if (TRIS.find((t) => t[0] === tri)[2](de1(id)) === false) tri = 'tous'; etat.choisi = etat.nom = null; eclairer?.();
    if (etat.vue !== 'carte') { montrer('carte'); remplir(); ecrire(); for (let i = 0; i < 100 && !G().map; i++) await new Promise((ok) => setTimeout(ok, 50)); }
    rafraichir(); if (petit()) volet(true); const c = de1(id), map = G().map; if (!map || c.lat == null) return; const p = map.project([c.lon, c.lat]), m = LaCarte.marges();
    if (bouge || p.x < 40 || p.x > G().l - 60 || p.y < 90 || p.y > G().h - m.bottom || map.getZoom() < 6.5) map.flyTo({ center: [c.lon, c.lat], zoom: Math.max(bouge ? 9 : 7.5, map.getZoom()), padding: m, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1300, essential: true });
  }
  contenu.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
    if (x.demeure) voir(x.demeure); else if (x.chTri) { tri = x.chTri; peindre(); LaCarte.titrer(); remplir(); cadrer(); }
    else if (x.chVue != null) {
      const fig = b.closest('.ch-photo'), c = fig && de1(fig.dataset.chId), p = c?.photos?.[+x.chVue]; if (!p) return;
      const img = $('.ch-cadre img', fig), cap = $('.ch-credit', fig);
      img.src = photoUrl(p); img.width = p.largeur || 1200; img.height = p.hauteur || 800; img.alt = `${c.nom}${p.legende ? `, ${p.legende}` : ''}`;
      cap.innerHTML = creditHtml(p);
      fig.querySelectorAll('[data-ch-vue]').forEach((o, j) => o.setAttribute('aria-pressed', j === +x.chVue));
    }
  });

  contenu.addEventListener('pointerover', (e) => { if (e.pointerType !== 'mouse' || etat.vue !== 'carte') return; const b = e.target.closest('.ch-rang[data-demeure]'); if (b) viserMaison(b.dataset.demeure); });
  contenu.addEventListener('pointerout', (e) => { if (e.pointerType !== 'mouse' || etat.vue !== 'carte') return; if (e.target.closest('.ch-rang[data-demeure]') && !e.relatedTarget?.closest?.('.ch-rang[data-demeure]')) viserMaison(null); });

  // Dans la fiche d'une personne : toutes ses maisons, avec ce qu'elle y fut et quand.
  function bloc(id) {
    const s = toutes(id); if (!s.length) return '';
    return `<h3>${s.length > 1 ? 'Ses maisons de famille' : 'Sa maison de famille'}</h3><div class="ch-liste">${s.map((c) => `<button type="button" class="ch-rang${tenu(c) ? ' tenu' : ''}" data-demeure="${html(c.id)}" style="--c:${couleurDe(id)}">${vig(c)}<span><b>${html(c.nom)}</b><small>${typo(roleEtDates(c, id))}</small></span></button>`).join('')}</div>`;
  }
  function roleEtDates(c, id) {
    const l = (c.personnes || []).filter((x) => x.id === id);
    if (l.length) return l.map((x) => [maj(x.role || ''), /\d{4}/.test(x.role || '') ? '' : dates(x)].filter(Boolean).join(', ')).join(' · ');
    return (c.passages || []).filter((p) => [...(p.de || []), ...(p.a || [])].some((x) => x.id === id)).map((p) => [nomPassage[p.comment] || nomPassage.autre, annee(p.date)].filter(Boolean).join(' ')).join(' · ');
  }
  // Sur la page d'une famille : ses maisons, et les années où les siens les ont tenues.
  function famille(ids) {
    const S = new Set(ids), lu = [];
    for (const c of liste()) {
      const siens = (c.personnes || []).filter((x) => S.has(x.id)), debuts = siens.map((x) => x.debut ?? x.fin), fins = siens.map((x) => x.fin ?? x.debut); let la = siens.length > 0;
      for (const p of c.passages || []) { if ((p.a || []).some((x) => S.has(x.id))) { la = true; debuts.push(annee(p.date)); fins.push(annee(p.date)); } if ((p.de || []).some((x) => S.has(x.id))) { la = true; fins.push(annee(p.date)); } }
      if (la) lu.push({ c, a: d3.min(debuts.map(Number).filter(Boolean)), b: d3.max(fins.map(Number).filter(Boolean)), id: siens[0]?.id });
    }
    if (!lu.length) return '';
    return `<h3>${lu.length > 1 ? 'Les maisons de la famille' : 'La maison de la famille'}</h3><div class="ch-liste">${lu.sort((x, y) => (x.a || 9999) - (y.a || 9999)).map(({ c, a, b, id }) => `<button type="button" class="ch-rang${tenu(c) ? ' tenu' : ''}" data-demeure="${html(c.id)}" style="--c:${id ? couleurDe(id) : 'var(--texte)'}">${vig(c)}<span><b>${html(c.nom)}</b><small>${ouDe(c)}</small>${a ? `<small>${a === b ? `En ${a}` : `De ${a} à ${b}`}</small>` : ''}</span></button>`).join('')}</div>`;
  }

  return {
    ouvert: () => monde.opt.maisons, pour, toutes, famille, gens: () => [...index().keys()], desAncetres, de, court, boites, vignettes, choisi: () => choisi, active: () => { const id = survole || choisi; return monde.opt.maisons && id && l.some((x) => x.c.id === id) ? de1(id) : null; }, desurvoler: () => viserMaison(null), peindre, nommer, colonne, basculer, voir, bloc, cadrer, titre: () => [de1(choisi)?.nom || 'Maisons de famille', choisi ? de1(choisi).commune : pluriel(l.length, 'maison')],
    poser(id) { monde.opt.maisons = liste().length > 0; choisi = de1(id) ? id : null; survole = null; window.Affichage?.suivre(); }, quitter() { choisi = survole = null; },
    reculer() { if (!choisi) return false; choisi = survole = null; rafraichir(); return true; },
    cadre() { const c = de1(choisi); if (c) G().map.jumpTo({ center: [c.lon, c.lat], zoom: 10, padding: LaCarte.marges() }); else cadrer(0); },
  };
})();
