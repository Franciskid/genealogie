// Une pièce, plusieurs fiches, une entrée dans le journal ou dans « À valider ».
function joindreDocument(id) {
  if (!ED.admin || !P.has(id) || $('#joindre')) return;
  const version = ED.version, personnes = new Set([id]), d = document.createElement('dialog');
  d.id = 'joindre';
  d.setAttribute('aria-labelledby', 'joindre-titre');
  d.innerHTML = `<form>
    <div class="doc-tete"><div><h2 id="joindre-titre">Ajouter un document</h2><small>Fiche ${html(de(nomComplet(id)))} · Preuves</small></div>
      <button type="button" data-fermer aria-label="Fermer">×</button></div>
    <div class="doc-copie">${picto('document')}<div><b aria-live="polite">PDF, JPEG ou PNG</b><small>10 Mo maximum</small></div>
      <input type="file" hidden accept=".pdf,.jpg,.jpeg,.png" aria-label="Document">
      <button type="button" class="bouton" data-fichier autofocus>Choisir un fichier</button></div>
    <div class="doc-identite"><label>Titre du document<input name="titre" required maxlength="300" placeholder="Acte de vente de la maison de Tours"></label>
      <label>Date <small>· facultative</small><input name="date" maxlength="100" placeholder="15 juin 1912"></label></div>
    <label>Ce que le document établit<textarea name="dit" rows="3" maxlength="3000" required placeholder="Qui achète la maison, où et quand ?"></textarea></label>
    <fieldset><legend>Personnes concernées</legend><div class="doc-gens"></div><div class="doc-cherche" hidden></div></fieldset>
    <small>${ED.propose ? 'Seuls vous et les administrateurs verrez ce document avant validation. Une fois accepté, il sera visible par toutes les personnes ayant accès à l’arbre.' : 'Toute personne ayant accès à l’arbre pourra consulter ce document.'}</small>
    <p role="alert" hidden></p>
    <div class="doc-fin"><button type="button" class="bouton" data-fermer>Annuler</button><button type="submit" class="fort">${ED.propose ? 'Proposer le document' : 'Ajouter le document'}</button></div>
  </form>`;
  document.body.append(d);
  const form = $('form', d), fichier = $('[type=file]', d), choisir = $('[data-fichier]', d), valider = $('[type=submit]', d);
  const liste = $('.doc-gens', d), zone = $('.doc-cherche', d), alerte = $('[role=alert]', d);
  let envoi = false, depot = null;
  const erreur = (message) => { alerte.textContent = message; alerte.hidden = !message; if (message) alerte.scrollIntoView({ block: 'nearest' }); };
  const afficher = () => {
    liste.innerHTML = [...personnes].map((i) => `<label><input type="checkbox" checked value="${html(i)}" ${i === id ? 'disabled' : ''}> ${html(nomComplet(i))}</label>`).join('')
      + (personnes.size < 100 ? '<button type="button" data-plus>＋ Ajouter</button>' : '');
  };
  afficher();
  chercheur(zone, { texte: 'Rechercher une personne', garder: (p) => !personnes.has(p.id),
    choisir: (i) => {
      personnes.add(i); afficher(); zone.hidden = true; $('input', zone).value = '';
      ($('[data-plus]', d) || valider).focus();
    } });
  liste.onchange = (e) => { personnes.delete(e.target.value); afficher(); $('[data-plus]', d)?.focus(); };
  liste.onclick = (e) => { if (e.target.closest('[data-plus]')) { zone.hidden = false; $('input', zone).focus(); } };
  d.onkeydown = (e) => e.stopPropagation();
  d.oncancel = (e) => { if (envoi) e.preventDefault(); };
  d.onclose = () => d.remove();
  for (const b of $$('[data-fermer]', d)) b.onclick = () => d.close();
  choisir.onclick = () => fichier.click();
  fichier.onchange = () => {
    depot = null; erreur('');
    const f = fichier.files[0];
    $('.doc-copie b', d).textContent = f?.name || 'PDF, JPEG ou PNG';
    $('.doc-copie small', d).textContent = f ? 'PDF, JPEG ou PNG · 10 Mo max.' : '10 Mo maximum';
    choisir.textContent = f ? 'Changer de fichier' : 'Choisir un fichier';
    if (f?.size > 10 * 1024 * 1024) erreur('Le document dépasse 10 Mo.');
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (envoi || ED.occupe) return;
    const f = fichier.files[0], champs = Object.fromEntries(new FormData(form));
    const type = f && ({ pdf: 'application/pdf', jpeg: 'image/jpeg', jpg: 'image/jpeg', png: 'image/png' })[f.name.split('.').pop().toLowerCase()];
    if (!type || !f.size) { choisir.focus(); return erreur('Choisissez un PDF, un JPEG ou un PNG non vide.'); }
    if (f.size > 10 * 1024 * 1024) return erreur('Le document dépasse 10 Mo.');
    if (!champs.titre.trim() || !champs.dit.trim()) return erreur('Indiquez le titre et ce que le document établit.');
    if ($('input', zone).value.trim()) return erreur('Sélectionnez une personne dans les résultats ou effacez la recherche.');
    const libelle = valider.textContent;
    envoi = true; erreur(''); form.inert = true; valider.textContent = 'Envoi…';
    try {
      if (!depot) {
        const r = await api('/api/documents', f, { type });
        if (r.erreur) return erreur(r.reseau ? 'Connexion interrompue. Réessayez sans fermer ce formulaire.' : r.erreur);
        depot = r.fichier;
      }
      const r = await sauver([{ g: 'document', fichier: depot, references: [...personnes], champs }], { version });
      if (!r.ok) return erreur(r.erreur || 'Vérifiez les personnes concernées.');
      const toast = $('#toast', d);
      d.close();
      if (toast) document.body.append(toast);
    } finally {
      envoi = false; form.inert = false; valider.textContent = libelle;
    }
  };
  d.showModal();
}
