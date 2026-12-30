// Le clic droit, l'appui long ou la touche Menu : les actions de ce qu'on vise, comme dans une vraie application.
// Le menu du navigateur reste dans les champs, sur un texte sélectionné, sur les liens sortants et avec Maj + clic droit.
//
// Ajouter des actions depuis un autre fichier :
//   ajouterActions('personne', ({ id }) => [{ groupe: 'modifier', texte: 'Corriger la fiche', icone: 'crayon', faire: () => … }]);
// Sortes : personne, nom, union, marque, recit, preuve, photo, lieu, lien, filtre, toile (le fond de l'arbre), page.
// Une action : groupe, texte, icone (clé d'ICONES ou tracé SVG 16×16), raccourci, faire, si (booléen ou fonction),
// sous (liste d'actions : un sous-menu), plus (vrai : rangée sous « Plus »).
const ACTIONS = new Map();
const ajouterActions = (sorte, fabrique) => { if (!ACTIONS.has(sorte)) ACTIONS.set(sorte, []); ACTIONS.get(sorte).push(fabrique); };
const ORDRE_GROUPES = ['selection', 'ouvrir', 'vue', 'carte', 'montrer', 'marquer', 'modifier', 'copier', 'plus'];

const ICONES = {
  fiche: 'M2.500 3.500h11v9h-11zM5.500 9.800c.3-1 .9-1.5 1.7-1.500s1.400.5 1.7 1.500M7.200 6.100a1 1 0 1 0 0 .01M10.500 6.500h1M10.500 8.500h1',
  centrer: 'M8 4.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 1 0 0-7M8 1.500v2M8 12.500v2M1.500 8h2M12.500 8h2',
  oeil: 'M1.500 8S3.900 3.800 8 3.800 14.500 8 14.500 8 12.100 12.200 8 12.200 1.500 8 1.500 8zM8 6.200a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 1 0 0-3.600',
  lien: 'M4 2.500a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 1 0 0-3.600M12 9.900a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 1 0 0-3.600M4 6.100V8.500h8v1.400',
  filtre: 'M2 3.500h12L9.500 8.800v4.200l-3-1.500V8.800z',
  masquer: 'M2.500 2.500l11 11M6.300 4.100C6.800 3.900 7.400 3.800 8 3.800c4.100 0 6.500 4.200 6.500 4.200s-.6 1.100-1.800 2.200M10.500 11.600c-.7.4-1.6.6-2.500.6C3.900 12.200 1.500 8 1.500 8s.8-1.500 2.400-2.700',
  surligner: 'M3 13.500h10M5 8.500l5.500-5.800 2.700 2.600-5.6 5.700-3 .2zM9 4.300l2.700 2.600',
  copier: 'M5.500 5.500h8v8h-8zM10.500 5.500v-3h-8v8h3',
  plus: 'M3.500 8h.01M8 8h.01M12.500 8h.01',
  chiffres: 'M3 13.500V9M8 13.500V3M13 13.500V6.500',
  famille: 'M6 3.500a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 1 0 0-4.400M2 13c.4-2.400 2-3.600 4-3.600s3.6 1.200 4 3.600M10.500 4.200a1.900 1.900 0 0 1 0 3.500M11.500 9.700c1.400.3 2.2 1.500 2.500 3.300',
  livre: 'M8 4C6.800 2.800 4.800 2.700 2.500 2.800v9.700c2.2-.2 4.1 0 5.5 1.200 1.400-1.200 3.3-1.4 5.500-1.200V2.800C11.200 2.700 9.200 2.800 8 4zM8 4v9.500',
  document: 'M4 1.800h5.500L12.500 5v9.200H4zM9.500 1.800V5h3M6 8h4.500M6 10.500h4.500',
  image: 'M2.500 3h11v10h-11zM2.800 11l3.200-3 2.500 2.3 2-1.800 2.800 2.6M10.5 5.800h.01',
  lieu: 'M8 14.500S3.500 10 3.500 6.500a4.500 4.500 0 0 1 9 0C12.500 10 8 14.500 8 14.500zM8 5a1.6 1.6 0 1 0 0 3.2A1.6 1.6 0 1 0 8 5',
  dehors: 'M9.500 2.500h4v4M13.500 2.500 8 8M11.500 9v4.500h-9v-9H7',
  telecharger: 'M8 2v8M4.8 7 8 10.200 11.200 7M3 13.500h10',
  web: 'M6.800 9.200a2.600 2.600 0 0 0 3.700 0l2.100-2.100a2.600 2.600 0 0 0-3.7-3.700l-1 1M9.200 6.800a2.600 2.600 0 0 0-3.7 0L3.400 8.900a2.600 2.600 0 0 0 3.700 3.700l1-1',
  avant: 'M13 8H3.500M7.500 3.500 3 8l4.500 4.500', apres: 'M3 8h9.500M8.500 3.500 13 8l-4.500 4.500',
  cadre: 'M2.500 6V2.500H6M10 2.500h3.500V6M13.500 10v3.500H10M6 13.500H2.500V10',
  depart: 'M2.500 7.500 8 2.800l5.500 4.700M4 6.500v7h8v-7',
  theme: 'M8 2.500a5.500 5.500 0 1 0 0 11 5.500 5.500 0 1 0 0-11M8 2.500v11',
  reglages: 'M2 5h6M12 5h2M2 11h2M8 11h6M10 3.200v3.6M6 9.200v3.6',
  retirer: 'm4 4 8 8M12 4l-8 8', tout: 'M2.500 4.500h11M2.500 8h11M2.500 11.500h11',
};
const icone = (i) => `<svg viewBox="0 0 16 16" aria-hidden="true">${i ? `<path d="${ICONES[i] || i}"/>` : ''}</svg>`;

/* ---------- Ce qu'on vise ---------- */

const CIBLES = '[data-puce],[data-piece],[data-doc],[data-id],[data-branche],[data-suivre],[data-lieu],[data-recit],[data-lire],[data-nom],[data-seul],[data-maison],[data-voir],[data-ouvrir],[data-raconter],[data-carte],.armes img,aside .qui,#stats .entete h2,.recit,.noms>li,nav a,#b-accueil';
// La cible sous le pointeur, sur la carte dessinée comme dans la page. x et y : en pixels de la fenêtre.
function cibleSous(el, x, y, doigt = false) {
  if (!el?.closest || !monde.d) return null;
  if (el.id === 'toile') {
    const r = el.getBoundingClientRect(), px = x - r.left, py = y - r.top, q = monde.trouver(px, py, doigt ? 16 : 5, !doigt);
    if (q?.marque) return { sorte: 'marque', marque: q.marque };
    if (q?.id) return { sorte: 'personne', id: q.id, sur: 'toile' };
    if (q?.nom) return { sorte: 'nom', nom: q.nom, sur: 'toile' };
    const l = monde.trouverLien(px, py, doigt ? 14 : 6); return l ? { sorte: 'union', lien: l, u: l.u, sur: 'toile' } : { sorte: 'toile', sur: 'toile' };
  }
  if (el.closest('#fond-carte')) return LaCarte.cible(x, y, doigt);
  if (el.id === 'eventail' || (PageAncetres.toile() && el.closest?.('.eventail'))) return Ancetres.cible(x, y);
  const lienAdmin = el.closest('#admin a[data-p]'); if (lienAdmin) return { sorte: 'lien', el: lienAdmin, url: lienAdmin.href };
  const grande = el.closest('aside .qui > img.portrait'); if (grande && etat.choisi) return { sorte: 'photo', id: etat.choisi, src: grande.currentSrc || grande.src };
  const b = el.closest(CIBLES), page = { sorte: 'page' };
  if (!b) return el.closest('header,#vues,.volet,.menu') ? null : page;
  const v = b.dataset, pers = (id) => (P.has(id) ? { sorte: 'personne', id, el: b } : page), nom = (n) => (parNom.has(n) ? { sorte: 'nom', nom: n, seul: 'seul' in v, el: b } : page), recit = (id) => (VIES.recits.some((r) => r.id === id) ? { sorte: 'recit', id, el: b } : page);
  if (v.puce) return { sorte: 'filtre', jeton: v.puce, sans: 'sans' in v };
  if (v.piece || v.doc) return { sorte: 'preuve', piece: v.piece || v.doc };
  if (v.id) return pers(v.id);
  if (v.branche || v.suivre) return pers(v.branche || v.suivre);
  if (v.lieu) return { sorte: 'lieu', lieu: v.lieu, el: b };
  if (v.recit || v.lire) return recit(v.recit || v.lire);
  const n = v.nom || v.seul || v.maison || v.voir || v.ouvrir || v.raconter || v.carte; if (n) return nom(n);
  if (b.matches('.armes img')) return { sorte: 'photo', src: b.src };
  if (b.matches('aside .qui')) return etat.choisi ? pers(etat.choisi) : etat.nom ? nom(chefDe(etat.nom)) : page;
  if (b.matches('#stats .entete h2')) return pers(etat.moi);
  if (b.matches('.recit')) return recit(b.id.slice(6));
  if (b.matches('.noms>li')) return nom($('.rang', b)?.dataset.ouvrir);
  if (b.matches('a')) return { sorte: 'lien', el: b, url: b.href };
  return page;
}

/* ---------- Les actions ---------- */

async function copier(texte, dit3 = 'Copié') {
  try { await navigator.clipboard.writeText(texte); } catch { const z = document.createElement('textarea'); z.value = texte; document.body.append(z); z.select(); const ok = document.execCommand('copy'); z.remove(); if (!ok) return signaler('La copie a échoué'); }
  signaler(dit3);
}
function signaler(texte) { // un mot en bas de l'écran, le temps de le lire
  let z = $('#avis'); if (!z) { z = document.createElement('div'); z.id = 'avis'; z.setAttribute('role', 'status'); document.body.append(z); }
  z.textContent = texte; z.classList.add('la'); clearTimeout(signaler.t); signaler.t = setTimeout(() => z.classList.remove('la'), 1800);
}
const lienVers = (chemin) => `${location.origin}${chemin}${etat.moi ? `${chemin.includes('?') ? '&' : '?'}depuis=${encodeURIComponent(etat.moi)}` : ''}`; // chez un autre, « moi » est quelqu’un d’autre
const COPIER_VUE = { groupe: 'copier', texte: 'Copier le lien de cette vue', icone: 'web', faire: () => copierLienVue() };
const nomEntier = (p) => [p.prenom, p.nom].filter(Boolean).join(' ') || p.id;
function centrerSur(id) {
  if (etat.vue !== 'arbre') { allerVoir('arbre', id); return; }
  if (!monde.d.pos.has(id)) rendreVisibles([id]);
  PASSE.touche = true; monde.vers([id], 700, 1.1, id); noter();
}
const surlignerNom = (nom) => surligner(`n.${chefDe(nom)}`, `Famille ${nomAffiche(chefDe(nom))}`, gensDuNom(chefDe(nom)).map((p) => p.id));

ajouterActions('personne', ({ id, sur }) => {
  const p = P.get(id), moi = id === etat.moi, parents = p.parents.length, enfants = enfantsDe(id).length, l = !moi && lien(etat.moi, id), nom = p.nom && nomSeul(p.nom);
  return [
    { groupe: 'ouvrir', texte: 'Ouvrir la fiche', icone: 'fiche', raccourci: '↵', faire: () => { choisir(id, { suivre: false }); if (petit()) volet(true); } },
    { groupe: 'ouvrir', texte: etat.vue === 'arbre' ? 'Centrer' : 'Voir sur l’arbre', icone: 'centrer', raccourci: 'C', faire: () => centrerSur(id) },
    { groupe: 'ouvrir', texte: 'Voir la famille depuis ici', icone: 'oeil', raccourci: 'V', si: !moi, faire: () => regarderDepuis(id) },
    { groupe: 'ouvrir', texte: estMoi() ? 'Lien avec moi' : `Lien avec ${prenomDe(etat.moi)}`, icone: 'lien', raccourci: 'L', si: etat.moi && !moi, faire: () => montrerLien(etat.moi, id) },
    { groupe: 'montrer', texte: 'N’afficher que', icone: 'filtre', si: parents || enfants, sous: [
      { texte: 'Ses descendants', raccourci: 'D', si: enfants, faire: () => montrerSeulement('d', id) },
      { texte: 'Ses ancêtres', raccourci: 'A', si: parents, faire: () => montrerSeulement('a', id) },
      { texte: 'Ses ancêtres et descendants', si: parents && enfants, faire: () => montrerSeulement('ad', id) },
      { texte: 'Sa branche', si: parents, faire: () => montrerSeulement('b', id) }] },
    { groupe: 'montrer', texte: 'Masquer', icone: 'masquer', si: !moi, sous: [
      { texte: 'Ses ancêtres', si: parents, faire: () => masquer('a', id) },
      { texte: 'Ses descendants', si: enfants, faire: () => masquer('d', id) },
      { texte: 'Toute sa branche', faire: () => masquer('b', id) }] },
    { groupe: 'marquer', texte: surligne(`p.${id}`) ? 'Retirer le surlignage' : 'Surligner', icone: 'surligner', raccourci: 'S', faire: () => surligner(`p.${id}`, nomComplet(id), [id]) },
    { groupe: 'copier', texte: 'Copier le nom', icone: 'copier', raccourci: `${CMD}C`, faire: () => copier(nomEntier(p), 'Nom copié') },
    COPIER_VUE,
    { plus: true, groupe: 'marquer', texte: `${surligne(`c.${etat.moi}.${id}`) ? 'Retirer le' : 'Surligner le'} chemin jusqu’à ${estMoi() ? 'moi' : prenomDe(etat.moi)}`, icone: 'surligner', si: l, faire: () => surligner(`c.${etat.moi}.${id}`, `Chemin jusqu’à ${nomComplet(id)}`, [...tracer(id)]) },
    { plus: true, groupe: 'marquer', texte: `Surligner tous les ${nom}`, icone: 'famille', si: nom && gensDuNom(p.nom).length > 1, faire: () => surlignerNom(p.nom) },
    { plus: true, groupe: 'ouvrir', texte: `La famille ${nom}`, icone: 'famille', si: nom, faire: () => nommer(p.nom) },
    { plus: true, groupe: 'ouvrir', texte: 'Comparer avec…', icone: 'lien', faire: () => { montrerLien(id, null); $('#l2')?.focus(); } },
    { plus: true, groupe: 'montrer', texte: 'Chiffres de sa branche', icone: 'chiffres', si: parents || enfants, faire: () => ouvrirChiffres(id) },
    { plus: true, groupe: 'copier', texte: 'Copier le lien de la fiche', icone: 'web', faire: () => copier(lienVers(`/personne/${encodeURIComponent(id)}`), 'Lien copié') },
  ];
});

ajouterActions('nom', ({ nom, seul }) => {
  const n = seul ? nom : chefDe(nom), ecrit = nomAffiche(n), gens = gensDuNom(n, seul), sorte = seul ? 'seul' : 'nom';
  return [
    { groupe: 'ouvrir', texte: 'Ouvrir la famille', icone: 'famille', raccourci: '↵', faire: () => nommer(n, seul) },
    { groupe: 'ouvrir', texte: 'Histoire du nom', icone: 'livre', si: Boolean(ficheDe(n)), faire: () => { nommer(n, seul, n); if (petit()) volet(true); } },
    { groupe: 'ouvrir', texte: 'Dans la page Familles', icone: 'tout', faire: () => { filtreNoms = ''; nomOuvert = chefDe(n); montrerNoms(); $(`#noms [data-ouvrir="${CSS.escape(nomOuvert)}"]`)?.scrollIntoView({ block: 'center' }); } },
    { groupe: 'montrer', texte: 'N’afficher que cette famille', icone: 'filtre', raccourci: 'F', faire: () => montrerSeulement(sorte, n) },
    { groupe: 'montrer', texte: 'Masquer cette famille', icone: 'masquer', faire: () => masquer('nom', n) },
    { groupe: 'marquer', texte: surligne(`n.${chefDe(n)}`) ? 'Retirer le surlignage' : 'Surligner la famille', icone: 'surligner', raccourci: 'S', faire: () => surlignerNom(n) },
    { groupe: 'montrer', texte: 'Chiffres de la famille', icone: 'chiffres', faire: () => ouvrirChiffres(null, { titre: `Famille ${ecrit}`, ids: new Set(gens.map((p) => p.id)), seulement: () => montrerSeulement(sorte, n) }) },
    { groupe: 'copier', texte: 'Copier le nom', icone: 'copier', raccourci: `${CMD}C`, faire: () => copier(n, 'Nom copié') },
    { groupe: 'copier', texte: 'Copier le lien', icone: 'web', faire: () => copier(lienVers(`/nom/${encodeURIComponent(n)}`), 'Lien copié') },
  ];
});

ajouterActions('union', ({ u, lien: l }) => {
  const parents = [u.pere, u.mere].filter((x) => x && P.has(x)), tete = parents[0], les = parents.length > 1 ? 'leurs' : 'ses';
  const descendants = () => new Set(u.enfants.flatMap((e) => [...gensDescendants(e)]).concat(parents));
  return [
    { groupe: 'ouvrir', texte: parents.length > 1 ? 'Centrer sur le couple' : 'Centrer sur la fratrie', icone: 'centrer', faire: () => { PASSE.touche = true; monde.vers([...(l?.ps || parents), ...u.enfants].filter((x) => monde.d.pos.has(x)), 700, 1.05); noter(); } },
    ...parents.map((x) => ({ groupe: 'ouvrir', texte: `Ouvrir la fiche ${voyelle(prenomDe(x)) ? 'd’' : 'de '}${prenomDe(x)}`, icone: 'fiche', faire: () => choisir(x, { suivre: false }) })),
    { groupe: 'montrer', texte: `N’afficher que ${les} descendants`, icone: 'filtre', si: tete && u.enfants.length, faire: () => montrerSeulement('d', tete) },
    { groupe: 'montrer', texte: `Masquer ${les} descendants`, icone: 'masquer', si: tete && u.enfants.length, faire: () => masquer('d', tete) },
    { groupe: 'marquer', texte: `Surligner ${les} descendants`, icone: 'surligner', si: u.enfants.length, faire: () => surligner(`u.${u.id}`, `Descendants ${de(parents.map(nomComplet).join(' et ') || 'cette fratrie')}`, [...descendants()]) },
    { groupe: 'montrer', texte: `Chiffres de ${les} descendants`, icone: 'chiffres', si: u.enfants.length, faire: () => ouvrirChiffres(null, { titre: `Descendants ${de(parents.map(nomComplet).join(' et ') || 'cette fratrie')}`, ids: descendants(), seulement: tete && (() => montrerSeulement('d', tete)) }) },
    { groupe: 'copier', texte: 'Copier les noms', icone: 'copier', si: parents.length, faire: () => copier(parents.map((x) => nomEntier(P.get(x))).join(' et '), 'Noms copiés') },
  ];
});

ajouterActions('marque', ({ marque: m }) => [
  { groupe: 'ouvrir', texte: m.celebres ? 'Les amener sur l’arbre' : m.type === 'ailleurs' ? 'Y aller' : 'Les montrer', icone: 'centrer', raccourci: '↵', faire: () => (m.celebres ? venirCelebres : suivreMarque)(m) },
]);

ajouterActions('recit', ({ id }) => {
  const r = VIES.recits.find((x) => x.id === id), ids = r.personnes.map((x) => x.id);
  return [
    { groupe: 'ouvrir', texte: 'Lire le récit', icone: 'livre', raccourci: '↵', faire: () => montrerVies(id) },
    { groupe: 'montrer', texte: 'N’afficher que ces personnes', icone: 'filtre', faire: () => montrerSeulement('recit', id) },
    { groupe: 'marquer', texte: surligne(`r.${id}`) ? 'Retirer le surlignage' : 'Surligner ces personnes', icone: 'surligner', raccourci: 'S', faire: () => surligner(`r.${id}`, r.titre, ids) },
    { groupe: 'copier', texte: 'Copier le titre', icone: 'copier', faire: () => copier(r.titre, 'Titre copié') },
    { groupe: 'copier', texte: 'Copier le lien', icone: 'web', faire: () => copier(lienVers(`/vies/recit/${encodeURIComponent(id)}`), 'Lien copié') },
  ];
});

ajouterActions('preuve', ({ piece }) => {
  const e = parFiche.get(piece); if (!e) return [];
  const gens = gensDeLaPiece(detailDe(e) || e), fichier = e.fichier && `/donnees/sources/${encodeURIComponent(e.fichier)}`;
  return [
    { groupe: 'ouvrir', texte: 'Ouvrir le document', icone: 'document', raccourci: '↵', faire: () => ouvrirPiece(piece) },
    { groupe: 'ouvrir', texte: 'Voir l’original en ligne', icone: 'dehors', si: /^https?:/.test(e.url || ''), faire: () => window.open(e.url, '_blank', 'noopener,noreferrer') },
    { groupe: 'ouvrir', texte: 'Enregistrer la copie', icone: 'telecharger', si: Boolean(fichier) && !/\.html$/.test(e.fichier), faire: () => enregistrer(fichier, e.fichier) },
    { groupe: 'marquer', texte: surligne(`d.${piece}`) ? 'Retirer le surlignage' : 'Surligner les personnes citées', icone: 'surligner', si: gens.length, faire: () => surligner(`d.${piece}`, titrePiece(e), gens) },
    { groupe: 'copier', texte: 'Copier la référence', icone: 'copier', faire: () => copier(`${titrePiece(e)} (${e.id}${e.url ? `, ${e.url}` : ''})`, 'Référence copiée') },
    { groupe: 'copier', texte: 'Copier l’adresse de l’original', icone: 'web', si: Boolean(e.url), faire: () => copier(e.url, 'Adresse copiée') },
  ];
});
function enregistrer(adresse2, nom) { const a = document.createElement('a'); a.href = adresse2; a.download = nom; document.body.append(a); a.click(); a.remove(); }

ajouterActions('photo', ({ id, src }) => [
  { groupe: 'ouvrir', texte: 'Agrandir', icone: 'image', raccourci: '↵', faire: () => agrandir(src, id ? nomComplet(id) : 'Armoiries') },
  { groupe: 'ouvrir', texte: 'Enregistrer l’image', icone: 'telecharger', faire: () => enregistrer(src, decodeURIComponent(src.split('/').pop())) },
  { groupe: 'ouvrir', texte: 'Centrer sur cette personne', icone: 'centrer', si: Boolean(id), faire: () => centrerSur(id) },
  { groupe: 'marquer', texte: id && surligne(`p.${id}`) ? 'Retirer le surlignage' : 'Surligner', icone: 'surligner', si: Boolean(id), faire: () => surligner(`p.${id}`, nomComplet(id), [id]) },
]);
function agrandir(src, titre) {
  const v = $('#visionneuse'); v.innerHTML = `<header><div><h2>${html(titre)}</h2></div><div class="actions"><button type="button" class="croix" data-clore aria-label="Fermer">×</button></div></header><div class="corps seule"><div class="document"><img src="${html(src)}" alt="${html(titre)}"></div></div>`;
  if (!v.open) v.showModal();
}

ajouterActions('lieu', ({ lieu }) => {
  const ids = () => ensemble(`lieu.${lieu}`);
  return [
    { groupe: 'ouvrir', texte: 'Repérer les gens de ce lieu', icone: 'lieu', faire: () => { choixFiltres.clear(); texteFiltre = lieu; appliquerFiltres(); voirReperes(); } },
    { groupe: 'montrer', texte: 'N’afficher que les gens de ce lieu', icone: 'filtre', faire: () => montrerSeulement('lieu', lieu) },
    { groupe: 'marquer', texte: surligne(`l.${lieu}`) ? 'Retirer le surlignage' : 'Surligner ces personnes', icone: 'surligner', raccourci: 'S', faire: () => surligner(`l.${lieu}`, lieu, [...ids()]) },
    { groupe: 'montrer', texte: 'Chiffres de ce lieu', icone: 'chiffres', faire: () => ouvrirChiffres(null, { titre: lieu, ids: ids(), seulement: () => montrerSeulement('lieu', lieu) }) },
    { groupe: 'copier', texte: 'Copier le lieu', icone: 'copier', faire: () => copier(lieu, 'Lieu copié') },
  ];
});

ajouterActions('filtre', ({ jeton: t, sans }) => [
  { groupe: 'montrer', texte: 'Retirer ce filtre', icone: 'retirer', faire: () => retirerFiltre(t, sans) },
  { groupe: 'montrer', texte: 'Ne garder que celui-ci', icone: 'filtre', si: VUE.voir.length + VUE.sans.length > 1, faire: () => changerVue(sans ? [] : [t], sans ? [t] : []) },
  { groupe: 'montrer', texte: 'Tout remettre', icone: 'tout', faire: () => Affichage.toutRemettre() },
]);

ajouterActions('lien', ({ el, url }) => [
  { groupe: 'ouvrir', texte: 'Ouvrir', icone: 'centrer', raccourci: '↵', faire: () => el.click() },
  { groupe: 'ouvrir', texte: 'Ouvrir dans un nouvel onglet', icone: 'dehors', faire: () => window.open(url, '_blank', 'noopener') },
  { groupe: 'copier', texte: 'Copier le lien', icone: 'web', faire: () => { const u = new URL(url); copier(u.origin === location.origin ? lienVers(`${u.pathname}${u.search}`) : url, 'Lien copié'); } },
]);

const actionsDeVue = () => [
  { groupe: 'vue', texte: 'Vue précédente', icone: 'avant', raccourci: `${CMD}Z`, si: Boolean(vueAvant(-1)), faire: () => revenir(-1) },
  { groupe: 'vue', texte: 'Vue suivante', icone: 'apres', raccourci: MAC ? '⇧⌘Z' : 'Ctrl+Y', si: Boolean(vueAvant(1)), faire: () => revenir(1) },
  { groupe: 'vue', texte: 'Tout remettre', icone: 'tout', si: Affichage.etiquettes().length, faire: () => Affichage.toutRemettre() },
  { groupe: 'marquer', texte: 'Retirer les surlignages', icone: 'retirer', si: MARQUES.length, faire: () => { MARQUES = []; retenirMarques(); } },
];
const theme2 = { groupe: 'plus', texte: 'Changer de thème', icone: 'theme', faire: () => $('#b-theme').click() };
ajouterActions('toile', () => [
  { groupe: 'ouvrir', texte: 'Tout voir', icone: 'cadre', raccourci: '0', faire: () => { PASSE.touche = true; monde.tout(600); noter(); } },
  { groupe: 'ouvrir', texte: estMoi() ? 'Me retrouver' : `Retrouver ${prenomDe(etat.moi)}`, icone: 'depart', si: etat.moi, faire: () => choisir(etat.moi) },
  ...actionsDeVue(),
  { groupe: 'montrer', texte: 'Repérer…', icone: 'filtre', faire: () => Affichage.ouvrir('p-qui', 'rep') },
  { groupe: 'montrer', texte: 'Apparence…', icone: 'reglages', faire: () => Affichage.ouvrir('p-apparence') },
  COPIER_VUE,
  theme2,
]);
ajouterActions('page', () => [
  ...(etat.vue === 'admin' ? [] : actionsDeVue()), // filtres et surlignages n'ont pas de sens sur l'administration
  COPIER_VUE,
  theme2,
]);

function enteteMenu(c) {
  const bloc = (vignette2, titre, sous) => `${vignette2}<span><b>${titre}</b>${sous ? `<small>${sous}</small>` : ''}</span>`;
  if (c.sorte === 'personne' || (c.sorte === 'photo' && c.id)) { const p = P.get(c.id), l = c.id !== etat.moi && lien(etat.moi, c.id); return bloc(portrait(p, couleurDe(c.id)), p.nom ? `${html(nomAffiche(p.nom))} <em>${prenomEcrit(p)}</em>` : prenomEcrit(p), [annees(p).replace(/^†$/, ''), c.id === etat.moi ? dit('c’est vous', 'l’arbre part d’ici') : l ? l.nom : ''].filter(Boolean).map(html).join(' · ')); }
  if (c.sorte === 'nom') { const n = c.seul ? c.nom : chefDe(c.nom); return bloc('', html(nomAffiche(n)), pluriel(gensDuNom(n, c.seul).length, 'personne')); }
  if (c.sorte === 'union') { const ps = [c.u.pere, c.u.mere].filter((x) => x && P.has(x)); return bloc('', ps.length ? ps.map((x) => html(nomComplet(x))).join(' <em>et</em> ') : 'Frères et sœurs', [c.u.dateCourt || c.u.annee || '', c.u.lieu, pluriel(c.u.enfants.length, 'enfant')].filter(Boolean).map(html).join(' · ')); }
  if (c.sorte === 'recit') { const r = VIES.recits.find((x) => x.id === c.id); return bloc('', html(r.titre), html(r.epoque || '')); }
  if (c.sorte === 'preuve') { const e = parFiche.get(c.piece); return e ? bloc('', html(titrePiece(e)), TYPES[typeDe(e.url)]) : ''; }
  if (c.sorte === 'lieu') return bloc('', html(c.lieu), pluriel(ensemble(`lieu.${c.lieu}`).size, 'personne'));
  if (c.sorte === 'endroit') return bloc('', html(c.nom), pluriel(c.gens.length, 'personne'));
  if (c.sorte === 'marque') return bloc('', html(c.marque.t), '');
  return '';
}

/* ---------- Le menu ---------- */

let MENU = null; // { racine, sous, voile, cible, avant, feuille }
const actionsDe = (cible) => (ACTIONS.get(cible.sorte) || []).flatMap((f) => f(cible) || []);
const permise = (a) => a && (a.si === undefined || Boolean(typeof a.si === 'function' ? a.si() : a.si)) && (!a.sous || a.sous.some(permise));
function preparer(cible) {
  const tout = actionsDe(cible).filter(permise).map((a) => (a.sous ? { ...a, sous: a.sous.filter(permise) } : a)), dessus = tout.filter((a) => !a.plus), plus = tout.filter((a) => a.plus);
  if (plus.length) dessus.push({ groupe: 'plus', texte: 'Plus', icone: 'plus', sous: plus });
  return dessus;
}
const rangGroupe = (g) => { const i = ORDRE_GROUPES.indexOf(g); return i < 0 ? ORDRE_GROUPES.length - 1.5 : i; };
function remplirMenu(z, actions, tete = '') {
  const tri = [...actions].sort((a, b) => rangGroupe(a.groupe) - rangGroupe(b.groupe)); let groupe = null;
  z.innerHTML = `${tete ? `<div class="menu-tete">${tete}</div>` : ''}${tri.map((a, i) => { const trait = i && a.groupe !== groupe ? '<hr>' : ''; groupe = a.groupe; return `${trait}<button type="button" role="menuitem" tabindex="-1" data-i="${i}"${a.sous ? ' aria-haspopup="menu" aria-expanded="false"' : ''}>${icone(a.icone)}<span>${html(a.texte)}</span>${a.raccourci && !MENU.feuille ? `<i>${a.raccourci}</i>` : ''}${a.sous ? '<svg class="m-va" viewBox="0 0 16 16" aria-hidden="true"><path d="m6 3.500 4.500 4.500L6 12.500"/></svg>' : ''}</button>`; }).join('')}`;
  z.actions = tri;
}
function placer(z, x, y, parent = null) { // à la pointe du curseur, et toujours dans l'écran
  const { offsetWidth: w, offsetHeight: h } = z, L = innerWidth, H = innerHeight;
  if (parent) { const r = parent.getBoundingClientRect(), m = parent.closest('.menu').getBoundingClientRect(); x = m.right - 4 + w > L - 8 ? m.left + 4 - w : m.right - 4; y = r.top - 6; } else { if (x + w > L - 8) x -= w; if (y + h > H - 8) y = y - h > 8 ? y - h : H - h - 8; }
  z.style.left = `${Math.max(8, Math.min(x, L - w - 8))}px`; z.style.top = `${Math.max(8, Math.min(y, H - h - 8))}px`;
}
const elements = (z) => $$('[role="menuitem"]', z);
const viserElement = (z, i) => { const o = elements(z); if (o.length) o[(i + o.length) % o.length].focus({ preventScroll: false }); };
function fermerSous() { if (!MENU?.sous) return; MENU.sous.parentItem?.setAttribute('aria-expanded', 'false'); MENU.sous.remove(); MENU.sous = null; }
function fermerMenu(rendre = true) {
  if (!MENU) return; const m = MENU; MENU = null; clearTimeout(m.attente);
  const dedans = m.racine.contains(document.activeElement) || m.sous?.contains(document.activeElement);
  m.racine.remove(); m.sous?.remove(); m.voile?.remove(); monde.viser();
  if (rendre && dedans && m.avant?.isConnected) m.avant.focus({ preventScroll: true });
}
function ouvrirSous(bouton, a, prendre = false) {
  if (MENU.feuille) { // sur un téléphone, le sous-menu remplace le menu, avec un retour
    const z = MENU.racine, retour = { actions: z.actions, tete: $('.menu-tete', z)?.innerHTML || '' };
    remplirMenu(z, a.sous, `<button type="button" class="menu-retour" aria-label="Revenir"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5"/></svg>${html(a.texte)}</button>`);
    $('.menu-retour', z).onclick = (e) => { e.stopPropagation(); remplirMenu(z, retour.actions, retour.tete); viserElement(z, 0); }; viserElement(z, 0); return;
  }
  if (MENU.sous?.parentItem !== bouton) {
    fermerSous(); const s = document.createElement('div'); s.className = 'menu'; s.setAttribute('role', 'menu'); s.setAttribute('aria-label', a.texte); s.tabIndex = -1;
    remplirMenu(s, a.sous); s.parentItem = bouton; bouton.setAttribute('aria-expanded', 'true'); MENU.racine.parentNode.append(s); MENU.sous = s; placer(s, 0, 0, bouton); brancher(s);
  }
  if (prendre) viserElement(MENU.sous, 0);
}
function choisirElement(z, bouton, clavier = false) {
  const a = z.actions[+bouton.dataset.i]; if (!a) return;
  if (a.sous) { ouvrirSous(bouton, a, clavier); return; }
  const c = MENU.cible; fermerMenu(); a.faire(c);
}
function brancher(z) {
  z.addEventListener('click', (e) => { e.stopPropagation(); const b = e.target.closest('[role="menuitem"]'); if (b) choisirElement(z, b, e.detail === 0); });
  z.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || !MENU) return; const b = e.target.closest('[role="menuitem"]'); if (!b || b === z.vise) return; z.vise = b; b.focus({ preventScroll: true });
    if (z !== MENU.racine) { clearTimeout(MENU.attente); return; }
    clearTimeout(MENU.attente); const a = z.actions[+b.dataset.i]; MENU.attente = setTimeout(() => { if (!MENU) return; if (a.sous) ouvrirSous(b, a); else fermerSous(); }, MENU.sous ? 220 : 90); // le temps de viser le sous-menu en biais
  });
  z.addEventListener('pointerleave', () => { z.vise = null; });
}
let frappe = '', frappeAt = 0;
function toucheMenu(e) {
  const z = e.target.closest?.('.menu') || MENU.racine, o = elements(z), i = o.indexOf(document.activeElement), sous = z !== MENU.racine;
  e.stopImmediatePropagation();
  if (e.key === 'Escape') { e.preventDefault(); if (sous) { const p = MENU.sous.parentItem; fermerSous(); p.focus(); } else if ($('.menu-retour', z)) $('.menu-retour', z).click(); else fermerMenu(); return; }
  if (e.key === 'Tab') { e.preventDefault(); fermerMenu(); return; }
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); viserElement(z, i < 0 ? (e.key === 'ArrowDown' ? 0 : -1) : i + (e.key === 'ArrowDown' ? 1 : -1)); if (!sous) fermerSous(); return; }
  if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); viserElement(z, e.key === 'Home' ? 0 : -1); return; }
  if (e.key === 'ArrowRight' && i >= 0 && z.actions[+o[i].dataset.i]?.sous) { e.preventDefault(); ouvrirSous(o[i], z.actions[+o[i].dataset.i], true); return; }
  if (e.key === 'ArrowLeft' && sous) { e.preventDefault(); const p = MENU.sous.parentItem; fermerSous(); p.focus(); return; }
  if ((e.key === 'Enter' || e.key === ' ') && i >= 0) { e.preventDefault(); choisirElement(z, o[i], true); return; }
  if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) { e.preventDefault(); return; }
  if (e.key.length !== 1 || e.metaKey || e.ctrlKey || e.altKey) return;
  e.preventDefault(); const lettre = e.key.toUpperCase(), tous = [...MENU.racine.actions.flatMap((a) => [a, ...(a.sous || [])])];
  // La lettre d'un raccourci agit ; sinon on tape le début d'un intitulé pour y aller.
  if (e.timeStamp - frappeAt > 600) frappe = ''; frappeAt = e.timeStamp;
  const direct = !frappe && tous.find((a) => a.raccourci === lettre); if (direct) { fermerMenu(); direct.faire(); return; }
  frappe += plat(e.key); const noms = o.map((b) => plat(b.querySelector('span').textContent)), depuis = frappe.length > 1 ? Math.max(0, i) : i + 1;
  const j = [...noms.keys()].map((k) => (k + depuis) % noms.length).find((k) => noms[k].startsWith(frappe) || noms[k].split(' ').some((m) => m.startsWith(frappe))); if (j != null) viserElement(z, j);
}
function ouvrirMenu(cible, x, y, { feuille = false, clavier = false } = {}) {
  fermerMenu(false); const actions = preparer(cible); if (!actions.length) return false;
  const avant = document.activeElement, dans = document.querySelector('dialog[open]') || document.body, racine = document.createElement('div');
  bulle.hidden = bulle2.hidden = true; clearTimeout(bulle.t);
  MENU = { racine, sous: null, cible, avant, feuille: feuille || petit() };
  if (MENU.feuille) { MENU.voile = document.createElement('div'); MENU.voile.className = 'voile-menu'; dans.append(MENU.voile); MENU.voile.addEventListener('click', () => { if (performance.now() > avalerJusqua) fermerMenu(); }); }
  racine.className = `menu${MENU.feuille ? ' feuille' : ''}`; racine.setAttribute('role', 'menu'); racine.tabIndex = -1;
  remplirMenu(racine, actions, enteteMenu(cible)); racine.setAttribute('aria-label', $('.menu-tete b', racine)?.textContent || 'Actions');
  dans.append(racine); brancher(racine); if (!MENU.feuille) placer(racine, x, y); else glisserFeuille(racine);
  if (cible.sur === 'toile' && cible.id) monde.viser(monde.d.pos.get(cible.id)); else if (cible.lien) monde.viser({ lien: cible.lien });
  if (clavier) viserElement(racine, 0); else racine.focus({ preventScroll: true });
  return true;
}
function glisserFeuille(z) { // tirer la feuille vers le bas la referme
  let y0 = null, dy = 0;
  z.addEventListener('touchstart', (e) => { y0 = z.scrollTop <= 0 ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
  z.addEventListener('touchmove', (e) => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); if (dy > 4 && e.cancelable) e.preventDefault(); z.style.transform = dy ? `translateY(${dy}px)` : ''; }, { passive: false });
  z.addEventListener('touchend', () => { if (dy > 70) fermerMenu(); else z.style.transform = ''; y0 = null; });
}

/* ---------- Clic droit, appui long, clavier ---------- */

let dernierPointeur = 'mouse', surSelection = false, avalerJusqua = 0, ignorerJusqua = 0, appui = null;
const dansSelection = (x, y) => { const s = getSelection(); if (!s || s.isCollapsed || !s.toString().trim()) return false; for (let i = 0; i < s.rangeCount; i++) for (const r of s.getRangeAt(i).getClientRects()) if (x >= r.left - 2 && x <= r.right + 2 && y >= r.top - 2 && y <= r.bottom + 2) return true; return false; };
function menuNatif(e) {
  if (e.shiftKey || e.target.closest?.('input,textarea,select,[contenteditable],iframe')) return true;
  const a = e.target.closest?.('a[href]'); if (a && (e.metaKey || e.ctrlKey || e.altKey || a.target || /^https?:/.test(a.getAttribute('href')))) return true;
  return false;
}
// Avant que le navigateur ne sélectionne le mot sous le pointeur, on regarde si un texte l'était déjà.
addEventListener('mousedown', (e) => {
  if (e.button !== 2 && !(e.button === 0 && e.ctrlKey && MAC)) return;
  surSelection = dansSelection(e.clientX, e.clientY);
  if (!surSelection && !menuNatif(e) && !e.target.closest?.('.menu') && cibleSous(e.target, e.clientX, e.clientY)) e.preventDefault();
}, true);
addEventListener('contextmenu', (e) => {
  if (performance.now() < ignorerJusqua || e.target.closest?.('.menu,.voile-menu')) { e.preventDefault(); return; }
  if (menuNatif(e) || surSelection || dansSelection(e.clientX, e.clientY)) { surSelection = false; fermerMenu(); return; }
  const doigt = dernierPointeur !== 'mouse', cible = cibleSous(e.target, e.clientX, e.clientY, doigt); if (!cible) { fermerMenu(); return; }
  e.preventDefault(); if (appui?.long) return; clearTimeout(appui?.t); if (doigt && appui) { appui.long = true; avalerJusqua = Infinity; }
  ouvrirMenu(cible, e.clientX, e.clientY, { feuille: doigt });
});
const lacher = () => { if (!appui) return; clearTimeout(appui.t); if (appui.long) avalerJusqua = performance.now() + 350; appui = null; };
addEventListener('pointerdown', (e) => {
  dernierPointeur = e.pointerType;
  if (MENU && !e.target.closest('.menu,.voile-menu')) fermerMenu(false);
  if (e.pointerType === 'mouse') { avalerJusqua = 0; return; }
  if (!e.isPrimary) { lacher(); return; } lacher(); avalerJusqua = 0;
  if (e.target.closest('input,textarea,select,.menu,.voile-menu,#qui,#poignee,#tirer,.zoom,header,#bandeau')) return;
  const { clientX: x, clientY: y, target } = e;
  appui = { x, y, long: false, t: setTimeout(() => { const cible = cibleSous(target, x, y, true); if (!cible || cible.sorte === 'page') return; appui.long = true; avalerJusqua = Infinity; if (ouvrirMenu(cible, x, y, { feuille: true })) navigator.vibrate?.(8); }, 480) };
}, true);
addEventListener('pointermove', (e) => { if (appui && !appui.long && Math.hypot(e.clientX - appui.x, e.clientY - appui.y) > 9) lacher(); }, true);
addEventListener('pointerup', lacher, true); addEventListener('pointercancel', lacher, true); addEventListener('touchend', lacher, true); addEventListener('touchcancel', lacher, true);
addEventListener('touchmove', (e) => { if (appui?.long && !e.target.closest?.('.menu')) { e.stopPropagation(); if (e.cancelable) e.preventDefault(); } }, { capture: true, passive: false });
// Le doigt qui se lève après un appui long ne doit rien toucher : ni ce qui est dessous, ni l'action de la feuille arrivée sous lui.
addEventListener('click', (e) => { if (performance.now() < avalerJusqua) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
addEventListener('wheel', (e) => { if (MENU && !e.target.closest('.menu')) fermerMenu(false); }, { capture: true, passive: true });
addEventListener('scroll', (e) => { if (MENU && !MENU.feuille && !e.target.closest?.('.menu')) fermerMenu(false); }, true);
addEventListener('resize', () => fermerMenu(false)); addEventListener('blur', () => fermerMenu(false)); addEventListener('popstate', () => fermerMenu(false));

addEventListener('keydown', (e) => {
  if (MENU) { toucheMenu(e); return; }
  const champ = e.target.matches?.('input,textarea,select,[contenteditable]'), libre = e.target === document.body || e.target === monde.toile;
  if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) {
    if (champ || !monde.d) return;
    let cible, x, y; const el = document.activeElement;
    if (libre) {
      const r = monde.toile.getBoundingClientRect(), g = etat.vue === 'arbre' && etat.choisi && monde.d.pos.get(etat.choisi);
      cible = g ? { sorte: 'personne', id: etat.choisi, sur: 'toile' } : { sorte: etat.vue === 'arbre' ? 'toile' : 'page', sur: etat.vue === 'arbre' ? 'toile' : '' };
      [x, y] = g ? [r.left + monde.v.x + (g.x + g.w / 2) * monde.v.k, r.top + monde.v.y + (g.y + g.h) * monde.v.k] : [r.left + r.width / 2 - 110, r.top + r.height / 3];
    } else { const b = el.getBoundingClientRect(); cible = cibleSous(el, b.left + b.width / 2, b.top + b.height / 2); x = b.left + Math.min(24, b.width / 2); y = b.bottom - 4; }
    if (cible && ouvrirMenu(cible, x, y, { clavier: true })) { e.preventDefault(); ignorerJusqua = performance.now() + 500; }
    return;
  }
  // Les mêmes lettres agissent sur la personne choisie, menu fermé.
  if (champ || !libre || etat.vue !== 'arbre' || !monde.d || document.querySelector('dialog[open]') || e.altKey) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c' && etat.choisi && getSelection().isCollapsed) { e.preventDefault(); copier(nomEntier(P.get(etat.choisi)), 'Nom copié'); return; }
  if (e.metaKey || e.ctrlKey) return;
  if (e.key === '0') { PASSE.touche = true; monde.tout(600); noter(); return; }
  if (!etat.choisi) return;
  if (e.key === 'Enter') { if (petit()) volet(true); else $('#contenu').focus?.(); return; }
  const lettre = e.key.toUpperCase(), a = e.key.length === 1 && preparer({ sorte: 'personne', id: etat.choisi, sur: 'toile' }).flatMap((q) => [q, ...(q.sous || [])]).find((q) => q.raccourci === lettre);
  if (a) { e.preventDefault(); a.faire(); }
}, true);

/* ---------- Les chiffres d'une branche ---------- */

function generationsDe(ids) { // la plus longue suite de parents à enfants
  const vu = new Map(), voir = (x) => { if (vu.has(x)) return vu.get(x); vu.set(x, 1); let n = 1; for (const q of P.get(x).parents) if (ids.has(q)) n = Math.max(n, 1 + voir(q)); vu.set(x, n); return n; };
  let max = 0; for (const x of ids) max = Math.max(max, voir(x)); return max;
}
function mesurer(ids) {
  const gens = [...ids].map((id) => P.get(id)), ans = gens.flatMap((p) => [p.ne, p.mort]).filter((x) => x != null), ages = gens.map(ageExact).filter((a) => a != null);
  const compter = (l) => d3.rollups(l.filter(Boolean), (v) => v.length, (x) => x).sort((a, b) => b[1] - a[1]);
  return { n: gens.length, generations: generationsDe(ids), an0: d3.min(ans), an1: d3.max(ans), age: ages.length ? Math.round(d3.mean(ages)) : null, nAges: ages.length,
    lieux: compter(gens.map((p) => p.lieu.replace(/^Paris \d+e.*$/, 'Paris'))).slice(0, 6), prenoms: compter(gens.map((p) => (/prénom inconnu/i.test(p.prenom) ? '' : p.prenom.split(' ')[0]))).slice(0, 6), noms: compter(gens.map((p) => p.nom)).slice(0, 6) };
}
// « id » : une personne, avec le choix de ce qu'on compte. « groupe » : un ensemble déjà choisi.
function ouvrirChiffres(id, groupe = null) {
  let d = $('#chiffres'); if (!d) { d = document.createElement('dialog'); d.id = 'chiffres'; document.body.append(d); d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); }
  const portees = id ? [['d', 'Descendants', () => gensDescendants(id)], ['a', 'Ancêtres', () => new Set(ancetres(id).keys())], ['b', 'Branche', () => gensDeBranche(id)]].filter(([k]) => (k === 'd' ? enfantsDe(id).length : P.get(id).parents.length)) : [];
  let k = portees[0]?.[0];
  const peindre = () => {
    const p = portees.find((q) => q[0] === k), ids = p ? p[2]() : groupe.ids, m = mesurer(ids), titre = p ? `${{ d: 'Descendants', a: 'Ancêtres', b: 'Branche' }[k]} ${de(nomComplet(id))}` : groupe.titre;
    const fait = (v, t) => `<div><dd>${v}</dd><dt>${t}</dt></div>`;
    const barres = (t, l, clic = '') => (l.length ? `<section><h3>${t}</h3><ol>${l.map(([x, n]) => `<li${clic ? ` ${clic}="${html(x)}"` : ''}><span>${html(clic === 'data-nom' ? nomAffiche(x) : x)}</span><em>${nombre(n)}</em><s style="width:${(100 * n / l[0][1]).toFixed(1)}%"></s></li>`).join('')}</ol></section>` : '');
    const libre = !p && groupe.corps; // un ensemble peut dire ses propres chiffres (selection.js)
    d.innerHTML = `<header><h2 id="chiffres-titre">${html(titre)}</h2><button type="button" class="croix" data-clore aria-label="Fermer">×</button></header>
      ${portees.length > 1 ? `<div class="groupe" role="group" aria-label="Ce qu’on compte">${portees.map(([c, t]) => `<button type="button" data-portee="${c}" aria-pressed="${c === k}">${t}</button>`).join('')}</div>` : ''}
      ${libre ? groupe.corps(m) : `<dl>${fait(nombre(m.n), m.n > 1 ? 'personnes' : 'personne')}${fait(m.generations, m.generations > 1 ? 'générations' : 'génération')}${fait(m.an0 == null ? '?' : m.an0 === m.an1 ? m.an0 : `${m.an0}<i>–</i>${m.an1}`, 'années couvertes')}${fait(m.age == null ? '?' : `${m.age} <i>ans</i>`, m.nAges ? `âge moyen au décès, sur ${nombre(m.nAges)}` : 'âge moyen inconnu')}</dl>
      <div class="colonnes">${barres('Lieux de naissance', m.lieux, 'data-lieu')}${barres('Prénoms', m.prenoms)}${barres('Noms', m.noms, 'data-nom')}</div>`}
      <footer><button type="button" class="bouton" data-copier>Copier</button><button type="button" class="bouton" data-marquer>Surligner</button>${p || groupe.seulement ? '<button type="button" class="fort" data-seulement>N’afficher qu’eux</button>' : ''}</footer>`;
    d.setAttribute('aria-labelledby', 'chiffres-titre');
    d.onclick = (e) => {
      if (libre && groupe.clic(e, d)) return;
      const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
      if ('clore' in x) d.close(); else if (x.portee) { k = x.portee; peindre(); $(`[data-portee="${k}"]`, d).focus(); }
      else if ('copier' in x) copier(`${titre}\n${pluriel(m.n, 'personne')}, ${pluriel(m.generations, 'génération')}${m.an0 != null ? `, de ${m.an0} à ${m.an1}` : ''}${m.age != null ? `, âge moyen au décès ${m.age} ans` : ''}`, 'Chiffres copiés');
      else if ('marquer' in x) { d.close(); surligner(p ? `${k}.${id}.chiffres` : `g.${titre}`, titre, [...ids]); }
      else if ('seulement' in x) { d.close(); if (p) montrerSeulement(k, id); else groupe.seulement(); }
    };
  };
  peindre(); if (!d.open) d.showModal(); $('[data-clore]', d).focus();
}
