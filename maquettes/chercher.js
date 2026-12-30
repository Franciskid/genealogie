// La recherche : chaque réponse en dit assez pour ne pas confondre deux homonymes, et toutes se lisent en défilant.
// La recherche principale trouve aussi les noms de famille et les récits de la page Vies.
const PAQUET = 40; // les personnes s'ajoutent par paquets à mesure qu'on défile : des milliers de réponses restent instantanées

const PARTICULES = new Set(['d', 'de', 'du', 'des', 'la', 'le', 'les']);
const motsDe = (s) => plat(s).split(/\s+/).filter(Boolean);
// Les mots tapés, soulignés là où ils sont, avec ou sans accents.
function marquer(texte, mots) {
  const s = String(texte ?? ''), pos = []; let nu = '';
  for (let i = 0; i < s.length; i++) for (const c of plat(s[i])) { nu += c; pos.push(i); }
  // Un ou deux caractères ne se soulignent qu'en début de mot, et « de » ou « la » que devant un autre mot tapé.
  const vu = new Uint8Array(s.length), pleins = mots.filter((m) => !PARTICULES.has(m));
  for (const m of mots) for (let j = nu.indexOf(m); j >= 0; j = nu.indexOf(m, j + 1)) {
    if (m.length < 3 && /[a-z0-9]/.test(nu[j - 1] || '')) continue;
    if (PARTICULES.has(m) && pleins.length && !pleins.some((x) => nu.startsWith(x, j + m.length + (/[a-z0-9]/.test(nu[j + m.length] || '') ? 0 : 1)))) continue;
    for (let k = j; k < j + m.length; k++) vu[pos[k]] = 1;
  }
  let r = ''; for (let i = 0, j; i < s.length; i = j) { for (j = i + 1; j < s.length && vu[j] === vu[i];) j++; const t = html(s.slice(i, j)); r += vu[i] ? `<mark>${t}</mark>` : t; }
  return r;
}
// Le plus juste d'abord : les mots dans le nom, puis en début de mot, puis les plus jeunes.
function trouverGens(mots, garder = () => true) {
  const rang = ({ n }) => (!mots.every((m) => n.includes(m)) ? 2 : mots.every((m) => ` ${n}`.includes(` ${m}`)) ? 0 : 1);
  return indexe.filter((x) => mots.every((m) => x.t.includes(m)) && garder(x.p)).map((x) => [rang(x), x.p]).sort((a, b) => a[0] - b[0] || yDe(b[1]) - yDe(a[1])).map((x) => x[1]);
}
// Une famille répond quand chaque mot commence un des mots d'un de ses noms. Les particules ne suffisent pas à elles seules.
function trouverFamilles(mots) {
  if (!mots.some((m) => m.length > 1 && !PARTICULES.has(m))) return [];
  return [...parNom.keys()].filter((n) => chefDe(n) === n && maisonDe(n).some((x) => { const t = ` ${plat(x)}`; return mots.every((m) => t.includes(` ${m}`)); })).map((nom) => ({ nom, n: gensDuNom(nom).length })).sort((a, b) => b.n - a.n);
}
function trouverRecits(mots) {
  if (!mots.some((m) => m.length > 2)) return [];
  return VIES.recits.filter((r) => { const t = plat(`${r.titre} ${r.accroche} ${r.epoque || ''} ${(r.lieux || []).join(' ')}`); return mots.every((m) => t.includes(m)); });
}
function trouverMaisons(mots) {
  if (!mots.some((m) => m.length > 2)) return [];
  return (VIES.maisons || []).filter((c) => { const t = plat(`${c.nom} ${c.commune || ''}`); return c.lat != null && mots.every((m) => t.includes(m)); });
}

// « Fils (prénom inconnu) » : on le dit en retrait, ce n'est pas un prénom.
function prenomEcrit(p, mots = []) {
  const inconnu = p.prenom.match(/^(.*?)\s*\((prénom inconnu)\)$/i);
  if (inconnu) return `<i>${html(inconnu[1])}, ${inconnu[2]}</i>`;
  return p.prenom || p.surnom ? marquer(prenomAffiche(p), mots) : '<i>prénom inconnu</i>';
}
// De qui cette personne est l'enfant, ou avec qui elle a vécu : de quoi distinguer les homonymes.
function sesProches(p, mots = []) {
  const nom = (x) => { const q = P.get(x); return /prénom inconnu/i.test(q.prenom) || !q.prenom ? nomSeul(q.nom) || q.prenom || '?' : nomComplet(x); };
  const court = (x) => { const q = P.get(x); return q.prenom && !/prénom inconnu/i.test(q.prenom) && q.nom === p.nom ? q.prenom : nom(x); }; // le nom du père se répéterait
  const conjoints = p.unions.map((u) => conjointDe(u, p.id)).filter(Boolean), parents = p.parents.map(court);
  const de2 = (l) => { const t = l.join(' et '); return voyelle(t) ? `d’${t}` : `de ${t}`; };
  if (p.sexe === 'F' && conjoints.length) return marquer(`${p.unions.some((u) => u.annee || u.lieu) ? 'épouse' : 'conjointe'} ${de2([nom(conjoints.at(-1))])}`, mots);
  if (parents.length) return marquer(`${p.sexe === 'F' ? 'fille' : p.sexe === 'M' ? 'fils' : 'enfant'} ${de2(parents)}`, mots);
  return conjoints.length ? marquer(`${p.sexe === 'M' ? 'époux' : 'en couple avec'}${p.sexe === 'M' ? ` ${de2([nom(conjoints[0])])}` : ` ${nom(conjoints[0])}`}`, mots) : '';
}
function ligneReponse(p, mots, liens = true) {
  const id = p.id, l = liens && id !== etat.moi && lien(etat.moi, id), dates = annees(p).replace(/^†$/, '');
  const lieux = p.lieu || (p.lieuMort ? `† ${p.lieuMort}` : ''), infos = [Titres.doux(id), dates && marquer(dates, mots), lieux && marquer(lieux, mots)].filter(Boolean).join(' · ');
  // Quand le mot tapé n'est ni dans le nom ni dans le lieu, on montre ce qui a répondu.
  const ecrit = plat(`${p.prenom} ${p.surnom} ${p.nom} ${lieux} ${dates}`), autre = mots.some((m) => !ecrit.includes(m)) && [p.metier, p.celebre, p.prenoms, p.lieuMort].find((t) => t && mots.some((m) => !ecrit.includes(m) && plat(t).includes(m)));
  const qui = !liens ? '' : id === etat.moi ? dit('C’est vous', 'L’arbre part d’ici') : l ? maj(l.nom) : '';
  const proches = sesProches(p, mots), famille = [qui && `<span>${html(qui)}</span>`, proches && `<span>${qui ? proches : maj(proches)}</span>`].filter(Boolean).join(' · ');
  return `<button type="button" class="res" role="option" tabindex="-1" data-id="${html(id)}" style="--c:${couleurDe(id)}">${portrait(p, couleurDe(id))}<span class="res-t"><span class="res-nom">${p.nom ? `<b>${marquer(nomAffiche(p.nom), mots)}</b> ${prenomEcrit(p, mots)}` : `<b>${prenomEcrit(p, mots)}</b>`}</span>${infos ? `<span class="res-info">${infos}</span>` : ''}${autre ? `<span class="res-info">${marquer(autre, mots)}</span>` : ''}${famille ? `<span class="res-lien">${famille}</span>` : ''}</span></button>`;
}
function ligneFamille({ nom, n }, mots) {
  const autres = maisonDe(nom).slice(1), blason = armesDe(nom)[0];
  return `<button type="button" class="res res-famille" role="option" tabindex="-1" data-nom="${html(nom)}">${blason ? `<img class="res-ecu" src="${imageArmes(blason.fichier)}" alt="">` : '<svg class="res-ico" viewBox="0 0 20 20" aria-hidden="true"><circle cx="7.500" cy="7" r="3"/><circle cx="14" cy="8.500" r="2.200"/><path d="M2.500 16.500c.6-3 2.600-4.500 5-4.500s4.400 1.500 5 4.500M13.500 12.800c2 0 3.400 1.200 4 3.200"/></svg>'}<span class="res-t"><span class="res-nom">Famille <b>${marquer(nomAffiche(nom), mots)}</b></span><span class="res-info">${pluriel(n, 'personne')}${autres.length ? `, avec ${autres.slice(0, 2).map((x) => marquer(nomAffiche(x), mots)).join(', ')}${autres.length > 2 ? ' …' : ''}` : ''}</span></span></button>`;
}
const ligneRecit = (r, mots) => `<button type="button" class="res res-recit" role="option" tabindex="-1" data-recit="${html(r.id)}"><svg class="res-ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 5C8 3.500 5.500 3.300 3 3.500v12c2.500-.2 5 0 7 1.500 2-1.500 4.500-1.700 7-1.500v-12C14.500 3.300 12 3.500 10 5zM10 5v12"/></svg><span class="res-t"><span class="res-nom"><b>${marquer(r.titre, mots)}</b></span><span class="res-info">${[r.epoque, ...(r.lieux || []).slice(0, 2)].filter(Boolean).map((x) => marquer(x, mots)).join(' · ')}</span></span></button>`;
const ligneMaison = (c, mots) => `<button type="button" class="res res-recit" role="option" tabindex="-1" data-demeure="${html(c.id)}"><svg class="res-ico" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.500 13.500V7.600L8 3l5.500 4.600v5.900zM6.600 13.500V10.200h2.800v3.300M11.200 5.500V3.200h1.300v3.400"/></svg><span class="res-t"><span class="res-nom"><b>${marquer(c.nom, mots)}</b></span><span class="res-info">${[c.commune, c.departement].filter(Boolean).map((x) => marquer(x, mots)).join(', ')}</span></span></button>`;

let numeroZone = 0;
// Toucher ailleurs referme la liste ouverte.
document.addEventListener('pointerdown', (e) => { for (const z of document.querySelectorAll('.reponses:not([hidden])')) if (!z.contains(e.target) && e.target !== z.champ && !e.target.closest?.('.menu,.voile-menu,#gestes-nom')) z.fermer(); });
// familles : proposer aussi les noms ; premiers : ceux qu'on met en tête ; prendreNom : que faire du nom choisi.
function completer(champ, zone, choix, garder = () => true, { familles: avecNoms = champ.id === 'q', premiers = null, prendreNom = (nom) => nommer(nom) } = {}) {
  const principal = champ.id === 'q', sansLien = champ.id === 'q-qui', prefixe = `r${++numeroZone}-`;
  let actif = 0, mots = [], gens = [], faits = 0, n = 0, tout = {}; // tout : les groupes dépliés (familles, récits)
  const dit2 = document.createElement('span'); dit2.className = 'vh'; dit2.setAttribute('aria-live', 'polite'); champ.parentNode.append(dit2);
  zone.id ||= `${prefixe}liste`; zone.classList.add('reponses'); zone.setAttribute('role', 'listbox'); zone.setAttribute('aria-label', 'Réponses'); zone.tabIndex = -1;
  champ.setAttribute('role', 'combobox'); champ.setAttribute('aria-controls', zone.id); champ.setAttribute('aria-autocomplete', 'list'); champ.setAttribute('aria-expanded', 'false');
  const options = () => $$('[role="option"]', zone);
  const gestes = () => (principal ? window.PetitsGestes : null), cibleRang = (b) => (b?.dataset.id ? { cle: `r${b.dataset.id}`, id: b.dataset.id, sur: 'rang', el: b, liste: zone, champ, fini: () => { champ.value = ''; champ.blur(); fermer(); } } : null);
  const fermer = () => { gestes()?.fermer(); zone.hidden = true; champ.setAttribute('aria-expanded', 'false'); champ.removeAttribute('aria-activedescendant'); };
  const viser = (i, voir = true) => {
    const o = options(); if (!o.length) return; actif = Math.max(0, Math.min(i, o.length - 1));
    o.forEach((x, j) => x.setAttribute('aria-selected', j === actif)); champ.setAttribute('aria-activedescendant', o[actif].id);
    if (voir) { const x = o[actif], haut = $('.res-compte', zone)?.offsetHeight || 0; if (x.offsetTop < zone.scrollTop + haut) zone.scrollTop = actif ? x.offsetTop - haut - 4 : 0; else if (x.offsetTop + x.offsetHeight > zone.scrollTop + zone.clientHeight) zone.scrollTop = x.offsetTop + x.offsetHeight - zone.clientHeight + 6; }
  };
  const nommerOptions = () => options().forEach((b) => { b.id ||= `${prefixe}${n++}`; if (!b.hasAttribute('aria-selected')) b.setAttribute('aria-selected', 'false'); });
  const suite = (nombre2 = PAQUET) => { // le paquet suivant de personnes
    const g = $('[data-groupe="gens"]', zone); if (!g || faits >= gens.length) return;
    g.insertAdjacentHTML('beforeend', gens.slice(faits, faits + nombre2).map((p) => ligneReponse(p, mots, !sansLien)).join('')); faits = Math.min(gens.length, faits + nombre2); nommerOptions();
  };
  const groupe = (cle, titre, corps) => (corps ? `<div role="group" aria-labelledby="${prefixe}${cle}" data-groupe="${cle}">${titre ? `<div class="res-titre" id="${prefixe}${cle}" role="presentation">${titre}</div>` : `<span class="vh" id="${prefixe}${cle}">Personnes</span>`}${corps}</div>` : '');
  const bouton = (cle, reste, quoi) => (reste > 0 ? `<button type="button" class="res-plus" role="option" tabindex="-1" data-deplier="${cle}">${reste > 1 ? `${reste} autres ${quoi}s` : `Un${quoi === 'récit' ? '' : 'e'} autre ${quoi}`}</button>` : '');
  const peindre = () => {
    gestes()?.fermer(); mots = motsDe(champ.value); if (!mots.length) { fermer(); dit2.textContent = ''; return; }
    gens = trouverGens(mots, garder); if (premiers) gens = [...gens.filter(premiers), ...gens.filter((p) => !premiers(p))]; faits = 0; n = 0; actif = 0;
    const familles = avecNoms ? trouverFamilles(mots) : [], recits = principal ? trouverRecits(mots) : [], maisons = principal ? trouverMaisons(mots) : [], nc = tout.maisons ? maisons.length : 2, nf = tout.familles ? familles.length : 3, nr = tout.recits ? recits.length : 2;
    const compte = [gens.length ? pluriel(gens.length, 'personne') : '', familles.length ? pluriel(familles.length, 'famille') : '', recits.length ? pluriel(recits.length, 'récit') : '', maisons.length ? pluriel(maisons.length, 'maison') : ''].filter(Boolean).join(', ');
    zone.innerHTML = compte ? `<div class="res-compte" role="presentation">${compte}</div>${groupe('familles', 'Familles', familles.slice(0, nf).map((f) => ligneFamille(f, mots)).join('') + bouton('familles', familles.length - nf, 'famille'))}${groupe('maisons', 'Maisons de famille', maisons.slice(0, nc).map((c) => ligneMaison(c, mots)).join('') + bouton('maisons', maisons.length - nc, 'maison'))}${groupe('recits', 'Récits', recits.slice(0, nr).map((r) => ligneRecit(r, mots)).join('') + bouton('recits', recits.length - nr, 'récit'))}${gens.length ? `<div role="group" aria-labelledby="${prefixe}gens" data-groupe="gens">${familles.length || recits.length || maisons.length ? `<div class="res-titre" id="${prefixe}gens" role="presentation">Personnes</div>` : `<span class="vh" id="${prefixe}gens">Personnes</span>`}</div>` : ''}`
      : '<p>Personne à ce nom. Essayez un prénom, une ville ou une année.</p>';
    zone.hidden = false; champ.setAttribute('aria-expanded', 'true'); zone.scrollTop = 0; nommerOptions(); suite(); viser(0, false); dit2.textContent = compte || 'Aucune réponse';
  };
  const prendre = (b) => {
    const x = b.dataset;
    if (x.deplier) { tout[x.deplier] = true; const i = actif; peindre(); viser(i); return; }
    fermer();
    if (x.id) { choix(x.id); return; }
    champ.value = ''; champ.blur();
    if (x.nom) prendreNom(x.nom); else if (x.recit) montrerVies(x.recit); else if (x.demeure) Maisons.voir(x.demeure);
  };
  champ.addEventListener('input', () => { tout = {}; peindre(); });
  champ.addEventListener('focus', () => { champ.select(); if (TACTILE.matches && champ.closest('.page,.phrase')) setTimeout(() => champ.scrollIntoView({ block: 'start', behavior: 'smooth' }), 250); if (principal && champ.value) peindre(); }); // les réponses s'ouvrent dessous, au-dessus du clavier
  champ.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (!zone.hidden) { fermer(); e.preventDefault(); } return; } // un second Échap vide le champ
    if (zone.hidden) { if (e.key === 'ArrowDown' && champ.value) { e.preventDefault(); peindre(); } return; }
    if (e.key === 'Tab' && !e.shiftKey && gestes()?.prendre(champ, cibleRang(options()[actif]))) { e.preventDefault(); return; }
    const pas = { ArrowDown: 1, ArrowUp: -1, PageDown: 6, PageUp: -6 }[e.key];
    if (pas) {
      e.preventDefault(); let o = options(); if (!o.length) return;
      if (actif + pas >= o.length - 2) suite();
      if (actif === 0 && pas < 0) suite(gens.length);
      o = options(); viser(actif === 0 && pas === -1 ? o.length - 1 : actif === o.length - 1 && pas === 1 ? 0 : actif + pas);
      const c = cibleRang(options()[actif]); if (c) gestes()?.montrer(c); else gestes()?.fermer();
    }
    if (e.key === 'Enter') { e.preventDefault(); const o = options()[actif]; if (o) prendre(o); }
  });
  zone.addEventListener('scroll', () => { if (zone.scrollTop + zone.clientHeight > zone.scrollHeight - 400) suite(); }, { passive: true });
  // La liste reste tant qu'on y est : sa barre de défilement, son menu, ou un téléphone dont on a rangé le clavier pour mieux lire.
  const quitter = (e) => setTimeout(() => { const a = document.activeElement; if (a === champ || zone.contains(a) || a?.closest?.('.menu, #gestes-nom') || (TACTILE.matches && !e.relatedTarget)) return; fermer(); }, 160);
  champ.addEventListener('blur', quitter); zone.addEventListener('focusout', quitter);
  Object.assign(zone, { champ, fermer });
  zone.addEventListener('mousedown', (e) => { if (e.target !== zone) e.preventDefault(); });
  zone.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') gestes()?.viser(cibleRang(e.target.closest('.res')), e); }); zone.addEventListener('pointerleave', () => gestes()?.viser(null));
  zone.addEventListener('click', (e) => { const b = e.target.closest('[role="option"]'); if (b) { e.stopPropagation(); prendre(b); } });
}
