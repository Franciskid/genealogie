// Les souvenirs sur les fiches, pour tous. Pour un proche qui propose : ce qui attend, marqué « en attente »
// sur l'arbre et sur les fiches, et la liste « Mes propositions ». Se charge après editer.js.

const PROP = { liste: [], cles: new Set(), gens: new Set(), peut: false, propose: false }; // peut : écrire ici ; propose : ses changements attendent
const ETATS = { attente: 'En attente', acceptee: 'Acceptée', acceptee_modifiee: 'Acceptée après retouche', refusee: 'Refusée', retiree: 'Retirée' };
const jourDit = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

// Ceux que touche un changement : la personne, et les membres d'une famille.
function gensTouches(g) {
  const c = g.champs || {}, u = (g.g === 'union' || g.union) && F.find((x) => x.id === (g.union || g.id));
  return [['personne', 'photo', 'metier', 'honneur', 'souvenir', 'enfant', 'retirer', 'raison', 'celebre'].includes(g.g) && g.id, ...(g.references || []), c.pere, c.mere, ...(u ? [u.pere, u.mere] : [])].filter((x) => x && P.has(x));
}
async function lirePropositions() {
  let d; try { const r = await fetch('/api/propositions', { cache: 'no-store' }); if (!r.ok) return; d = await r.json(); } catch { return; }
  const avant = PROP.liste.filter((p) => p.etat === 'attente').map((p) => p.id).join();
  PROP.liste = d.propositions;
  const attente = PROP.liste.filter((p) => p.etat === 'attente');
  PROP.cles = new Set(attente.flatMap((p) => p.gestes.map((g) => g.cle).filter(Boolean)));
  PROP.gens = new Set(attente.flatMap((p) => p.gestes.flatMap(gensTouches)));
  boutonPropositions(); decorerSouvenirs(); monde.demander();
  return avant !== attente.map((p) => p.id).join(); // ce qui attend a changé
}
async function retirerProposition(id, avecSuites) {
  const r = await api('/api/propositions/retirer', { id, ...(avecSuites && { avec_suites: true }) });
  if (r.suites) { if (await demander({ titre: 'D’autres propositions en dépendent', texte: 'Elles seraient retirées avec celle-ci.', lignes: r.suites.map((s) => html(s.resume)), oui: 'Tout retirer', non: 'Garder' })) await retirerProposition(id, true); return; }
  if (r.erreur) { avertir(r.erreur, { erreur: true }); return; }
  await lirePropositions(); await rechargerDonnees(); peindreMiennes();
  avertir('Proposition retirée.');
}

/* ---------- « Mes propositions » ---------- */

function boutonPropositions() {
  let b = $('#b-propositions');
  if (!PROP.liste.length) { b?.remove(); return; }
  if (!b) {
    b = document.createElement('button'); b.type = 'button'; b.id = 'b-propositions'; b.title = 'Mes propositions';
    b.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 3.500h10v13H5zM7.500 7h5M7.500 10h5M7.500 13h3"/></svg><em hidden></em>';
    $('#b-theme').before(b); b.onclick = ouvrirMiennes;
  }
  const n = PROP.liste.filter((p) => p.etat === 'attente').length, em = $('em', b);
  em.hidden = !n; em.textContent = n; b.setAttribute('aria-label', n ? `Mes propositions, ${n} en attente` : 'Mes propositions');
}
function peindreMiennes() {
  const d = $('#miennes'); if (!d?.open) return;
  d.innerHTML = `<div class="m-tete"><h2>Mes propositions</h2><button type="button" data-clore aria-label="Fermer">×</button></div>
    <p class="doux">Vos changements se voient chez vous, et chez les autres une fois acceptés.</p>
    ${PROP.liste.length ? `<ul>${PROP.liste.map((p) => `<li class="${p.etat}"><p class="m-quoi">${html(p.resume)}</p><p class="doux">${jourDit(p.quand)} · <span>${ETATS[p.etat] || html(p.etat)}</span></p>${p.mot ? `<p class="m-mot">« ${html(p.mot)} »</p>` : ''}${p.etat === 'attente' ? `<button type="button" class="bouton" data-retirer="${html(p.id)}">Retirer</button>` : ''}</li>`).join('')}</ul>` : '<p class="doux">Vous n’avez encore rien proposé.</p>'}`;
}
async function ouvrirMiennes() {
  let d = $('#miennes');
  if (!d) {
    d = document.createElement('dialog'); d.id = 'miennes'; d.className = 'feuille'; d.setAttribute('aria-label', 'Mes propositions'); document.body.append(d);
    d.addEventListener('keydown', (e) => e.stopPropagation());
    d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-clore]')) d.close(); const b = e.target.closest('[data-retirer]'); if (b) { b.disabled = true; retirerProposition(b.dataset.retirer); } });
  }
  d.showModal(); peindreMiennes(); if (await lirePropositions()) await rechargerDonnees(); peindreMiennes();
}

/* ---------- Les souvenirs ---------- */

const souvenirsDe = (id) => chargerFamille.lu?.personnes.find((p) => p.id === id)?.souvenirs || [];
function decorerSouvenirs() {
  const id = etat.choisi, deja = $('#contenu .souvenirs'), qui = $('#contenu .qui');
  if (!id || !P.has(id) || !qui) return;
  const l = souvenirsDe(id), attente = PROP.propose && PROP.gens.has(id);
  const code = `${attente ? '<p class="en-attente">Des changements proposés sur cette fiche attendent d’être acceptés. <button type="button" class="suite" data-miennes>Mes propositions</button></p>' : ''}${l.length || PROP.peut ? `<h3>Souvenirs</h3>${l.map((s) => `<figure><blockquote>${html(s.texte).replace(/\n/g, '<br>')}</blockquote><figcaption>${html(s.auteur)}${PROP.cles.has(s.cle) ? ' <span class="attente">en attente</span>' : PROP.peut ? ` <button type="button" class="suite" data-oter-souvenir="${html(s.cle)}">Retirer</button>` : ''}</figcaption></figure>`).join('')}${PROP.peut ? '<button type="button" class="bouton" data-souvenir>Ajouter un souvenir</button>' : ''}` : ''}`;
  if (!code) { deja?.remove(); return; }
  const z = deja || Object.assign(document.createElement('section'), { className: 'souvenirs' });
  if (z.dataset.code !== code) { z.dataset.code = code; z.innerHTML = code; } // sans quoi l'observateur tournerait sans fin
  if (!deja) $('#contenu').append(z); else if (z !== $('#contenu').lastElementChild && !z.nextElementSibling?.matches('.ed-confirme')) $('#contenu').append(z);
}
function ecrireSouvenir(id) {
  let d = $('#souvenir');
  if (!d) { d = document.createElement('dialog'); d.id = 'souvenir'; d.className = 'feuille'; document.body.append(d); d.addEventListener('keydown', (e) => e.stopPropagation()); }
  d.setAttribute('aria-label', `Un souvenir ${de(nomComplet(id))}`);
  d.innerHTML = `<form><div class="m-tete"><h2>Un souvenir ${html(de(prenomDe(id)))}</h2><button type="button" data-clore aria-label="Fermer">×</button></div>
    <label>Ce dont vous vous souvenez<textarea name="texte" maxlength="5000" rows="7" required></textarea></label>
    <label>Raconté par<input name="auteur" type="text" maxlength="120" required value="${html(MOI ? nomComplet(MOI) : '')}"></label>
    <p class="erreur" role="alert" hidden></p>
    <button type="submit" class="fort">${ED.propose ? 'Proposer' : 'Ajouter'}</button></form>`;
  d.onclick = (e) => { if (e.target === d || e.target.closest('[data-clore]')) d.close(); };
  const f = $('form', d);
  f.onsubmit = async (e) => {
    e.preventDefault();
    const texte = f.elements.texte.value.trim(), auteur = f.elements.auteur.value.trim(), err = $('.erreur', f), b = $('[type="submit"]', f);
    if (!texte || !auteur) { err.hidden = false; err.textContent = 'Il faut le souvenir, et le nom de la personne qui le raconte.'; return; }
    b.disabled = true; const r = await sauver([{ g: 'souvenir', id, neuf: true, champs: { texte, auteur } }]); b.disabled = false;
    if (r.ok) { d.close(); decorerSouvenirs(); } else if (r.erreur) { err.hidden = false; err.textContent = r.erreur; }
  };
  d.showModal(); f.elements.texte.focus();
}

/* ---------- Sur l'arbre : un tireté autour de ce qui attend ---------- */

function marquerAttente() {
  const avant = monde.surligner;
  monde.surligner = (c, visibles, k) => {
    avant?.(c, visibles, k);
    if (!ED.propose || !PROP.gens.size) return;
    c.save(); c.lineWidth = Math.max(1.5, 1.5 / k); c.setLineDash([6, 4]); c.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--texte');
    for (const [g, x, y] of visibles) if (PROP.gens.has(g.id)) { c.beginPath(); c.roundRect(x - 3, y - 4, g.w + 6, g.h + 8, 10); c.stroke(); }
    c.restore();
  };
}

document.addEventListener('genealogie:pret', async () => {
  contenu.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return; const id = etat.choisi;
    if ('souvenir' in b.dataset) ecrireSouvenir(id);
    else if ('miennes' in b.dataset) ouvrirMiennes();
    else if (b.dataset.oterSouvenir && await demander({ titre: 'Retirer ce souvenir ?', texte: ED.propose ? 'Rien ne change avant que ce soit accepté.' : 'Vous pourrez annuler.', oui: ED.propose ? 'Proposer' : 'Retirer', non: 'Garder' })) sauver([{ g: 'souvenir', id, cle: b.dataset.oterSouvenir, champs: null }]).then(decorerSouvenirs);
  });
  new MutationObserver(decorerSouvenirs).observe(contenu, { childList: true });
  document.addEventListener('genealogie:donnees', decorerSouvenirs);
  decorerSouvenirs();
  if (window.APERCU != null) return;
  let moi; try { moi = await (await fetch('/api/moi', { cache: 'no-store' })).json(); } catch { return; }
  if (moi.admin ? !moi.modifiable : !moi.proposer) return;
  PROP.peut = true; PROP.propose = Boolean(moi.proposer); decorerSouvenirs();
  if (typeof ajouterActions === 'function') ajouterActions('personne', ({ id }) => [{ groupe: 'modifier', texte: 'Ajouter un souvenir', icone: 'M2.500 3.500h11v8h-6l-3 2.500v-2.500h-2z', faire: () => { choisir(id, { suivre: false }); ecrireSouvenir(id); } }]);
  if (!moi.proposer) return;
  marquerAttente();
  document.addEventListener('genealogie:propositions', lirePropositions);
  // Acceptée ou refusée entre-temps : on le voit en revenant sur la fenêtre.
  const revoir = async () => { if (!document.hidden && !ED.occupe && !ED.ligne && await lirePropositions()) { await rechargerDonnees(); peindreMiennes(); } };
  addEventListener('focus', revoir); document.addEventListener('visibilitychange', revoir);
  await lirePropositions();
});
