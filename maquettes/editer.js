// Modifier l'arbre depuis n'importe où : la fiche, les noms, les vies, les ancêtres. Seulement pour la personne qui administre
// (GET /api/moi) ; les autres ne voient rien. Chaque changement part au serveur en « gestes » (voir modifs.py), puis s'applique ici
// sans perdre la vue : le zoom, la personne choisie et les filtres restent.

const ED = { admin: false, propose: false, version: 0, vue: null, ligne: null, occupe: false, ouverts: new Set(), dicos: {}, renomme: {}, repli: {} };
const trait = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`;
const DESSIN = { crayon: 'M10.8 2.6a1.55 1.55 0 0 1 2.200 2.200L5.500 12.300l-2.900.900.900-2.900zM9.600 3.800l2.400 2.400', plus: 'M8 3.200v9.600M3.200 8h9.600', croix: 'm4.500 4.500 7 7M11.500 4.500l-7 7', haut: 'm4 10 4-4 4 4', bas: 'm4 6 4 4 4-4', photo: 'M2.500 5h2.700l1.100-1.700h3.400L10.800 5h2.700v8h-11zM8 6.700a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 1 0 0-4.400' };
const crayon = (ed, titre, plus = '') => `<button type="button" class="ed-crayon" data-ed="${ed}" aria-label="${titre}" title="${titre}"${plus}>${trait(DESSIN.crayon)}</button>`;
const heure = (iso) => new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const cleP = (id) => encodeURIComponent(id);

/* ---------- Parler au serveur ---------- */

async function api(chemin, corps, { type, entetes } = {}) {
  let r;
  try { r = await fetch(chemin, corps === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'Content-Type': type || 'application/json', 'X-Genealogie': '1', ...entetes }, body: type ? corps : JSON.stringify(corps) }); }
  catch { return { reseau: true, erreur: 'Pas de connexion. Rien n’est perdu : votre saisie est gardée sur cet appareil.' }; }
  let j = null; try { j = await r.json(); } catch {}
  if (r.ok && j) return j;
  return { ...j, code: r.status, erreur: j?.erreur || (r.ok || r.status === 401 ? 'La session est terminée. Rechargez la page : votre saisie est gardée.' : `Le serveur n’a pas répondu comme prévu (${r.status}).`) };
}

/* ---------- Un mot en bas de l'écran, et les rares questions ---------- */

function avertir(texte, { action, faire, erreur = false, duree = 8000 } = {}) {
  let z = $('#toast'); if (!z) { z = document.createElement('div'); z.id = 'toast'; z.setAttribute('role', 'status'); z.setAttribute('aria-live', 'polite'); }
  ($('dialog[open]') || document.body).append(z); // par-dessus une fenêtre ouverte, sinon on ne pourrait pas y toucher
  z.className = erreur ? 'erreur' : ''; z.innerHTML = `<p>${typo(texte)}</p>${action ? `<button type="button" class="t-action">${html(action)}</button>` : ''}<button type="button" class="t-clore" aria-label="Fermer">${trait(DESSIN.croix)}</button>`;
  const partir = () => { clearTimeout(avertir.t); z.remove(); }, attendre = () => { clearTimeout(avertir.t); avertir.t = setTimeout(partir, duree); };
  z.onclick = (e) => { e.stopPropagation(); if (e.target.closest('.t-action')) { partir(); faire(); } else if (e.target.closest('.t-clore')) partir(); };
  z.onpointerenter = z.onfocusin = () => clearTimeout(avertir.t); z.onpointerleave = z.onfocusout = attendre; attendre();
}
function demander({ titre, texte = '', lignes = [], oui = 'Continuer', non = 'Annuler' }) {
  const d = fenetre('decision', titre);
  d.innerHTML = `<h2>${typo(titre)}</h2>${texte ? `<p>${typo(texte)}</p>` : ''}${lignes.length ? `<ul>${lignes.map((l) => `<li>${l}</li>`).join('')}</ul>` : ''}<div class="d-fin"><button type="button" class="bouton" data-d="non">${html(non)}</button><button type="button" class="fort" data-d="oui">${html(oui)}</button></div>`;
  d.returnValue = ''; d.showModal();
  return new Promise((ok) => { d.onclose = () => ok(d.returnValue === 'oui'); d.onclick = (e) => { const b = e.target.closest('[data-d]'); if (b) d.close(b.dataset.d); }; });
}

/* ---------- Enregistrer, annuler ---------- */

const LIBELLES_CHAMPS = { prenom: 'le prénom', prenoms: 'les prénoms', nom: 'le nom', surnom: 'le surnom', sexe: 'le sexe', metier: 'le métier', notes: 'les notes', vivant: '« en vie »', confiance: 'la confiance', 'naissance.date': 'la date de naissance', 'naissance.lieu': 'le lieu de naissance', 'deces.date': 'la date de décès', 'deces.lieu': 'le lieu de décès', biographie: 'la biographie', adresses: 'les adresses', sources: 'les sources', pere: 'le père', mere: 'la mère', date: 'la date', lieu: 'le lieu', divorce: 'le divorce', union: 'la famille', enfants: 'l’ordre des enfants' };
function direValeur(champ, v) {
  if (v == null || v === '' || v === '(absent)') return 'vide';
  if (champ.endsWith('date') || champ === 'divorce') return v === 'oui' ? 'oui' : analyserDate(v).long;
  if ((champ === 'pere' || champ === 'mere') && P.has(v)) return nomComplet(v);
  if (typeof v === 'boolean') return v ? 'oui' : 'non';
  if (Array.isArray(v)) return pluriel(v.length, 'élément');
  const s = typeof v === 'object' ? 'une autre version' : String(v); return s.length > 80 ? `${s.slice(0, 80).trimEnd()}…` : s;
}
const direConflit = (c) => `<b>${html(c.objet || '')}</b> ${c.champ === 'retrait' ? 'n’est plus dans l’arbre' : `: ${html(LIBELLES_CHAMPS[c.champ] || c.champ)} vaut maintenant « ${html(direValeur(c.champ, c.maintenant))} »`} ${c.quand ? `<small>${html(c.nom || c.qui)}, ${heure(c.quand)}</small>` : ''}`;

async function sauver(gestes, { version = ED.version, ancre = null } = {}) {
  if (ED.occupe) return { ok: false }; ED.occupe = true; document.body.classList.add('ed-attente');
  try {
    for (let confirme = false; ;) {
      const r = await api(ED.propose ? '/api/propositions' : '/api/modifs', { gestes, version, ...(confirme && { confirme }) }); // un proche propose : le serveur garde, sans rien changer pour les autres
      if (!r.erreur && ED.propose) { await envoyee(r, ancre); return { ok: true, ...r }; }
      if (!r.erreur) { await appliquer(gestes, r, ancre); avertir('Enregistré', { action: 'Annuler', faire: () => annuler([r.n]) }); return { ok: true, ...r }; }
      if (r.confirmer) { if (!await demander({ titre: ED.propose ? 'À vérifier avant d’envoyer' : 'À vérifier avant d’enregistrer', lignes: r.avertissements.map(html), oui: ED.propose ? 'Envoyer quand même' : 'Enregistrer quand même', non: 'Corriger' })) return { ok: false }; confirme = true; continue; }
      if (r.code === 409) {
        await rechargerDonnees();
        if (r.conflits?.length) {
          if (await demander({ titre: 'Cela a changé entre-temps', texte: ED.propose ? 'L’arbre a changé depuis que vous avez ouvert ce formulaire.' : 'Une autre fenêtre a enregistré avant vous.', lignes: r.conflits.map(direConflit), oui: 'Garder ma version', non: 'Prendre l’autre' })) { version = r.version; continue; }
          avertir('La version la plus récente est affichée.'); return { ok: false, abandon: true };
        }
      }
      avertir(r.erreur, { erreur: true }); return { ok: false, erreur: r.erreur };
    }
  } finally { ED.occupe = false; document.body.classList.remove('ed-attente'); }
}
// Une proposition : on relit l'arbre, que le serveur montre à son auteur avec ce qu'il propose.
async function envoyee(r, ancre) {
  await rechargerDonnees({ ancre }); document.dispatchEvent(new Event('genealogie:propositions'));
  avertir('Envoyé. La personne qui administre l’arbre la verra.', { action: 'Retirer', faire: () => retirerProposition(r.proposition) });
}
// Ce que le serveur a accepté s'applique à la copie déjà chargée : rien de gros à retélécharger.
async function appliquer(gestes, r, ancre) {
  if (r.version !== ED.version + 1 || gestes.some((g) => ['souvenir', 'document'].includes(g.g) || (g.g === 'retirer' && documentsParPersonne.has(g.id)))) { await rechargerDonnees({ ancre }); return; } // d'autres ont changé des choses entre-temps, ou un souvenir : le serveur lui donne sa clé
  ED.version = r.version;
  const brut = chargerFamille.lu, ids = r.ids || {};
  rejouerLocalement(brut, gestes, ids);
  for (const id of new Set(gestes.filter((g) => g.g === 'photo').map((g) => ids[g.id] || g.id))) {
    const x = await api(`/api/photos?id=${cleP(id)}`); if (x.erreur) { await rechargerDonnees({ ancre }); return; }
    const vues = x.photos.filter((p) => !p.masquee).map(({ masquee, ...p }) => p); brut.photos = { ...brut.photos, [id]: vues }; if (!vues.length) delete brut.photos[id];
  }
  const sortes = new Set(gestes.map((g) => (g.g === 'retirer' ? (g.type === 'recit' ? 'recit' : 'retrait') : g.g))), touche = (...s) => s.some((x) => sortes.has(x));
  await Promise.all([touche('nom', 'renommer', 'retrait', 'raison') && chargerHistoires(), touche('celebre', 'retrait') && chargerCelebres(), touche('recit', 'metier', 'honneur', 'retrait') && chargerVies(), touche('armes', 'renommer', 'retrait') && chargerArmes()]);
  reconstruire(changeLesLiens(gestes), ancre);
}
async function annuler(ns, { avecSuites = false, retablir = false } = {}) {
  const r = await api('/api/annuler', { ns, ...(avecSuites && { avec_suites: true }) });
  if (r.suites) { if (await demander({ titre: 'D’autres changements en dépendent', texte: 'Ils seraient annulés avec celui-ci.', lignes: r.suites.map((s) => `${html(s.resume)} <small>${heure(s.quand)}</small>`), oui: 'Tout annuler', non: 'Garder' })) await annuler(ns, { avecSuites: true, retablir }); return; }
  if (r.erreur) { avertir(r.erreur, { erreur: true }); return; }
  await rechargerDonnees(); repeindrePanneau(true);
  avertir(retablir ? 'Rétabli' : 'Annulé', { action: retablir ? 'Annuler' : 'Rétablir', faire: () => annuler([r.n], { retablir: !retablir }) });
}

/* ---------- Recharger sans perdre la vue ---------- */

const signature = (gens, familles) => `${[...gens.keys()].join()}|${familles.map((u) => `${u.id}:${u.pere}:${u.mere}:${u.enfants.join()}`).join(';')}`;
async function rechargerDonnees({ garder = true, ancre = null } = {}) {
  let brut, v; try { const r = await fetch('/donnees/famille.json', { cache: 'no-store' }); if (!r.ok) throw 0; brut = await r.json(); v = +r.headers.get('X-Genealogie-Version') || 0; } catch { avertir('Impossible de recharger les données.', { erreur: true }); return; }
  chargerFamille.lu = brut; chargerFamille.version = ED.version = v;
  await Promise.all([chargerHistoires(), chargerVies(), chargerArmes(), chargerCelebres()]);
  if (!garder) { etat.choisi = etat.nom = etat.racine = null; etat.type = 'tout'; etat.plus = new Set(); }
  reconstruire(null, ancre);
}
function reconstruire(structurel, ancre) {
  const neuf = construireDonneesFamille(chargerFamille.lu); structurel ??= signature(neuf.P, neuf.F) !== signature(P, F);
  const ancien = planCourant, montresAvant = filtre() ? empreinte([...gensMontres()].sort()) : '';
  if (structurel) { P = neuf.P; F = neuf.F; } else { // les mêmes liens : les fiches changent sur place, la disposition reste
    for (const [id, { parents, unions, famille, ...champs }] of neuf.P) { const p = P.get(id); for (const k of ['photo', 'photoGrande', 'photoAjoutee', 'photos']) delete p[k]; Object.assign(p, champs); }
    const par = new Map(F.map((u) => [u.id, u])); for (const u of neuf.F) Object.assign(par.get(u.id), u);
    for (const p of P.values()) if (p.unions.length > 1) p.unions.sort((a, b) => (a.annee != null && b.annee != null ? a.annee - b.annee : 0));
  }
  MAISONS = construireMaisons(P, F); poserCelebres(); poserVies(); poserArmes(); poserPhotos(); poserDocuments(); ED.dicos = {};
  construireParNom(); construireIndex(); comptes.clear(); typesDe.m = null; calculerChemins.dernier = null; monde.mesures.clear(); bulle.dataset.cle = ''; bulle.hidden = bulle2.hidden = true;
  if (etat.nom && !parNom.has(etat.nom)) etat.nom = ED.renomme[etat.nom] || null;
  if (nomOuvert && !parNom.has(nomOuvert)) nomOuvert = ED.renomme[nomOuvert] ? chefDe(ED.renomme[nomOuvert]) : null;
  const renomme = (t) => { const [k, v] = coupeJeton(t); return (k === 'nom' || k === 'seul') && !parNom.has(v) && ED.renomme[v] ? jeton(k, k === 'nom' ? chefDe(ED.renomme[v]) : ED.renomme[v]) : t; };
  poserVue(VUE.voir.map(renomme), VUE.sans.map(renomme)); // un filtre peut porter sur ce qui vient de changer : un nom, un lieu, un récit
  rangerMarques();
  if (!structurel && (filtre() ? empreinte([...gensMontres()].sort()) : '') !== montresAvant) structurel = true;
  Rangement.oublier(); if (structurel) replanter(ancien, ancre); else if (monde.d) { monde.pays = pays(monde.d); for (const plan of dispositions.values()) for (const d of plan.prets.values()) d.marques = marquesDe(d, plan.tous); changerMoi(etat.moi); poursuivre(); }
  monde.repere = calculerReperes(); if (monde.d) { titrer(); eclairer(); }
  boutons(); legende();
  if (etat.vue === 'noms') montrerNoms(); else if (etat.vue === 'vies') montrerVies(); else if (etat.vue === 'stats') montrerStats(); else if (etat.vue === 'lien') montrerLien(); else if (etat.vue === 'preuves') montrerPreuves();
  remplir(); ecrire(); peindreVues(); document.dispatchEvent(new Event('genealogie:donnees'));
}
function replanter(ancien, ancre) {
  numeroter(); etat.plus = new Set([...etat.plus].filter((x) => P.has(x)));
  for (const k of ['choisi', 'a', 'b']) if (etat[k] && !P.has(etat[k])) etat[k] = P.has(ED.repli[etat[k]]) ? ED.repli[etat[k]] : null; // un ajout annulé : retour à la personne de départ
  [etat.type, etat.racine] = genreVue(); if (etat.choisi && masque(etat.choisi)) etat.choisi = null;
  if (MOI && !P.has(MOI)) MOI = null; if (!P.has(ANCRE)) ANCRE = choisirAncre(); if (etat.moi && !P.has(etat.moi)) etat.moi = depart(); if (!P.has(CENTRE)) CENTRE = centre();
  dispositions.clear(); changerMoi(etat.moi); monde.repere = calculerReperes(); rappelerOrdre(ancien); if (monde.d && ancre && P.has(ancre)) demasquer([ancre]);
  if (monde.d) replacer(false, ancre && monde.d.pos.has(ancre) && P.has(ancre) ? ancre : null);
}
// L'ordre des familles déjà trouvé sert encore après un ajout : l'arbre se replace d'un coup, sans être rangé à nouveau.
function rappelerOrdre(plan) {
  if (!plan?.normal?.choix || plan.type !== etat.type || plan.id !== etat.racine) return;
  const { type, id } = plan, { tous, centre } = ensembleArbre(type, id), S = gensDepuis(centre, limiteDe(type), etat.plus, tous), unions = new Set(F.map((u) => u.id));
  const coupes = new Set([...plan.normal.coupes].filter((x) => { const i = x.indexOf(' '); return unions.has(x.slice(0, i)) && P.has(x.slice(i + 1)); }));
  retenirOrdre({ centre, type, S, normal: { choix: plan.normal.choix, coupes } });
}

/* ---------- Les champs ---------- */

const SEXES = [['M', 'Homme'], ['F', 'Femme'], [null, 'Non précisé']], VIVANT = [[true, 'Oui'], [false, 'Non'], [null, 'Non précisé']], SURETE = [['sure', 'Sûr'], ['probable', 'Probable'], ['possible', 'À confirmer']];
const SOURCES_P = [{ k: 'url', t: 'Adresse web (facultatif)' }, { k: 'dit', t: 'Ce qu’elle dit', zone: true }], SOURCES_T = [{ k: 'titre', t: 'Titre' }, ...SOURCES_P];
const ecritDate = (v) => (v ? analyserDate(v).long : '');
const groupeChoix = (options, v, titre) => `<div class="groupe ch-choix" role="radiogroup" aria-label="${titre}">${options.map(([x, t]) => `<button type="button" role="radio" aria-checked="${x === v}" tabindex="${x === v ? 0 : -1}" data-v="${html(JSON.stringify(x))}">${t}</button>`).join('')}</div>`;
const ligneListe = (colonnes, x = {}) => `<div class="ch-ligne">${colonnes.map((c) => (c.zone ? `<textarea data-k="${c.k}" rows="2" placeholder="${c.t}" aria-label="${c.t}">${html(x[c.k] ?? '')}</textarea>` : `<input data-k="${c.k}" placeholder="${c.t}" aria-label="${c.t}" value="${html(x[c.k] ?? '')}" autocomplete="off"${c.sugg ? ` data-sugg="${c.sugg}"` : ''}>`)).join('')}<button type="button" class="ch-ote" data-ed="ote-ligne" aria-label="Retirer cette ligne" title="Retirer cette ligne">${trait(DESSIN.croix)}</button></div>`;
const rangGens = (x) => `<div class="ch-gens" data-qui="${html(x.id)}"><span class="ch-nom">${portrait(P.get(x.id), couleurDe(x.id))}<b>${html(nomComplet(x.id))}</b></span><input data-k="role" placeholder="Son rôle dans ce récit" aria-label="Rôle" value="${html(x.role || '')}"><button type="button" class="ch-ote" data-ed="ote-ligne" aria-label="Retirer du récit">${trait(DESSIN.croix)}</button></div>`;

function champ(f, titre, v, { type = 'texte', sugg, options, colonnes, mode = 'objets', rangs = 3, place = '' } = {}) {
  const tete = `<span class="ch-t">${titre}</span>`, at = `class="ch ch-${type}" data-f="${f}" data-type="${type}"`;
  if (type === 'texte') return `<label ${at}>${tete}<input value="${html(v ?? '')}" autocomplete="off" placeholder="${place}"${sugg ? ` data-sugg="${sugg}"` : ''}></label>`;
  if (type === 'zone') return `<label ${at}>${tete}<textarea rows="${rangs}" placeholder="${place}">${html(v ?? '')}</textarea></label>`;
  if (type === 'date') return `<label ${at} data-v="${html(JSON.stringify(v || null))}">${tete}<input value="${html(ecritDate(v))}" autocomplete="off" placeholder="12 mars 1887"><small class="ch-lu" aria-live="polite"></small></label>`;
  if (type === 'selection') return `<label ${at}>${tete}<select>${options.map(([x, t]) => `<option value="${html(x)}"${x === (v ?? '') ? ' selected' : ''}>${html(t)}</option>`).join('')}</select></label>`;
  if (type === 'choix') return `<div ${at}>${tete}${groupeChoix(options, v ?? null, titre)}</div>`;
  if (type === 'divorce') return `<div ${at}>${tete}<div class="ch-suite">${groupeChoix([[false, 'Non'], [true, 'Oui']], Boolean(v), titre)}<input aria-label="Date du divorce" placeholder="Date, si on la sait" value="${v && v !== 'oui' ? html(ecritDate(v)) : ''}"${v ? '' : ' hidden'} autocomplete="off"></div></div>`;
  if (type === 'lignes') { const l = (v || []).map((x) => (mode === 'simple' ? { t: x } : mode === 'paires' ? { a: x[0], t: x[1] } : x)); return `<div ${at} data-mode="${mode}" data-col="${html(JSON.stringify(colonnes))}">${tete}<div class="ch-liste">${l.map((x) => ligneListe(colonnes, x)).join('')}</div><button type="button" class="ch-plus" data-ed="ajoute-ligne">${trait(DESSIN.plus)}Ajouter</button></div>`; }
  return `<div ${at}>${tete}<div class="ch-liste">${(v || []).map(rangGens).join('')}</div><div class="ch-qui"></div></div>`; // les personnes d'un récit
}
// L'état tel que tapé : il dit ce qui a changé, et revient avec le brouillon.
function etatDe(z) {
  const t = z.dataset.type;
  if (t === 'choix') return $('[aria-checked="true"]', z)?.dataset.v ?? 'null';
  if (t === 'divorce') return [$('[aria-checked="true"]', z).dataset.v, $('input', z).value];
  if (t === 'lignes') return $$('.ch-ligne', z).map((r) => Object.fromEntries($$('[data-k]', r).map((x) => [x.dataset.k, x.value])));
  if (t === 'gens') return $$('.ch-gens', z).map((r) => ({ id: r.dataset.qui, role: $('input', r).value }));
  return $('input,textarea,select', z).value;
}
const cocher = (z, v) => { for (const b of $$('[role="radio"]', z)) { b.setAttribute('aria-checked', b.dataset.v === v); b.tabIndex = b.dataset.v === v ? 0 : -1; } };
function remettre(z, e) {
  const t = z.dataset.type;
  if (t === 'choix') cocher(z, e); else if (t === 'divorce') { cocher(z, e[0]); $('input', z).value = e[1]; $('input', z).hidden = e[0] !== 'true'; }
  else if (t === 'lignes') $('.ch-liste', z).innerHTML = e.map((x) => ligneListe(JSON.parse(z.dataset.col), x)).join('');
  else if (t === 'gens') $('.ch-liste', z).innerHTML = e.filter((x) => P.has(x.id)).map(rangGens).join('');
  else $('input,textarea,select', z).value = e;
}
function lireChamp(z) {
  const t = z.dataset.type, e = etatDe(z), net = (s) => s.trim() || null;
  if (t === 'choix') return JSON.parse(e);
  if (t === 'date') { const d = JSON.parse(z.dataset.v); return e === ecritDate(d) ? d : lireDate(e).erreur ? { erreur: lireDate(e).erreur } : lireDate(e).valeur; }
  if (t === 'divorce') { if (e[0] !== 'true') return null; const d = lireDate(e[1]); return d.erreur ? d : d.valeur || 'oui'; }
  if (t === 'lignes') { const l = e.map((x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, net(v)]))).filter((x) => Object.values(x).some(Boolean)); return z.dataset.mode === 'simple' ? l.map((x) => x.t) : z.dataset.mode === 'paires' ? l.map((x) => [x.a || '', x.t || '']) : l; }
  if (t === 'gens') return e.map((x) => ({ id: x.id, role: net(x.role) }));
  return net(e);
}
const noterSaisie = (racine) => { for (const z of $$('[data-f]', racine)) if (z.dataset.i === undefined) z.dataset.i = JSON.stringify(etatDe(z)); };
const changes = (racine) => $$('[data-f]', racine).filter((z) => JSON.stringify(etatDe(z)) !== z.dataset.i);
function valeursChangees(racine) { // { champ: valeur }, ou null après avoir montré ce qu'on n'a pas compris
  const r = {};
  for (const z of changes(racine)) { const v = lireChamp(z); if (v?.erreur) { $('input', z).focus(); direDate(z); return null; } r[z.dataset.f] = v; }
  return r;
}
function direDate(z) { // ce qu'on a compris, tout de suite
  const lu = $('.ch-lu', z); if (!lu) return; const s = $('input', z).value, d = lireDate(s);
  const intact = s === ecritDate(JSON.parse(z.dataset.v)); // tant qu'on n'y touche pas, rien à dire
  lu.textContent = intact || !s.trim() ? '' : d.erreur || `Compris : ${analyserDate(d.valeur).long}`; z.classList.toggle('faux', !intact && Boolean(d.erreur));
}

// Les brouillons : rien de tapé ne se perd tant que ce n'est pas enregistré.
const CLE_BROUILLON = 'genealogie-brouillon.';
function garderBrouillon(racine) {
  const cle = racine?.dataset.cle; if (!cle) return;
  const l = changes(racine).map((z) => [z.dataset.f, etatDe(z)]);
  if (l.length) retenir(CLE_BROUILLON + cle, { version: +racine.dataset.version, champs: l }); else oublier(cle);
}
const oublier = (cle) => { try { localStorage.removeItem(CLE_BROUILLON + cle); } catch {} };
const lacherSaisie = (f) => { oublier(f.dataset.cle); f.dataset.cle = ''; }; // enregistré ou abandonné : ce qui reste à l'écran n'est plus un brouillon
function reprendre(racine) { // après avoir noté l'état de la fiche : ce qui diffère est le brouillon
  noterSaisie(racine); const b = relire(CLE_BROUILLON + racine.dataset.cle); if (!b) return false;
  let repris = false;
  for (const [f, e] of b.champs) { const z = $(`[data-f="${CSS.escape(f)}"]`, racine); if (z && JSON.stringify(e) !== z.dataset.i) { remettre(z, e); direDate(z); repris = true; z.closest('details')?.setAttribute('open', ''); } }
  if (repris) racine.dataset.version = b.version; else oublier(racine.dataset.cle);
  return repris;
}

// Suggestions des lieux, noms et métiers déjà employés.
function dico(sorte) {
  if (!ED.dicos[sorte]) {
    const l = sorte === 'lieu' ? [...P.values()].flatMap((p) => [p.lieu, p.lieuMort]).concat(F.map((u) => u.lieu)) : sorte === 'nom' ? [...P.values()].map((p) => p.nom) : [...P.values()].map((p) => p.metier).concat(VIES.metiers.map((x) => x.quoi));
    const n = new Map(); for (const x of l) if (x) n.set(x, (n.get(x) || 0) + 1);
    ED.dicos[sorte] = [...n].sort((a, b) => b[1] - a[1]).map(([v, c]) => [v, c, plat(v)]);
  }
  return ED.dicos[sorte];
}
function suggerer(i) {
  const q = plat(i.value).split(/\s+/).filter(Boolean); let z = i.parentNode.querySelector('.sugg');
  const l = q.length ? dico(i.dataset.sugg).filter(([, , t]) => q.every((m) => t.includes(m))).sort((a, b) => b[2].startsWith(q[0]) - a[2].startsWith(q[0])).slice(0, 7) : [];
  if (!l.length || (l.length === 1 && l[0][0] === i.value)) { z?.remove(); return; }
  if (!z) { z = document.createElement('div'); z.className = 'choix sugg'; z.setAttribute('role', 'listbox'); i.after(z); z.onpointerdown = (e) => { if (e.pointerType === 'mouse') e.preventDefault(); }; }
  z.innerHTML = l.map(([v, n]) => `<button type="button" tabindex="-1" role="option" aria-selected="false" data-sv="${html(v)}"><b>${html(i.dataset.sugg === 'nom' ? nomAffiche(v) : v)}</b><small>${nombre(n)}</small></button>`).join('');
}
function choisirSuggestion(b) { const z = b.closest('.sugg'), i = z.parentNode.querySelector('input[data-sugg]'); i.value = b.dataset.sv; z.remove(); i.dispatchEvent(new Event('input', { bubbles: true })); $('.sugg', i.parentNode)?.remove(); i.focus(); }

// Tous les formulaires (panneau et lignes de la fiche) partagent ces gestes.
function brancherFormulaires(racine) {
  const dedans = (e) => racine.id === 'edition' || e.target.closest?.('form[data-cle]'); // sur la fiche, seulement dans la ligne ouverte
  racine.addEventListener('input', (e) => {
    if (!dedans(e)) return;
    const z = e.target.closest('[data-f]'); if (e.target.dataset.sugg) suggerer(e.target); if (z?.dataset.type === 'date') direDate(z);
    const f = e.target.closest('form[data-cle]'); garderBrouillon(f); surChangement(f);
  });
  racine.addEventListener('focusout', (e) => { if (e.target.dataset?.sugg) setTimeout(() => e.target.parentNode?.querySelector('.sugg')?.remove(), 180); });
  racine.addEventListener('click', (e) => {
    const s = e.target.closest('.sugg button'); if (s) { e.preventDefault(); e.stopPropagation(); choisirSuggestion(s); return; }
    const b = e.target.closest('[role="radio"],[data-ed="ote-ligne"],[data-ed="ajoute-ligne"]'); if (!b) return; const z = b.closest('[data-f]'), f = b.closest('form[data-cle]');
    if (b.matches('[role="radio"]')) { cocher(z, b.dataset.v); if (z.dataset.type === 'divorce') $('input', z).hidden = b.dataset.v !== 'true'; }
    else if (b.dataset.ed === 'ote-ligne') { b.parentNode.remove(); }
    else { const l = $('.ch-liste', z); l.insertAdjacentHTML('beforeend', ligneListe(JSON.parse(z.dataset.col))); $('input,textarea', l.lastElementChild).focus(); }
    e.stopPropagation(); garderBrouillon(f); surChangement(f);
  });
  racine.addEventListener('keydown', (e) => {
    if (!dedans(e)) return;
    e.stopPropagation(); // les flèches et « / » de l'arbre ne doivent pas répondre ici
    const sugg = e.target.dataset?.sugg && $('.sugg', e.target.parentNode);
    if (sugg) {
      const o = $$('button', sugg), i = o.findIndex((b) => b.getAttribute('aria-selected') === 'true');
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const j = (i + (e.key === 'ArrowDown' ? 1 : i < 0 ? 0 : -1) + o.length) % o.length; o.forEach((b, k) => b.setAttribute('aria-selected', k === j)); return; }
      if (e.key === 'Enter' && i >= 0) { e.preventDefault(); choisirSuggestion(o[i]); return; }
      if (e.key === 'Escape') { e.preventDefault(); sugg.remove(); return; }
    }
    const radio = e.target.closest('[role="radio"]');
    if (radio && /^Arrow/.test(e.key)) { e.preventDefault(); const l = $$('[role="radio"]', radio.parentNode), j = (l.indexOf(radio) + (/Right|Down/.test(e.key) ? 1 : -1) + l.length) % l.length; l[j].click(); l[j].focus(); return; }
    if (e.key === 'Enter' && e.target.matches('textarea') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); e.target.form?.requestSubmit(); }
    if (e.key === 'Escape' && !e.target.closest('.ch-cherche')) { e.preventDefault(); if (e.target.closest('.ed-ligne')) fermerLigne(); else fermerPanneau(); }
  });
}
const surChangement = (f) => { const p = f && $('.ed-pied', f); if (p && !p.classList.contains('toujours')) p.hidden = !changes(f).length; };
function chercheur(zone, { texte, garder, choisir: prendre }) { // chercher une personne, avec les mêmes lignes que la recherche
  zone.innerHTML = `<div class="champ ch-cherche"><input type="search" autocomplete="off" placeholder="${texte}" aria-label="${texte}"><div class="choix" role="listbox" hidden></div></div>`;
  completer($('input', zone), $('.choix', zone), prendre, garder);
}

/* ---------- Le panneau : le même partout, à la place de la fiche (une feuille sur un téléphone) ---------- */

function panneau() {
  let z = $('#edition'); if (z) return z;
  z = document.createElement('aside'); z.id = 'edition'; z.hidden = true; z.setAttribute('aria-label', 'Modifier'); $('main').append(z);
  brancherFormulaires(z); z.addEventListener('submit', (e) => { e.preventDefault(); valider(); }); z.addEventListener('click', surClicPanneau);
  z.addEventListener('toggle', (e) => { const s = e.target.dataset?.section; if (s) { if (e.target.open) ED.ouverts.add(s); else ED.ouverts.delete(s); } }, true);
  return z;
}
// Une page se rétrécit quand le panneau s’ouvre : ce qu’on regardait ne doit pas filer.
function tenirEnPlace(faire) {
  const page = etat.vue === 'arbre' ? null : $(`#${etat.vue}`), c = page?.getBoundingClientRect();
  const repere = page && [document.activeElement, $('li.ouvert', page), document.elementFromPoint(c.left + c.width / 2, c.top + 40)]
    .find((e) => e && e !== page && page.contains(e) && e.getBoundingClientRect().bottom > c.top && e.getBoundingClientRect().top < c.bottom);
  const avant = repere?.getBoundingClientRect().top; faire(); if (repere?.isConnected) page.scrollTop += repere.getBoundingClientRect().top - avant;
}
function ouvrirPanneau(vue) {
  if (!ED.admin) return;
  const z = panneau(), ouvert = !z.hidden; if (!ouvert) ED.retourFocus = document.activeElement;
  ED.ligne = null; ED.vue = { ...vue, choisi: etat.choisi }; fermerVolets(); bulle.hidden = bulle2.hidden = true;
  tenirEnPlace(() => { z.hidden = false; document.body.classList.add('edite'); }); peindrePanneau(); $('.ed-corps', z).scrollTop = 0;
  if (vue.section) $(`[data-section="${vue.section}"]`, z)?.scrollIntoView({ block: 'start' });
  if (vue.section) $(`[data-section="${vue.section}"]`, z)?.setAttribute('open', '');
  const vise = vue.viser && $(`[data-f="${vue.viser}"]`, z); if (vise) { vise.scrollIntoView({ block: 'center' }); $('input,textarea,button', vise)?.focus({ preventScroll: true }); return; } // le champ qu'on voulait, tout de suite
  const premier = vue.sorte === 'ajout' && !petit() && $('.ed-corps input:not([type="search"])', z); (premier || $('.ed-clore', z)).focus({ preventScroll: true });
}
function fermerPanneau() {
  const z = $('#edition'); if (!z || z.hidden) return; garderBrouillon($('form', z)); tenirEnPlace(() => { z.hidden = true; z.innerHTML = ''; ED.vue = null; document.body.classList.remove('edite'); }); ED.retourFocus?.isConnected && ED.retourFocus.focus?.({ preventScroll: true });
}
function repeindrePanneau(neuf = false) { // après un changement : la fiche relue, ce qu'on tapait gardé
  const z = $('#edition'); if (!z || z.hidden || !ED.vue) return; const f = $('form', z); if (!neuf) garderBrouillon(f);
  const haut = $('.ed-corps', z).scrollTop, garde = document.activeElement?.closest?.('#edition [data-f]')?.dataset.f;
  peindrePanneau(); $('.ed-corps', z).scrollTop = haut; if (garde) $(`[data-f="${CSS.escape(garde)}"] input`, z)?.focus({ preventScroll: true });
}
const section = (cle, titre, corps, ouvert = false, info = '') => `<details data-section="${cle}"${ouvert || ED.ouverts.has(cle) ? ' open' : ''}><summary>${titre}${info ? ` <small>${info}</small>` : ''}</summary><div>${corps}</div></details>`;
const PIED = (mot = 'Enregistrer', toujours = false) => `<div class="ed-pied${toujours ? ' toujours' : ''}"${toujours ? '' : ' hidden'}><p class="ed-erreur" role="alert"></p><button type="button" data-ed="abandonner">${toujours ? 'Annuler' : 'Abandonner'}</button><button type="submit" class="fort">${ED.propose ? 'Proposer' : mot}</button></div>`;
function peindrePanneau() {
  const z = panneau(), v = ED.vue, vue = { personne: vuePersonne, ajout: vueAjout, nom: vueNom, recit: vueRecit, metier: vueMetier, honneur: vueHonneur }[v.sorte](v);
  if (!vue) { fermerPanneau(); return; }
  z.innerHTML = `<header class="ed-tete"><div><p>${vue.surtitre}</p><h2>${vue.titre}</h2></div>${vue.lien || ''}<button type="button" class="ed-clore" data-ed="fermer" aria-label="Fermer" title="Fermer (Échap)">${trait(DESSIN.croix)}</button></header>
    <form data-cle="${html(vue.cle)}" data-version="${ED.version}" novalidate><div class="ed-corps"><p class="ed-reprise" hidden>Votre saisie non enregistrée est revenue. <button type="button" data-ed="repartir">Repartir de la fiche</button></p>${vue.corps}</div>${vue.pied || PIED()}</form>`;
  const f = $('form', z); $('.ed-reprise', z).hidden = !reprendre(f); surChangement(f); vue.brancher?.(z);
}
function erreurPanneau(t) { const e = $('#edition .ed-erreur'); if (e) { e.textContent = t || ''; if (t) $('#edition .ed-pied').hidden = false; } }
async function valider() {
  const z = $('#edition'), f = $('form', z), v = ED.vue; if (!f) return; erreurPanneau('');
  const c = valeursChangees(f); if (!c) return;
  await { personne: validerPersonne, ajout: validerAjout, nom: validerNom, recit: validerRecit, metier: validerMetier, honneur: validerHonneur }[v.sorte](c, f);
}
async function envoyer(gestes, f, apres, options) {
  if (!gestes.length) { erreurPanneau('Rien n’a changé.'); return false; }
  const r = await sauver(gestes, { version: +f.dataset.version, ...options });
  if (r.ok || r.abandon) { lacherSaisie(f); if (r.ok) apres?.(r); repeindrePanneau(true); return r.ok; }
  if (r.erreur) erreurPanneau(r.erreur); return false;
}
// Ce qui retire demande une phrase, pas plus : tout s'annule.
function confirmerIci(bouton, phrase, mot, faire) {
  $('#edition .ed-confirme')?.remove();
  const z = document.createElement('div'); z.className = 'ed-confirme'; z.innerHTML = `<p>${phrase} ${ED.propose ? 'Rien ne change avant que ce soit accepté.' : 'Vous pourrez annuler.'}</p><button type="button" class="bouton">Garder</button><button type="button" class="fort">${ED.propose ? 'Proposer' : mot}</button>`;
  (bouton.closest('.ed-rang,.puces') || bouton).after(z); const [non, oui] = $$('button', z); non.onclick = () => { z.remove(); bouton.focus(); }; oui.onclick = faire; oui.focus({ preventScroll: true }); z.scrollIntoView({ block: 'nearest' });
}

/* ---------- La fiche d'une personne ---------- */

const rang = (id, sous, actes = '') => `<div class="ed-rang">${ligne(id, sous)}${actes}</div>`;
const action = (ed, mot, plus = '', icone = 'plus') => `<button type="button" data-ed="${ed}"${plus}>${icone ? trait(DESSIN[icone]) : ''}${mot}</button>`;
const petitBouton = (ed, icone, titre, plus = '') => `<button type="button" class="ed-mini" data-ed="${ed}" aria-label="${titre}" title="${titre}"${plus}>${trait(DESSIN[icone])}</button>`;
function familleDansPanneau(id) {
  const p = P.get(id), f = p.famille, unU = (u, i) => {
    const c = conjointDe(u, id), es = u.enfants;
    return `<div class="ed-union"><h4>${c ? (u.annee || u.lieu ? 'Mariage' : 'Union') : 'Sans conjoint connu'}${p.unions.length > 1 ? ` <small>${i + 1}</small>` : ''}</h4>
      ${c ? rang(c, undefined, petitBouton('ote-parent', 'croix', 'Retirer de ce mariage', ` data-union="${html(u.id)}" data-qui="${html(c)}"`)) : ''}
      <div class="ch-deux">${champ(`u:${u.id}:date`, 'Date du mariage', u.dateInfo.brut, { type: 'date' })}${champ(`u:${u.id}:lieu`, 'Lieu', u.lieu, { sugg: 'lieu' })}</div>
      ${champ(`u:${u.id}:divorce`, 'Divorce', u.divorce, { type: 'divorce' })}
      ${es.length ? `<h5>${pluriel(es.length, 'enfant')}</h5>${es.map((e, j) => rang(e, undefined, `${es.length > 1 ? `${petitBouton('monter', 'haut', 'Monter', ` data-union="${html(u.id)}" data-qui="${html(e)}"${j ? '' : ' disabled'}`)}${petitBouton('descendre', 'bas', 'Descendre', ` data-union="${html(u.id)}" data-qui="${html(e)}"${j < es.length - 1 ? '' : ' disabled'}`)}` : ''}${petitBouton('detacher', 'croix', 'Retirer le lien avec cet enfant', ` data-union="${html(u.id)}" data-qui="${html(e)}"`)}`)).join('')}` : ''}
      <div class="puces">${action('ajout', 'Enfant', ` data-quoi="enfant" data-union="${html(u.id)}"`)}${c ? '' : action('ajout', 'Conjoint', ` data-quoi="conjoint" data-union="${html(u.id)}"`)}${action('retire-union', c ? 'Retirer ce mariage' : 'Retirer cette famille', ` data-union="${html(u.id)}"`, '')}</div></div>`;
  };
  const parent = (role, mot) => (f?.[role] ? rang(f[role], mot, petitBouton('ote-parent', 'croix', `Retirer comme ${mot.toLowerCase()}`, ` data-union="${html(f.id)}" data-qui="${html(f[role])}"`)) : `<div class="puces">${action('ajout', `Ajouter ${role === 'pere' ? 'le père' : 'la mère'}`, ` data-quoi="${role}"`)}</div>`);
  const fratrie = (f?.enfants || []).filter((x) => x !== id);
  return `<h4>Parents</h4>${parent('pere', 'Père')}${parent('mere', 'Mère')}${f ? `<div class="puces">${action('detacher', 'Détacher de ces parents', ` data-union="${html(f.id)}" data-qui="${html(id)}"`, '')}</div>` : ''}
    ${fratrie.length ? `<h5>Frères et sœurs</h5>${fratrie.map((x) => ligne(x)).join('')}` : ''}<div class="puces">${action('ajout', 'Frère ou sœur', ' data-quoi="fratrie"')}</div>
    ${p.unions.map(unU).join('')}<div class="puces ed-bas">${action('ajout', 'Conjoint', ' data-quoi="conjoint"')}${action('ajout', 'Enfant', ' data-quoi="enfant"')}</div>`;
}
function photosDansPanneau(id) {
  const l = imagesDe(id);
  return `${l.length ? `<div class="ed-photos">${l.map((x) => `<button type="button" data-ed="photo" data-cle="${html(cleImage(x))}" class="${x.principale ? 'principale' : ''}" aria-label="${html(x.legende || 'Photo')}"><img src="${x.petit}" alt="" loading="lazy"></button>`).join('')}</div>` : ''}
    <div class="puces">${action('photos', 'Ajouter des photos')}${TACTILE.matches ? action('appareil', 'Prendre une photo', '', 'photo') : ''}</div>${TACTILE.matches ? '' : '<p class="note">Vous pouvez aussi déposer une image ici, ou la coller.</p>'}`;
}
function vuePersonne({ id }) {
  const p = P.get(id); if (!p) return null;
  const metierVies = VIES.metiers.find((x) => x.id === id), honneurs = honneursDe(id), n = p.unions.reduce((a, u) => a + u.enfants.length, 0);
  return {
    cle: `p.${id}`, surtitre: ED.propose ? 'Proposer une correction' : 'Modifier la fiche', titre: html(nomComplet(id)), lien: ED.propose ? '' : `<a class="ed-histo" href="/admin?cible=${cleP(id)}">Historique</a>`,
    corps: section('identite', 'Identité', `<div class="ch-deux">${champ('prenom', 'Prénom usuel', p.prenom)}${champ('nom', 'Nom', p.nom, { sugg: 'nom' })}</div>${champ('prenoms', 'Tous les prénoms', p.prenoms)}${champ('surnom', 'Surnom', p.surnom)}${champ('sexe', 'Sexe', p.sexe, { type: 'choix', options: SEXES })}`, true)
      + section('naissance', 'Naissance', `${champ('naissance.date', 'Date', p.neRaw || null, { type: 'date' })}${champ('naissance.lieu', 'Lieu', p.lieu, { sugg: 'lieu' })}`, true)
      + section('deces', 'Décès', `${champ('vivant', 'En vie', p.vivant, { type: 'choix', options: VIVANT })}${champ('deces.date', 'Date', p.mortRaw || null, { type: 'date' })}${champ('deces.lieu', 'Lieu', p.lieuMort, { sugg: 'lieu' })}`, true)
      + section('metier', 'Métier', champ('metier', 'Métier', p.metier, { sugg: 'metier' }), true)
      + section('biographie', 'Biographie', champ('biographie', 'Sa vie, en quelques paragraphes', p.biographie, { type: 'zone', rangs: 8, place: 'Ce qu’on sait de sa vie. Une ligne vide sépare les paragraphes.' }), Boolean(p.biographie))
      + section('photos', 'Photos', photosDansPanneau(id), true, p.photos?.length || '')
      + section('famille', 'Famille', familleDansPanneau(id), false, n ? pluriel(n, 'enfant') : '')
      + section('notes', 'Notes', champ('notes', 'Notes', p.notes, { type: 'zone', rangs: 4 }))
      + section('adresses', 'Adresses', champ('adresses', 'Adresses', p.adresses, { type: 'lignes', colonnes: [{ k: 'adresse', t: 'Adresse' }, { k: 'lieu', t: 'Ville', sugg: 'lieu' }, { k: 'date', t: 'Époque' }, { k: 'note', t: 'Note' }] }), false, p.adresses.length || '')
      + section('sources', 'Sources et certitude', `${champ('confiance', 'Ce rattachement est', p.confiance, { type: 'choix', options: SURETE })}${champ('sources', 'Sources', p.sources, { type: 'lignes', colonnes: SOURCES_P })}`, false, p.sources.length || '')
      + section('vies', 'Page Vies', `<div class="ch-deux">${champ('vm:groupe', 'Domaine', metierVies?.groupe ?? '', { type: 'selection', options: [['', 'Aucun'], ...VIES.groupes.map((g) => [g.cle, g.nom])] })}${champ('vm:quoi', 'Ce qu’il ou elle faisait', metierVies?.quoi, { place: 'Maître de forges…' })}</div>
        <h5>Honneurs</h5>${honneurs.map((h) => `<div class="ed-rang"><button type="button" class="ed-texte" data-ed="honneur" data-cle="${html(h.cle)}"><b>${html(h.quoi)}</b><span>${html(h.annee || '')}</span></button></div>`).join('')}<div class="puces">${action('honneur', 'Ajouter un honneur')}</div>`, false, honneurs.length || '')
      + (p.nom ? section('famille-nom', `Le nom ${html(nomAffiche(p.nom))}`, `<div class="puces">${action('nom', 'Son histoire', ` data-nom="${html(p.nom)}"`, 'crayon')}${action('nom', 'Ses armoiries', ` data-nom="${html(p.nom)}" data-section="armes"`, '')}${action('nom', 'Le renommer', ` data-nom="${html(p.nom)}" data-section="renommer"`, '')}</div>`) : '')
      + section('retirer', 'Retirer de l’arbre', `<p class="note">La personne disparaît de l’arbre et de ses familles. Rien n’est effacé pour de bon : le changement s’annule.</p><div class="puces">${action('retire-personne', 'Retirer cette personne', '', '')}</div>`),
  };
}
async function validerPersonne(c, f) {
  const { id } = ED.vue, gestes = [], perso = {}, unions = {};
  for (const [k, v] of Object.entries(c)) if (k.startsWith('u:')) { const [, u, ch] = k.split(':'); (unions[u] ||= {})[ch] = v; } else if (!k.startsWith('vm:')) perso[k] = v;
  if (Object.keys(perso).length) gestes.push({ g: 'personne', id, champs: perso });
  for (const [u, champs] of Object.entries(unions)) gestes.push({ g: 'union', id: u, champs });
  if ('vm:groupe' in c || 'vm:quoi' in c) {
    const groupe = lireChamp($('[data-f="vm:groupe"]', f)), quoi = lireChamp($('[data-f="vm:quoi"]', f)), avant = VIES.metiers.some((x) => x.id === id);
    if (groupe && quoi) gestes.push({ g: 'metier', id, champs: { groupe, quoi } }); else if (avant && !groupe) gestes.push({ g: 'metier', id, champs: null }); else if (groupe || quoi) { erreurPanneau('Pour la page Vies, choisissez un domaine et dites ce que la personne faisait.'); return; }
  }
  await envoyer(gestes, f);
}

/* ---------- Ajouter quelqu'un ---------- */

const QUOI = { enfant: 'un enfant', conjoint: 'un conjoint', pere: 'le père', mere: 'la mère', fratrie: 'un frère ou une sœur' };
const ajouter = (de, quoi, plus = {}) => ouvrirPanneau({ sorte: 'ajout', de, quoi, mode: 'neuf', existant: null, ...plus });
const peutAjouter = (id) => ['enfant', 'conjoint', ...['pere', 'mere'].filter((r) => !P.get(id).famille?.[r]), 'fratrie'];
const autreRole = (u, id) => (u.pere === id ? 'mere' : 'pere');
const orphelines = (id) => P.get(id).unions.filter((u) => !conjointDe(u, id) && u.enfants.length); // des enfants dont l'autre parent manque
function couple(x, y, sexeY) { // qui est noté père, qui mère
  const sx = P.get(x)?.sexe, sy = P.get(y)?.sexe || sexeY, mere = sx === 'F' || (!sx && sy === 'M');
  return mere ? { mere: x, ...(y && { pere: y }) } : { pere: x, ...(y && { mere: y }) };
}
function vueAjout(v) {
  const p = P.get(v.de); if (!p) return null; const { de: id, quoi } = v, unions = p.unions;
  if (quoi === 'enfant' && v.union === undefined) v.union = unions.length === 1 ? unions[0].id : unions.length ? null : 'autre';
  if (quoi === 'conjoint' && v.union === undefined) v.union = orphelines(id)[0] ? null : 'autre';
  const u = F.find((x) => x.id === v.union), autre = u && conjointDe(u, id);
  const nomDefaut = quoi === 'enfant' ? P.get(u ? u.pere : p.sexe === 'M' ? id : null)?.nom || (p.sexe === 'M' ? p.nom : '') : quoi === 'pere' || quoi === 'fratrie' ? p.nom : '';
  const sexeDefaut = quoi === 'pere' ? 'M' : quoi === 'mere' ? 'F' : quoi === 'conjoint' ? { M: 'F', F: 'M' }[p.sexe] ?? null : null;
  let lequel = '';
  if (quoi === 'enfant' && unions.length) lequel = `<fieldset class="ed-avec"><legend>${unions.length > 1 ? 'De quel mariage ?' : 'Avec'}</legend>${unions.map((x) => { const c = conjointDe(x, id); return `<label class="coche"><input type="radio" name="union" value="${html(x.id)}"${v.union === x.id ? ' checked' : ''}><span>${c ? html(nomComplet(c)) : 'Parent inconnu'}<small>${[x.annee ? `en ${x.annee}` : '', x.enfants.length ? pluriel(x.enfants.length, 'enfant') : ''].filter(Boolean).join(', ')}</small></span></label>`; }).join('')}<label class="coche"><input type="radio" name="union" value="autre"${v.union === 'autre' ? ' checked' : ''}><span>Quelqu’un d’autre, ou on ne sait pas</span></label></fieldset>`;
  if (quoi === 'conjoint' && orphelines(id).length) lequel = `<fieldset class="ed-avec"><legend>Cette personne est-elle l’autre parent de ses enfants ?</legend>${orphelines(id).map((x) => `<label class="coche"><input type="radio" name="union" value="${html(x.id)}"${v.union === x.id ? ' checked' : ''}><span>Oui, ${x.enfants.length > 1 ? 'de' : 'celui ou celle de'} ${x.enfants.map((e) => html(prenomDe(e))).join(', ')}</span></label>`).join('')}<label class="coche"><input type="radio" name="union" value="autre"${v.union === 'autre' ? ' checked' : ''}><span>Non, une autre union</span></label></fieldset>`;
  const mariage = quoi === 'conjoint' ? `<div class="ch-deux">${champ('m:date', 'Date du mariage', u?.dateInfo.brut ?? null, { type: 'date' })}${champ('m:lieu', 'Lieu du mariage', u?.lieu ?? '', { sugg: 'lieu' })}</div>` : '';
  const neuf = `<div class="ch-deux">${champ('prenom', 'Prénom', '')}${champ('nom', 'Nom', nomDefaut, { sugg: 'nom' })}</div>${champ('sexe', 'Sexe', sexeDefaut, { type: 'choix', options: SEXES })}
    <div class="ed-doublons" aria-live="polite" hidden></div>
    <div class="ch-deux">${champ('naissance.date', 'Naissance', null, { type: 'date' })}${champ('naissance.lieu', 'Lieu', '', { sugg: 'lieu' })}</div>
    ${section('ajout-plus', 'Décès et métier', `<div class="ch-deux">${champ('deces.date', 'Décès', null, { type: 'date' })}${champ('deces.lieu', 'Lieu', '', { sugg: 'lieu' })}</div>${champ('vivant', 'En vie', null, { type: 'choix', options: VIVANT })}${champ('metier', 'Métier', '', { sugg: 'metier' })}`)}`;
  const x = v.existant, deja = x && P.get(x).famille, deplace = deja && (quoi === 'enfant' || quoi === 'fratrie') && deja.id !== (quoi === 'fratrie' ? p.famille?.id : v.union);
  const existe = x ? `${rang(x, undefined, petitBouton('oublie', 'croix', 'Choisir quelqu’un d’autre'))}${deplace ? `<p class="note ed-attention">${html(prenomDe(x))} est déjà enfant ${[deja.pere, deja.mere].filter(Boolean).map((q) => de(nomComplet(q))).join(' et ') || 'd’une autre famille'} : ce lien sera remplacé.</p>` : ''}` : '<div class="ed-qui"></div>';
  return {
    cle: `ajout.${id}.${quoi}`, surtitre: `Ajouter ${QUOI[quoi]}`, titre: html(quoi === 'fratrie' ? `à côté ${de(nomComplet(id))}` : quoi === 'conjoint' ? `pour ${nomComplet(id)}` : de(nomComplet(id))),
    corps: `${lequel}<div class="groupe ed-mode" role="group" aria-label="Qui">${[['neuf', 'Nouvelle personne'], ['existe', 'Déjà dans l’arbre']].map(([k, t]) => `<button type="button" data-ed="mode" data-mode="${k}" aria-pressed="${v.mode === k}">${t}</button>`).join('')}</div>${v.mode === 'neuf' ? neuf : existe}${mariage}`,
    pied: PIED('Ajouter', true),
    brancher: (z) => {
      $$('.ed-avec input', z).forEach((r) => { r.onchange = () => { v.union = r.value; repeindrePanneau(); }; });
      if ($('.ed-qui', z)) { const interdits = interditsPour(v); chercheur($('.ed-qui', z), { texte: 'Prénom, nom, ville ou année', garder: (q) => !interdits.has(q.id), choisir: (id) => { v.existant = id; repeindrePanneau(); } }); if (!petit()) $('.ed-qui input', z).focus(); }
      const f = $('form', z); f.addEventListener('input', () => montrerDoublons(f)); montrerDoublons(f);
    },
  };
}
function interditsPour({ de: id, quoi, union }) { // ceux qui rendraient l'arbre impossible, ou qui sont déjà là
  const r = new Set([id]), p = P.get(id);
  if (quoi === 'enfant' || quoi === 'fratrie') { for (const x of ancetres(id).keys()) r.add(x); for (const x of (quoi === 'fratrie' ? p.famille?.enfants : F.find((u) => u.id === union)?.enfants) || []) r.add(x); }
  if (quoi === 'pere' || quoi === 'mere') for (const x of gensAval(id)) r.add(x);
  if (quoi === 'conjoint') for (const u of p.unions) r.add(conjointDe(u, id));
  return r;
}
function gensAval(id) { const s = new Set([id]); for (const x of s) for (const e of enfantsDe(x)) s.add(e); return s; }
function montrerDoublons(f) {
  const z = $('.ed-doublons', f); if (!z) return; const val = (k) => $(`[data-f="${k}"] input`, f)?.value || '';
  const l = doublons(P, { prenom: val('prenom'), nom: val('nom'), annee: anDeDate(lireDate(val('naissance.date')).valeur || '') }), interdits = interditsPour(ED.vue);
  z.hidden = !l.length; z.innerHTML = l.length ? `<p>Peut-être déjà dans l’arbre :</p>${l.map((id) => `<button type="button" class="ed-double" ${interdits.has(id) ? 'disabled' : `data-ed="prendre" data-qui="${html(id)}"`}>${portrait(P.get(id), couleurDe(id))}<span class="t"><b>${html(nomComplet(id))}</b><i>${html([annees(P.get(id)), P.get(id).lieu].filter(Boolean).join(', '))}</i></span><em>${interdits.has(id) ? 'déjà liée' : 'C’est elle'}</em></button>`).join('')}` : '';
}
function gestesAjout(v, c, f) {
  const { de, quoi } = v, p = P.get(de), gestes = [], qui = v.mode === 'existe' ? v.existant : '+1';
  if (v.mode === 'neuf') {
    const champs = {}; for (const z of $$('[data-f]', f)) if (!z.dataset.f.startsWith('m:')) { const x = lireChamp(z); if (x?.erreur) { direDate(z); $('input', z).focus(); return null; } if (x !== null) champs[z.dataset.f] = x; }
    if (!champs.prenom && !champs.nom) { erreurPanneau('Donnez au moins un prénom ou un nom.'); return null; }
    gestes.push({ g: 'personne', id: '+1', neuf: true, champs });
  } else if (!qui) { erreurPanneau('Choisissez d’abord la personne.'); return null; }
  const sexe = v.mode === 'neuf' ? gestes[0].champs.sexe : P.get(qui).sexe;
  const enfanter = (union) => { // dans cette famille ; s'il en avait une autre, ce lien-là est remplacé
    const avant = v.mode === 'existe' && P.get(qui).famille;
    if (avant && avant.id !== union) gestes.push({ g: 'enfant', union: avant.id, id: qui, present: false });
    gestes.push({ g: 'enfant', union, id: qui, present: true });
    const famille = F.find((x) => x.id === union), ne = v.mode === 'neuf' ? anDeDate(gestes[0].champs['naissance.date'] || '') : P.get(qui).ne;
    if (famille && ne && famille.enfants.every((e) => P.get(e).ne != null)) { // rangé à sa place parmi ses frères et sœurs
      const l = famille.enfants.filter((e) => e !== qui), i = l.findIndex((e) => P.get(e).ne > ne); if (i >= 0) gestes.push({ g: 'ordre', union, enfants: [...l.slice(0, i), qui, ...l.slice(i)] });
    }
  };
  if (quoi === 'enfant') {
    if (!v.union) { erreurPanneau('Dites de quel mariage il s’agit.'); return null; }
    if (v.union !== 'autre') enfanter(v.union); else { gestes.push({ g: 'union', id: '+2', neuf: true, champs: couple(de) }); enfanter('+2'); }
  } else if (quoi === 'fratrie') {
    if (p.famille) enfanter(p.famille.id); else { gestes.push({ g: 'union', id: '+2', neuf: true }, { g: 'enfant', union: '+2', id: de, present: true }); enfanter('+2'); }
  } else if (quoi === 'conjoint') {
    if (!v.union) { erreurPanneau('Dites si cette personne est l’autre parent des enfants.'); return null; }
    const date = lireChamp($('[data-f="m:date"]', f)), lieu = lireChamp($('[data-f="m:lieu"]', f)); if (date?.erreur) return null;
    const mariage = { ...(date && { date }), ...(lieu && { lieu }) };
    if (v.union !== 'autre') gestes.push({ g: 'union', id: v.union, champs: { [autreRole(F.find((x) => x.id === v.union), de)]: qui, ...mariage } });
    else gestes.push({ g: 'union', id: '+2', neuf: true, champs: { ...couple(de, qui, sexe), ...mariage } });
  } else if (p.famille) gestes.push({ g: 'union', id: p.famille.id, champs: { [quoi]: qui } });
  else gestes.push({ g: 'union', id: '+2', neuf: true, champs: { [quoi]: qui } }, { g: 'enfant', union: '+2', id: de, present: true });
  return gestes;
}
async function validerAjout(c, f) {
  const v = ED.vue, gestes = gestesAjout(v, c, f); if (!gestes) return;
  const r = await sauver(gestes, { version: +f.dataset.version, ancre: v.de });
  if (!r.ok) { if (r.erreur) erreurPanneau(r.erreur); return; }
  lacherSaisie(f); fermerPanneau(); const neuf = r.ids?.['+1'] || v.existant; if (r.ids?.['+1']) ED.repli[neuf] = v.de;
  if (etat.vue !== 'arbre' || !neuf) return;
  if (!monde.d.pos.has(neuf)) { const plan = planCourant; faireVenir([neuf]); rappelerOrdre(plan); replacer(false, v.de); } // plus ancien que ce que l'arbre montre : on le fait venir sans tout ranger à nouveau
  choisir(neuf); if (petit()) volet(false);
}

/* ---------- Un nom de famille : son histoire, ses armoiries, l'orthographe ---------- */

const porteurs = (nom) => [...P.values()].filter((p) => p.nom === nom).length;
function vueNom(v) {
  if (!porteurs(v.nom) && porteurs(ED.renomme[v.nom])) v.nom = ED.renomme[v.nom];
  const { nom } = v;
  const f = HISTOIRES.get(nom) || {}, a = ARMES.get(nom)?.[0], maison = maisonDe(nom), n = porteurs(nom), lieu = f.lieu || {};
  return {
    cle: `n.${nom}`, surtitre: 'Modifier le nom', titre: html(nom),
    corps: `${maison.length > 1 ? `<div class="puces ed-maison" role="group" aria-label="Orthographe">${maison.map((x) => `<button type="button" data-ed="nom" data-nom="${html(x)}" aria-pressed="${x === nom}">${html(x)} <small>${porteurs(x)}</small></button>`).join('')}</div>` : ''}`
      + section('histoire', 'Histoire', champ('accroche', 'En une phrase', f.accroche, { type: 'zone', rangs: 2 }) + champ('origine', 'D’où vient le nom', f.origine, { type: 'zone', rangs: 5 }) + champ('sens', 'Le sens du nom', f.sens, { type: 'zone', rangs: 2 }) + champ('histoire', 'Ce qu’a fait la famille', f.histoire, { type: 'zone', rangs: 8 }) + champ('doutes', 'Ce qui reste incertain', f.doutes, { type: 'zone' }) + champ('confiance', 'Cette histoire est', f.confiance || 'sure', { type: 'choix', options: SURETE }), true)
      + section('armes', 'Armoiries', `${a ? `<figure class="ed-blason"><img src="${imageArmes(a.fichier)}" alt="Armes actuelles"></figure>` : '<p class="note">Aucune image pour ce nom.</p>'}<div class="puces">${action('blason-envoi', a ? 'Envoyer une autre image' : 'Envoyer une image')}${action('blason-choix', 'Choisir parmi celles présentes', ' aria-expanded="false"', '')}${a ? action('blason-masque', 'Masquer', '', '') : ''}</div><div class="ed-blasons" hidden></div>
        ${a ? champ('a:texte', 'Légende de l’image', a.legende || '') + champ('a:source', 'D’où vient l’image', a.source || '') : ''}${champ('armes', 'Description du blason', f.armes, { type: 'zone', rangs: 2 })}${champ('devise', 'Devise', f.devise)}`, true)
      + section('lieux', 'Lieux et repères', `<div class="ch-deux">${champ('l:nom', 'Berceau', lieu.nom, { place: 'Château, lieu-dit' })}${champ('l:commune', 'Commune', lieu.commune, { sugg: 'lieu' })}</div>${champ('l:departement', 'Département', lieu.departement)}${champ('lieux', 'Châteaux et lieux', f.lieux, { type: 'lignes', colonnes: [{ k: 'nom', t: 'Lieu' }, { k: 'commune', t: 'Commune', sugg: 'lieu' }, { k: 'note', t: 'Note', zone: true }] })}${champ('reperes', 'Repères dans le temps', f.reperes, { type: 'lignes', mode: 'paires', colonnes: [{ k: 'a', t: 'Année' }, { k: 't', t: 'Ce qui s’est passé', zone: true }] })}${champ('eteinte', 'La famille est éteinte', f.eteinte ?? null, { type: 'choix', options: VIVANT })}`)
      + section('sources-nom', 'Sources', champ('sources', 'Sources', f.sources, { type: 'lignes', colonnes: SOURCES_T }), false, f.sources?.length || '')
      + section('renommer', 'Renommer', `<p class="note">Change le nom de toutes les personnes qui s’écrivent « ${html(nom)} » : ${pluriel(n, 'personne')}. L’histoire et les armoiries suivent.</p><label class="ch"><span class="ch-t">Nouvelle orthographe</span><input class="ed-vers" value="" placeholder="${html(nom)}" autocomplete="off"></label><div class="puces">${action('renomme', n > 1 ? `Renommer ${nombre(n)} personnes` : 'Renommer cette personne', '', '')}</div>`),
  };
}
const validerNom = (c, f) => envoyer(gestesNom(ED.vue.nom, c, f), f);
function gestesNom(nom, c, f) {
  const champs = {}, armes = {}, gestes = [];
  for (const [k, v] of Object.entries(c)) if (k.startsWith('a:')) armes[k.slice(2)] = v; else if (!k.startsWith('l:')) champs[k] = v;
  if (Object.keys(c).some((k) => k.startsWith('l:'))) { const l = Object.fromEntries(['nom', 'commune', 'departement'].map((k) => [k, lireChamp($(`[data-f="l:${k}"]`, f))])); champs.lieu = Object.values(l).some(Boolean) ? l : null; }
  if (Object.keys(champs).length) gestes.push({ g: 'nom', nom, champs });
  if (Object.keys(armes).length) gestes.push({ g: 'armes', nom, champs: armes });
  return gestes;
}
function envoyerBlason(nom) {
  const i = document.createElement('input'); i.type = 'file'; i.accept = 'image/*';
  i.onchange = async () => {
    const f = i.files[0]; if (!f) return; let image; try { image = await lireImage(f); } catch { avertir('Ce navigateur ne sait pas lire cette image. Exportez-la en PNG ou en JPEG.', { erreur: true }); return; }
    const transparent = /png|webp|gif|svg/.test(f.type), rendre = (cote) => { const k = Math.min(1, cote / Math.max(image.width, image.height)), t = document.createElement('canvas'); t.width = Math.round(image.width * k); t.height = Math.round(image.height * k); const x = t.getContext('2d'); if (!transparent) { x.fillStyle = '#fff'; x.fillRect(0, 0, t.width, t.height); } x.imageSmoothingQuality = 'high'; x.drawImage(image, 0, 0, t.width, t.height); return new Promise((ok) => t.toBlob(ok, transparent ? 'image/png' : 'image/jpeg', 0.9)); };
    avertir('Envoi de l’image…', { duree: 60000 });
    const grande = await rendre(1400), g = await api('/api/photos', grande, { type: grande.type, entetes: { 'X-Taille': 'grande' } });
    const petite = await rendre(320), p = g.fichier ? await api('/api/photos', petite, { type: petite.type, entetes: { 'X-Taille': 'petite', 'X-Pour': g.fichier } }) : g;
    if (!p.fichier) { avertir(p.erreur, { erreur: true }); return; }
    if ((await sauver([{ g: 'armes', nom, champs: { photo: g.fichier } }])).ok) repeindrePanneau();
  };
  i.click();
}
function choisirBlason(b) {
  const z = $('#edition .ed-blasons'); z.hidden = !z.hidden; b.setAttribute('aria-expanded', !z.hidden); if (z.hidden) return;
  const l = new Map((chargerArmes.lu?.armes || []).map((a) => [a.fichier, a.nom]));
  z.innerHTML = [...l].map(([f, n]) => `<button type="button" data-ed="blason" data-fichier="${html(f)}" title="${html(n)}"><img src="${imageArmes(f)}" alt="Armes ${html(de(n))}" loading="lazy"><small>${html(n)}</small></button>`).join(''); z.scrollIntoView({ block: 'nearest' });
}
async function renommer() {
  const { nom } = ED.vue, vers = $('#edition .ed-vers').value.trim(), n = porteurs(nom);
  if (!vers || vers === nom) { avertir('Écrivez d’abord la nouvelle orthographe.', { erreur: true }); $('#edition .ed-vers').focus(); return; }
  if (!await demander({ titre: `Renommer « ${nom} » en « ${vers} » ?`, texte: `${n > 1 ? `${nombre(n)} personnes changeront` : 'Une personne changera'} de nom. ${ED.propose ? 'Rien ne change avant que ce soit accepté.' : 'Vous pourrez annuler.'}`, oui: ED.propose ? 'Proposer' : 'Renommer', non: 'Garder' })) return;
  ED.renomme = { [nom]: vers, [vers]: nom }; // dans les deux sens : « Annuler » ramène l’ancien if (carteChoisie === nom) carteChoisie = vers;
  const r = await sauver([{ g: 'renommer', de: nom, vers }]); if (r.ok) { lacherSaisie($('#edition form')); ED.vue.nom = vers; repeindrePanneau(true); }
}

/* ---------- Vies : récits, métiers, honneurs ---------- */

function vueRecit({ id }) {
  const r = (chargerVies.lu?.recits || []).find((x) => x.id === id) || {};
  return {
    cle: `r.${id || 'neuf'}`, surtitre: id ? 'Modifier le récit' : 'Nouveau récit', titre: id ? html(r.titre) : 'Raconter',
    corps: champ('titre', 'Titre', r.titre) + champ('accroche', 'En une phrase', r.accroche, { type: 'zone', rangs: 2 }) + champ('texte', 'Le récit', r.texte, { type: 'zone', rangs: 12, place: 'Une ligne vide sépare les paragraphes.' }) + champ('personnes', 'Les personnes', (r.personnes || []).filter((x) => P.has(x.id)), { type: 'gens' })
      + `<div class="ch-deux">${champ('epoque', 'Époque', r.epoque, { place: '1914-1918' })}${champ('lieux', 'Lieux', r.lieux, { type: 'lignes', mode: 'simple', colonnes: [{ k: 't', t: 'Lieu', sugg: 'lieu' }] })}</div>`
      + section('recit-sources', 'Sources et certitude', champ('confiance', 'Ce récit est', r.confiance || 'sure', { type: 'choix', options: SURETE }) + champ('doutes', 'Ce qui reste incertain', r.doutes, { type: 'zone' }) + champ('sources', 'Sources', r.sources, { type: 'lignes', colonnes: SOURCES_T }))
      + (id ? `<div class="puces ed-bas">${action('retire-recit', 'Retirer ce récit', '', '')}</div>` : ''),
    brancher: (z) => { const zone = $('.ch-qui', z), liste = zone.previousElementSibling, poser = () => chercheur(zone, { texte: 'Ajouter une personne', garder: (p) => !$$('.ch-gens', liste).some((x) => x.dataset.qui === p.id), choisir: (qui) => { liste.insertAdjacentHTML('beforeend', rangGens({ id: qui })); const f = $('form', z); garderBrouillon(f); surChangement(f); poser(); $('.ch-gens:last-child input', liste).focus(); } }); poser(); },
  };
}
async function validerRecit(c, f) {
  const { id } = ED.vue;
  if (!id) { const tout = Object.fromEntries($$('[data-f]', f).map((z) => [z.dataset.f, lireChamp(z)])); if (!tout.titre || !tout.texte || !tout.personnes.length) { erreurPanneau('Un récit demande un titre, un texte et au moins une personne.'); return; } const champs = Object.fromEntries(Object.entries(tout).filter(([, v]) => v !== null && !(Array.isArray(v) && !v.length))); await envoyer([{ g: 'recit', id: '+1', neuf: true, champs }], f, (r) => { ED.vue.id = r.ids['+1']; if (etat.vue === 'vies') montrerVies(ED.vue.id); }); return; }
  await envoyer(Object.keys(c).length ? [{ g: 'recit', id, champs: c }] : [], f);
}
function champQui(v) { return v.id ? '' : '<div class="ch"><span class="ch-t">Personne</span><div class="ed-qui"></div></div>'; }
const brancherQui = (v) => (z) => { if ($('.ed-qui', z)) { chercheur($('.ed-qui', z), { texte: 'Prénom, nom, ville ou année', garder: () => true, choisir: (id) => { v.id = id; repeindrePanneau(); } }); if (!petit()) $('.ed-qui input', z).focus(); } };
function vueMetier(v) {
  const m = VIES.metiers.find((x) => x.id === v.id);
  return {
    cle: `m.${v.id || v.groupe}`, surtitre: m ? 'Métier dans Vies' : 'Ajouter quelqu’un', titre: v.id ? html(nomComplet(v.id)) : html(VIES.groupes.find((g) => g.cle === v.groupe)?.nom || 'Un métier'),
    corps: champQui(v) + champ('groupe', 'Domaine', m?.groupe ?? v.groupe ?? '', { type: 'selection', options: [['', 'Choisir'], ...VIES.groupes.map((g) => [g.cle, g.nom])] }) + champ('quoi', 'Ce qu’il ou elle faisait', m?.quoi ?? (v.id ? P.get(v.id).metier : ''), { sugg: 'metier' }) + (m ? `<div class="puces ed-bas">${action('retire-metier', 'Retirer de la page Vies', '', '')}</div>` : ''),
    pied: PIED(m ? 'Enregistrer' : 'Ajouter', !m), brancher: brancherQui(v),
  };
}
async function validerMetier(c, f) {
  const { id } = ED.vue, groupe = lireChamp($('[data-f="groupe"]', f)), quoi = lireChamp($('[data-f="quoi"]', f));
  if (!id || !groupe || !quoi) { erreurPanneau('Choisissez la personne, un domaine, et dites ce qu’elle faisait.'); return; }
  if (await envoyer([{ g: 'metier', id, champs: { groupe, quoi } }], f)) fermerPanneau();
}
function vueHonneur(v) {
  const h = v.cle && VIES.honneurs.find((x) => x.id === v.id && x.cle === v.cle);
  return {
    cle: `h.${v.id || 'neuf'}.${v.cle || ''}`, surtitre: h ? 'Modifier un honneur' : 'Ajouter un honneur', titre: v.id ? html(nomComplet(v.id)) : 'Pour qui ?',
    corps: champQui(v) + champ('quoi', 'Quoi', h?.quoi, { place: 'Croix de guerre 1914-1918' }) + `<div class="ch-deux">${champ('famille', 'Sorte', h?.famille ?? 'Autre', { type: 'selection', options: FAMILLES_HONNEUR.map((x) => [x, x]) })}${champ('annee', 'Année', h?.annee)}</div>` + champ('pour', 'Pour quoi', h?.pour, { type: 'zone', rangs: 2 })
      + section('honneur-sources', 'Sources et certitude', champ('confiance', 'Cet honneur est', h?.confiance || 'sure', { type: 'choix', options: SURETE }) + champ('sources', 'Sources', h?.sources, { type: 'lignes', colonnes: SOURCES_T })) + (h ? `<div class="puces ed-bas">${action('retire-honneur', 'Retirer cet honneur', '', '')}</div>` : ''),
    pied: PIED(h ? 'Enregistrer' : 'Ajouter', !h), brancher: brancherQui(v),
  };
}
async function validerHonneur(c, f) {
  const { id, cle } = ED.vue, quoi = lireChamp($('[data-f="quoi"]', f));
  if (!id || !quoi) { erreurPanneau('Choisissez la personne et dites de quel honneur il s’agit.'); return; }
  if (cle) { await envoyer(Object.keys(c).length ? [{ g: 'honneur', id, cle, champs: c }] : [], f); return; }
  const champs = Object.fromEntries($$('[data-f]', f).map((z) => [z.dataset.f, lireChamp(z)]).filter(([, v]) => v !== null && !(Array.isArray(v) && !v.length)));
  if (await envoyer([{ g: 'honneur', id, neuf: true, champs }], f)) fermerPanneau();
}

/* ---------- Les clics du panneau ---------- */

const accord = (id, mot) => (P.get(id)?.sexe === 'F' ? `${mot}e` : mot);
function surClicPanneau(e) {
  const b = e.target.closest('button'); if (!b || b.disabled || b.closest('.choix')) return;
  const x = b.dataset, v = ED.vue, f = $('#edition form');
  if (b.classList.contains('pers') && x.id) { ouvrirPanneau({ sorte: 'personne', id: x.id }); return; }
  const gestes = (g, ensuite) => sauver(g).then((r) => { if (r.ok) { ensuite?.(); repeindrePanneau(); } });
  const id = v?.id, u = x.union && F.find((q) => q.id === x.union);
  switch (x.ed) {
    case 'fermer': fermerPanneau(); break;
    case 'abandonner': lacherSaisie(f); if ($('.ed-pied.toujours', f)) fermerPanneau(); else peindrePanneau(); break;
    case 'repartir': lacherSaisie(f); peindrePanneau(); break;
    case 'ajout': ajouter(id, x.quoi, x.union ? { union: x.union } : {}); break;
    case 'mode': v.mode = x.mode; repeindrePanneau(); break;
    case 'prendre': garderBrouillon(f); v.mode = 'existe'; v.existant = x.qui; repeindrePanneau(); break;
    case 'oublie': v.existant = null; repeindrePanneau(); break;
    case 'monter': case 'descendre': { const l = [...u.enfants], i = l.indexOf(x.qui), j = i + (x.ed === 'monter' ? -1 : 1); [l[i], l[j]] = [l[j], l[i]]; gestes([{ g: 'ordre', union: u.id, enfants: l }]); break; }
    case 'detacher': confirmerIci(b, `${html(prenomDe(x.qui))} ne sera plus ${accord(x.qui, 'noté')} comme enfant ${[u.pere, u.mere].filter(Boolean).map((q) => html(de(prenomDe(q)))).join(' et ') || 'de cette famille'}. La fiche reste.`, 'Détacher', () => gestes([{ g: 'enfant', union: u.id, id: x.qui, present: false }])); break;
    case 'ote-parent': if (x.qui) confirmerIci(b, `${html(prenomDe(x.qui))} ne sera plus ${accord(x.qui, 'noté')} dans cette famille${u.enfants.length > 1 ? ` de ${u.enfants.length} enfants` : ''}. La fiche reste.`, 'Retirer', () => gestes([!!u.pere + !!u.mere + u.enfants.length > 2 ? { g: 'union', id: u.id, champs: { [u.pere === x.qui ? 'pere' : 'mere']: null } } : { g: 'retirer', type: 'union', id: u.id }])); break;
    case 'retire-union': confirmerIci(b, `Ce lien disparaît${u.enfants.length ? ', et les enfants ne sont plus rattachés à ces parents' : ''}. Les fiches restent.`, 'Retirer', () => gestes([{ g: 'retirer', type: 'union', id: u.id }])); break;
    case 'retire-personne': confirmerIci(b, `${html(nomComplet(id))} disparaîtra de l’arbre et de ses familles.`, 'Retirer', async () => { const proche = P.get(id).parents[0] || conjointDe(P.get(id).unions[0] || {}, id) || null; if (etat.choisi === id) etat.choisi = null; const r = await sauver([{ g: 'retirer', type: 'personne', id }], { ancre: proche }); if (r.ok) { lacherSaisie(f); fermerPanneau(); if (etat.vue === 'arbre' && proche) choisir(proche); } else if (P.has(id) && etat.vue === 'arbre') choisir(id, { suivre: false }); }); break;
    case 'photos': choisirPhotos(id); break;
    case 'appareil': choisirPhotos(id, true); break;
    case 'photo': ouvrirGalerie(id, x.cle); break;
    case 'honneur': ouvrirPanneau({ sorte: 'honneur', id, cle: x.cle }); break;
    case 'nom': ouvrirPanneau({ sorte: 'nom', nom: x.nom, section: x.section }); break;
    case 'blason-envoi': envoyerBlason(v.nom); break;
    case 'blason-choix': choisirBlason(b); break;
    case 'blason': gestes([{ g: 'armes', nom: v.nom, champs: { fichier: x.fichier } }]); break;
    case 'blason-masque': gestes([{ g: 'armes', nom: v.nom, champs: null }]); break;
    case 'renomme': renommer(); break;
    case 'retire-recit': confirmerIci(b, 'Ce récit ne paraîtra plus.', 'Retirer', () => sauver([{ g: 'retirer', type: 'recit', id }]).then((r) => { if (r.ok) fermerPanneau(); })); break;
    case 'retire-metier': confirmerIci(b, 'La personne ne sera plus dans les métiers de Vies.', 'Retirer', () => sauver([{ g: 'metier', id, champs: null }]).then((r) => { if (r.ok) fermerPanneau(); })); break;
    case 'retire-honneur': confirmerIci(b, 'Cet honneur ne paraîtra plus.', 'Retirer', () => sauver([{ g: 'honneur', id, cle: v.cle, champs: null }]).then((r) => { if (r.ok) fermerPanneau(); })); break;
  }
}

/* ---------- Sur la fiche : un crayon, et la ligne devient son champ ---------- */

const LIGNES = {
  identite: (p) => `<div class="ch-deux">${champ('prenom', 'Prénom', p.prenom)}${champ('nom', 'Nom', p.nom, { sugg: 'nom' })}</div>`,
  naissance: (p) => champ('naissance.date', 'Naissance', p.neRaw || null, { type: 'date' }) + champ('naissance.lieu', 'Lieu', p.lieu, { sugg: 'lieu' }),
  deces: (p) => champ('deces.date', 'Décès', p.mortRaw || null, { type: 'date' }) + champ('deces.lieu', 'Lieu', p.lieuMort, { sugg: 'lieu' }) + champ('vivant', 'En vie', p.vivant, { type: 'choix', options: VIVANT }),
  prenoms: (p) => champ('prenoms', 'Tous les prénoms', p.prenoms),
  metier: (p) => champ('metier', 'Métier', p.metier, { sugg: 'metier' }),
  biographie: (p) => champ('biographie', 'Biographie', p.biographie, { type: 'zone', rangs: 10, place: 'Une ligne vide sépare les paragraphes.' }),
  notes: (p) => champ('notes', 'Notes', p.notes, { type: 'zone', rangs: 5 }),
  raison: (p) => { const r = raisonDe(p.id) || {}; return `${r.id && r.id !== p.id ? `<p class="note">Cette explication est notée pour ${html(nomComplet(r.id))}. Elle vaut aussi pour ses descendants qui ont gardé ce nom.</p>` : ''}${champ('titre', 'Titre', r.titre, { place: `Pourquoi ${nomAffiche(p.nom || '')} ?` })}${champ('texte', 'L’explication', r.texte, { type: 'zone', rangs: 7 })}${champ('doutes', 'Ce qui reste incertain', r.doutes, { type: 'zone' })}${champ('confiance', 'Cette explication est', r.confiance || 'probable', { type: 'choix', options: SURETE })}${champ('sources', 'Sources', r.sources, { type: 'lignes', colonnes: SOURCES_T })}`; },
  celebre: (p) => { const e = VIP.get(p.id) || {}; return champ('accroche', 'Qui était-ce, en une phrase', e.accroche, { type: 'zone', rangs: 2 }) + champ('court', 'Nom court, sous le portrait', e.court) + champ('faits', 'Dates marquantes', e.faits, { type: 'lignes', mode: 'paires', colonnes: [{ k: 'a', t: 'Année' }, { k: 't', t: 'Ce qui s’est passé', zone: true }] }) + champ('wiki', 'Page Wikipédia', e.wiki, { place: 'https://' }); },
  union: (p, u) => champ('date', 'Date du mariage', u.dateInfo.brut, { type: 'date' }) + champ('lieu', 'Lieu', u.lieu, { sugg: 'lieu' }),
};
// L'histoire d'un nom, rubrique par rubrique : les mêmes champs que dans le panneau.
const CHAMPS_NOM = {
  accroche: ['En une phrase', (f) => champ('accroche', 'En une phrase', f.accroche, { type: 'zone', rangs: 2 })],
  origine: ['D’où vient le nom', (f) => champ('origine', 'D’où vient le nom', f.origine, { type: 'zone', rangs: 5 }) + champ('sens', 'Le sens du nom', f.sens, { type: 'zone', rangs: 2 }) + `<div class="ch-deux">${champ('l:nom', 'Berceau', f.lieu?.nom, { place: 'Château, lieu-dit' })}${champ('l:commune', 'Commune', f.lieu?.commune, { sugg: 'lieu' })}</div>${champ('l:departement', 'Département', f.lieu?.departement)}`],
  histoire: ['Ce qu’a fait la famille', (f) => champ('histoire', 'Ce qu’a fait la famille', f.histoire, { type: 'zone', rangs: 9 }) + champ('eteinte', 'La famille est éteinte', f.eteinte ?? null, { type: 'choix', options: VIVANT })],
  doutes: ['Ce qui reste incertain', (f) => champ('doutes', 'Ce qui reste incertain', f.doutes, { type: 'zone' }) + champ('confiance', 'Cette histoire est', f.confiance || 'sure', { type: 'choix', options: SURETE })],
  reperes: ['Repères', (f) => champ('reperes', 'Repères dans le temps', f.reperes, { type: 'lignes', mode: 'paires', colonnes: [{ k: 'a', t: 'Année' }, { k: 't', t: 'Ce qui s’est passé', zone: true }] })],
  lieux: ['Châteaux et lieux', (f) => champ('lieux', 'Châteaux et lieux', f.lieux, { type: 'lignes', colonnes: [{ k: 'nom', t: 'Lieu' }, { k: 'commune', t: 'Commune', sugg: 'lieu' }, { k: 'note', t: 'Note', zone: true }] })],
  blason: ['Blason et devise', (f) => champ('armes', 'Description du blason', f.armes, { type: 'zone', rangs: 2 }) + champ('devise', 'Devise', f.devise)],
  sources: ['Sources', (f) => champ('sources', 'Sources', f.sources, { type: 'lignes', colonnes: SOURCES_T })],
};
const manqueNom = { accroche: (f) => f.accroche, origine: (f) => f.origine || f.sens || f.lieu, histoire: (f) => f.histoire, reperes: (f) => f.reperes?.length, lieux: (f) => f.lieux?.length, blason: (f) => f.armes || f.devise, sources: (f) => f.sources?.length };
function editerLigne(quelle, union, nom) { ED.ligne = { id: etat.choisi, quelle, union, nom }; poserLigne(); $('#contenu .ed-ligne :is(input,textarea)')?.focus(); }
const viserCrayon = (l) => $(`#contenu [data-ed="ligne"][data-champ-ed="${l.quelle}"]`)?.focus({ preventScroll: true }); // au clavier, on repart d’où l’on était
function fermerLigne() { const l = ED.ligne; ED.ligne = null; remplir(); if (l) queueMicrotask(() => viserCrayon(l)); } // les crayons reviennent juste après
function poserLigne() {
  const l = ED.ligne; if (!l || $('#contenu .ed-ligne')) return;
  const p = P.get(l.id), u = l.union && F.find((x) => x.id === l.union); if (l.id !== etat.choisi || (l.nom ? !etat.nom : !p) || (l.quelle === 'union' && !u)) { ED.ligne = null; return; }
  const form = document.createElement('form'); form.className = 'ed-ligne'; form.noValidate = true; form.dataset.cle = `l.${l.nom || l.id}.${l.quelle}${l.union ? `.${l.union}` : ''}`; form.dataset.version = ED.version;
  form.innerHTML = `<p class="ed-reprise" hidden>Saisie non enregistrée reprise. <button type="button" data-ed="ligne-repartir">Repartir de la fiche</button></p>${l.nom ? CHAMPS_NOM[l.quelle.slice(2)][1](HISTOIRES.get(l.nom) || {}) : LIGNES[l.quelle](p, u)}<div class="ed-pied toujours"><p class="ed-erreur" role="alert"></p><button type="button" data-ed="ligne-non">Annuler</button><button type="submit" class="fort">${ED.propose ? 'Proposer' : 'Enregistrer'}</button></div>`;
  const rangee = $(`#contenu .fiche > [data-champ="${l.quelle}"]`), titre = l.quelle === 'union' ? $(`#contenu h3[data-union="${CSS.escape(l.union)}"]`) : $(`#contenu :is(h3[data-champ="${l.quelle}"], [data-bloc="${l.quelle}"])`);
  if (l.quelle === 'identite') { const q = $('#contenu .qui'); q.after(form); $('h2', q).classList.add('ed-cache'); }
  else if (rangee) { rangee.replaceChildren(form); rangee.classList.add('ed-ouverte'); }
  else if (titre) { titre.after(form); if (!titre.matches('h3')) titre.classList.add('ed-cache'); if (l.quelle !== 'union') for (let n = form.nextElementSibling; n && n.matches(titre.matches('h3') ? 'p,ul,ol,dl,details,button.suite' : '.reperes,.credit') && !n.matches('.ed-manque'); n = n.nextElementSibling) n.classList.add('ed-cache'); }
  else ($('#contenu .ed-manque') || $('#contenu .ed-actes')).after(form);
  $('.ed-reprise', form).hidden = !reprendre(form); form.scrollIntoView({ block: 'nearest' });
}
function gestesLigne(l, c, form) {
  if (l.nom) return gestesNom(l.nom, c, form);
  if (l.quelle === 'union') return [{ g: 'union', id: l.union, champs: c }];
  if (l.quelle === 'raison') return [{ g: 'raison', id: raisonDe(l.id)?.id || l.id, champs: 'texte' in c && !c.texte && raisonDe(l.id) ? null : c }]; // un texte vidé retire l'explication
  return [{ g: l.quelle === 'celebre' ? 'celebre' : 'personne', id: l.id, champs: c }];
}
async function validerLigne(form) {
  const l = ED.ligne, c = valeursChangees(form); if (!c) return;
  if (!Object.keys(c).length) { lacherSaisie(form); fermerLigne(); return; }
  ED.ligne = null;
  const r = await sauver(gestesLigne(l, c, form), { version: +form.dataset.version });
  if (r.ok || r.abandon) { lacherSaisie(form); if (r.abandon) remplir(); queueMicrotask(() => viserCrayon(l)); return; }
  ED.ligne = l; if (!form.isConnected) poserLigne(); const e = $('#contenu .ed-ligne .ed-erreur'); if (e) e.textContent = r.erreur || '';
}

/* ---------- Décorer les pages : la fiche, les noms, les vies, les ancêtres ---------- */

const actes = (...l) => `<div class="ed-actes">${l.join('')}</div>`;
const bouton = (ed, mot, icone, plus = '') => `<button type="button" data-ed="${ed}"${plus}>${icone ? trait(DESSIN[icone]) : ''}${mot}</button>`;
// Ce qui n'est pas encore noté : une ligne de la fiche comme les autres, dont la valeur est « Ajouter ». Elle s'ouvre sur place.
const aAjouter = (k, t, plus = '', ed = 'ligne') => `<div class="ed-vide"${k ? ` data-champ="${k}"` : ''}><dt>${t}</dt><dd><button type="button" data-ed="${ed}"${k ? ` data-champ-ed="${k}"` : ''}${plus}>Ajouter</button></dd></div>`;
function decorerFiche() {
  if (ED.vue && etat.choisi && etat.choisi !== ED.vue.choisi) { ED.vue.choisi = etat.choisi; if (ED.vue.sorte === 'personne') { garderBrouillon($('#edition form')); ED.vue = { sorte: 'personne', id: etat.choisi, choisi: etat.choisi }; peindrePanneau(); } } // le panneau suit la personne choisie
  const nomFiche = $('#contenu .qui.nom');
  if (nomFiche && etat.nom && !etat.choisi && !$('#contenu .ed-actes')) {
    const n = etat.seul ? etat.nom : chefDe(etat.nom), h = $('#contenu .histoire'), fiche = h?.dataset.fiche || n, f = HISTOIRES.get(fiche) || {};
    nomFiche.insertAdjacentHTML('afterend', actes(bouton('nom', 'Tout modifier', 'crayon', ` data-nom="${html(n)}"`), bouton('nom', 'Renommer', '', ` data-nom="${html(n)}" data-section="renommer"`)));
    const plume = (k) => crayon('ligne', `Modifier : ${CHAMPS_NOM[k][0].toLowerCase()}`, ` data-champ-ed="n:${k}" data-nom="${html(fiche)}"`);
    for (const t of $$('[data-bloc^="n:"]', h || contenu)) (t.matches('details') ? $('summary', t) : t).insertAdjacentHTML('beforeend', plume(t.dataset.bloc.slice(2)));
    const armes = $('#contenu h3[data-armes]'); armes?.insertAdjacentHTML('beforeend', crayon('nom', 'Modifier les armoiries', ` data-nom="${html(armes.dataset.armes)}" data-section="armes"`));
    const vides = Object.keys(manqueNom).filter((k) => !manqueNom[k](f)), l = [...vides.map((k) => aAjouter(`n:${k}`, CHAMPS_NOM[k][0], ` data-nom="${html(fiche)}"`)), ...(armes ? [] : [aAjouter('', 'Armoiries', ` data-nom="${html(n)}" data-section="armes"`, 'nom')])];
    if (l.length) (h || $('#contenu .ed-actes')).insertAdjacentHTML('afterend', `<dl class="fiche ed-manque">${l.join('')}</dl>`);
    if (ED.ligne) poserLigne(); return;
  }
  const id = etat.choisi, qui = $('#contenu .qui'); if (!id || !qui || !P.has(id) || $('#contenu .ed-actes')) { if (ED.ligne) poserLigne(); return; }
  const p = P.get(id);
  qui.insertAdjacentHTML('afterend', actes(bouton('fiche', 'Modifier', 'crayon'), bouton('menu-ajout', 'Ajouter', 'plus', ' aria-haspopup="menu" aria-expanded="false"'), bouton('fiche-photos', 'Photo', 'photo')));
  ($('h2 span', qui) || $('h2', qui)).insertAdjacentHTML('beforeend', crayon('ligne', 'Modifier le nom', ' data-champ-ed="identite"'));
  for (const r of $$('#contenu .fiche > [data-champ]')) $('dd', r).insertAdjacentHTML('beforeend', crayon('ligne', `Modifier : ${$('dt', r).textContent.toLowerCase()}`, ` data-champ-ed="${r.dataset.champ}"`));
  for (const t of $$('#contenu h3[data-champ]')) t.insertAdjacentHTML('beforeend', t.dataset.champ === 'adresses' ? crayon('fiche', 'Modifier les adresses', ' data-section="adresses"') : crayon('ligne', `Modifier : ${t.textContent.toLowerCase()}`, ` data-champ-ed="${t.dataset.champ}"`));
  for (const t of $$('#contenu h3[data-union]')) t.insertAdjacentHTML('beforeend', crayon('ligne', 'Modifier ce mariage', ` data-champ-ed="union" data-union="${html(t.dataset.union)}"`));
  for (const t of $$('#contenu [data-bloc]')) t.insertAdjacentHTML('beforeend', t.dataset.bloc === 'raison' ? crayon('ligne', 'Modifier cette explication', ' data-champ-ed="raison"') : crayon('ligne', 'Modifier ce qu’on dit de cette personnalité', ' data-champ-ed="celebre"'));
  for (const t of $$('#contenu [data-panneau]')) t.insertAdjacentHTML('beforeend', crayon('fiche', t.dataset.panneau === 'famille' ? 'Modifier la famille' : 'Modifier les sources et la certitude', ` data-section="${t.dataset.panneau}"`));
  $('#contenu h3[data-panneau="sources"]')?.insertAdjacentHTML('afterend', '<button type="button" class="bouton joindre" data-ed="document">＋ Ajouter un document</button>');
  for (const t of $$('#contenu li[data-honneur]')) t.insertAdjacentHTML('beforeend', crayon('honneur', 'Modifier cet honneur', ` data-qui="${html(id)}" data-cle="${html(t.dataset.honneur)}"`));
  for (const t of $$('#contenu .vers-recit')) avecCrayon(t, 'recit', 'Modifier ce récit', ` data-qui="${html(t.dataset.lire)}"`);
  const pere = p.famille?.pere, autreNom = p.nom && pere && P.get(pere).nom && !maisonDe(p.nom).includes(P.get(pere).nom); // il ne porte pas le nom de son père : on peut dire pourquoi
  const manque = [['naissance', 'Naissance', p.neInfo.brut || p.lieu], ['deces', 'Décès', p.mortInfo.brut || p.lieuMort || p.vivant === true], ['metier', 'Métier', p.metier], ['prenoms', 'Tous ses prénoms', p.prenoms], ['biographie', 'Biographie', p.biographie], ['raison', 'Pourquoi ce nom ?', !autreNom || raisonDe(id)], ['notes', 'Notes', p.notes]].filter((x) => !x[2]);
  if (manque.length) { const l = manque.map(([k, t]) => aAjouter(k, t)).join(''), d = $('#contenu > .fiche'); if (d) d.insertAdjacentHTML('beforeend', l); else $('#contenu .ed-actes').insertAdjacentHTML('afterend', `<dl class="fiche">${l}</dl>`); }
  const vides = ['pere', 'mere'].filter((r) => !p.famille?.[r]);
  if (vides.length) {
    const slots = `<div class="ed-vides">${vides.map((r) => bouton('vide', `<span>${r === 'pere' ? 'Père inconnu' : 'Mère inconnue'}</span><em>Ajouter</em>`, 'plus', ` data-quoi="${r}"`)).join('')}</div>`;
    const titre = $$('#contenu h3').find((t) => t.textContent === 'Parents');
    if (titre) { let n = titre; while (n.nextElementSibling?.matches('.pers')) n = n.nextElementSibling; n.insertAdjacentHTML('afterend', slots); } else $('#contenu > .actes').insertAdjacentHTML('afterend', `<h3>Parents</h3>${slots}`);
  }
  if (!imagesDe(id).length) { const m = qui.querySelector(':scope > .portrait'); if (m) { const b = document.createElement('button'); b.type = 'button'; b.className = 'ed-sans-photo'; b.dataset.ed = 'fiche-photos'; b.title = 'Ajouter une photo'; b.setAttribute('aria-label', 'Ajouter une photo'); m.replaceWith(b); b.append(m); b.insertAdjacentHTML('beforeend', `<i>${trait(DESSIN.plus)}</i>`); } }
  poserLigne();
}
function menuAjout(b) {
  const deja = $('#ed-menu'); if (deja) { fermerAjout(); return; }
  const id = etat.choisi, m = document.createElement('div'); m.id = 'ed-menu'; m.setAttribute('role', 'menu'); m.innerHTML = peutAjouter(id).map((q) => `<button type="button" role="menuitem" data-quoi="${q}">${maj(QUOI[q])}</button>`).join('');
  m.insertAdjacentHTML('beforeend', '<button type="button" role="menuitem" data-quoi="document">Document</button>');
  document.body.append(m); const r = b.getBoundingClientRect(); m.style.left = `${Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8))}px`; m.style.top = `${r.bottom + 6 + m.offsetHeight > innerHeight ? r.top - m.offsetHeight - 6 : r.bottom + 6}px`; b.setAttribute('aria-expanded', 'true');
  m.onclick = (e) => { const q = e.target.closest('[data-quoi]'); if (q) { fermerAjout(); if (q.dataset.quoi === 'document') joindreDocument(id); else ajouter(id, q.dataset.quoi); } };
  m.onkeydown = (e) => { e.stopPropagation(); const l = $$('button', m), i = l.indexOf(document.activeElement); if (e.key === 'Escape') { fermerAjout(); b.focus(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); l[(i + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length].focus(); } else if (e.key === 'Tab') fermerAjout(); };
  $('button', m).focus();
}
function fermerAjout() { $('#ed-menu')?.remove(); $('[data-ed="menu-ajout"][aria-expanded="true"]')?.setAttribute('aria-expanded', 'false'); }
const avecCrayon = (b, ed, titre, plus) => { if (b.parentNode.classList.contains('ed-avec-crayon')) return; const d = document.createElement('div'); d.className = 'ed-avec-crayon'; b.replaceWith(d); d.append(b); d.insertAdjacentHTML('beforeend', crayon(ed, titre, plus)); };
function decorerNoms() {
  const d = $('#noms li.ouvert .detail'); if (!d || $('.ed-actes', d)) return; const nom = $('.rang', d.closest('li')).dataset.ouvrir;
  d.insertAdjacentHTML('afterbegin', actes(bouton('nom', 'Tout modifier', 'crayon', ` data-nom="${html(nom)}"`), bouton('nom', 'Armoiries', '', ` data-nom="${html(nom)}" data-section="armes"`), bouton('nom', 'Renommer', '', ` data-nom="${html(nom)}" data-section="renommer"`)));
  const SECTIONS = { reperes: 'lieux', lieux: 'lieux', blason: 'armes', sources: 'sources-nom' }, h = $('.histoire', d);
  for (const t of $$('[data-bloc^="n:"]', h || d)) { const k = t.dataset.bloc.slice(2); (t.matches('details') ? $('summary', t) : t).insertAdjacentHTML('beforeend', crayon('nom', `Modifier : ${CHAMPS_NOM[k][0].toLowerCase()}`, ` data-nom="${html(h.dataset.fiche)}" data-section="${SECTIONS[k] || 'histoire'}" data-viser="${k === 'blason' ? 'armes' : k}"`)); }
  for (const b of $$('.grille-pers > .pers', d)) avecCrayon(b, 'personne', `Modifier ${nomComplet(b.dataset.id)}`, ` data-qui="${html(b.dataset.id)}"`);
}
function decorerVies() {
  const page = $('#vies .page'); if (!page) return;
  if (!$('.ed-actes', page)) { const b = partVies === 'recits' ? bouton('recit', 'Écrire un récit', 'plus') : partVies === 'honneurs' ? bouton('honneur', 'Ajouter un honneur', 'plus') : partVies === 'metiers' ? bouton('metier', 'Ajouter quelqu’un', 'plus') : ''; if (b) $('.puces', page)?.insertAdjacentHTML('afterend', actes(b)); }
  for (const r of $$('.recit', page)) if (!$('.ed-crayon', r)) $('.recit-gens', r).insertAdjacentHTML('beforeend', crayon('recit', 'Modifier ce récit', ` data-qui="${html($('.recit-tete', r).dataset.recit)}"`));
  for (const g of $$('.groupe-m.ouvert', page)) if (!$('.ed-actes', g)) { const cle = $('[data-groupe]', g).dataset.groupe; for (const b of $$('.pers', g)) avecCrayon(b, 'metier', `Modifier le métier de ${nomComplet(b.dataset.id)}`, ` data-qui="${html(b.dataset.id)}"`); g.insertAdjacentHTML('beforeend', actes(bouton('metier', 'Ajouter quelqu’un', 'plus', ` data-groupe-ed="${html(cle)}"`))); }
  for (const s of $$('.honneurs', page)) {
    const titre = $('h2', s).firstChild.textContent.trim(), famille = FAMILLES_HONNEUR.find((f) => (TITRES_HONNEUR[f] || f) === titre), vus = new Map();
    for (const b of $$('.grille-pers > .pers', s)) { const id = b.dataset.id, n = vus.get(id) || 0; vus.set(id, n + 1); const h = honneursDe(id).filter((x) => (FAMILLES_HONNEUR.includes(x.famille) ? x.famille : 'Autre') === famille).sort((a, c) => anDe(a.annee) - anDe(c.annee))[n]; if (h) avecCrayon(b, 'honneur', `Modifier cet honneur`, ` data-qui="${html(id)}" data-cle="${html(h.cle)}"`); }
  }
  for (const b of $$('.grille-pers.celebres > .pers', page)) avecCrayon(b, 'personne', `Modifier ${nomComplet(b.dataset.id)}`, ` data-qui="${html(b.dataset.id)}"`);
}
function decorerAncetres() {
  const svg = $('#stats .eventail'); if (!svg || svg.dataset.ed) return; svg.dataset.ed = 1;
  const montrees = PageAncetres.dessinees(), chemins = placesAncetres(etat.moi, montrees), traits = $$(':scope .tout > path', svg), rayons = couronnesDe(montrees || 1).bords; // zéro au-delà de huit générations : la toile montre elle-même où ajouter (ancetres.js)
  let k = 0; const signes = [];
  for (let n = 0; n < montrees; n++) for (let i = 0; i < 2 ** (n + 1); i++, k++) {
    const c = [...i.toString(2).padStart(n + 1, '0')].map((x) => (x === '0' ? 'p' : 'm')).join(''), enfant = c.length === 1 ? etat.moi : chemins.get(c.slice(0, -1)), t = traits[k];
    if (!t?.classList.contains('trou') || !enfant) continue;
    const role = c.at(-1) === 'p' ? 'pere' : 'mere', mot = `Ajouter ${role === 'pere' ? 'le père' : 'la mère'} ${de(nomComplet(enfant))}`;
    t.classList.add('ajout'); t.dataset.ajout = enfant; t.dataset.quoi = role; t.setAttribute('tabindex', '0'); t.setAttribute('role', 'button'); t.setAttribute('aria-label', mot); t.insertAdjacentHTML('beforeend', `<title>${html(mot)}</title>`);
    if (n < 5) { const a = -Math.PI / 2 + Math.PI * (i + 0.5) / 2 ** (n + 1), r = (rayons[n] + rayons[n + 1]) / 2, x = Math.sin(a) * r, y = -Math.cos(a) * r, d = n < 3 ? 6 : 3.5; signes.push(`M${(x - d).toFixed(1)},${y.toFixed(1)}h${2 * d}M${x.toFixed(1)},${(y - d).toFixed(1)}v${2 * d}`); }
  }
  if (signes.length) $('.tout', svg).insertAdjacentHTML('beforeend', `<path class="signes" d="${signes.join('')}"/>`);
  if ($('#stats .ed-places')) return; // seul l'éventail a été redessiné
  const trous = [...directs].sort((a, b) => a[1].length - b[1].length).flatMap(([id]) => ['pere', 'mere'].filter((r) => !P.get(id).famille?.[r]).map((r) => [id, r]));
  if (trous.length) $('#stats .haut2')?.insertAdjacentHTML('afterend', `<section class="ed-places"><h2>Places à compléter</h2><p class="note">Les parents encore inconnus les plus proches.</p><div class="ed-vides">${trous.slice(0, 8).map(([id, r]) => bouton('ajout-de', `<span>${r === 'pere' ? 'Père' : 'Mère'} ${html(de(nomComplet(id)))}</span><em>Ajouter</em>`, 'plus', ` data-qui="${html(id)}" data-quoi="${r}"`)).join('')}</div></section>`);
  for (const b of $$('#stats .memes .pers, #stats details.tous .pers')) avecCrayon(b, 'personne', `Modifier ${nomComplet(b.dataset.id)}`, ` data-qui="${html(b.dataset.id)}"`);
}
function clicPage(e) {
  const t = e.target.closest?.('[data-ajout]'); if (t) { e.preventDefault(); e.stopPropagation(); ajouter(t.dataset.ajout, t.dataset.quoi); return; }
  const b = e.target.closest?.('button[data-ed]'); if (!b || (b.closest('form[data-cle]') && !b.dataset.ed.startsWith('ligne-'))) return; e.preventDefault(); e.stopPropagation(); const x = b.dataset;
  if (x.ed === 'fiche') ouvrirPanneau({ sorte: 'personne', id: etat.choisi, section: x.section });
  else if (x.ed === 'document') joindreDocument(etat.choisi);
  else if (x.ed === 'menu-ajout') menuAjout(b);
  else if (x.ed === 'fiche-photos') { if (imagesDe(etat.choisi).length) ouvrirPanneau({ sorte: 'personne', id: etat.choisi, section: 'photos' }); else choisirPhotos(etat.choisi); }
  else if (x.ed === 'ligne') { if (petit()) volet(true); if (ED.ligne) { ED.ligne = null; remplir(); queueMicrotask(() => editerLigne(x.champEd, x.union, x.nom)); } else editerLigne(x.champEd, x.union, x.nom); }
  else if (x.ed === 'ligne-non') fermerLigne();
  else if (x.ed === 'ligne-repartir') { lacherSaisie(b.closest('form')); if (ED.ligne) { remplir(); queueMicrotask(poserLigne); } }
  else if (x.ed === 'vide') ajouter(etat.choisi, x.quoi);
  else if (x.ed === 'ajout-de') ajouter(x.qui, x.quoi);
  else if (x.ed === 'personne') ouvrirPanneau({ sorte: 'personne', id: x.qui });
  else if (x.ed === 'nom') ouvrirPanneau({ sorte: 'nom', nom: x.nom, section: x.section, viser: x.viser });
  else if (x.ed === 'recit') ouvrirPanneau({ sorte: 'recit', id: x.qui || null });
  else if (x.ed === 'metier') ouvrirPanneau({ sorte: 'metier', id: x.qui || null, groupe: x.groupeEd });
  else if (x.ed === 'honneur') ouvrirPanneau({ sorte: 'honneur', id: x.qui || null, cle: x.cle });
}

/* ---------- Clic droit (menu.js) ---------- */

function proposerActions() {
  if (typeof ajouterActions !== 'function') return;
  const a = (texte, icone, faire, plus) => ({ groupe: 'modifier', texte, icone: DESSIN[icone] || icone, faire, ...plus });
  ajouterActions('personne', ({ id }) => [a('Modifier', 'crayon', () => ouvrirPanneau({ sorte: 'personne', id })),
    a('Ajouter', 'plus', undefined, { sous: peutAjouter(id).map((q) => ({ texte: maj(QUOI[q]), faire: () => ajouter(id, q) })) }),
    a('Ajouter une photo', 'photo', () => choisirPhotos(id)),
    !ED.propose && a('Historique des changements', 'M8 2.500a5.500 5.500 0 1 1-5.500 5.500M2.500 3v3h3M8 5v3.200l2 1.300', () => { location.href = `/admin?cible=${cleP(id)}`; }, { plus: true })]);
  ajouterActions('nom', ({ nom, seul }) => { const n = seul ? nom : chefDe(nom); return [a('Modifier l’histoire du nom', 'crayon', () => ouvrirPanneau({ sorte: 'nom', nom: n })), a('Renommer', 'crayon', () => ouvrirPanneau({ sorte: 'nom', nom: n, section: 'renommer' }), { plus: true })]; });
  ajouterActions('union', ({ u }) => { const x = u.pere || u.mere || u.enfants[0]; return [a('Modifier ce mariage', 'crayon', () => ouvrirPanneau({ sorte: 'personne', id: x, section: 'famille' })), ...(u.pere || u.mere ? [a('Ajouter un enfant', 'plus', () => ajouter(x, 'enfant', { union: u.id }))] : [])]; });
  ajouterActions('recit', ({ id }) => [a('Modifier le récit', 'crayon', () => ouvrirPanneau({ sorte: 'recit', id }))]);
  ajouterActions('photo', ({ id }) => (id ? [a('Gérer les photos', 'photo', () => ouvrirGalerie(id))] : []));
}

/* ---------- Départ ---------- */

async function demarrerEdition() {
  ED.version = chargerFamille.version || 0;
  if (APERCU != null) return; // un état passé se regarde, sans rien changer
  const moi = await api('/api/moi'); if (!(moi.admin && moi.modifiable) && !moi.proposer) return; // qui ne peut que regarder n'a rien de plus
  ED.admin = true; ED.propose = !moi.admin; document.documentElement.classList.add('editeur'); proposerActions(); monde.demander(); // l'éventail montre où ajouter un parent ; « admin » : peut modifier ; « propose » : ses changements attendent
  const pages = [[contenu, decorerFiche], [$('#noms'), decorerNoms], [$('#vies'), decorerVies], [$('#stats'), decorerAncetres]];
  for (const [z, decorer] of pages) { new MutationObserver(decorer).observe(z, { childList: true, subtree: true }); z.addEventListener('click', clicPage, true); z.addEventListener('keydown', (e) => { if (e.target.dataset?.ajout && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); clicPage(e); } }); decorer(); }
  brancherFormulaires(contenu); // ses écoutes ne concernent que les formulaires ouverts sur la fiche
  contenu.addEventListener('submit', (e) => { if (e.target.matches('.ed-ligne')) { e.preventDefault(); validerLigne(e.target); } });
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#ed-menu,[data-ed="menu-ajout"]')) fermerAjout(); });
  addEventListener('resize', fermerAjout);
  addEventListener('popstate', () => { ED.ligne = null; fermerAjout(); });
  // Une autre fenêtre a pu modifier l'arbre : on le relit quand on revient, si rien n'est en cours.
  const verifier = async () => { if (document.hidden || ED.occupe || ED.ligne || $('#edition form .ed-pied:not([hidden]):not(.toujours)') || $('#recadrage')?.open) return; const m = await api('/api/moi'); if (m.version != null && m.version !== ED.version) { await rechargerDonnees(); repeindrePanneau(true); } };
  addEventListener('focus', verifier); document.addEventListener('visibilitychange', verifier);
  if (moi.version !== ED.version) rechargerDonnees();
}
document.addEventListener('genealogie:pret', demarrerEdition);
