// « Vue d'ensemble » : les dernières visites, les derniers changements, les invités, puis l'état des données,
// avec des listes qui mènent à l'arbre. « o », ce que la page d'administration prête (voir admin.js).

function vueEnsemble(o) {
  const CONTROLES = [
    ['erreurs', 'Erreurs très probables', 'Des dates qui ne peuvent presque sûrement pas être vraies.'],
    ['sansDate', 'Sans aucune date', 'Ni naissance ni décès.'],
    ['sansLieu', 'Sans aucun lieu', 'Ni naissance, ni décès, ni adresse.'],
    ['sansSource', 'Sans aucune source', 'Rien ne dit d’où vient ce qu’on sait.'],
    ['sansPortrait', 'Personnalités sans portrait', 'Celles que le site met en avant sans image.'],
  ];
  const LOT = 100, E = { ouvert: '', combien: LOT, cherche: '', etat: null, brut: null };

  /* ---------- L'état des données ---------- */

  async function lireEtat() {
    if (o.perime() || !E.brut) { // après une annulation, on repart de ce que dit le serveur
      E.brut = o.perime() ? await o.api('/donnees/famille.json') : chargerFamille.lu;
    }
    await new Promise((r) => setTimeout(r, 30)); // la page s'affiche d'abord
    const e = controlerDonnees(E.brut), gens = new Map(E.brut.personnes.map((p) => [p.id, p]));
    e.sansPortrait = [...VIP.keys()].filter((id) => gens.has(id) && !P.get(id)?.photo);
    E.etat = { ...e, gens };
  }
  const nomDe = (p, id) => (p ? `${p.prenom ? `${html(p.prenom)} ` : ''}<b>${html(p.nom ? nomAffiche(p.nom) : '')}</b>` : html(id));
  const texteDe = (p) => (p ? [p.prenom, p.nom].filter(Boolean).join(' ') : '');
  const ansDe = (p) => [p?.naissance?.date, p?.deces?.date].map((d) => (d ? analyserDate(d).court : '')).some(Boolean) ? [p.naissance?.date, p.deces?.date].map((d) => (d ? analyserDate(d).court : '')).join(' – ') : '';
  const lienVers = (id, texte) => (P.has(id) ? `<a href="/personne/${encodeURIComponent(id)}" data-p="${html(id)}">${texte}</a>` : `<span>${texte}</span>`);
  const motifs = (m) => m.map((x) => `${html(x.quoi)}${x.avec ? ` (${lienVers(x.avec, nomDe(E.etat.gens.get(x.avec), x.avec))})` : ''}`).join(' ; ');
  function gensDe(cle) { // la liste d'un contrôle, triée par nom, puis filtrée
    const g = E.etat.gens, l = E.etat[cle].map((x) => (typeof x === 'string' ? { id: x } : x)), tri = new Intl.Collator('fr');
    l.sort((a, b) => tri.compare(cleTriNom(g.get(a.id)?.nom || ''), cleTriNom(g.get(b.id)?.nom || '')) || tri.compare(g.get(a.id)?.prenom || '', g.get(b.id)?.prenom || ''));
    const q = plat(E.cherche.trim());
    return q ? l.filter((x) => plat(texteDe(g.get(x.id))).includes(q)) : l;
  }
  const rang = (x) => { const p = E.etat.gens.get(x.id), a = ansDe(p); return `<li>${lienVers(x.id, nomDe(p, x.id))}${a ? `<small>${a}</small>` : ''}${x.motifs ? `<p>${motifs(x.motifs)}</p>` : ''}</li>`; };
  function detail(cle) {
    const l = gensDe(cle), reste = l.length - E.combien;
    return `<ul>${l.slice(0, E.combien).map(rang).join('')}</ul>${l.length ? '' : '<p class="vide">Personne de ce nom dans cette liste.</p>'}${reste > 0 ? `<button type="button" class="bouton" data-encore>Voir ${Math.min(LOT, reste) === 1 ? 'la suivante' : `les ${Math.min(LOT, reste)} suivantes`} (${nombre(reste)} restantes)</button>` : ''}`;
  }
  function etat(z) {
    if (!E.etat) { z.innerHTML = '<p class="attend">Examen des données…</p>'; return; }
    z.innerHTML = `<p class="doux">${nombre(E.etat.personnes)} personnes, ${nombre(E.etat.familles)} familles.</p><ul class="controles">${CONTROLES.map(([k, t, d]) => {
      const n = E.etat[k].length, ouvert = E.ouvert === k && n > 0;
      return `<li class="${ouvert ? 'ouvert' : ''}"><button type="button" data-controle="${k}" aria-expanded="${ouvert}"${n ? '' : ' disabled'}><b>${t}</b><span>${d}</span><em>${n ? nombre(n) : 'aucune'}</em></button>${ouvert ? `<div class="detail-controle">${n > 12 ? `<input type="search" data-chercher value="${html(E.cherche)}" placeholder="Un nom dans cette liste" aria-label="Chercher dans la liste : ${t}" autocomplete="off">` : ''}<div class="gens-controle">${detail(k)}</div></div>` : ''}</li>`;
    }).join('')}</ul>`;
  }

  /* ---------- Les blocs ---------- */

  const tete = (id, titre, vers, texte) => `<div class="bloc-tete"><h3 id="${id}">${titre}</h3>${vers ? `<button type="button" class="suite" data-aller="${vers}">${texte}</button>` : ''}</div>`;
  const panne = (e) => `<p class="doux">${html(e.message)}</p>`;
  function visites(z, d) {
    z.innerHTML = d.visites.length ? `<ul class="bref">${d.visites.map((v) => `<li><b>${html(o.nomCompte(v.qui, v.nom))}</b><span>${maj(o.moment(v.debut))}</span><span class="doux">${dureeVisite(v)} · ${html(appareilsDe(v))}</span></li>`).join('')}</ul>` : '<p class="vide">Aucune visite pour l’instant.</p>';
  }
  function invites(z, d) {
    const c = o.comptes(); if (!c?.disponible) { z.innerHTML = '<p class="vide">Authentification désactivée en mode local ouvert. Activez <code>GENEALOGIE_AUTH=local</code> pour gérer des comptes.</p>'; return; }
    const l = o.gensAcces(d?.personnes);
    z.innerHTML = `<ul class="bref">${l.slice(0, 8).map((x) => `<li><b>${html(x.moi ? 'Vous' : x.nomme)}</b><span class="doux">${x.bloque ? 'Bloqué · ' : ''}${x.v ? `Dernière visite ${o.moment(x.v.derniere)}` : 'Aucune visite pour l’instant'}</span></li>`).join('')}</ul>${l.length > 8 ? `<p class="doux">Et ${pluriel(l.length - 8, 'autre')}.</p>` : ''}`;
  }

  async function peindre(corps) {
    const z = document.createElement('div'); corps.replaceChildren(z);
    z.innerHTML = `${o.lectureSeule()}<p class="a-valider" hidden></p><div class="grille">
      <section class="bloc" aria-labelledby="e-visites">${tete('e-visites', 'Dernières visites', 'visites', 'Toutes les visites')}<div data-bloc="visites"><p class="attend">Lecture…</p></div></section>
      <section class="bloc" aria-labelledby="e-changes">${tete('e-changes', 'Derniers changements', 'historique', 'Tout l’historique')}<div data-bloc="changements"><p class="attend">Lecture…</p></div></section>
      <section class="bloc" aria-labelledby="e-invites">${tete('e-invites', 'Qui peut voir le site', 'acces', 'Gérer les accès')}<div data-bloc="invites"><p class="attend">Lecture…</p></div></section>
      <section class="bloc" aria-labelledby="e-etat">${tete('e-etat', 'État des données', 'donnees', 'Gérer les données')}<div data-bloc="etat"></div></section></div>`;
    const bloc = (k) => z.querySelector(`[data-bloc="${k}"]`);
    z.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.controle) { E.ouvert = E.ouvert === b.dataset.controle ? '' : b.dataset.controle; E.combien = LOT; E.cherche = ''; etat(bloc('etat')); bloc('etat').querySelector(`[data-controle="${b.dataset.controle}"]`)?.focus({ preventScroll: true }); }
      else if ('encore' in b.dataset) { const rangs = z.querySelectorAll('.gens-controle li').length; E.combien += LOT; b.closest('.gens-controle').innerHTML = detail(E.ouvert); z.querySelectorAll('.gens-controle li')[rangs]?.querySelector('a')?.focus({ preventScroll: true }); }
    });
    z.addEventListener('input', (e) => { if (!('chercher' in e.target.dataset)) return; E.cherche = e.target.value; E.combien = LOT; e.target.parentElement.querySelector('.gens-controle').innerHTML = detail(E.ouvert); });
    etat(bloc('etat'));
    o.api('/api/propositions').then((d) => {
      const n = d.propositions.length, p = z.querySelector('.a-valider'); o.compter(n); if (!n || !p) return;
      p.hidden = false; p.innerHTML = `<span>${n > 1 ? `${n} propositions de proches attendent votre réponse.` : 'Une proposition d’un proche attend votre réponse.'}</span> <button type="button" class="fort" data-aller="valider">Examiner</button>`;
    }, () => {});
    const venues = o.api('/api/visites?nombre=6'), pret = (k, f) => { const x = bloc(k); if (x?.isConnected) f(x); };
    o.blocs(z.querySelector('.grille'));
    await Promise.all([
      venues.then((d) => pret('visites', (x) => visites(x, d)), (e) => pret('visites', (x) => { x.innerHTML = panne(e); })),
      Promise.all([venues.catch(() => null), o.lireComptes().catch(() => null)]).then(([d]) => pret('invites', (x) => (o.comptes() ? invites(x, d) : (x.innerHTML = '<p class="doux">Le service des comptes ne répond pas.</p>')))),
      o.changements().then(() => pret('changements', (x) => o.derniers(x)), (e) => pret('changements', (x) => { x.innerHTML = panne(e); })),
      lireEtat().then(() => pret('etat', etat), (e) => pret('etat', (x) => { x.innerHTML = panne(e); })),
    ]);
  }

  // Après une annulation faite d'ici : les changements et l'état des données sont à refaire.
  async function relire(corps) {
    const x = corps.querySelector('[data-bloc="changements"]'); if (x) o.derniers(x);
    await lireEtat().catch(() => {}); const y = corps.querySelector('[data-bloc="etat"]'); if (y) etat(y);
  }

  return { peindre, relire };
}
