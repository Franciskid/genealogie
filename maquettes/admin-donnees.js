// Onglet « Données » de la page d'administration :
// - Vue d'ensemble de la source active (démo ou données personnelles)
// - Import en masse GEDCOM (.ged) et JSON (.json) avec aperçu avant validation
// - Export GEDCOM (.ged) et JSON (.json)
// - Liste complète des personnes et des unions (recherche, filtres, ajout individuel, édition, suppression)
// - Journal complet des opérations sur les données (imports, ajouts, modifications, suppressions, annulations)

function vueDonnees(o) {
  const PAGE = 50;
  const S = {
    vue: 'personnes', // 'personnes' | 'unions' | 'journal'
    q: '',
    filtre: '',
    tri: 'nom',
    page: 0,
    etat: null,
    brut: null,
    journal: null,
  };

  let dlg = null;
  function ouvrirModale(titre, contenuHtml, onInit) {
    if (!dlg) {
      dlg = document.createElement('dialog');
      dlg.id = 'admin-donnees-dlg';
      document.body.append(dlg);
      dlg.addEventListener('pointerdown', (e) => {
        const r = dlg.getBoundingClientRect();
        if (e.target === dlg && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) dlg.close();
      });
    }
    dlg.innerHTML = `<div class="dlg-tete"><h2>${html(titre)}</h2><button type="button" class="dlg-fermer" data-fermer aria-label="Fermer">×</button></div><div class="dlg-corps">${contenuHtml}</div>`;
    dlg.querySelector('[data-fermer]').onclick = () => dlg.close();
    if (onInit) onInit(dlg);
    dlg.showModal();
  }

  async function chargerTout(forcer = false) {
    const [etat, brut, journal] = await Promise.all([
      o.api('/api/donnees/etat'),
      forcer || o.perime() || !S.brut ? o.api('/donnees/famille.json') : Promise.resolve(S.brut),
      o.api('/api/journal?nombre=100'),
    ]);
    S.etat = etat;
    S.brut = brut || { personnes: [], unions: [] };
    S.journal = journal;
  }

  const nomCompletP = (p) => [p?.prenom, p?.nom].filter(Boolean).join(' ') || p?.id || 'Sans nom';
  const mapP = () => new Map((S.brut?.personnes || []).map((p) => [p.id, p]));

  function personnesFiltrees() {
    const q = plat(S.q.trim());
    const coll = new Intl.Collator('fr');
    let l = [...(S.brut?.personnes || [])];
    if (S.filtre === 'sansDate') l = l.filter((p) => !p.naissance?.date && !p.deces?.date);
    else if (S.filtre === 'sansLieu') l = l.filter((p) => !p.naissance?.lieu && !p.deces?.lieu);
    else if (S.filtre === 'vivant') l = l.filter((p) => p.vivant === true);
    else if (S.filtre === 'decede') l = l.filter((p) => p.vivant === false || p.deces?.date || p.deces?.lieu);
    if (q) {
      l = l.filter((p) => plat([p.prenom, p.nom, p.id, p.metier, p.naissance?.date, p.naissance?.lieu, p.deces?.date, p.deces?.lieu].filter(Boolean).join(' ')).includes(q));
    }
    if (S.tri === 'naissance') {
      l.sort((a, b) => (analyserDate(a.naissance?.date).an ?? 9999) - (analyserDate(b.naissance?.date).an ?? 9999) || coll.compare(a.nom || '', b.nom || ''));
    } else if (S.tri === 'recent') {
      l.reverse();
    } else {
      l.sort((a, b) => coll.compare(cleTriNom(a.nom || ''), cleTriNom(b.nom || '')) || coll.compare(a.prenom || '', b.prenom || ''));
    }
    return l;
  }

  function unionsFiltrees() {
    const q = plat(S.q.trim()), mp = mapP();
    let l = [...(S.brut?.unions || [])];
    if (q) {
      l = l.filter((u) => {
        const txt = [u.id, u.date, u.lieu, nomCompletP(mp.get(u.pere)), nomCompletP(mp.get(u.mere)), ...(u.enfants || []).map((id) => nomCompletP(mp.get(id)))].filter(Boolean).join(' ');
        return plat(txt).includes(q);
      });
    }
    return l;
  }

  function badgeLog(e) {
    if (!e.gestes) return '<span class="d-badge retour">Retour</span>';
    const gs = e.gestes.map((g) => g.g);
    if (gs.includes('import')) return '<span class="d-badge imp">Import</span>';
    if (gs.includes('retirer')) return '<span class="d-badge suppr">Suppression</span>';
    if (gs.includes('document') || e.gestes.some((g) => g.neuf)) return '<span class="d-badge ajout">Ajout</span>';
    return '<span class="d-badge modif">Modification</span>';
  }

  function peindreCorps(corps) {
    const e = S.etat || {};
    const editable = o.modifiable();
    const mp = mapP();

    const metaDate = e.derniere ? `Dernière mise à jour ${o.moment(e.derniere)}` : 'Aucune modification enregistrée';
    let contenu = '';

    if (S.vue === 'personnes') {
      const l = personnesFiltrees();
      const pages = Math.max(1, Math.ceil(l.length / PAGE));
      if (S.page >= pages) S.page = pages - 1;
      const slice = l.slice(S.page * PAGE, (S.page + 1) * PAGE);

      contenu = `
        <div class="d-barre">
          <input type="search" id="d-q" placeholder="Chercher par nom, lieu, date, métier…" aria-label="Chercher dans les données" value="${html(S.q)}" autocomplete="off">
          <select id="d-filtre" aria-label="Filtrer les personnes">
            ${[['', 'Toutes les personnes'], ['sansDate', 'Sans date'], ['sansLieu', 'Sans lieu'], ['vivant', 'En vie'], ['decede', 'Décédées']].map(([k, t]) => `<option value="${k}"${S.filtre === k ? ' selected' : ''}>${t}</option>`).join('')}
          </select>
          <select id="d-tri" aria-label="Trier">
            ${[['nom', 'Nom (A–Z)'], ['naissance', 'Année de naissance'], ['recent', 'Ajouts récents']].map(([k, t]) => `<option value="${k}"${S.tri === k ? ' selected' : ''}>${t}</option>`).join('')}
          </select>
        </div>
        <p class="d-compte">${pluriel(l.length, 'personne')}${l.length !== (S.brut?.personnes?.length || 0) ? ` sur ${nombre(S.brut?.personnes?.length || 0)}` : ''}</p>
        ${slice.length ? `
          <div class="d-table-wrap">
            <table class="d-table">
              <thead><tr><th class="c-nom">Personne</th><th class="c-sexe">Sexe</th><th class="c-info">Naissance</th><th class="c-info">Décès</th><th class="c-info">Métier</th>${editable ? '<th class="col-act">Actions</th>' : ''}</tr></thead>
              <tbody>
                ${slice.map((p) => {
                  const nTxt = [p.naissance?.date ? analyserDate(p.naissance.date).court : '', p.naissance?.lieu || ''].filter(Boolean).join(' · ');
                  const dTxt = [p.deces?.date ? analyserDate(p.deces.date).court : '', p.deces?.lieu || ''].filter(Boolean).join(' · ');
                  const nomH = `${p.prenom ? `${html(p.prenom)} ` : ''}<b>${html(p.nom ? nomAffiche(p.nom) : (p.prenom ? '' : p.id))}</b>`;
                  return `<tr data-pid="${html(p.id)}">
                    <td class="c-nom" title="${html(nomCompletP(p))}">${P.has(p.id) ? `<a href="/personne/${encodeURIComponent(p.id)}" data-p="${html(p.id)}">${nomH}</a>` : nomH}</td>
                    <td class="c-sexe">${p.sexe === 'M' ? 'H' : p.sexe === 'F' ? 'F' : '—'}</td>
                    <td class="c-info" title="${html(nTxt)}">${html(nTxt) || '<span class="doux">—</span>'}</td>
                    <td class="c-info" title="${html(dTxt)}">${html(dTxt) || (p.vivant ? '<span class="doux">En vie</span>' : '<span class="doux">—</span>')}</td>
                    <td class="c-info" title="${html(p.metier || '')}">${html(p.metier || '') || '<span class="doux">—</span>'}</td>
                    ${editable ? `<td class="col-act"><button type="button" class="d-btn-sm" data-editer="${html(p.id)}">Modifier</button><button type="button" class="d-btn-sm danger" data-suppr="${html(p.id)}">Supprimer</button></td>` : ''}
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
          ${pages > 1 ? `<div class="d-pager"><button type="button" class="bouton" data-page="${S.page - 1}"${S.page <= 0 ? ' disabled' : ''}>Précédent</button><span>Page ${S.page + 1} / ${pages}</span><button type="button" class="bouton" data-page="${S.page + 1}"${S.page >= pages - 1 ? ' disabled' : ''}>Suivant</button></div>` : ''}
        ` : `<p class="vide">${(S.brut?.personnes?.length || 0) === 0 ? 'Aucune donnée pour l’instant. Importez un fichier GEDCOM / JSON ou ajoutez une première personne.' : 'Aucune personne ne correspond à cette recherche.'}</p>`}
      `;
    } else if (S.vue === 'unions') {
      const l = unionsFiltrees();
      const pages = Math.max(1, Math.ceil(l.length / PAGE));
      if (S.page >= pages) S.page = pages - 1;
      const slice = l.slice(S.page * PAGE, (S.page + 1) * PAGE);

      contenu = `
        <div class="d-barre">
          <input type="search" id="d-q" placeholder="Chercher un couple, un enfant, un lieu…" aria-label="Chercher une famille" value="${html(S.q)}" autocomplete="off">
        </div>
        <p class="d-compte">${pluriel(l.length, 'famille')}</p>
        ${slice.length ? `
          <div class="d-table-wrap">
            <table class="d-table">
              <thead><tr><th>Parents</th><th>Mariage</th><th>Enfants</th>${editable ? '<th class="col-act">Actions</th>' : ''}</tr></thead>
              <tbody>
                ${slice.map((u) => {
                  const parents = [u.pere, u.mere].filter(Boolean).map((id) => nomCompletP(mp.get(id))).join(' & ') || '—';
                  const mTxt = [u.date ? analyserDate(u.date).court : '', u.lieu || ''].filter(Boolean).join(' · ');
                  const enf = (u.enfants || []).map((id) => nomCompletP(mp.get(id)));
                  const enfTxt = enf.length ? `${enf.length} : ${enf.slice(0, 3).join(', ')}${enf.length > 3 ? '…' : ''}` : 'Aucun';
                  return `<tr>
                    <td class="c-nom" title="${html(parents)}"><b>${html(parents)}</b></td>
                    <td class="c-info" title="${html(mTxt)}">${html(mTxt) || '<span class="doux">—</span>'}</td>
                    <td class="c-info" title="${html(enf.join(', '))}">${html(enfTxt)}</td>
                    ${editable ? `<td class="col-act"><button type="button" class="d-btn-sm danger" data-suppr-union="${html(u.id)}">Supprimer</button></td>` : ''}
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
          ${pages > 1 ? `<div class="d-pager"><button type="button" class="bouton" data-page="${S.page - 1}"${S.page <= 0 ? ' disabled' : ''}>Précédent</button><span>Page ${S.page + 1} / ${pages}</span><button type="button" class="bouton" data-page="${S.page + 1}"${S.page >= pages - 1 ? ' disabled' : ''}>Suivant</button></div>` : ''}
        ` : '<p class="vide">Aucune union enregistrée.</p>'}
      `;
    } else {
      const entrees = S.journal?.entrees || [];
      contenu = `
        <div class="d-log-head">
          <p class="doux">Toutes les opérations effectuées sur les données : imports GEDCOM/JSON, ajouts, modifications, suppressions et retours arrière.</p>
          <button type="button" class="suite" data-aller="historique">Ouvrir l’historique détaillé</button>
        </div>
        ${entrees.length ? `
          <ul class="d-logs">
            ${entrees.map((en) => {
              const gImp = (en.gestes || []).find((g) => g.g === 'import');
              const detailImp = gImp
                ? `<span class="d-log-meta">${gImp.mode === 'remplacer' ? 'Remplacement' : 'Fusion'} · ${(gImp.format || '').toUpperCase()}${gImp.fichier ? ` · ${html(gImp.fichier)}` : ''}${gImp.apercu?.length ? ` · Ex. ${html(gImp.apercu.slice(0, 4).join(', '))}${gImp.compte?.personnes > 4 ? '…' : ''}` : ''}</span>`
                : '';
              return `<li class="${en.annulee ? 'annulee' : ''}">
                <div class="d-log-quand"><time datetime="${html(en.quand)}">${maj(o.moment(en.quand))}</time><span>${html(o.nomCompte(en.qui, en.nom))}</span></div>
                <div class="d-log-quoi">
                  <div class="d-log-titre">${badgeLog(en)}<span>${html(en.resume)}</span></div>
                  ${detailImp}
                  ${en.annulee ? '<span class="d-log-meta">Annulé</span>' : ''}
                </div>
                <div class="d-log-act">${editable && !en.annulee ? `<button type="button" class="d-btn-sm" data-annuler-log="${en.n}">Annuler</button>` : ''}</div>
              </li>`;
            }).join('')}
          </ul>
        ` : '<p class="vide">Aucune opération enregistrée dans le journal des données pour l’instant.</p>'}
      `;
    }

    corps.innerHTML = `
      ${o.lectureSeule()}
      <div class="d-resume">
        <div class="d-stats">
          <div class="d-stat"><b>${nombre(e.personnes || 0)}</b><span>Personnes</span></div>
          <div class="d-stat"><b>${nombre(e.unions || 0)}</b><span>Familles</span></div>
          <div class="d-stat"><b>${nombre(e.imports || 0)}</b><span>Imports</span></div>
          <div class="d-stat"><b>${nombre(e.modifications || 0)}</b><span>Modifications</span></div>
        </div>
        <div class="d-source">
          <span class="d-source-pill${e.est_exemple ? ' demo' : ''}">${html(e.source || 'donnees/famille.json')}</span>
          <span class="doux">${html(metaDate)}</span>
        </div>
      </div>

      <div class="d-actions">
        ${editable ? `
          <button type="button" class="fort" data-ajouter>+ Ajouter une personne</button>
          <button type="button" class="bouton" data-importer>Importer GEDCOM / JSON</button>
        ` : ''}
        <a class="bouton" href="/api/donnees/export?format=gedcom" download="genealogie.ged">Exporter GEDCOM</a>
        <a class="bouton" href="/api/donnees/export?format=json" download="genealogie.json">Exporter JSON</a>
        ${editable && (e.personnes || 0) > 0 ? '<button type="button" class="bouton d-btn-danger" data-vider>Vider les données</button>' : ''}
      </div>

      <div class="groupe d-sous-onglets" role="group" aria-label="Vue des données">
        <button type="button" data-dvue="personnes" aria-pressed="${S.vue === 'personnes'}">Personnes <small>${nombre(S.brut?.personnes?.length || 0)}</small></button>
        <button type="button" data-dvue="unions" aria-pressed="${S.vue === 'unions'}">Familles <small>${nombre(S.brut?.unions?.length || 0)}</small></button>
        <button type="button" data-dvue="journal" aria-pressed="${S.vue === 'journal'}">Journal des données <small>${nombre(S.journal?.total || 0)}</small></button>
      </div>

      <div class="d-zone">${contenu}</div>
    `;
  }

  /* ---------- Modale : Ajouter ou modifier une personne ---------- */

  function modalePersonne(existante = null, corps) {
    const estNeuf = !existante;
    const p = existante || {};
    const listeGens = [...(S.brut?.personnes || [])].sort((a, b) => nomCompletP(a).localeCompare(nomCompletP(b), 'fr'));
    const optionsGens = '<option value="">Aucun</option>' + listeGens.map((x) => `<option value="${html(x.id)}">${html(nomCompletP(x))}${x.naissance?.date ? ` (${html(analyserDate(x.naissance.date).court)})` : ''}</option>`).join('');

    ouvrirModale(estNeuf ? 'Ajouter une personne' : `Modifier ${nomCompletP(p)}`, `
      <form class="d-form" id="f-personne" novalidate>
        <div class="d-row">
          <label>Prénom<input name="prenom" type="text" maxlength="120" value="${html(p.prenom || '')}" required></label>
          <label>Nom de famille<input name="nom" type="text" maxlength="120" value="${html(p.nom || '')}"></label>
        </div>
        <div class="d-row">
          <label>Sexe
            <select name="sexe">
              <option value="">Non précisé</option>
              <option value="M"${p.sexe === 'M' ? ' selected' : ''}>Homme</option>
              <option value="F"${p.sexe === 'F' ? ' selected' : ''}>Femme</option>
            </select>
          </label>
          <label>Statut
            <select name="vivant">
              <option value=""${p.vivant == null ? ' selected' : ''}>Non précisé</option>
              <option value="true"${p.vivant === true ? ' selected' : ''}>En vie</option>
              <option value="false"${p.vivant === false ? ' selected' : ''}>Décédé(e)</option>
            </select>
          </label>
        </div>
        <div class="d-row">
          <label>Date de naissance <small>ex. 1954-06-12, 1954, vers 1880</small><input name="n_date" type="text" maxlength="40" value="${html(p.naissance?.date || '')}"></label>
          <label>Lieu de naissance<input name="n_lieu" type="text" maxlength="200" value="${html(p.naissance?.lieu || '')}"></label>
        </div>
        <div class="d-row">
          <label>Date de décès<input name="d_date" type="text" maxlength="40" value="${html(p.deces?.date || '')}"></label>
          <label>Lieu de décès<input name="d_lieu" type="text" maxlength="200" value="${html(p.deces?.lieu || '')}"></label>
        </div>
        <label>Métier / profession<input name="metier" type="text" maxlength="200" value="${html(p.metier || '')}"></label>
        <label>Notes<textarea name="notes" rows="3" maxlength="5000">${html(p.notes || '')}</textarea></label>
        ${estNeuf && listeGens.length ? `
          <fieldset class="d-liens">
            <legend>Rattachement familial (optionnel)</legend>
            <div class="d-row">
              <label>Père<select name="pere">${optionsGens}</select></label>
              <label>Mère<select name="mere">${optionsGens}</select></label>
            </div>
            <label>Ou conjoint(e)<select name="conjoint">${optionsGens}</select></label>
          </fieldset>
        ` : ''}
        <div class="d-err" role="alert" hidden></div>
        <div class="d-form-act">
          <button type="button" class="bouton" data-annuler-dlg>Annuler</button>
          <button type="submit" class="fort">${estNeuf ? 'Ajouter à l’arbre' : 'Enregistrer'}</button>
        </div>
      </form>
    `, (d) => {
      const f = d.querySelector('#f-personne'), err = d.querySelector('.d-err');
      d.querySelector('[data-annuler-dlg]').onclick = () => d.close();
      f.onsubmit = async (ev) => {
        ev.preventDefault();
        err.hidden = true;
        const v = (k) => (f.elements[k]?.value || '').trim();
        const prenom = v('prenom'), nom = v('nom');
        if (!prenom && !nom) { err.hidden = false; err.textContent = 'Indiquez au moins un prénom ou un nom.'; return; }
        const champs = {
          prenom: prenom || null,
          nom: nom || null,
          sexe: v('sexe') || null,
          vivant: v('vivant') === 'true' ? true : v('vivant') === 'false' ? false : null,
          'naissance.date': v('n_date') || null,
          'naissance.lieu': v('n_lieu') || null,
          'deces.date': v('d_date') || null,
          'deces.lieu': v('d_lieu') || null,
          metier: v('metier') || null,
          notes: v('notes') || null,
        };
        const gestes = [];
        if (estNeuf) {
          gestes.push({ g: 'personne', id: '+1', neuf: true, champs });
          const pere = v('pere'), mere = v('mere'), conj = v('conjoint');
          if (pere || mere) {
            const existU = (S.brut?.unions || []).find((u) => (u.pere || '') === pere && (u.mere || '') === mere);
            if (existU) gestes.push({ g: 'enfant', union: existU.id, id: '+1', present: true });
            else {
              gestes.push({ g: 'union', id: '+u1', neuf: true, champs: { pere: pere || null, mere: mere || null } });
              gestes.push({ g: 'enfant', union: '+u1', id: '+1', present: true });
            }
          }
          if (conj) {
            const champU = champs.sexe === 'F' ? { pere: conj, mere: '+1' } : { pere: '+1', mere: conj };
            gestes.push({ g: 'union', id: '+u2', neuf: true, champs: champU });
          }
        } else {
          // Ne garder que les champs réellement modifiés
          const diff = {};
          const orig = {
            prenom: p.prenom ?? null, nom: p.nom ?? null, sexe: p.sexe ?? null, vivant: p.vivant ?? null,
            'naissance.date': p.naissance?.date ?? null, 'naissance.lieu': p.naissance?.lieu ?? null,
            'deces.date': p.deces?.date ?? null, 'deces.lieu': p.deces?.lieu ?? null,
            metier: p.metier ?? null, notes: p.notes ?? null,
          };
          for (const [k, val] of Object.entries(champs)) if (val !== orig[k]) diff[k] = val;
          if (!Object.keys(diff).length) { d.close(); return; }
          gestes.push({ g: 'personne', id: p.id, champs: diff });
        }

        const btn = f.querySelector('[type="submit"]');
        btn.disabled = true;
        try {
          await envoyerModifs(gestes);
          d.close();
          o.ecrit();
          await chargerTout(true);
          peindreCorps(corps);
          o.dire(estNeuf ? 'Personne ajoutée à l’arbre.' : 'Fiche mise à jour.');
        } catch (ex) {
          err.hidden = false;
          err.textContent = ex.message;
          btn.disabled = false;
        }
      };
    });
  }

  async function envoyerModifs(gestes, confirme = false) {
    const version = S.etat?.version ?? 0;
    try {
      return await o.api('/api/modifs', { gestes, version, ...(confirme && { confirme: true }) });
    } catch (e) {
      if (e.code === 409 && e.d?.confirmer && !confirme) {
        const ok = await o.demander({
          titre: 'Point à vérifier',
          corps: `<ul>${(e.d.avertissements || []).map((a) => `<li>${html(a)}</li>`).join('')}</ul>`,
          oui: 'Enregistrer quand même',
        });
        if (!ok) throw new Error('Enregistrement annulé.');
        return envoyerModifs(gestes, true);
      }
      throw e;
    }
  }

  /* ---------- Modale : Importer en masse (GEDCOM / JSON) ---------- */

  function octetsVersBase64(buf) {
    const u8 = new Uint8Array(buf);
    let bin = '';
    const bloc = 0x8000;
    for (let i = 0; i < u8.length; i += bloc) {
      bin += String.fromCharCode(...u8.subarray(i, i + bloc));
    }
    return btoa(bin);
  }

  function modaleImport(corps) {
    let fichierNom = '', contenuB64 = '', format = '', apercu = null;
    const estDemo = Boolean(S.etat?.est_exemple);

    ouvrirModale('Importer des données (GEDCOM ou JSON)', `
      <div class="d-import">
        <p class="doux">Importez un fichier généalogique standard <b>GEDCOM (.ged)</b> exporté depuis Geneanet, Gramps, Heredis, Ancestry ou MyHeritage, ou un fichier <b>JSON (.json)</b> au format de l’application.</p>
        <label class="d-drop" id="d-drop">
          <input type="file" id="d-file" accept=".ged,.gedcom,.json,text/plain,application/json">
          <strong id="d-drop-titre">Choisir un fichier .ged ou .json</strong>
          <span>ou glisser-déposer ici (jusqu’à 14 Mo)</span>
        </label>
        <div class="d-mode" role="radiogroup" aria-label="Mode d’import">
          ${estDemo
            ? `<label><input type="radio" name="d-mode" value="remplacer" checked><span><b>Remplacer les données de démonstration</b><small>Remplace l’arbre fictif par le vôtre et masque la démo (réversible depuis l’historique).</small></span></label>
               <label><input type="radio" name="d-mode" value="fusionner"><span><b>Ajouter aux données existantes</b><small>Ajoute toutes les personnes et familles du fichier sans effacer l’arbre actuel (sans dédoublonnage automatique).</small></span></label>`
            : `<label><input type="radio" name="d-mode" value="fusionner" checked><span><b>Ajouter aux données existantes</b><small>Ajoute toutes les personnes et familles du fichier sans effacer l’arbre actuel (sans dédoublonnage automatique).</small></span></label>
               <label><input type="radio" name="d-mode" value="remplacer"><span><b>Remplacer toutes les données</b><small>Remplace l’arbre actuel (réversible depuis l’historique).</small></span></label>`}
        </div>
        <div id="d-apercu" hidden></div>
        <div class="d-err" id="d-imp-err" role="alert" hidden></div>
        <div class="d-form-act">
          <button type="button" class="bouton" data-annuler-dlg>Fermer</button>
          <button type="button" class="fort" id="d-imp-go" disabled>Importer</button>
        </div>
      </div>
    `, (d) => {
      const inp = d.querySelector('#d-file'), drop = d.querySelector('#d-drop');
      const boxA = d.querySelector('#d-apercu'), err = d.querySelector('#d-imp-err'), go = d.querySelector('#d-imp-go');
      d.querySelector('[data-annuler-dlg]').onclick = () => d.close();

      async function lireFichier(f) {
        if (!f) return;
        err.hidden = true; boxA.hidden = true; go.disabled = true; apercu = null;
        if (f.size > 14 * 1024 * 1024) { err.hidden = false; err.textContent = 'Ce fichier dépasse 14 Mo.'; return; }
        fichierNom = f.name;
        format = /\.json$/i.test(f.name) ? 'json' : 'gedcom';
        d.querySelector('#d-drop-titre').textContent = `${f.name} (${(f.size / 1024).toFixed(0)} Ko)`;
        boxA.hidden = false;
        boxA.innerHTML = '<p class="attend">Analyse du fichier…</p>';
        try {
          contenuB64 = octetsVersBase64(await f.arrayBuffer());
          apercu = await o.api('/api/donnees/apercevoir', { fichier: fichierNom, format, contenu_b64: contenuB64 });
          boxA.innerHTML = `
            <div class="d-apercu-card">
              <p><b>${nombre(apercu.personnes)}</b> personnes et <b>${nombre(apercu.unions)}</b> familles détectées (${apercu.format.toUpperCase()}).</p>
              ${apercu.echantillon?.length ? `<p class="doux">Aperçu : ${apercu.echantillon.slice(0, 6).map((x) => html([x.prenom, x.nom].filter(Boolean).join(' '))).join(', ')}${apercu.personnes > 6 ? '…' : ''}</p>` : ''}
              ${apercu.avertissements?.length ? `<details class="d-warn"><summary>${pluriel(apercu.avertissements.length, 'avertissement')}</summary><ul>${apercu.avertissements.map((w) => `<li>${html(w)}</li>`).join('')}</ul></details>` : ''}
            </div>`;
          go.disabled = false;
        } catch (ex) {
          boxA.hidden = true;
          err.hidden = false;
          err.textContent = ex.message;
        }
      }

      inp.onchange = () => lireFichier(inp.files[0]);
      drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('sur'); };
      drop.ondragleave = () => drop.classList.remove('sur');
      drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('sur'); lireFichier(e.dataTransfer.files[0]); };

      go.onclick = async () => {
        if (!apercu) return;
        const mode = d.querySelector('input[name="d-mode"]:checked')?.value || 'fusionner';
        err.hidden = true; go.disabled = true; go.textContent = 'Import en cours…';
        try {
          const r = await o.api('/api/donnees/importer', { fichier: fichierNom, format: apercu.format, mode, contenu_b64: contenuB64 });
          d.close();
          o.ecrit();
          await chargerTout(true);
          peindreCorps(corps);
          o.dire(r.resume || 'Import terminé.');
        } catch (ex) {
          err.hidden = false; err.textContent = ex.message;
          go.disabled = false; go.textContent = 'Importer';
        }
      };
    });
  }

  /* ---------- Actions de la page ---------- */

  async function peindre(corps) {
    corps.innerHTML = '<p class="attend">Chargement des données…</p>';
    try {
      await chargerTout(true);
    } catch (e) {
      o.rate(corps, e);
      return;
    }
    if (!corps.isConnected) return;
    peindreCorps(corps);

    corps.oninput = (e) => {
      if (e.target.id === 'd-q') {
        S.q = e.target.value;
        S.page = 0;
        const pos = e.target.selectionStart;
        peindreCorps(corps);
        const inp = corps.querySelector('#d-q');
        if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
      }
    };
    corps.onchange = (e) => {
      if (e.target.id === 'd-filtre') { S.filtre = e.target.value; S.page = 0; peindreCorps(corps); }
      else if (e.target.id === 'd-tri') { S.tri = e.target.value; S.page = 0; peindreCorps(corps); }
    };
    corps.onclick = async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      const x = b.dataset;
      if (x.dvue) { S.vue = x.dvue; S.page = 0; peindreCorps(corps); }
      else if ('page' in x) { S.page = Math.max(0, +x.page); peindreCorps(corps); corps.closest('#admin')?.scrollTo({ top: 0 }); }
      else if ('ajouter' in x) modalePersonne(null, corps);
      else if ('importer' in x) modaleImport(corps);
      else if (x.editer) {
        const p = (S.brut?.personnes || []).find((i) => i.id === x.editer);
        if (p) modalePersonne(p, corps);
      } else if (x.suppr) {
        const p = (S.brut?.personnes || []).find((i) => i.id === x.suppr);
        if (!p) return;
        const ok = await o.demander({
          titre: `Supprimer ${nomCompletP(p)} ?`,
          corps: '<p>Cette personne sera retirée de l’arbre et de ses unions. L’opération reste enregistrée dans le journal et peut être annulée.</p>',
          oui: 'Supprimer',
          danger: true,
        });
        if (!ok) return;
        try {
          await envoyerModifs([{ g: 'retirer', type: 'personne', id: p.id }]);
          o.ecrit();
          await chargerTout(true);
          peindreCorps(corps);
          o.dire(`${nomCompletP(p)} retiré(e) de l’arbre.`);
        } catch (ex) { o.dire(ex.message, null, true); }
      } else if (x.supprUnion) {
        const ok = await o.demander({
          titre: 'Supprimer cette union ?',
          corps: '<p>Les personnes ne sont pas supprimées, seul le lien familial est retiré. Opération réversible.</p>',
          oui: 'Supprimer l’union',
          danger: true,
        });
        if (!ok) return;
        try {
          await envoyerModifs([{ g: 'retirer', type: 'union', id: x.supprUnion }]);
          o.ecrit();
          await chargerTout(true);
          peindreCorps(corps);
          o.dire('Union retirée.');
        } catch (ex) { o.dire(ex.message, null, true); }
      } else if (x.annulerLog) {
        const n = +x.annulerLog;
        try {
          await o.api('/api/annuler', { ns: [n] });
          o.ecrit();
          await chargerTout(true);
          peindreCorps(corps);
          o.dire('Opération annulée.');
        } catch (ex) {
          if (ex.d?.suites) {
            const ok = await o.demander({
              titre: 'D’autres changements en dépendent',
              corps: `<p>Annuler cette opération annulera aussi les changements suivants :</p>${o.liste(ex.d.suites)}`,
              oui: 'Annuler ensemble',
            });
            if (ok) {
              await o.api('/api/annuler', { ns: [n], avec_suites: true });
              o.ecrit();
              await chargerTout(true);
              peindreCorps(corps);
              o.dire('Opérations annulées.');
            }
          } else {
            o.dire(ex.message, null, true);
          }
        }
      } else if ('vider' in x) {
        const ok = await o.demander({
          titre: 'Vider toutes les données ?',
          corps: '<p>L’arbre deviendra vide. Rien n’est détruit définitivement : l’opération s’ajoute au journal et peut être annulée.</p>',
          saisie: 'VIDER',
          oui: 'Tout vider',
          danger: true,
        });
        if (!ok) return;
        try {
          await o.api('/api/donnees/vider', {});
          o.ecrit();
          await chargerTout(true);
          peindreCorps(corps);
          o.dire('Toutes les données ont été vidées.');
        } catch (ex) { o.dire(ex.message, null, true); }
      }
    };
  }

  return { peindre };
}
