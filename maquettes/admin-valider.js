// L'onglet « À valider » : ce que les proches proposent. Avant et après côte à côte, la photo en grand,
// accepter, retoucher puis accepter, refuser. Tout ce qui vient d'un proche est échappé avant d'être écrit.
// « o », ce que la page d'administration prête (voir admin.js).

function vueValider(o) {
  const V = { d: null, ouvert: null, mode: '' };
  const CHOIX = { sexe: [['', 'non dit'], ['M', 'homme'], ['F', 'femme']], vivant: [['', 'non dit'], ['oui', 'oui'], ['non', 'non']], confiance: [['sure', 'sûr'], ['probable', 'probable'], ['possible', 'possible']] };
  const LONGS = ['dit', 'notes', 'biographie', 'histoire', 'origine', 'texte', 'doutes', 'sens', 'armes', 'pour', 'accroche'];
  const trouver = (id) => V.d.propositions.find((p) => p.id === id);

  /* ---------- Une proposition ---------- */

  const dit = (k, v) => (v == null || v === '' || (Array.isArray(v) && !v.length) ? '<span class="doux">vide</span>' : Array.isArray(v) ? `<ul>${v.map((x) => `<li>${o.element(k, x)}</li>`).join('')}</ul>` : o.valeur(k, v));
  const image = (dossier, f) => `<figure class="v-photo"><a href="/donnees/${dossier}/${encodeURIComponent(f)}" target="_blank" rel="noopener"><img src="/donnees/${dossier}/${encodeURIComponent(f)}" alt="Photo proposée, en grand"></a>${dossier === 'photos' ? `<figcaption><img src="/donnees/photos/petit/${encodeURIComponent(f)}" alt="Sa vignette"> la vignette</figcaption>` : ''}</figure>`;
  function geste(g, cle) {
    const [titre, detail] = o.phrase(g, cle), comparable = !g.neuf && ['personne', 'union', 'nom', 'recit'].includes(g.g);
    let corps = detail;
    if (comparable) corps = `<table><thead><tr><th scope="col"><span class="sr">Champ</span></th><th scope="col">Avant</th><th scope="col">Proposé</th></tr></thead><tbody>${Object.entries(g.champs).map(([k, v]) => `<tr><th scope="row">${o.champ(k)}</th><td data-t="Avant">${dit(k, g.avant?.[k])}</td><td data-t="Proposé">${dit(k, v)}</td></tr>`).join('')}</tbody></table>`;
    const photo = g.g === 'photo' && g.action === 'ajouter' ? image('photos', g.fichier) : g.g === 'armes' && g.champs?.photo ? image('armes', g.champs.photo) : '';
    if (photo) corps = `${photo}${g.champs ? o.neufs(g.champs, cle) : ''}`;
    const ecarts = (g.ecarts || []).map((c) => `<p class="v-ecart">Depuis, ${c.champ ? `${o.champ(c.champ).toLowerCase()} a changé : vaut maintenant ${dit(c.champ, c.maintenant)}` : 'la fiche a changé'}.</p>`).join('');
    return `<div class="geste"><p class="titre">${titre}</p>${corps}${ecarts}</div>`;
  }
  function retouche(p) { // les champs simples ; les liens et les listes ne se retouchent pas ici
    const champs = p.gestes.flatMap((g, i) => Object.entries(g.champs || {}).filter(([k, v]) => !['pere', 'mere', 'personnes', 'quand', 'fichier', 'photo'].includes(k) && (v === null || typeof v === 'string' || typeof v === 'boolean')).map(([k, v]) => [i, k, v, g]));
    if (!champs.length) return '<p class="doux">Rien ici ne se retouche : acceptez ou refusez.</p>';
    return `<div class="v-retouche">${champs.map(([i, k, v]) => {
      const valeur = typeof v === 'boolean' ? (v ? 'oui' : 'non') : v || '', attr = `data-i="${i}" data-k="${k}"`;
      const entree = CHOIX[k] ? `<select ${attr}>${CHOIX[k].map(([x, t]) => `<option value="${x}"${x === valeur ? ' selected' : ''}>${t}</option>`).join('')}</select>` : LONGS.includes(k) ? `<textarea ${attr} rows="4">${html(valeur)}</textarea>` : `<input type="text" ${attr} value="${html(valeur)}">`;
      return `<label>${g.g === 'document' && k === 'date' ? 'Date du document' : o.champ(k)}${entree}</label>`;
    }).join('')}<div class="v-actes"><button type="button" class="fort" data-retouchee>Accepter avec ces retouches</button><button type="button" class="bouton" data-mode="">Ne rien changer</button></div></div>`;
  }
  function carte(p) {
    const ouvert = V.ouvert === p.id ? V.mode : '', attend = p.besoins.map(trouver).filter(Boolean);
    return `<li class="v-carte" data-id="${html(p.id)}"><p class="v-tete"><b>${html(o.nomCompte(p.qui, p.nom))}</b> <span>${maj(o.moment(p.quand))}</span></p>
      ${attend.length ? `<p class="v-note">Dépend de : ${attend.map((x) => `« ${html(x.resume)} »`).join(', ')}.</p>` : ''}
      ${p.gestes.map((g, i) => geste(g, `v-${p.id}-${i}`)).join('')}
      ${p.avertissements.length ? `<ul class="v-avis">${p.avertissements.map((a) => `<li>${html(a)}</li>`).join('')}</ul>` : ''}
      ${p.bloque && !attend.length ? `<p class="v-ecart">Ne peut plus s’appliquer : ${html(p.bloque)}</p>` : ''}
      ${ouvert === 'retouche' ? retouche(p) : ouvert === 'refus' ? `<div class="v-refus"><label>Un mot pour ${html(o.nomCompte(p.qui, p.nom))}, si vous voulez<input type="text" maxlength="500" data-mot></label><div class="v-actes"><button type="button" class="fort" data-refuser>Refuser</button><button type="button" class="bouton" data-mode="">Ne rien faire</button></div></div>`
      : `<div class="v-actes">${p.bloque && !attend.length ? '' : '<button type="button" class="fort" data-accepter>Accepter</button><button type="button" class="bouton" data-mode="retouche">Modifier puis accepter</button>'}<button type="button" class="bouton" data-mode="refus">Refuser</button></div>`}</li>`;
  }
  function dessiner(z) {
    const l = V.d.propositions, gens = d3.groups(l, (p) => p.qui);
    z.innerHTML = `${o.lectureSeule()}${l.length ? gens.map(([qui, ps]) => `<section class="v-lot" aria-label="Propositions ${html(de(o.nomCompte(qui, ps[0].nom)))}"><div class="bloc-tete"><h3>${html(o.nomCompte(qui, ps[0].nom))} <span>${ps.length}</span></h3>${ps.length > 1 ? `<button type="button" class="bouton" data-tout-lot="${html(qui)}">Tout accepter</button>` : ''}</div><ol>${ps.map(carte).join('')}</ol></section>`).join('') : '<p class="vide">Rien n’attend. Ce que proposent les proches paraîtra ici avant de changer quoi que ce soit.</p>'}
      ${V.d.decidees.length ? `<section class="v-lot"><div class="bloc-tete"><h3>Déjà examinées</h3></div><ul class="bref">${V.d.decidees.map((p) => `<li><b>${html(o.nomCompte(p.qui, p.nom))}</b><span class="doux">${p.etat === 'acceptee' ? 'Acceptée' : p.etat === 'acceptee_modifiee' ? 'Acceptée après retouche' : p.etat === 'refusee' ? 'Refusée' : 'Retirée'}${p.decide ? ` ${o.moment(p.decide)}` : ''}</span><span class="doux">${html(p.resume)}${p.mot ? ` · « ${html(p.mot)} »` : ''}</span></li>`).join('')}</ul></section>` : ''}`;
  }

  async function lire(z) {
    try { await o.lireComptes().catch(() => {}); V.d = await o.api('/api/propositions'); } catch (e) { if (z.isConnected) o.rate(z, e); return; }
    V.d.propositions.forEach(o.apprendre); o.compter(V.d.propositions.length);
    if (z.isConnected) dessiner(z);
  }

  /* ---------- Décider ---------- */

  async function decider(z, corps, fait) {
    if (V.occupe) return; V.occupe = true; z.classList.add('occupe');
    try {
      await o.api('/api/propositions/decider', corps);
      V.ouvert = null; if (corps.action === 'accepter') o.ecrit(); o.dire(fait);
    } catch (e) {
      const d = e.d || {}; V.occupe = false;
      if (d.suites && await o.demander({ titre: corps.action === 'accepter' ? 'Elle dépend d’une proposition encore en attente' : 'D’autres propositions en dépendent', corps: o.liste(d.suites), oui: corps.action === 'accepter' ? 'Accepter ensemble' : 'Refuser ensemble' })) return decider(z, { ...corps, avec_suites: true }, fait);
      if (d.conflits && await o.demander({ titre: 'L’arbre a changé depuis', corps: `<ul class="liste">${d.conflits.map((c) => `<li><span>${html(c.objet || '')}${c.champ ? `, ${o.champ(c.champ).toLowerCase()}` : ''}</span>Maintenant : ${dit(c.champ, c.champ ? c.maintenant : null)}<br>Proposé : ${c.champ ? dit(c.champ, c.propose) : 'la proposition'}</li>`).join('')}</ul>`, oui: 'Remplacer par la proposition' })) return decider(z, { ...corps, remplacer: true }, fait);
      if (!d.suites && !d.conflits) o.dire(e.message, true);
    } finally { V.occupe = false; z.classList.remove('occupe'); }
    await lire(z);
  }

  async function peindre(corps) {
    const z = document.createElement('div'); corps.replaceChildren(z);
    if (V.d) dessiner(z); else z.innerHTML = '<p class="attend">Lecture des propositions…</p>';
    z.addEventListener('click', async (e) => {
      const b = e.target.closest('button'); if (!b) return; const li = b.closest('.v-carte'), id = li?.dataset.id;
      if ('mode' in b.dataset) { V.ouvert = id; V.mode = b.dataset.mode; dessiner(z); $(`.v-carte[data-id="${CSS.escape(id)}"] ${V.mode ? 'input, textarea, select' : 'button'}`, z)?.focus(); }
      else if ('accepter' in b.dataset) decider(z, { action: 'accepter', ids: [id] }, 'Accepté : c’est dans l’arbre.');
      else if ('refuser' in b.dataset) decider(z, { action: 'refuser', ids: [id], mot: $('[data-mot]', li).value.trim() || null }, 'Refusé.');
      else if ('retouchee' in b.dataset) {
        const p = trouver(id), retouches = new Map();
        for (const x of $$('[data-k]', li)) {
          const i = +x.dataset.i, k = x.dataset.k, v = k === 'vivant' ? { oui: true, non: false }[x.value] ?? null : x.value.trim() || null;
          if (v !== (p.gestes[i].champs[k] ?? null)) retouches.set(i, { ...retouches.get(i), [k]: v });
        }
        decider(z, { action: 'accepter', ids: [id], retouches: [...retouches].map(([i, champs]) => ({ proposition: id, i, champs })) }, 'Retouché et accepté.');
      } else if (b.dataset.toutLot) {
        const l = V.d.propositions.filter((p) => p.qui === b.dataset.toutLot);
        if (await o.demander({ titre: `Accepter les ${l.length} propositions ${de(o.nomCompte(l[0].qui, l[0].nom))} ?`, corps: o.liste(l), oui: 'Tout accepter' })) decider(z, { action: 'accepter', ids: l.map((p) => p.id) }, `${l.length} propositions acceptées.`);
      }
    });
    await lire(z);
  }

  return { peindre };
}
